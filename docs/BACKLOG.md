# BACKLOG

## Hardware

Teile, Prüflisten, Messablauf und Gehäuse-Entwurf: [HARDWARE.md](HARDWARE.md). Reihenfolge:

1. **Testaufbau mit einem Sparrow.** Flashen mit `firmware/sparrow/flash.sh`,
   dann die Prüfliste in `firmware/sparrow/README.md`. Festgelegt: Akkuteiler
   2 × 220 kΩ an D1 (GPIO3), Abschaltung unter 3,30 V, wieder an ab 3,45 V
   (mit Sparrow Code abgestimmt am 12. Dezember). Prüfen: ob die Akkumessung
   ohne 100-nF-Kondensator am Messpunkt stabil ist. Die Kabelerkennung an D2 ist
   zurückgestellt (Luki, 23. Dezember), nicht löschen.
2. **Akkustand im Dashboard**, mit Warnung bei niedrigem Stand. Lichtanzeige
   entfernen. Weggabelung: Messintervall 5 oder 10 Minuten.
3. **Laufzeit messen**: Auftrag von Luki am 23. Dezember („Ja, messen“). Entschieden (Luki, 23. Dezember): nur `F67C`. Plan: Dauerlauf
   bis zur Abschaltung, mehrere Wochen, Plan und offene
   Fragen in [HARDWARE.md](HARDWARE.md) unter „Dauerlauf bis zur Abschaltung“. Wartet auf
   Lukis Ja und auf Antworten von Hans - App und Sparrow Code. Strommessung nur zusätzlich.
4. **Gehäuse (fertig nach Lukis Angabe, 23. Dezember, siehe 1.9)** mit dem Namen des Sparrows (`Sparrow XXXX`, eingedruckt, Luki 23. Dezember) und Gravur „V2.0“ (offen). USB-C erreichbar, Luft an den BME280,
   Sensor weg von Board und Akku, Antenne frei, Akku ohne Druck und scharfe Kanten.
   Entwurf ab den Teilemaßen, hängt nicht mehr an der Kabelerkennung (zurückgestellt). Offen: Loch über RESET (Lukis Entscheidung), Antennenhalterung, Maße der Teile. Danach Temperatur im Gehäuse
   gegen ein Vergleichsthermometer prüfen, auch beim Laden.
5. **Akku-Sicherheit**, vor dem ersten verschenkten Sparrow: nur Akkus mit
   Schutzschaltung, Polung vor dem Löten messen, erstes Laden unter Aufsicht. LiPo nicht
   unter 0 °C laden. Einsatzort (Luki, 23. Dezember): auch draußen erlaubt, **geladen wird nur drinnen**.
   Das geplante Gehäuse ist dafür nur an einem regengeschützten Platz tauglich, Wetterschutz
   ist ein eigener Entwurf, siehe [HARDWARE.md](HARDWARE.md). Akku-Datenblatt zu Kälte prüfen.
6. **Endprüfung je Gerät** vor der Übergabe, dann die übrigen Sparrows umbauen.

## Sparrow

