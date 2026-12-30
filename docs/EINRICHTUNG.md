# Einrichtung und Befehle

Für einen frischen Rechner oder ein anderes Werkzeug. Werte stehen hier nie, nur Namen und
Orte.

## Was wo liegt

| Ordner | Inhalt |
|---|---|
| `app/`, `server/` | Nuxt-Server: Startseite, Datenschutz, Konto löschen, Panel-Bild `/api/epaper.png` |
| `mobile/` | App für iPhone und Android (Expo) |
| `firmware/sparrow/` | Firmware der neuen Sparrows (PlatformIO). Teile und Aufbau: [HARDWARE.md](HARDWARE.md) |
| `firmware/sparrow_sensor/` | alte Sensoren mit ESP8266, laufen noch bei Luki |
| `firmware/hans_display/` | Panel-Firmware (ESPHome) |
| `supabase/` | Migrationen, Rückwege, Edge Functions `device` und `release`, Tests |
| `tools/karte/` | Quick-Start-Karte als PDF |

## Werkzeuge

Gebaut wird auf einem Mac mit Homebrew.

| Wofür | Werkzeug |
|---|---|
| Server, Datenbanktests | Node 20 oder neuer |
| iPhone-App | Xcode. Das echte iPhone braucht Lukis Apple-Konto |
| Android-App | JDK 17 und Android SDK, Befehle in [mobile/README.md](../mobile/README.md), rund 8 GB frei |
| Sparrow-Firmware | `brew install platformio`, für die Tests Python 3 und `openssl`. Mehr in [ENTWICKLUNG.md](../firmware/sparrow/ENTWICKLUNG.md) |
| Panel-Firmware | ESPHome 2026.8.0 in eigener Umgebung, rund 2 GB frei, siehe [README](../firmware/hans_display/README.md) |
| Karte | uv und Google Chrome |
| Supabase, Store-Builds | `npx supabase`, `npx eas-cli`, keine Installation nötig |

## Konten (alle bei Luki)

GitHub (Code), Vercel (Server, Projekt `hans-app`), Supabase (Daten und Anmeldung), Resend
(Mailversand, in Supabase eingetragen), Apple Developer, Google
Play. Ohne Schlüssel genutzt wird Open-Meteo (Wetter und Ortssuche).

## Was nicht im Repo liegt

| Was | Wo |
|---|---|
| Werte für den Server | Vercel → Environment Variables, lokal `.env` (Vorlage `.env.example`) |
| Werte für die App | `mobile/.env` (Vorlage `mobile/.env.example`) |
| Werte für das Panel | `firmware/hans_display/secrets.yaml` (Vorlage daneben) |
| Werte für alte Sensoren, Supabase-URL auch für die neue Sparrow-Firmware | `firmware/sparrow_sensor/secrets.h` (Vorlage daneben). Auch behalten, wenn die alten Sensoren aus sind |
| Öffentliche und geschützte Signaturschlüssel | `~/.config/luki-signing/`, Ersatz verschlüsselt in Lukis Google Drive |
| Signierwerkzeug | Projekt Vogelhaus, dort `tools/signer/bauen.sh`. Läuft nur auf Lukis Mac, mit dem Ersatzschlüssel kann `release.py` noch nicht signieren |
| Release-Token | macOS-Schlüsselbund, Eintrag `hans-release-token` |
| Sicherung der Messwerte | `~/Projects/Hans-Sicherung-2026-12-10` |

Geht der Mac verloren, sind zuerst nötig: der Ersatzschlüssel, die Werte aus Vercel und
Supabase und ein neuer Release-Token ([UPDATES.md](UPDATES.md)). Updates lassen sich dann erst
wieder signieren, wenn `release.py` den Ersatzschlüssel nutzen kann. Das steht im BACKLOG.

## Variablen

| Name | Wo | Wofür |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Server | Daten für das Panel-Bild. Der Schlüssel bleibt auf dem Server |
| `EPAPER_TOKEN` | Server | nur für Lukis Panel, bis es die neue Firmware hat |
| `HANS_PRIVACY_NAME`, `HANS_PRIVACY_ADDRESS`, `HANS_PRIVACY_EMAIL` | Server | Verantwortlicher auf der Datenschutzseite |
| `DEV_ALLOWED_HOSTS` | Server, nur lokal | Zugriff auf den Entwicklungsserver im WLAN |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` | App | nur der öffentliche Schlüssel, er steckt lesbar in der App |
| `EXPO_PUBLIC_SITE_URL` | App | Link zur Datenschutzerklärung |
| `EXPO_PUBLIC_DEMO` | App | `1` zeigt erfundene Daten |
| `HANS_SUPABASE_URL` | Sparrow, `release.sh` | Wohin das Image hochgeladen wird, ersetzt den Eintrag in `secrets.h` |
| `HANS_DEVICE_URL` | Sparrow-Firmware, beim Bauen | Ersetzt die feste Geräteadresse, nur zum Ausprobieren |
| `HANS_DEVICE_UPSTREAM` | Server | Wohin `/functions/v1/device` weiterreicht, leer: `SUPABASE_URL` |
| `HANS_RELEASE_TOKEN_SHA256` | Supabase, Function `release` | Prüft den Release-Token |

## Prüfen

Server, im Hauptordner (`npm install` beim ersten Mal):

```bash
npm test && npm run typecheck && npm run build
```

App:

```bash
cd mobile && npm install && npm test && npm run typecheck
```

Datenbank und Edge Functions, startet ein eigenes Postgres:

```bash
cd supabase/tests && npm install && npm test
```

Sparrow-Firmware:

```bash
cd firmware/sparrow && pio test -e native && pio run
```

Panel-Firmware, braucht einmal den Bau nach der [README](../firmware/hans_display/README.md):

```bash
firmware/hans_display/test/test.sh && ~/.esphome-venv/bin/esphome compile firmware/hans_display/hans-display.yaml
```

Eine automatische Prüfung bei GitHub gibt es nicht.

## Ansehen

| Was | Befehl |
|---|---|
| Server lokal | `npm run dev` |
| Panel-Bilder mit erfundenen Werten | `npm run panel:vorschau` |
| App im iPhone-Simulator | `cd mobile && npm run ios` |
| Karte als PDF | `tools/karte/karte.sh "Sparrow A3F2"` |

## Veröffentlichen

| Was | Wie | Wer |
|---|---|---|
| Server | Push auf `main`, Vercel baut und veröffentlicht sofort. Zurück: in Vercel den vorigen Stand wählen | nach grünen Tests |
| Datenbank | [DATENBANK-EINSPIELEN.md](DATENBANK-EINSPIELEN.md), vor dem Server, der sie braucht | nur Luki |
| Edge Functions | `npx supabase functions deploy …`, ebenda Schritt 10 | nur Luki |
| Sparrow-Firmware | `firmware/sparrow/release.sh --trocken`, dann ohne `--trocken`, nach dem Test `release.sh stable <Version>` | Luki, Touch ID |
| App | `eas build`, siehe [Checkliste](store/checkliste.md), Abschnitt 0. **Nur aus `mobile/`**, `eas` nie im Hauptordner aufrufen: Dort liegt die `.env` des Servers, `env:push` lüde sie hoch | Luki |
| Panel-Firmware | `firmware/hans_display/release.sh`, gleicher Ablauf wie beim Sparrow | Luki, Touch ID |
| Ein neuer Sparrow | `firmware/sparrow/flash.sh` am USB-Kabel | nur Luki |
| App | [store/checkliste.md](store/checkliste.md), beide Stores gleichzeitig | Luki |
