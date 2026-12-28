# STATUS

## Hardware

*Stand: 22. Dezember 2026*

**Das erste Board (`Sparrow F67C`) läuft mit BME280, Akku und Teiler** (22. Dezember): Der Sensor
misst, am Akku liegen 3,86 bis 3,87 V (laut „Sparrow Code“), der Teiler wird erkannt, die
Lade-LED am XIAO leuchtet (Luki: „LED leuchtet“). Zwischendurch war der Akku verpolt, Luki hat
es korrigiert, das Board funktioniert normal. Lehre steht in [HARDWARE.md](HARDWARE.md): Polung
vor dem Anlöten messen, nicht nach der Kabelfarbe. Die Antenne war anfangs nicht angeschlossen
(Buchse lose), das Gehäuse sichert sie. **Offen:** der Dauerlauf mit Akku. Die Kabelerkennung an D2 ist zurückgestellt (Luki, 23. Dezember, siehe unten). **Gehäuse fertig** nach Lukis Angabe (23. Dezember: „gehäuse ist fertig, sparrow leer und alles sitzt“), Modell und Maße liegen nicht in der Doku. Teile, Gründe, Aufbau, Messung und Gehäuse stehen in
[HARDWARE.md](HARDWARE.md).

**Laufzeitmessung (23. Dezember):** Luki will die Akkulaufzeit bis zur Abschaltung messen („Ja,
messen“), später als Datenblatt. Plan steht in [HARDWARE.md](HARDWARE.md) („Dauerlauf bis zur
Abschaltung“): nur `F67C` (Luki: „das machen wir nur für F67C, alle anderen verschenke ich ja“), voll
geladen, 5-Minuten-Takt, mehrere Wochen, Ende ist die Lücke nach der Abschaltung bei 3,30 V.
Start und Ablauf stehen noch unter Lukis Ja, ein Akku ergibt nur einen Richtwert.

Boards (fünf bestellt), Sensoren, Akkus und 220-kΩ-Widerstände sind da (Luki, 19. Dezember).
5,1 kΩ und 10 kΩ bestellt Luki. Akku: LP603449, 1100 mAh, laut Aufdruck höchstens
7 × 35 × 50 mm, mit Schutzschaltung. Sein Stecker passt nicht ans Board, er wird
angelötet, am besten über eine passende Buchse mit Kabel. Vorher Polung messen.
Firmware und Einrichtung stehen unter „Sparrow“.

Läuft heute: ESP8266 (D1 Mini) mit BME280 und BH1750 am Netzteil, Messung alle
5 Minuten.

Beschlossen:
- Board: Seeed XIAO ESP32-C3, lädt den Akku über USB-C
- Neue BME280, die alten werden nicht weiterverwendet
- BH1750 entfällt, gemessen werden Temperatur, Luftfeuchtigkeit und Luftdruck
- Akkubetrieb, der Akkustand wird im Dashboard angezeigt
- Kabelerkennung (Luki, 19. Dezember): 5,1 kΩ und 10 kΩ an D2. **Zurückgestellt am 23. Dezember**
  (Luki: „lass die Kabelerkennung mal aus, die werden wir nicht mehr machen in absehbarer
  Zeit“), die bestellten Widerstände bleiben liegen. Mit Akku öffnet nur RESET die Einrichtung.
  Entschieden am 23. Dezember: kein Loch über RESET, die Einrichtung startet über den Akkustecker
  (kurz abziehen, wieder anstecken). Der Akku braucht eine lösbare, verpolsichere Steckverbindung
  mit Zugentlastung ([HARDWARE.md](HARDWARE.md)). Offen: ob die vier Sparrows sie schon haben.
- Beschriftung (Luki, 13. Dezember, **geändert am 23. Dezember**): Außen auf dem Gehäuse steht
  der Gerätename genau wie der Bluetooth-Name (`Sparrow F67C`), Luki: „der name des sparrows ist
  auf das gehäuse eingedruckt“. Kein Zettel, kein Aufkleber. Jedes Gehäuse gehört zu einem
  Board. Ein Modell oder Druck gibt es noch nicht. Gravur „V2.0“ daneben: offen.
- Gravur „V2.0“ (Luki, 13. Dezember): V1 war der D1 Mini am Netzteil, der Sparrow
  mit XIAO ESP32-C3, BME280 und Akku ist V2.
