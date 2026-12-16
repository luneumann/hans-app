# Checkliste für die Stores

Was nur Luki tun kann. Apple-Mitgliedschaft und Google-Play-Konto gibt es schon. Werte, Adressen und Zugangsdaten gehören nie in dieses Repo.

## 1. Datenschutzseite

- [ ] In Vercel unter Settings → Environment Variables für **Production** eintragen, dann neu deployen:

| Variable | Inhalt |
|---|---|
| `HANS_PRIVACY_NAME` | Name des Verantwortlichen |
| `HANS_PRIVACY_ADDRESS` | Anschrift, Zeilenumbruch als `\n` |
| `HANS_PRIVACY_EMAIL` | E-Mail für Anfragen und Löschungen |

- [ ] `/datenschutz` und `/konto-loeschen` in einem privaten Fenster öffnen. Beide müssen ohne Anmeldung gehen und dürfen keinen gelben Hinweis zeigen.
- [ ] Bei Supabase, Vercel und Resend prüfen, ob ein Vertrag zur Auftragsverarbeitung besteht und in welcher Region die Daten liegen. Aus dem Code geht beides nicht hervor. Danach Abschnitt 5 der Datenschutzerklärung ergänzen, auch um die Grundlage für die Übermittlung in die USA.
- [ ] Prüfen, ob Resend wirklich als Mailversand in Supabase eingetragen ist.
- [ ] Text einmal selbst lesen. Er ist ein Entwurf und keine Rechtsberatung.

## 2. Vor der Einreichung in der App zu klären

| Punkt | Stand |
|---|---|
| **Link zur Datenschutzerklärung** | Eingebaut, erscheint aber nur mit `EXPO_PUBLIC_SITE_URL` (Abschnitt 3). Apple verlangt den Link in der App, also vor dem Einreichen im fertigen Build antippen. |
| **Kamera-Text** | Gesetzt: „Hans nutzt die Kamera nicht.“ Die Bibliothek ESPProvision enthält Kamera-Code, deshalb prüft Apple beim Hochladen vermutlich darauf (ITMS-90683). Lehnt Apple den Text ab, kommt die Meldung per E-Mail. |
| **Bluetooth auf Android** | Ungetestet, es fehlt ein Android-Handy. |

## 3. Expo (EAS)

Die Profile stehen in `mobile/eas.json`: `preview` baut eine APK zum direkten Installieren, `production` baut für die Stores.

- [ ] In `mobile` `npx eas-cli login` und `npx eas-cli init`. Das schreibt eine Projekt-ID in `app.json`. Vor dem Commit entscheiden, ob sie ins öffentliche Repo darf.
- [ ] Mit `npx eas-cli env:create` je für `preview` und `production` anlegen:

| Variable | Inhalt |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Adresse des Supabase-Projekts |
| `EXPO_PUBLIC_SUPABASE_KEY` | der **öffentliche** Schlüssel, nie `service_role` oder `sb_secret_…` |
| `EXPO_PUBLIC_SITE_URL` | Adresse des Hans-Servers, `https://…` ohne Pfad |

- [ ] Für den Upload zu Apple einen App-Store-Connect-API-Key bei EAS hinterlegen.

### Bei jeder Version

1. `version` in `app.json` selbst hochzählen. EAS zählt nur die Build-Nummer. Sonst verwirft Apple den Upload, die Meldung kommt nur per E-Mail (ITMS-90186).
2. iOS und Android aus demselben Commit bauen.
3. Muss eine Seite nachbessern, bekommen beide denselben Stand.

Im kostenlosen Expo-Tarif sind iOS-Cloud-Builds begrenzt. Lokal braucht es fastlane, ein UTF-8-Locale und Apples Zwischenzertifikat WWDR G3.

## 4. Prüfer-Konto

- [ ] Ein eigenes Postfach nur für die Prüfer anlegen. Der Anbieter darf beim Anmelden keine zweite Bestätigung verlangen.
- [ ] In Supabase neue Konten erlauben, siehe `mobile/README.md`.
- [ ] Mit dem Postfach einmal bei Hans anmelden und einen Haushalt anlegen.
- [ ] Zugangsdaten nur in App Store Connect und in der Play Console eintragen.

## 5. Apple

- [ ] App in App Store Connect anlegen: Bundle-ID `com.hanssparrow.app`, Sprache Deutsch.
- [ ] Händlerstatus angeben (EU-Gesetz über digitale Dienste). Als Händler zeigt Apple Anschrift, Telefonnummer und E-Mail öffentlich an. Ob ein privates, kostenloses Projekt darunter fällt, entscheidet Luki.
- [ ] Texte, [Datenschutz-Angaben](datenschutz-angaben.md) und Adresse der Datenschutzerklärung eintragen. Den Wetterort als „Ungefährer Standort“ angeben.
- [ ] Screenshots vom iPhone, 6,9 Zoll, am besten aus der Probe.
- [ ] In den Prüfhinweisen schreiben, dass die App nicht gelistet erscheinen soll, und die App einreichen.
- [ ] „Unlisted App Distribution“ über Apples Formular beantragen. Nach der Zusage ist die App nur noch per Link zu finden.

## 6. Google Play

- [ ] App anlegen: Paket `com.hanssparrow.app`. Der Paketname lässt sich später nicht ändern.
- [ ] Texte, [Datensicherheit](datenschutz-angaben.md), Inhaltsbewertung, App-Zugriff und beide Adressen (Datenschutz, Löschung) eintragen. Den Wetterort als „Ungefährer Standort“ angeben.
- [ ] Symbol 512 × 512, Feature-Grafik 1024 × 500 und mindestens zwei Screenshots zwischen 16:9 und 9:16.
- [ ] Internen Test anlegen (bis 100 Personen) und die Google-Adressen der Freunde eintragen. Die Produktion mit 12 Testern über 14 Tage braucht Hans nicht.
- [ ] Beitrittslink selbst verschicken. **Google verschickt keine Einladungen.** Jeder muss den Link mit dem Google-Konto öffnen, das auf dem Handy im Play Store angemeldet ist. Ein anderes Konto ist der häufigste Grund für „nicht gefunden“.
