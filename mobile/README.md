# Hans für iOS und Android

Zeigt Temperatur, Luftfeuchtigkeit und Luftdruck der eigenen Wohnung. Gebaut mit Expo 54, für iPhones und Android-Handys.

## Starten

Braucht Xcode und Node 20 oder neuer.

```bash
cd mobile
npm install
cp .env.example .env
npm run ios
```

Beim ersten Mal dauert es ein paar Minuten. Danach läuft die App im Simulator mit **Demo-Daten**, ohne Konto und ohne Netz.

In der Demo gilt jeder sechsstellige Code, nur `000000` ist falsch. Andere Zustände (offline, leer, nur Mitglied …) wählt man über den Link `hans://demo`:

```bash
xcrun simctl openurl booted hans://demo
```

## Android

Braucht JDK 17, das Android SDK und mindestens 8 GB freien Platz (der erste Build belegt gut 5 GB). Das JDK 25 aus Android Studio ist für Gradle 8.14 zu neu.

```bash
brew install openjdk@17
```

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
```

```bash
npx expo prebuild -p android && cd android && ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a
```

NDK, Build-Tools und CMake lädt Gradle beim ersten Mal selbst. `android/` wird wie `ios/` erzeugt und nicht eingecheckt. Die Debug-APK liegt danach unter `android/app/build/outputs/apk/debug/` (rund 50 MB).

Stand 15.12.2026: Der Debug-Build für `arm64-v8a` läuft durch. Im Emulator (Android 16) ist die Probe von der Anmeldung bis „Konto löschen“ durchgespielt, samt Tastatur und Zurück-Taste. Ungetestet sind die Rechte-Abfrage, Bluetooth, die Anmeldung mit echtem Konto, ältere Android-Versionen und der Store-Build.

Der Emulator verlangt beim ersten Start rund 7,4 GB freien Platz. Die Debug-APK hat das Recht `SYSTEM_ALERT_WINDOW` und erlaubt unverschlüsselte Verbindungen, beides braucht nur der Entwicklungsserver. Im Release-Manifest fehlt beides.

Was auf Android anders ist:

- **Rechte:** Vor jeder Suche fragt `src/lib/setup/permissions.ts` nach „Geräte in der Nähe“, bis Android 11 nach dem Standort.
- **Zurück-Taste:** Beim Einrichten wirkt sie wie das Kreuz oben und fragt nach. Bei der Anmeldung führt sie vom Code zur Adresse.
- **Ränder und Tastatur:** `EDGES` und `KeyboardRoom` in `src/components/ui.tsx`.

Store-Builds laufen über EAS (`eas.json`), siehe [Checkliste](../docs/store/checkliste.md).

## Mit echten Daten anmelden

1. Einmalig Supabase einrichten, siehe unten.
2. In `mobile/.env` `EXPO_PUBLIC_DEMO=0` setzen und Adresse und **öffentlichen** Schlüssel eintragen (Dashboard → Settings → API). Nie `service_role` oder `sb_secret_…`.
3. `EXPO_PUBLIC_SITE_URL` auf die Adresse des Hans-Servers setzen (`https://…`, ohne Pfad). Damit erscheint der Link zur Datenschutzerklärung, ohne die Variable fehlt er.
4. `npm run ios` neu starten. E-Mail-Adresse eingeben, Code aus der E-Mail eintippen.

`.env` wird nicht eingecheckt.

### Wenn sich der Schlüsselbund nicht lesen lässt

Das kommt vor, wenn die App vor dem ersten Entsperren des Handys startet. `supabase-js` meldet dann nichts, deshalb liest `onUser()` in `api.supabase.ts` selbst nach: dreimal kurz hintereinander, danach erscheint die Anmeldung. Bei jeder Rückkehr in die App folgt der nächste Versuch. Die gespeicherte Sitzung bleibt dabei liegen. Geprüft in `session.test.ts`.

### Prüfer-Konto