- Zählregel V‹Generation›.‹Revision› (Luki bestätigt, 13. Dezember): Die Generation
  steigt bei anderem Board oder Chip, anderer Stromversorgung oder wenn ein Sensor
  dazukommt oder wegfällt. Die Revision steigt bei anderer Pinbelegung, anderem
  Spannungsteiler, Akku oder Gehäuse. Änderungen ohne Folgen (Händler, Kabelweg,
  Farbe) zählen nicht. Jede Generation beginnt bei .0.

Mit Luki direkt geklärt (12. Dezember):
- Ein Sparrow besteht nur aus ESP, BME280 und Akku. Kein Mikrofon (GY-MAX4466
  verworfen), keine weiteren Sensoren. CO₂ (SCD41) ginge später am selben I2C-Bus.
- Lukis Modul „GY-BME/P280“ hat einen quadratischen Chip, ist also
  wahrscheinlich ein BME280. Bestätigt erst die Chip-ID `0x60` (`0x58` wäre ein
  BMP280 ohne Feuchtigkeit).
- Ein NodeMCU V3 (ESP8266) ist da. Die neue Firmware läuft darauf nicht (kein
  Bluetooth), es taugt nur für den Chip-ID-Test des BME280. Jeder Sparrow bekommt
  einen XIAO ESP32-C3, der das NodeMCU ganz ersetzt. Die WLAN-Antenne des XIAO
  muss aufgesteckt sein.

Offen, braucht Luki:
- Chip-ID des BME280, die Firmware prüft sie selbst mit. Nur wenn nicht `0x60`: `DEBO SEN BME280` (Reichelt).
- Gibt es Multimeter, Lötkolben, Labornetzteil und 3D-Drucker?

Laufende Subtasks: keine.

## Sparrow

*Stand: 24. Dezember 2026*

**Firmware 1.1.1 liegt in `firmware/sparrow/` auf `main`, gepusht, und läuft auf dem
ersten Board (`Sparrow F67C`, 17. Dezember).** Ein Image für alle Sparrows: flashen mit `flash.sh`, jeder erzeugt
Geräte-ID und Schlüssel selbst, WLAN kommt per Bluetooth aus der App. Build und
46 Tests laufen. Protokoll für die App: [SPARROW-EINRICHTUNG.md](SPARROW-EINRICHTUNG.md).

- Server: Edge Function `device` ist seit 11. Dezember live. Migration 7
  (`register_sparrow`) ist eingespielt, kein QR-Code.
- Hans - App hat beim Einbau von Bluetooth vier Abweichungen zwischen Firmware und
  Protokoll gefunden. Entschieden am 12. Dezember: Punkt 1 und 4 gleicht das Dokument
  an, Punkt 2 die Firmware. Punkt 3 (unter 3,30 V keine Einrichtung) bleibt so: Hans -
  Hardware hat 3,30 V / 3,45 V und die Sperre bestätigt, an USB-C fällt sie weg.

- Der Name `Sparrow XXXX` steht auf einer gedruckten Quick-Start-Karte in der Box
  (Text und PDF: Hans - App), außen wird nur die Hardware-Revision graviert. Die
  Schritte der Karte sind gegen die Firmware geprüft.
- Updates über den Server: Luki will sie vor dem ersten verschenkten Sparrow. Mit Hans -
  App am 14. Dezember als Sparrow 1.1 abgestimmt, Format in
  [UPDATES.md](UPDATES.md). Signiert wird mit dem zentralen Schlüssel aus luki-dev,
  die öffentlichen Schlüssel liegen bereit.

- 1.0.1 (Freigabe Luki, 15. Dezember): BOOT zählt ab dem Start, 2 s halten im Fenster
  von 10 s. `wifi_failed` ist endgültig, weiter nur mit `again`. Am Board offen: BOOT
  direkt nach RESET, zweites `apply` nach `wifi_failed`, Dauer der Internetprüfung.

- 1.1.0 (Freigabe Luki, 15. Dezember): signierte Updates über den Server, `release.sh`. Eine neue
  Firmware hat 5 Minuten für die erste angenommene Meldung, sonst läuft wieder die alte.
  Nur am Board prüfbar: Signaturprüfung, Laden, Umschalten, Rückfall.

