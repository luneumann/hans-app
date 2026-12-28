# plants-identify

Bestimmt eine Pflanze per Foto oder Artname und liefert den Steckbrief. Plan: [PFLANZEN.md](../../../docs/PFLANZEN.md).
Speichert nichts, protokolliert nur Fehlercode und HTTP-Status.

| Datei | Inhalt |
|---|---|
| `identify.ts` | Prompt, Schema, Modell, Prüfung von Eingabe und Ergebnis. Nutzt auch [tools/pflanzentest](../../../tools/pflanzentest/README.md) |
| `handler.ts` | Ablauf und Fehlercodes, ohne Netz testbar |
| `allowance.ts` | Mengengrenze: Name und Antwortform der Datenbank-Funktion |
| `index.ts` | Verbindet das mit Supabase und dem Claude-SDK |

## Aufruf

`POST` mit dem Token des angemeldeten Nutzers, als JSON:

```json
{ "household": "<uuid>", "image": "<JPEG als base64>" }
```

oder `"species": "Monstera deliciosa"` statt `image`. Das JPEG hat höchstens 1092 px Kante und 1 MB. Es muss schon
richtig herum gespeichert sein, weil die Function alle EXIF-Angaben entfernt, auch die zur Drehung.

Antwort 200:

```json
{
  "is_plant": true,
  "candidates": [{
    "name_de": "Fensterblatt", "name_botanical": "Monstera deliciosa", "confidence": "high",
    "care": {
      "water_days": 8, "light": "bright", "place": "Hell am Ostfenster",
      "temp_min": 16, "temp_max": 28, "tips": ["Blätter abstauben."], "toxicity": "toxic"
    }
  }],
  "name_ideas": ["Momo", "Fred"]
}
```

- `candidates`: 0 bis 3, die wahrscheinlichste zuerst. Leer auch bei `is_plant: true` möglich, dann von Hand anlegen.
- `name_ideas`: 0 bis 5.
- `confidence`: `high`, `medium`, `low`. `light`: `full_sun`, `bright`, `partial`, `low`.
- `toxicity`: `toxic`, `irritant`, `unknown`. Ein „ungiftig“ gibt es absichtlich nicht.

## Fehler

Immer `{ "error": "<code>" }`. Anlegen von Hand geht in jedem Fall.

| HTTP | Code | Bedeutung |
|---|---|---|
| 400 | `bad_request` | Eingabe unvollständig oder falsch |
| 401 | `unauthorized` | nicht angemeldet. Kommt auch von Supabase selbst, dann in anderer Form |
| 403 | `forbidden` | nicht der eigene Haushalt |
| 405 | `method_not_allowed` | nur `POST` |
| 413 | `too_large` | Foto über 1 MB oder 1092 px |
| 415 | `unsupported_image` | kein lesbares JPEG |
| 422 | `refused` | das Modell lehnt ab |
| 429 | `limit_user` | 20 am Tag für diese Person erreicht |
| 429 | `limit_total` | 300 im Monat für alle erreicht |
| 500 | `server_error` | Fehler bei uns |
| 502 | `schema_failed`, `truncated`, `invalid_result` | keine brauchbare Antwort, noch einmal versuchen |
| 503 | `overloaded` | Anthropic überlastet oder nicht erreichbar, später versuchen |
| 503 | `limit_unavailable` | Grenze nicht prüfbar, deshalb nicht bestimmt |
| 503 | `not_configured` | `ANTHROPIC_API_KEY` fehlt |
| 503 | `unavailable` | Schlüssel, Guthaben oder Ausgabenlimit: Da muss Luki ran |
| 504 | `timeout` | länger als 45 Sekunden |

Gezählt wird vor der Bestimmung. Auch ein Versuch, der danach scheitert, zählt, weil er Geld gekostet haben kann.

## Tests

```bash
cd tools/pflanzentest && npm install && npm test
```
