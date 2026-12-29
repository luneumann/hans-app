# Store-Texte

Entwurf, mit dem Bereich „Pflanzen“. Die Sätze zu Pflanzen und Kamera erst mit dem ersten Build einsetzen, der sie enthält. Längen: Apple Name und Untertitel je 30 Zeichen, Stichwörter 100. Google Name 30, Kurzbeschreibung 80, Langbeschreibung 4000.

## Name und Kurztexte

| Feld | Store | Text |
|---|---|---|
| Name | beide | Hans Hauswart |
| Untertitel | Apple | Das Klima in deiner Wohnung |
| Kurzbeschreibung | Google | Temperatur, Luftfeuchtigkeit und Luftdruck in jedem Raum deiner Wohnung. |
| Stichwörter | Apple | raumklima,temperatur,luftfeuchtigkeit,luftdruck,sensor,thermometer,hygrometer,wohnung,sparrow |

Den Namen hat Luki am 16. Dezember gewählt. Ob Apple ihn annimmt, ist noch offen. „Hans“ allein ist kurz und vielleicht schon vergeben. Auf dem Handy heißt die App trotzdem nur „Hans“.

## Beschreibung (beide Stores)

> Hans sagt dir, wie es bei dir zu Hause ist.
>
> Kleine Sensoren, die Sparrows, messen Temperatur, Luftfeuchtigkeit und Luftdruck. Hans zeigt dir jeden Raum auf einen Blick, und an seinem Gesicht siehst du, ob es drinnen angenehm ist.
>
> • Alle Räume mit aktuellen Werten, drinnen und draußen
> • Verlauf je Raum
> • Sparrow und E-Ink-Panel per Bluetooth einrichten
> • Pflanzen anlegen, per Foto bestimmen lassen und festhalten, wer gegossen hat
> • Andere in deinen Haushalt einladen
> • Anmelden mit einem Code per E-Mail, ohne Passwort
>
> Deine Werte und Pflanzen sieht in der App nur dein Haushalt. Keine Werbung, kein Tracking.
>
> Für eigene Messwerte brauchst du einen Sparrow. Sparrows gibt es nicht zu kaufen, Hans ist ein Projekt für Freunde. Ohne Sparrow kannst du dir die App mit „Probe ansehen“ anschauen. Die Werte darin sind erfunden.

## Einordnung

| Feld | Apple | Google |
|---|---|---|
| Kategorie | Wetter oder Dienstprogramme | Haus & Garten |
| Altersfreigabe | 4+, alle Fragen mit Nein | IARC, alle Fragen mit Nein, erwartet USK 0 |
| Zielgruppe | – | ab 18, nicht für Kinder gedacht |
| Werbung, Käufe | nein | nein |

## TestFlight

Beta-App-Beschreibung:

> Hans zeigt Temperatur, Luftfeuchtigkeit und Luftdruck in deiner Wohnung. Die Werte messen kleine Sensoren, die Sparrows. Außerdem hilft Hans beim Gießen deiner Pflanzen. Ohne Sparrow kannst du dir alles mit „Probe ansehen“ anschauen, die Werte darin sind erfunden.

Was getestet werden soll:

> Melde dich mit deiner E-Mail-Adresse an oder tippe auf „Probe ansehen“. Sag mir, wo du hängen bleibst oder etwas nicht verstehst.

Prüfhinweise für die Beta: der englische Text unten, ohne den Absatz „REVIEW ACCOUNT“ und ohne den Hinweis „unlisted distribution“. „Anmeldung erforderlich“ ausschalten, die Probe geht ohne Konto. Besteht Apple auf einem Konto, gilt die [Checkliste](checkliste.md), Abschnitt 4.

## Google: App-Zugriff

„Funktionen sind ganz oder teilweise eingeschränkt“ wählen. Name der Anleitung: `Demo mode`. Nutzername und Passwort leer lassen, solange es das Prüfer-Konto nicht gibt. Text:

> No account or hardware needed. Tap "Probe ansehen" (demo mode), then "Los geht's". Enter any e-mail address, the code is 123456. Tap "Ich habe einen Sparrow", pick any sensor and any Wi-Fi network. Any password with 8 or more characters works. Bluetooth and Wi-Fi are simulated.

Versionshinweise für den Test:

> Erste Testversion. Melde dich mit deiner E-Mail-Adresse an oder tippe auf „Probe ansehen“. Sag mir, wo du hängen bleibst.

## Hinweise für die Prüfer

**Vorschlag:** Die Prüfer nutzen die Probe und bekommen zusätzlich ein Prüfer-Konto. Nur dieses Konto meldet sich mit Passwort an, alle anderen mit einem Code per E-Mail. Die Zugangsdaten stehen nur in den Store-Formularen. Was Luki dafür tut, steht in der [Checkliste](checkliste.md).

Als Zugabe ein kurzes Video, das einen echten Sparrow beim Einrichten zeigt. Allein reicht ein Video Apple laut Berichten nicht.

Text für „App Review Information“ und „App-Zugriff“:

> Hans shows temperature, humidity and air pressure measured by "Sparrow" sensors. It also has a plant care log for the household. Sparrows are our own hardware, handmade for friends and not sold. The app is intended for a small group of friends.
>
> This app is intended for unlisted distribution. Please do not list it publicly.
>
> HOW TO REVIEW WITHOUT HARDWARE OR ACCOUNT
> 1. Open the app and tap "Probe ansehen" (demo mode).
> 2. Tap "Los geht's", enter any e-mail address. No e-mail is sent in demo mode. The code is 123456.
> 3. Tap "Ich habe einen Sparrow" and follow the steps. Pick any sensor and any Wi-Fi network from the list. Any password with 8 or more characters works. Bluetooth and Wi-Fi are simulated.
> 4. Then tap "Pflanzen" at the bottom to add a plant. In demo mode photos stay on the phone and the plant identification is invented.
> 5. All values are invented and disappear when you leave demo mode ("Beenden" in the yellow bar).
>
> REVIEW ACCOUNT (real backend)
> Leave demo mode first. Tap "Los geht's", enter the e-mail address from the sign-in fields and tap "Code senden". For this account the app then asks for the password, no e-mail is sent. All other users sign in with a one-time code sent by e-mail.
>
> ACCOUNT DELETION
> Overview > gear icon > "Konto löschen". Without a household: "Konto löschen" at the bottom of the start screen.
>
> PERMISSIONS
> Bluetooth is used only to find a Sparrow or an e-ink panel and hand over the Wi-Fi credentials. On Android 11 and older the system requires the location permission for Bluetooth scanning. The app does not determine or store a location. The camera is used only to take photos of plants. Photos can also be picked with the system photo picker. Notifications are optional watering reminders, off by default. The user turns them on under "Pflanzen" > calendar icon ("Gießtage"), shown once there is a plant. A third-party Bluetooth setup library contains QR scanning code that the app never calls.
>
> THIRD-PARTY AI
> Outside demo mode, the app can identify a plant from a photo or write a care profile for a typed species name. Before the first use it asks for permission and names the recipient (Anthropic) and the places (stored in the USA, processed also in other countries in Europe, Asia and Australia). Without permission nothing is sent and the plant can be added by hand. The permission can be withdrawn on the first page of "Neue Pflanze".

Den Weg durch die Probe am 16. Dezember im Simulator durchgespielt. Vor dem Einreichen mit dem fertigen Build wiederholen, auch das Prüfer-Konto.
