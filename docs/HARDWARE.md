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
| Kabelerkennung (zurückgestellt) | 5,1 kΩ und 10 kΩ je Sparrow, Metallschicht, 1 % | Entfällt auf absehbare Zeit (Luki, 23. Dezember), siehe unten. Bestellte Widerstände aufheben |
| Akkubuchse | passend zum Stecker, **Pflicht** seit 23. Dezember (Einrichtung über Abziehen und Anstecken des Akkus), Stand bei den vier Sparrows ungeklärt | Kontaktabstand messen: 2,0 mm ist meist JST PH, 1,25 mm meist Molex PicoBlade oder JST 1.25 |

- **Abschaltung unter 3,30 V, wieder an ab 3,45 V:** Darunter ist kaum noch Ladung da. Die
  Schutzschaltung trennt erst bei etwa 2,5 bis 3,0 V und ist nur die letzte Sicherung. Der
  Abstand verhindert, dass der Sparrow ständig aus- und angeht.
- **Nicht unter 0 °C laden:** Das schadet dem Akku, und der XIAO misst die Akkutemperatur nicht.
- **Einsatzort (Luki, 23. Dezember: „der sparrow ist nicht nur für drinnen gedacht, sondern man
  soll ihn zum laden drin haben. Also er darf schon draußen sein.“):** Betrieb auch draußen,
  **geladen wird nur drinnen** bei Zimmertemperatur. Ein draußen ausgekühlter Sparrow kommt
  erst ein bis zwei Stunden in den Raum, dann an USB-C (Kälte und Kondenswasser).
  Der Akku wurde bisher nur bei etwa 21 °C getestet. Ein Datenblatt des LP603449 liegt im
  Repo nicht vor. Für LiPo dieser Bauart gelten üblicherweise Entladen bis etwa −20 °C und
  Laden von 0 bis 45 °C, das ist ein typischer Wert und **am Aufdruck oder Datenblatt des
  Akkus zu prüfen**. In der Kälte sinkt die nutzbare Kapazität deutlich, und unter
  Funklast bricht die Spannung weiter ein. Der Sparrow schaltet dann früher bei 3,30 V ab,
  die Laufzeit wird kürzer, aber die Richtung ist sicher. Offen und zu messen: ob die
  Firmware die Spannung während des Funkens oder davor misst.
- **Verworfen:** ESP8266 (D1 Mini, NodeMCU), weil ohne Bluetooth. Mikrofon und Lichtsensor,
  weil nicht gebraucht. CO₂ (SCD41) ginge später am selben I2C-Bus.

**Ladekabel erkennen. ZURÜCKGESTELLT (Luki, 23. Dezember: „lass die Kabelerkennung mal aus, die werden wir nicht mehr machen in absehbarer Zeit“).** Es werden keine Widerstände gelötet. Mit Akku öffnet nur RESET die Einrichtung. Der Rest dieses Abschnitts bleibt als Stand der Überlegung stehen. Luki wollte, dass niemand RESET oder BOOT drücken muss: Ab Sparrow 1.2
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
- [ ] ~~Kabelerkennung an D2 anlöten und messen~~ zurückgestellt (Luki, 23. Dezember), nicht
      mehr nötig für die Übergabe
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

### Dauerlauf bis zur Abschaltung (Plan vom 23. Dezember, Auftrag von Luki: „Ja, messen“)

Ziel: Laufzeit je Ladung als Zahl für ein späteres Datenblatt. Die Messreihe vom 23. Dezember
([MESSREIHE-SPARROW-2026-12.md](MESSREIHE-SPARROW-2026-12.md)) reicht dafür nicht: 1 bis 3 % in
8,5 Stunden ergeben rechnerisch 12 bis 40 Tage, die Rechnung oben 19 bis 88 Tage. Erwartet wird
deshalb ein Lauf von **mehreren Wochen, möglicherweise gut zwei Monaten**.
**Entschieden (Luki, 23. Dezember): nur `F67C`.** Die anderen verschenkt er.

