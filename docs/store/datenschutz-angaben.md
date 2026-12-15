# Datenschutz-Angaben in den Stores

Aus Code und Datenbank abgeleitet, Stand Dezember 2026. Ändert sich, was Hans speichert, müssen diese Angaben und die Seite `/datenschutz` mit.

## Apple: App Privacy

„Erfassen Sie Daten?“ **Ja.** Für alle Zeilen gilt: mit der Identität verknüpft, **nicht** fürs Tracking, Zweck nur „App-Funktionalität“.

| Datentyp | Warum |
|---|---|
| E-Mail-Adresse | Anmeldung mit Code (`signInWithOtp`) |
| Name | Beim Einladen gibt man einen Namen ein (`invites.name`, `household_members.name`) |
| Benutzer-ID | Konto bei Supabase |
| Andere Benutzerinhalte | Namen von Haushalt und Räumen |
| Andere Daten | Messwerte und Zustand der Sparrows (Akku, WLAN-Signal, Firmware) |

Nicht ankreuzen: Standort, Kontakte, Fotos, Nutzungsdaten, Diagnose, Geräte-ID, Käufe. Die App enthält keine Analyse-, Werbe- oder Absturz-Werkzeuge (`mobile/package.json`).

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

Messwerte haben bei Google keine eigene Kategorie. Sie kommen vom Sparrow und nicht vom Handy. Supabase, Vercel und Resend sind Dienstleister und zählen bei Google nicht als Weitergabe.

## Berechtigungen auf Android

| Recht | Wofür |
|---|---|
| `BLUETOOTH_SCAN` (`neverForLocation`), `BLUETOOTH_CONNECT` | Sparrow finden und einrichten, ab Android 12 |
| `ACCESS_FINE_LOCATION`, nur bis Android 11 | Ohne dieses Recht erlaubt Android dort keine Bluetooth-Suche |

## Häufige Fehler

- **WLAN-Passwort:** nicht angeben. Es geht per Bluetooth an den Sparrow und nie an den Server.
- **Push-Tokens:** nicht angeben. Das PRD sieht sie vor, im Code und in der Datenbank gibt es sie noch nicht.
- **Wetterort:** Die Datenbank hat Felder dafür, die App fragt ihn noch nicht ab. Kommt das dazu, bei beiden Stores „Ungefährer Standort“ prüfen.
- **Tracking bei Apple:** überall Nein. Dienstleister sind kein Tracking.