0. **Sparrow 1.2: Einrichtung nur durch Einstecken, ohne RESET und BOOT.** Vor dem ersten
   verschenkten Sparrow (Luki, 16. Dezember: „Wir brauchen andere Methodiken, die das verhindern“).
   - **Eine Regel für alles:** USB-C einstecken öffnet die Einrichtung 10 Minuten lang. Gilt für
     Ersteinrichtung, Abbruch, WLAN-Wechsel und entfernte Sparrows, auch wenn das WLAN noch geht.
     Steckt er schon: abziehen, 5 Sekunden warten, einstecken. Danach misst er von selbst weiter.
   - Ohne Akku ist Einstecken ein Neustart, das genügt. **Mit Akku** merkt er das Kabel nur mit den
     zwei Widerständen aus Punkt 5. Ohne sie müsste er ständig funken, auch in der Geschenkbox.
   - Falscher Fehler `server_unreachable` in der Einrichtung: behoben mit 1.1.1, am Board geprüft.
   - Antwortet der Sensor nicht, wartet die App nach der Einrichtung endlos auf den ersten Wert. Das
     löst die App über `last_seen_at` nach `paired_at`, das Meldeformat bleibt (19. Dezember).
   - Bis dahin: `flash.sh --neu-einrichten`.

   **Was am 16. Dezember mit `F67C` schiefging, soll niemandem mehr passieren** (Luki: „auch was hier
   passiert ist soll abgefangen werden in Zukunft“). App-Anteile führt Hans - App.

   | Fehler | Stand | Prüfung |
   |---|---|---|
   | `flash.sh` ließ Partitionen weg und meldete „Fertig“ | behoben (`7acf697`) | bei jedem Flashen: vier Bereiche geschrieben, Einrichtung offen |
   | `server_unreachable` trotz gutem WLAN | behoben (1.1.1), Ursache von TLS ungeklärt | am Board geprüft, Prüfliste Punkt 2 |
   | Abbruch hinterlässt Sparrow ohne Besitzer | App auf `main` (`5b5f445`), geplant: 1.2 | am Board: in der App verwerfen, einstecken, wieder hinzufügen |
   | Zurück nur über Tasten | geplant: 1.2, bis dahin `flash.sh --neu-einrichten` | am Board: einstecken öffnet die Einrichtung, auch mit WLAN und mit Akku |
   | WLAN-Passwort jedes Mal neu | App auf `main` (`aa43e3e`), am Board offen | Einrichtung abbrechen und fortsetzen |
   | Ohne Sensor wartet die App endlos | App auf `main` (`122d9ab`), am Board offen | Einrichtung ohne Sensor |

   Mit dem nächsten App-Build an `F67C` prüfen: einrichten, „Später weitermachen“, aus der Übersicht
   fortsetzen, und einmal ganz ohne Sensor.

   Vor dem Verschenken läuft jeder Sparrow einmal ganz durch: flashen, mit der App einrichten,
   abbrechen, einstecken, fortsetzen, erster Messwert. Danach Punkt 3.
1. **Erster Test am Board**, gemeinsam mit Hardware-Schritt 1: Prüfliste in
   `firmware/sparrow/README.md`.
2. **Sparrow 1.1, Updates über den Server**, vor dem ersten verschenkten Sparrow.
   Schnittstelle mit Hans - App abgestimmt: Angebot in der Antwort von `device`,
   Signatur (ECDSA P-256) über Version, Hardware-Revision, Größe und sha256, Haupt- und
   Ersatzschlüssel, Kanäle `luki`/`stable`, laden nur ab 3,80 V, Rollback per
   Bootloader, Ergebnis wird gemeldet. Format: `docs/UPDATES.md` (schreibt Hans - App).
   Schlüssel: die zwei zentralen aus luki-dev, angelegt unter
   `~/.config/luki-signing/haupt.pem` und `ersatz.pem` (P-256, geprüft), `flash.sh`
   verweigert ein Image ohne sie und gibt am Ende den Befehl für die Quick-Start-Karte aus:
   `tools/karte/karte.sh "Sparrow XXXX"` (liegt auf `main`, Pfad ab Repo-Wurzel, weil
   `flash.sh` in `firmware/sparrow/` läuft). Hardware-Revision: `V2.0`. Jeder Sparrow, der das Haus verlässt, bekommt mindestens 1.2.
   Gebaut, auf `main`. Offen am Board: Punkte 11 bis 17 der Prüfliste.
   Dafür reicht ein signiertes Release 1.1.0, die ältere Version baut man lokal als 1.0.9.
   **Vor dem ersten verschenkten Sparrow muss ein echtes Update samt Rückfall gelaufen sein.** Geht
   ab 1.1.2 auch ohne Teiler, also schon mit `F67C`.
   Offen für verschenkte Geräte: Die Serveradresse steckt fest in der Firmware. Zieht der Server um,
   erreicht sie ihn nie wieder. Eine eigene Domain löst das (siehe App, 5.1), vor dem ersten Geschenk.
   Ferndiagnose (Abstürze, WLAN-Fehler, kein Sensor) melden: braucht Datenbank und App.
3. **Vor dem Verschenken, je Sparrow:** in der App entfernen, dann vollständig löschen
   (`pio run -t erase`) und neu flashen. Sonst bleibt Lukis WLAN-Passwort auf dem Gerät.
   Danach nicht mehr mit Lukis WLAN einrichten.
4. **Beim Laden „lädt“ statt Prozent melden**, falls erkennbar (Hinweis von Hardware:
   die Ladespannung täuscht zu viel Akku vor).
