# Sparrow-Firmware weiterentwickeln

Für alle, die hier weitermachen, Mensch oder KI. Bedienung, Verkabelung und Prüfliste:
[README.md](README.md). Stand und nächste Schritte: Abschnitt „Sparrow“ in
[STATUS.md](../../docs/STATUS.md) und [BACKLOG.md](../../docs/BACKLOG.md). Weicht etwas ab, gilt der Code.

## Einrichten

| Werkzeug | Stand (Dezember 2026) |
|---|---|
| PlatformIO Core | 6.1.19, `brew install platformio` |
| Plattform | `espressif32@7.1.1`, fest in `platformio.ini`, mit ESP-IDF 4.4.7 |
| Python 3, `openssl` | für Skripte und Signaturtests, kein fester Stand |

Die Firmware meldet an die feste Geräteadresse in `server_url.py`. Nicht im Repo, weil es öffentlich
ist: die Supabase-URL für den Upload in `release.sh`. Nach einem frischen Klon
`../sparrow_sensor/secrets.example.h` als `secrets.h` kopieren und `SUPABASE_URL` eintragen,
oder `HANS_SUPABASE_URL` setzen.

Alle Befehle in `firmware/sparrow/`:

```bash
pio test -e native     # Logik am Rechner, ohne Board
pio run                # bauen
./flash.sh             # bauen und angesteckten Sparrow flashen
./flash.sh --neu-einrichten  # nur das WLAN löschen, Geräte-ID bleibt
pio device monitor     # Ausgabe mitlesen
./release.sh --trocken # Release prüfen, ohne Signieren und Hochladen
```

Nach Änderungen müssen Tests und Build grün sein. Das Image muss in einen Slot passen
(0x1E0000 Bytes), 1.1.0 belegt knapp 84 %.

## Wo was steht

| Ort | Inhalt |
|---|---|
| `lib/core/` | alle Entscheidungen ohne Hardware, am Rechner testbar. Neue Logik gehört hierher |
| `src/main.cpp` | Ablauf: aufwachen, messen, melden, Update, schlafen |
| `src/setup_mode.cpp` | Einrichtung per Bluetooth |
| `src/cable.cpp` | Ladekabel an D2 und der einzige Weg in den Tiefschlaf |
| `src/server.cpp` | HTTPS: melden und laden |
| `src/updater.cpp`, `src/app_desc.c` | Signatur, Umschalten, Rückfall, Version im Image |
| `src/store.cpp` | Geräte-ID, Schlüssel, WLAN und Update-Stand im Flash |
| `src/config.h`, `src/version.h` | Einstellwerte, Version und Hardware-Revision |
| `image.py`, `flash.py`, `release.py` | Image prüfen, flashen, veröffentlichen |

Schnittstellen nach außen: [Meldung](../../docs/GERAETE-SCHNITTSTELLE.md),
[Bluetooth](../../docs/SPARROW-EINRICHTUNG.md), [Updates](../../docs/UPDATES.md). Sie gelten auch
für App und Server, also nie einseitig ändern. Zwei Tests hängen direkt am Code der Gegenseite:
`mobile/src/lib/setup/setup.test.ts` liest `phaseName` aus `lib/core/core.cpp`, und der
Schlüsseltest hier liest `supabase/functions/release/keys.ts`.

## Entscheidungen und Gründe

- **Serieller Port setzt zurück.** Jedes Öffnen (Monitor, `flash.sh`) löst am XIAO
  `USB_UART_CHIP_RESET` aus. `esp_reset_reason()` meldet das als `Button`, es öffnet also die
  Einrichtung, und in der wird 10 Minuten nicht gemessen. Beim Mitlesen am Board beachten.
- **Ein Image für alle.** Luki will flashen, ohne etwas einzustellen. Geräte-ID und Schlüssel
  erzeugt der Sparrow selbst, der Name kommt aus der MAC.
- **Arduino mit ESP-IDF 4.4.7, Version fest.** Die Einrichtung hängt am mitgelieferten
  WiFi-Provisioning. Ein Wechsel der Plattform braucht neue Tests am Board.
- **`ident` getrennt von `nvs`.** Der Arduino-Kern löscht `nvs` bei einem Schaden selbst. Die
  Partitionen nach dem ersten verschenkten Gerät nie mehr ändern, ein Update tauscht nur die App.
- **Strom an statt Tasten** (1.2.0, Luki: niemand soll RESET oder BOOT drücken müssen). Im Gehäuse
  ist RESET versteckt, die Einrichtung startet über den Akkustecker (abziehen, bis fünf zählen,
  zügig anstecken, ohne USB-Kabel; klappt es nicht, noch einmal). RESET bleibt für Entwickler.
  **Die Kabelerkennung an D2 entfällt auf absehbare Zeit (Luki), der Code bleibt ruhend**; die zwei
  Absätze dazu unten sind nur Hintergrund. Der Akkuweg ist aus dem Code bestätigt, am Board nicht
  geprüft, Luki hat den Zehnfach-Test ausgelassen (kein offener Prüfpunkt). Ein Wackler beim
  Anstecken kann als Brownout zählen (`Reset::Crash`) und das Fenster verhindern. Unter 3,30 V
  (nach „zu leer“ erst ab 3,45 V) öffnet sich nichts, erst laden. Strom an,
  RESET und Einstecken öffnen die Einrichtung. Nur die Flanke zählt, der Stand liegt in `RTC_NOINIT`
  (`core::CableMemory`), damit Neustart und Absturz ihn behalten. Jeder Tiefschlaf läuft über
  `deepSleep`, sonst ginge das Wecken verloren.
