# Common Room Games — Redesign Brief

Dec 2, 2026 · Brief for Claude Code · Owner: @David Inyang-Etoh

Read this together with `WordShift — Game Pitch & Feature Spec.md` and `WordShift — Architecture Design Spec (Next.js).md`. Where this brief and those specs disagree, this brief wins.

## 0. What you are doing

Turn the existing WordShift app into **Common Room Games**, a suite for families, friends and events: one app, one room, several short party games that a 4-year-old, parents and grandparents (or a hall of 100) can play together on one evening without anyone re-joining. WordShift becomes one game in the suite.

The work has two parts:

1. **Shared systems** that every game uses: players and devices, family profiles, age groups and difficulty, game styles, rewards, leaderboards, levels and content packs.
2. **A screen redesign** around a "game night" (a session of several games) instead of a single WordShift game.

**What already exists and must keep working**

- WordShift rules in `src/game-core/` (pure functions, 22 passing tests). Do not change WordShift gameplay while moving it.
- Socket.IO rooms in `src/rooms/` with reconnect, host migration, shared-phone seats (`sharedByPlayerId`), lock and kick.
- One-device pass-and-play (`/play/local`), solo modes (`/solo/*`), TV view (`/tv/[code]`), invite links (`/j/[code]`).
- The visual style: cream background, ink text, coral/amber/teal accents, bevelled tiles, rounded display font (`src/app/globals.css`). This becomes the suite design system.

**Ground rules**

- Stay in the current single Next.js + Socket.IO app (one process, one container). Do **not** introduce NestJS, a monorepo, or Redis in this work. Split folders, not deployables.
- Every game is a pure reducer. The engine owns sockets, timers, reconnects, the room lifecycle and session scoring.
- Every prompt a player must understand is **pictured and spoken**. A 4-year-old cannot read "Tap anything BLUE".
- Build in phases (section 9). Each phase ends with something the family can play.

## 1. The lineup

| Game | Core skill | Round style | Phone input | Min age | Status |
| --- | --- | --- | --- | --- | --- |
| **WordShift** | Spelling, vocabulary | Take turns | Letter tiles / draw a letter | 6+ | Built |
| **Odd One Out** | Logic, talking | Everyone answers at once | Tap 1 of 3–6 pictures | 4+ (3 choices) | New |
| **Spot the Missing Piece** | Visual memory | Show → hide → answer | Tap 1 of 3–6 pictures | 4+ | New |
| **Color & Shape Hunt** | Focus, fast fingers | Everyone answers at once | Tap all matching tiles in a grid | 4+ | New |
| **Finish the Doodle** | Imagination | Everyone creates → reveal → awards | Draw on a starter outline | 4+ | New |

**First release ships 3 games:** WordShift, Odd One Out, Spot the Missing Piece. Together they cover take-turns, everyone-at-once and show-hide-answer, so the engine is proven on three different round styles. Color & Shape Hunt and Finish the Doodle follow.

**Design changes to the original game ideas (already agreed)**

- Spot the Missing Piece: players **tap** the missing item from picture choices. No drawing it; a 4-year-old's drawing of a duck can't be scored.
- Odd One Out: one intended answer, plus a **host override** to accept a different answer the family argues for ("Fish has no legs, we'll allow it!").
- Finish the Doodle: **awards, not votes**. Every drawing wins something (Funniest, Most Colourful, Wildest, Best Animal…). Nobody gets zero.

## 2. Vocabulary

Use these names in code and UI copy.

| Term | Meaning |
| --- | --- |
| **Family** | A saved group owned by a signed-in adult. Has members and admins. |
| **Member** | A saved person in a family: name, avatar, age group. Kids are members, never accounts. |
| **Guest** | A person playing without being saved. |
| **Player** | A person taking part in a session (a member or a guest). Has a score. |
| **Device** | A screen connected to the room. Holds 0–3 players. |
| **Host** | The player (or device) running the session: picks games, starts, pauses, overrides. |
| **Room** | The live connection everyone joins once with a code. Lives for the whole evening. |
| **Session** (Game Night) | One evening in one room: several games, one "Tonight's Champions" result. |
| **Game** | One play of one game module inside a session. |
| **Round** | One question, scene, word or drawing inside a game. |
| **Level** | A Journey level: one game with fixed settings, content and star goals. |
| **Content pack** | Pictures, words, prompts or outlines a game draws rounds from. |