1. **Board:** nur `F67C` (Luki, 23. Dezember: „das machen wir nur für F67C, alle anderen
   verschenke ich ja“), Firmware 1.2.0, 5-Minuten-Takt, Aufbau wie in der Messreihe (Sensor,
   Teiler, Akku, ohne Kabelerkennung). Folge: **ein Akku, ein Wert.** Die Streuung zwischen
   Akkus ist damit nicht gemessen, im Datenblatt steht „gemessen an einem Gerät“ und die
   Laufzeit als Richtwert. Die Kabelerkennung ist zurückgestellt, `F67C` läuft also so, wie die Sparrows
   verschenkt werden. Die anderen drei sind von dem Lauf frei, Luki darf sie
   verschenken, laden und bewegen.
2. **Startzustand:** `F67C` wird mit USB-C voll geladen. Die Angaben zum
   Ladestrom widersprechen sich (380 mA in der Teileliste, 100 mA nach meiner früheren Angabe):
   ein leerer 1100-mAh-Akku braucht also drei bis elf Stunden. An `F67C` messen, nicht annehmen. Voll ist er, wenn die Lade-LED ausgeht. Danach
   **eine Stunde** abgestöpselt ruhen lassen, dann an den Messplatz legen. Die Zeit des
   Abziehens und die erste gemeldete Spannung danach sind der Start. Ohne Kabelerkennung
   meldet der Sparrow „lädt“ nicht, die Uhrzeit muss also notiert werden.
3. **Takt:** 5 Minuten, wie die Firmware ausliefert ([ENTSCHEIDUNGEN.md](ENTSCHEIDUNGEN.md)). Das ist
   der Takt der Praxis, solange Luki nicht auf 10 Minuten wechselt. Die Laufzeit bei 10
   Minuten wird aus der Messung und der Wachzeit gerechnet, nicht gemessen. Ein zweites Board
   mit anderem Takt gibt es nicht.
4. **Ablesen:** Das Ende gibt `last_seen_at` aus der Datenbank. Wer liest: Hans - App,
   nur lesend. Nötig sind die Startzeit (von Luki), `last_seen_at` und die letzte
   gemeldete Spannung von `F67C`. Ein Akkuverlauf ist nicht nötig, aber für die Kurve im Datenblatt gut:
   dafür müsste Hans - App stündlich Spannung und `last_seen_at` von `F67C` sichern, auf dem
   Server und nicht auf Lukis Mac (Frage an Hans - App).
5. **Ende:** Unter 3,30 V funkt der Sparrow nicht mehr und prüft alle 6 Stunden, ab 3,45 V
   läuft er wieder. Der Akku erholt sich ohne Last um einige 0,01 V, ein Sparrow kann also
   nach der Abschaltung kurz wieder melden. Als Ende gilt die **letzte Meldung vor der ersten
   Lücke von mehr als 6 Stunden, deren letzte Spannung unter 3,40 V lag**. Eine Lücke bei
   guter Spannung ist ein Ausfall von WLAN oder Server, kein Ende. Nach dem Ende **innerhalb
   weniger Tage wieder laden**: Auch der Tiefschlaf zieht weiter, und ein leerer LiPo soll
   nicht wochenlang so liegen.
6. **Messplatz:** fester Platz wie in der Messreihe, drinnen, bei Zimmertemperatur
   (die Messreihe lief bei etwa 21 °C), normaler WLAN-Empfang, nicht am Fenster, nicht auf
   Heizung oder Ladegerät. Das Ergebnis gilt für diese Bedingungen, in der Kälte wird es
   kürzer.
7. **Was Luki in der Zeit nicht tut:** `F67C` nicht bewegen, nicht an USB-C stecken (das lädt
   und verfälscht den Lauf), RESET nicht drücken, WLAN-Name und Passwort nicht ändern, Router
   nicht tagelang abschalten. Wird `F67C` doch gestört, mit Datum vermerken: Dann gilt der
   Lauf nicht mehr als sauber und beginnt neu. **Keine neue Firmware auf `F67C` in der Zeit:**
   Updates kosten Strom und ändern den Takt. Die anderen Sparrows dürfen Updates bekommen,
   `F67C` darf keinen neuen `luki`- oder `stable`-Stand holen, bis der Lauf zu Ende ist.
