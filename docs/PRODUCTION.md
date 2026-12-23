# Running Common Room Games in production

## What runs

One Node.js process (`server.ts`): Next.js pages **and** a Socket.IO server for live rooms, in a single container (`Dockerfile`). Rooms live in that process's memory.

## Where everything is stored today

| Data | Where | Survives a deploy? |
| --- | --- | --- |
| **The family** (picture and age group per person, by random id) | **Postgres** (`household_docs`), with an offline copy on each device | Yes |
| **Names** | **Only on the family's devices.** Postgres holds them encrypted with the family code, which the server never sees | Yes (encrypted) |
| **Solo progress** (Journey stars, Daily Ladder streak and results, best scores, words found, family words) | **Postgres**, with an offline copy | Yes |
| **Last night's choices** (setup, who played, games) | **Postgres**, with an offline copy | Yes |
| **Analytics** (visits, devices, game-night checkpoints) | **Postgres** (`analytics_events`) | Yes |
| Live rooms (who's in, scores, the game in progress) | Server memory | **No.** A restart ends live game nights (recorded as "server_restart") |
| Family code, family words, "rejoin this room" tokens, theme, install-card dismissed | Browser `localStorage` | Per device, by design |
| One-device game night in progress | Browser memory | No (by design) |
| Offline copy of pages, app files and word lists | The service worker's cache | Refreshed on each deploy |

There is no file fallback: **the server refuses to start** if it can't reach the database or the tables aren't there, and says which (`npm run db:up` or `npm run db:deploy`).

### The database: Prisma and migrations

- **Schema:** `prisma/schema.prisma` (4 tables: `households`, `household_devices`, `household_docs`, `analytics_events`). The app talks to Postgres through Prisma 7 (`@prisma/adapter-pg`); the Prisma client is generated into `src/generated/prisma` (not committed) before `dev`, `build`, `test` and `typecheck`.
- **Migrations:** `prisma/migrations/`. The app never creates or changes tables itself; `npm run db:deploy` (`scripts/db-deploy.ts`) applies pending migrations. On App Platform a `PRE_DEPLOY` job (`migrate` in `.do/app.yaml`) runs it before each new version goes live.
- **Databases from before Prisma:** the first migration (`20261211000000_init`) is written so it's safe on tables the old code created. `db:deploy` notices a database with the tables but no migration history, completes any missing tables, indexes and keys, and records the migration as applied. Data is kept.
- **Changing the schema:** edit `schema.prisma`, run `npm run db:migrate -- --name what_changed` (creates and applies a migration locally), commit the new folder in `prisma/migrations/`. The next deploy applies it. Never edit a migration that has been deployed.
- **Locally:** `npm run db:up` starts PostgreSQL 18 (the production version) in Docker (port 5433, see `docker-compose.yml`); `npm run dev` then migrates and starts. With `DATABASE_URL` unset, development uses that database. `npm run db:studio` browses the data; `npm run db:status` shows pending migrations.
- **Tests** run against a real Postgres: a fresh `crg_test` database on the same Docker Postgres, migrated with `db:deploy` before the run (`TEST_DATABASE_URL` to use another; its name must contain "test", because it's dropped and recreated).
- **TLS for migrations:** Prisma's migration engine only checks the database's certificate when told `sslaccept=strict`; `db:deploy` builds that URL from the same `DATABASE_SSL`, `DATABASE_CA_CERT` and `DATABASE_SSL_STRICT` settings as the app (`src/server/db-config.ts`), so both check the certificate the same way.

### Households: saving without accounts, names kept off the server

There's no sign-up. The first time a device has something worth saving, the server creates a **household** and signs that browser in with a random token in an **httpOnly cookie** (`crg_hh`, 400 days, renewed on every visit; page scripts can't read it, and Safari doesn't wipe it after 7 days the way it wipes `localStorage`). Only a SHA-256 hash of the token is stored.

- **What the server holds per person:** a random id, the picture (an emoji) and the age group. **Never the name**: the server drops any `name` field a device sends, and family words are dropped from solo progress.
- **Family code:** every household gets one automatically: 16 characters (`XXXX-XXXX-XXXX-XXXX`, about 79 bits), **made on the device**. From it the device derives:
  - a lookup hash, sent to the server to find the household (the server stores a hash of that);
  - an AES-GCM key (PBKDF2, 150,000 rounds) that encrypts each name, bound to its person's id.
  The server and anyone who copies the database see only ciphertext. The code is shown on `/family` on every device that has it.
- **A new device:** enter the code on `/family`. The family, progress and (decrypted on the device) names come over. Without the code, a device that still has the cookie sees the people as pictures and asks "Who's this?".
- **A new code** (if the old one got out): names are re-encrypted with it, the old code stops working, and every other device is signed out until the new code is entered there. Signed-out devices don't start a second household.
- **Two devices at once:** the server merges every save (people by newest change, removals remembered; best stars and scores kept; words found combined; encrypted names per person).
- **Offline:** changes are kept on the device and sent when it reconnects.
- **Existing players:** families saved only in a browser are uploaded on the next visit, with their names moved to the device-only list and the encrypted backup.
- **Delete:** `/family` → *Delete our saved data* removes the household, its devices and documents, and gives the device a new analytics id.
- **Retention:** a daily job deletes households no device has opened for 18 months (`HOUSEHOLD_RETENTION_DAYS`) and analytics events older than 13 months (`ANALYTICS_RETENTION_DAYS`).
- **Tables:** `households`, `household_devices`, `household_docs`; created by the migrations (see above).
- **Not linked to analytics:** analytics device ids and household ids are never joined. Keep it that way.
- **Needs HTTPS:** the family code uses the browser's WebCrypto, which only works on HTTPS (or localhost). On a plain-HTTP address (e.g. a laptop on the home Wi-Fi in development) names simply stay on each device.

## Do we need a database?

- **Yes, one small Postgres**, for families, progress and analytics. The app won't start without it. (Container platforms such as App Platform wipe the disk on every deploy, which is why there's no file fallback.)
- **Later: the same Postgres** holds accounts (if added), history and stickers. Nothing else is needed for that.
- **Not needed:** Redis, a queue, object storage (until families can save drawings).

## Where to host

| Option | Works as-is? | Notes |
| --- | --- | --- |
| **DigitalOcean App Platform** (recommended) | **Yes** | Deploys the Dockerfile, supports WebSockets, health checks, managed Postgres next to it. Spec in `.do/app.yaml`. $5/month for the app (512 MB; the server peaked at about 240 MB under load in testing) plus the migration job's few seconds per deploy. The database is the shared managed cluster (check current pricing). |
| DigitalOcean Droplet | Yes | A $6–12/month VM running the container with Caddy or nginx in front for HTTPS. Cheapest, but you look after the server. |
| Fly.io / Render / Railway | Yes | Same container, also WebSocket-friendly. |
| **Vercel** | **No, not on its own** | Vercel runs Next.js as short-lived serverless functions and can't keep the Socket.IO server (and the rooms in memory) running. To use Vercel you'd either (a) host the pages on Vercel and the realtime server separately (e.g. on DigitalOcean), which means splitting the app and handling cross-origin sockets, or (b) replace Socket.IO with a hosted realtime service (Ably, Pusher, Liveblocks, PartyKit) and move room state out of memory. Both are real work; neither is needed to launch. |

**Database choice:** any Postgres 15+ works (the code uses Prisma with `DATABASE_URL`).
- **DigitalOcean Managed PostgreSQL** (what the spec uses): the shared cluster `main-db-javencloud-fra-svr1` (PostgreSQL 18, Frankfurt; the app runs in Frankfurt too). This app has its own database `commongames` and user `commongames_admin` on it. Daily backups with point-in-time recovery, TLS required, and only trusted sources may connect.
- **Sharing the cluster:** other apps' users can't read this app's tables (they belong to `commongames_admin` and nothing is granted to others), but by default they can *connect* to the `commongames` database; step 1.3 below closes that. The cluster's connections, memory and backups are shared too: this app opens at most 6 connections per running copy (up to about 13 for a moment during a deploy, while the old and new versions and the `migrate` job overlap). A point-in-time restore brings back the whole cluster, every app's database, as a new cluster.
- Not used: an App Platform dev database (cheaper, but DigitalOcean recommends managed databases for production and documents no backups for dev ones).
- Neon or Supabase would also work from DigitalOcean (`DATABASE_SSL_STRICT=true` instead of the CA).

## Launch checklist

1. **Postgres** (once, before creating the app; the spec attaches the existing cluster `main-db-javencloud-fra-svr1`):
   1. In the cluster's *Users & Databases* tab, check that the database **`commongames`** and the user **`commongames_admin`** exist (add them if not). The names must match `db_name` and `db_user` in the spec.
   2. Let that user create tables. Since PostgreSQL 15 only a database's owner can by default, and DigitalOcean doesn't document what a user made in the panel gets. Connect as `doadmin` to the **`commongames`** database (*Connection details* → user `doadmin`, database `commongames`, copy the `psql` command; your IP must be a trusted source) and run:
      ```sql
      GRANT USAGE, CREATE ON SCHEMA public TO "commongames_admin";
      ```
      If `psql` answers `WARNING: no privileges were granted`, `doadmin` doesn't own the schema; run `\dn+ public` and keep the output for the fix. If you skip this and it was needed, the `migrate` job stops with this exact instruction. The app uses `commongames_admin`, not `doadmin`, as DigitalOcean recommends.
   3. Keep the other apps on the cluster out of this database (same `psql` session):
      ```sql
      REVOKE CONNECT ON DATABASE commongames FROM PUBLIC;
      GRANT CONNECT ON DATABASE commongames TO "commongames_admin", doadmin;
      ```
   4. Leave trusted sources on. Attaching the cluster adds this app as a trusted source next to the apps already there. Add your own IP temporarily when you need `psql` or `pg_dump`, and remove it afterwards.
2. **App:** create the app from the Dockerfile with **exactly one instance** (rooms are in memory; two instances would split families across servers). On DigitalOcean, `doctl apps create --spec .do/app.yaml` sets up the app and the `migrate` job and attaches the cluster; it deploys the `main` branch of `dinyangetoh/commonroom-games` on every push.
   - **Check the first deploy's `migrate` job log** (Activity → the deployment → `migrate`). It should end with "All migrations have been successfully applied" or "No pending migrations". DigitalOcean's docs don't say whether a failed pre-deploy job stops the release, so don't assume it does: if the job failed, the new version will refuse to start rather than run without tables.
   - **If the job says the user "can't create tables"**, run the `GRANT` from step 1.3 and redeploy.
   - **If the job can't reach the database at all** (a timeout), check that the app is listed in the cluster's trusted sources. DigitalOcean documents that builds can't reach a cluster with trusted sources on; it doesn't say whether pre-deploy jobs can (they should, being part of the app).
3. **Environment variables** (see `.env.example`; the spec fills in all but `ADMIN_KEY`):
   - `DATABASE_URL`: the database connection string.
   - `DATABASE_CA_CERT`: the database's CA certificate, so the app and the migrations check they're talking to the real database (`${db.CA_CERT}` on App Platform, the "CA certificate for managed databases"). If the log ever says "DATABASE_CA_CERT isn't a PEM certificate", it wasn't filled in: the connection is still encrypted but the certificate isn't checked. For Neon or Supabase use `DATABASE_SSL_STRICT=true` instead.
   - `DATABASE_URL` and `DATABASE_CA_CERT` are app-level variables in the spec, so the web service and the `migrate` job both get them.
   - `ADMIN_KEY`: a long random string; it opens `/admin`. Without it, `/admin` is locked in production.
   - `NODE_ENV=production`, `PORT=3000`.
   - `NEXT_PUBLIC_SITE_URL`: the public address (`https://commonroom.games`), set as a literal in the spec. It's baked into the pages when the image is built (sitemap, link previews), and App Platform doesn't give `${APP_URL}` to a Dockerfile build, so it can't come from there. The Dockerfile declares it with `ARG` so the build sees it; any new `NEXT_PUBLIC_*` variable needs an `ARG` line too. Changing it needs a rebuild, not just a restart.
4. **Domain and HTTPS:** add `commonroom.games` in App Platform (Settings → Domains) and point its DNS there; certificates are automatic. WebSockets work over the same HTTPS address.
5. **Health check:** `/api/health` (already in the spec).
6. **Deploy when it's quiet.** Each deploy restarts the server and ends live game nights. Phones show "Reconnecting…" and families have to start a new room.
7. **HTTPS is required for "Add to home screen"** and the offline copy (service worker). App Platform gives you HTTPS automatically.
8. **Check after deploying:** open the site on two phones, start a TV night, play a round, then open `/admin` with the key and confirm the night appears.
9. **Before going public:**
   - **The privacy page** (`/privacy`) says what is kept, why, for how long and how to delete it. Have a lawyer check it, and the choice of counting visits by default with an off switch (Global Privacy Control is respected), against COPPA (US), UK GDPR / the Children's Code, the EU's ePrivacy rules if you serve the EU, and NDPR (Nigeria).
   - **Backups:** the managed cluster takes daily backups with point-in-time recovery; check the retention period in the cluster's *Backups* tab. For a copy outside DigitalOcean (worth having before a risky schema change), allow your IP in trusted sources, then `pg_dump "<connection string>" -Fc -f crg-$(date +%F).dump`.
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
