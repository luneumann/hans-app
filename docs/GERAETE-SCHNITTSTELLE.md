# Geräte-Schnittstelle

Für Sparrows und Displays mit eigenem Geräteschlüssel. Die alten ESP8266 nutzen sie nicht.

## Anfrage

`POST https://<projekt>.supabase.co/functions/v1/device`

| Header | Inhalt |
|---|---|
| `x-device-id` | Geräte-ID (UUID) |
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

**Displays** legt der Admin mit `admin_register_device(kind, label)` an. Die Antwort enthält
**einmalig** `device_id`, `secret` (beides aufs Gerät) und `pair_code` (Kopplungscode für
`claim_device`). `label` ist die Bezeichnung für den Admin, ohne Bezug zur Wohnung.

`label` ist nur unter den vom Admin angelegten Geräten eindeutig. Bei Sparrows steht dort der
Kurzname, der doppelt vorkommen kann. Geräte immer über die ID unterscheiden.