Apple und Google müssen ohne Code per E-Mail hineinkommen. Steht in `EXPO_PUBLIC_REVIEW_EMAIL` eine Adresse, fragt die Anmeldung genau bei ihr nach einem Passwort und verschickt keinen Code (`src/lib/review.ts`, entschieden in `sendCode()`). Ohne die Variable gibt es den Weg nicht, in Probe und Demo auch nicht. Die Adresse steckt lesbar in der App, das Passwort steht nur im Supabase-Dashboard und in den Store-Formularen.

Den Haushalt „Testwohnung“ legt `supabase/testwohnung.sql` an, mit Werten für 90 Tage im Voraus. So sehen sie ohne Zeitplan immer frisch aus. Nur für dieses Konto endet deshalb jede Abfrage von Messwerten bei jetzt (`reviewer` in `api.supabase.ts`). Die Schritte stehen in der [Checkliste](../docs/store/checkliste.md), Abschnitt 4.

## Aufs eigene iPhone

Läuft danach ohne Mac weiter. Braucht rund 4 GB freien Platz, ein iPhone mit eingeschaltetem
Entwicklermodus am Kabel und das Apple-Konto in Xcode. `.env` muss vorher stimmen (Abschnitt oben),
die Werte werden fest eingebaut. Alles in `mobile/`:

```bash
npm ci
```

```bash
LANG=en_US.UTF-8 npx expo run:ios --device --configuration Release --no-bundler
```

`ios/` entsteht dabei von selbst, das Entwicklerteam trägt Expo aus dem Zertifikat im Schlüsselbund
ein. Hat sich `app.json` oder ein natives Paket geändert, vorher `npx expo prebuild -p ios --clean`.

## Supabase einrichten

Alles im Supabase-Dashboard. Die Namen der Menüs können leicht abweichen.

| Was | Wo | Einstellung |
|---|---|---|
| **Daten freigeben** | Settings → API → Exposed schemas | `hans` hinzufügen. Sonst meldet die App „Hans kommt nicht an die Daten“. |
| **Code in der E-Mail** | Authentication → Emails → Templates | In „Magic Link“ **und** „Confirm signup“ den Link durch `{{ .Token }}` ersetzen, zum Beispiel `Dein Code für Hans: {{ .Token }}` |
| **E-Mails bestätigen** | Authentication → Sign In / Providers → Email | „Confirm email“ eingeschaltet lassen |
| **Mailversand** | Authentication → Emails → SMTP Settings | Eigenen Anbieter eintragen. Der eingebaute Versand ist nur zum Testen gedacht und stark begrenzt. |

### Vor dem ersten Freund

Freunde melden sich selbst an: E-Mail eingeben, Code eintippen, fertig. Ein Konto entsteht dabei von allein. Dafür schaltet Luki im Dashboard um:

1. **Neue Konten erlauben:** Authentication → Sign In / Providers → „Allow new users to sign up“ an. Solange das aus ist, bekommen neue Adressen eine Meldung, bestehende Konten funktionieren weiter.
2. **„Confirm email“ bleibt an.** Sonst könnte sich jemand mit einer fremden Adresse anmelden.
3. **Mail-Grenzen prüfen:** Authentication → Rate Limits. Für jede Anmeldung geht eine Mail raus. Je Adresse gibt es höchstens eine pro Minute, dazu kommt das Limit des eigenen Mailanbieters.

Danach einmal mit einer neuen Adresse testen: Neue Konten bekommen die Mail „Confirm signup“, bestehende „Magic Link“. Die App nimmt beide Codes.

## Probe

„Probe ansehen“ auf der ersten Seite oder unter Haushalt → Mehr zeigt den Weg eines neuen Nutzers, auch in der fertigen App. Alles ist erfunden und verschwindet beim Beenden, echte Daten bleiben unberührt. Der gelbe Balken oben zeigt, dass die Probe läuft. Ein Tipp darauf wählt, was schiefgehen soll.

