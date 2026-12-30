# Umzug von Hans auf horst

Vorbereitung, Termin: Anfang Januar 2027 (siehe unten). Stand 30. Dezember 2026. Luki: „bereite hier schonmal vor, dass wir das
supabase projekt lokal auf horst hosten wollen mittelfristig“.

horst ist ein eigenes Projekt (`~/Projects/horst`, Raspberry Pi 5 zu Hause). Server, Backup und Tunnel
gehören dorthin, sein Plan führt den HANS-Umzug als Phase 5 („erst nach 2-3 stabilen Wochen“). Hier steht,
was Hans dafür braucht und was sich in diesem Repo ändern muss. Vercel bleibt (Web-App und Panel-Bild),
umziehen sollen Datenbank, Konten, Fotos, Firmware-Images und die vier Edge Functions.

## Entschieden (Luki, 30. Dezember 2026)

Ablauf aus Sicht von horst samt Fragen: `~/Projects/horst/docs/HANS.md`.

| Frage | Entscheidung |
|---|---|
| Dürfen Munk-Konten Hans benutzen? | Nein, nur Eingeladene (`hans.app_users`) |
| „Konto löschen“ | Nur Hans-Daten löschen, das Konto bleibt, wie bei Munk |
| Neue Freunde | Die Einladung legt das Konto an. Wer ein Gerät für eine eigene Wohnung bekommt, den legt Luki an |
| App-Adresse vorher umschaltbar machen? | Ja |
| Eigene Datenbankrolle für Vercel? | Nein, Vercel bekommt den Hauptschlüssel (er öffnet dann auch Munk) |
| Geheimnisse der Functions je App trennen? | Nein |
| Welche Konten ziehen mit? | Alle |
| Rückweg in die Cloud | 48 Stunden |
| Termin | Luki: „noch anfang januar“ |

## Früh erledigen: eine eigene Geräteadresse

Die Supabase-Adresse steckt fest in der Sparrow-Firmware (beim Bauen gesetzt) und in der Panel-Firmware
(`secrets.yaml`). Ein Gerät erreicht den neuen Server nur, wenn es vorher, solange die Cloud noch läuft,
ein Update bekommen hat. Verschenkte Geräte, die gerade aus sind, verpassen das.

**Entschieden (Luki, 30. Dezember 2026, „Ja, vorbereiten“):** `hans-sparrows.liminalbloomlabs.com` reicht
`/functions/v1/device` an Supabase durch (`server/routes/functions/v1/device.ts`). Sparrow und Panel
melden nur noch dorthin, beim Umzug ändert sich `HANS_DEVICE_UPSTREAM` in Vercel, an den Geräten nichts.
Die Download-Adresse für Updates zeigt weiter direkt auf den Speicher.

Seit dem 30. Dezember auf `main`. Die Durchreichung antwortet unter `hans-app-nine.vercel.app` (GET 405, ein
falscher Geräteschlüssel 401), seit demselben Tag auch unter der eigenen Domain mit Zertifikat und Umleitung von
`http`. An keinem Gerät ist etwas geprüft. Reihenfolge:

1. Durchreichung live: erledigt.
2. Domain in Vercel, CNAME in Cloudflare als „DNS only“: erledigt (Luki).
3. Domain geprüft: erledigt.
4. Sparrow: Version erhöhen, an `F67C` flashen, Einrichtung und Meldung prüfen, dann als Update mit
   Rückfall. `release.sh` bricht ab, solange die Adresse nicht antwortet.
5. Panel: in `secrets.yaml` `hans_device_url` auf die neue Adresse, `hans_supabase_url` auf Supabase,
   dann Release. **Erst nach Schritt 3**, ein Panel prüft die Adresse nicht vorab.

Die Geräte hängen an dieser Domain, sie muss bezahlt bleiben.

Geräteschlüssel und Update-Kanäle liegen in der Datenbank und ziehen mit ihr um. Die Signaturschlüssel
der Updates hängen nicht am Server.

## Was sonst bricht

Aus dem Code und den Dateien von horst gelesen, nichts davon auf horst ausprobiert.

