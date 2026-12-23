# Akku-Laufzeit der Sparrows

Laufzeittest seit 23. Dezember 2026, 00:54 Uhr: vier Sparrows (Firmware 1.2.0, Akku LP603449
1100 mAh, Messung alle 5 Minuten) liegen ohne Kabel nebeneinander am selben Ort. Vorher waren alle
geladen. Die Reihe nutzt Hans - Hardware für die Laufzeit. Fortgeschrieben von Hans - App.

- Einmal am Tag gegen 9 Uhr ein Wert je Board: `python3 -I tools/akku-laufzeit.py` liest nur den
  letzten gemeldeten Akkustand aus `hans.household_devices` und hängt eine Zeile an. Einen Verlauf
  speichert die Datenbank nicht, deshalb diese Datei.
- Gemeldet wird an den Projektleiter, wenn ein Board unter 3,60 V fällt, länger als 15 Minuten
  nicht meldet, deutlich schneller als die anderen verliert oder unter 3,30 V abschaltet.
- Die Spannung kommt auf 0,01 V genau. Die Prozentzahl rechnet die Firmware aus der Spannung,
  sie ist im flachen Mittelteil der Li-Ion-Kurve ungenau. Maßgeblich ist die Spannung und am
  Ende der Zeitpunkt der Abschaltung.
- Erste Nacht (Auswertung 23. Dezember): rund 0,01 bis 0,02 V in 8,5 Stunden. Temperatur der
  vier Boards innerhalb von 0,4 °C, keine Ausfälle.

Zeit ist Ortszeit (Berlin). Werte: Spannung / Prozent.

| Zeit | F67C | 41A0 | 1924 | 5E14 |
|---|---|---|---|---|
| 2026-12-23 01:12 | 4,06 V / 91 % | 3,92 V / 74 % | 4,02 V / 87 % | 3,98 V / 82 % |
| 2026-12-23 09:39 | 4,05 V / 90 % | 3,90 V / 71 % | 4,00 V / 84 % | 3,96 V / 80 % |