| Wofür | Probe-Wert |
|---|---|
| Anmelden | Code `123456` |
| Sparrow | einen aus der Liste antippen, Bluetooth braucht es nicht |
| Panel | eins aus der Liste antippen, danach der Code `K7MX P2QD` |
| Wetterort | `Musterstadt` oder `Beispielhausen`, gesucht wird nirgends |
| Einladung | Knopf „Probe-Einladung einfügen“ |

## Sparrow einrichten

Protokoll und Anmeldung: [SPARROW-EINRICHTUNG.md](../docs/SPARROW-EINRICHTUNG.md). Voraussetzungen:

- **Ein echtes Handy.** Im Simulator gibt es kein Bluetooth, in der Demo fehlen die Knöpfe.
- **Migration `20261211000700_sparrow_anmeldung.sql`** in Supabase. Fehlt sie, sagt die App „Das geht noch nicht“ und legt nichts an.

So öffnet man die Einrichtung am Sparrow:

| | |
|---|---|
| Fabrikneu | RESET drücken, zehn Minuten Zeit |
| WLAN wechseln | RESET kurz drücken und loslassen, dann BOOT zwei Sekunden halten |

Das gilt ab Firmware 1.0.1. Der Text steht an einer Stelle: `BOOT_HOLD` in `src/components/setup/steps.tsx`.

Bei leerem Akku öffnet RESET die Einrichtung erst, wenn der Sparrow an USB-C hängt. Findet die App nichts, sagt sie das (Text: `NOT_FOUND` in `src/components/setup/steps.tsx`).

Alle Anfragen an den Sparrow laufen strikt nacheinander. Das Passwort geht nicht über `provision()` der Bibliothek, sondern über `src/lib/setup/wifiConfig.ts`; `hans-status` fragt die App erst, wenn diese Übergabe zu Ende ist, mit der Zeitgrenze `HANDOVER_MS` (20 s) in `bluetooth.ts`. Danach fragt sie `hans-status` im Sekundentakt, höchstens `JOIN_DEADLINE_MS` (75 s nach der Uhr) in `connect.ts`; ohne Endzustand hört sie auf und bietet „Nochmal oder anderes WLAN“ an. Der Grund steht in `wifiConfig.ts`.

### Auswege

Regel: Ist ein Sparrow angemeldet, führt von jeder Seite ein Knopf weiter und einer zurück in die Übersicht, wo er als „Einrichten fortsetzen“ steht. Entfernt wird er nur nach Rückfrage. `src/lib/setup/exits.test.ts` prüft das an den echten Seiten. Neue Schritte, Fehler oder Zustände müssen dort in die Listen, sonst scheitert der Typecheck.

- **„Später weitermachen“** (`later()` in `connect.ts`): Bei `no_internet` und `server_unreachable` ist das WLAN gespeichert, deshalb schickt die App vorher `hans-end` mit `done`, höchstens `LATER_MS` lang. Sonst bliebe das Gerät bis zum Ende seiner Einrichtung still. Gilt auch beim Panel, dort geht es danach mit „Es zeigt schon einen Code“ weiter. Nie bei unklarem Zustand und nie beim Entfernen.
- **Unbekannter Zustand** (`unknown`) wird nie dem WLAN angelastet. Nach der Frist kommt eine neutrale Seite, auch wenn zuletzt `checking` kam: Dann steht das WLAN schon.
- **Fortsetzen:** Hat er sich seit der Anmeldung beim Server gemeldet, fehlt nur der Raum (`seenAt` in `readings.ts`). Verglichen wird `last_seen_at` mit `paired_at`, denn `last_seen_at` bleibt beim Entfernen und erneuten Anmelden stehen. Ohne Meldung geht es über Bluetooth weiter.
- **Ohne Messwert** endet das Einrichten nach kurzer Geduld mit „Dein Sparrow ist verbunden“, Übersicht und Raumseite sagen dasselbe.
- **Texte:** alle in `src/lib/setup/texts.ts`, vorläufig bis zur Freigabe durch Luki.
- **In der Probe:** „Server nicht erreichbar, meldet sich später doch“, „Sparrow verbunden, misst noch nichts“ und „Unbekannter Zustand beim Verbinden“.