## 3. Shared systems

These are the heart of the brief. Every game uses them; no game re-implements them.

### 3.1 Accounts and family profiles

- **Guests by default.** Anyone can host or join without signing in.
- **Sign-in is for the adult who wants to keep things:** members, history, Journey progress, stickers. Providers: Google and email link (Auth.js, already planned in the architecture spec).
- **Kids never have accounts or emails.** They exist as members of a family. They pick a picture avatar; no typing needed.
- **"Who's playing?" picker:** a device that has seen a family before shows its members as big avatar buttons. One tap adds a player.
- **Store behind an interface.** Build a `ProfileStore` with a localStorage implementation now (guest families on this device). The Postgres implementation comes in phase 7. Screens must not care which one is active.
- **Privacy:** store age group, not birth date. No free-text from kids beyond a nickname (blocklist-checked). Drawings are not stored unless the family is signed in, and are never public.

### 3.2 Players are not devices

A 4-year-old has no phone. One tablet may be passed round. Model these separately from the start.

**Setups** (same four as WordShift):

| Setup | Devices | How it plays |
| --- | --- | --- |
| One device | 1 phone/tablet | All players on one device. Turn-based games use "Pass to Ada" screens. Everyone-at-once games run as quick turns: each player gets their own round, and the timer starts when they tap **I'm ready**. |
| Phones only | Everyone's phones | Each phone shows the board and its own controls. The host's phone also has host controls. |
| TV + phones | TV/laptop + phones | The TV shows the shared board, prompts and results. Phones are controllers. |
| Remote | Phones/laptops in different places | Like phones only, over a video call. |

**Shared devices (1 device, 2–3 players):**

- **Turn-based games:** each player on the device plays their own turns. The phone shows a big avatar banner: "Ada's turn".
- **Everyone-at-once games:** only one player per device can answer in the time window. Default: the youngest player on the device answers and the adult becomes a **Helper** (shown with a helper badge, no score, can point and talk but not tap). The host can swap who answers between games.
- A player below a game's minimum age can always join as a Helper on someone's device for that game.

The current `RoomPlayerSeat.sharedByPlayerId` is the starting point. Replace it with an explicit `Device { id, socketId, playerIds[] }` and `Player { id, deviceId, role: "player" | "helper", … }`.

### 3.3 Age groups

| Age group | Ages | Default treatment |
| --- | --- | --- |
| Little | 4–5 | Fewest choices, no penalties, longest timers, everything read aloud |
| Junior | 6–9 | Fewer choices, ×2 time in turn-based games, unlimited hints |
| Teen | 10–14 | ×1.5 time, 3 hints |
| Adult | 15+ | Preset as chosen |
| Pro | Opt-in | Harder than the preset (e.g. WordShift last-letter only, ×0.5 time) |

`Little` is new. WordShift stays 6+; a Little player joins WordShift as a Helper.

### 3.4 Complexity

Difficulty works in four layers. Each layer only adjusts the one before it.

1. **Knobs.** Each game declares its settings in a Zod schema: number of choices, view time, grid size, word length, timer, and so on.
2. **Presets.** Each game maps Easy / Normal / Hard to knob values. The host picks one suite-wide difficulty, and each game applies its own preset.
3. **Per-player adjustment.** Each game has an age table that adjusts knobs for each player (`ageAdjust(config, ageGroup)`). Everyone plays the same round together; a Little player might see 3 choices on their phone while Grandpa sees 6.
4. **Levels.** A Journey level fixes the knobs and content for that level (section 3.8). Per-player adjustment still applies on top.

The host's setup screen shows only the preset. Individual knobs sit behind a **Custom** panel, as in WordShift today.

### 3.5 Game styles and input types

The engine provides the **round patterns**; games choose one and add their rules.