- 1.1.2 (Freigabe Luki, 17. Dezember): Absicherungen für Sparrows außer Haus. Updates auch ohne
  Akkumessung, Rückfall nach 5 Abstürzen, ein hängender Sensor blockiert keine Meldung, andere
  Zugangspunkte bei totem Internet, Lesefehler führen nicht in den Dauerschlaf, Notbremse in der
  Einrichtung. Liegt auf Branch `sparrow-1.1.2-absicherung`, 50 Tests und Build grün, **am Board noch
  nicht geprüft** (Prüfliste 18 bis 22).

Laufende Subtasks: keine. Test am Board, bisher nur mit Antenne und USB-C: Die
Einrichtung öffnete sich zuerst nicht, weil `flash.sh` Partitionen und Bootloader wegließ (behoben,
`F67C` neu geflasht). Danach gingen Bluetooth, Anmeldung und WLAN, und der Sparrow meldet sich
(HTTP 200). **Behoben mit 1.1.1 (17. Dezember, am Board geprüft):** Die App zeigte „Das WLAN lässt
Hans nicht durch“ (`server_unreachable`), obwohl alles stimmte. 1.1.1 prüft ohne TLS: `F67C` ging in
einem Zug bis `online`, danach Meldung mit HTTP 200. Warum TLS scheiterte, ist ungeklärt, am
Arbeitsspeicher lag es wohl nicht (106 KB frei). Ohne Sensor wartet die App am Ende endlos auf den ersten Wert.
Als Nächstes der Sensor,
zuletzt Teiler und Akku (Hans - Hardware), erst dann Updates und Rückfall.

**BME280 an `F67C` bestätigt (22. Dezember, Luki):** Sensor angelötet, Einrichtung mit 1.2.0
in der App abgeschlossen, direkt danach stand bei „Küche“ ein Messwert. Damit sind Sensor,
Einrichtung und Messung am Board geprüft (nur USB-C, kein Akku). Nicht geprüft: die
Kabelerkennung, sie braucht Widerstände und Akku. Davor kamen keine Werte („zuletzt gemeldet vor 3 Tagen“):
Die Antenne war nicht aufgesteckt, laut Luki hatte er sie vorher dran, der Steckverbinder
kann sich also lösen. Für Gehäuse (Hans - Hardware) und die Anleitung der Beschenkten
merken. Zum Mitlesen am Mac: Jedes Öffnen des seriellen Anschlusses setzt das Board zurück
und öffnet 10 Minuten die Einrichtung, in der nicht gemessen wird.

**Firmware 1.2.0 auf `main` (24. Dezember, Luki: „Merge auf main freigeben“):** Einrichtung per
Akkustecker (abziehen, bis fünf zählen, zügig anstecken, ohne USB-Kabel) oder USB-C-Einstecken ohne
Akku, Kabelerkennung ruht (Code bleibt, D2 unbestückt, Prüfpunkte 23 bis 29 entfallen). Doku
(README, ENTWICKLUNG, SPARROW-EINRICHTUNG) und Meldungen in `flash.py` sind darauf umgestellt. Geprüft:
53 von 53 Tests, Build ok. **Am Board nicht geprüft:** der Weg über den Akkustecker (Luki hat den
Zehnfach-Test ausgelassen). Offen für „Hans - App“: Sparrow-Akku in der App anzeigen, Texte in App
und Kurzanleitung auf Akkustecker umstellen, RESET/BOOT-Hinweise entfernen.

## App

*Stand: 23. Dezember 2026, beschriebener Commit `122d9ab`*

**PRD steht ([PRD.md](PRD.md)), die Datenbank für mehrere Haushalte ist eingespielt (Migrationen 1 bis 5).** Freunde bekommen Sparrows und
wahlweise ein E-Ink-Dashboard und richten beides per iPhone-App ein.

**In Arbeit (28. Dezember): Bereich „Pflanzen“.** Plan in [PFLANZEN.md](PFLANZEN.md). Datenbank (P1), Entwürfe (P2, Luki hat B
gewählt), Bestimmung (P3) und App (P4) sind zusammengeführt. Migration 13 ist
eingespielt und geprüft (28. Dezember), sonst ist nichts live. Erinnerungen (P5) sind in Arbeit im Chat
„Pflanzen P5: Gieß-Erinnerungen“, Branch `claude/infallible-mendel-606d6c`. Danach: prüfen, Luki die Texte und seine Schritte (Zeitplan,
Geheimnis, Apple, Firebase) geben, nach Lukis Ja auf `app/pflanzen` zusammenführen, dann Datenschutz (P6). Alles liegt auf dem Sammelbranch `app/pflanzen`, `main` bleibt für den nächsten Build frei, er wartet nicht auf die Pflanzen (Luki). Die vier offenen Fragen sind entschieden.

