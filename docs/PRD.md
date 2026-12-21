# Hans-App: Product Requirements Document

*Stand: 10. Dezember 2026. Beschlossen von Luki, wenn nicht als Vorschlag markiert.*

## Überblick

Hans misst Temperatur, Luftfeuchtigkeit und Luftdruck in der Wohnung und auf dem
Balkon. Bisher läuft es nur bei Luki. Mit der App können auch Freunde Hans
benutzen: Sie bekommen fertige Sparrows und richten sie allein mit dem iPhone ein.

## Problem

- Wer wissen will, wie warm und feucht es zu Hause ist, braucht heute ein
  teures oder geschlossenes System.
- Hans löst das günstig, lässt sich aber nicht weitergeben: WLAN und Gerätename
  stecken fest in der Firmware, und alles ist auf eine Wohnung ausgelegt.

## Zielgruppe

Freunde von Luki mit iPhone. Sie müssen nichts von Technik verstehen, nicht löten
und nichts flashen. Je Wohnung gibt es einen Sparrow draußen, mehrere drinnen und
auf Wunsch ein E-Ink-Dashboard.

## Kernprinzip

**Auspacken, verbinden, läuft.** Was Luki vorab erledigen kann, muss kein Freund
tun.

## Features

### P0: Version 1

**Sparrow einrichten**
- Sparrow per Bluetooth finden und am Namen auf der Karte in der Box erkennen, ohne QR-Code
- WLAN auswählen und Passwort eingeben, Übertragung per Bluetooth
- Raum benennen, drinnen oder draußen wählen
- WLAN später über denselben Ablauf wechseln
- Klare Fehlermeldungen: falsches Passwort, Netz nicht gefunden, kein Internet

**Werte**
- Aktuelle Werte je Raum und draußen
- Verlauf je Raum: 24 Stunden und 7 Tage
- Sichtbar machen, wenn ein Wert veraltet ist

**Akku-Warnung**
- Mitteilung, wenn ein Sparrow bald geladen werden muss
- Mitteilung, wenn ein Sparrow ausfällt

**E-Ink-Dashboard**
- Display aus der App einrichten und mit der Wohnung verbinden
- Räume und Wetterort wählen
- Eins von zwei Layouts wählen

**Haushalt**
- Anmelden mit einem Code per E-Mail, ohne Passwort
- Freunde registrieren sich selbst, auf demselben Weg
- Weitere Personen einladen und wieder entfernen
- Sparrow entfernen, Konto und Daten löschen

**Plattformen**
- iOS und Android, beide mit derselben Version

**Für Luki**
- Gerätestatus aller Sparrows: online, Akkustand, WLAN-Signal, Firmware-Version
- Firmware-Updates über das Internet (Vorschlag). Sonst müsste jeder verschenkte
  Sparrow bei einem Fehler zurück auf den Tisch.

### P1: Danach
- Lüften-Hinweise aus Innen- und Außenwerten

## Anti-Features

- **Kein Web-Dashboard für Freunde.** Eine Oberfläche reicht.
- **Keine Einsicht in fremde Wohnungen**, auch nicht für Luki.
- **Kein Smart Home.** Hans misst und zeigt an, steuert aber nichts.

## Datenschutz und Datenmodell

| Daten | Haushalt | Andere Haushalte | Luki als Admin |
|---|---|---|---|
| Messwerte, Raumnamen, Wetterort | ja | nein | nein |
| Gerätestatus | ja | nein | ja |
| WLAN-Passwort | nur auf dem Gerät und auf dem Handy, das es eingerichtet hat | nein | nein |

- Messwerte verraten, wann jemand zu Hause ist, und gelten deshalb als privat.
- Als Eigentümer der Datenbank könnte Luki technisch trotzdem an die Werte kommen.
  Das steht offen in der App.
- Messwerte werden nach 30 Tagen zu Stundenwerten verdichtet.

**Grobes Modell:** Haushalte, Mitglieder (Besitzer oder Mitglied), Einladungen,
Geräte (Haushalt, Typ, Raumname, drinnen/draußen, Schlüssel nur als Hash, Status),
Messungen (eine Zeile je Messung mit allen Werten), Push-Tokens.

**Zugriff:** Jedes Gerät hat einen eigenen Schlüssel und kann nur eigene Werte
schreiben. Kein Konto für Freunde, bevor die Trennung der Haushalte getestet ist.

**Umzug:** Lukis Wohnung wird der erste Haushalt, die Historie bleibt erhalten. Die
alten Sparrows messen weiter, bis sie umgebaut sind.

## Tech-Stack

| Teil | Entscheidung | Begründung |
|---|---|---|
| App | Expo, iOS und Android | Wie Piepmatz, Einrichtung und Einladungen als Vorlage |
| Datenbank und Konten | Bestehendes Supabase-Projekt | Gehört seit dem Ende von ORBIT allein Hans |
| E-Ink-Bild | Bestehender Nuxt-Server auf Vercel | Erzeugt das Bild schon heute |
| Sparrow | XIAO ESP32-C3 mit BME280 und Akku | Von der Hardware beschlossen, kann Bluetooth |
| Verteilung | App Store und Google Play, gleichzeitig | Freunde laden die App wie jede andere |

Das Web-Dashboard fällt weg, sobald die App alles kann, was Luki dort nutzt. Der
Server bleibt.

## Externe Abhängigkeiten

- **Supabase:** kostenlos bis 500 MB Datenbank
- **Apple:** Developer-Konto, Prüfung jeder Version. TestFlight nur noch zum Testen.
- **Google Play:** eigenes Entwicklerkonto, Prüfung jeder Version.
- **Expo:** Push-Mitteilungen
- **E-Mail-Versand** für die Anmeldecodes, Anbieter offen
- **Bauteile:** Ohne ESP32-C3 lässt sich die WLAN-Einrichtung nicht testen.

## Erfolgskriterien

Drei Monate nach dem ersten verschenkten Sparrow (Vorschlag):
- Zwei Freunde benutzen Hans.
- Ein Freund richtet einen Sparrow ohne Hilfe in unter fünf Minuten ein.
- 95 % der erwarteten Messungen kommen an.
- Kein Haushalt hat je Daten eines anderen gesehen.

## Nicht in Version 1

Lüften-Hinweise, Verkauf, 5-GHz-WLAN. Vogelzahlen kommen gar nicht aufs Panel
(Luki, 21. Dezember): beide Layouts zeigen dasselbe.

## Offene Fragen

1. Was kostet ein Sparrow, und wer bezahlt Sparrows und E-Ink-Dashboard?
2. Messintervall 5 oder 10 Minuten? (Hardware)
3. Wie kommt das WLAN auf das E-Ink-Dashboard: per App oder anders?
4. Welcher Dienst verschickt die Anmeldecodes?
5. Wann gilt ein Sparrow als ausgefallen, ab welchem Akkustand wird gewarnt?
6. Öffentlich im Store oder nur per Link (Apple „nicht gelistet“, Google
   geschlossener Test)?
6. Wie lange bleiben die Stundenwerte?
