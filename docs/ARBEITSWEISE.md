# Arbeitsweise

Für jeden, der an Hans weiterbaut, Mensch oder KI, egal mit welchem Werkzeug. Alles Nötige
steht im Repo. Was nur in einem Chat steht, gilt nicht.

## Einstieg

1. `CLAUDE.md`, `git log -1` und [STATUS.md](STATUS.md) lesen. Weicht etwas ab, gilt der Code.
2. Was als Nächstes kommt: [BACKLOG.md](BACKLOG.md). Was gebaut wird und warum:
   [PRD.md](PRD.md) und [ENTSCHEIDUNGEN.md](ENTSCHEIDUNGEN.md).
3. Frischer Rechner, Befehle, Schlüssel: [EINRICHTUNG.md](EINRICHTUNG.md).
4. Je nach Teil: [App](../mobile/README.md),
   [Sparrow-Firmware](../firmware/sparrow/ENTWICKLUNG.md),
   [Panel-Firmware](../firmware/hans_display/README.md), [Hardware](HARDWARE.md).

## Rollen

| Rolle | Aufgabe |
|---|---|
| **Luki** | Entscheidet Produkt, Geld, Veröffentlichung. Macht alles mit Zugangsdaten, Migrationen, Signaturen und Hardware |
| **Projektleiter** | Lukis Ansprechpartner. Gibt Anforderungen wörtlich weiter, bündelt Rückfragen, baut nichts |
| **Bereichsleiter** (Hardware, Sparrow, App) | Plant, vergibt Aufträge, prüft, führt zusammen. Schreibt in STATUS und BACKLOG nur in seinen Abschnitt |
| **Auftrag** | Setzt eine Aufgabe auf eigenem Branch um |

Heute ist jede Rolle ein eigener KI-Chat, die Namen stehen in `CLAUDE.md`. Mit einem anderen
Werkzeug kann eine Person oder ein Chat alle Rollen übernehmen. Die Regeln darunter gelten
trotzdem.

## Ein Auftrag

Er muss ohne Vorwissen verständlich sein und nennt: Ziel, betroffene Dateien, was fertig
heißt, wie geprüft wird, was nicht dazugehört.

- Eigener Branch, am besten eigener Worktree. Zwei Aufträge ändern nie dieselben Dateien.
- In kleinen Schritten committen. Nur eigene Dateien stagen, nie `git add .`.
- Zum Schluss melden: was geprüft ist, was ungetestet blieb, was offen ist.
- Schema, neue fremde Dienste, Nutzertexte und Produktfragen entscheidet kein Auftrag
  selbst. Er meldet sie zurück.

## Prüfen und zusammenführen

1. Der Bereichsleiter hält den Diff gegen den Auftrag und lässt die Tests selbst laufen.
2. Erst wenn alles grün ist, kommt es auf `main` und wird gepusht.
3. STATUS nachtragen: was fertig ist, mit Commit, und ehrlich, was ungetestet ist.

**Jeder Push auf `main` geht sofort live**, weil Vercel daraus den Server baut. Braucht der
Code eine neue Migration, kommt die Migration zuerst.

## Feste Regeln

**Datenbank**
- Migrationen spielt nur Luki ein, von Hand, der Reihe nach. Nie eine KI.
- Jede Migration hat einen Rückweg in `supabase/rollback/`, Tests, eine Prüfabfrage und bricht
  beim zweiten Ausführen ab. Schritte: [DATENBANK-EINSPIELEN.md](DATENBANK-EINSPIELEN.md).
- Eingespielte Migrationen werden nicht mehr geändert. Welche das sind, steht in STATUS.

**Das Repo ist öffentlich**
- Keine Schlüssel, Tokens, Passwörter, Projekt-Kennungen, E-Mail-Adressen, Anschriften,
  Koordinaten oder echten Orte. Das gilt auch für Commit-Nachrichten und Beispiele.
- Offene Schwachstellen stehen nicht im Repo, sondern gehen direkt an Luki.

**Zugangsdaten**
- Eine KI tippt nie Passwörter oder Schlüssel ein, legt keine Konten an und gibt den Inhalt von
  `.env`, `secrets.yaml` oder `secrets.h` nicht aus.

**Signaturen und Geräte**
- Firmware-Updates signiert Luki am Mac mit Touch ID, mit dem zentralen Schlüssel für alle seine
  Projekte. Kein eigener Schlüssel für Hans. Format: [UPDATES.md](UPDATES.md).
- Ein Release geht erst an Lukis Geräte (`luki`), nach dem Test an alle (`stable`).
- Geflasht wird per USB nur von Luki.

**Releases der App**
- iOS und Android erscheinen gleichzeitig, mit derselben Version. Hängt eine Plattform,
  entscheidet Luki.
- Die Version wird vor jedem Store-Build erhöht. Schritte: [store/checkliste.md](store/checkliste.md).

**Lukis Rechner**
- Nichts löschen, was man nicht selbst angelegt hat. Der Platz ist knapp, vor großen Builds
  prüfen.

## Sprache und Gestaltung

- Mit Luki auf Deutsch, per Du, kurz und ohne Fachwörter. Texte in App, Panel und Karte
  ebenfalls. Commits auf Englisch, Dokumente auf Deutsch (Ausnahme: `README.md`).
- Hell, warm, ruhig, flach. Keine Schatten, keine Emojis, kein Neon. Schrift Geist, Zahlen und
  kleine Beschriftungen Geist Mono, ein einziger Akzent (Blau aus dem Hans-Bild). Die Werte
  stehen in `mobile/src/lib/theme.ts`, neue Farben nur dort.
- Jeder Knopf zeigt sofort, dass etwas passiert. Fehler stehen in Klartext dort, wo sie
  entstehen, und sagen, was zu tun ist.
- Vor größeren Entwürfen zwei bis vier Varianten zeigen, Luki wählt.
