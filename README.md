# Hans

A home climate monitor I built for my own flat: a handful of ESP8266 sensors report
temperature, humidity, pressure and light into Supabase, a phone app shows the rooms, and a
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
ESP8266 + BME280/BH1750  ──▶   Postgres + RLS   ──▶   phone app (Expo)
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
| Sensor firmware | C++ / Arduino on ESP8266, BME280 (temp/humidity/pressure) + BH1750 (lux) |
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

5. **Hardware (optional)** — flashing instructions for the panel are in
   [firmware/hans_display/README.md](firmware/hans_display/README.md). For a sensor, copy
   `firmware/sparrow_sensor/secrets.example.h` to `secrets.h` in the same folder, fill in
   your Wi-Fi credentials, your Supabase URL and anon key, and a `SPARROW_ID` that exists
   in the `devices` table. Both `secrets.h` and the panel's `secrets.yaml` are git-ignored.

## Current state

This is a personal project that runs in my flat, not a product. Being honest about where
it stands:

- **Working:** sensor ingestion and the full e-paper pipeline including battery reporting
  and deep sleep.
- **Tests, but no CI:** `npm test` (panel images), `npm run typecheck`,
  `supabase/tests` (database) and `mobile`.
- **Not hardened for public deployment.** Each panel identifies itself with its own key, of
  which the database stores only the hash; the pre-migration panel still uses a shared token.

## License

[MIT](LICENSE).

The illustrations in `public/hans/` and `mobile/assets/hans/` are AI-generated and are not
covered by the MIT license above. The sign-in email loads `public/hans/good.png` straight from
this repository, so the file has to stay where it is.
