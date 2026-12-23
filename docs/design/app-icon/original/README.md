# App-Icon aus dem Original-Maskottchen

Gewählt: b · creme (Luki, 23. Dezember).

Eingebaut aus [b-creme/](b-creme/): `mobile/assets/icon.png`,
`mobile/assets/adaptive-icon.png` mit Hintergrund `#F4EFE4` in `mobile/app.json`,
`mobile/assets/favicon.png` (48 px), Website-Favicon `public/favicon.ico`
(16/32/48) und `public/apple-touch-icon.png` (180 px), Play-Symbol
`docs/store/bilder/play/symbol-512.png`. Die übrigen fünf Varianten sind
gelöscht, die Übersicht zeigt sie noch zum Vergleich. Wie es im Build ankommt,
zeigt [eingebaut.png](eingebaut.png).

![Übersicht](uebersicht.png)

Grundlage ist `mobile/assets/hans/good.png` (360 × 355 px, schon freigestellt).
Das Bild wird nicht nachgezeichnet und nicht gefiltert, nur mit Lanczos skaliert
(mit vormultipliziertem Alpha, damit keine hellen Säume entstehen) und mittig
gesetzt. In 1024 px wirkt es weich, in Homescreen-Größe (bis 180 px) nicht.

## Varianten

- **a: Topf auf der Kante.** Der Anschnitt der Vorlage liegt genau auf der unteren
  Bildkante (iOS). Bei Android liegt er 8 px unter der Unterkante des sichtbaren
  Bereichs, damit die Maske den Topf abschneidet. Blätter und Gesicht bleiben im
  680-px-Kreis.
- **b: freistehend.** Der Topfboden ist ergänzt, das Motiv steht mittig.
  So wird ergänzt: Je Spalte werden die untersten Pixel der Vorlage nach unten
  gespiegelt, mit ±1 px Zufallsversatz gegen Streifen. Die Ergänzung ist etwa
  3 % der Bildhöhe lang (11 px bei 360 px), zu den Ecken hin kürzer, die letzte
  Zeile ist teils durchsichtig. Es kommen nur Pixel aus dem Original dazu,
  keine neuen Farben. Der schwarze Bodenstrich des Originals läuft dadurch
  ein Stück weiter und schließt den Topf.

## Hintergründe

| Name | Farbe | Warum |
|---|---|---|
| weiss | `#FFFFFF` | neutral |
| creme | `#F4EFE4` | wie die erste Runde, warm |
| lila | `#A98BEF` | kräftige Farbe: Gegenfarbe zum gelben Topf, als eigener Farbton klar getrennt von grünen und blauen Blättern und hell genug für die schwarzen Stiele |

Geprüft und verworfen: Gelb schluckt den Topf, Koralle die orange Topfseite,
Rosa den Topfrand, Hellblau das blaue Blatt.

Alle drei sind einfarbig. Beim Einbau genügt also
`android.adaptiveIcon.backgroundColor` mit der Farbe.

## Dateien im Ordner `b-creme` (das Skript erzeugt alle sechs Kombinationen)

| Datei | Zweck |
|---|---|
| `ios-icon.png` | iOS, 1024 × 1024, ohne Transparenz, ohne Rundung, ohne Text |
| `android-vordergrund.png` | Android Adaptive Icon, Vordergrund 1024 × 1024 mit Transparenz |
| `android-hintergrund.png` | Android-Hintergrund 1024 × 1024, einfarbig |
| `vorschau/ios-*.png`, `android-kreis-*.png`, `android-rund-*.png` | 180, 120, 60, 40 px |
| `vorschau/android-sicherheitszone.png` | Vordergrund über Schachbrett, rot der 680-px-Kreis, grau der sichtbare Bereich |

## Neu erzeugen

Das Skript nimmt den Pfad zur Vorlage. Findet sich das große Original, nur den
Pfad tauschen. Ist es nicht freigestellt, wird ein einfarbiger Hintergrund aus
den Ecken entfernt. Ist der Topf nicht angeschnitten, entfällt die Ergänzung.

```bash
python3 -m venv /tmp/hans-icon && /tmp/hans-icon/bin/pip install pillow numpy
/tmp/hans-icon/bin/python docs/design/app-icon/original/icon_aus_vorlage.py mobile/assets/hans/good.png
```

Optional als zweites Argument ein anderer Zielordner. Das Skript erzeugt alle
sechs Kombinationen. Nach einem Neulauf die nicht gewählten Ordner wieder löschen und die
Dateien aus `b-creme/` wie oben beschrieben nach `mobile/assets/`, `public/` und
`docs/store/` kopieren.
