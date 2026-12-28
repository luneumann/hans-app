# Entwürfe für „Pflanzen“

Auftrag P2 aus [PFLANZEN.md](../../PFLANZEN.md). *Stand: 28. Dezember 2026. Gewählt: B Fensterbank.*

[index.html](index.html) im Browser öffnen, ein Server ist nicht nötig. Alle Varianten zeigen dieselben Bildschirme und Daten.

| | Übersicht | Anlegen | Pflanze | Bild |
|---|---|---|---|---|
| **A Liste** | wie der Klima-Bereich, Hans oben | alles auf einer Seite | alles untereinander | [a-liste.png](a-liste.png) |
| **B Fensterbank** | Fotos nach Räumen, Tropfen zum Abhaken | drei Schritte | Steckbrief und Logbuch zum Umschalten | [b-fensterbank.png](b-fensterbank.png) |
| **C Woche** | nach Gießtagen, mit letztem Eintrag | Hans füllt aus, du bestätigst | Logbuch zuerst, Steckbrief klappt auf | [c-woche.png](c-woche.png) |

B war auch die Empfehlung: Man erkennt seine Pflanzen am Foto und sieht sofort, wo gegossen werden muss.

## Wahl

**B Fensterbank**, Luki am 28. Dezember 2026, ohne Änderungswünsche. A und C bleiben nur zum Nachsehen hier.

Gebaut wird B mit seinen eigenen Teilen: untere Leiste als Umschalter nur mit Text, Anlegen in drei Schritten,
Steckbrief und Logbuch zum Umschalten, Gießtage über das Kalender-Zeichen oben.

## Für den Bau

- Farben, Radien und Schriften kommen aus `mobile/src/lib/theme.ts`, neue gibt es nicht.
- Noch offen: B mit echten Fotos und auf einem echten Handy ansehen. Große Schrift ist nur für die Übersicht gezeichnet.
- Die gezeichneten Pflanzen sind eigene Platzhalter für die Fotos.
- Geprüft: Kontrast mindestens 4,5 zu 1, Tippflächen mindestens 44 px, Übersicht mit doppelter Schriftgröße.
- Ändern: `bauen.mjs` oder `stil.css` bearbeiten, dann `node docs/design/pflanzen/bauen.mjs`. `index.html?bild=a` zeigt nur eine Variante.
