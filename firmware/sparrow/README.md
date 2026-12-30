# Sparrow-Firmware

Für Seeed XIAO ESP32-C3 mit BME280 und LiPo. Ein Image für alle Geräte: Nichts wird je
Gerät eingetragen. Die alte Firmware für ESP8266 liegt in `../sparrow_sensor/`.
Aufbau des Codes, Werkzeuge, Entscheidungen und Release: [ENTWICKLUNG.md](ENTWICKLUNG.md).

## Flashen

Sparrow per USB anstecken, dann:

```bash
./flash.sh
./flash.sh --neu-einrichten   # nur das WLAN löschen, Geräte-ID bleibt
```

Am Ende steht der Name, z. B. `Sparrow A3F2`, und der fertige Befehl für die Quick-Start-Karte.
Der Befehl gilt ab der Repo-Wurzel, nicht hier im Ordner. Außen am Gehäuse steht nur die
Hardware-Revision.

- **Findet das Skript keinen Sparrow:** Ein schlafender Sparrow ist am USB nicht zu sehen. Mit
  Akku: Akkustecker abziehen, bis fünf zählen, zügig wieder anstecken, ohne USB-Kabel, dann erst
  das Kabel einstecken. Ohne Akku genügt Einstecken. Klappt es nicht, noch einmal. Nur für
  Entwickler, wenn die Tasten erreichbar sind: RESET drücken, notfalls BOOT halten, RESET drücken,
  BOOT loslassen.
- **Vorher den Monitor beenden** (`pio device monitor`, Ctrl+C), auch in anderen Terminals. Er liest
  dem Skript sonst die Ausgabe weg. Das Skript prüft das.
- **Neu flashen** behält Geräte-ID, Schlüssel und WLAN. Nur ein vollständiges Löschen
  (`pio run -t erase`) entfernt sie. Dann ist es für die Datenbank ein neues Gerät.
- **Server-Adresse:** Die Firmware meldet an `https://hans-sparrows.liminalbloomlabs.com` (`server_url.py`),
  zum Ausprobieren ersetzt `HANS_DEVICE_URL` den Wert.
- **Update-Schlüssel:** Fehlt im Image einer der zwei echten öffentlichen Schlüssel
  (`lib/core/keys.h`), flasht das Skript nicht. Der Sparrow bekäme sonst nie ein Update.

## Verkabelung

| Teil | XIAO |
|---|---|
| BME280 VIN, GND | 3V3, GND |
| BME280 SDA | D4 (GPIO6) |
| BME280 SCL | D5 (GPIO7) |
| LiPo + und − | BAT+ und BAT− auf der Unterseite |
| Teiler: BAT+ → 220 kΩ → **D1** → 220 kΩ → GND | D1 (GPIO3) |
| ~~Kabelerkennung: Pin 5V → 5,1 kΩ → D2 → 10 kΩ → GND~~ entfällt (Luki), nicht verdrahten | D2 (GPIO4) |

Der Teiler darf fehlen, dann meldet der Sparrow keinen Akkustand, schützt den Akku nicht vor
dem Leerlaufen und lädt Updates, ohne die Spannung zu kennen. D1 statt A0, weil A0 (GPIO2) beim Einschalten mitbestimmt, ob das
Board startet. RESET und BOOT braucht ab 1.2 niemand mehr (die Einrichtung startet über den Akkustecker), das
Gehäuse darf sie verdecken.

**Kabelerkennung an D2: entfällt, Code bleibt ruhend.** D2 bleibt offen, gelesen wird mit
internem Pulldown, das löst nie etwas aus. Widerstände und Messung vor dem Einbau entfallen. Auf
absehbare Zeit kommt sie nicht (Luki).

## Einrichten

**Eine Regel für alles: Die Einrichtung öffnet sich durch Strom an.** Mit Akku: Akkustecker
abziehen, bis fünf zählen, zügig wieder anstecken, ohne USB-Kabel. Klappt es nicht, noch einmal.
Ohne Akku: USB-C einstecken (steckt es schon: abziehen, 5 Sekunden warten, einstecken). Der
Sparrow ist dann 10 Minuten per Bluetooth für die App sichtbar. Das gilt für die erste
Einrichtung, nach einem Abbruch, zum Wechseln des WLANs und nach dem Entfernen in der App.
RESET gilt nur für Entwickler, im Gehäuse ist es versteckt.