- Das Supabase-Projekt gehört wieder allein Hans. ORBIT ist gelöscht, seine Daten
  liegen lokal unter `~/Projects/Orbit-Sicherung-2026-12-10`.
- **Keine Vogelzahlen mehr auf dem Panel (Luki, 21. Dezember):** Beide Layouts zeigen dasselbe,
  die Schnittstelle zu Piepmatz entfällt. Der Server-Umbau ist als Auftrag vorgeschlagen, noch
  nicht gebaut; bis dahin zeigt Layout 2 in Haushalt 1 die Zahl weiter. Keine neue Panel-Firmware
  nötig. Der Nistkasten-Pi meldet weiter in `birdhouse_visits`, das liest danach niemand mehr.
  Abschalten und Löschen gehören zu „Alte Meldewege abschalten“ ([BACKLOG](BACKLOG.md)).

Migration 6 (tägliche Verdichtung) ist bewusst nicht eingespielt. Der Code liegt auf `main`.
Sicherung der Messwerte: `~/Projects/Hans-Sicherung-2026-12-10`.

Die App läuft auf Lukis iPhone. Vor dem ersten Freund in Supabase die
Registrierung einschalten, „Confirm email“ muss dabei an sein.

App-Grundgerüst und Ablauf für neue Nutzer (mit Probe ohne echte Daten) liegen
auf `main` und sind gepusht. Noch nicht getestet: Codes aus echten Mails.

Bluetooth-Einrichtung mit `register_sparrow` ist gebaut und an die Entscheidungen
von „Sparrow Code“ angeglichen (`c84b5a4`, vom Orchestrator geprüft: 78 Tests und Typecheck grün) und liegt
auf `main`. Migration 7 ist eingespielt (12. Dezember, Prüfabfrage: `app` = true,
`anonym` = false). Echtes Bluetooth ist ungetestet: es fehlt nur noch das erste
neue Board mit der neuen Firmware. Die App prüft beim Hinzufügen selbst, ob
`register_sparrow` da ist, eine Freischaltung braucht es nicht. Festgelegt: WLAN-Übergabe 20 s, danach `hans-status` höchstens 75 s.
BOOT 2 s halten, umgestellt am 15. Dezember mit Firmware 1.0.1, am Board ungetestet.
`wifi_failed` ist ein Endzustand: Die App hört auf zu fragen und bietet `again` an. Entfernen eines Sparrows fehlt in der App noch.

Mit Luki geklärt (14. Dezember, über den Projektleiter): Android und die Stores
kommen in Version 1. iOS und Android erscheinen mit derselben Version.
Verteilung nur per Link (Apple „nicht gelistet“, Google interner oder
geschlossener Test). Das E-Ink-Panel wird aus der App eingerichtet. Es gibt zwei
Layouts: Lukis Entwurf ist Layout 1, das heutige Layout ist Layout 2. Auf dem
Panel steht alles auf Deutsch. Für Layout 1 wählt man drei Räume, ein
Draußen-Raum ist immer dabei. Bluetooth auf Android hat Luki am
24. Dezember mit Sparrow 5E14 erfolgreich getestet, das Panel auf Android noch nicht.

Apple-Mitgliedschaft und Google-Play-Konto hat Luki schon (FloraDex dient als
Vorlage). Firmware-Updates über den Server: Format mit „Sparrow Code“ abgestimmt
([UPDATES.md](UPDATES.md)), zentrale Schlüssel aus luki-dev liegen vor. Das Panel
prüft Signaturen ebenfalls. Die Quick-Start-Karte erzeugt `tools/karte/karte.sh`.

Firmware-Updates, Serverseite: auf `main` (`50bfa14`, vom Orchestrator geprüft: 67
Datenbank- und Function-Tests grün). Migration 9 ist eingespielt (15. Dezember,
Prüfabfrage stimmt, vier Geräte im Kanal `luki`). Offen, macht Luki vor dem ersten
Update mit Sparrow 1.1: `device` und `release` ausrollen, Release-Token anlegen ([DATENBANK-EINSPIELEN.md](DATENBANK-EINSPIELEN.md), Schritt 10). Ungetestet
gegen das echte Supabase. Fehlt noch: Geräteübersicht in der App, Panel-Releases.