5. **Kabelerkennung für Punkt 0** (Luki, 16. Dezember: „Ja, per Ladekabel“). Entschieden am
   19. Dezember: 5,1 kΩ und 10 kΩ je Sparrow, Luki bestellt sie („Ja, bestelle ich“). Dazu Pin 5V → 5,1 kΩ → D2 (GPIO4) → 10 kΩ → GND (Werte von Hardware): weckt sofort
   aus dem Tiefschlaf und meldet auch „lädt“ (Punkt 4). Nicht 220 kΩ: ESP-IDF schaltet beim Wecken
   auf HIGH einen internen Pulldown von rund 45 kΩ zu
   (`CONFIG_ESP_SLEEP_GPIO_ENABLE_INTERNAL_RESISTORS`, fest in der Arduino-Bibliothek), an D2 blieben
   dann nur 0,8 V. Solange das Kabel steckt, Wecken über D2 abschalten. 220 kΩ / 220 kΩ ginge nur
   mit ständigem kurzem Aufwachen und bis zu 5 Minuten Verzögerung, deshalb verworfen. Ohne Bauteile ginge es nur
   über D−/D+, dann fallen manche Netzteile und reine Ladekabel aus. Danach Texte in App und Karte.

## App

Anforderungen in [PRD.md](PRD.md).

### Auslieferung an den ersten Freund

iOS und Android erscheinen gleichzeitig (Luki, 15. Dezember). Die Schritte bauen
aufeinander auf, innerhalb eines Schritts geht vieles nebeneinander.

**1. Ein Sparrow läuft**

| | Was | Wer | Braucht |
|---|---|---|---|
| 1.1 | Teile bestellen, erster Aufbau am Board. Empfohlen drei XIAO: Dauertest, Geschenk, Reserve. Einer reicht nicht, weil 1.6 ständig neu flasht. Polung vor dem Löten messen, Akku mit Schutzschaltung, erstes Laden unter Aufsicht | Luki, Hardware | – |
| 1.2 | Firmware am Board: Prüfliste in `firmware/sparrow/README.md`, zusammen mit der echten App am iPhone. Mit 1.1.0 | Luki, Sparrow Code | 1.1, 1.3 |
| 1.3 | Neuer iOS-Build aufs iPhone, vorher `EXPO_PUBLIC_SITE_URL` eintragen | Luki, App | – |
| 1.4 | **Erledigt:** Sparrow 1.1.0 mit Updates liegt auf `main`, auf einem Board noch nie gelaufen | Sparrow Code | – |
| 1.5 | `device` und `release` ausrollen, Release-Token anlegen ([Schritt 10](DATENBANK-EINSPIELEN.md)). Geht jederzeit, unabhängig von 1.1 | Luki | – |
| 1.6 | Update und Rückfall am Board: eine lokal gebaute 1.0.9 per USB, sie holt sich 1.1.0 über das Internet. Für den Rückfall ist der Router beim Neustart aus. Ablauf: Punkte 11 bis 17 in `firmware/sparrow/README.md`. Luki signiert nur 1.1.0, einmal Touch ID | Luki, Sparrow Code | 1.2, 1.4, 1.5 |
| 1.7 | Laufzeit: Strom messen und hochrechnen, mit 1.1 kurz nachmessen. Ein Dauerlauf geht nebenher | Hardware | 1.2 |
| 1.8 | Dauertest: mindestens eine Woche am Akku in Lukis Wohnung, mit der Version, die verschenkt wird. Gemeldet wird alle 5 Minuten, per Update später änderbar | Luki, Sparrow Code | 1.6 |
| 1.9 | **Fertig nach Lukis Angabe (23. Dezember: „gehäuse ist fertig, sparrow leer und alles sitzt“).** Modell und Maße nicht in der Doku. Gehäuse mit eingedrucktem Namen des Sparrows (`Sparrow XXXX`, ein Gehäuse je Board) und Gravur „V2.0“ (offen). Der Entwurf kann nach 1.1 beginnen, fertig wird es nach 1.2, weil ein Kondensator dazukommen könnte | Hardware | 1.2 |
| 1.10 | Temperatur im fertigen Gehäuse gegen ein Vergleichsthermometer prüfen, auch beim Laden. Board und Akku können den Sensor erwärmen | Hardware, Luki | 1.9 |

**2. Die App ist vollständig**

