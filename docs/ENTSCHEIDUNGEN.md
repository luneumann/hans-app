# Entscheidungen

Was gilt und warum, alle aus dem Dezember 2026. Eine geänderte Entscheidung wird hier ersetzt,
mit Datum. Bauteile und ihre Gründe stehen in [HARDWARE.md](HARDWARE.md), technische
Gründe der Sparrow-Firmware in [ENTWICKLUNG.md](../firmware/sparrow/ENTWICKLUNG.md).

## Produkt

| Entscheidung | Grund |
|---|---|
| Freunde bekommen fertige Sparrows und richten sie allein mit dem Handy ein | Was Luki vorab erledigen kann, muss kein Freund tun |
| Android schon in Version 1, beide Stores gleichzeitig (14. und 15. Dez.) | Keine Plattform hängt hinterher. Folge: Ohne Test auf einem echten Android-Handy wird nicht ausgeliefert |
| Verteilung nur per Link: Apple „nicht gelistet“, Google interner oder geschlossener Test | Hans ist für Freunde, nicht für die Öffentlichkeit |
| Web-Dashboard entfernt (15. Dez.) | Luki nutzt nur noch App und Panel. Letzter Stand: `c3ca705` |
| Zieltemperatur 20 °C, „kühl“ erst unter 18,5 °C, „warm“ über 24 °C (28. Dez.) | Luki: „Das ist vollkommen ausreichend.“ Die Untergrenze ist um dieselben 1,5 Grad mitgewandert. App und Panel müssen gleich rechnen (`mobile/src/lib/comfort.ts`, `server/utils/epaper/comfort.ts`) |
| Pflanzen: feste Gießtage je Haushalt, jede Pflanze kommt an dem Tag dran, der ihrem Rhythmus am nächsten liegt (28. Dez.) | Luki will möglichst selten gießen und trotzdem alle Pflanzen ungefähr versorgen. Genaue Regel: [PFLANZEN.md](PFLANZEN.md) |
| Keine Vogelzahlen mehr auf dem Panel, die Schnittstelle zu Piepmatz entfällt (21. Dez.) | Beide Layouts sollen dasselbe zeigen |
| Pflanzen-Erinnerungen auf Android vorerst ohne Firebase, also nur iPhone (28. Dez.) | Luki: „wir lassen firebase eerstmal, das ist nochmal eine neues tool“ |
| Akkustand: Raumansicht zeigt immer Prozent und Volt, ab 20 % hervorgehoben, die Übersicht warnt ab 10 % | Ein beim Laden zu hoher Wert ist in Ordnung, deshalb kein Lade-Hinweis |
| Freunde bekommen vorerst den öffentlichen TestFlight-Link, später „nicht gelistet“ | Am schnellsten weiterzugeben |
| Vor dem Verschenken reicht es, den Sparrow in der App zu entfernen (23. Dez.) | Luki: „ich verschenke nur an freunde, das wlan passwort kann drauf bleiben“ |
| Messwerte gelten als privat | Sie verraten, wann jemand zu Hause ist |
| Kein Modelltest für die Pflanzenerkennung, es bleibt bei Haiku 5.5. Luki: „Ohne Test weiter“ (29. Dez.) | Statt des Vergleichs mit eigenen Fotos zeigt die fertige App, ob die Erkennung reicht |
| Anthropic rechnet die Pflanzenerkennung weltweit, nicht nur in den USA. Luki: „Weltweit lassen“ (29. Dez.) | Einwilligung in der App, Store-Prüferhinweis und Datenschutzseite nennen die Länder. „Nur USA“ ginge später in der Claude Console, ohne neuen Code |

## Datenbank und Konten

| Entscheidung | Grund |
|---|---|
| Ein Supabase-Projekt für alle Haushalte, getrennt durch Zeilenrechte im Schema `hans` | Kein Server je Freund. Die Trennung wird mit Tests geprüft |
| Anmelden mit Code per E-Mail | Kein Passwort, das man vergisst oder verliert |
| Jedes Gerät hat einen eigenen, selbst erzeugten Schlüssel, die Datenbank kennt nur den Hash | Ein Gerät kann nur eigene Werte schreiben. Ein Image passt für alle |
| Migration 6 (Verdichtung nach 30 Tagen) bleibt vorerst aus | Sie löscht Einzelwerte. Erst entscheiden, dann muss auch die Datenschutzerklärung passen |
| Die alten Tabellen und Meldewege bleiben, bis Lukis Geräte umgestellt sind | Seine Sensoren und das Panel sollen durchgehend laufen |

## Sparrow