| Pattern | Flow | Used by |
| --- | --- | --- |
| **Take turns** | One player acts while others watch; turn passes | WordShift |
| **Everyone at once** | All players answer in a time window; speed can add points | Odd One Out, Color & Shape Hunt, WordShift Arena |
| **Show → hide → answer** | Everyone sees, it disappears, everyone answers | Spot the Missing Piece |
| **Create → reveal → award** | Everyone makes something, the TV reveals each one, players give awards | Finish the Doodle |

Any game can also be played in one of three **scoring styles**, chosen by the host:

- **Everyone for themselves** (default for Party).
- **Teams** (e.g. Kids vs Grown-ups, or parent + child pairs). Team score = sum of members.
- **Co-op** (the family against the game): one shared score and a 1–3 star rating. Default for Journey.

**Input types** are built once in `src/ui-kit/inputs/`, each with a phone version and a TV version:

| Input | Phone | TV |
| --- | --- | --- |
| `PictureChoice` | 3–6 large picture buttons | The same pictures large, then highlights the answer |
| `TileGrid` | 3×3 to 5×5 tappable tiles, multi-select | Rule card plus who has finished |
| `LetterTiles` | WordShift tiles, letter grid, keyboard (exists today) | Word tiles and ladder (exists today) |
| `DrawCanvas` | Canvas with optional starter outline, colours, undo | Gallery reveal |
| `AwardPicker` | Award tokens to hand out to other players' entries | Award ceremony |

Phone tap targets are at least **64px**; picture choices at least **120px**. Inputs must work one-handed on a 375px-wide phone.

### 3.6 Rewards

No coins, shops, ads, purchase prompts or loot boxes. Kids play this.

| Reward | Earned by | Shown |
| --- | --- | --- |
| **Points** | Round results, defined per game | In-game scoreboard |
| **Awards** | End of each game: every player gets at least one in Easy and in family sessions | Game Over screen, session recap |
| **Stars (1–3)** | Co-op and Journey levels, on the family's combined result | Journey map, level result |
| **Stickers** | Milestones: first game of each type, first 3-star level, 5 game nights, 7-day solo streak, seasonal events | Each member's Sticker Book |
| **Streaks** | Family streak (played together this week); solo daily streak (exists) | Home and profile |

Stickers belong to members, so kids collect them across game nights. Each sticker is a content item (picture + name + rule), so new stickers ship like levels.

### 3.7 Scores and leaderboards

Games score on different scales (WordShift words are worth far more than an Odd One Out tap), so **a session never adds raw game scores together**.

