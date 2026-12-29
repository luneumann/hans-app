# Panel-Firmware

Für den Seeed reTerminal E1002 (7,3″ E-Ink in sechs Farben, ESP32-S3, 32 MB Flash, 8 MB PSRAM,
SHT4x, Akku). Ein Image für alle Panels: kein WLAN, kein Schlüssel darin. Das Panel malt nur
fertige Bilder vom Server. Alles Aussehen steckt in der Web-App (`server/utils/epaper/`), eine
Änderung am Design braucht keine neue Firmware.

Jedes Panel wird **einmal per USB** geflasht, danach kommen Updates vom Server.

Stand: Kompiliert, Logik und Server getestet. **Auf einem echten Panel noch nie gelaufen**, siehe
[Erster Test am Gerät](#erster-test-am-gerät).

## Verhalten

| | |
|---|---|
| Ohne WLAN | zeigt Anleitung und Namen (`Panel A3F2`), 10 Minuten per Bluetooth sichtbar, schläft dann bis zum Tastendruck |
| Nach der Einrichtung | Code vom Server, fragt 15 Minuten lang alle 15 s nach, ob er eingelöst wurde |
| Im Betrieb | wacht alle 15 Minuten auf, von 0 bis 6 Uhr etwa stündlich, misst, holt das Bild, meldet, zeichnet nur ein geändertes Bild neu |
| Taste kurz | lädt sofort neu |
| Grüne Taste 5 s | öffnet die Einrichtung für ein neues WLAN, das alte gilt bis zum Erfolg |
| Server 4-mal nicht erreicht | Hinweis „Keine Verbindung“, danach ein Versuch je Stunde |
| Akku unter 3,35 V | Hinweis „Akku leer“, prüft alle 6 Stunden, läuft ab 3,50 V wieder |
| Nach einem Absturz | schläft erst 15 Minuten, damit kein Dauerabsturz den Akku leert |

Protokoll der Einrichtung: [PANEL-EINRICHTUNG.md](../../docs/PANEL-EINRICHTUNG.md). Bild und Meldung:
[GERAETE-SCHNITTSTELLE.md](../../docs/GERAETE-SCHNITTSTELLE.md). Updates:
[UPDATES.md](../../docs/UPDATES.md).

## Aufbau

| Datei | Inhalt |
|---|---|
| `hans-display.yaml` | Pins, Schriften, **Version** und Hardware-Revision |
| `partitions.csv` | Aufteilung des Speichers, nach dem ersten Flashen nie mehr ändern |
| `components/hans_panel/core.*` | alle Entscheidungen: Start, Tasten, Sitzung, Akku, Meldung. Ohne Hardware, getestet |
| `components/hans_panel/update.*` | Versionen, Angebot, Annahme, Bewährung. Ohne Hardware, getestet |
| `components/hans_panel/signature.*` | Prüfung der Signatur mit mbedtls, getestet |
| `components/hans_panel/keys.h` | die zwei öffentlichen Signaturschlüssel |
| `components/hans_panel/panel.*` | Ablauf: Hauptschleife (messen, Tasten, zeichnen, schlafen) und ein Task für alles mit Funk |
| `components/hans_panel/setup_ble.*` | Einrichtung per Bluetooth |
| `components/hans_panel/net.*`, `store.*`, `updater.*` | WLAN und HTTPS, Dauerspeicher, Image laden und umschalten |
| `components/hans_panel/__init__.py` | Anbindung an ESPHome und Einstellungen von ESP-IDF |
| `test/` | Tests für den Mac |
| `release.sh`, `release.py` | Release signieren und hochladen |

`core.*`, `update.*`, `setup_ble.*`, `updater.*` und `release.py` stammen vom Sparrow
(`firmware/sparrow/`). Fehler bitte an beiden Stellen beheben.

## Bauen

Einmal:

```bash
python3 -m venv ~/.esphome-venv && ~/.esphome-venv/bin/pip install esphome==2026.8.0
```

```bash
cp -n firmware/hans_display/secrets.yaml.example firmware/hans_display/secrets.yaml
```

In `secrets.yaml` (nicht im Git) stehen nur zwei Adressen: die der Web-App und die des
Supabase-Projekts. Dann:

```bash
~/.esphome-venv/bin/esphome compile firmware/hans_display/hans-display.yaml
```

Beim ersten Mal lädt ESPHome das ESP-IDF 5.5.5 und den Compiler nach
`~/Library/Caches/esphome/idf` (rund 2 GB) und braucht etwa 10 Minuten. Zum Bauen kommen rund
200 MB unter `.esphome/` dazu, der Ordner darf jederzeit weg. Der Pfad des Projekts darf nicht über
`/tmp` führen, daran scheitert der Compiler.

Größe von 2.0.0: 1,31 MB Image, ein Slot hat 4 MB. Fest belegter Arbeitsspeicher: 139 von 342 KB.

## Flashen

Nur beim allerersten Mal vorher den ganzen Speicher löschen. Darin können Reste der
vorigen Firmware liegen:

```bash
~/.esphome-venv/bin/python -m esptool --chip esp32s3 erase-flash
```

```bash
~/.esphome-venv/bin/esphome run firmware/hans_display/hans-display.yaml
```

- Das Panel erscheint als `/dev/cu.usbserial-…` (CH340 an UART0). Schiebeschalter einschalten.
- Schläft es, ist es am USB trotzdem zu sehen. Das Flashen startet es selbst neu.
- **Noch einmal flashen** behält den Schlüssel und damit Haushalt und Verlauf. Das WLAN kann
  verloren gehen, dann neu einrichten. `erase-flash` löscht auch den Schlüssel: Für den Server
  ist es danach ein neues Panel.

Nur mitlesen:

```bash
~/.esphome-venv/bin/esphome logs firmware/hans_display/hans-display.yaml
```

## Testen

```bash
firmware/hans_display/test/test.sh
```

Braucht den Compiler von Xcode, `openssl` und für die Signatur das ESP-IDF aus dem ersten Bau. Der
Signatur-Test übersetzt das mbedtls des ESP-IDF für den Mac und prüft damit echte Signaturen eines
Wegwerfschlüssels. Server und Datenbank:

```bash
cd supabase/tests && npm install && npm test
```

## Release

1. `version` in `hans-display.yaml` erhöhen und committen. `hardware` nur bei neuer Hardware ändern:
   Ein Panel nimmt nur Images seiner eigenen Revision.
2. Prüfen, ohne etwas zu signieren oder zu senden:

   ```bash
   firmware/hans_display/release.sh --trocken
   ```

3. Dasselbe ohne `--trocken`: signiert mit Touch ID und lädt hoch. Es gilt dann nur für Lukis
   Geräte.
4. Läuft es gut, für alle freigeben:

   ```bash
   firmware/hans_display/release.sh stable 2.1.0
   ```

Token und Signierwerkzeug sind dieselben wie beim Sparrow: [UPDATES.md](../../docs/UPDATES.md),
„Release-Token“ und „Schlüssel“.

## Lukis bisheriges Panel umstellen

Das Panel bekommt einen eigenen Schlüssel, behält aber seinen Platz in der Datenbank: Haushalt,
Raum (Flur), Verlauf und Layout 2 bleiben. Die Befehle gelten ab der Repo-Wurzel.

1. **Server vorbereiten:** Migration 10 einspielen und beide Functions ausrollen,
   [DATENBANK-EINSPIELEN.md](../../docs/DATENBANK-EINSPIELEN.md), Schritt 12. `EPAPER_TOKEN` in
   Vercel stehen lassen.
2. **Rückweg sichern**, bevor `secrets.yaml` geändert wird. Das legt die alte Firmware samt alten
   Zugangsdaten neben das Repo:

   ```bash
   git worktree add ~/Projects/HANS/Panel-alt 1d57dc3 && cp firmware/hans_display/secrets.yaml ~/Projects/HANS/Panel-alt/firmware/hans_display/
   ```

3. **Neue Adressen:** Inhalt von `firmware/hans_display/secrets.yaml` durch die zwei Zeilen aus
   `secrets.yaml.example` ersetzen und ausfüllen.
4. **Flashen** wie oben, beim ersten Mal mit `erase-flash`.
5. **Einrichten** in der Hans-App. Ohne App geht es mit Espressifs „ESP BLE Provisioning“:
   Präfix `Panel `, kein „Proof of Possession“. Meldet sie Erfolg, das Panel einmal aus- und
   einschalten.
6. **Code nicht in die App tippen.** Sonst wird es ein neues Panel ohne Verlauf. Stattdessen im
   SQL Editor, mit dem Code vom Bildschirm:

   ```sql
   select hans.takeover_legacy_display('CODE');
   ```

   Antwort: `ok: Flur hat jetzt die neue Firmware`. Spätestens 15 s danach lädt das Panel das
   gewohnte Bild. Passt der Code nicht, kommt eine Fehlermeldung und nichts ändert sich.

Code doch in der App eingetippt? Das Panel dort entfernen. Es zeigt danach einen neuen Code
(Taste drücken), damit weiter bei 6.

### Zurück zur alten Firmware

```bash
~/.esphome-venv/bin/esphome run ~/Projects/HANS/Panel-alt/firmware/hans_display/hans-display.yaml
```

Der alte gemeinsame Token zeigt weiter auf dieselbe Zeile in der Datenbank. Bild und Messungen
laufen weiter wie vorher, samt den Werten von zwischendurch. Migration 10 darf dabei bleiben. Wer
später wieder umstellt, beginnt bei 4.

Läuft die neue Firmware ein paar Wochen gut, können der alte Ordner (`git worktree remove`) und der
`EPAPER_TOKEN` in Vercel weg. Dann gibt es diesen Rückweg nicht mehr.

## Entscheidungen

- **ESPHome bleibt, aber nur für Anzeige und Sensoren.** Den Bildschirmtreiber gibt es dort fertig
  und er läuft auf diesem Panel seit Monaten. WLAN, HTTPS, Bluetooth und Updates spricht die
  eigene Komponente direkt mit ESP-IDF, weil ESPHome sein WLAN fest im Image erwartet und seine
  Updates nicht nach unserem Verfahren prüft.
- **Keine offenen Dienste.** Webserver, `captive_portal`, ESPHome-API und -OTA sind weg. Das Panel
  schläft fast immer, und im WLAN eines Freundes soll niemand darauf zugreifen können.
- **`USE_OTA_ROLLBACK` muss gesetzt sein.** Ohne das Define bestätigt ESPHome jedes neue Image
  gleich beim Start, dann gäbe es keinen Rückfall. ESPHome setzt es nur zusammen mit seiner eigenen
  OTA. Die Komponente setzt es selbst, `panel.cpp` lässt sich ohne nicht übersetzen. Nach einem
  Update von ESPHome prüfen, ob `esp_ota_mark_app_valid_cancel_rollback` weiter nur aus `markGood`
  gerufen wird.
- **Schlüssel in eigener Partition `ident`.** ESPHome löscht `nvs` bei einem Schaden selbst. Der
  Schlüssel entsteht erst bei laufendem Funk, vorher liefert der Chip keinen echten Zufall. Ein
  Lesefehler ersetzt ihn nie, sonst gehörte das Panel plötzlich zu keinem Haushalt mehr.
- **Keine eigene Geräte-ID.** Der Server findet das Panel am Schlüssel, der ist eindeutig. Eine
  zweite Kennung müsste man erst aufs Panel bringen.
- **Erst das Bild, dann die Meldung.** Der erste Bildabruf legt das Panel auf dem Server an.
- **Volle Zertifikatsliste** (50 KB mehr): Wechselt ein Anbieter seine Zertifikatsstelle, kämen
  sonst auch keine Updates mehr an.
- **Nur 16 von 32 MB** des Speichers: Der Bereich darüber braucht eine Adressierung, die ESP-IDF
  als experimentell führt.
- **Grund für „falsches Passwort“:** ESP-IDF 5.5 liefert im Ereignis den Grund des vorigen
  Versuchs. `setup_ble.cpp` fragt deshalb den Manager.
- **Die Schlafzeit nennt der Server** (Kopfzeile `x-hans-sleep`, `server/utils/epaper/sleep.ts`).
  Nachts seltener aufwachen spart Akku (Luki, 16. Dezember). Andere Zeiten brauchen so keine neue
  Firmware, und das Panel braucht keine Uhrzeit. Es nimmt nur 15 Minuten bis 2 Stunden an.

Das Einrichten verlangt keinen zusätzlichen Code vom Bildschirm, wie beim Sparrow (Luki,
16. Dezember).

## Erster Test am Gerät

Ausgabe mitlesen (siehe Flashen). Die Reihenfolge spart Wege.

1. Panel startet, zeichnet Anleitung und Namen, die grüne Lampe blinkt. Zweites Mal flashen: gleicher
   Name, und nach dem Einrichten derselbe Code.
2. Einrichtung: richtiges Passwort, falsches Passwort, unbekanntes Netz. Nach `online` und `done`
   ist der Code nach etwa einer Minute zu sehen.
3. Speicher: Zeile „kleinster freier interner Speicher“ nach der Einrichtung und vor dem Schlafen.
   Unter 20 000 ist es zu knapp. Meldet die Einrichtung trotz Internet `server_unreachable`, reicht
   er nicht.
4. Umlaute, Zeilenlängen und Farben auf der Anleitung. Passt alles auf den Bildschirm?
5. Code einlösen (bei Lukis Panel Schritt 6 oben): Bild des Haushalts nach höchstens 15 s plus
   Bildaufbau.
6. „Meldung: 1 Messungen, HTTP 200“. In der App stehen Temperatur, Feuchte, Akku, Version 2.0.0 und
   Revision E1002. Akkuspannung gegen ein Multimeter.
7. Tasten im Schlaf: jede weckt und lädt. Grüne 5 s halten: Lampe leuchtet, nach dem Loslassen
   blinkt sie. Einrichtung abbrechen: Nach 10 Minuten kommt das alte Bild wieder.
8. Router aus: Nach einer Stunde „Keine Verbindung“, Router an: Das Bild kommt wieder und die
   Messungen von zwischendurch sind da.
9. Akku: ein Tag im Betrieb, Prozent vorher und nachher. Nach einem Tag Schlaf noch warm? Dann
   bleibt etwas eingeschaltet.
10. Nachts: In der App liegen zwischen 0 und 6 Uhr die Messungen etwa eine Stunde auseinander, ab
    6 Uhr wieder 15 Minuten. Eine Taste weckt trotzdem sofort.
11. Akku leer: Hinweis erscheint einmal, mit USB-C und Taste geht es weiter.

Updates, vorher einmal 2.0.0 per USB:

12. `version` auf 2.0.1, committen, `release.sh`. Innerhalb von 15 Minuten (oder Taste): laden,
    Neustart, „bestätigt“. Der Server zeigt 2.0.1 und `ok`. WLAN, Haushalt und Bild sind geblieben.
13. Rückfall: nächste Version, bei „starte neu“ den Router ausschalten. Nach 5 Minuten läuft wieder
    die alte und meldet später `rolled_back`.
14. Dasselbe, aber während „auf Bewährung“ den Schalter aus- und einschalten.
15. Falsche Signatur: in `keys.h` in beiden Schlüsseln ein Zeichen ändern, per USB flashen. Das
    Angebot endet mit `bad_signature`, geladen wird nichts. Danach richtig flashen.

Nach einem Fehlschlag wartet das Panel einen Tag. Sofort noch einmal, löscht auch das WLAN, nicht
den Schlüssel:

```bash
~/.esphome-venv/bin/python -m esptool --chip esp32s3 erase-region 0x9000 0x6000
```

## Pins

| Teil | GPIO |
|---|---|
| Anzeige (SPI) | CLK 7, MOSI 9, CS 10, DC 11, RST 12, BUSY 13 (LOW = beschäftigt) |
| SHT4x (I²C) | SDA 19, SCL 20 |
| Tasten | grün 3, weiß 4 und 5 (LOW = gedrückt) |
| Grüne Lampe | 6 (LOW = an) |
| Akku | Messung 1 (Teiler 2:1), Teiler einschalten 21 |