### Gemerktes WLAN-Passwort

Meldet ein Gerät `online`, merkt sich die App das Passwort und schlägt es beim nächsten Sparrow oder Panel im selben Netz vor (`src/lib/wifiMemory.ts`).

- **Wo:** ein einziger Eintrag `hans.wifi` im Schlüsselbund, gleich geschützt wie die Sitzung, nur auf diesem Gerät. WLAN-Namen stehen nie im Schlüsselnamen, SecureStore erlaubt dort keine Leerzeichen, Umlaute oder Emojis. Wird es zu voll, fällt das älteste Netz heraus.
- **Wem:** Die Konto-ID steht mit drin. `onUser()` in `api.supabase.ts` löscht den Eintrag beim Abmelden, beim Kontowechsel und bei `SIGNED_OUT`, die Neuinstallation löscht ihn zusammen mit der Sitzung. Scheitert das Löschen, wird es vor dem nächsten Zugriff nachgeholt.
- **Im Feld** stehen nur Punkte als Platzhalter, nie das Passwort selbst. Wer tippt, fängt neu an, deshalb kann „Passwort zeigen“ es nicht verraten (`passwordField()`).
- **`wrong_password`** löscht das gemerkte Passwort für dieses Netz. Offene Netze werden nicht gemerkt.
- **Klemmt der Schlüsselbund,** gibt es nur keinen Vorschlag. Fehler werden verschluckt und nie geloggt.
- **Die Probe** hat ihren eigenen Speicher, nur im Arbeitsspeicher.

## Panel einrichten

Protokoll: `docs/PANEL-EINRICHTUNG.md`, dasselbe wie beim Sparrow bis auf `hans-info` und die Anmeldung. „Panel einrichten“ steht unter Haushalt, auf der leeren Übersicht und auf der ersten Seite ohne Haushalt. Nur Besitzer dürfen das, Gäste sehen das Panel und einen Hinweis.

### Ablauf

| Schritt | Was passiert |
|---|---|
| Wecken | Grüne Taste am Panel kurz drücken. „Es zeigt schon einen Code“ überspringt Bluetooth |
| Suchen, wählen | Bluetooth-Namen mit `Panel ` am Anfang, der Name steht auf dem Bildschirm |
| WLAN, Passwort | wie beim Sparrow, derselbe Code |
| Code | Erscheint rund eine Minute nach `done`, das Feld ist schon da. `claim_device` ordnet das Panel zu |
| Raum, Layout, Räume, Wetterort | `updateDevice`, `set_display`, `set_weather_place` |

- **Reihenfolge:** Erst das WLAN, dann der Code. Beim Sparrow ist es umgekehrt, er wird vor dem WLAN angemeldet.
- **`paired: true`** in `hans-info`: Nach dem WLAN ist Schluss. Der Wert kann veraltet sein, deshalb führt „Es zeigt einen Code“ trotzdem zur Eingabe.
- **Abbruch:** Nach dem Code heißt der Raum erst „Neues Panel“. Daran erkennt die App unter Haushalt, dass noch etwas fehlt, und macht dort weiter (`/panel-setup?resume=<id>`).
- **WLAN wechseln:** auf der Seite des Panels (`/panel-setup?wifi=1`). Grüne Taste 5 Sekunden halten, dann derselbe Weg ohne Code.
- **Nach dem Speichern** holt das Panel das neue Bild bei einem Tastendruck, sonst nach bis zu 15 Minuten, von 0 bis 6 Uhr bis zu einer Stunde (Text: `NEXT_IMAGE`).
- Die Ortssuche fragt Open-Meteo direkt, ohne Schlüssel. Gespeichert wird nur der Ortsname ohne Region, weil er so auf dem Panel steht.

