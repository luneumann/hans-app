# plants-cron

Verschickt Gieß-Erinnerungen und löscht Pflanzenfotos ohne Pflanze. Plan: [PFLANZEN.md](../../../docs/PFLANZEN.md).
Einrichtung: [DATENBANK-EINSPIELEN.md](../../../docs/DATENBANK-EINSPIELEN.md), Schritt 16.

| Datei | Inhalt |
|---|---|
| `handler.ts` | Schutz, Ablauf und Text der Mitteilung, ohne Netz testbar |
| `push.ts` | Versand und Quittungen über den Expo-Push-Dienst |
| `index.ts` | Verbindet das mit Supabase |

Wer wann erinnert wird, entscheidet allein die Datenbank (`hans.take_plant_reminders`, Migration 14).

## Aufruf

Nur der Zeitplan der Datenbank ruft auf: `POST` mit `x-cron-secret` und einem Auftrag.

| Auftrag | Wann | Was |
|---|---|---|
| `{"job": "reminders"}` | jede volle Stunde | fällige Haushalte erinnern, Quittungen der letzten Läufe abholen |
| `{"job": "photos"}` | täglich 3:40 Uhr UTC | höchstens 500 verwaiste Dateien löschen, die älter als 24 Stunden sind |

Das Geheimnis liegt im Vault, die Function kennt nur seinen sha256 (`HANS_PLANTS_CRON_SHA256`).

| Status | Bedeutung |
|---|---|
| 200 | fertig. Fehler einzelner Mitteilungen stehen als Anzahl je Code unter `errors` |
| 400 | unbekannter Auftrag |
| 401 | Geheimnis falsch |
| 405 | nicht `POST` |
| 500 | ein Schritt ist gescheitert (`"failed"`), der andere lief trotzdem |
| 503 | `HANS_PLANTS_CRON_SHA256` fehlt |

## Regeln

- **Lieber keine als zwei:** Der Haushalt ist vermerkt, bevor etwas verschickt wird. Scheitert der Versand, kommt an diesem
  Tag nichts mehr. Ist am nächsten Tag noch etwas fällig, kommt die zweite Erinnerung.
- **Ausgefallene Läufe** holt die Datenbank bis zu zwei Stunden nach der eingestellten Stunde nach.
- **Wiederholt** wird nur bei „zu viele Anfragen“. Bei Fehlern des Dienstes könnte die Mitteilung schon angekommen sein.
- **`DeviceNotRegistered`** löscht den Empfänger, sofort oder über die Quittung. Hat er sich inzwischen neu angemeldet, bleibt er.
- **Fotos:** Die Liste kommt aus der Datenbank, gelöscht wird über die Storage-API. Beim ersten Fehler oder einem unerwarteten
  Pfad ist Schluss.
- **Protokoll:** nur Fehlercodes und Anzahlen, nie Namen, Empfänger oder Texte.

## Prüfen

```bash
cd supabase/tests && node --test pflanzen-erinnerung.test.mjs
```

Ungeprüft ist `index.ts` in Deno und der Versand an echte Handys.