- **Bei steckendem Kabel weckt D2 auf LOW.** Auf HIGH wachte er sofort wieder auf, und ganz ohne
  Wecken bliebe „abziehen, 5 Sekunden, einstecken“ bis zur nächsten Messung unbemerkt, ohne WLAN für
  immer. Zur Sicherheit läuft mit Kabel auch der Wecker. Nach 3 Weckern über D2 ohne Änderung wird
  D2 bis zum nächsten Wecker ignoriert, ein Wackelkontakt darf den Akku nicht leeren.
- **5,1 kΩ / 10 kΩ an D2.** ESP-IDF schaltet beim Wecken selbst rund 45 kΩ zu (fest in der
  Arduino-Bibliothek). Größere Widerstände ergäben keinen sicheren Pegel.
- **`wifi_failed` ist endgültig.** Sonst meldet ein langsamer Router Erfolg, nachdem die App
  aufgegeben hat. Beendet wird mit `esp_wifi_stop()`, nach `esp_wifi_disconnect()` verbindet der
  Provisioning-Manager von selbst neu.
- **Serverprüfung in der Einrichtung ohne TLS** (ab 1.1.1). Mit 1.1.0 scheiterte die
  TLS-Prüfung bei gutem WLAN. Warum, ist ungeklärt: Der Arbeitsspeicher war es wohl nicht, gemessen
  sind neben Bluetooth 106 KB frei, größter Block 86 KB, TLS braucht zwei Blöcke zu rund 17 KB.
  Geprüft wird jetzt, ob der Server `http://` auf sich selbst mit `https://` umleitet. Eine
  Anmeldeseite leitet woandershin. Es gehen weder Geräte-ID noch Schlüssel mit. TLS bleibt als zweiter
  Versuch, falls Port 80 gesperrt ist. Das Zertifikat prüft weiter jede Meldung.
- **3,30 V aus, 3,45 V an.** Der Abstand verhindert ständiges An und Aus, weil sich der Akku ohne
  Last erholt. Mit Hardware abgestimmt.
- **Updates erst ab 3,80 V**, damit der Akku beim Laden und Umschalten nicht einbricht. **Ohne
  Messwert trotzdem** (Luki, 17. Dezember): Sonst sperrt eine schlechte Lötstelle am Teiler Updates für
  immer. Bricht der Strom ab, startet die alte Firmware weiter.
- **Rückfall auch nach der Bewährung** (1.1.2). Wer erst nach der ersten Meldung abstürzt, bekäme nie
  wieder ein Update. Gezählt wird in `RTC_NOINIT`, weil ein Absturz `RTC_DATA` neu lädt. Zurück auf null
  erst kurz vor dem Schlafen nach einer angenommenen Meldung. Unterspannung zählt nicht.
- **Sensor in eigener Aufgabe** mit 5 s Grenze. Die Adafruit-Bibliothek wartet bei gestörtem Sensor ohne
  Ende (`isReadingCalibration`), die Notbremse hätte dann jede Meldung verhindert.
- **`flash.sh` ohne `-t nobuild`.** Damit schreibt PlatformIO nur das Programm. Ein fabrikneuer
  XIAO behält dann seine eigenen Partitionen ohne `ident` und einen Bootloader, von dem der
  Rückfall nicht bekannt ist. So passiert beim ersten Board, `Sparrow F67C`.
- **Eigenes `esp_app_desc`.** Sonst steht dort die Version der Arduino-Bibliothek, und Server und
  Sparrow lehnen das Image ab.
- **Ausdrücklicher Rückfall statt Tiefschlaf.** Nach dem Tiefschlaf startet der Bootloader dasselbe
  Image noch einmal (`CONFIG_BOOTLOADER_SKIP_VALIDATE_IN_DEEP_SLEEP`). Auf Bewährung ruft die
  Firmware den Rückfall deshalb vor jedem Schlaf selbst auf.
- **`verifyRollbackLater()` mit C-Linkage.** Sonst markiert Arduino jedes neue Image schon beim
  Start als gut, und es gibt keinen Rückfall.
- **Update-Stand vor jedem Schritt speichern.** So ist auch nach Absturz oder Stromausfall
  bekannt, woran es lag, und ein Fehlschlag wiederholt sich höchstens einmal am Tag.

## Release

1. Version in `src/version.h` erhöhen, testen, committen. Nur Zahlen mit Punkten.
2. `./release.sh` signiert und lädt hoch. Das Release gilt zuerst nur für Lukis Geräte.
3. Läuft es dort gut: `./release.sh stable <version>`.

Schritt 2 und 3 nur auf Lukis Wunsch. Er bestätigt die Signatur selbst mit Touch ID, eine KI
signiert nie und fragt nie nach Passwörtern oder Token.

Das Signieren geht nur auf Lukis Mac. Der private Hauptschlüssel liegt in dessen Secure Enclave
und lässt sich nicht kopieren. Das Werkzeug `vh-sign` stammt aus dem getrennten Projekt Vogelhaus
(`tools/signer/`, dort nichts ändern) und liegt gebaut unter `~/.config/luki-signing/`. Aufruf:
`vh-sign signieren <schlüssel> <textdatei> <signaturdatei> <anlass>`, Ergebnis ECDSA P-256 als
DER. Fällt der Mac aus, gilt der Ersatzschlüssel, siehe
[UPDATES.md](../../docs/UPDATES.md#schlüssel). `release.py` kann damit noch nicht signieren.

## Arbeitsweise

- Größere Änderungen auf einem eigenen Branch, zusammenführen nach `main` nach Lukis Ja.
- Datenbank-Migrationen spielt nur Luki ein, Functions rollt Luki aus oder gibt es frei.
- Was am Board geprüft ist und was nicht, steht in der Prüfliste der README. Neue Ergebnisse
  gehören dorthin und in STATUS.
