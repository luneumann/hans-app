# Datenschutz-Angaben in den Stores

Aus Code und Datenbank abgeleitet, Stand Dezember 2026. Ändert sich, was Hans speichert, müssen diese Angaben und die Seite `/datenschutz` mit.

## Apple: App Privacy

„Erfassen Sie Daten?“ **Ja.** Für alle Zeilen gilt: mit der Identität verknüpft, **nicht** fürs Tracking, Zweck nur „App-Funktionalität“.

| Datentyp | Warum |
|---|---|
| E-Mail-Adresse | Anmeldung mit Code (`signInWithOtp`) |
| Name | Beim Einladen gibt man einen Namen ein (`invites.name`, `household_members.name`) |
| Benutzer-ID | Konto bei Supabase |
| Ungefährer Standort | Wetterort fürs Panel (`household_settings`), freiwillig, per Ortsname gewählt, siehe [unten](#wetterort-und-ungefährer-standort) |
| Andere Benutzerinhalte | Namen von Haushalt und Räumen |
| Andere Daten | Messwerte, Zustand von Sparrows und Panels (Akku, WLAN-Signal, Firmware), beim Panel dazu letzter Bildabruf, Layout und Räume |

Nicht ankreuzen: Genauer Standort, Suchverlauf (Hans speichert die Ortssuche nicht, ob Open-Meteo sie protokolliert, vor dem Ausfüllen dort nachlesen), Kontakte, Fotos, Nutzungsdaten, Diagnose, Geräte-ID, Käufe. Die App enthält keine Analyse-, Werbe- oder Absturz-Werkzeuge (`mobile/package.json`).

## Google: Datensicherheit

| Frage | Antwort |
|---|---|
| Werden Daten erhoben? | Ja |
| Bei der Übertragung verschlüsselt? | Ja, HTTPS |
| Löschung möglich? | Ja, in der App und über `/konto-loeschen` |

| Datenart | Erhoben | Weitergegeben | Pflicht | Zweck |
|---|---|---|---|---|
| E-Mail-Adresse | ja | nein | ja | Kontoverwaltung |
| Nutzer-IDs | ja | nein | ja | Kontoverwaltung, App-Funktionalität |
| Name | ja | nein | nein | App-Funktionalität |
| Andere nutzergenerierte Inhalte (Haushalt, Räume) | ja | nein | ja | App-Funktionalität |
| Ungefährer Standort (Wetterort) | ja | nein | nein | App-Funktionalität |

Messwerte haben bei Google keine eigene Kategorie. Sie kommen vom Sparrow oder Panel und nicht vom Handy. Supabase, Vercel und Resend sind Dienstleister und zählen bei Google nicht als Weitergabe. An Open-Meteo geht der Suchtext nur, weil der Nutzer selbst sucht und die App dort darauf hinweist. Auch das zählt nicht als Weitergabe. Für das Wetter schickt später Hans' Server die Koordinaten des Ortes dorthin, ohne Konto, Haushalt oder IP-Adresse des Handys. Deshalb steht beim Wetterort „Weitergegeben: nein“.

## Berechtigungen auf Android

| Recht | Wofür |
|---|---|
| `BLUETOOTH_SCAN` (`neverForLocation`), `BLUETOOTH_CONNECT` | Sparrow oder Panel finden und einrichten, ab Android 12 |
| `ACCESS_FINE_LOCATION`, nur bis Android 11 | Ohne dieses Recht erlaubt Android dort keine Bluetooth-Suche |

## Wetterort und ungefährer Standort

Die App fragt den Standort des Handys nie ab, es gibt dafür keine Berechtigung. Sie speichert aber einen Ort, den jemand für seine Wohnung auswählt, samt Koordinaten auf Ortsgenauigkeit.

- **Google** meint mit „Standort“ den Standort von Nutzer oder Gerät in einem Gebiet ab 3 km², ohne zu sagen, woher er kommt.
- **Apple** beschreibt „Coarse Location“ als Standort von Nutzer oder Gerät mit geringerer Genauigkeit als drei Nachkommastellen. Die gespeicherten Koordinaten haben mehr Stellen, bezeichnen aber die Ortsmitte und nicht die Person.

**Entschieden (Luki, 16. Dezember 2026): bei beiden als „Ungefährer Standort“ angeben**, vorsichtshalber, denn der Wetterort verrät, wo jemand ungefähr wohnt. So ausfüllen:

| | Apple | Google |
|---|---|---|
| Datentyp | Ungefährer Standort | Ungefährer Standort |
| Zweck | App-Funktionalität | App-Funktionalität |
| Mit der Identität verknüpft | ja | (fragt Google nicht) |
| Tracking / Weitergabe | nein | nein |
| Freiwillig | (fragt Apple nicht) | ja |
| Genauer Standort | nein | nein |

Die Datenschutzseite sagt dasselbe (Abschnitt 2, „Wetterort“). Die App fragt weiter kein Standortrecht dafür ab. Auf das Recht `ACCESS_FINE_LOCATION` hat das keinen Einfluss, es bleibt allein für Bluetooth bis Android 11.

## Häufige Fehler

- **WLAN-Passwort:** nicht angeben. Es geht per Bluetooth an den Sparrow oder das Panel und nie an den Server. Die App merkt es sich nur im geschützten Speicher des Handys, ohne iCloud. Was das Handy nur zum eigenen Gerät verlässt, gilt nicht als erhoben.
- **Push-Tokens:** nicht angeben. Das PRD sieht sie vor, im Code und in der Datenbank gibt es sie noch nicht.
- **Tracking bei Apple:** überall Nein. Dienstleister sind kein Tracking.