- **In-game scoreboard:** each game's own points, live after each round (as today).
- **Session points ("Tonight's Champions"):** at the end of each game, the engine turns placements into session points. Suggested values: 1st = 10, 2nd = 7, 3rd = 5, everyone else who played = 3. Helpers get none. Ties share the higher value. Finish the Doodle gives every artist the same points (awards only). Each game returns its placements; the engine does the conversion.
- **Family Hall of Fame** (signed in): per member: game nights played, wins, stars, stickers, favourite game, personal bests. For members under 10, show **personal bests and stickers first**, with rankings shown only if a parent turns them on in settings.
- **Arena / events:** TV shows the top 10; each phone shows "You're 23rd of 87" (as in the WordShift spec).
- **No public or global leaderboards.** A shareable result card (like the Daily Ladder's) is the only thing that leaves the family.

### 3.8 Family Journey and content releases

A Candy Crush-style map the family plays through **together**, mixing all the games. Levels and packs are **content, not code**.

- **Worlds** of about 10 levels, each themed ("Kitchen", "Animals", "Our Neighbourhood", "Christmas"). Levels inside a world mix the games and get harder in small steps.
- **Stars come from the family's combined result**, so kids help rather than lose.
- **Level file** (`public/content/levels/<world>/<level>.json`, validated with Zod):

```json
{
  "id": "w1-l7",
  "world": "w1",
  "title": "Breakfast Table",
  "game": "spot-the-missing",
  "config": { "objects": 6, "viewSeconds": 7, "choices": 4 },
  "content": "pack:kitchen-v1",
  "scoring": "coop",
  "stars": { "1": 300, "2": 500, "3": 700 }
}
```

- **Releasing new levels = adding JSON and content packs.** In this work they ship in `public/content/`. Later the same files move to a CDN with no code change, so the loader must read them by URL.
- WordShift's existing World 1 (`JOURNEY_WORLD_1` in `src/game-core/presets.ts`) converts to level files in this format.
- A world unlocks when the family has enough stars in the previous one.

### 3.9 Content packs

Three of the new games run on **pictures**. One consistent illustration style matters more than quantity.

```ts
interface PictureItem {
  id: string;              // "apple-red"
  label: string;           // "Red apple" (also what read-aloud says)
  image: string;           // URL to SVG/PNG
  colours: Colour[];       // ["red"]
  shape?: Shape;           // "circle"
  categories: string[];    // ["food", "fruit"]
  minAge: AgeGroup;
  locales?: string[];      // ["ng"] for local packs
}
```

- Packs: `animals`, `kitchen`, `toys`, `vehicles`, `shapes-colours`, and a local **Naija everyday** pack (jollof, agege bread, a danfo bus, a mango tree). Kids recognise what they see every day.
- **Spot the Missing Piece scenes are generated** from pack items with a seeded random layout. No hand-drawn scenes.
- **Art source (decided): AI-generated and lightly cleaned up,** following the style guide and prompt template from the design spec, so every game looks like one product. Record the tool used and its terms in `public/content/LICENSES.md`.
- Odd One Out sets and Finish the Doodle outlines/prompts are hand-written JSON in the same pack format.

### 3.10 Read-aloud, accessibility and safety

- **Read-aloud on by default when a Little or Junior player is in the session.** Every prompt, rule card, player turn and result is spoken (`src/lib/speech.ts` already wraps Web Speech). Every prompt also has an icon. Each screen has a speaker button to repeat.
- **Colour is never the only cue,** except where colour *is* the rule (Color Hunt). There, tiles also carry their shape, the TV shows the colour swatch with its name, and a parent setting swaps colour rules for shape/category rules.
- **Sound and haptics** for right, wrong, time running out and wins, with one mute toggle.
- **Safety:** blocklist on all names (exists); no chat, fixed emoji reactions (exists); the host can hide any drawing before it is revealed on the TV; host controls to pause, remove or rename a player (exist).

## 4. The engine contract

Refactor `src/rooms/` into a game-agnostic `src/engine/`. Today `room.ts` imports `wordShiftModule` directly and reads WordShift fields; after this work the engine must not import any game.

```ts
interface GameModule<Config, State, Action> {
  id: string;                          // "wordshift", "odd-one-out"
  title: string;
  icon: string;                        // suite icon id
  accent: string;                      // design token name, see section 7
  minAge: AgeGroup;
  pattern: "turns" | "simultaneous" | "showHideAnswer" | "createRevealAward";
  inputs: InputType[];
  supports: { setups: Setup[]; scoring: ScoringStyle[]; maxPlayers: number };

  configSchema: ZodSchema<Config>;
  presets: Record<"easy" | "normal" | "hard", Config>;
  ageAdjust(config: Config, age: AgeGroup): Config;      // per-player knobs
  howToPlay: { steps: string[]; spoken: string; demo?: string };

  init(ctx: GameContext, config: Config, content: ContentPack): State;
  onAction(state: State, playerId: string, action: Action, ctx: GameContext): Result<State>;
  onTimer(state: State, timerId: string, ctx: GameContext): Result<State>;
  onHost(state: State, command: HostCommand, ctx: GameContext): Result<State>; // e.g. accept alternative answer

  hostView(state: State): HostView;                      // TV: never includes answers before reveal
  playerView(state: State, playerId: string): PlayerView; // phone: only what that player may see
  isFinished(state: State): boolean;
  placements(state: State): Placement[];                 // engine converts to session points
  awards(state: State): Award[];
}
```

- `GameContext` carries `now`, a seeded random generator, the players with their age groups and roles, and the session scoring style. No `Date.now()` or `Math.random()` inside games.
- Timers are requested by the game (`ctx.setTimer(id, at)`) and fired by the engine, both online and in one-device mode.
- **One-device mode runs the same module in the browser** through a `LocalRoom` with the same interface as the server room. No game has separate local logic.
- **Secrets:** `hostView` and `playerView` must never contain the answer before the reveal. Add a test per game that asserts this.

**Room lifecycle**

`LOBBY → GAME_INTRO (10 s "how to play", spoken) → PLAYING → GAME_OVER → BETWEEN_GAMES (host picks next) → … → SESSION_END`

Players stay connected through the whole session. Joining mid-session is allowed in `LOBBY` and `BETWEEN_GAMES`.

**Folder layout (same repo, same app)**

```
src/engine/            rooms, devices, players, lifecycle, timers, session scoring, reconnect, LocalRoom
src/ui-kit/            shell chrome + inputs/ (phone and TV versions of each input type)
src/content/           Zod schemas and loaders for packs, levels, stickers
src/profiles/          ProfileStore interface + localStorage implementation
src/games/wordshift/   module adapter over existing game-core, screens
src/games/odd-one-out/
src/games/spot-the-missing/
src/games/color-hunt/
src/games/finish-the-doodle/
src/games/registry.ts  the list of installed games
public/content/        packs/, levels/, stickers/, LICENSES.md
```

Each game folder holds `module.ts` (the reducer), `config.ts` (schema, presets, age table), `Controller.tsx` (phone), `Tv.tsx` (big screen) and tests. Adding a game means adding one folder and one line in `registry.ts`. Move WordShift's `src/game-core/` to `src/games/wordshift/core/` unchanged.

## 5. Game specs (new games)

### 5.1 Odd One Out

- **Round:** TV shows 4 pictures (3–6 by difficulty) and says "Which one doesn't belong?". Everyone taps one on their phone within the timer. Reveal: the odd one pops out, and the TV shows and says the reason ("The bicycle isn't an animal"). Then a 10-second **"Tell the room why!"** moment.
- **Host override:** during the reveal the host can tap **Allow** on another picture. Everyone who picked it scores as if correct.
- **Knobs:** choices 3–6, timer 10–30 s, set difficulty (concrete categories like animals vs vehicles, up to abstract ones like "things that float").
- **Age adjust:** Little sees 3 choices (one wrong option removed) and +10 s; Junior 4; Teen and up the full set.
- **Scoring:** correct +10; speed bonus +1 to +5 by order among correct answers; allowed alternative +10.
- **Content:** sets of `{ items[], oddId, reason, alternatives?: [{ id, reason }], minAge }`.
- **Awards:** Sharpest Eye, Fastest Answer, Best Argument (host gives this one after an override).

### 5.2 Spot the Missing Piece

- **Round:** a scene of N objects appears (on the TV, or on each phone when there's no TV) for the view time, then blanks for 1 s, then returns with one object gone. Phones show picture choices; players tap the missing one.
- **Knobs:** objects 4–10, view time 10 s → 4 s, choices 3–6, distractor similarity (Hard uses lookalike distractors).
- **Age adjust:** the view time is shared on a TV, so age changes only the number of choices (Little 3, Junior 4, Teen and up 6). With no TV, Little also gets +3 s of viewing on their own phone.
- **Scoring:** correct +10, speed bonus by order.
- **Content:** any picture pack. Scenes are generated with a seeded layout.
- **Awards:** Elephant Memory, Quickest Spotter.

### 5.3 Color & Shape Hunt

- **Round:** TV shows a rule card with an icon and voice: "Tap everything BLUE", "Tap the TRIANGLES", "Tap the ANIMALS"; for older players, combined rules like "BLUE ANIMALS". Each phone gets its **own** randomised grid with 2–5 matches. The round ends when the timer runs out or everyone has finished.
- **Knobs:** grid 3×3 → 5×5, matches 2–5, timer, rule types (colour, shape, category, combined), distractor similarity.
- **Age adjust:** Little 3×3 with colour or shape rules only; Junior 4×4; Teen and up 4×4 or 5×5 with combined rules.
- **Scoring:** +2 per correct tile; finishing all gives +5 to the first finisher, then +3, then +1; a wrong tile −1 (no penalty for Little and Junior).
- **Scale:** the best game for large events; it must handle Arena-sized rooms.
- **Awards:** Eagle Eye, Lightning Fingers, Perfect Round.

### 5.4 Finish the Doodle

- **Round:** every phone shows the same starter outline (a circle with two ears, a triangle on a square) and a pictured, spoken prompt ("Turn this into an animal"). Everyone draws for 60–90 s. The TV reveals drawings one at a time (the host can hide any before it shows). Each player then hands out award tokens to other players' drawings on their phone. Any drawing still without an award gets "Brave Artist".
- **Knobs:** draw time, prompt complexity, starter outline complexity, colours available.
- **Scoring:** awards only. Every artist gets the same session points.
- **Content:** outlines (SVG paths) and prompts with icons.
- **Storage:** drawings exist only in the room's memory unless a signed-in family chooses to save them to its history.

### 5.5 WordShift in the suite

- Rules unchanged. It becomes `src/games/wordshift/` with a module adapter.
- In a session it uses the turn-based pattern; its own Pass the Bomb, Sprint and Arena modes stay available inside WordShift's setup.
- Little players join as Helpers.
- WordShift's solo modes (Daily Ladder, Endless, Practice, Journey) stay at `/solo` and become the "WordShift" section of the Solo hub.

## 6. Screens

The redesign is organised around a **game night**, not a single game. Build phone-first (375px), then TV (1920×1080, readable from 3 m), then desktop.

### 6.1 Route map

| Route | Screen | Device |
| --- | --- | --- |
| `/` | Home | Any |
| `/host` | Start a game night (setup → who's playing → choose games) | Host device |
| `/host/[code]` | Host console (lobby, between games, controls) | Host phone/laptop |
| `/tv/[code]` | Big screen (lobby, intros, rounds, results, session end) | TV/laptop |
| `/join`, `/j/[code]` | Join (code → who are you) | Phone |
| `/play/[code]` | Controller (waiting, game input, results) | Phone |
| `/local` | One-device game night (all of the above on one device) | Phone/tablet |
| `/journey`, `/journey/[world]` | Family Journey map and world | Any |
| `/solo` | Solo hub (WordShift solo now, more later) | Any |
| `/family` | Members, avatars, age groups, admins | Signed in / device family |
| `/family/hall-of-fame` | Stats, personal bests, sticker books | Signed in / device family |
| `/family/history` | Past game nights | Signed in |
| `/settings` | Parent settings | Host |
| `/signin` | Google / email link | Any |

Existing WordShift routes (`/play/local`, `/play/online`, `/r/[code]`) redirect to the new flow once it works.

### 6.2 Shared chrome (in `src/ui-kit/`)

- **GameHeader:** game icon and accent, game name, "Round 3 of 8", timer ring.
- **PromptCard:** icon, short text, speaker button; spoken automatically when it appears.
- **PlayerStrip:** avatars, with a "answered" tick (no answers shown), "on turn" ring, helper badge, disconnected state.
- **HandoffScreen:** "Pass to Ada" (exists in WordShift; make it generic).
- **ResultReveal:** the answer, who got it, points floating up.
- **GameOver:** winner headline with tie explanation (`ResultHeadline` exists), awards, session points gained.
- **ReactionBar:** fixed emoji set (exists).

### 6.3 Screen-by-screen

**Home (`/`)**
- Primary: **Start game night**. Secondary: **Join a game** (room code field), **Family Journey**, **Play solo**.
- A game shelf: one card per installed game with icon, accent colour, a one-line description and an age badge ("4+").
- If the device knows a family: "Welcome back, the Inyang-Etohs" with member avatars and the family streak.

**Start a game night (`/host`)**, three steps on one page, each skippable with a sensible default:
1. **Where are you playing?** One device · Phones only · TV + phones · Remote.
2. **Who's playing?** Saved member avatars to tap; **Add guest** (name or avatar only, plus age group as pictures: a toddler, a child, a teen, an adult). In phones-only and TV modes, people can also join from their own phones in the lobby.
3. **What shall we play?**
   - **Party:** pick games for a playlist, or **Surprise us**, which picks games suited to the youngest player present. Shows each game's length estimate.
   - **Family Journey:** continue the next level on the map.
   - Suite difficulty (Easy / Normal / Hard) and scoring style (Everyone for themselves / Teams / Co-op). Custom knobs behind a disclosure.

**Lobby: host console (`/host/[code]`) and TV (`/tv/[code]`)**
- TV: big QR code, 4-letter code, invite link, joined players popping in with their avatars, grouped by device. "Up next" game card.
- Host console: the same list, with move-to-device, make-helper, rename, remove, lock room, **Start**.

**Join (`/join`, `/j/[code]`) and Controller (`/play/[code]`)**
- Code entry (or straight from the link) → **Who are you?** (saved family avatars if known, else name + avatar + age group as pictures) → **Add another player on this phone** → waiting screen showing the player's avatar and "Up next: Odd One Out".
- During games the controller shows only what that player needs: the input, their own timer, and a big "Your turn" / "Watch the TV" state. The TV holds the shared board.

**Game intro (TV and phones)**
- 10 seconds: game icon, 3 pictured steps, spoken summary, optional 5-second demo animation. Host can skip.

**In-game**
- Each game supplies `Tv.tsx` and `Controller.tsx` inside the shared chrome. In phones-only mode the controller also shows the shared board above the input.

**Between games (`BETWEEN_GAMES`)**
- TV: Tonight's Champions so far (session points), awards from the last game.
- Host console: **Next game** (playlist order), **Pick a different game** (shelf filtered by who's playing), **Play again**, **End game night**.

**Session end (`SESSION_END`)**
- TV: Tonight's Champions podium, everyone's awards, stickers earned (each with a small celebration), the family streak.
- Host: **Save to our family** (prompts sign-in if a guest), **Play again**, **Share result card**.

**Family Journey (`/journey`)**
- Scrolling map of worlds; level nodes show game icon, stars and lock state. Tapping a level opens a sheet: the game, the goal ("Find the missing toy 5 times"), star thresholds, **Play** (starts a session with that level).
- Level result: family stars, which goal was met, **Next level**.

**Family (`/family`, `/family/hall-of-fame`, `/family/history`)**
- Members: avatar, name, age group, admin flag; add/edit/remove.
- Hall of Fame: per member, personal bests and Sticker Book first; rankings only when enabled for under-10s.
- History: past game nights with games played, champions and highlights (WordShift ladders, doodles if saved).

**Parent settings (`/settings`)**
- Default difficulty and scoring style, read-aloud, sound and haptics, colour-blind mode, show rankings for under-10s, content packs on/off (e.g. Naija everyday), manage saved drawings.

### 6.4 States every screen must handle

Loading · empty (no family yet, no history) · disconnected and reconnecting · host left (host moved to next player) · paused · player removed · room locked · room expired. Use friendly, pictured copy; never show raw errors.

## 7. Visual design

- **Keep the WordShift look as the suite system:** cream background `#FAF7F0`, ink `#1C1936`, muted ink `#5C5876`, warm borders `#E8E0D2`, bevelled tiles, rounded display font, pop and float-up animations. Move these into named tokens in `globals.css` and a `src/ui-kit/tokens.ts`.
- **One accent per game,** used for its card, header and highlights:

| Game | Accent | Existing token |
| --- | --- | --- |
| WordShift | Coral `#EE5A3B` | `--coral` |
| Odd One Out | Teal `#0F766E` | `--teal` |
| Spot the Missing Piece | Amber `#F5A623` | `--amber` |
| Color & Shape Hunt | Indigo (new) | add |
| Finish the Doodle | Berry/pink (new) | add |

  New accents must pass WCAG AA contrast for text on white and work on the dark TV theme.
- **Suite brand:** the suite is called **Common Room Games** (decided). Inside the app the shared room is "the Common Room" ("Join the Common Room: KOLA"). Keep the name in one constant. The wordmark, icons and final theme came back from Claude Design as theme 3a "Storybook": see `docs/design-handoff/README.md`. **Its tokens replace the colours listed above**; where the hand-off and this section disagree on visuals, the hand-off wins.
- **TV theme:** dark (as the current TV page), large type (prompt text ≥ 48px, picture choices ≥ 200px), nothing important in the outer 5% of the screen.
- **Kid-first touch:** 64px minimum targets, 120px picture choices, no long-press or tiny close buttons, one main action per screen.
- **Celebration:** confetti and sound on wins, stars and stickers; gentle (no harsh buzzers) on wrong answers.

## 8. Data model additions (for phase 7, design the types now)

Extend the architecture spec's Postgres model:

| Model | Key fields |
| --- | --- |
| `Member` | add `ageGroup: "little" \| …`, `stickers` (via `MemberSticker`) |
| `Session` | id, familyId?, setup, scoringStyle, startedAt, endedAt, champions (JSON) |
| `SessionGame` | sessionId, gameId, config (JSON), seed, actionLog (JSON), placements (JSON), awards (JSON) |
| `JourneyProgress` | familyId, levelId, stars, bestScore, completedAt |
| `Sticker` / `MemberSticker` | sticker content id; memberId, stickerId, earnedAt |
| `SavedDrawing` | sessionGameId, memberId, image URL, createdAt (opt-in only) |

Storing each game's seed and action log lets any game be replayed exactly.

## 9. Build phases

Each phase ends with something playable at home and all tests passing.

| Phase | Deliverable | Done when |
| --- | --- | --- |
| **0. Extract the engine** | `src/engine/` with the `GameModule` contract, devices/players/helpers, lifecycle, LocalRoom; WordShift moved to `src/games/wordshift/` behind an adapter | All existing WordShift tests pass unchanged; `src/engine` imports nothing from `src/games`; WordShift plays the same online and on one device |
| **1. Suite shell** | Tokens and ui-kit chrome; Home, Start a game night, Lobby, Join, Controller, Between games, Session end; session points; local `ProfileStore` with members | A session of two WordShift games runs on TV + phones and on one device, with Tonight's Champions at the end |
| **2. Odd One Out** | Module, `PictureChoice` input, host override, first picture pack, read-aloud | Family plays Party mode: WordShift + Odd One Out in one session without re-joining; a Little player plays with 3 choices |
| **3. Spot the Missing Piece** | Module, generated scenes, show-hide timing, per-age choices | First release: 3 games, all 4 setups |
| **4. Color & Shape Hunt** | Module, `TileGrid` input, colour-blind mode, tested with 30 simulated players | Plays in a 30-player room without lag |
| **5. Finish the Doodle** | Module, `DrawCanvas` with outlines, reveal, `AwardPicker`, host hide | Every drawing ends with at least one award |
| **6. Family Journey + rewards** | Level schema and loader, World 1 mixing all games, map, family stars, stickers, Sticker Book | A family completes World 1 and earns stickers; new levels ship by adding JSON only |
| **7. Accounts** | Auth.js, Postgres, Postgres `ProfileStore`, history, Hall of Fame, claim local data on sign-in | A signed-in family sees members and progress on any device |

**Tests required in every phase:** reducer unit tests per game (pure, seeded); a test per game that `hostView`/`playerView` never leak the answer before the reveal; an engine test for shared devices and helpers; a Playwright run of a full session (host, TV and two phones) once phase 1 lands.

## 10. Out of scope for this brief

- NestJS, monorepo packages, Redis, multiple instances.
- 100-player Arena load testing (keep games Arena-capable, test at 30).
- Payments, subscriptions, ads, native app stores.
- SentenceShift and other future games beyond the five.
- Public or global leaderboards.

## 11. Decisions and open questions

**Decided (Dec 2, 2026)**

- Name: **Common Room Games**. Before public launch, run a trademark search (Nigeria, UK, US) and secure domains; "Common Room" is also the name of an unrelated business software company.
- First release: WordShift, Odd One Out, Spot the Missing Piece.
- Youngest players: 4 (Little = 4–5).
- Art: AI-generated, following the design spec's style guide.
- Visual theme: chosen by Claude Design from the design spec; Claude Code builds to its tokens.

**Still open**

1. **Finish the Doodle and Tonight's Champions:** equal points for every artist (recommended), or no session points at all?
2. **Local packs:** which everyday Nigerian items, foods and places should the first Naija pack include?
3. **Rankings for under-10s:** off by default (recommended) or on?
