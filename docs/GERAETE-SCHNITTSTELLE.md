# Geräte-Schnittstelle

Für Sparrows und Displays mit eigenem Geräteschlüssel. Die alten ESP8266 nutzen sie nicht.

## Anfrage

`POST https://<projekt>.supabase.co/functions/v1/device`

| Header | Inhalt |
|---|---|
| `x-device-id` | Geräte-ID (UUID). **Displays lassen die Kopfzeile weg**, siehe unten |
| `x-device-secret` | Geräteschlüssel, 64 Zeichen Hex, klein |
| `Content-Type` | `application/json` |

```json
{
  "status": { "battery_pct": 87, "battery_v": 3.95, "rssi": -61, "firmware": "1.0.0" },
  "measurements": [
    { "age_s": 0,   "temperature": 21.4, "humidity": 48.2, "pressure": 1013.1 },
    { "age_s": 300, "temperature": 21.5, "humidity": 48.0, "pressure": 1013.1 }
  ]
}
```

- Alle Felder außer `age_s` sind freiwillig. Zahlen als Zahl, nicht als Text.
- `age_s`: Alter der Messung in Sekunden, gerade gemessen = 0. Das Gerät braucht keine
  Uhr. Ohne WLAN gemessene Werte lassen sich bis zu 7 Tage nachreichen.
- Höchstens 300 Messungen und 64 KB je Anfrage.
- Werte außerhalb dieser Grenzen werden verworfen: Temperatur −60 bis 85 °C, Feuchte
  0 bis 100 %, Druck 300 bis 1200 hPa, Licht (`light`) 0 bis 200 000 lx.

**Displays** kennen ihre Geräte-ID nicht, der Server findet sie am Schlüssel (Migration 10). Vor
dem ersten Bildabruf ist ein Display unbekannt und bekommt 401. Alles andere ist gleich. Ein
Sparrow ohne `x-device-id` bekommt immer 401.

## Antwort

```json
{ "ok": true, "paired": true, "saved": 2, "time": 1797000000 }
```

`time` ist die Serverzeit (Unix). Bei `paired: false` gehört das Gerät zu keinem
Haushalt: Der Status wurde gespeichert, die Messungen verworfen.

| Code | Bedeutung | Was das Gerät tut |
|---|---|---|
| 200 | angenommen | gepufferte Messungen löschen |
| 400, 413 | Anfrage fehlerhaft oder zu groß | Puffer verwerfen, nicht wiederholen |
| 401 | ID oder Schlüssel falsch | normal weiterschlafen |
| 429 | letzte Meldung keine 30 Sekunden her | beim nächsten Aufwachen erneut |
| 500 | Serverfehler | Messungen behalten, beim nächsten Aufwachen erneut |

## Schlüssel

**Sparrows** erzeugen ID und Schlüssel selbst. Die App meldet sie mit dem SHA-256 des
Schlüssels an (`register_sparrow`, siehe
[SPARROW-EINRICHTUNG.md](SPARROW-EINRICHTUNG.md#anmelden)). Einen QR-Code gibt es nicht.

**Displays** erzeugen ihren Schlüssel ebenfalls selbst (64 Zeichen Hex, klein) und melden sich
damit beim Bildabruf, siehe unten. Der Weg über `admin_register_device(kind, label)` geht
weiter: Sobald das Panel ein Bild abruft, gilt der angezeigte Code statt des `pair_code`.

`label` ist nur unter den vom Admin angelegten Geräten eindeutig. Bei Sparrows steht dort der
Kurzname, der doppelt vorkommen kann. Geräte immer über die ID unterscheiden.

## Bild fürs Panel

`GET /api/epaper.png?token=<Geräteschlüssel>&battery=<0–100>` auf dem Nuxt-Server, Antwort ist
ein PNG mit 800 × 480 in den sechs Panel-Farben. `battery` ist freiwillig. Vorschauen liegen
unter [panel/](panel/), neu erzeugt mit `npm run panel:vorschau`.

| Code | Bedeutung |
|---|---|
| 200 | Bild des Haushalts, oder der Code-Bildschirm, solange das Panel keinem gehört |
| 401 | Schlüssel fehlt oder hat das falsche Format |
| 503 | zu viele neue Panels auf einmal, später erneut |

Beim Bild eines Haushalts nennt die Kopfzeile `x-hans-sleep`, wie viele Sekunden das Panel danach
schlafen soll: 900, von 0 bis 6 Uhr (Europe/Berlin) bis zur nächsten vollen Stunde, knapp davor bis
zur übernächsten. Nachts dauern Änderungen aus der App ohne Tastendruck also bis zu gut einer
Stunde. Die Zeiten stehen in `server/utils/epaper/sleep.ts` und lassen sich ohne neue Firmware
ändern. Das Panel nimmt nur ganze Zahlen von 900 bis 7200 an, sonst und ohne Kopfzeile gelten 900.
Beim Code-Bildschirm fehlt sie. Nach Fehlern entscheidet das Panel selbst.

Der Code (8 Zeichen) bleibt gleich, bis er eingelöst ist. Die App ordnet mit
`claim_device(code, household, room)` zu, `room` ist der Ort des Panels. Danach setzt
`set_display(device, layout, rooms)` Layout (1 oder 2) und bis zu drei Sparrows als Räume
(`display_settings` lesen), `set_weather_place` den Wetterort, `remove_device` löst das
Panel wieder. Geräte ohne eigenen Schlüssel lehnt es ab (ab Migration 11, lesbar als
`removable`). Hat der Haushalt einen Draußen-Sparrow und ist keiner gewählt, nimmt er in
Layout 1 die letzte Spalte, ein dritter gewählter Innenraum entfällt dann.

`image_at` ist der letzte Bildabruf, `last_seen_at` nur die letzte Meldung an `device`.

Der alte gemeinsame `EPAPER_TOKEN` steht für Lukis bisheriges Panel, bis es umgestellt ist
([README der Panel-Firmware](../firmware/hans_display/README.md#lukis-bisheriges-panel-umstellen)).
