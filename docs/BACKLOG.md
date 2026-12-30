# BACKLOG

Ideen und Funde ohne Termin. Was eingeplant ist, steht in [plan.json](plan.json). Die frühere
Fassung mit allen Schritten und Begründungen: [archiv/BACKLOG-2026-12-28.md](archiv/BACKLOG-2026-12-28.md). Nummern wie „BACKLOG 4.1“ an anderer Stelle meinen diese Fassung.

## Hardware

- Strom messen und die Laufzeit daneben hochrechnen, ergänzend zum Dauerlauf.
- Akku-Regeln vor jedem Geschenk: nur mit Schutzschaltung, Polung vor dem Löten messen, erstes
  Laden unter Aufsicht, nicht unter 0 °C laden, geladen wird nur drinnen. Akku-Datenblatt zu Kälte
  prüfen. Draußen nur regengeschützt, Wetterschutz wäre ein eigener Entwurf
  ([HARDWARE.md](HARDWARE.md)).
- Gravur „V2.0“ neben dem Namen: offen.
- Haben alle Sparrows eine lösbare, verpolsichere Akku-Steckverbindung mit Zugentlastung?
- Akkustand: Messintervall 5 oder 10 Minuten (Weggabelung).

## Sparrow

- Beim Laden „lädt“ statt Prozent melden, braucht die zurückgestellte Kabelerkennung
  (Werte und Gründe im Archiv, Sparrow Punkt 5).
- Ferndiagnose melden (Abstürze, WLAN-Fehler, kein Sensor): braucht Datenbank und App.
- Die Serveradresse steckt fest in der Firmware. Zieht der Server um, erreicht sie ihn nie wieder.
- Am Board mitprüfen: App „Später weitermachen“ und Fortsetzen, Einrichtung ohne Sensor,
  Einrichtung per Akkustecker.

## App

- App-Standard (Luki, 30. Dezember): „in der App Möglichkeit haben, einen QR-Code anzuzeigen, mit dem ich
  dann die Person dann auf die Download-Seite kommt“ und „eine Möglichkeit in allen Apps für ein
  Feature-Request, so wie wir das bei Floradex gemacht haben, das dann eben auch direkt an unser Projekt“.
  Standard: `luki-dev`, `referenz/app-standard.md`.
- Aufräumen, wenn 1.1.0 am Handy läuft: alte APK 1.0.0-4 im Vercel-Blob löschen (Luki), Arbeitsordner
  unter `.claude/worktrees/` entfernen (Ordner mit `.env` erst nach Lukis Ja).
- `EXPO_PUBLIC_REVIEW_EMAIL` stand am 29. Dezember nicht in den EAS-Variablen. Ohne ihn hat ein Build
  keinen Prüfer-Login, vor der Apple-Einreichung eintragen.
- Vorschlag `.claude/worker-tools` für Worker-Läufe liegt noch nicht vor Luki.
- Am iPhone: „Einstellungen öffnen“ bei den Erinnerungen landet bei Hans? Im Simulator nicht.
- Firebase für Erinnerungen auf Android, zurückgestellt (28. Dez.).
- Generalprobe mit Update im Kanal `stable`: Jemand ohne Vorwissen richtet alles allein ein.
- iPhone und Android: Einrichten, WLAN wechseln, Mitteilung, Panel einmal durchspielen.
- Apple „nicht gelistet“: Prüfer-Konto anlegen (`supabase/testwohnung.sql`), Texte, Bilder.
- Regionen bei Supabase, Vercel und Resend prüfen, Datenschutzerklärung ergänzen.
- Vorerst keine eigene Domain. Die gedruckte Adresse `/app` muss immer erreichbar bleiben.
- Eigene Karte für das Panel: offen.
- Pflanzen später: Zeichnungen überarbeiten (Luki: „noch nicht so super“), Fotoverlauf, Rhythmus an
  Raumwerte anpassen, Fotos automatisch auswerten.
- Ideen aus den Messdaten, nicht bauen: Lüftungsampel, Schimmelwarnung, Mitteilungen zu feucht,
  kalt, Frost, Fenster vergessen.
- Langfristig, nicht bauen: IKEA-Lampen und -Steckdosen (Dirigera). Keine offizielle Schnittstelle
  gefunden, das PRD schließt Smart Home aus.
- Panel-Firmware im Browser installieren (nur reTerminal E1002), zurückgestellt (24. Dez.).
- Signieren ohne Lukis Mac, zurückgestellt (16. Dez.). `release.py` muss dafür mit dem
  Ersatzschlüssel signieren können.
