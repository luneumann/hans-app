# Checkliste für die Stores

Was nur Luki tun kann. Apple-Mitgliedschaft und Google-Play-Konto gibt es schon. Werte, Adressen und Zugangsdaten gehören nie in dieses Repo.

## 0. Schnellster Weg zum Link

| | Kommt an | Prüfung | Grenze |
|---|---|---|---|
| **TestFlight, intern** | Luki selbst | keine | nur Personen aus App Store Connect |
| **TestFlight, öffentlicher Link** | jeder mit dem Link, bis 10.000 | Apple prüft die erste Version | Jeder Build läuft nach 90 Tagen ab, vorher einen neuen hochladen |
| **Apple, nicht gelistet** | jeder mit dem Link, dauerhaft | volle Prüfung, dazu ein Antrag | Für verschenkte Geräte auf Dauer der richtige Weg |
| **Google, interner Test** | eingetragene Google-Adressen | keine volle Prüfung vorab | Jede Adresse vorher eintragen |
| **Google, geschlossener Test** | jeder, der der Google-Gruppe beitritt | Google kann vorab prüfen | Zwei Schritte für Freunde: Gruppe, dann Testlink. Zurückgestellt, Android kommt vorerst als APK (Abschnitt 6) |

Erster iOS-Build. **Jeden Befehl mit dem `cd` davor:** Im Hauptordner legt `eas` ein falsches Projekt an und lädt die `.env` des Servers hoch, samt geheimer Schlüssel.

Vorher (`.env` wie in der [README](../../mobile/README.md)):

```bash
cd ~/Projects/hans-app/mobile && npm ci
```

```bash
cd ~/Projects/hans-app/mobile && npx eas-cli@latest init
```

```bash
cd ~/Projects/hans-app/mobile && npx eas-cli@latest env:push production --path .env
```

```bash
cd ~/Projects/hans-app/mobile && npx eas-cli@latest build --platform ios --profile production --auto-submit
```

**Apple-ID der App** (App Store Connect → App-Informationen, nicht geheim) steht in `mobile/eas.json` unter `submit.production.ios.ascAppId`. Ohne sie sucht `eas` die App über eine Apple-Anmeldung, und die stürzte am 23. Dezember ab („The first argument must be of type string … Received undefined“, Node 24). Die Frage „Do you want to log in to your Apple account?“ beim Build mit **no** beantworten, die Zertifikate liegen bei Expo.

Ist der Build fertig, aber das Hochladen gescheitert, einen fertigen Build nachträglich hochladen (`<Build-ID>` aus der Adresse auf expo.dev):

```bash
cd ~/Projects/hans-app/mobile && npx eas-cli@latest submit --platform ios --profile production --id <Build-ID>
```

Dafür braucht Expo einen App-Store-Connect-API-Schlüssel. Fehlt er, fragt `eas submit` danach und kann ihn selbst anlegen, das braucht dann einmal die Apple-Anmeldung. Stürzt die wieder ab, den Schlüssel in App Store Connect (Benutzer und Zugriff → Integrationen → App Store Connect API, Rolle „App Manager“) anlegen und mit `eas credentials` → iOS → App Store Connect API Key hinterlegen.

### Öffentlicher TestFlight-Link