### Wo was liegt

| Datei | Inhalt |
|---|---|
| `src/lib/setup/connect.ts` | `ConnectFlow`: suchen, verbinden, WLAN, Fristen. Sparrow (`setup/flow.ts`) und Panel (`panel/flow.ts`) bauen darauf auf |
| `src/lib/setup/radio.ts`, `bluetooth.ts` | Schnittstelle und echtes Bluetooth. `parsePanelInfo` prüft `hans-info` des Panels |
| `src/lib/panel/panel.ts` | Code und Raumwahl. Sie muss zu `pickRooms` im Server passen, ein Test vergleicht beide |
| `src/lib/panel/places.ts`, `openMeteo.ts` | Ortssuche |
| `src/app/panel-setup.tsx`, `panel-edit.tsx`, `panel/[id].tsx` | Einrichten, eine Einstellung ändern, Seite des Panels |
| `src/components/setup/steps.tsx`, `panelWords.ts` | Gemeinsame Seiten. Die Texte des Sparrows stehen in `steps.tsx` (`SPARROW`), die des Panels in `panelWords.ts` |
| `src/lib/probe.ts` | erfundene Panels und alle Störungen |

Die Vorschaubilder erzeugt `npm run panel:vorschau` im Hauptordner.

### Prüfen

1. `npm test` und `npm run typecheck`. `panel.test.ts` deckt Erfolg, falsches Passwort, kein Internet, abgelaufenes Fenster und Abbruch ab, `setup.test.ts` den Sparrow.
2. Die Probe einmal durchspielen, dazu die Störungen über den gelben Balken. „Panel hatte schon einen Haushalt“ zeigt den Weg mit `paired: true`.
3. Mit echtem Handy und Panel, denn im Simulator gibt es kein Bluetooth: neu einrichten, WLAN wechseln, Panel entfernen und wieder zuordnen. **Stand 16.12.2026 noch nicht gemacht.** Auch die Aufrufe an die echte Datenbank sind von der App aus ungeprüft.

### Offen

- Austreten als Letzter und „Konto löschen“ gehen an der Sperre für alte Geräte vorbei (siehe „Entfernen“).
- Der Server rechnet das Wetter in deutscher Zeit, Wetterorte in anderen Zeitzonen werden ungenau.
- Der Text der Bluetooth-Abfrage auf dem iPhone nennt das Panel erst nach dem nächsten nativen Build (`app.json`).

### Entfernen

Geräte ohne eigenen Schlüssel (die alten Sparrows und das bisherige Panel vor dem Umstieg) ließen sich nicht neu koppeln. Statt des Knopfs steht dort ein Satz, warum (`src/lib/remove.ts`). Die App fragt dafür `api.canRemove()`: Die Datenbank sagt nur Ja oder Nein (`removable`), den Schlüssel liest die App nie.

| Antwort | App |
|---|---|
| Ja | Entfernen wie immer |
| Nein | gesperrt, auch der Server lehnt ab |
| unklar (Migration 11 fehlt, kein Netz) | Entfernen mit Warnung |

In der Demo sind alle drei zu sehen: Wohnzimmer, Panel Flur, Balkon.

### Eigene Messwerte

Ein Panel misst selbst Temperatur und Feuchte, aber keinen Luftdruck. Aktuelle Werte und Verlauf stehen auf seiner Seite, mit denselben Bausteinen wie beim Raum (`src/components/measured.tsx`). In der Übersicht erscheint es mit dem Zusatz „Panel“ und zählt bei Hans' Satz „Drinnen ist es …“ mit. Hat es nie gemessen, fehlt beides.

`api.rooms()` liefert weiter nur Sparrows. Die messenden Panels hält `store.tsx` getrennt in `panels`, damit sie nie in die Raumwahl für Layout 1 geraten: Dort nimmt der Server nur Sparrows.

Entfernen: einen Sparrow unten auf seiner Raumseite, ein Panel unten auf seiner Seite. Beides löscht den Verlauf.

