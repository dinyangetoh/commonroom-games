# WordShift — Architecture Design Spec (Next.js)

Dec 1, 2026 · @David Inyang-Etoh

## Summary

WordShift runs as **one Next.js app with Socket.IO in the same Node process**, backed by Postgres. It deploys as a single container. The game rules live in one shared TypeScript package that runs in the browser (one-device and solo play) and on the server (online rooms), so the rules are written once.

**Design principles**

1. **One deployable.** One repo, one Node process, one container. Split services only when load demands it.
2. **Rules are pure functions.** `applyMove(state, move) → newState` with no I/O. Easy to test, identical on client and server.
3. **Offline first for local play.** One-device and solo games need no server at all; they run entirely in the browser.
4. **The server is the judge online.** In rooms, the server validates moves, owns timers and timestamps, and broadcasts state. Phones only send intents.
5. **Guests by default.** Accounts are optional and only add saving (profiles, history).
6. **Room engine, game-agnostic.** Rooms know about players, turns and timers, not about WordShift. Future games plug in.

## Architecture at a glance

&#91;embedded content: WordShift architecture · 3 device types, 1 container, 2 stores\]

One-device and solo games load the page once and then run entirely in the browser. Online rooms connect phones and the TV to Socket.IO, which runs the same `game-core` on the server as the judge. Postgres is used only for signed-in features, and the rooms write a game there once it ends.

## Tech stack

Everything is TypeScript, with mainstream libraries and no exotic infrastructure.

| Concern | Choice | Why |
| --- | --- | --- |
| Framework | Next.js (App Router) + React | Pages, server actions and API routes in one app |
| Server entry | Custom `server.ts`: Next.js handler + Socket.IO on one HTTP server | Persistent WebSockets need a long-running Node process |
| Realtime | Socket.IO | Rooms, reconnection and fallbacks built in |
| Styling | Tailwind CSS | Fast to build large, touch-friendly UI |
| Client state | Zustand | Small store for game state on the client |
| Validation | Zod | Checks every socket payload and game config |
| Database | Postgres + Prisma | Accounts, families, history, solo progress |
| Auth | Auth.js (Google, Facebook, email link) | Standard providers, Prisma adapter |
| Room state | In memory (v1) → Redis (when running more than one instance) | Simplest thing that works first |
| Handwriting (v3) | TensorFlow.js or ONNX Runtime Web + small EMNIST letter model | Runs on the phone, no API cost or delay |
| Offline | PWA manifest + service worker | Solo and one-device games work without data |
| Testing | Vitest (rules), Playwright (multi-browser room tests) | Rules are pure functions; rooms need real browsers |
| Logs and errors | Pino structured logs, Sentry | Debug live games |
| Hosting | One Docker container (AWS ECS Fargate, Fly.io or Railway) + managed Postgres | WebSockets need a long-running server, so not serverless |

**Note on Vercel:** serverless hosting can't keep WebSocket connections open. Hosting the whole app in one container avoids splitting it into two deployments.

## Project structure

One Next.js repo, not a monorepo. Code is split into four layers: `game-core` (pure rules), `rooms` (server-only realtime), `app` (pages) and `components` (UI).

```
wordshift/
  server.ts                  # Node entry: Next.js handler + Socket.IO on one HTTP server
  prisma/schema.prisma
  data/words/                # word lists, blocklist, prebuilt word graphs (see Dictionary)
  scripts/build-word-graph.ts
  src/
    app/                     # routes (see Pages and routes)
    game-core/               # pure TypeScript, no React, no I/O; runs in browser AND server
      types.ts               # GameState, Move, Config, Player
      rules.ts               # validateMove, applyMove
      scoring.ts
      modes/                 # classic.ts, target.ts, bomb.ts, sprint.ts
      presets.ts             # Easy / Normal / Hard
      dictionary.ts          # loads lists, isWord, neighbours
    rooms/                   # server only
      room-manager.ts        # create, join, leave, expire rooms
      room.ts                # one room: players, lifecycle, timers
      socket-handlers.ts     # Socket.IO event wiring + Zod checks
      game-module.ts         # interface future games implement
    components/
      board/                 # word tiles, ladder, timer, scoreboard
      input/                 # letter grid, keyboard, draw pad (v3)
      lobby/                 # join form, player list, QR code, invite link
    stores/                  # Zustand stores: local game, online room
    lib/                     # db.ts, auth.ts, socket-client.ts, safety.ts
  tests/                     # Vitest (game-core) + Playwright (rooms)
```

**The rule that keeps it simple:** `game-core` imports nothing from the other folders. Everything else may import from `game-core`.

## Game core

All WordShift rules live in `game-core` as pure functions: given a state and a move, return a new state or an error. The same code runs a pass-and-play game in the browser and an online room on the server.

