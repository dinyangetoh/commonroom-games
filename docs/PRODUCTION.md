# Running Common Room Games in production

## What runs

One Node.js process (`server.ts`): Next.js pages **and** a Socket.IO server for live rooms, in a single container (`Dockerfile`). Rooms live in that process's memory.

## Where everything is stored today

| Data | Where | Survives a deploy? |
| --- | --- | --- |
| Live rooms (who's in, scores, the game in progress) | Server memory | **No.** A restart ends every live game night (recorded as "server_restart" in analytics) |
| The family on a device (names, pictures, ages) | Browser `localStorage` on that device | Yes, on that device only |
| "Rejoin this room" tokens | Browser `localStorage` | Yes |
| Last night's choices, theme | Browser `localStorage` | Yes |
| WordShift solo progress (Daily Ladder, Journey stars) | Browser `localStorage` | Yes |
| One-device game night in progress | Browser memory (`sessionStorage` for its setup) | No (by design) |
| Word lists, pictures, game content | Built into the app (`public/word-data`, `src/content`) | Yes |
| **Analytics** (visits, devices, game-night checkpoints) | **Postgres** if `DATABASE_URL` is set, otherwise daily files in `data/analytics/` | Postgres: yes. Files: only with a persistent disk |
| This device's anonymous id and current visit | Browser `localStorage` | Yes |
| Offline copy of pages, app files and word lists | The service worker's cache on each device | Yes (refreshed on each deploy) |

Nothing about the people playing leaves their device except analytics, which holds **no names**: an anonymous random id per device, age groups, game ids, counts and timings.

## Do we need a database?

- **For the MVP: yes, one small Postgres**, only for analytics. Container platforms (DigitalOcean App Platform, Render…) wipe the disk on every deploy, so the file option would lose the numbers.
- **Later: the same Postgres** holds accounts, families, history, Journey progress and stickers (brief phase 7). Nothing else is needed for that.
- **Not needed:** Redis, a queue, object storage (until families can save drawings).

## Where to host

| Option | Works as-is? | Notes |
| --- | --- | --- |
| **DigitalOcean App Platform** (recommended) | **Yes** | Deploys the Dockerfile, supports WebSockets, health checks, managed Postgres next to it. Spec in `.do/app.yaml`. Roughly $10–12/month for the app (1 GB) plus about $15/month for a managed Postgres, or Neon's free tier (check current pricing). |
| DigitalOcean Droplet | Yes | A $6–12/month VM running the container with Caddy or nginx in front for HTTPS. Cheapest, but you look after the server. |
| Fly.io / Render / Railway | Yes | Same container, also WebSocket-friendly. |
| **Vercel** | **No, not on its own** | Vercel runs Next.js as short-lived serverless functions and can't keep the Socket.IO server (and the rooms in memory) running. To use Vercel you'd either (a) host the pages on Vercel and the realtime server separately (e.g. on DigitalOcean), which means splitting the app and handling cross-origin sockets, or (b) replace Socket.IO with a hosted realtime service (Ably, Pusher, Liveblocks, PartyKit) and move room state out of memory. Both are real work; neither is needed to launch. |

**Database choice:** any Postgres works (the code uses `pg` with `DATABASE_URL`).
- DigitalOcean Managed PostgreSQL: same provider as the app, daily backups, private networking.
- Neon or Supabase: generous free tiers, also fine from DigitalOcean.

## Launch checklist

1. **Postgres:** create it (DigitalOcean Managed PostgreSQL 16, or Neon). The app creates its `analytics_events` table on start.
2. **App:** create the app from the Dockerfile with **exactly one instance** (rooms are in memory; two instances would split families across servers).
3. **Environment variables** (see `.env.example`):
   - `DATABASE_URL`: the database connection string.
   - `ADMIN_KEY`: a long random string; it opens `/admin`. Without it, `/admin` is locked in production.
   - `NODE_ENV=production`, `PORT=3000`.
4. **Domain and HTTPS:** add your domain in App Platform; certificates are automatic. WebSockets work over the same HTTPS address.
5. **Health check:** `/api/health` (already in the spec).
6. **Deploy when it's quiet.** Each deploy restarts the server and ends live game nights. Phones show "Reconnecting…" and families have to start a new room.
7. **HTTPS is required for "Add to home screen"** and the offline copy (service worker). App Platform gives you HTTPS automatically.
8. **Check after deploying:** open the site on two phones, start a TV night, play a round, then open `/admin` with the key and confirm the night appears.
9. **Before going public:**
   - A privacy notice: children play, so keep the analytics anonymous as it is now. Mind COPPA (US), UK GDPR / the Children's Code, and NDPR (Nigeria) if you add accounts.
   - A trademark check on "Common Room Games" (an unrelated "Common Room" company exists).
   - Fill in the AI-art tool and terms in `public/content/LICENSES.md`.

## Home-screen app (PWA)

The site installs like an app: `public/manifest.json` (name, icons, shortcuts for Game night / Join / One phone / Solo), `public/sw.js` (offline copy) and `public/offline.html`.

- **Android / Chrome / Edge / Samsung:** an *Add to home screen* card appears on the home page, plus the browser's own install menu.
- **iPhone / iPad (Safari):** the card shows the two steps (Share, then Add to Home Screen).
- **Offline:** pages the family has opened (home, one-phone game nights, solo) keep working; unvisited pages show a friendly offline page. Rooms on phones/TV need the internet.
- **During a game night** the screen is kept awake (Screen Wake Lock), so the TV or the phone on the table doesn't dim.
- **After a deploy** the service worker picks up the new version on the next visit. If you change `sw.js` itself, bump `VERSION` at its top so old caches are cleared.

## Reading the numbers

`/admin` (with `ADMIN_KEY`) shows, for the last 1–90 days:

- **How far nights get:** opened setup → opened a night → 2+ players → started a game → finished a game → finished 2+ → ended properly.
- **Where nights stopped:** e.g. "In the lobby (no game started)", "Stopped Odd One Out (round 3 of 8)", "Between games (after 2 games)".
- **Per game:** started, finished, given up, completion rate, average length, and whether people gave up in the first round, first half or second half.
- **Recent nights:** setup, players, games, how it ended.

- **Using the app:** visits, devices, time in the app, home-screen installs, by day, by device/OS/browser.
- **Timelines:** any night, visit or device, event by event.

Everything that is recorded, and why, is listed in [`docs/ANALYTICS.md`](ANALYTICS.md). The raw events are in the `analytics_events` table.

## Scaling later (not needed to launch)

One instance comfortably runs many family rooms. When it isn't enough: add the Socket.IO Redis adapter, sticky sessions and a shared room store, or move realtime to a hosted service. That's the point at which Vercel for the pages becomes easy too.
