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
| **Keine Selbst-Anmeldung** | Authentication → Sign In / Providers | „Allow new users to sign up“ bleibt aus |
| **Mailversand** | Authentication → Emails → SMTP Settings | Eigenen Anbieter eintragen. Der eingebaute Versand ist nur zum Testen gedacht und stark begrenzt. |

**Freunde hinzufügen:** Die App legt keine Konten an. Luki legt sie unter Authentication → Users → Add user an, mit „Auto Confirm User“. Das Passwort dort braucht niemand, es kann zufällig sein. Danach klappen Anmeldung und Einladung.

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
| `src/lib` | Rechenregeln und Daten. `api.supabase.ts` spricht mit der Datenbank, `api.demo.ts` erfindet Werte |

Gelesen wird nur das Schema `hans`, geändert nur über dessen Funktionen. Die alten Tabellen `sensor_readings` und `devices` kommen nicht vor.

## Prüfen

```bash
npm run typecheck
npm test
```
