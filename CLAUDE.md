# Hans

Raumklima-Dashboard: Sparrow-Sensoren → Supabase → Nuxt-App und E-Paper-Panel.
Aufbau und Einrichtung stehen in der [README](README.md).

## Kaltstart

Nur diese Datei, `git log -1` und [docs/STATUS.md](docs/STATUS.md) lesen, der
Projektleiter zusätzlich [docs/plan.json](docs/plan.json). Alles
Weitere nur auf konkrete Frage. Weicht der Stand ab, gilt der Code.

Bei Bedarf:
- [docs/ARBEITSWEISE.md](docs/ARBEITSWEISE.md): Rollen, Aufträge, feste Regeln
- [docs/ENTSCHEIDUNGEN.md](docs/ENTSCHEIDUNGEN.md): was gilt und warum
- [docs/EINRICHTUNG.md](docs/EINRICHTUNG.md): frischer Rechner, Befehle, Veröffentlichen
- [docs/UMZUG-HORST.md](docs/UMZUG-HORST.md): geplanter Umzug von Supabase auf den eigenen Server
- [firmware/sparrow/ENTWICKLUNG.md](firmware/sparrow/ENTWICKLUNG.md): Sparrow-Firmware

## Push

**Push auf main = live** (Vercel baut daraus den Server). Braucht Lukis Ja, ebenso alles, was
vorher eine Migration braucht. Reine Doku darf ohne Rückfrage raus, gesammelt.

## Arbeitsweise

Es gilt das Skill `luki-dev`: ein Projektleiter-Chat als Lukis einziger Ansprechpartner, je Aufgabe
ein Auftrag (Worker oder Aufgaben-Chat) auf eigenem Branch. Keine Bereichs-Chats. Nur der
Projektleiter ändert `docs/plan.json` und pusht. Lukis Worte zitiert er wörtlich, seine Einordnung
steht getrennt darunter.

## Kategorien

Aufträge tragen die Kategorie vorn im Titel. Ein Auftrag liest und schreibt in STATUS und BACKLOG
nur den Abschnitt seiner Kategorie. Was in keine passt, entscheidet Luki.

- **Hardware:** Bauteile, Einkauf, Verdrahtung und Pinbelegung, Akku und Akkumessung, Gehäuse,
  Testaufbau und Laufzeitmessung. Dateien: `docs/HARDWARE.md`.
- **Sparrow:** Firmware unter `firmware/sparrow/` (löst `firmware/sparrow_sensor/` ab) und ihre
  Schnittstellen zu App und Server: Bluetooth-Einrichtung
  ([docs/SPARROW-EINRICHTUNG.md](docs/SPARROW-EINRICHTUNG.md)) und Meldeformat. Hardware gibt
  Pinbelegung, Teilerwerte und Abschaltspannung vor, die Firmware setzt sie um.
- **App:** App für Freunde samt Infrastruktur (`mobile/`, `app/`, `server/`, `supabase/`):
  Datenbank, Konten und Haushalte, Sparrows einbinden, E-Paper-Panel samt Firmware unter
  `firmware/hans_display/`.

Vogelhaus/Piepmatz ist ein eigenes Projekt und gehört nicht zu Hans.
