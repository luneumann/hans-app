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
| Panel | Code `K7MX P2QD` |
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

Alle Anfragen an den Sparrow laufen strikt nacheinander. Das Passwort geht nicht über `provision()` der Bibliothek, sondern über `src/lib/setup/wifiConfig.ts`; `hans-status` fragt die App erst, wenn diese Übergabe zu Ende ist, mit der Zeitgrenze `HANDOVER_MS` (20 s) in `bluetooth.ts`. Danach fragt sie `hans-status` im Sekundentakt, höchstens `JOIN_DEADLINE_MS` (75 s nach der Uhr) in `flow.ts`; ohne Endzustand hört sie auf und bietet „Nochmal oder anderes WLAN“ an. Der Grund steht in `wifiConfig.ts`.

## Panel einrichten

„Panel einrichten“ steht unter Haushalt, auf der leeren Übersicht und auf der ersten Seite ohne Haushalt. Ablauf: Code vom Panel, Raum, Layout mit Räumen, Wetterort. Nur Besitzer dürfen das, Gäste sehen das Panel und einen Hinweis.

- Zugeordnet wird gleich nach dem Code, mit dem Platzhalter „Neues Panel“ als Raum. Bricht jemand ab, geht es unter Haushalt weiter.
- `src/lib/panel/flow.ts` ist der Ablauf, `panel.ts` Code und Raumwahl, `places.ts` die Ortssuche. Die Raumwahl muss zu `pickRooms` im Server passen, ein Test vergleicht beide.
- Das WLAN per Bluetooth fehlt noch. Es kommt vor den Code und endet mit `toCode()`. Bis dahin braucht ein Panel sein WLAN schon.
- Die Ortssuche fragt Open-Meteo direkt, ohne Schlüssel. Gespeichert wird nur der Ortsname ohne Region, weil er so auf dem Panel steht.
- Die Vorschaubilder erzeugt `npm run panel:vorschau` im Hauptordner.

Entfernen: einen Sparrow unten auf seiner Raumseite, ein Panel unten auf seiner Seite. Beides löscht den Verlauf.

## Wie die App sich verhält

- Werte ab 20 Minuten gelten als veraltet, Räume ohne Werte seit 24 Stunden werden eingeklappt.
- Sie lädt beim Öffnen, jede Minute und beim Herunterziehen neu. Ohne Netz bleibt der letzte Stand sichtbar.
- Die Sitzung liegt im Schlüsselbund des iPhones, auf Android verschlüsselt im Keystore. Beim Abmelden verschwindet auch der gespeicherte Stand.
- Einladungen gehen als Link. Macht ein Messenger ihn nicht antippbar, fügt man die ganze Nachricht in der App ein.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `src/app` | Bildschirme, jede Datei eine Seite |
| `src/components` | Hans, Diagramm, Bausteine |
| `src/lib` | Rechenregeln und Daten. `api.supabase.ts` spricht mit der Datenbank, `api.demo.ts` erfindet Werte, `probe.ts` spielt die Probe |
| `src/lib/panel` | Einrichten eines Panels, Räume und Ortssuche |
| `src/lib/setup` | Einrichten eines Sparrows: `flow.ts` ist der Ablauf, `radio.ts` die Schnittstelle zum Sparrow, `bluetooth.ts` das echte Bluetooth |

Gelesen wird nur das Schema `hans`, geändert nur über dessen Funktionen. Die alten Tabellen `sensor_readings` und `devices` kommen nicht vor.

## Prüfen

```bash
npm run typecheck
npm test
```