```ts
// game-core/types.ts
export type AgeGroup = 'junior' | 'teen' | 'adult' | 'pro';

export interface Player {
  id: string;
  name: string;
  avatar: string;
  ageGroup: AgeGroup;
  score: number;
  lives?: number;            // Survival, Pass the Bomb
  hintsLeft: number;
}

export interface GameConfig {
  mode: 'classic' | 'target' | 'bomb' | 'sprint' | 'survival' | 'fastest';
  wordLength: 3 | 4 | 5 | 6;
  lettersPerTurn: 1 | 2;                                   // 2 = Wild Shift
  position: 'any' | 'first' | 'last' | 'firstOrLast' | 'notSameAsLast';
  turnSeconds: number | null;                              // null = no timer
  triesPerTurn: number | null;
  hints: number | null;                                    // per player; null = unlimited
  dictionary: 'kids' | 'everyday' | 'full';
  end: { kind: 'rounds' | 'words' | 'time' | 'target' | 'lastStanding'; value?: number };
  handicaps: boolean;
  targetWord?: string;
}

export interface Step { word: string; playerId: string | null; changedAt: number[]; ms: number; points: number }

export interface GameState {
  config: GameConfig;
  players: Player[];
  turnIndex: number;
  round: number;
  ladder: Step[];            // ladder[0] = start word
  usedWords: Set<string>;
  turnEndsAt: number | null; // epoch ms, set by whoever owns the clock
  status: 'playing' | 'finished';
}

export type Move =
  | { type: 'submit'; playerId: string; word: string; at: number }
  | { type: 'hint'; playerId: string }
  | { type: 'pass'; playerId: string }
  | { type: 'timeout'; at: number };

export type Result =
  | { ok: true; state: GameState; events: GameEvent[] }   // events: 'scored', 'checkmate', 'turnPassed', 'gameOver'…
  | { ok: false; reason: 'notAWord' | 'blocked' | 'used' | 'wrongPosition' | 'tooManyChanges' | 'notYourTurn' };
```

```ts
// game-core/rules.ts
export function createGame(config: GameConfig, players: Player[], dict: Dictionary, seed: number): GameState;
export function applyMove(state: GameState, move: Move, dict: Dictionary): Result;
export function effectiveRules(config: GameConfig, player: Player): TurnRules; // applies handicaps
```

**What `applyMove` checks for a submission, in order:**

1. It is this player's turn (or the mode allows everyone).
2. Same length; the number of changed letters equals the rule (1, or 1–2 in Wild Shift).
3. The changed positions are allowed for this player (after handicaps).
4. The word is in the chosen dictionary and not on the blocklist.
5. The word hasn't been used in this game.
6. Score it (scoring.ts), push to the ladder, advance the turn, and check for checkmate and game end.

**Randomness** (start words, modifier cards) comes from a seeded generator passed in, never `Math.random()`. Any game can then be replayed exactly from its seed and moves, which helps with debugging and tests.

## Rooms and realtime

Online games (phones only, TV + phones, remote, Arena) run in a **room** on the server. Phones send intents; the server runs `applyMove`, owns every timer and broadcasts the new state to everyone in the room.

**Room lifecycle**

1. `LOBBY`: players join and set name, avatar, age group. Host picks setup and preset.
2. `COUNTDOWN`: 3 seconds.
3. `PLAYING`: turns run until the end condition.
4. `ROUND_END`: scoreboard for a few seconds (Arena: after each word).
5. `GAME_OVER`: final scores and awards, game saved if the host is signed in. **Play again** returns to `LOBBY` with the same players.

**Socket events**

| Direction | Event | Payload | Who |
| --- | --- | --- | --- |
| Client → server | `room:create` | config, host name | Host |
| Client → server | `room:join` | code, name, avatar, ageGroup, playerToken? | Anyone |
| Client → server | `room:update-config` | partial config | Host, in LOBBY |
| Client → server | `game:start` / `game:pause` / `game:resume` | — | Host |
| Client → server | `game:submit` | word | Player on turn (everyone in Arena) |
| Client → server | `game:hint` / `game:pass` | — | Player on turn |
| Client → server | `player:kick` / `player:rename` | playerId | Host |
| Server → client | `room:state` | public room + game state snapshot | Everyone |
| Server → client | `game:rejected` | reason ("notAWord"…) | The submitting player only |
| Server → client | `game:event` | scored, checkmate, bomb, gameOver | Everyone (for animations and sounds) |

**Decisions that keep it simple**

- **Whole-state snapshots, not diffs.** A room's state is a few KB, so the server sends the full public state after every change. No sync bugs.
- **Timers send a deadline, not ticks.** The server sends `turnEndsAt`; each screen counts down locally. The server's own `setTimeout` fires the real `timeout` move.
- **Server time decides Arena races.** The first valid `game:submit` to reach the server wins; phone clocks are ignored.
- **One view per device.** The same `room:state` drives the phone controller and the TV view; each just shows different parts.