| Entscheidung | Grund |
|---|---|
| WLAN per Bluetooth mit Espressifs verschlüsselter Bereitstellung, kein QR-Code | Das Passwort geht verschlüsselt über die Luft. Zum Erkennen reicht der Name auf der Karte. Preis für „kein Code“: [Grenze der Verschlüsselung](SPARROW-EINRICHTUNG.md) |
| Die App merkt sich das WLAN-Passwort, nur im Schlüsselbund dieses Handys (16. Dez.) | Von Luki gewünscht: beim nächsten Gerät nicht neu tippen. Gemerkt wird erst, wenn das Gerät online ist, beim Abmelden ist es weg |
| Einrichtung öffnet sich, wenn der Sparrow Strom bekommt: Akku kurz ab und an, ohne USB-Kabel (ab Firmware 1.2.0, 23. Dez.) | RESET liegt im Gehäuse verdeckt, kein Loch dafür |
| Kabelerkennung an D2 zurückgestellt (23. Dez.), Code bleibt | Luki: „die werden wir nicht mehr machen in absehbarer Zeit“ |
| Der Gerätename `Sparrow XXXX` ist aufs Gehäuse gedruckt, keine Quick-Start-Karte, dafür das Übergabeblatt (23. Dez.) | So gehört jedes Gehäuse eindeutig zu seinem Board |
| Zählung V‹Generation›.‹Revision› (13. Dez.): Generation bei anderem Board, Chip, Stromversorgung oder Sensor, Revision bei Pinbelegung, Spannungsteiler, Akku oder Gehäuse. Der heutige Sparrow ist V2.0 | V1 war der D1 Mini am Netzteil. Änderungen ohne Folgen zählen nicht |
| Updates über das Internet vor dem ersten verschenkten Sparrow | Sonst käme jedes Gerät bei einem Fehler zurück auf den Tisch |
| Updates sind signiert, Rückfall auf die alte Version nach 5 Minuten ohne angenommene Meldung | Auch ein übernommener Server kann keine fremde Firmware aufspielen. Startet oder meldet die neue Version nicht, läuft wieder die alte. Spätere Fehler fängt der Test auf Lukis Geräten ab, deshalb erst `luki`, dann `stable` |
| Meldung alle 5 Minuten | Per Update änderbar, hält also nichts auf |

## Panel

| Entscheidung | Grund |
|---|---|
| Der Server zeichnet ein fertiges Bild, das Panel zeigt es nur an | Änderungen am Aussehen brauchen keine neue Firmware |
| Zuordnung über einen achtstelligen Code auf dem Bildschirm | Nur wer davorsteht, kann das Panel übernehmen |
| Gleiches Bluetooth-Verfahren wie beim Sparrow, nicht Improv | Improv überträgt das WLAN-Passwort unverschlüsselt. Die App braucht keine zweite Bibliothek |
| Das Panel prüft Signaturen selbst, mit eigener ESPHome-Erweiterung | Gleicher Schutz wie beim Sparrow |
| Zwei Layouts, alles auf Deutsch. Vorhersage in Layout 2 nur von 21 bis 10 Uhr | Von Luki so gewählt |
| Nachts wacht das Panel seltener auf (16. Dez.), die Zeiten gibt der Server vor | Spart Akku. Zeiten lassen sich ohne neue Firmware ändern |
| Panel einrichten ohne zusätzlichen Code vom Bildschirm (16. Dez.) | Gleich wie beim Sparrow |
| Alte Geräte ohne eigenen Schlüssel lassen sich in der App nicht entfernen (16. Dez.) | Sie ließen sich nicht neu koppeln, der Verlauf wäre weg |
| TestFlight darf vor dem Android-Test an erste Testpersonen (16. Dez.) | Schneller Rückmeldung. Die Auslieferung mit Geräten bleibt auf beiden Plattformen gleichzeitig |
| Verlauf der alten Sparrows zieht auf die neue Firmware mit um (16. Dez.) | Sonst blieben alte Einträge als stille Räume stehen |
| Wetterort in den Stores als „Ungefährer Standort“ angeben (16. Dez.) | Vorsichtshalber, obwohl die App den Standort nicht abfragt |
| Wetterort per Ortssuche, nie per Koordinaten oder Standort des Handys | Einfacher, und die App braucht kein Standortrecht |
| Android kommt vorerst als direkte APK über `/app`, der geschlossene Play-Test ist zurückgestellt (Luki, 23. Dez.) | Kein Eintrag der Google-Adresse je Freund. Updates kommen nicht von selbst, die APK liegt unter fester Adresse `/app/android.apk`, weil Links von expo.dev nach etwa 30 Tagen verfallen |
| QR-Code auf Karten und Übergabe-Sheet zeigt auf `https://hans-app-nine.vercel.app/app`, vorerst keine eigene Domain (Luki, 23. Dez.) | Gedruckte Adressen lassen sich nicht zurückholen: Vercel-Projekt und Adresse bleiben auch nach einem Domainwechsel erreichbar |
| Bei einem späteren Wechsel zu Google Play beim Anlegen der App den EAS-Signaturschlüssel hochladen, nicht Googles eigenen Schlüssel wählen (23. Dez.) | Sonst passt die Play-Version nicht zur APK, und jeder Freund müsste die App löschen und neu installieren |

## Signaturen

| Entscheidung | Grund |
|---|---|
| Ein zentraler Schlüssel für alle Projekte von Luki | Nur einer muss geschützt und gesichert werden. Der Projektname in der signierten Nachricht verhindert Verwechslungen |
| Hauptschlüssel in der Secure Enclave, Ersatzschlüssel verschlüsselt in Lukis Google Drive | Der Hauptschlüssel verlässt den Mac nie, der Ersatz ist für den Verlust des Macs da. Server und Sparrow erkennen ihn an, `release.py` kann damit noch nicht signieren |