| | Was | Wer | Braucht |
|---|---|---|---|
| 2.1 | **Gebaut:** Panel in der App: Code, Layout, Räume, Ortssuche. | App | – |
| 2.2 | **Gebaut:** Sparrow entfernen, alte Geräte ohne eigenen Schlüssel gesperrt (Migration 11). **Gebaut:** alte Sparrows samt Verlauf übernehmen (Migration 12) | App | – |
| 2.3 | **Gebaut:** Panel-Firmware 2.0.0 mit Bluetooth, eigenem Schlüssel und Updates. Vorher Migration 10 | App | – |
| 2.4 | Lukis Panel einmal per USB umstellen, Ablauf mit der App testen | Luki | 2.1, 2.3 |
| 2.5 | Mitteilungen bei schwachem Akku und Ausfall. Braucht eine Migration und Schlüssel bei Apple und Google. Schwelle deutlich über 30 Minuten: Ohne WLAN sucht der Sparrow nur alle 30 Minuten, bei leerem Akku schweigt er mindestens 6 Stunden | App, Luki | – |
| 2.6 | Geräteübersicht für Luki: online, Akku, WLAN-Signal, Version, Update-Ergebnis | App | 1.5 |
| 2.7 | Entscheiden: Messwerte nach 30 Tagen verdichten (Migration 6)? Die Datenschutzerklärung muss dazu passen | Luki, App | – |
| 2.8 | Regelmäßige Sicherung der Datenbank klären | App, Luki | – |

**3. Test wie ein Freund**

| | Was | Wer | Braucht |
|---|---|---|---|
| 3.1 | Registrierung in Supabase einschalten, „Confirm email“ an. Mailversand über Resend läuft | Luki | – |
| 3.2 | Mit neuer Adresse und echtem Code anmelden, einladen, Konto löschen | Luki, App | 3.1, 1.3 |
| 3.3 | ~~Test auf Android~~ **Geklappt 24. Dezember** (Luki: „er hat geklappt“, „5E14 und Android“): vom Übergabeblatt bis zum per Bluetooth eingerichteten Sparrow, mit einem anderen Konto. Damit ist Android für Freunde frei. Nicht einzeln bestätigt: Werte und Akku-Anzeige in der App, zweites Akku ab/an | Luki | 4.4 |
| 3.4 | Auf iPhone und Android: Einrichten, WLAN wechseln, Mitteilung, Panel | Luki, App | 1.6, 2.1 bis 2.6, 3.3 |
| 3.5 | Generalprobe: Jemand ohne Vorwissen richtet mit Karte und App alles allein ein. Das Gerät hängt im Kanal `stable` und bekommt dabei ein Update | Luki | 3.4 |

**4. Stores**