**Join links and codes**

- Room code: 4 letters from a consonant-only alphabet, also checked against the blocklist, so a code never spells a rude word.
- Invite link: `/j/KMBT` redirects to the room page with the code filled in. The QR code encodes the same link.
- Rooms close 2 hours after the last activity.

**Reconnecting**

- On join, the server issues a `playerToken`, stored in the phone's localStorage.
- If a phone drops (screen lock, network), it rejoins with the token and gets its seat and score back. Seats are held for 2 minutes.
- If the player on turn is gone when their timer runs out, the turn simply passes.
- If the host drops, host controls move to the next player who joined.

**Room engine is game-agnostic.** `rooms/` talks to a game only through the `GameModule` interface (create, applyMove, publicView, playerView, isFinished). WordShift is the first module; future suite games add a module and reuse rooms, lobby, timers, scoring display and history unchanged.

## Pages and routes

The app has about 14 routes. Local and solo games need no server after the page loads; online pages open a socket.

| Route | What it is | Needs |
| --- | --- | --- |
| `/` | Home: Play together, Play solo, Join a game | — |
| `/play/local` | One device, passed around: add players, pick preset, play | Browser only |
| `/play/online` | Create a room: pick setup and preset, get code, link and QR | Socket |
| `/j/[code]` | Invite link; redirects to `/r/[code]` | — |
| `/r/[code]` | The room on a phone: join form → lobby → controller and board | Socket |
| `/tv/[code]` | Big-screen view of a room (TV or laptop), no input | Socket |
| `/solo` | Solo hub: Journey, Daily Ladder, Endless, Practice | Browser only |
| `/solo/journey/[world]/[level]` | One Journey level | Browser; progress saved if signed in |
| `/solo/daily` | Today's Daily Ladder | Browser + fetch today's puzzle |
| `/family` | Family profile: members, avatars, age groups, favourite setups | Signed in |
| `/family/events` | Plan a game night; share the invite link | Signed in |
| `/history` and `/history/[gameId]` | Past games, full ladders, stats | Signed in |
| `/words` | Word Collection with meanings | Signed in |
| `/api/auth/[...nextauth]` | Auth.js | — |

**Server actions** handle all signed-in writes (save game, update family, save solo progress). The socket is used only for live rooms.

## Data model

Postgres stores only what outlives a game: accounts, families, finished games and solo progress. Live rooms never touch the database; a game is written once, when it ends.

| Model | Key fields | Notes |
| --- | --- | --- |
| `User` | id, name, email, image | Created by Auth.js; plus its `Account` and `Session` tables |
| `Family` | id, name, createdAt | A user can own or belong to several |
| `FamilyAdmin` | familyId, userId | Adults who can host and edit |
| `Member` | id, familyId, name, avatar, ageGroup, userId? | Saved players. Kids have no userId |
| `FavouriteSetup` | id, familyId, name, config (JSON) | "Friday Night: Normal, Classic, 6 rounds" |
| `FamilyEvent` | id, familyId, title, startsAt, inviteCode | Scheduled game nights |
| `Game` | id, familyId?, hostUserId?, setup, config (JSON), seed, ladder (JSON), startedAt, endedAt | The full ladder lives in JSON; enough to replay |
| `GamePlayer` | gameId, memberId?, displayName, score, rank, awards (JSON) | memberId empty for unsaved guests |
| `SoloProgress` | memberId, levelId, stars, bestScore, completedAt | One row per level played |
| `SoloStats` | memberId, dailyStreak, lastPlayedOn, bestEndless | Streaks and records |
| `WordFound` | memberId, word, firstSeenAt | Word Collection |
| `CustomWord` | familyId, word, approvedBy | Words approved through challenges |
| `DailyPuzzle` | date, start, target, par | One row per day |

Guests play without any rows. Solo progress for guests is kept in localStorage and can be **claimed** into a member when they sign in.

## Dictionary and word graph

Words are plain text files checked into the repo and turned into lookup sets and a neighbour graph at build time. No database, no API, no AI involved in accepting words.

**Files in `data/words/`**

- `full-3.txt` … `full-6.txt`: every accepted word by length, British and American spellings.
- `everyday.txt` and `kids.txt`: subsets for those dictionary levels.
- `blocklist.txt`: words never accepted or shown, in any mode.
- `meanings.json`: short definitions for solo play (from an openly licensed source such as WordNet; licence to confirm).

**Build step: `scripts/build-word-graph.ts`**

1. For each length, put every word into buckets by wildcard pattern: COLD goes into `_OLD`, `C_LD`, `CO_D`, `COL_`.
2. Words sharing a bucket are one letter apart, so they are neighbours. This is fast: no word-by-word comparison.
3. Write `graph-4.json` etc.: each word with its neighbours, per dictionary level.
4. Mark **start words**: words with at least 8 neighbours in that dictionary.
5. Precompute target pairs for Target Ladder and the Daily Ladder by breadth-first search, storing the shortest step count as the target.

