# Sparrow V2.0: Aufbau, Messung, Gehäuse

Vorbereitet, bevor die Boards da sind. Nichts davon ist am Gerät erprobt. Was gilt und was
offen ist, steht in [STATUS.md](STATUS.md). Verkabelung und Prüfliste der Firmware stehen in
[firmware/sparrow/README.md](../firmware/sparrow/README.md).

## Teile und Gründe

| Teil | Wahl | Warum |
|---|---|---|
| Board | Seeed XIAO ESP32-C3 (Reichelt `XIAO ESP32C3`) | Bluetooth für die Einrichtung, Akkulader an USB-C, klein, sparsam im Schlaf. C6 und S3 sehen fast gleich aus, dafür ist die Firmware nicht gebaut |
| Sensor | BME280, Modul „GY-BME/P280“ vorhanden, Ersatz `DEBO SEN BME280` (Reichelt) | Misst alle drei Werte. Der fast gleiche BMP280 misst keine Feuchtigkeit |
| Akku | LP603449, 3,7 V, 1100 mAh, mit Schutzschaltung. Ersatz: 1000 mAh mit Schutzschaltung (Amazon `B0HDBYZMRF`) | Der XIAO lädt mit rund 380 mA (Datenblatt), das passt zur Größe. Reichelt hat keinen kleinen Akku mit Schutzschaltung |
| Teiler | 2 × 220 kΩ je Sparrow (Reichelt `METALL 220K`) | Halbiert die Akkuspannung für den Messeingang und braucht dauerhaft nur rund 10 µA |
| Kabelerkennung | 5,1 kΩ und 10 kΩ je Sparrow, Metallschicht, 1 % | Einstecken von USB-C öffnet die Einrichtung, siehe unten |
| Akkubuchse | passend zum Stecker, noch nicht bestellt | Kontaktabstand messen: 2,0 mm ist meist JST PH, 1,25 mm meist Molex PicoBlade oder JST 1.25 |

- **Abschaltung unter 3,30 V, wieder an ab 3,45 V:** Darunter ist kaum noch Ladung da. Die
  Schutzschaltung trennt erst bei etwa 2,5 bis 3,0 V und ist nur die letzte Sicherung. Der
  Abstand verhindert, dass der Sparrow ständig aus- und angeht.
- **Nicht unter 0 °C laden:** Das schadet dem Akku, und der XIAO misst die Akkutemperatur nicht.
- **Verworfen:** ESP8266 (D1 Mini, NodeMCU), weil ohne Bluetooth. Mikrofon und Lichtsensor,
  weil nicht gebraucht. CO₂ (SCD41) ginge später am selben I2C-Bus.

**Ladekabel erkennen.** Luki will, dass niemand RESET oder BOOT drücken muss: Ab Sparrow 1.2
öffnet das Einstecken von USB-C die Einrichtung. Die zwei Widerstände dafür sind beschlossen
(Luki, 19. Dezember), aber noch nicht erprobt. Die Firmware läuft mit und ohne sie, mit Akku
braucht es sie aber. Laut Schaltplan des XIAO v1.3 hängen D− und D+ über 22 Ω an GPIO18 und GPIO19, VBUS
an keinem GPIO.
- Nur über D−/D+: kein Bauteil nötig, aber diese Pins wecken nicht aus dem Tiefschlaf
  (nur D0 bis D3), und Ladekabel ohne Datenleitungen sind nicht erkennbar.
- Gewählt: Pin 5V → 5,1 kΩ → **D2** (GPIO4) → 10 kΩ → GND. Ergibt 3,3 V bei
  eingestecktem Kabel und weckt sofort. Die 0,3 mA fließen nur am Ladekabel.
- Nicht hochohmig wie der Akkuteiler: ESP-IDF schaltet im Tiefschlaf einen Pulldown von
  typisch 45 kΩ zu. 220 kΩ / 440 kΩ kämen damit auf 0,8 V und würden nie wecken, HIGH
  beginnt bei rund 2,5 V. Mit 5,1 / 10 kΩ bleiben 3,1 V, bei schwachen 4,5 V noch 2,8 V.
- Auch mehrere 220 kΩ parallel helfen nicht. Den Pulldown vorher per `gpio_hold_en` auszusperren
  könnte gehen, ist aber unerprobt. Ein Fehler dort hieße, dass das Kabel keinen Sparrow weckt.