| | Was | Wer | Braucht |
|---|---|---|---|
| 4.1 | Verträge zur Auftragsverarbeitung und Regionen bei Supabase, Vercel, Resend prüfen, Datenschutzerklärung ergänzen | Luki, App | 2.7 |
| 4.2 | Expo (EAS) einrichten, Store-Builds für beide Plattformen | Luki, App | 2.1 bis 2.6 |
| 4.3 | Postfach und Konto für die Prüfer, Texte, Bilder | Luki, App | 3.1 |
| 4.4 | Apple: öffentlicher TestFlight-Link, später „nicht gelistet“ beantragen. Android: APK auf `/app/android.apk` ablegen ([Checkliste](store/checkliste.md), Abschnitt 7). Der Play-Test (Abschnitt 6) ist zurückgestellt (Luki, 23. Dezember) | Luki | 3.4, 4.1 bis 4.3 |
| 4.5 | **Android-Entwicklerregistrierung vor März 2027:** in der Android Developer Console bzw. Play Console Identität bestätigen und die App `com.hanssparrow.app` mit dem EAS-Signaturschlüssel anmelden. Ohne das lässt sich die APK auf zertifizierten Geräten ab der weltweiten Einführung (Januar 2027 in Play und sechs weiteren Stores, bis März 2027 überall) nur noch über einen umständlichen Umweg installieren ([Google](https://developer.android.com/developer-verification), [Zeitplan](https://developer.android.com/developer-verification/guides/distributor-resources)) | Luki | – |

**5. Übergabe**

| | Was | Wer | Braucht |
|---|---|---|---|
| 5.1 | **Entschieden (Luki, 23. Dezember):** vorerst keine eigene Domain, QR-Code auf `https://hans-app-nine.vercel.app/app`. Diese Adresse steht dann gedruckt auf Karten und Sheets und muss auch nach einem späteren Domainwechsel weiter funktionieren: Vercel-Projekt und diese Adresse behalten, `/app` dort nie entfernen, bei einer eigenen Domain höchstens weiterleiten | Luki | – |
| 5.2 | ~~Seite „App laden“ unter `/app`~~ erledigt am 23. Dezember, live | App | 5.1 |
| 5.2a | ~~APK aus Vercel Blob~~ **Erledigt 23. Dezember:** Speicher `hans-downloads`, Datei `hans-hauswart-1.0.0-4.apk`, `HANS_ANDROID_APK_URL` umgestellt und live geprüft. Nächster Schritt: ein Befehl für neue APKs (eigener Punkt) | Projektleiter | 5.2 |
| 5.2b | ~~Übergabeblatt~~ fertig und zum Druck freigegeben (23. Dezember), `docs/uebergabe/`. Eine A4-Seite mit QR-Code auf `/app`, Stil und Ton wie `/app`, Kontakt nur per Mail. Textentwurf als Karte im Chat Hans - App, Einrichtung und Boxinhalt folgen von Sparrow und Hardware | App | 5.2 |
| 5.3 | ~~Quick-Start-Karte~~ **entfällt** (Luki, 23. Dezember): ersetzt durch das Übergabeblatt und den Namen, der auf das Gehäuse gedruckt ist. `tools/karte/` bleibt vorerst liegen, nicht drucken. Eigene Karte für das Panel offen | App, Luki | – |
| 5.4 | Endprüfung je Gerät: lädt, meldet Werte und Akkustand, Antenne fest | Luki, Hardware | 1.9, 1.10 |
| 5.5 | Vor dem Verschenken jeden Sparrow in der App entfernen. Das reicht (Luki, 23. Dezember: „ich verschenke nur an freunde, das wlan passwort kann drauf bleiben“). Löschen und neu flashen entfällt. Der Sparrow behält Kennung und Schlüssel, das Konto der Beschenkten kann ihn ohne Flashen hinzufügen (`register_sparrow` übernimmt entfernte Geräte mit passendem Schlüssel). Nicht entfernt kommt dort „Er gehört schon jemandem“ | Luki | 2.2, 5.4 |
| 5.6 | Version für `stable` freigeben. Geräte von Freunden hängen nie im Kanal `luki` | Luki | 1.8, 3.5 |
| 5.7 | Einpacken: Firmware 1.2.0 (Einrichten per Akku ab und wieder an), Kanal `stable`, geladen, in der App entfernt (5.5), gedrucktes Übergabeblatt in der Box (5.2b, die Karte entfällt) | Luki | 5.5, 5.6 |
| 5.8 | Link auf `/app` schicken bzw. QR-Code auf Sheet und Karte. Android: einmal „unbekannte Quellen“ erlauben. Eintragen der Google-Adresse entfällt, solange Android als APK kommt | Luki | 4.4 |

Bekommt der erste Freund nur einen Sparrow und kein Panel, sind 2.3, 2.4 und die
Panel-Karte keine Voraussetzung. Das entscheidet Luki.

### Pflanzen

Zweiter Bereich der App (Luki, 28. Dezember). Plan, Regeln und Aufträge P1 bis P6: [PFLANZEN.md](PFLANZEN.md).
Hält das Verschenken der Sparrows nicht auf, App-Code entsteht deshalb auf `app/pflanzen` statt auf `main`.

1. Modelltest mit Lukis Fotos
2. Migration 13 einspielen (Luki), Erinnerungen (P5), Datenschutz (P6)
3. Zeichnungen der Pflanzen überarbeiten (Luki: „noch nicht so super“, erst die Funktion)
4. Später: Fotoverlauf, Rhythmus an die Raumwerte anpassen, Fotos automatisch auswerten

### Unabhängig davon

- **Ideen aus den Messdaten, nicht entschieden, nicht bauen** (Recherche des Projektleiters, 28. Dezember, Luki hat sie gesehen):
  Lüftungsampel aus Feuchte und Temperatur innen gegen außen, Schimmelwarnung, Mitteilungen (zu feucht oder kalt, Frost,
  Fenster vergessen).
- **Langfristig, nicht bauen: IKEA-Lampen und -Steckdosen (Dirigera).** Keine offizielle Schnittstelle gefunden, Ansteuerung
  vermutlich nur aus dem Heimnetz. Das PRD schließt Smart Home bisher aus, das müsste Luki erst ändern.
- **Für den nächsten gemeinsamen Build vor dem ersten Geschenk:** App-Texte zum Namen des Sparrows von „Karte in der Box“ auf „Gehäuse“ umstellen (`mobile/src/components/setup/steps.tsx`, `choose` und `foreign`). Luki: „der name des sparrows ist auf das gehäuse eingedruckt“. Android-Build 4 hat es noch nicht. Karte im Chat Hans - App.
- **Erledigt bis auf die Builds (23. Dezember): Einrichtungstexte auf „Akku kurz ab- und wieder anstecken“ umstellen.** Texte auf `main`, offen sind neue Builds für iOS und Android (Luki, 23. Dezember:
  RESET ist versteckt, Beschenkte stecken den Akku ab und an). iOS-Build 6 und die APK sagen noch RESET und BOOT,
  danach braucht es neue Builds für beide Plattformen, gesammelt. Karte mit Wortlautvorschlag im Chat Hans - App,
  Luki gibt den Wortlaut frei. Grundlage Firmware 1.2.0: Strom an öffnet immer die Einrichtung, zehn Minuten lang,
  das Ladekabel muss dabei ab sein. Sparrow Code bestätigt noch. Am Board noch nicht geprüft. Ladedauer bei leerem
  Akku nicht gemessen, keine Minutenzahl zusagen. Übergabeblatt „So geht's“ erst danach.
  In `mobile/src/components/setup/steps.tsx`:
  1. WLAN-Wechsel (`BOOT_STEP`, Tipp in `not_found`): In 1.2.0 öffnet RESET allein die Einrichtung, auch mit
     gespeichertem WLAN. „Dann BOOT zwei Sekunden halten“ entfiele dann.
  2. Leerer Akku (`NOT_FOUND`): „startet die Einrichtung erst, wenn er am Kabel hängt“ stimmt ohne Kabelerkennung
     nicht. Unter 3,30 V öffnet er auch am Kabel nicht, erst ab 3,45 V. Also erst eine Weile laden, dann RESET.
     Die Dauer liefert Sparrow Code.
- **Später: Panel-Firmware im Browser installieren.** Von Luki zurückgestellt (24. Dezember: „wir schreiben die Panel
  Einrichtung in die Zukunft, heute machen wir alle Panel Firmwares hier drüber drauf“). Idee: eine Installationsseite, nur
  für den reTerminal E1002. Panel per USB an den Computer, Seite in Chrome oder Edge öffnen, „Installieren“ klicken. Gemeint
  ist nach Einordnung des Projektleiters diese Seite, nicht die Einrichtung in der App (gebaut, 2.1). Bis dahin bespielt Luki
  die Panels per USB am eigenen Mac.
- **Später: Signieren ohne Lukis Mac.** Von Luki zurückgestellt (16. Dezember), keine
  Voraussetzung für den ersten Freund. Heute geht es
  nur dort, mit dem Werkzeug aus dem Projekt Vogelhaus. `release.py` muss auch mit dem
  Ersatzschlüssel signieren können, sonst gibt es nach einem Verlust des Macs keine Updates.
- **Alte Meldewege abschalten**, sobald Lukis Sparrows (Migration 12) und das Panel die neue
  Firmware haben. Vorher schaltet Luki auf dem Nistkasten-Pi die Meldung an Hans ab (Projekt
  Vogelhaus, Thread in `birdcam-web` oder Dienst `birdcam-hans`), sonst scheitert sie danach nur.
  Dann in Hans `public.birdhouse_visits` löschen (eigene Migration). Server und Edge Functions
  auf die neuen Schlüssel umstellen, `EPAPER_TOKEN` in Vercel löschen, zuletzt in Supabase die
  alten Schlüssel (`anon`, `service_role`) abschalten.

Gestrichen (Luki, 21. Dezember): **Schnittstelle zu Piepmatz.** Vogelzahlen kommen nicht
mehr aufs Panel, damit beide Layouts gleich sind. Aus dem Projekt Vogelhaus braucht Hans dann nur noch das
Signierwerkzeug (siehe oben).