| Stelle | Problem | Abhilfe |
|---|---|---|
| `supabase/functions/device` | Die Download-Adresse für Updates entsteht aus `SUPABASE_URL`, self-hosted ist das intern `http://api-gw:8000`. Sparrows lehnen alles ohne `https` ab | In der Function die öffentliche Adresse einsetzen (`SUPABASE_PUBLIC_URL`, in der Cloud nicht gesetzt, dort ändert sich nichts) |
| Sparrow-Einrichtung | Die Internetprüfung fragt per `http://` und erwartet eine Umleitung auf `https://`. horst antwortet mit 403 (am 30. Dezember geprüft), die Einrichtung meldet dann „Server nicht erreichbar“ | Umleitung statt 403, entweder auf horst oder bei Cloudflare. Entfällt, wenn die eigene Geräteadresse bei Vercel bleibt |
| Registrierung | Hans hat offene Registrierung mit E-Mail-Bestätigung, horst nur auf Einladung (Konten gelten dort für alle Apps) | Entschieden, siehe oben |
| Mail | Die Anmeldung läuft über Codes per Mail, auf horst geht noch kein Versand | Resend auf horst, vorher die Anmelde-Bremse dort |
| App (iOS, Android) | Adresse und öffentlicher Schlüssel sind eingebaut | Neuer Build mit beiden Werten, rechtzeitig an alle verteilt. Alle melden sich neu an (neuer Signaturschlüssel) |
| Vercel | Das Panel-Bild liest mit dem Service-Schlüssel. Der gilt auf horst für **alle** Apps, auch Munk | Bleibt so (Luki, 30. Dezember) |
| Alte D1 Minis (`firmware/sparrow_sensor`) | Schreiben direkt per REST in die alte Tabelle, mit Cloud-Adresse und Schlüssel | Vorher umstellen (Migration 12), sie ziehen nicht mit |
| Datenschutzseite | Nennt den heutigen Betrieb | Texte vor dem Umzug anpassen |

## Was horst bereitstellen muss

- Schema `hans` in `PGRST_DB_SCHEMAS`, erst **nach** dem Einspielen (ein fehlendes Schema legt dort die ganze
  API lahm).
- `pg_cron`, `pg_net`, Vault. Im Vault `hans_project_url` und `hans_plants_cron_secret` neu anlegen.
- Buckets `hans-pflanzen` und `hans-firmware` samt Dateien. Die Dateien kommen nicht mit dem Datenbank-Abzug.
  Ob weitere Buckets im Cloud-Projekt liegen (APK), vorher nachsehen.
- Edge Functions `device`, `release`, `plants-identify`, `plants-cron` mit `ANTHROPIC_API_KEY`,
  `HANS_RELEASE_TOKEN_SHA256`, `HANS_PLANTS_CRON_SHA256`. `FUNCTIONS_VERIFY_JWT` ist dort aus:
  `plants-identify` prüft die Anmeldung selbst, das auf horst nachprüfen.
- Ausgehendes HTTPS zu `api.anthropic.com` und `exp.host`.
- Anmeldecode-Vorlage: Auth ist für alle Apps gemeinsam, horst hat eine eigene Vorlage.
- Netzteil, tägliches Backup und belegter Restore. Freunde und ihre Geräte hängen danach an Lukis
  Stromversorgung und Internet zu Hause.

## Ablauf, wenn es soweit ist

1. Geräteadresse und neue Firmware sind ausgerollt, alle Geräte haben sich damit gemeldet.
2. Probelauf: Abzug der Cloud auf horst einspielen
   ([Anleitung von Supabase](https://supabase.com/docs/guides/self-hosting/restore-from-platform)),
   Dateien kopieren, Functions ablegen, Tests aus `supabase/tests` und `supabase/bestandspruefung.sql`.
   Vorher die Postgres-Hauptversionen vergleichen.
3. Neuen App-Build verteilen, der auf horst zeigt, erst am Umzugstag nutzbar.
4. Umzug: Schreiben stoppen, frischer Abzug, Vercel-Variablen und Geräteadresse umstellen, prüfen.
5. Rückweg: Adresse und Vercel-Variablen zurück. Was inzwischen auf horst geschrieben wurde, fehlt dann
   in der Cloud. Das Cloud-Projekt bleibt mindestens 4 Wochen stehen, gelöscht wird nur mit Lukis Ja.