Android und Store-Entwürfe: auf `main` (`33adf76`, vom Orchestrator geprüft: 86
Tests, Typecheck und Produktions-Build des Servers grün). Der
Android-Debug-Build läuft (`f40c426`), die Probe ist im Emulator durchgespielt.
Ungetestet auf Android: Bluetooth, Rechte-Abfrage, echte Anmeldung, Store-Build. Auf
iOS sind die Änderungen auf keinem Gerät angesehen. `/datenschutz`
und `/konto-loeschen` sind öffentlich. Luki trägt die drei `HANS_PRIVACY_…`-Werte
in Vercel ein ([Checkliste](store/checkliste.md)). Konto löschen
ohne Haushalt, Link zur Datenschutzerklärung und Kamera-Text sind drin (`e700bba`,
89 App- und 68 Datenbank-Tests grün), aber auf keinem Gerät angesehen. Der Link
erscheint nur mit `EXPO_PUBLIC_SITE_URL`. Nötig ist ein neuer nativer iOS-Build.

E-Ink-Bild je Display: fertig und geprüft (102 Datenbank- und 27 Server-Tests grün),
auf `main` (`9d3dde2`). Migration 8 und der Wetterort sind eingespielt (15. Dezember, Prüfabfrage stimmt).
`hans` steht unter „Exposed schemas“, der Service-Schlüssel ist in Vercel. Layout 1,
zwei Räume plus Draußen und die Wäsche-Regel hat Luki abgenommen. Ungetestet: echtes
Supabase, echtes Panel, echte Wetterabfrage. Danach: Panel aus der App einrichten.

Das Web-Dashboard ist weg (15. Dezember, `ff14333`), weil Luki es nicht mehr nutzt.
Unter `/` steht eine schlichte Startseite, Suchmaschinen sind ausgesperrt. Letzter
Stand mit Dashboard: `c3ca705`.

Weiterarbeiten ohne Chatverläufe (Vorgabe von Luki, 16. Dezember): Regeln in
[ARBEITSWEISE.md](ARBEITSWEISE.md), Gründe in [ENTSCHEIDUNGEN.md](ENTSCHEIDUNGEN.md),
Rechner und Befehle in [EINRICHTUNG.md](EINRICHTUNG.md). Einstieg für andere
Werkzeuge: [AGENTS.md](../AGENTS.md).

**Panel aus der App einrichten: gebaut und auf `main` (16. Dezember, vom Orchestrator
geprüft).** Grün: 138 App-Tests, 121 Datenbank- und Function-Tests, 33 Servertests, Panel-Tests am Mac,
Typecheck, Bau des Servers und der Firmware. Auf einem echten Panel, gegen das echte
Supabase und auf Android ist nichts davon gelaufen.

- App: WLAN per Bluetooth, Code, Raum, Layout, Räume, Ortssuche, Panel verwalten, WLAN
  wechseln, Sparrow entfernen. Alles auch in der Probe. Braucht einen neuen nativen Build.
- Panel-Firmware 2.0.0: verschlüsselte Bluetooth-Einrichtung, eigener Schlüssel, signierte
  Updates mit Rückfall ([PANEL-EINRICHTUNG.md](PANEL-EINRICHTUNG.md)).
