# Firmware-Updates über den Server

Abgestimmt am 14. Dezember 2026 zwischen „Hans - App“ (Serverseite) und „Sparrow
Code“ (Geräteseite). Gilt ab Sparrow 1.1. Das Panel folgt demselben Prinzip,
Unterschiede unter „Panel“. Migration 9 ist eingespielt, Sparrow 1.1.0
liegt auf `main`. `device` und `release` sind noch nicht ausgerollt. Auf einem Board lief
noch kein Update.

## Grundsatz

- Ein übernommener Server oder eine übernommene Datenbank kann keine fremde oder
  ältere Firmware aufspielen. Er kann Updates nur zurückhalten.
- Signiert wird nur am Mac von Luki. Der private Schlüssel liegt nie im Repo und
  nie auf dem Server.
- Erst bekommen Lukis Geräte ein Release, dann die der Freunde.

## Angebot

Der Sparrow meldet wie bisher an die Edge Function `device`. Er schickt bei jeder
Meldung `firmware` (laufende Version) und `hw` (Hardware-Revision, z. B. `V2.0`,
fest in der Firmware) mit.

Die Antwort bei HTTP 200 ist heute
`{"ok":true,"paired":…,"saved":…,"time":…}`. Liegt für das Gerät ein neueres
Release vor, kommt ein Feld dazu:

```json
"update": {"version": "1.1.0", "hw": "V2.0", "url": "https://…", "size": 1634567,
           "sha256": "<64 hex, klein>", "sig": "<base64 DER>"}
```

- `sig`: ECDSA P-256 über SHA-256 genau dieser Bytes (Zeilenende `\n`, kein
  `\n` am Schluss):

  ```text
  hans-sparrow-fw
  <version>
  <hw>
  <size>
  <sha256 hex>
  ```

  Der Sparrow baut diese Zeilen selbst aus den Feldern des Angebots. Zeile 1
  nennt Projekt und Gerätetyp und muss genau `hans-sparrow-fw` lauten. Signiert wird mit dem zentralen Schlüssel für
  alle Projekte von Luki (luki-dev, Abschnitt „Signaturen“). Die erste Zeile
  verhindert, dass eine Signatur aus einem anderen Projekt oder für ein anderes
  Gerät hier gilt. Das Panel bekommt `hans-panel-fw`.
- `url`: signierte Download-URL aus einem privaten Bucket, etwa 15 Minuten
  gültig. Nicht signiert.
- Fehlt `update`, gibt es nichts. Es gibt keine eigene Abfrage.

## Prüfung auf dem Gerät

1. Signatur über die oben gebauten Zeilen, gegen einen der zwei zentralen
   öffentlichen Schlüssel in der Firmware (Haupt- und Ersatzschlüssel). Andere
   erste Zeilen als `hans-sparrow-fw` gibt es für den Sparrow nicht.
2. Annehmen nur, wenn `hw` die eigene ist und `version` höher als die laufende.
   Versionen werden Teil für Teil als Zahl verglichen (1.10.0 > 1.9.0), auf
   Gerät und Server gleich.
   Ein übernommener Server kann so weder zurückstufen noch ein Image für eine
   andere Revision anbieten.
3. Nur ab 3,80 V gemessen. An USB liegt die Spannung immer darüber. Ohne Messwert (kein
   Akkuteiler erkannt) lädt der Sparrow ab 1.1.2 trotzdem. Vorher gab es dann kein Update.
4. Laden in den freien Slot (app0/app1), höchstens 180 s wach. sha256 und Größe
   vergleichen, dazu die Version im `esp_app_desc_t` des neuen Images, erst dann
   umschalten. `ident` und `nvs` bleiben unberührt.
5. Rückfall über `CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE`. Gut markiert wird das
   neue Image erst nach der ersten Meldung an `device` mit HTTP 200. Dafür hat es
   5 Minuten, sonst startet wieder die alte Version.
   Ab Sparrow 1.1.2 auch später: Nach 5 Abstürzen oder Notbremsen ohne guten Durchgang
   dazwischen startet wieder die vorige Version und meldet `rolled_back`.
6. Nach einem Fehlschlag höchstens ein neuer Versuch am Tag. `low_battery` zählt nicht
   als Versuch und wird höchstens einmal am Tag gemeldet.

## Rückmeldung

Nach einem Versuch trägt jede Meldung auf oberster Ebene dieses Feld, bis der Server eine
annimmt:

```json
"ota": {"version": "1.1.0", "result": "ok|rolled_back|download_failed|bad_signature|low_battery"}
```

Der Server speichert das je Gerät. Luki sieht Version, Revision und
Update-Stand in der Geräteübersicht der App.

## Releases und Kanäle (Serverseite)

- Tabelle der Releases: Version, Hardware-Revision, Größe, sha256, `sig`, Pfad
  im Bucket. `device` bietet je Kanal und `hw` das neueste Release an, wenn es
  neuer ist als die gemeldete `firmware`.
- Jedes Gerät hat einen Kanal: `luki` oder `stable`. Ein neues Release gilt erst
  nur für `luki`. Nach `stable` gibt Luki es mit einem zweiten Schritt frei.
- `firmware/sparrow/release.sh` (von „Sparrow Code“) baut, signiert am Mac mit
  Touch ID (dasselbe Werkzeug wie bei Vogelhaus) und lädt über eine eigene Edge Function `release` hoch. Die prüft die
  Signatur selbst gegen dieselben zwei zentralen öffentlichen Schlüssel und legt
  die Zeile an. Sie ist mit einem eigenen, eng
  begrenzten Token geschützt, nie mit dem Service-Role-Key. Das Skript liest ihn
  mit `security find-generic-password -s hans-release-token -w`. Luki legt ihn
  unter genau diesem Dienstnamen im Schlüsselbund ab.
