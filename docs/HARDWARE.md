# Sparrow V2.0: Aufbau, Messung, Gehäuse

Vorbereitet, bevor die Boards da sind. Nichts davon ist am Gerät erprobt. Was gilt und was
offen ist, steht in [STATUS.md](STATUS.md). Verkabelung und Prüfliste der Firmware stehen in
[firmware/sparrow/README.md](../firmware/sparrow/README.md).

## 1. Das erste Board

Reihenfolge einhalten: Der Akku kommt zuletzt.

**Beim Auspacken**
- [ ] Aufschrift ESP32-C3, Antenne liegt bei
- [ ] Akku nicht aufgebläht, Kabel heil

**Nur USB-C, ohne Akku**
- [ ] Antenne aufstecken
- [ ] Chip-ID des BME280 ist `0x60`
- [ ] BME280 nach der Tabelle in der README verkabeln
- [ ] Prüfliste der Firmware, Punkte 1 bis 6 und 9

**Mit Akku**
- [ ] USB-C abziehen, Akku ist nicht verbunden
- [ ] Polung am Akkukabel mit dem Multimeter messen (Gleichspannung, Bereich 20 V). Die
      Kabelfarbe zählt nicht. Verpolt kann das Board kaputtgehen.
- [ ] Akkubuchse an BAT+ und BAT−, Teiler an D1. Nie an der Akkuzelle oder ihrer Platine
      löten. Ohne Buchse: Akkukabel einzeln kürzen und sofort isolieren.
- [ ] Keine Lötbrücke zwischen BAT+ und BAT−
- [ ] Akku anstecken, nichts wird warm
- [ ] Erstes Laden unter Aufsicht auf nicht brennbarer Unterlage
- [ ] Prüfliste der Firmware, Punkte 7, 8 und 10

## 2. Laufzeit

Zwei Wege, die sich gegenseitig prüfen.

**Rechnen**

    mAh je Tag = Schlafstrom (mA) × 24 + Ladung je Meldung (mAh) × Meldungen je Tag
    Tage       = 1100 × 0,85 / mAh je Tag

Die 0,85 sind ein angenommener Abschlag, weil die Firmware bei 3,30 V abschaltet und der Akku
altert. Meldungen je Tag: 288 bei 5 Minuten, 144 bei 10 Minuten.

| Annahme je Meldung | 5 Minuten | 10 Minuten |
|---|---|---|
| 3 s bei 80 mA | rund 46 Tage | rund 88 Tage |
| 6 s bei 100 mA | rund 19 Tage | rund 37 Tage |

Das sind Schätzungen mit 44 µA Schlafstrom laut Datenblatt, keine Messwerte.

- Schlafstrom: Multimeter in die Plusleitung des Akkus, ohne USB-C. Im mA-Bereich starten und
  erst im Schlaf auf µA umschalten, ohne die Leitung zu unterbrechen. Beim Funken wieder auf
  mA, sonst bricht die Spannung ein oder die Sicherung löst aus.
- Wachzeit: aus der seriellen Ausgabe.
- Strom beim Funken: Ein normales Multimeter ist dafür zu träge und zeigt nur einen
  Anhaltspunkt. Deshalb zählt am Ende der Dauerlauf.

**Dauerlauf**

1. Voll laden, USB-C abziehen, Uhrzeit und Spannung notieren.
2. Fester Platz mit normalem WLAN-Empfang. Schlechter Empfang verlängert die Wachzeit.
3. Einmal am Tag die gemeldete Spannung festhalten.
4. Laufen lassen, bis die Firmware abschaltet. Für eine Zwischenbilanz zählt die Spannung,
   nicht ein Dreisatz aus wenigen Tagen: Die Akkukurve ist nicht gerade.

Mit fünf Boards können zwei nebeneinander laufen, eins mit 5 und eins mit 10 Minuten. Danach
entscheidet Luki das Intervall. Nach dem Wechsel auf Firmware 1.1 Schlafstrom und Wachzeit
kurz nachmessen.

## 3. Gehäuse, Entwurf

Maße aus Datenblatt und Aufdruck. Vor dem Druck am echten Teil nachmessen.

| Teil | Maß (mm) |
|---|---|
| XIAO ESP32-C3 | 21 × 17,8, USB-C an einer Schmalseite |
| Akku LP603449 | höchstens 7 × 35 × 50 |
| BME280-Modul | offen, messen |
| Antenne | offen, messen |

Aufbau: zwei Kammern, dazwischen eine Wand mit Kabeldurchlass.

- **Kammer 1:** Akku unten, Board darüber. Innen etwa 53 × 38 × 18 mm.
- **Kammer 2:** nur der BME280, innen etwa 15 mm lang, mit Schlitzen an mehreren Seiten.
- Außen bei 2 mm Wand rund 74 × 42 × 22 mm.

Anforderungen:
- USB-C von außen erreichbar. RESET und BOOT mit einer Büroklammer drückbar, beide auch
  nacheinander (BOOT erst nach dem Loslassen von RESET).
- Wärme vom Board und vom Laden steigt auf: Der BME280 sitzt unterhalb oder seitlich davon,
  nie darüber.
- Akku liegt lose mit etwa 1 mm Luft in der Dicke, ohne Schrauben, Grate oder Lötspitzen
  in seiner Nähe.
- Antenne flach an einer Außenwand, nicht auf dem Akku und nicht neben Metall.
- Akkukabel zugentlastet. Deckel ohne Kleben zu öffnen.
- Gravur außen: nur „V2.0“. Der Name steht auf der Karte in der Box.

Nach dem Druck: im Gehäuse einen Tag neben einem Vergleichsthermometer laufen lassen, danach
noch einmal beim Laden.

## 4. Endprüfung je Gerät

Vor der Übergabe, in dieser Reihenfolge:

- [ ] Antenne sitzt fest, Akku sitzt ohne Druck
- [ ] Lädt an USB-C, nichts wird auffällig warm
- [ ] Einen Tag auf Akku: keine Lücken, Temperatur, Feuchte, Druck und Akkustand plausibel
- [ ] Firmware mindestens 1.1
- [ ] Gravur „V2.0“
- [ ] Voll geladen
- [ ] In der App entfernen, vollständig löschen und neu flashen
      ([BACKLOG](BACKLOG.md), Sparrow). Erst danach die Karte, der Name ist dann neu.
- [ ] Karte in der Box: richtiger Name, nur für drinnen, nicht unter 0 °C laden