- Luki, in dieser Reihenfolge: Migration 10 einspielen, dann `device` und `release` ausrollen
  ([DATENBANK-EINSPIELEN.md](DATENBANK-EINSPIELEN.md), Schritt 12, ersetzt das Ausrollen aus
  Schritt 10), Release-Token anlegen. Danach sein Panel umstellen
  ([README](../firmware/hans_display/README.md#lukis-bisheriges-panel-umstellen)). Bis dahin
  läuft es unverändert weiter.
- **Bis dahin in der App weder das Panel „Flur“ noch die alten Sparrows entfernen:** Der
  Verlauf wäre weg, und ohne eigenen Schlüssel lassen sie sich nicht neu koppeln.

Entschieden (Luki, 16. Dezember): Das Panel wacht nachts seltener auf, gebaut:
0 bis 6 Uhr etwa stündlich, sonst alle 15 Minuten. Die Zeiten stehen in
`server/utils/epaper/sleep.ts`. Migration 10 ist eingespielt,
`device` und `release` sind ausgerollt (Lukis Meldung).

Ebenfalls entschieden: Die App sperrt das Entfernen alter Geräte ohne eigenen Schlüssel,
gebaut. Es wirkt erst mit Migration 11 und dem nächsten App-Build. Kein zusätzlicher Code vom Bildschirm beim
Einrichten. Wetterort in den Stores als „Ungefährer Standort“ angeben.

Eigene Messwerte des Panels stehen in der App wieder in der Übersicht und auf der
Panel-Seite (16. Dezember, auf `main`, 135 App-Tests grün, nicht auf einem Gerät geprüft).

**Nächster Build (Build 1), auf `main` seit 19. Dezember, vom Orchestrator geprüft:** 253 App-, 136 Datenbank- und
33 Servertests sowie Typecheck grün, die App lässt sich für iOS und Android bündeln. Auf keinem Gerät und mit keinem
echten Sparrow geprüft.

- Die App merkt sich das WLAN-Passwort, nur im Schlüsselbund des Handys.
- „Später weitermachen“ auf jeder Fehlerseite nach dem Anmelden, Entfernen nur nach Rückfrage. Unbekannte
  Zustände werden nie dem WLAN angelastet. `mobile/src/lib/setup/exits.test.ts` prüft das für jeden Schritt.
- Misst ein Sparrow nichts, sagt die App das, statt zu warten.
- Die Texte dazu stehen in `mobile/src/lib/setup/texts.ts` und sind von Luki noch nicht freigegeben.

**Build 2 wartet auf Sparrow 1.2:** Ladekabel statt RESET und BOOT in App und Karte, fertig als `ae75c9d` auf dem
Branch `claude/panel-app-fc5991`. Erst zusammenführen, wenn Sparrow Code 1.2 am Board meldet.

**Akkustand der Sparrows fehlt in der App (Luki, 22. Dezember, an `F67C`):** Die Werte kommen an,
in der Datenbank stehen 94 % und 4,09 V (Ladekabel steckte). Die App liest den Akku bisher nur für
Panels. Akku-Anzeige auf `main` (23. Dezember, `7ce3051`, vom Orchestrator geprüft: 260 App-Tests und Typecheck grün, auf keinem Gerät angesehen), kommt in den nächsten Build.
Entschieden (Luki über den Projektleiter): Raumansicht zeigt Prozent und Volt immer, ab 20 % hervorgehoben;
Übersicht nur ab 10 % als Hinweis. Ohne Akku keine Zeile. Kein Lade-Flag, ein beim Laden zu hoher Wert
ist in Ordnung.

**Messreihe der vier Sparrows abgeschlossen (23. Dezember, Luki: „sie ist gut“):** F67C, 41A0, 1924 und 5E14
knapp 9 Stunden am Akku nebeneinander. Keine Ausfälle, Temperatur untereinander innerhalb von 0,4 °C,
Feuchte innerhalb der Sensortoleranz. Ergebnis als Grundlage fürs Datenblatt:
[MESSREIHE-SPARROW-2026-12.md](MESSREIHE-SPARROW-2026-12.md). Akkulaufzeit bleibt offen, dafür braucht es
einen Test bis zur Abschaltung.

**Panel „Flur“ umgestellt (23. Dezember, Luki):** Firmware 2.0.0, eigener Schlüssel, Übernahme mit
`hans.takeover_legacy_display` (Antwort „ok: Flur hat jetzt …“). Lesend geprüft: weiter nur eine Panel-Zeile
(dieselbe ID, Verlauf bleibt), Layout 2, holt das Bild alle 15 Minuten, meldet Akku und ab 15:25 Uhr eigene
Messwerte. Akku beim Flashen 3,56 V. Noch offen: Nachtprogramm (0 bis 6 Uhr stündlich, erst morgen früh
sichtbar), Prüfliste in [firmware/hans_display/README.md](../firmware/hans_display/README.md), Schritte 6 bis 11.
Rückweg `~/Hans-Panel-alt` und `EPAPER_TOKEN` bleiben, bis das Panel einige Wochen gut läuft. Bis zum
Vogel-Umbau zeigt Layout 2 noch die Vogelzahl.

**Android als direkte APK (Luki, 23. Dezember):** statt geschlossenem Play-Test, wie bei Piepmatz. Karte „Seite ‚App laden'
unter /app, Android-APK mit fester Adresse“ ist vorgeschlagen (Seite `/app`, Weiterleitung `/app/android.apk`, Build-Profil
`apk`), noch nicht gebaut. Bis dahin keinen Android-Build für Freunde. Vor März 2027 muss Luki sich bei Google als Entwickler
registrieren (BACKLOG 4.5). Übergabe-Sheet: Vorschlag beim Projektleiter, wartet auf Lukis Vorlage.

**Auslieferung, Stand 24. Dezember:**
- iOS: Build 7 (1.0.0, `73e030b`, mit neuem Icon und Akkuschritt) ist freigegeben (Luki, 24. Dezember: „build 7 ist genehmigt“).
  Der öffentliche TestFlight-Link `https://testflight.apple.com/join/bmnCnhCs` lädt jetzt zum Testen ein und steht live auf
  `/app`. Eine Installation über den Link hat noch niemand gemeldet. TestFlight-Builds laufen nach 90 Tagen ab, Build 7 also um
  den 23. März 2027: vorher einen neuen Build in die Gruppe „Freunde“ geben.
- **Durchlauf wie ein Beschenkter (Luki, 24. Dezember: „er hat geklappt“, „5E14 und Android“):** vom Übergabeblatt bis zum
  eingerichteten Sparrow. Lesend in der Datenbank bestätigt: 5E14 hat dabei ein anderes Konto mit eigenem, neuem Haushalt
  angemeldet, ohne neu zu flashen. Er meldet sich weiter (24. Dezember, 10:12 Uhr: Firmware 1.2.0, Kanal `stable`, Akku 73 %).
  5E14, 1924 und 41A0 sind zu diesem Zeitpunkt aus jedem Haushalt entfernt, F67C noch nicht (BACKLOG 5.5).
- Nicht bestätigt: ob Werte und Akkustand in der App zu sehen waren (beim Entfernen löscht die Datenbank die Messwerte) und das
  zweite Akku ab/an. Der iPhone-Weg über TestFlight ist ungetestet. Ein neuer Build ist dafür nicht nötig.
- Android: Build 4 (`05657cb`) liegt dauerhaft in Vercel Blob (Speicher `hans-downloads`, öffentlich, Frankfurt, nur Production):
  `hans-hauswart-1.0.0-4.apk`, 77 018 702 Bytes, Prüfsumme gleich dem Expo-Artefakt. Eingerichtet vom Projektleiter mit der
  angemeldeten Vercel-CLI, ohne Änderung im Repo. `HANS_ANDROID_APK_URL` zeigt darauf, neu ausgerollt. Vom Orchestrator live
  geprüft: `/app/android.apk` → 302 auf die Blob-Adresse, dort 200 und `application/vnd.android.package-archive` (BACKLOG 5.2a
  erledigt). Neue APKs gehen mit `npm run apk:ausliefern` (Checkliste Abschnitt 7, auf `main` seit 23. Dezember, Trockenlauf und 53 Tests grün,
  echter Lauf erst mit dem nächsten Android-Build; der Hauptordner ist seit 24. Dezember mit Vercel verknüpft).
- Für den nächsten gemeinsamen Build vor dem ersten Geschenk: „Der Name steht auf dem Gehäuse“ ist auf `main` (von Luki
  freigegeben), keiner der beiden Builds hat es. `/app` sagt jetzt „in der Anleitung in der Box“, das Blatt „vor Regen geschützt“. QR-Code auf dem gedruckten Blatt von Luki mit dem Handy getestet: geht (23. Dezember).
- Ebenfalls für den nächsten gemeinsamen Build: Zieltemperatur 20 °C und „kühl“ erst unter 18,5 °C (von Luki freigegeben, 28. Dezember, auf `main`). Das Panel rechnet nach dem Ausrollen schon so.

**Einrichtung und Übergabeblatt (23. Dezember):** Die App sagt jetzt „Akku ab, bis fünf zählen, zügig wieder an“ statt
RESET/BOOT (Luki: RESET ist versteckt), Wortlaut von Luki freigegeben, auf `main`. Grundlage Firmware 1.2.0, am Board nicht
getestet (Luki: „ignorier den Test“). iOS-Build 7 und Android-Build 4 enthalten den Akkuschritt. Übergabeblatt unter `docs/uebergabe/` (A4, QR auf `/app`), von Luki zum Druck freigegeben. Die
Druck-PDFs mit Mail liegen nur lokal in `docs/uebergabe/druck/` (ignoriert), neu erzeugen mit
`HANS_BLATT_MAIL=… node docs/uebergabe/erzeugen.mjs`.

**App-Icon (23. Dezember):** Luki hat „b auf Creme“ gewählt: Original-Maskottchen unverändert, Topfboden minimal ergänzt,
Hintergrund `#F4EFE4`. Auf `main` als iOS-Icon, Android Adaptive Icon, Favicons der App und Website, Store-Symbol. Geprüft in den
gebauten Ressourcen (expo prebuild), auf einem echten Gerät noch nicht. Nächster Schritt bei Luki: APK und neuer iOS-Build 1.0.0. QR-Adresse: `https://hans-app-nine.vercel.app/app` (BACKLOG 5.1).
Seite „App laden“ auf `main` (23. Dezember, `73dca11`, vom Orchestrator geprüft: 39 Servertests, Typecheck und Build grün): `/app`, `/app/android.apk`, Build-Profil `apk`. Zeigt „Kommt bald“, bis Luki `HANS_IOS_TESTFLIGHT_URL` und `HANS_ANDROID_APK_URL` in Vercel setzt (Checkliste Abschnitt 7). Texte von Luki freigegeben. APK-Weiterleitung live auf das Expo-Artefakt vom 23. Dezember (verfällt nach etwa 30 Tagen, Umzug bis 15. Januar vorgeschlagen, BACKLOG 5.2a). Test auf Android am 24. Dezember geklappt (BACKLOG 3.3). Neu gestaltet am 23. Dezember (Karten, Maskottchen, Creme), die Privatanschrift steht nicht mehr auf `/app`.
Auslieferungsstand siehe oben (23. Dezember, abends).

Bekannt, nicht behoben: Geht beim Anlegen der Wohnung die Antwort verloren, legt ein zweiter Versuch womöglich eine
zweite Wohnung an.

Laufende Subtasks: keine. Seit 16. Dezember auf `main` (150 App- und 136 Datenbank-Tests grün, nicht auf
einem Gerät geprüft): Prüfer-Konto mit Passwort samt `supabase/testwohnung.sql` (von Luki noch nicht
angelegt), und die App hängt nicht mehr, wenn der Schlüsselbund beim Start gesperrt ist. Beides erst im
nächsten Build. Store-Name: **Hans Hauswart**.
Android läuft parallel an (Luki, 16. Dezember): geschlossener Test mit Google-Gruppe, Bilder in
`docs/store/bilder/play/`, Schritte in der Checkliste, Abschnitt 6.

**TestFlight statt Kabel (Luki, 16. Dezember):** Die App soll gleich so weit kommen, dass er sie per
Link weitergeben kann. Vorbereitet: Version 1.0.0, `eas.json`, Texte für die Beta, Weg in der
[Checkliste](store/checkliste.md), Abschnitt 0. Datenschutzseite vollständig, Mail-Vorlagen und
Lukis Anmelde-Adresse geprüft. Der Mailversand läuft über Resend
(Luki: „aktiviert und getestet“). Offen bei Luki: Build testen (gestartet am 16. Dezember), Registrierung in Supabase
einschalten und mit fremder Adresse testen, Beta-Prüfung, Play Console. Android bleibt ohne echtes Handy ungetestet.
Freunde bekommen vorerst den **öffentlichen TestFlight-Link** (Luki: „ja lass uns mit dem öffentlichen
TestFlight Link arbeiten“). Ziel bleibt die nicht gelistete App bei Apple: vorbereitet samt Bildern in
`docs/store/bilder/`, abgesendet erst nach der ersten Einrichtung eines echten Sparrows.

Als Nächstes bei Luki: TestFlight-Build. Migration 11 ist
eingespielt (16. Dezember, Prüfabfrage stimmt, vier alte Geräte gesperrt). Das Panel kann jetzt umgestellt werden, Firmware 2.0.0 ist vollständig.

Alte Sparrows auf neuer Firmware kommen als neue Geräte an. Migration 12 nimmt ihren Verlauf mit
(gebaut, noch nicht eingespielt): [DATENBANK-EINSPIELEN.md](DATENBANK-EINSPIELEN.md), Schritt 14.
Ohne sie keinen alten Sparrow umstellen.