Gewählt am 16. Dezember: Freunde bekommen vorerst diesen Link, niemand wird einzeln eingetragen. Texte zum Einfügen stehen in [texte.md](texte.md#testflight).

1. Den Build selbst aus TestFlight öffnen und sich anmelden.
2. TestFlight → Testinformationen: Beschreibung, Kontakt, Datenschutz-Adresse und Prüfhinweise. „Anmeldung erforderlich“ aus.
3. Externe Gruppe anlegen, Build hinzufügen, zur Beta-Prüfung senden.
4. Nach der Freigabe in der Gruppe den öffentlichen Link einschalten, mit Obergrenze.
5. Vor Ablauf der 90 Tage einen neuen Build hochladen.

**Stand 24. Dezember:** Build 7 ist für die externe Gruppe „Freunde“ freigegeben. Öffentlicher Link (nicht geheim): `https://testflight.apple.com/join/bmnCnhCs`. Er lädt zum Testen ein und ist als `HANS_IOS_TESTFLIGHT_URL` in Vercel gesetzt. Neue Builds kommen in dieselbe Gruppe, der Link bleibt. Build 7 läuft um den 23. März 2027 ab, vorher einen neuen Build freigeben lassen.

Einzelne Testperson ohne Prüfung: in App Store Connect unter „Benutzer und Zugriff“ mit der Rolle Marketing und Zugriff nur auf Hans anlegen, sie nimmt die Einladung von Apple an. Dann TestFlight → interne Gruppe → Tester hinzufügen.

`init` schreibt `projectId` und `owner` in `app.json`. Beides ist nicht geheim. Ins Repo kommt nur `projectId`, Expo braucht `owner` nicht. Für Android dasselbe mit `--platform android` und ohne `--auto-submit`, die erste AAB von Hand in der Play Console hochladen.

## 1. Datenschutzseite

- [x] In Vercel unter Settings → Environment Variables für **Production** eintragen, dann neu deployen (erledigt, 16. Dezember geprüft):

| Variable | Inhalt |
|---|---|
| `HANS_PRIVACY_NAME` | Name des Verantwortlichen |
| `HANS_PRIVACY_ADDRESS` | Anschrift, Zeilenumbruch als `\n` |
| `HANS_PRIVACY_EMAIL` | E-Mail für Anfragen und Löschungen |

- [ ] `/datenschutz` und `/konto-loeschen` in einem privaten Fenster öffnen. Beide müssen ohne Anmeldung gehen und dürfen keinen gelben Hinweis zeigen.
- [ ] Die Fassung mit Pflanzen erst zusammen mit dem Bereich „Pflanzen“ veröffentlichen, nicht früher und nicht später. Sie setzt Migration 14 und `plants-cron` voraus, sonst löscht niemand alte Fotos.
- [ ] Bei Supabase, Vercel, Resend und Expo prüfen, ob ein Vertrag zur Auftragsverarbeitung besteht und in welcher Region die Daten liegen. Aus dem Code geht beides nicht hervor. Danach Abschnitt 5 der Datenschutzerklärung ergänzen, auch um die Grundlage für die Übermittlung in die USA. Bei Anthropic gehört der Vertrag zu den Commercial Terms, Fundstellen in den [Datenschutz-Angaben](datenschutz-angaben.md#pflanzenfotos-und-bestimmung).
- [x] Resend ist als Mailversand in Supabase eingetragen und getestet (Luki, 16. Dezember).
- [ ] Text einmal selbst lesen. Er ist ein Entwurf und keine Rechtsberatung.

## 2. Vor der Einreichung in der App zu klären

| Punkt | Stand |
|---|---|
| **Link zur Datenschutzerklärung** | Eingebaut, erscheint aber nur mit `EXPO_PUBLIC_SITE_URL` (Abschnitt 3). Apple verlangt den Link in der App, also vor dem Einreichen im fertigen Build antippen. |
| **Kamera und Fotos** | Mit den Pflanzen nutzt Hans die Kamera. Gesetzt in `mobile/app.json`: „Damit kannst du deine Pflanze fotografieren.“ und „Damit kannst du ein Foto deiner Pflanze auswählen.“ Fehlt ein Text, meldet Apple das per E-Mail (ITMS-90683). Im fertigen Build einmal aufnehmen und einmal auswählen. |
| **Neue Rechte auf Android** | `expo-image-picker` bringt `CAMERA` mit, `expo-notifications` bringt `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED` und einige ohne Nachfrage. Mikrofon und Speicher sind gesperrt. Liste und Gründe: [Datenschutz-Angaben](datenschutz-angaben.md#berechtigungen-auf-android). Am fertigen Build vergleichen. |
| **Mitteilungen** | iPhone: Der Build braucht das Recht für Push, siehe [README](../../mobile/README.md#mitteilungen). Android: zurückgestellt, der Schalter meldet, dass es noch nicht geht. |
| **KI und Fotos** | Apple verlangt, dass die App vor dem Teilen persönlicher Daten mit einer KI von Dritten fragt ([Regel 5.1.2](https://developer.apple.com/app-store/review/guidelines/#data-use-and-sharing)). Die Frage erscheint vor der ersten Bestimmung. |
| **Bluetooth auf Android** | Sparrow einrichten am 24. Dezember von Luki getestet, geklappt (5E14). Panel auf Android noch ungetestet. |

## 3. Expo (EAS)

Die Profile stehen in `mobile/eas.json`: `preview` baut eine APK zum direkten Installieren, `production` baut für die Stores, `apk` baut die Android-App für `/app` (Abschnitt 7).

- [ ] Projekt anlegen und Werte hochladen, siehe Abschnitt 0. Gebraucht werden:

| Variable | Inhalt |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Adresse des Supabase-Projekts |
| `EXPO_PUBLIC_SUPABASE_KEY` | der **öffentliche** Schlüssel, nie `service_role` oder `sb_secret_…` |
| `EXPO_PUBLIC_SITE_URL` | Adresse des Hans-Servers, `https://…` ohne Pfad |
| `EXPO_PUBLIC_REVIEW_EMAIL` | Adresse des Prüfer-Kontos (Abschnitt 4) |

- [ ] Für den Upload zu Apple einen App-Store-Connect-API-Key bei EAS hinterlegen.

### Bei jeder Version

1. `version` in `app.json` selbst hochzählen. EAS zählt nur die Build-Nummer. Sonst verwirft Apple den Upload, die Meldung kommt nur per E-Mail (ITMS-90186).
2. iOS und Android aus demselben Commit bauen.
3. Muss eine Seite nachbessern, bekommen beide denselben Stand.

Im kostenlosen Expo-Tarif sind iOS-Cloud-Builds begrenzt. Lokal braucht es fastlane, ein UTF-8-Locale und Apples Zwischenzertifikat WWDR G3.

## 4. Prüfer-Konto

Die Prüfer melden sich mit Adresse und Passwort an, ohne Code per E-Mail. Das geht nur mit dieser einen Adresse.

- [ ] **Adresse aussuchen:** eine, die Luki selbst gehört, aber nicht die seines eigenen Hans-Kontos. Sie steckt lesbar in der App. Ein Postfach für die Prüfer braucht es nicht.
- [ ] **Konto anlegen:** Supabase-Dashboard → Authentication → Users → Add user → Create new user. Adresse und ein langes, zufälliges Passwort eintragen, „Auto Confirm User“ an.
- [ ] **Testwohnung anlegen:** Inhalt von `supabase/testwohnung.sql` in den SQL Editor kopieren, dort `PRUEFER-ADRESSE` ersetzen, ausführen. Das Ergebnis hat zwei Zeilen: Wohnzimmer und Balkon. Die Datei selbst nicht ändern. Das Skript braucht die Migrationen 1 bis 5.
- [ ] **Variable setzen:** in `mobile/.env` die Zeile `EXPO_PUBLIC_REVIEW_EMAIL=` mit der Adresse ergänzen, dann zu EAS hochladen:

```bash
cd ~/Projects/hans-app/mobile && npx eas-cli@latest env:push production --path .env
```

- [ ] **Neu bauen.** Die Variable wirkt erst im nächsten Build:

```bash
cd ~/Projects/hans-app/mobile && npx eas-cli@latest build --platform ios --profile production --auto-submit
```

- [ ] In diesem Build einmal anmelden: Adresse eintippen, „Code senden“, dann erscheint das Passwortfeld.
- [ ] Adresse und Passwort nur in App Store Connect und in der Play Console eintragen.

**Konto weg oder Werte alt?** Prüfer probieren „Konto löschen“ aus, danach gibt es Konto und Testwohnung nicht mehr. Vor jeder weiteren Einreichung nachsehen und, falls nötig, das Konto mit derselben Adresse und demselben Passwort neu anlegen und das Skript noch einmal ausführen. Die Werte reichen 90 Tage, danach genügt das Skript allein. Einen neuen Build braucht beides nicht.

## 5. Apple

- [ ] App in App Store Connect anlegen: Bundle-ID `com.hanssparrow.app`, Sprache Deutsch.
- [ ] Händlerstatus angeben (EU-Gesetz über digitale Dienste). Als Händler zeigt Apple Anschrift, Telefonnummer und E-Mail öffentlich an. Ob ein privates, kostenloses Projekt darunter fällt, entscheidet Luki.
- [ ] Texte, [Datenschutz-Angaben](datenschutz-angaben.md) und Adresse der Datenschutzerklärung eintragen. Den Wetterort als „Ungefährer Standort“ angeben. Mit den Pflanzen kommen „Fotos oder Videos“ und „Geräte-ID“ dazu.
- [ ] Screenshots aus [bilder/](bilder/) hochladen (6,9 Zoll, erfundene Werte). Ein Satz reicht.
- [ ] Prüfhinweise aus [texte.md](texte.md#hinweise-für-die-prüfer) einfügen. Der erste Absatz sagt, dass die App nicht gelistet erscheinen soll. Das verlangt Apple.

**Erst absenden, wenn ein echter Sparrow per Bluetooth eingerichtet wurde.** Apple lehnt den Antrag für Vorabversionen ab. Dann in dieser Reihenfolge:

1. Veröffentlichung auf „manuell“ stellen, sonst steht die App nach der Prüfung öffentlich im Store.
2. App zur Prüfung einreichen.
3. Nicht gelistete Verteilung über [Apples Formular](https://developer.apple.com/support/unlisted-app-distribution/) beantragen und die Fallnummer aufheben.
4. Erst veröffentlichen, wenn Apple die nicht gelistete Verteilung bestätigt hat. Manche warten darauf Wochen.

Danach gilt „nicht gelistet“ auch für alle späteren Versionen.

## 6. Google Play

**Zurückgestellt (Luki, 23. Dezember):** Android kommt vorerst als direkte APK über `/app` (Abschnitt 7). Dieser Abschnitt gilt erst wieder, wenn Hans in den Play Store soll. Dann beim Anlegen der App den EAS-Signaturschlüssel hochladen, nicht Googles eigenen Schlüssel wählen, sonst müssen alle Freunde die APK löschen und neu installieren.

Ziel: ein geschlossener Test mit einer Google-Gruppe. Niemand wird einzeln eingetragen. Öffentlich im Store steht Hans damit nicht.

- [ ] **Google-Gruppe** auf groups.google.com anlegen. Beitreten darf jeder im Web, Mitgliederliste und Beiträge sehen nur Inhaber.
- [ ] **App anlegen:** Name und Texte aus [texte.md](texte.md), App, kostenlos, Standardsprache Deutsch. Der Paketname `com.hanssparrow.app` kommt mit der ersten Datei und lässt sich später nicht ändern.
- [ ] **App-Inhalte:** Datenschutz-Adresse `/datenschutz`, Werbung nein, App-Zugriff (Text in [texte.md](texte.md#google-app-zugriff)), Inhaltsbewertung, Zielgruppe ab 18, [Datensicherheit](datenschutz-angaben.md) samt Lösch-Adresse `/konto-loeschen`. Den Wetterort als „Ungefährer Standort“ angeben, mit den Pflanzen auch „Fotos“.
- [ ] **Store-Eintrag:** Symbol, Banner und vier Bilder aus [bilder/play/](bilder/play/).
- [ ] **Build:** Datei mit der Endung `.aab` von expo.dev laden und unter Geschlossener Test als neuen Release von Hand hochladen.
- [ ] **Tester:** Google-Gruppe eintragen, Land Deutschland (und weitere nach Bedarf), Feedback-Adresse, zur Überprüfung senden.
- [ ] **Links verschicken,** erst den zur Gruppe, dann den zum Test. Der Testlink kann nach der Veröffentlichung einige Stunden brauchen. Beides mit dem Google-Konto öffnen, das auf dem Handy im Play Store angemeldet ist. Ein anderes Konto ist der häufigste Grund für „nicht gefunden“.

**12 Tester über 14 Tage:** gilt für private Konten, die nach dem 13. November 2023 angelegt wurden, und nur für die Veröffentlichung in der Produktion. Den geschlossenen Test sperrt die Regel nicht ([Google](https://support.google.com/googleplay/android-developer/answer/14151465)). Hans braucht die Produktion nicht.

**Echtes Android-Handy:** Bei neuen privaten Konten verlangt Google eine Bestätigung mit der Play-Console-App auf einem echten Gerät ab Android 10, ohne Root. Die Aufgabe steht dann auf der Startseite der Play Console ([Google](https://support.google.com/googleplay/android-developer/answer/14316361)).

## 7. Android als APK

Gewählt am 23. Dezember: Freunde laden Android direkt als APK über `/app`, ohne Play Store. Die Seite verlinkt auf die feste Adresse `/app/android.apk`, die auf die Datei weiterleitet. Dieselbe Adresse kann auf Karte und Übergabe-Sheet stehen.

**Ablage: Vercel Blob** (Luki, 23. Dezember: „wie bei piepmatz soll die android app auch von vercel blob kommen“). Eigener öffentlicher Speicher `hans-downloads` in Frankfurt, verbunden mit dem Vercel-Projekt `hans-app`. Nicht den Speicher von Piepmatz mitbenutzen. Hobby-Tarif: 1 GB Speicher und 10 GB Download im Monat, nach meinem Lesen für das ganze Vercel-Konto, also zusammen mit Piepmatz. Darüber sperrt Vercel Blob 30 Tage. Deshalb nur die aktuelle APK behalten, die vorige erst löschen, wenn die neue läuft.

**Eingerichtet am 23. Dezember:** Speicher `hans-downloads` (öffentlich, Frankfurt, mit `hans-app` verbunden, nur Production). Darin `hans-hauswart-1.0.0-4.apk` (Android-Build 4), `HANS_ANDROID_APK_URL` zeigt darauf. Die Vercel-CLI auf Lukis Mac ist angemeldet. Für die Befehle unten muss der Hauptordner einmal verknüpft sein (`.vercel/` ist in `.gitignore`). Erledigt am 24. Dezember: über Git verknüpft (`.vercel/repo.json`). Die CLI legt dabei `.env.local` mit einem kurzlebigen `VERCEL_OIDC_TOKEN` an und trägt `.env*` in `.gitignore` ein (committet). `.env.local` bleibt lokal. Neu verknüpfen nur, falls nötig:

```bash
cd ~/Projects/hans-app && npx vercel@latest link
```

**Bei jeder Version:**

1. APK bauen, mit dem `cd` davor:

```bash
cd ~/Projects/hans-app/mobile && npx eas-cli@latest build --platform android --profile apk
```

2. Ist der Build auf expo.dev fertig, ausliefern:

```bash
cd ~/Projects/hans-app && npm run apk:ausliefern
```

   Das Skript (`tools/apk-ausliefern.mjs`) holt den neuesten fertigen Android-Build mit Profil `apk` von EAS, lädt die APK und bildet ihre SHA-256-Prüfsumme. Es bricht ab, wenn die Datei schon im Speicher liegt. Sonst lädt es sie als `hans-hauswart-<version>-<buildnummer>.apk` nach `hans-downloads`, prüft dort 200, Content-Type und Prüfsumme und stellt erst dann `HANS_ANDROID_APK_URL` in Production um. Danach rollt es das neueste Production-Deployment von `main` neu aus, nur wenn das dem aktuellen Stand von `main` entspricht. Zum Schluss prüft es, dass `/app/android.apk` mit 302 auf die neue Datei zeigt und dieselbe Prüfsumme liefert. Es gibt alte und neue Adresse, Größe, Prüfsumme und Commit aus. Den Blob-Schlüssel holt es wie der Handweg nur für den einen Aufruf, es zeigt und speichert keine Schlüssel. Schlägt das Neu-Ausrollen fehl, stellt es die Variable auf die alte Adresse zurück.

   Erst ansehen, was passieren würde: `npm run apk:ausliefern -- --dry-run`. Das lädt die APK zum Prüfen, lädt aber nichts hoch und ändert nichts.

   Voraussetzungen: Vercel-CLI angemeldet, Hauptordner verknüpft (siehe oben, sonst bricht das Skript mit dem `link`-Befehl ab), EAS-CLI angemeldet, `mobile/node_modules` vorhanden.
3. Am Android-Handy `/app` öffnen, auf „Hans Hauswart für Android“ tippen und über die alte Version installieren.
4. Läuft die neue, die vorige APK im Dashboard unter Storage → `hans-downloads` löschen. Das Skript löscht nie alte Dateien.

**Ausweichweg von Hand**, falls das Skript nicht geht:

1. Die `.apk` von expo.dev nach `~/Downloads/hans-hauswart.apk` laden. Die Links dort verfallen nach etwa 30 Tagen, deshalb die eigene Ablage.
2. Hochladen, Name mit Version und Build-Nummer wie auf expo.dev beim Build. Der Schreibschlüssel kommt nur für diesen Aufruf aus Vercel:

```bash
cd ~/Projects/hans-app && npx vercel@latest env run -e production -- env -u VERCEL_OIDC_TOKEN npx vercel@latest blob put ~/Downloads/hans-hauswart.apk --access public --pathname hans-hauswart-1.0.0-4.apk --content-type application/vnd.android.package-archive
```

   Die Ausgabe nennt die Adresse, Form `https://<id>.public.blob.vercel-storage.com/hans-hauswart-1.0.0-4.apk`. Geht auch im Dashboard: Storage → `hans-downloads` → **Upload**.
3. Prüfen, erwartet `200` und `application/vnd.android.package-archive`: `curl -sI <Adresse> | grep -iE "^HTTP|content-type|content-length"`
4. `HANS_ANDROID_APK_URL` auf diese Adresse setzen und neu ausrollen (Schritte unten). Ohne neues Deployment zeigt `/app/android.apk` weiter auf die alte Datei.

**Wichtig:** Jede neue APK muss mit demselben EAS-Schlüssel signiert sein und eine höhere Versionsnummer haben. Sonst lässt sie sich nicht über die alte installieren, und Freunde müssten die App löschen und ihre Daten neu einrichten. EAS nimmt den Schlüssel des Projekts von selbst und zählt die Versionsnummer mit `autoIncrement` hoch. Den Schlüssel unter expo.dev → Credentials nie löschen oder ersetzen.

**Variable in Vercel setzen:**

1. vercel.com öffnen, Projekt `hans-app` wählen.
2. Oben **Settings**, links **Environment Variables**.
3. Bei **Key** den Namen eintragen (`HANS_IOS_TESTFLIGHT_URL` oder `HANS_ANDROID_APK_URL`), bei **Value** die Adresse, ohne Leerzeichen und mit `https://`.
4. Bei **Environments** nur **Production** anhaken, dann **Save**. Gibt es den Namen schon, stattdessen beim Eintrag rechts auf „…“ → **Edit**.
5. Neu ausrollen, nach **jeder** Änderung: oben **Deployments**, beim obersten Eintrag mit „Production“ rechts auf „…“ → **Redeploy** → bestätigen. Nach etwa zwei Minuten ist er „Ready“.
6. Prüfen: `https://hans-app-nine.vercel.app/app` öffnen. Statt „Kommt bald“ steht dort der Button.

Der TestFlight-Link für das iPhone auf derselben Seite kommt aus `HANS_IOS_TESTFLIGHT_URL`, ebenfalls in Vercel. Er wird beim Bauen gelesen, nach dem Ändern also auch neu ausrollen. Fehlt einer der beiden Werte, zeigt `/app` an der Stelle „Kommt bald, frag Luki“.
