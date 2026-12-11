# Hans für iOS

Zeigt Temperatur, Luftfeuchtigkeit und Luftdruck der eigenen Wohnung. Gebaut mit Expo 54, nur für iPhones.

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

## Mit echten Daten anmelden

1. Einmalig Supabase einrichten, siehe unten.
2. In `mobile/.env` `EXPO_PUBLIC_DEMO=0` setzen und Adresse und **öffentlichen** Schlüssel eintragen (Dashboard → Settings → API). Nie `service_role` oder `sb_secret_…`.
3. `npm run ios` neu starten. E-Mail-Adresse eingeben, Code aus der E-Mail eintippen.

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
| Sparrow | `SPATZ 23452` und weitere, per Knopf oder als QR-Code mit dem Inhalt `hans://pair?code=SPATZ23452` |
| Einladung | Knopf „Probe-Einladung einfügen“ |

Echte Sparrows einrichten kann die App noch nicht. Solange `radio` in `src/lib/backend.tsx` leer ist, erscheint „Sparrow hinzufügen“ nur in der Probe. Das Bluetooth dafür ersetzt später `src/lib/setup/radio.ts`.

## Wie die App sich verhält

- Werte ab 20 Minuten gelten als veraltet, Räume ohne Werte seit 24 Stunden werden eingeklappt.
- Sie lädt beim Öffnen, jede Minute und beim Herunterziehen neu. Ohne Netz bleibt der letzte Stand sichtbar.
- Die Sitzung liegt im Schlüsselbund des iPhones. Beim Abmelden verschwindet auch der gespeicherte Stand.
- Einladungen gehen als Link. Macht ein Messenger ihn nicht antippbar, fügt man die ganze Nachricht in der App ein.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `src/app` | Bildschirme, jede Datei eine Seite |
| `src/components` | Hans, Diagramm, Bausteine |
| `src/lib` | Rechenregeln und Daten. `api.supabase.ts` spricht mit der Datenbank, `api.demo.ts` erfindet Werte, `probe.ts` spielt die Probe |
| `src/lib/setup` | Ablauf beim Einrichten eines Sparrows |

Gelesen wird nur das Schema `hans`, geändert nur über dessen Funktionen. Die alten Tabellen `sensor_readings` und `devices` kommen nicht vor.

## Prüfen

```bash
npm run typecheck
npm test
```
