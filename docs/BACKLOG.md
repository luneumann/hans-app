# BACKLOG

## Hardware

Reihenfolge:

1. **Testaufbau mit einem Sparrow.** Flashen mit `firmware/sparrow/flash.sh`,
   dann die Prüfliste in `firmware/sparrow/README.md`. Festgelegt: Akkuteiler
   2 × 220 kΩ an D1 (GPIO3), Abschaltung unter 3,30 V, wieder an ab 3,45 V
   (mit Sparrow Code abgestimmt am 12. Dezember). Prüfen: ob die Akkumessung
   ohne 100-nF-Kondensator am Messpunkt stabil ist.
2. **Akkustand im Dashboard**, mit Warnung bei niedrigem Stand. Lichtanzeige
   entfernen. Weggabelung: Messintervall 5 oder 10 Minuten.
3. **Laufzeit messen**, dann die übrigen Sparrows umbauen. Offen: Balkon im
   Winter, LiPo nicht unter 0 °C laden.

## Sparrow

1. **Sparrow 1.0.1:** BOOT ab dem Start, `wifi_failed` endgültig, Protokoll an die App
   angleichen (Anfragen nacheinander, leerer Akku, `again`), Name auf die
   Quick-Start-Karte in der Box statt aufs Gehäuse. Subtask vorgeschlagen.
2. **Erster Test am Board**, gemeinsam mit Hardware-Schritt 1: Prüfliste in
   `firmware/sparrow/README.md`.
3. **Sparrow 1.1, Updates über den Server**, vor dem ersten verschenkten Sparrow.
   Schnittstelle mit Hans - App abgestimmt: Angebot in der Antwort von `device`,
   Signatur (ECDSA P-256) über Version, Hardware-Revision, Größe und sha256, Haupt- und
   Ersatzschlüssel, Kanäle `luki`/`stable`, laden nur ab 3,80 V, Rollback per
   Bootloader, Ergebnis wird gemeldet. Format: `docs/UPDATES.md` (schreibt Hans - App).
   Schlüssel: die zwei zentralen aus luki-dev, angelegt unter
   `~/.config/luki-signing/haupt.pem` und `ersatz.pem` (P-256, geprüft), `flash.sh`
   verweigert ein Image ohne sie und gibt am Ende den Befehl für die Quick-Start-Karte aus:
   `tools/karte/karte.sh "Sparrow XXXX"` (liegt auf `main`, Pfad ab Repo-Wurzel, weil
   `flash.sh` in `firmware/sparrow/` läuft). Braucht die Hardware-Revision von Hans - Hardware. Jeder Sparrow, der das Haus verlässt, bekommt mindestens 1.1.
   Beim Bauen beachten:
   - Die Version im `esp_app_desc_t` kommt sonst aus der Arduino-Bibliothek, der Server
     lehnt das Image dann ab. Eigene Datei mit `esp_app_desc`,
     `esp_ota_get_app_description` und `esp_ota_get_app_elf_sha256` ersetzt sie
     (Probebau gelungen, am Board offen).
   - Nach dem ersten Start wach bleiben, bis eine Meldung HTTP 200 bekommt: Tiefschlaf
     vorher löst den Rückfall aus. Bei 429 30 s warten und noch einmal melden.
4. **Beim Laden „lädt“ statt Prozent melden**, falls erkennbar (Hinweis von Hardware:
   die Ladespannung täuscht zu viel Akku vor).

## App

Anforderungen in [PRD.md](PRD.md). Reihenfolge, noch nicht bestätigt:

1. **App-Grundgerüst:** Anmelden, Werte und Verlauf mit Lukis heutigen Sparrows,
   Einladungen.
2. **Sparrow einrichten:** WLAN per Bluetooth, eigener Geräteschlüssel, Updates
   über das Internet. Nach Hardware-Schritt 2, die Firmware mit der Hardware
   abstimmen.
3. **Mitteilungen:** Akku und Ausfall. Dazu der Gerätestatus für Luki.
4. **E-Ink-Dashboard je Haushalt, aus der App eingerichtet.** Heute fest auf
   Lukis Wohnung: Daten, Wetterort, Vogelhaus, ein Zugriffsschlüssel für alle.
   Zwei Layouts: Lukis Entwurf (drei Räume, drei Tage Wetter) und das heutige.
   Die neue Panel-Firmware (einmal per USB) bringt gleich Updates über den Server
   mit, nur signierte Images, geprüft von einer eigenen ESPHome-Erweiterung
   (`docs/UPDATES.md`). Erst Lukis Panel, dann die Freunde.
   Danach muss kein Panel mehr ans Kabel.
   Den Wetterort wählt man per Ortsnamen-Suche (Lukis Wunsch, 15. Dezember), nie
   per Koordinaten: Suche von Open-Meteo, kostenlos und ohne Schlüssel. Region und
   Land in der Trefferliste zeigen, gleichnamige Orte sind häufig. Speichern mit
   dem vorhandenen `set_weather_place`. Danach Datenschutzseite und Store-Angaben
   anpassen (`docs/store/datenschutz-angaben.md`, ungefährer Standort).
5. **Android:** dieselbe App, dieselbe Version wie iOS.
6. **App Store und Google Play:** Datenschutzerklärung, Store-Texte, Bilder,
   Prüfung. Erst wenn 4 und 5 stehen.
7. **Firmware-Updates über den Server, Serverseite:** Wo die Images liegen,
   welches Gerät welche Version bekommt, Freigabe und Signatur, Version in der
   Geräteübersicht. Für Sparrows und Panel. Geräteseite der Sparrows baut
   „Sparrow Code“, Schnittstelle mit ihm abgestimmt. Vorlage: Fern-Updates im
   Projekt Vogelhaus, nur ansehen.
8. **Web-Dashboard abschalten**, Server für das E-Ink-Bild behalten. Von Luki
   freigegeben (15. Dezember), in Arbeit. An seine Stelle tritt eine schlichte
   Startseite. Letzter Stand mit Dashboard: Commit `c3ca705`.
9. **Alte Meldewege abschalten**, sobald Lukis Sparrows und das Panel die neue
   Firmware haben und die Vogelzahlen aus Piepmatz kommen.

Zurückgestellt: **Schnittstelle zu Piepmatz.** Die Nestbude läuft dort
seit Dezember 2026.

1. Piepmatz (Repo Vogelhaus) liefert je Gerät die Besuche pro Tag, sonst nichts.
   Zugriff nur lesend mit eigenem Schlüssel, der einem Haushalt gehört.
2. Das Panel liest von dort, für Nestbude und Krümelbude. Fällt Piepmatz aus,
   fehlt nur die Vogelzahl. Weggabelung: Summe oder zwei Zahlen.
3. Zahlen einige Tage vergleichen. Dann auf dem Nistkasten-Pi die Hans-Meldung
   abschalten (Thread in `birdcam-web` oder Dienst `birdcam-hans`) und in Hans
   `birdhouse_visits` löschen.
