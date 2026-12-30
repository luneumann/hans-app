# STATUS

Nur was heute gilt. Was kommt: [plan.json](plan.json). Gründe: [ENTSCHEIDUNGEN.md](ENTSCHEIDUNGEN.md).
Verlauf bis 28. Dezember 2026: [archiv/STATUS-2026-12-28.md](archiv/STATUS-2026-12-28.md).

## Hardware

*Stand: 28. Dezember 2026*

- Sparrow V2.0: XIAO ESP32-C3, BME280, Akku LP603449 (1100 mAh), Teiler 2 × 220 kΩ. Aufbau, Teile
  und Messung in [HARDWARE.md](HARDWARE.md).
- Vier Sparrows: `F67C`, `41A0`, `1924`, `5E14`. `F67C` bleibt bei Luki (voll geladen, Dauerlauf seit
  etwa 23. Dezember). Die ersten Sparrows und Panels sind verschenkt (Luki, 29. Dezember). Gehäuse fertig nach Lukis Angabe, Modell und Maße stehen nicht in der Doku.
- Messreihe aller vier abgeschlossen: [MESSREIHE-SPARROW-2026-12.md](MESSREIHE-SPARROW-2026-12.md).
  Akkulaufzeit bis zur Abschaltung ist noch nicht gemessen.
- Die Antenne kann sich lösen (einmal passiert), bei der Endprüfung darauf achten.
- Lukis eigene Räume messen noch mit D1 Mini am Netzteil, soweit nicht umgestellt.

## Sparrow

*Stand: 28. Dezember 2026*

- Firmware 1.2.0 auf `main`, ein Image für alle, WLAN per Bluetooth aus der App
  ([SPARROW-EINRICHTUNG.md](SPARROW-EINRICHTUNG.md)). 53 Tests und Build grün.
- Am Board geprüft: Einrichtung, Messung, Meldung. **Nicht geprüft:** Einrichtung per Akkustecker
  (Luki hat den Test ausgelassen), Update und Rückfall, die Absicherungen aus 1.1.2.
- Firmware 1.3.0 (30. Dezember) meldet an `hans-sparrows.liminalbloomlabs.com` statt direkt an Supabase
  ([UMZUG-HORST.md](UMZUG-HORST.md)). Am 30. Dezember in den Kanal `luki` hochgeladen (Luki), noch an keinem Board angekommen: `F67C` stand in der Datenbank im Kanal `stable` (abgefragt am 30. Dezember).
- Updates sind signiert ([UPDATES.md](UPDATES.md)), `device` und `release` sind ausgerollt. Ob der
  Release-Token angelegt ist, ist nicht belegt.
- Alle vier Sparrows stehen im Kanal `stable`, auch `F67C`. Luki hat den Firmware-Stand freigegeben. Ein echtes Update samt Rückfall ist
  nicht belegt.
- Warum TLS bei der Internetprüfung scheiterte, ist ungeklärt (seit 1.1.1 ohne TLS geprüft).

## App

*Stand: 29. Dezember 2026*

**Auslieferung**
- iOS: Build 7 (`73e030b`) über den öffentlichen TestFlight-Link auf `/app`. Läuft um den
  23. März 2027 ab. Installation über den Link hat noch niemand gemeldet.
- Version 1.1.0 mit Pflanzen (29. Dezember, `e7b75fe`): iOS Build 9 bei Apple hochgeladen, noch nicht für die Freunde
  freigegeben. Auf keinem Handy geprüft.
- Android: Build 5 als APK unter `/app/android.apk`, ohne Mitteilungen. Neue APKs mit
  `npm run apk:ausliefern` ([Checkliste](store/checkliste.md), Abschnitt 7).
- Durchlauf wie ein Beschenkter auf Android geklappt (24. Dezember, `5E14`).
- Name steht auf dem Gehäuse und Zieltemperatur 20 °C sind in 1.1.0.
- Übergabeblatt in `docs/uebergabe/`, zum Druck freigegeben.

**Pflanzen** (Plan [PFLANZEN.md](PFLANZEN.md), seit 29. Dezember auf `main`, in 1.1.0)
- Datenschutzseite mit den Pflanzen ist live.
- P1 bis P6 zusammengeführt, Migration 13 eingespielt und geprüft. Texte von P5 freigegeben (Luki).
- P5 (Gieß-Erinnerungen): Migration 14 ist eingespielt, `plants-cron` ausgerollt, beide Testläufe mit 200
  (28. Dezember, mit Luki). Ungeprüft: echter Versand und echte Handys.
- Erkennung: `plants-identify` ausgerollt, API-Schlüssel in Supabase eingetragen (28. Dezember). Ungeprüft: eine
  echte Bestimmung. Kein Modelltest (Luki, 29. Dezember),
  es bleibt bei Haiku 5.5.
- Anthropic rechnet weltweit (Luki, 29. Dezember), die Texte dazu sind geändert. Der längere
  Einwilligungstext ist auf keinem Handy-Bildschirm angesehen.
- Firebase zurückgestellt: Erinnerungen vorerst nur iPhone. Der Schalter „Auf diesem Handy“ bleibt auf
  Android sichtbar und meldet, dass es noch nicht geht (Luki).

**Server und Panel**
- Migrationen 1 bis 5, 7 bis 11, 13 und 14 sind eingespielt. 6 (Verdichtung) bewusst nicht,
  12 (alte Sparrows umstellen) noch nicht.
- Panel „Flur“ läuft mit Firmware 2.0.0 und eigenem Schlüssel. Offen: Nachtprogramm und Prüfliste
  Schritte 6 bis 11 ([README](../firmware/hans_display/README.md)). Rückweg `~/Projects/Hans-Panel-alt` und
  `EPAPER_TOKEN` bleiben vorerst.
- Die Vogelzahl ist aus Layout 2 entfernt, live seit 29. Dez.
- Luki will neue Panels aus dem Projektleiter-Chat per USB flashen, wartet auf das erste Panel.
  Vor `erase-flash` sein Ja.

**Offen**
- Registrierung in Supabase ist an, mit E-Mail-Bestätigung (geprüft am 29. Dezember). Für die
  Android-Entwicklerregistrierung gibt es schon ein Play-Konto, `com.hanssparrow.app` ist dort noch anzumelden. Unter
  welchem Google-Login das Konto läuft, ist offen (29. Dezember).
- Installation über den TestFlight-Link, Akku-Anzeige in der App und Panel-Einrichtung auf Android
  sind auf keinem Gerät bestätigt.
- Geht beim Anlegen der Wohnung die Antwort verloren, legt ein zweiter Versuch womöglich eine zweite an.
- Datenbank 155 von 500 MB (Luki, 29. Dezember). Automatische Sicherungen hat der kostenlose Tarif nicht.
  `~/Projects/Hans-Sicherung-2026-12-10` enthält nur die alten Tabellen, keine Haushalte, Konten oder
  Pflanzen. Lukis neue Sicherung steht aus ([Befehle](DATENBANK-EINSPIELEN.md), Abschnitt 2).
  ORBIT liegt in `~/Projects/Orbit-Sicherung-2026-12-10`.
- Pflanzen-Code am 29. Dezember durchgesehen (Functions, Migrationen, App): kein Fehler gefunden.