**Der Akkuweg ist aus dem Code bestätigt, am Board nicht geprüft.** Luki hat den Zehnfach-Test
ausgelassen. Das ist kein offener Prüfpunkt. An der Firmware ändert sich nichts, solange keine
Fehler gemeldet werden.

- Danach misst er mit dem gespeicherten WLAN weiter, ohne WLAN schläft er bis zum nächsten Einstecken.
- Das alte WLAN wird erst ersetzt, wenn das neue steht.
- Nur Strom an zählt: Ein dauerhaft steckendes Kabel öffnet nichts erneut.
- Dasselbe passiert bei Strom an und RESET, auch beim Öffnen des USB-Anschlusses am Mac
  (`flash.sh`, `pio device monitor`): Jedes Öffnen des seriellen Ports setzt das Board zurück
  (`USB_UART_CHIP_RESET`) und öffnet 10 Minuten die Einrichtung, in der nicht gemessen wird. Ausnahme: neue Firmware auf Bewährung.
- **Leerer Akku:** Unter 3,30 V öffnet sich die Einrichtung nicht (nach „zu leer“ erst ab
  3,45 V), erst laden.
- **Wackler beim Anstecken** kann als Brownout zählen (`Reset::Crash`) und das Fenster verhindern.
  Dann noch einmal.

Protokoll für die App: [SPARROW-EINRICHTUNG.md](../../docs/SPARROW-EINRICHTUNG.md).

## Verhalten

- Jede Einrichtung endet mit einem Neustart, der leert den Puffer. Das gilt auch für Einstecken
  zum Laden.
- Misst und meldet alle 5 Minuten. Alle Einstellwerte stehen in `src/config.h`.
- Ohne WLAN puffert er bis zu 500 Messungen (rund 41 Stunden). Einrichtung, RESET oder Stromausfall
  leeren den Puffer. Ab drei Fehlversuchen sucht er nur noch alle 30 Minuten nach dem WLAN. Das gilt auch,
  wenn das WLAN steht, der Server aber nicht antwortet.
- Kommt über einen Zugangspunkt nichts durch, nimmt er beim nächsten Mal einen anderen mit demselben
  WLAN-Namen, sonst den stärksten. Langsame Router bekommen bis zu 40 Sekunden.
- Hängt der Sensor, meldet er sich ohne Messwerte weiter und versucht es etwa jede Stunde neu.
- Kann er WLAN oder Geräte-ID nur gerade nicht lesen, versucht er es alle 5 Minuten wieder.
- Notbremsen: 100 Sekunden im Messbetrieb, 17 Minuten in der Einrichtung. Danach schläft er 5 Minuten.
- Unter 3,30 V funkt er nicht mehr und prüft alle 6 Stunden. Ab 3,45 V läuft er wieder. Die
  Einrichtung öffnet sich dann auch nicht, erst laden.

## Updates

Format und Regeln: [UPDATES.md](../../docs/UPDATES.md). Der Sparrow bekommt ein Angebot mit der
Antwort auf seine Meldung. Er prüft Signatur, Revision und Version, lädt in den freien Slot,
prüft das Image und startet neu.

- **Nur ab 3,80 V**, gemessen vor dem Funken. Ohne erkannten Teiler lädt er trotzdem. Gepufferte Messungen gehen vorher raus, der
  Neustart löscht den Puffer.
- **Bewährung:** Die neue Firmware bleibt wach, bis der Server eine Meldung annimmt, höchstens
  5 Minuten. Sonst startet wieder die alte. Auch RESET, Absturz oder Stromausfall in dieser Zeit
  führen zurück. Die Einrichtung öffnet sich solange nicht, auch nicht durch Einstecken.
- **Rückfall auch später:** Nach 5 Abstürzen oder Notbremsen ohne guten Durchgang dazwischen startet
  wieder die vorige Firmware, sofern sie noch im anderen Slot liegt. Nach dem Flashen per USB gibt es
  dort keine.