8. **Zwischenstand:** nach einer Woche Spannung und Prozent von `F67C` prüfen, danach alle zwei
   Wochen. Eine Hochrechnung aus der Mitte der Kurve gilt nicht, sie ist flach und trügt.
   Zählbar wird erst das Ende.
9. **Strommessung, Empfehlung:** Zum Absichern lohnt sich das Multimeter nur begrenzt. Im
   Schlaf fließen rund 55 µA (44 µA laut Datenblatt, Teiler 10 µA), das sind etwa 1,3 mAh am
   Tag. Eine Meldung mit 3 bis 6 s bei 80 bis 100 mA kostet 0,07 bis 0,17 mAh, bei 288
   Meldungen 19 bis 48 mAh am Tag. Die Meldungen bestimmen die Laufzeit, und deren Strom
   zeigt ein normales Multimeter nicht (siehe oben). Besser absichert: die **Wachzeit je
   Meldung** aus der seriellen Ausgabe (Sparrow Code) und, falls Luki ein USB-C-Messgerät für
   etwa 10 € kauft, die **Ladung nach dem Lauf**: Die geladenen mAh sind ungefähr die
   verbrauchten. Das Multimeter für den Schlafstrom ist ein Zusatz, kein Muss.

Offene Fragen, ohne die der Plan nicht startet:
- Luki: Ja zu Start nach dem Laden und der Regel „nichts anfassen“? Wie lange darf `F67C` am
  Messplatz liegen, also bis etwa Februar 2027? 
- Hans - App: stündlicher Akkuverlauf von `F67C` auf dem Server möglich? `last_seen_at` und
  Spannung lesbar, auch nach der Abschaltung? Kann `F67C` vom Update ausgenommen werden?
- Sparrow Code: Wachzeit je Meldung in der Ausgabe oder im Meldeformat? Lade-LED und
  Ladestrom am XIAO wie angenommen? Verhalten zwischen 3,30 und 3,45 V in der Erholung wie in
  der README beschrieben?

## 3. Gehäuse, Entwurf

**Stand: fertig nach Lukis Angabe** (23. Dezember: „gehäuse ist fertig, sparrow leer und alles sitzt“). Modell und Maße liegen nicht in der Doku, der Entwurf unten bleibt als Anforderungsliste. Offen: Temperatur im Gehäuse gegen ein Vergleichsthermometer (BACKLOG 1.10) und ob der Akkustecker ohne Werkzeug abzuziehen ist.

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
- **Kein Loch über RESET** (Luki, 23. Dezember: „nein reset drücken geht nicht, das ist
  versteckt. Akku ist schon drin wenn ich es verschenke, kann man aber nochmal kurz raus
  machen“). Die Einrichtung startet über den Akkustecker: Beschenkte ziehen den Akku kurz ab
  und stecken ihn wieder an, ohne USB-Kabel. Strom an öffnet laut Firmware 1.2.0 das Fenster
  von zehn Minuten, ebenso bei neuem WLAN. RESET und BOOT bleiben verdeckt. Daraus folgt:
  - Akkustecker ohne Werkzeug erreichbar, Deckel ohne Kleben zu öffnen oder eine Klappe
    über dem Stecker.
  - Der Akku hängt **an einer Steckverbindung, nicht fest angelötet**, passende Buchse mit
    Kabel am Board (siehe Teileliste).
  - Verpolsicher: nur in einer Richtung steckbar. Die Buchse wird einmal richtig verdrahtet,
    die Polung vor dem Anlöten gemessen (Lehre von `F67C`), danach kann nichts mehr
    verdreht werden.
  - Zugentlastung: Beim Abziehen darf kein Zug an die Lötstellen an BAT+ und BAT− kommen.
    Buchse und Kabel werden am Board oder im Gehäuse fixiert, gezogen wird am Stecker.
  - Das Übergabeblatt beschreibt das Abziehen und Anstecken (die Box enthält keine Karte mehr).
