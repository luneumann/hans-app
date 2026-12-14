# Firmware-Updates über den Server

Abgestimmt am 14. Dezember 2026 zwischen „Hans - App“ (Serverseite) und „Sparrow
Code“ (Geräteseite). Gilt ab Sparrow 1.1. Das Panel folgt demselben Prinzip,
Einzelheiten mit der neuen Panel-Firmware. Noch nichts davon ist gebaut.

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
"update": {"manifest": "<genau die signierten Bytes>", "sig": "<base64 DER>", "url": "https://…"}
```

- `manifest` ist ein fertiger Text, den der Server unverändert durchreicht. Er
  enthält Release-Nummer, Version, Hardware-Revision, Größe, sha256 des Images
  und die Ziele (Liste der Geräte-IDs oder `alle`). Das genaue Textformat legt
  „Sparrow Code“ fest und trägt es hier nach.
- `sig`: ECDSA P-256 über SHA-256 von `manifest`.
- `url`: signierte Download-URL aus einem privaten Bucket, etwa 15 Minuten
  gültig. Nicht signiert.
- Fehlt `update`, gibt es nichts. Es gibt keine eigene Abfrage.

## Prüfung auf dem Gerät

1. Signatur über genau die Bytes von `manifest`, gegen einen von zwei
   öffentlichen Schlüsseln in der Firmware (Haupt- und Ersatzschlüssel).
2. Erst danach `manifest` lesen. Annehmen nur, wenn:
   - die Release-Nummer höher ist als die zuletzt erledigte (NVS, Namespace `ota`),
   - die Version höher ist als die laufende,
   - `hw` die eigene ist,
   - das Gerät unter den Zielen steht.
3. Nur ab 3,80 V gemessen. An USB liegt die Spannung immer darüber.
4. Laden in den freien Slot (app0/app1), höchstens 180 s wach. sha256 und Größe
   vergleichen, erst dann umschalten. `ident` und `nvs` bleiben unberührt.
5. Rückfall über `CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE`. Gut markiert wird das
   neue Image erst nach der ersten erfolgreichen Meldung an `device`.
6. Nach einem Fehlschlag höchstens ein neuer Versuch am Tag.

## Rückmeldung

Die nächste Meldung nach einem Versuch trägt einmal:

```json
"ota": {"release": 3, "status": "installed|rolled_back|failed", "error": "<kurz>"}
```

Der Server speichert das je Gerät. Luki sieht Version, Revision und
Update-Stand in der Geräteübersicht der App.

## Releases und Kanäle (Serverseite)

- Tabelle der Releases: Release-Nummer, Version, Hardware-Revision, Größe,
  sha256, `manifest`, `sig`, Pfad im Bucket.
- Jedes Gerät hat einen Kanal: `luki` oder `stable`. Ein neues Release gilt erst
  nur für `luki`. Nach `stable` gibt Luki es mit einem zweiten Schritt frei.
- `firmware/sparrow/release.sh` (von „Sparrow Code“) baut, signiert am Mac mit
  Touch ID und lädt über eine eigene Edge Function `release` hoch. Die prüft die
  Signatur selbst und legt die Zeile an. Sie ist mit einem eigenen, eng
  begrenzten Token geschützt, nie mit dem Service-Role-Key.
- Die Migration dafür spielt Luki selbst ein.

## Offen

- Eigener Signaturschlüssel für Hans, getrennt von Vogelhaus (Vorschlag beider
  Seiten: ja). Entscheidung über den Projektleiter. Danach gehen die zwei
  öffentlichen Schlüssel (PEM) an „Sparrow Code“.
- Panel: ESPHome prüft beim Update über HTTP keine Signatur. Entweder eine kleine
  eigene Erweiterung, die wie oben prüft, oder nur HTTPS mit Prüfsumme.
  Entscheidung über den Projektleiter.