- **Nach einem Fehlschlag** frühestens nach einem Tag wieder. Zu wenig Akku zählt nicht als
  Versuch: Es wird höchstens einmal am Tag gemeldet, geladen wird, sobald die Spannung reicht.
- **Gemeldet** wird das Ergebnis mit der nächsten angenommenen Meldung. Bis dahin liegt es im
  eigenen Namensraum `ota` in `nvs`, neben den WLAN-Daten.

## Release

Version in `src/version.h` erhöhen und committen. Eine neue Hardware-Revision steht ebenfalls dort.

```bash
./release.sh --trocken
```

Baut und prüft nur. Ohne `--trocken` signiert das Skript mit Touch ID (Werkzeug aus dem Projekt
Vogelhaus, `tools/signer/`) und lädt hoch. Das Release gilt dann nur für Lukis Geräte. Für alle:

```bash
./release.sh stable 1.1.0
```

Den Release-Token legt Luki einmal an: [UPDATES.md](../../docs/UPDATES.md), „Release-Token“.

## Prüfen

```bash
pio test -e native
```

Die Signaturtests nutzen `openssl` und einen Wegwerfschlüssel. Den mbedtls-Aufruf in
`src/updater.cpp` prüft erst das Board.

### Erster Test am Gerät

Was noch kein Ergebnis trägt, ist offen:

1. `flash.sh` findet das Board und zeigt den Namen. Zweites Mal flashen: gleiche Geräte-ID.
   *16. Dezember, 1.1.0, `Sparrow F67C`: Name erschien, die Einrichtung öffnete sich aber nicht.
   `flash.sh` hatte nur das Programm geschrieben, nicht Partitionen und Bootloader. Mit dem neuen
   `flash.sh` öffnet sie sich.*
2. Serverprüfung neben Bluetooth: Bei funktionierendem Internet kommt `online`.
   *16. Dezember, 1.1.0, `F67C`: nein, `server_unreachable`, direkt danach im selben WLAN HTTP 200.
   17. Dezember, 1.1.1 (prüft ohne TLS): ja. 106 KB frei, größter Block 86 KB, am Arbeitsspeicher lag
   es also wohl nicht. Offen: der zweite Versuch mit TLS, wenn der Router Port 80 sperrt.*
3. Einrichtung: richtiges Passwort, falsches Passwort, unbekanntes Netz, Router ohne Internet,
   Router, der nicht antwortet (nach 45 s `wifi_failed`, danach bleibt es dabei).
   *17. Dezember, 1.1.1, `F67C`: richtiges Passwort geht. Der Rest ist offen.*
4. Die App liest `hans-info`, `hans-status` und beendet mit `hans-end`.
   *17. Dezember, 1.1.1, `F67C`: ja.*
5. Ab 1.2, ohne Akku: eingerichtet abziehen und wieder einstecken, die App findet ihn. (Mit Akku:
   Akkustecker abziehen, bis fünf zählen, anstecken; nicht am Board geprüft, siehe Einrichten.) Ebenso,
   nachdem man ihn in der App verworfen hat. Bricht man ab, gilt das alte WLAN, und nach 10 Minuten
   misst er wieder.
   *22. Dezember, 1.2.0, `F67C` (BME280 jetzt angelötet, nur USB-C, kein Akku): Einrichtung in der App
   abgeschlossen, direkt danach stand ein Messwert bei „Küche“. Sensor, Einrichtung und Messung
   gehen also. Abziehen und Einstecken nach dem Verwerfen ist damit noch nicht bestätigt. Davor
   kamen keine Werte, weil die Antenne nicht aufgesteckt war.*
6. Meldung kommt mit 200 an, also auch: TLS-Zertifikat wird akzeptiert.
   *16. Dezember, 1.1.0, `F67C`: ja, noch ohne Sensor.*
7. Akkuspannung gegen ein Multimeter, mit und ohne Teiler. Startet das Board zuverlässig?
   Ist ein Kondensator am Messpunkt nötig?
8. Tiefschlafstrom und Wachzeit, daraus die Laufzeit.
9. Router eine Stunde aus: Die Messungen kommen nach und `age_s` stimmt.
10. Unterspannung (Labornetzteil): Er hört unter 3,30 V auf zu funken.