## Pflanzen

Reiter „Klima“ und „Pflanzen“ unten. Der Umschalter fehlt ohne Haushalt und solange Migration `20261228001300_pflanzen.sql` in Supabase fehlt, dann sieht die App aus wie vorher. Auftrag und Entscheidungen: [PFLANZEN.md](../docs/PFLANZEN.md).

- **Nächster Gießtag:** rechnet allein die Datenbank (`plant_overview.next_day`). `fakeNextDay` in `memory.ts` spielt das nur für Demo und Probe nach.
- **Fotos:** Das Handy verkleinert sie (1280 px unter 300 KB, 320 px für die Übersicht, höchstens 1092 px zum Bestimmen) und dreht sie richtig herum. `stripJpeg` wirft danach alle Angaben hinaus, auch den Standort. `plants.test.ts` prüft das mit `fixtures/gps.jpg`, einem gerechneten Bild mit erfundenem Ort im Meer.
- **Bestimmen:** Vor dem ersten Mal fragt die App um Zustimmung, denn das Foto geht an Anthropic in den USA. Sie lässt sich unter „Neue Pflanze“ zurücknehmen. Von Hand geht es immer.
- **Neuer Versuch ohne Doppel:** Pflanze und Foto bekommen ihre Kennung auf dem Handy.
- **„Foto oder Notiz dazu“** ergänzt den eben gemachten Eintrag über `hans.update_log`. Er behält seine Kennung, deshalb lässt sich das Gießen in der Übersicht weiter zurücknehmen. Das geht nur bei eigenen Einträgen.
- **Giftigkeit** ist immer als ungeprüft gekennzeichnet, „ungiftig“ steht nirgends.
- **Demo:** `hans://demo?s=versorgt&go=/plants`, dazu `ohnePflanzen`, `klimaNur` (Migration fehlt) und `unerkannt`.
- **Probe:** sendet keine Fotos und bestimmt immer dasselbe. Störungen über den gelben Balken.
- **Texte:** gemeinsame in `src/lib/plants/texts.ts`, vorläufig bis zur Freigabe durch Luki.

Neu sind `expo-image`, `expo-image-picker`, `expo-image-manipulator` und `expo-notifications`. Ein früher gebautes `Hans.app` reicht deshalb nicht, es braucht einen nativen Build.

### Mitteilungen

Gieß-Erinnerungen verschickt der Server ([plants-cron](../supabase/functions/plants-cron/README.md)), die App plant selbst nichts. Zwei Schalter:

- **Je Pflanze** („Ans Gießen erinnern“, beim Anlegen und Bearbeiten), gilt für den ganzen Haushalt, am Anfang an.
- **Je Handy** (Gießtage → „Auf diesem Handy“), am Anfang aus. Erst beim Einschalten fragt die App um Erlaubnis und meldet den Empfänger an.

`src/lib/push/push.ts` merkt sich unter `hans.push`, für welches Konto dieses Handy angemeldet ist. Beim Start erneuert es die Anmeldung still, beim Abmelden löscht es sie auf dem Server und auf dem Handy. Eins von beiden genügt, deshalb klappt es auch ohne Netz. `phone.ts` ist der Teil mit `expo-notifications`, `tap.ts` entscheidet, was nach dem Tippen passiert. Demo und Probe haben nur einen Schalter im Arbeitsspeicher.

Ohne die Zugangsdaten unten läuft die App normal, nur der Schalter meldet: „Diese Version von Hans kann auf diesem Handy noch keine Mitteilungen empfangen.“ Einmal einrichten, danach für beide Plattformen neu bauen:

**Apple**

1. Beim nächsten iOS-Build fragt EAS nach Push Notifications. Einrichten lassen und einen neuen Schlüssel (Apple Push Notifications service key) erzeugen lassen. Von Hand geht es mit `npx eas-cli@latest credentials --platform ios`.
2. Fragt EAS nach einem neuen Provisioning Profile, zustimmen. Das alte kennt Mitteilungen noch nicht.

