# Hans

A home climate monitor I built for my own flat: a handful of small sensors report
temperature, humidity and pressure into Supabase, a phone app shows the rooms, and a
battery-powered e-paper panel on the wall shows the current state without anyone having to
open a phone.

<img src="docs/screenshots/panel.jpeg" alt="The e-paper panel" width="420">

The Nuxt app in this repo renders the panel image and serves three small public pages: a
landing page, the privacy policy and the account deletion page. It used to be a web
dashboard too; the last version with it is commit `c3ca705`. The app for iPhone and Android
lives in [mobile/](mobile/README.md).

<!-- Demo video: upload the 30 s screen recording as a GitHub attachment and paste the
     resulting https://github.com/user-attachments/assets/... URL on its own line here. -->

## Why I built it

I wanted to know whether rooms were actually as stuffy as they felt, and existing
smart-home dashboards were either cloud-locked, ugly, or both. Building it myself also
meant one project that spans the whole stack — soldering sensors, an HTTPS POST from a
microcontroller, row-level security in Postgres, a phone app, and server-side image
rendering for a display that cannot run JavaScript.

The e-paper panel is the part I like most. It has no renderer of its own: it wakes on a
timer, fetches a finished 800×480 PNG from `/api/epaper.png`, paints it, and sleeps
again. All layout and dithering happen on the server, so a design change ships by
redeploying the server rather than reflashing hardware.

## How it fits together

```
Sparrow sensors                Supabase
ESP32-C3 + BME280        ──▶   Postgres + RLS   ──▶   phone app (Expo)
HTTPS POST every 5 min                          ──▶   Nuxt server: /api/epaper.png ──▶ e-paper panel
                                                                                       ESPHome, deep sleep
```

## Tech stack

| Layer | What |
|---|---|
| Phone app | Expo / React Native |
| Server and public pages | Nuxt 4 (Nitro routes, static-text pages without client JavaScript) |
| Data and accounts | Supabase (Postgres, Auth, RLS) |
| E-paper rendering | Server-side SVG → PNG via `@resvg/resvg-js` + `pngjs`, dithered to the panel palette |
| Sensor firmware | C++ / Arduino on a battery-powered XIAO ESP32-C3 with a BME280. Wi-Fi setup over Bluetooth, signed updates. The first generation (ESP8266 + BME280 + BH1750) is still running |
| Display firmware | ESPHome on a Seeed reTerminal E1002 |
| Hosting | Vercel |

## Setup

You need Node 20+, a Supabase project, and (optionally) the hardware.

1. **Install and configure**

   ```bash
   npm install
   cp .env.example .env
   ```

2. **Fill in `.env`** — `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from your project's
   API settings. Both stay on the server and are only used for the e-paper endpoint, which
   reads without a user session. `EPAPER_TOKEN` is any long random string; it only stands
   for the panel that predates per-device keys. The `HANS_PRIVACY_…` values fill in the
   contact on the privacy and deletion pages.

3. **Create the schema** — a `devices` table and a `sensor_readings` table
   (`sparrow_id`, `metric`, `value`, `recorded_at`), with RLS enabled: insert-only for
   the anon role. The sensors write there. The migrations in `supabase/migrations/` build
   households, accounts and the e-paper data on top
   ([steps, in German](docs/DATENBANK-EINSPIELEN.md)).
   Optionally a `birdhouse_visits` table (`day` date, `visits` int, `recorded_at`
   timestamptz default now()) with RLS. The birdhouse camera Pi appends a row whenever a
   day's count changes; the panel header shows today's count, before 09:00 yesterday's,
   followed by the total of the last seven days, that one included.

4. **Run it**

   ```bash
   npm run dev
   ```

   `/api/epaper.png` draws one image per display and household ([previews](docs/panel/)).

5. **Hardware (optional)** — parts and assembly of a sensor are in
   [docs/HARDWARE.md](docs/HARDWARE.md), its firmware in
   [firmware/sparrow/README.md](firmware/sparrow/README.md), the panel in
   [firmware/hans_display/README.md](firmware/hans_display/README.md) (all in German). The
   first-generation sensors use `firmware/sparrow_sensor/`: copy `secrets.example.h` to
   `secrets.h` and fill it in. `secrets.h` and the panel's `secrets.yaml` are git-ignored.

## Working on it

Everything needed to continue is in this repo, in German: [working rules](docs/ARBEITSWEISE.md),
[setup, commands and releases](docs/EINRICHTUNG.md), [decisions and why](docs/ENTSCHEIDUNGEN.md),
[current state](docs/STATUS.md) and [what comes next](docs/BACKLOG.md).

## Current state

This is a personal project that runs in my flat, not a product. Being honest about where
it stands:

- **Working:** sensor ingestion and the full e-paper pipeline including battery reporting
  and deep sleep.
- **Built, not yet run on hardware:** the new sensor generation with Bluetooth setup and
  over-the-air updates. The sensors in use today are the first generation.
- **Tests, but no CI:** `npm test` (panel images), `npm run typecheck`,
  `supabase/tests` (database) and `mobile`.
- **Not hardened for public deployment.** Each panel identifies itself with its own key, of
  which the database stores only the hash; the pre-migration panel still uses a shared token.

## License

[MIT](LICENSE).

The illustrations in `public/hans/` and `mobile/assets/hans/` are AI-generated and are not
covered by the MIT license above. The sign-in email loads `public/hans/good.png` straight from
this repository, so the file has to stay where it is.