### Updates am Gerät

Ausgabe mitlesen mit `pio device monitor`. Zum Testen in `src/version.h` vorübergehend 1.0.9
eintragen und mit `./flash.sh` flashen, dann bietet der Server 1.1.0 an. Nach einem Fehlschlag
wartet der Sparrow einen Tag. Sofort noch einmal geht es so (löscht auch das WLAN, nicht die
Geräte-ID):

```bash
pio pkg exec -p tool-esptoolpy -- esptool.py --chip esp32c3 erase_region 0x9000 0x5000
```

11. Update: lädt, startet neu, „bestätigt“. Der Server zeigt 1.1.0 und `ok`, genau einmal.
    Geräte-ID und WLAN sind geblieben. Wie lange war er wach (Grenze 180 s)?
12. Direkt danach Strom aus und an (Akkustecker, ohne Akku USB-C): Einrichtung per Bluetooth geht mit der neuen Firmware.
13. Falsche Signatur: in `lib/core/keys.h` in beiden Schlüsseln ein Zeichen ändern und mit
    `pio run -t upload` flashen (`flash.sh` lehnt ab). Das Angebot endet mit `bad_signature`,
    geladen wird nichts. Danach wieder richtig flashen.
14. Rückfall: bei „starte neu“ den Router ausschalten. Nach 5 Minuten läuft wieder die alte
    Firmware und meldet später `rolled_back`, genau einmal.
15. Rückfall durch Stromausfall: während „auf Bewährung“ den Strom trennen (ohne Akku abziehen).
    Gleiches Ergebnis.
16. Abbruch beim Laden: Router aus, beim zweiten Mal den Strom trennen. Die alte Firmware läuft
    weiter und meldet `download_failed`.
17. Akku unter 3,80 V (Labornetzteil): `low_battery`, einmal am Tag. Über 3,80 V lädt er sofort.

### Absicherungen aus 1.1.2

18. Update ohne Teiler: lädt trotz „kein Teiler“.
19. Später Rückfall: eine Testversion, die nach der Bestätigung bei jedem normalen Aufwachen abstürzt.
    Nach dem fünften Absturz (rund 25 Minuten) läuft wieder die alte und meldet `rolled_back`.
20. Sensor hängt: im Betrieb SDA oder SCL kurz an GND. Die Meldung kommt trotzdem, ohne Messwerte.
21. Zwei Zugangspunkte mit gleichem Namen, der stärkere ohne Internet: Die zweite Meldung geht über
    den anderen.
22. Router ohne Internet: Ab drei Fehlversuchen nur noch alle 30 Minuten wach am WLAN.

### Kabelerkennung aus 1.2.0: entfällt

Entfällt, Code bleibt ruhend (Luki). 23 bis 29 sind nicht zu prüfen und kein offener Punkt.
Der Text bleibt, falls die Kabelerkennung je zurückkommt.

23. ~~entfällt~~ Schlafend mit WLAN und Akku einstecken: Einrichtung öffnet sofort. Am Kabel D2 rund 3,3 V.
24. ~~entfällt~~ Kabel stecken lassen: Nach dem Fenster misst er alle 5 Minuten, die Einrichtung öffnet nicht wieder.
25. ~~entfällt~~ Abziehen, 5 Sekunden warten, einstecken: öffnet wieder. Auch zweimal hintereinander und mit
    Wackeln beim Stecken. Nach dem Abziehen bleibt er im Schlaf (LOW an D2 rund 0,6 V durch den
    internen Pull-up, muss als LOW gelten).
26. ~~entfällt~~ Ohne WLAN: 23 bis 25 ebenso.
27. ~~entfällt~~ Leerer Akku (Labornetzteil unter 3,30 V): mit Kabel öffnet die Einrichtung, ohne nicht.
28. ~~entfällt~~ Board ohne Widerstände (D2 offen), mit Akku: kein Aufwachen über D2, keine Einrichtung,
    Tiefschlafstrom wie vorher.
29. ~~entfällt~~ Absturz oder Spannungseinbruch ohne WLAN, danach einstecken: öffnet die Einrichtung.