**At runtime**

- `isWord` is a `Set` lookup. `neighbours(word)` reads the graph, used for hints, checkmate detection and "words you could have used".
- Server: loads all lists into memory at startup.
- Browser (local and solo): lazy-loads only the length and level in use, cached by the service worker for offline play.
- Family `CustomWord`s are merged in for that family's games.

## Auth, profiles and safety

Signing in is optional and handled entirely by Auth.js. Guests get a random guest ID cookie so a room can recognise them; nothing about them is stored in the database.

**Auth**

- Providers: Google, Facebook, and email link (sent with a transactional email service such as Resend). Apple added only if an iPhone app ships.
- Database sessions via the Prisma adapter.
- Rooms accept both: a signed-in host's game is saved to their family at `GAME_OVER`; a guest host's game is not saved.
- "Save me to this family": after a game, a guest taps it, the host approves, and a `Member` row is created.

**Permissions** (checked on the server, in socket handlers and server actions)

| Action | Allowed for |
| --- | --- |
| Start, pause, change rules, kick, rename | Room host |
| Submit, hint, pass | Player on turn (everyone in Arena) |
| Edit family, members, events | Family admins |
| View history | Family admins and members with an account |

**Safety** (all in `lib/safety.ts`, one place)

- Blocklist check on every submitted word, nickname, family and member name, and generated room code.
- Nickname rules: 1–16 characters, letters, numbers, spaces and emoji only.
- Rate limits per socket: at most 5 submits per second, 10 joins per minute per IP.
- Every socket payload parsed with Zod; anything invalid is dropped.
- No free-text chat; reactions are a fixed emoji set.
- Room codes are hard to guess (4 letters from 20 consonants, about 160,000 combinations) and rooms expire, but the host can also lock a room once everyone has joined.

## Deployment and scaling

Start with one container and one managed Postgres. Add pieces only when a load test or real traffic says so.

**Day one**

- One Dockerfile: `next build`, then `node server.js` runs Next.js and Socket.IO together.
- One instance behind a load balancer that supports WebSockets (an AWS Application Load Balancer does).
- Managed Postgres (RDS, Neon or Supabase). Migrations run with `prisma migrate deploy` on release.
- Static assets and word files served by Next.js and cached by a CDN.
- Environments: local (Docker Compose with Postgres), staging, production.

**When one instance isn't enough**, in this order:

| Step | Trigger | Change |
| --- | --- | --- |
| 1 | Arena load test shows CPU or memory pressure | Bigger instance; check the hot path (dictionary lookups are cheap, broadcasts to 100 phones are the cost) |
| 2 | Need more than one instance, or zero-downtime deploys | Redis holds room state; Socket.IO Redis adapter for cross-instance broadcasts; sticky sessions on the load balancer |
| 3 | Rooms and web traffic need to scale separately | Move `rooms/` + `game-core` into its own realtime service (it is already separate code, so this is a move, not a rewrite) |

**Before Arena ships (v4):** a load test with simulated players (a script opening 100 socket clients), measuring time from submit to broadcast.

**Monitoring:** structured logs with room code and player ID on every line; Sentry for client and server errors; a small metrics endpoint for active rooms, connected sockets and moves per minute (scraped into Grafana).

## Build order

Each release adds one layer of this architecture, matching the release plan in the pitch doc.

| Release | Architecture added |
| --- | --- |
| **v0 Prototype** | Next.js app, `game-core` (Classic mode), word files + graph build script, `/play/local`, solo Endless. No server code beyond pages. Vitest on rules. |
| **v1 Family Game Night** | `server.ts` + Socket.IO, `rooms/`, join links, codes and QR, `/r/[code]`, `/tv/[code]`, reconnect, remaining modes and presets, safety module, Playwright room tests, first deployment. |
| **v2 Profiles & Solo** | Postgres + Prisma, Auth.js, family pages, saving games at `GAME_OVER`, history, Solo Journey, Daily Ladder, streaks, meanings, PWA offline. |
| **v3 Draw It** | Draw pad component, on-device letter model, handicaps in `effectiveRules`. |
| **v4 Arena** | Simultaneous-submit mode, grace-window scoring, load test, Redis if needed. |

**Open questions**

- [ ] **Hosting:** AWS ECS Fargate (familiar, more setup) or Fly.io / Railway (faster to start)?
- [ ] **Word list source** and licence for the full list, the Kids list and meanings.
- [ ] **Guest solo progress:** keep it in localStorage only, or offer a no-sign-in sync code?
- [ ] **Daily Ladder:** generate puzzles ahead in a script, or hand-pick them weekly?
