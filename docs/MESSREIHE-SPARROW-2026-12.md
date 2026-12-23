# Messreihe Sparrow V2.0, Dezember 2026

Grundlage für ein späteres Datenblatt. Abgeschlossen am 23. Dezember 2026 (Luki: „sie ist gut“).
Ausgewertet von Hans - App, nur lesend aus der Datenbank.

## Aufbau

| | |
|---|---|
| Geräte | 4 Sparrows: F67C, 41A0, 1924, 5E14 |
| Hardware | Seeed XIAO ESP32-C3, BME280, Akku LP603449 (1100 mAh) mit Spannungsteiler, ohne Kabelerkennung |
| Firmware | 1.2.0 |
| Messtakt | alle 5 Minuten Temperatur, Luftfeuchte, Luftdruck, Akkuspannung |
| Ort | alle vier nebeneinander, gleicher Ort in Lukis Wohnung, drinnen |
| Betrieb | Akku, ohne Kabel, vorher geladen |
| Zeitraum | 23.12.2026, 00:54 bis 09:45 Uhr (knapp 9 Stunden), ausgewertet ab 01:00 bzw. 02:00 Uhr |

## Ergebnis

**Zuverlässigkeit:** je 105 Meldungen, Abstand immer 5 Minuten, keine Lücke, keine doppelte Meldung.
Kein Board ist ausgefallen.

**Temperatur** (ab 02:00 Uhr, nach dem Abkühlen vom Laden), verglichen mit dem Mittel aller vier zur gleichen Zeit:

| Board | Mittel | Abweichung im Mittel | größte Abweichung | Streuung (σ) |
|---|---|---|---|---|
| 1924 | 20,61 °C | −0,19 °C | −0,23 °C | 0,08 °C |
| 41A0 | 20,68 °C | −0,12 °C | −0,16 °C | 0,07 °C |
| 5E14 | 20,92 °C | +0,12 °C | +0,14 °C | 0,07 °C |
| F67C | 21,00 °C | +0,19 °C | +0,27 °C | 0,16 °C |

Alle vier liegen innerhalb von 0,4 °C. Datenblatt BME280: ±0,5 °C typisch, ±1 °C höchstens. Jedes Board
hat einen festen kleinen Versatz, der über die Nacht gleich bleibt. Kein Hinweis auf Selbsterwärmung im
Akkubetrieb. Direkt nach dem Laden lag F67C bis 0,6 °C höher und brauchte etwa eine Stunde, bis die
Restwärme abgebaut war.

**Luftfeuchte:**

| Board | Mittel | Abweichung im Mittel | größte Abweichung |
|---|---|---|---|
| 1924 | 45,7 % | +0,2 % | +1,7 % |
| 41A0 | 46,7 % | +1,3 % | +2,6 % |
| 5E14 | 43,1 % | −2,4 % | −2,9 % |
| F67C | 46,3 % | +0,8 % | −1,4 % |

Alle innerhalb der BME280-Toleranz von ±3 % rF. 5E14 misst durchgehend etwa 2 bis 3 % weniger als die
anderen. Alle vier folgten Änderungen im Raum gleichzeitig (42 bis 53 %).

**Luftdruck** (Mittel über die Nacht): 1924 1009,0 hPa, 41A0 1008,5, F67C 1007,5, 5E14 1007,4.
Spanne 1,6 hPa, BME280 ±1 hPa absolut. Der Verlauf ist bei allen gleich.

**Akku** (Spannung / Prozent, wie von der Firmware gemeldet):

| Zeit | F67C | 41A0 | 1924 | 5E14 |
|---|---|---|---|---|
| 23.12. 01:12 | 4,06 V / 91 % | 3,92 V / 74 % | 4,02 V / 87 % | 3,98 V / 82 % |
| 23.12. 09:45 | 4,05 V / 90 % | 3,90 V / 71 % | 4,00 V / 84 % | 3,96 V / 80 % |

Verlust 0,01 bis 0,02 V bzw. 1 bis 3 % in 8,5 Stunden, also etwa 0,1 bis 0,35 % pro Stunde. Rein
hochgerechnet wären das 12 bis 40 Tage pro Ladung. **Keine gesicherte Laufzeit:** Die Spannung kommt nur
auf 0,01 V genau, die Prozentzahl wird aus der Spannung gerechnet, und im flachen Mittelteil der
Li-Ion-Kurve ist das ungenau. Für eine Laufzeitangabe im Datenblatt braucht es einen Test bis zur
Abschaltung (unter 3,30 V) oder eine Strommessung. Die Werte zwischen 01:12 und 09:45 Uhr fehlen, weil
der Mac beim Mitschreiben schlief. Einen Akkuverlauf speichert die Datenbank nicht.

## Für das Datenblatt

- Temperatur: Geräte untereinander innerhalb von ±0,3 °C (gemessen), absolut BME280 ±0,5 °C typisch.
- Luftfeuchte: Geräte untereinander innerhalb von ±2,5 % rF (gemessen), absolut BME280 ±3 % rF.
- Luftdruck: absolut BME280 ±1 hPa, gemessene Spanne 1,6 hPa.
- Meldung: alle 5 Minuten, in der Messreihe 100 % der Meldungen angekommen.
- Nach dem Laden etwa 1 Stunde warten, bis die Temperatur stimmt.
- Akkulaufzeit: noch offen, siehe oben.
