# Datenschutz-Angaben in den Stores

Aus Code und Datenbank abgeleitet, Stand 28. Dezember 2026, **mit dem Bereich „Pflanzen“**. In die Stores gehört dieser Stand erst mit dem ersten Build, der Pflanzen enthält, zusammen mit der neuen Seite `/datenschutz`. Ändert sich, was Hans speichert, müssen diese Angaben und die Seite `/datenschutz` mit.

## Apple: App Privacy

„Erfassen Sie Daten?“ **Ja.** Für alle Zeilen gilt: mit der Identität verknüpft, **nicht** fürs Tracking, Zweck nur „App-Funktionalität“.

| Datentyp | Warum |
|---|---|
| E-Mail-Adresse | Anmeldung mit Code (`signInWithOtp`) |
| Name | Beim Einladen gibt man einen Namen ein, dazu trägt man sich auf Wunsch selbst ein (`invites.name`, `household_members.name`) |
| Benutzer-ID | Konto bei Supabase |
| Ungefährer Standort | Wetterort fürs Panel (`household_settings`), freiwillig, per Ortsname gewählt, siehe [unten](#wetterort-und-ungefährer-standort) |
| Fotos oder Videos | Nur Fotos: Pflanzen und Logbuch (Speicher `hans-pflanzen`), dazu das Foto zur Bestimmung an Anthropic, freiwillig |
| Geräte-ID | Empfänger-Kennung für Erinnerungen (`push_devices`), nur wenn man sie einschaltet. Expo bekommt dabei auch eine Kennung der Installation, siehe [unten](#mitteilungen) |
| Andere Benutzerinhalte | Namen von Haushalt und Räumen, Pflanzen, Logbuch und Notizen |
| Andere Daten | Messwerte, Zustand von Sparrows und Panels (Akku, WLAN-Signal, Firmware), beim Panel dazu letzter Bildabruf, Layout und Räume |

Nicht ankreuzen: Genauer Standort, Suchverlauf (Hans speichert die Ortssuche nicht, ob Open-Meteo sie protokolliert, vor dem Ausfüllen dort nachlesen), Kontakte, Nutzungsdaten, Diagnose, Käufe. Die App enthält keine Analyse-, Werbe- oder Absturz-Werkzeuge (`mobile/package.json`).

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
| Andere nutzergenerierte Inhalte (Haushalt, Räume, Pflanzen, Logbuch, Notizen) | ja | nein | ja | App-Funktionalität |
| Fotos | ja | nein | nein | App-Funktionalität |
| Geräte- oder andere IDs (Empfänger-Kennung) | erst mit Firebase | nein | nein | App-Funktionalität |
| Ungefährer Standort (Wetterort) | ja | nein | nein | App-Funktionalität |

Messwerte haben bei Google keine eigene Kategorie. Sie kommen vom Sparrow oder Panel und nicht vom Handy. Supabase, Vercel und Resend sind Dienstleister und zählen bei Google nicht als Weitergabe. An Open-Meteo geht der Suchtext nur, weil der Nutzer selbst sucht und die App dort darauf hinweist. Auch das zählt nicht als Weitergabe. Für das Wetter schickt später Hans' Server die Koordinaten des Ortes dorthin, ohne Konto, Haushalt oder IP-Adresse des Handys. Deshalb steht beim Wetterort „Weitergegeben: nein“.

Anthropic und Expo arbeiten im Auftrag von Hans und zählen deshalb ebenfalls nicht als Weitergabe. Beim Foto kommt hinzu, dass die App vorher fragt. „Kurzlebig verarbeitet“ passt beim Foto nicht: Hans speichert es, und auch Anthropic bewahrt es bis zu 30 Tage auf.

Solange Firebase zurückgestellt ist, bekommt die Android-App keine Empfänger-Kennung und schickt keine an Expo oder Hans. Die Zeile „Geräte- oder andere IDs“ gilt deshalb erst, wenn ein Android-Build mit Firebase erscheint.

## Berechtigungen auf Android

| Recht | Wofür |
|---|---|
| `BLUETOOTH_SCAN` (`neverForLocation`), `BLUETOOTH_CONNECT` | Sparrow oder Panel finden und einrichten, ab Android 12 |
| `ACCESS_FINE_LOCATION`, nur bis Android 11 | Ohne dieses Recht erlaubt Android dort keine Bluetooth-Suche |
| `CAMERA` | Pflanze fotografieren. Android fragt erst beim Tippen auf „Foto aufnehmen“ |
| `POST_NOTIFICATIONS` | Erinnerungen ans Gießen. Android fragt ab Version 13 erst beim Einschalten von „Auf diesem Handy“ |
| `RECEIVE_BOOT_COMPLETED` | Bringt `expo-notifications` mit, für geplante Mitteilungen nach einem Neustart. Hans plant selbst keine |
| `WAKE_LOCK`, `ACCESS_NETWORK_STATE`, `com.google.android.c2dm.permission.RECEIVE` | Bringt Firebase Messaging mit, das in `expo-notifications` steckt |
| Zahl am App-Symbol, je Hersteller (Samsung, HTC, Sony, Huawei, Oppo und andere) | Bringt `ShortcutBadger` mit, steckt ebenfalls in `expo-notifications`. Hans zeigt keine Zahl an |

Gesperrt in `mobile/app.json`: Mikrofon (`RECORD_AUDIO`), `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE` und `SYSTEM_ALERT_WINDOW`. Für die Fotoauswahl braucht Hans kein Recht: Sie läuft über die Auswahl des Systems, Hans bekommt nur das gewählte Bild. `READ_MEDIA_IMAGES` kommt nicht vor, die Erklärung zu Foto-Rechten in der Play Console sollte deshalb entfallen.

Quelle sind die Manifeste der Bibliotheken, am 28. Dezember 2026 gelesen, die von Firebase und ShortcutBadger in der neuesten statt in der eingebauten Fassung. **Am fertigen Build ungeprüft:** In der Play Console oder auf expo.dev die Liste der Berechtigungen vergleichen.

## Berechtigungen auf dem iPhone

| Recht | Text in der App | Wann |
|---|---|---|
| Kamera | „Damit kannst du deine Pflanze fotografieren.“ | beim Tippen auf „Foto aufnehmen“ |
| Fotos | „Damit kannst du ein Foto deiner Pflanze auswählen.“ | Die Auswahl des Systems braucht kein Recht. Der Text muss trotzdem da sein, weil die Bibliothek das Recht abfragen kann |
| Mitteilungen | fester Text von Apple | beim Einschalten von „Auf diesem Handy“ |
| Bluetooth | „Damit findet Hans deinen Sparrow oder dein Panel und verbindet das Gerät mit dem WLAN.“ | beim Einrichten |

## Pflanzenfotos und Bestimmung

- Die App verkleinert jedes Foto auf dem Handy und entfernt EXIF mit Koordinaten, XMP, IPTC und Kommentare (`mobile/src/lib/plants/jpeg.ts`). `plants-identify` macht das noch einmal.
- An Anthropic geht entweder ein JPEG mit höchstens 1092 px Kante oder der eingetippte Artname, dazu der feste Text der Anfrage. Kein Name, keine E-Mail-Adresse, keine Nutzer- oder Haushalts-ID. Die Anfrage kommt von Supabase, Anthropic sieht die IP-Adresse des Handys nicht.
- Vorher fragt die App (`CONSENT` in `mobile/src/lib/plants/texts.ts`). Die Zustimmung liegt nur auf dem Handy, je Konto. Zurücknehmen: „Neue Pflanze“, erste Seite.
- Hans speichert weder Anfrage noch Antwort. Gezählt werden Person und Zeitpunkt (`plant_identify_uses`): 20 je Person und Tag, 300 im Monat für alle. Zeilen älter als 31 Tage löscht erst die nächste Bestimmung, nicht der Kalender.
- Gelöschte Fotos entfernt `plants-cron` täglich, höchstens 500 Dateien je Lauf und nur Dateien älter als 24 Stunden. Das läuft erst mit Migration 14.

**Anthropic**, nachgesehen am 28. Dezember 2026:

| Frage | Angabe | Quelle |
|---|---|---|
| Vertragspartner | Anthropic Ireland, Limited für Kunden im EWR | [Commercial Terms](https://www.anthropic.com/legal/commercial-terms) |
| Auftragsverarbeitung | Der Vertrag (DPA) samt Standardvertragsklauseln ist Teil der Commercial Terms | [DPA](https://www.anthropic.com/legal/data-processing-addendum), Abschnitt C der Terms |
| Speicherdauer | Löschung innerhalb von 30 Tagen. Bei Verstößen gegen die Nutzungsregeln bis zu 2 Jahre, Bewertungen dazu bis zu 7 Jahre. Länger auch, wenn das Gesetz es verlangt | [Privacy Center](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) |
| Training | nein, außer man schickt Feedback oder erlaubt es | [Privacy Center](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training) |
| Ort | Gespeichert wird in den USA. Gerechnet wird ohne Einstellung weltweit („select countries in the US, Europe, Asia and Australia“) | [Serverstandorte](https://privacy.claude.com/en/articles/7996890-where-are-your-servers-located-do-you-host-your-models-on-eu-servers), [Data residency](https://platform.claude.com/docs/en/manage-claude/data-residency) |
| Steckbrief-Schema | Das leere Antwortformat bleibt bis zu 24 Stunden im Zwischenspeicher, ohne Foto oder Antwort | [API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention) |

`plants-identify` setzt `inference_geo` nicht, es gilt also „global“. Dabei bleibt es (Luki, 29. Dezember: „Weltweit lassen“), Einwilligung in der App und Datenschutzseite nennen die Länder. Nur in den USA rechnen ginge später ohne neuen Code: Claude Console → Data residency → beim Workspace unter „Inference geo“ nur „us“ erlauben und als Vorgabe setzen. Kostet das 1,1-Fache. Eine Speicherung in der EU gibt es nicht. Die 30 Tage gelten auch für das genutzte Modell Haiku 5.5.

## Mitteilungen

- `push_devices` enthält Empfänger-Kennung, Nutzer, Plattform und Zeitpunkt, höchstens zehn je Person. Gelöscht wird beim Ausschalten, Abmelden, Löschen des Kontos, Verlassen des letzten Haushalts und wenn der Versand meldet, dass es das Handy nicht mehr gibt.
- Beim Einschalten ruft die App Expo direkt auf. Expo bekommt die Kennung von Apple (später Google), eine zufällige Kennung der Installation, den Paketnamen und die Projekt-ID und sieht dabei die IP-Adresse.
- Die Mitteilung enthält den Titel, höchstens drei Pflanzennamen, bei mehr als drei eine Zahl, und die Kennung des Haushalts. Sie verfällt nach 12 Stunden (`ttl`).
- `push_tickets` (Belege von Expo) bleiben etwa einen Tag, `plant_reminders` (Haushalt und Tag) 31 Tage.

Nachgesehen am 28. Dezember 2026:

| Dienst | Angabe | Quelle |
|---|---|---|
| Expo (650 Industries, Inc., USA) | Speichert die Empfänger-Kennung, nennt dafür aber keine Frist. Inhalte nur bis zur Übergabe an Apple oder Google, nicht in Datenbanken | [Privacy explained](https://expo.dev/privacy-explained), [Security](https://expo.dev/security), [Push-FAQ](https://docs.expo.dev/push-notifications/faq/) |
| Expo, Vertrag | Sieht sich bei Daten der App-Nutzer als Auftragsverarbeiter, nach eigenen Angaben zertifiziert nach dem EU-US Data Privacy Framework. Ein Vertrag ist auf der Seite für Unternehmen erwähnt, der Text ist nicht öffentlich | [Privacy](https://expo.dev/privacy), [Trust](https://expo.dev/trust), [Unterauftragnehmer](https://expo.dev/privacy/subprocessors) |
| Apple (APNs) | Bewahrt eine nicht zustellbare Mitteilung 30 Tage oder kürzer auf, je nach mitgegebenem Ablauf | [Apple](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns) |
| Google (FCM), erst mit Firebase | Kennungen bleiben, bis sie gelöscht werden, danach bis zu 180 Tage in Sicherungen. Vertrag über die Firebase-Bedingungen | [Firebase](https://firebase.google.com/support/privacy) |

Was die Stores verlangen: [Apple](https://developer.apple.com/app-store/app-privacy-details/), [Google](https://support.google.com/googleplay/android-developer/answer/10787469). Apple zählt als erhoben, was länger gespeichert bleibt als für die Anfrage nötig. Das trifft auf Fotos und Empfänger-Kennung zu.

**Offen, nicht belegt:** wie lange Expo eine Kennung nach dem Abmelden behält, ob Apple Kennungen und Zustellungen darüber hinaus protokolliert, und ob ein kostenloses Expo-Konto einen Vertrag zur Auftragsverarbeitung bekommt.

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
- **Push-Tokens:** angeben, bei Apple als „Geräte-ID“, bei Google als „Geräte- oder andere IDs“, dort erst mit Firebase. Keiner der Stores nennt Push-Tokens ausdrücklich, das ist die vorsichtige Einordnung.
- **Foto zur Bestimmung:** angeben, auch wenn jemand die Pflanze danach nicht speichert. Anthropic bewahrt es bis zu 30 Tage auf.
- **Tracking bei Apple:** überall Nein. Dienstleister sind kein Tracking.