- Die Migration dafür spielt Luki selbst ein (Migration 9,
  [DATENBANK-EINSPIELEN.md](DATENBANK-EINSPIELEN.md) Schritt 10).

Gebaut am 14. Dezember (Serverseite):

- `firmware` und `hw` nimmt `device` in `status` an (wie `firmware` heute), `ota` oben
  in der Meldung. Beides geht auch an der jeweils anderen Stelle. Ein Angebot gibt es
  nur, wenn die Meldung selbst `firmware` und `hw` trägt.
- Ein Release gilt je Revision und numerischer Version einmal (1.1 = 1.1.0).
- Lukis Geräte: alle in Haushalten, in denen ein Admin Mitglied ist. Ändern über
  `hans.admin_set_channel(gerät, kanal)` oder per SQL.

### Hochladen (`release`)

`POST …/functions/v1/release` mit Kopfzeile `x-release-token: <Token>` und
`multipart/form-data`: `image` (die `.bin`), `version`, `hw`, `size`, `sha256`,
`sig` (Base64 DER, wie im Angebot). Die Function prüft Größe (höchstens ein
App-Slot, 0x1E0000), sha256, die Version im `esp_app_desc_t` des Images und die
Signatur über die Zeilen aus „Angebot“ gegen die beiden Schlüssel in
`supabase/functions/release/keys.ts`. Dann legt sie das Image unter
`sparrow/<hw>/<version>.bin` ab und das Release an, freigegeben nur für `luki`.

```bash
curl -fsS "$URL/functions/v1/release" -H "x-release-token: $TOKEN" \
  -F image=@firmware.bin -F version=1.1.0 -F hw=V2.0 -F size=1634567 \
  -F sha256=… -F sig=…
```

Antworten: 201 angelegt, 409 `exists`, 422 `size_mismatch` | `sha256_mismatch` |
`version_mismatch` | `bad_signature`, 400 Felder ungültig, 401 Token falsch, 503
Token nicht eingerichtet.

Freigabe für `stable`: `POST …/functions/v1/release/stable` mit demselben Token und
JSON `{"version":"1.1.0","hw":"V2.0"}`. Antwort 200 (`already: true`, wenn es
schon frei war) oder 404.

### Release-Token

Ein zufälliger Token, nur im Schlüsselbund. Supabase kennt nur seinen sha256 als
Secret der Function, nicht den Token selbst. Einmal im Terminal, der Token
erscheint dabei nicht auf dem Bildschirm:

```bash
TOKEN=$(openssl rand -hex 32) && security add-generic-password -U -a "$USER" -s hans-release-token -w "$TOKEN" && npx supabase secrets set --project-ref PROJEKT-KENNUNG HANS_RELEASE_TOKEN_SHA256=$(printf %s "$TOKEN" | shasum -a 256 | cut -c1-64); unset TOKEN
```

Prüfen, dass er da ist (gibt nur die Länge aus, 64):

```bash
security find-generic-password -s hans-release-token -w | tr -d '\n' | wc -c
```

Neuer Token: denselben Befehl noch einmal, der alte gilt danach nicht mehr.

## Schlüssel

Es gilt die Regel aus luki-dev, Abschnitt „Signaturen“: ein zentraler Schlüssel
für alle Projekte, kein eigener für Hans.

- Hauptschlüssel in der Secure Enclave von Lukis Mac. Jede Signatur bestätigt
  Luki mit Touch ID, nie Claude.
- Ersatzschlüssel verschlüsselt in Lukis Google Drive. Claude fragt nie nach dem
  Passwort.
- In die Firmware von Sparrow und Panel und in die Edge Function `release`
  kommen die beiden öffentlichen Schlüssel. Angelegt am 14. Dezember, auf Lukis
  Mac unter `~/.config/luki-signing/haupt.pem` und `ersatz.pem` (ECDSA P-256).
  Nur diese zwei öffentlichen Dateien werden verwendet, sonst nichts aus dem
  Ordner. Platzhalter braucht es nicht mehr.

## Panel

Entschieden (14. Dezember, Luki über den Projektleiter): Das Panel prüft seine Updates genauso
wie der Sparrow, mit denselben Schlüsseln. Gebaut am 15. Dezember als eigene Komponente in ESPHome
(`firmware/hans_display/components/hans_panel/`), ohne Abstriche am Verfahren. Alles oben gilt
unverändert, bis auf:

| | Sparrow | Panel |
|---|---|---|
| Erste Zeile der Signatur | `hans-sparrow-fw` | `hans-panel-fw` |
| `hw` | `V2.0` | `E1002` |
| Höchste Größe | 0x1E0000 | 0x400000 |
| Pfad im Bucket | `sparrow/<hw>/<version>.bin` | `panel/<hw>/<version>.bin` |
| `kind` in der Datenbank | `sparrow` | `display` |
| Wach beim Laden | 180 s | 240 s für das Laden |
| Meldung an `device` | mit `x-device-id` | nur mit `x-device-secret` |

- `release` nimmt das Feld `kind` (`sparrow` oder `display`), beim Hochladen im Formular und bei
  `/stable` im JSON. Fehlt es, ist der Sparrow gemeint.
- Geladen wird erst, wenn das Bild fertig gezeichnet ist und niemand mehr auf die Zuordnung wartet.
- Braucht Migration 10 ([DATENBANK-EINSPIELEN.md](DATENBANK-EINSPIELEN.md), Schritt 12).
- Ablauf eines Release: [README der Panel-Firmware](../firmware/hans_display/README.md#release).
