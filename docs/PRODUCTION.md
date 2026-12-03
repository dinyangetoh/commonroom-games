# Running Common Room Games in production

## What runs

One Node.js process (`server.ts`): Next.js pages **and** a Socket.IO server for live rooms, in a single container (`Dockerfile`). Rooms live in that process's memory.

## Where everything is stored today

| Data | Where | Survives a deploy? |
| --- | --- | --- |
| **The family** (first names, picture, age group) | **Postgres** (`household_docs`), with an offline copy on each device | Yes |
| **Solo progress** (Journey stars, Daily Ladder streak and results, best scores, words found, family words) | **Postgres**, with an offline copy | Yes |
| **Last night's choices** (setup, who played, games) | **Postgres**, with an offline copy | Yes |
| **Analytics** (visits, devices, game-night checkpoints) | **Postgres** (`analytics_events`) | Yes |
| Live rooms (who's in, scores, the game in progress) | Server memory | **No.** A restart ends live game nights (recorded as "server_restart") |
| "Rejoin this room" tokens, theme, install-card dismissed | Browser `localStorage` | Per device, by design (short-lived or a device preference) |
| One-device game night in progress | Browser memory | No (by design) |
| Offline copy of pages, app files and word lists | The service worker's cache | Refreshed on each deploy |

Without `DATABASE_URL` (development), households go to `data/households.json` (`HOUSEHOLD_FILE`) and analytics to `data/analytics/`. The server warns at start if that happens in production.

### Households: saving without accounts

There's no sign-up. The first time a device has something worth saving, the server creates a **household** and signs that browser in with a random token in an **httpOnly cookie** (`crg_hh`, 400 days, renewed on every visit; page scripts can't read it, and Safari doesn't wipe it after 7 days the way it wipes `localStorage`). Only a SHA-256 hash of the token is stored.

- **Family code:** on `/family` a parent can get a 12-character code (`XXXX-XXXX-XXXX`, about 59 bits). Entering it on another phone, tablet or a cleared browser joins that device to the household. Making a new code replaces the old one. Only its hash is stored. Tries are limited to 10 per 10 minutes per IP.
- **Two devices at once:** the server merges every save (people by newest change, removals remembered; best stars and scores kept; words found combined), so nothing is lost.
- **Offline:** changes are kept on the device and sent when it reconnects.
- **Existing players:** anything saved only in a browser before this change is uploaded automatically on their next visit.
- **Delete:** `/family` → *Delete our saved data* removes the household, its devices and documents from the database (and the copy on that device).
- **Tables:** `households`, `household_devices`, `household_docs`; created on start, like the analytics table.
- **Not linked to analytics:** analytics device ids and household ids are separate, so the numbers stay anonymous.

## Do we need a database?

- **Yes, one small Postgres**, for families, progress and analytics. Container platforms (DigitalOcean App Platform, Render…) wipe the disk on every deploy, so the file fallback would lose everything.
- **Later: the same Postgres** holds accounts (if added), history and stickers. Nothing else is needed for that.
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
   - **A privacy notice.** The database now holds children's **first names**, picture choice and age group, plus their game progress, tied to a household (no emails or accounts). Say what is kept, why, for how long, and how to delete it (`/family`). Mind COPPA (US), UK GDPR / the Children's Code, and NDPR (Nigeria). Consider deleting households not seen for 18 months (`household_devices.last_seen_at`).
   - Back up the database (DigitalOcean Managed PostgreSQL does daily backups).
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
