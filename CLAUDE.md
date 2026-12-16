# Hans

Raumklima-Dashboard: Sparrow-Sensoren → Supabase → Nuxt-App und E-Paper-Panel.
Aufbau und Einrichtung stehen in der [README](README.md).

## Kaltstart

Nur diese Datei, `git log -1` und [docs/STATUS.md](docs/STATUS.md) lesen. Alles
Weitere nur auf konkrete Frage. Weicht der Stand ab, gilt der Code.

Bei Bedarf:
- [docs/ARBEITSWEISE.md](docs/ARBEITSWEISE.md): Rollen, Aufträge, feste Regeln
- [docs/ENTSCHEIDUNGEN.md](docs/ENTSCHEIDUNGEN.md): was gilt und warum
- [docs/EINRICHTUNG.md](docs/EINRICHTUNG.md): frischer Rechner, Befehle, Veröffentlichen
- [firmware/sparrow/ENTWICKLUNG.md](firmware/sparrow/ENTWICKLUNG.md): Sparrow-Firmware

## Kategorien

Jede Kategorie hat einen Orchestrator-Chat. Er plant, startet Subtasks, prüft und
führt zusammen, baut aber nicht selbst. In `docs/STATUS.md` und `docs/BACKLOG.md`
schreibt er nur in seinen Abschnitt. Was in keine Kategorie passt, entscheidet Luki.

- **Hardware** (Chat „Hans - Hardware“): Bauteile, Einkauf, Verdrahtung und
  Pinbelegung, Akku und Akkumessung, Gehäuse, Testaufbau und Laufzeitmessung.
- **Sparrow** (Chat „Sparrow Code“): Firmware unter `firmware/sparrow/` (löst
  `firmware/sparrow_sensor/` ab) und ihre Schnittstellen zu App und Server:
  Bluetooth-Einrichtung ([docs/SPARROW-EINRICHTUNG.md](docs/SPARROW-EINRICHTUNG.md))
  und Meldeformat. Hardware gibt Pinbelegung, Teilerwerte und Abschaltspannung
  vor, die Firmware setzt sie um.
- **App** (Chat „Hans - App“): App für Freunde samt Infrastruktur: Datenbank,
  Konten und Haushalte, Sparrows einbinden, E-Paper-Panel samt Firmware unter
  `firmware/hans_display/`.

## Projektleiter

Der Chat „Hans - Projektleiter“ ist Lukis einziger Ansprechpartner für Hans.

- Anforderungen kommen in der Regel über ihn: Lukis Worte wörtlich zitiert,
  seine Einordnung getrennt darunter.
- Rückfragen an Luki gehen an „Hans - Projektleiter“, nicht an Luki selbst.
- Luki darf direkt mit einem Orchestrator sprechen. Was dabei herauskommt, steht
  danach in `docs/STATUS.md`.
- Der Projektleiter baut nichts und liest STATUS und BACKLOG nur.
- Vogelhaus/Piepmatz ist ein eigenes Projekt und gehört nicht zu Hans.