- Ersatzweg, **nicht in Firmware 1.2 enthalten**, also nicht einfach löten (Vorschlag Sparrow Code): 5V → 220 kΩ → D2 → 220 kΩ →
  GND. Weckt nicht, aber der Sparrow misst D2 bei jedem Aufwachen: rund 2,5 V mit Kabel, nahe
  0 V ohne. Elektrisch unbedenklich, auch der Leckstrom der Diode: Auf dem XIAO liegen schon
  100 kΩ vom 5-V-Zweig nach GND. Nachteile: Reaktion erst nach 1 bis 5 Minuten, und ein nicht
  eingerichteter Sparrow muss dafür regelmäßig aufwachen und entleert den Akku in der Box
  in geschätzt 4 bis 9 Monaten.
- Die zwei Widerstände lassen sich nachrüsten: Akku abstecken, an 5V, D2 und GND anlöten.
- Am ersten Board messen, nur mit Akku: Pin 5V und D2 müssen nahe 0 V liegen (Leckstrom der
  Diode, wird bei Wärme größer). Mit Kabel: D2 höchstens 3,6 V.

## 1. Das erste Board

Reihenfolge einhalten: erst das Board allein, dann der Sensor, zuletzt Teiler und Akku.

**Beim Auspacken**
- [ ] Aufschrift ESP32-C3, Antenne liegt bei
- [ ] Akku nicht aufgebläht, Kabel heil

**Nur USB-C, ohne Akku**
- [x] Antenne aufstecken (am 22. Dezember lag sie bei `F67C` lose, siehe Gehäuse)
- [x] Flashen und mit der App einrichten, noch ohne Sensor
- [x] USB-C abziehen, BME280 nach der Tabelle in der README anlöten, nur an 3V3. Hat das
      Modul sechs Pins, bleiben CSB und SDO zuerst frei.
- [x] USB-C anstecken: Die Ausgabe zeigt `[BME280]` mit Werten. Das beweist auch die
      Chip-ID `0x60`, einen BMP280 lehnt die Bibliothek ab.
- [ ] Bei `[BME280] nicht gefunden`: Kabel prüfen, CSB an 3V3 und SDO an GND legen, dann der
      Sketch unten
- [ ] Prüfliste der Firmware, Punkte 1 bis 6 und 9

**Mit Akku**
- [ ] USB-C abziehen, Akku ist nicht verbunden
- [ ] Buchse auf den Akkustecker stecken und an ihren freien Kabelenden die Polung messen
      (Multimeter, Gleichspannung, Bereich 20 V). Rund 3 bis 4,2 V ohne Minus: Das Kabel an
      der roten Spitze ist Plus. Markieren, die Kabelfarbe zählt nicht. Verpolt kann das
      Board kaputtgehen. Die Enden dürfen sich nicht berühren.
      **Lehre von `F67C`:** Dort war die Polung zwischendurch vertauscht. Luki korrigierte sie,
      das Board läuft danach normal, das war Glück. Also immer vor dem Anlöten messen, nie nach
      der Kabelfarbe oder dem Gefühl gehen. Ohne Multimeter bleibt der Akku offen.
- [ ] Buchse wieder abziehen, dann Plus an BAT+ und Minus an BAT− löten, Teiler an D1
- [ ] Ohne Buchse: Stecker abschneiden, immer nur ein Kabel auf einmal, jedes Ende sofort
      isolieren. Polung messen, erst Minus, dann Plus anlöten.
- [ ] Nie an der Akkuzelle oder ihrer kleinen Platine löten
- [ ] Keine Lötbrücke zwischen BAT+ und BAT−
- [x] Akku anstecken (22. Dezember, `F67C`: 3,86 bis 3,87 V am Akku, Teiler erkannt). Dass nichts warm wird, ist nicht festgehalten
- [ ] Erstes Laden unter Aufsicht auf nicht brennbarer Unterlage (Lade-LED am XIAO leuchtet, Luki 22. Dezember; Aufsicht und Temperatur offen)
- [ ] Sobald 5,1 kΩ und 10 kΩ da sind: Akku und USB-C ab, Kabelerkennung an D2 anlöten. Dann
      messen, wie oben unter „Ladekabel erkennen“ beschrieben
- [ ] Prüfliste der Firmware, Punkte 7, 8 und 10, danach die Updates ab Punkt 11
      (brauchen den Teiler und mindestens 3,80 V)

**Chip-ID prüfen**

`0x60` ist ein BME280, `0x58` ein BMP280 ohne Feuchtigkeit. Der Sketch läuft auf dem XIAO und
auf einem NodeMCU V3 (SDA an D2, SCL an D1), ohne Bibliothek. Für den XIAO gebaut, auf keinem
Board gelaufen. Danach die Sparrow-Firmware flashen.