**Android** (zurückgestellt, Luki, 28. Dezember. Bis dahin gibt es Erinnerungen nur auf dem iPhone)

1. Auf <https://console.firebase.google.com> ein Projekt anlegen, Google Analytics aus.
2. Darin eine Android-App mit dem Paketnamen aus `app.json` anlegen und `google-services.json` laden.
3. Die Datei bei EAS hinterlegen: expo.dev → Projekt → Environment variables → Name `GOOGLE_SERVICES_JSON`, Typ Datei, Sichtbarkeit Secret, für `production` und `preview`. Für lokale Builds reicht sie als `mobile/google-services.json`, Git übergeht sie. `app.config.js` nimmt, was da ist.
4. In Firebase unter Projekteinstellungen → Dienstkonten einen privaten Schlüssel erzeugen und bei expo.dev → Projekt → Credentials → Android → FCM V1 service account key hochladen. Diese Datei gehört nie ins Repo oder in einen Chat. Danach lokal löschen.

Stand 28.12.2026: im iOS-Simulator mit Demo und Probe durchgespielt, auch mit der größten Systemschrift. **Ungeprüft:** echte Datenbank, echter Fotospeicher, echte Bestimmung, echte Kamera, Android.

## Wie die App sich verhält

- Werte ab 20 Minuten gelten als veraltet, beim Panel erst ab 75 (`PANEL_STALE_MS`): Es misst nur beim Aufwachen, nachts etwa stündlich. Dieselbe Grenze gilt für Lücken in seinem 24-Stunden-Verlauf. Räume ohne Werte seit 24 Stunden werden eingeklappt.
- Sie lädt beim Öffnen, jede Minute und beim Herunterziehen neu. Ohne Netz bleibt der letzte Stand sichtbar.
- Die Sitzung liegt im Schlüsselbund des iPhones, auf Android verschlüsselt im Keystore. Beim Abmelden verschwindet auch der gespeicherte Stand.
- Einladungen gehen als Link. Macht ein Messenger ihn nicht antippbar, fügt man die ganze Nachricht in der App ein.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `src/app` | Bildschirme, jede Datei eine Seite |
| `src/components` | Hans, Diagramm, Bausteine |
| `src/lib` | Rechenregeln und Daten. `api.supabase.ts` spricht mit der Datenbank, `api.demo.ts` erfindet Werte, `probe.ts` spielt die Probe |
| `src/lib/plants`, `src/components/plants` | Pflanzen: Regeln, Fotos, Speicher und Bausteine |
| `src/lib/push` | Mitteilungen auf diesem Handy |
| `src/lib/panel` | Ablauf fürs Panel (`flow.ts`), Code und Raumwahl, Ortssuche |
| `src/lib/setup` | Bluetooth und WLAN: `connect.ts` ist der gemeinsame Teil für Sparrow und Panel, `flow.ts` der Ablauf des Sparrows, `radio.ts` die Schnittstelle zum Gerät, `bluetooth.ts` das echte Bluetooth |

Gelesen wird nur das Schema `hans`, geändert nur über dessen Funktionen. Die alten Tabellen `sensor_readings` und `devices` kommen nicht vor.

## Prüfen

```bash
npm run typecheck
npm test
```

### Neuer Code ohne nativen Build

Für die Probe im Simulator reicht ein früher gebautes `Hans.app` (Release), solange sich nativ nichts geändert hat. Nur das Bündel wird getauscht, `APP` zeigt auf eine Kopie der App:

```bash
npx expo export:embed --platform ios --dev false --minify false --entry-file node_modules/expo-router/entry.js --bundle-output /tmp/main.js --assets-dest "$APP"
node_modules/react-native/sdks/hermesc/osx-bin/hermesc -emit-binary -O -out "$APP/main.jsbundle" /tmp/main.js
codesign -f -s - "$APP"
xcrun simctl install booted "$APP"
```
