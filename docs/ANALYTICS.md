# What Common Room Games records

This page is about analytics only. Families and progress are saved separately in the household tables (see `PRODUCTION.md`), and the two are never linked.

Anonymous by design: children play, so there are **no names, no accounts, no emails, no IP addresses stored, and no fingerprinting**. Every event is one row in `analytics_events` (Postgres) or one line in `data/analytics/YYYY-MM-DD.jsonl` (no database).

## Switching it off

- **"Count my visits"** on `/privacy` turns off visits, page views and pings on that device and forgets its id.
- Browsers that send **Global Privacy Control** are treated as switched off.
- Switched off, game-night checkpoints are still recorded, but with no device or visit id.
- *Delete our saved data* on `/family` also gives the device a new id.
- Raw events are deleted after 13 months (`ANALYTICS_RETENTION_DAYS`).

## The three ids

| Id | What it is | How it's made | Lifetime |
| --- | --- | --- | --- |
| **Device** (`clientId`) | One browser on one phone, tablet, laptop or TV | A random UUID saved in that browser's storage (`crg_device_id`) | Until the browser's site data is cleared. Installed (home-screen) apps keep it longest |
| **Visit** (`visitId`) | One stretch of using the app | A random UUID, started on the first activity and **ended after 2 minutes with no activity**. A screen that is part of a game night (phone, TV or one device) counts as active even with nobody tapping | Minutes to hours |
| **Game night** (`sessionId`) | One game night, from setup to "Play another game night" | A random UUID made by the setup page (or by the server for rooms) | One night |

"Device unique info" is that random id plus coarse details recorded once per visit (below). We don't read hardware ids, ad ids or the full user agent: browsers don't allow the first two, and the third is a fingerprinting risk.

## Events

### Using the app (sent from the browser)

| Event | When | Details kept |
| --- | --- | --- |
| `visit_started` | A new visit starts | device type (phone / tablet / desktop / tv), OS, browser, opened from the home screen or not, screen size as small / medium / large, language, time zone, touch, app version, where it came from (`pwa`, `shortcut`, referrer host or `direct`) |
| `page_view` | A page opens | the path, with room codes hidden (`/play/[code]`) |
| `visit_ping` | Every minute while the app is in use | the path, whether a game night is on |
| `app_installed` | Added to the home screen (Android/Chrome/Edge) | device details |

### Game nights (checkpoints)

Rooms on phones or a TV are recorded by the server; one-device nights by the browser.

| Event | Details kept |
| --- | --- |
| `setup_started` | which game's page it came from |
| `session_created` | setup (one device / TV + phones / phones only), number of players, age groups, the playlist of games, difficulty |
| `player_joined` | age group, the device that joined, whether it was the same screen |
| `game_started` | the game, game number tonight, players, helpers, settings preset |
| `intro_skipped` | the game |
| `round_reached` | the game, rounds (or turns) done out of total |
| `game_finished` | the game, how long it took, rounds |
| `game_abandoned` | the game, how far it got, why (host stopped it, night ended, page closed, room expired, server restart) |
| `session_ended` | games played, how long the night lasted |
| `session_dropped` | why it stopped without ending: `everyone_left` (no screen connected for 3 minutes), `idle` (nothing happened for 30 minutes), `page_closed`, `left_page`, `server_restart` |

## What you can answer from it (`/admin`)

- **Time in the app:** visits, average visit length, total hours, minutes per day.
- **Devices:** how many, how many came back on another day, phone / tablet / desktop / TV, OS, browser, how many added the app to their home screen and how many visits came from it.
- **Game nights:** how far nights get (funnel), where they stopped, players per night, games per night, households and returning households.
- **Per game:** started, finished, given up, completion rate, average length, and whether people gave up in the first round, the first half or the second half.
- **Timelines:** click *Timeline* on any night or visit (or *Device* for everything one device did) to see each event in order with the time since the start, e.g.

  ```
  +0:00  Opened the app on phone, Android, Chrome (from the home screen)
  +0:04  Opened /host
  +0:04  Opened Start a game night
  +0:41  Opened a one-device game night with 3 players: Odd One Out, Spot the Missing Piece
  +0:52  Started Odd One Out (game 1, 3 playing)
  +1:52  Still playing (6 min)
  +7:30  Finished Odd One Out in 6.6 min
  ```

The same timelines are available as JSON: `GET /api/admin/timeline?sessionId=…` (or `visitId=…`, `clientId=…`) with the `x-admin-key` header.

## Rooms expire

A live room closes, and its night is recorded as `session_dropped`:
- 3 minutes after the last screen disconnects (`everyone_left`), or
- after 30 minutes with no activity even if screens are still connected (`idle`).

The phone that rejoins within those 3 minutes gets its seat back.

## Querying directly

```sql
-- Average minutes per visit, by device type, last 30 days
SELECT s.data->>'deviceType' AS device, round(avg(extract(epoch FROM (e.last - s.at)) / 60)::numeric, 1) AS minutes
FROM analytics_events s
JOIN (SELECT visit_id, max(at) AS last FROM analytics_events WHERE visit_id IS NOT NULL GROUP BY visit_id) e USING (visit_id)
WHERE s.kind = 'visit_started' AND s.at > now() - interval '30 days'
GROUP BY 1;

-- One night, in order
SELECT at, kind, game_id, data FROM analytics_events WHERE session_id = '…' ORDER BY at;
```