```cpp
#include <Arduino.h>
#include <Wire.h>

#ifdef ESP8266
const int SDA_PIN = D2, SCL_PIN = D1;  // NodeMCU V3
#else
const int SDA_PIN = 6, SCL_PIN = 7;    // XIAO ESP32-C3: D4, D5
#endif

void setup() {
  Serial.begin(115200);
  Wire.begin(SDA_PIN, SCL_PIN);
}

void loop() {
  bool found = false;
  for (uint8_t addr : {0x76, 0x77}) {
    Wire.beginTransmission(addr);
    Wire.write(0xD0);
    if (Wire.endTransmission() != 0) continue;
    Wire.requestFrom(addr, (uint8_t)1);
    if (!Wire.available()) continue;
    uint8_t id = Wire.read();
    found = true;
    Serial.printf("Adresse 0x%02X, Chip-ID 0x%02X: %s\n", addr, id,
                  id == 0x60 ? "BME280" : id == 0x58 ? "BMP280" : "unbekannt");
  }
  if (!found) Serial.println("Kein Sensor gefunden, Kabel prüfen");
  delay(3000);
}
```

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

Das sind Schätzungen mit 44 µA Schlafstrom laut Datenblatt, keine Messwerte. Teiler und
Sensor kommen dazu, ändern aber wenig.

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
entscheidet Luki das Intervall. Die Datenbank speichert nur den letzten Akkustand,
keinen Verlauf, deshalb das tägliche Notieren.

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
- USB-C von außen erreichbar.
- RESET und BOOT brauchen keine Öffnung, das Ladekabel ersetzt sie (Luki, 19. Dezember). Als
  Notweg bleiben sie bei offenem Deckel erreichbar: Sie sitzen auf der Oberseite des XIAO,
  gegenüber von USB-C neben dem Antennenstecker. Deshalb zeigt die Oberseite zum Deckel, die
  Seite mit BAT+ und BAT− zum Akku. Gedruckt wird erst, wenn die Kabelerkennung am Board
  läuft. Sonst kommen zwei federnde Zungen in den Deckel, je eine über einer Taste.
- Wärme vom Board und vom Laden steigt auf: Der BME280 sitzt unterhalb oder seitlich davon,
  nie darüber.
- Akku liegt lose mit etwa 1 mm Luft in der Dicke, ohne Schrauben, Grate oder Lötspitzen
  in seiner Nähe.
- Antenne flach an einer Außenwand, nicht auf dem Akku und nicht neben Metall.
- Antenne fixieren, Kabel nicht belasten: Bei `F67C` war die Antenne nicht angeschlossen, die
  kleine Buchse hatte sich gelöst oder war nicht richtig aufgesteckt (Luki, 22. Dezember:
  „direkt nach der einrichtung war ein wert da, ich hatte die antenne nicht angeschlossen“).
  Der Stecker muss hörbar einrasten. Im Gehäuse gehört er in eine Aufnahme, das Antennenkabel
  wird mit einem Steg oder Kleber an der Wand geführt, damit kein Zug am Stecker hängt.
  `F67C` misst mit dem angelöteten BME280.
- Akkukabel zugentlastet. Deckel ohne Kleben zu öffnen.
- Gravur außen: nur „V2.0“. Der Name steht auf der Karte in der Box.

Nach dem Druck: im Gehäuse einen Tag neben einem Vergleichsthermometer laufen lassen, danach
noch einmal beim Laden.

## 4. Endprüfung je Gerät

Vor der Übergabe, in dieser Reihenfolge:

- [ ] Antenne sitzt fest (Stecker eingerastet, Kabel ohne Zug), Akku sitzt ohne Druck
- [ ] Lädt an USB-C, nichts wird auffällig warm
- [ ] Einen Tag auf Akku: keine Lücken, Temperatur, Feuchte, Druck und Akkustand plausibel
- [ ] Firmware mindestens 1.2
- [ ] Nur auf Akku: Einstecken von USB-C öffnet die Einrichtung, auch aus dem Tiefschlaf
- [ ] Gravur „V2.0“
- [ ] Voll geladen
- [ ] In der App entfernen, vollständig löschen und neu flashen
      ([BACKLOG](BACKLOG.md), Sparrow). Der Name bleibt gleich, er kommt aus der MAC des
      Boards. Neu sind nur Geräte-ID und Schlüssel.
- [ ] Karte in der Box: richtiger Name, nur für drinnen, nicht unter 0 °C laden