- **Draußen (Luki, 23. Dezember).** Das Gehäuse in diesem Entwurf (zwei Kammern, Schlitze
  an mehreren Seiten für den BME280, Deckel zum Öffnen) ist **nicht wetterfest**. Es taugt nur
  an einem regengeschützten, schattigen Platz (Balkon unter Dach, Vordach). Für freies
  Draußen fehlen: Strahlungsschutz mit Lamellen oder Dach über dem BME280 (Sonne auf dem
  Gehäuse verfälscht die Temperatur), Tropfkante und Öffnungen nach unten statt Schlitze von
  oben und seitlich, Regenschutz über dem Akkustecker, der trotzdem ohne Werkzeug zugänglich
  bleibt (Klappe oder Stopfen mit Dichtung statt offener Deckel), heller Farbton und
  Material, das Sonne und Frost aushält (PETG oder ASA statt PLA). Der BME280 braucht Luft und
  verträgt weder Spritzwasser noch Dauerkondenswasser. Das ist ein anderes Gehäuse als das
  geplante und **nicht beauftragt** (Luki, 23. Dezember). Es bleibt bei: draußen nur vor Regen geschützt.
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
- **Name auf dem Gehäuse** (Luki, 23. Dezember: „der name des sparrows ist auf das gehäuse
  eingedruckt“): Außen steht der Name genau wie der Bluetooth-Name, also `Sparrow 41A0`,
  `Sparrow 1924`, `Sparrow 5E14`, `Sparrow F67C`, gut lesbar. App und Übergabeblatt verlassen
  sich darauf, eine Karte oder ein Aufkleber mit dem Namen gibt es nicht (in der Box liegen nur Sparrows, eventuell ein Panel und das Übergabeblatt). Folgen: Jedes
  Gehäuse gehört fest zu einem Board und wird einzeln gedruckt. Der Name kommt aus der MAC,
  steht also erst nach dem ersten Flashen fest. Wird ein Board ersetzt, ist das Gehäuse
  neu zu drucken oder der Name zu überkleben, und ein Board in ein fremdes Gehäuse zu
  stecken ist ein Fehler. Stand: Ein Modell oder einen Druck gibt es nach meiner Doku
  noch nicht, der Entwurf ist nur Maßskizze. Die Schrift muss am Entwurf eingeplant
  werden (Fläche, Schriftgröße, Material, bei Draußen auch Haltbarkeit).
- Zusätzlich die Gravur „V2.0“ wie am 13. Dezember beschlossen. Ob sie neben dem Namen
  bleibt, ist Lukis Entscheidung (offen).

Nach dem Druck: im Gehäuse einen Tag neben einem Vergleichsthermometer laufen lassen, danach
noch einmal beim Laden.

## 4. Endprüfung je Gerät

Vor der Übergabe, in dieser Reihenfolge:

- [ ] Antenne sitzt fest (Stecker eingerastet, Kabel ohne Zug), Akku sitzt ohne Druck
- [ ] Lädt an USB-C, nichts wird auffällig warm
- [ ] Einen Tag auf Akku: keine Lücken, Temperatur, Feuchte, Druck und Akkustand plausibel
- [ ] Firmware mindestens 1.2
- [ ] Nur auf Akku: Akku abziehen, bis fünf zählen, wieder anstecken öffnet die Einrichtung (Fenster von zehn Minuten, Firmware 1.2.0). Kein USB-C dabei
- [ ] Aufdruck außen gleich dem Bluetooth-Namen des Boards in diesem Gehäuse (`Sparrow XXXX`), von außen lesbar, in der App denselben Namen gesehen
- [ ] Gravur „V2.0“
- [ ] Voll geladen
- [ ] In der App entfernen. Vollständig löschen und neu flashen entfällt (Luki, 23. Dezember:
      „ich verschenke nur an freunde, das wlan passwort kann drauf bleiben“). Der Name kommt aus
      der MAC des Boards und bleibt gleich.
- [ ] Übergabeblatt liegt in der Box (keine Karte). Der Text zum Akku lautet „Darf auch draußen stehen, vor Regen geschützt. Zum Laden reinholen.“ (Luki, 23. Dezember: „Ja, draufschreiben“). Das passt zum geplanten Gehäuse für geschützte Plätze, ein regenfestes ist nicht beauftragt. Nicht unter 0 °C laden
