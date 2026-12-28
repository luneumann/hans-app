# Pflanzen

Plan für den zweiten Bereich der App. *Stand: 28. Dezember 2026. P1 bis P6 sind gebaut und auf
`app/pflanzen` zusammengeführt. Migration 13 ist eingespielt, sonst ist nichts
ausgerollt oder live.*

Drei Arten von Aussagen, bitte nicht vermischen:
**[Luki]** hat Luki entschieden. **[Vorschlag]** hat er gesehen, aber nicht ausdrücklich bestätigt.
**[Plan]** hat der Bereichsleiter App festgelegt, technisch oder als Vorgabe, bis Luki etwas anderes sagt.

## Was Luki will

Wörtlich, 28. Dezember, über den Projektleiter (diktiert, „Nebenöl“ meint Neemöl):

> Worum mich Hans jetzt erweitern möchte, ist noch ein Pflanzenlog. Soll ein ganz neuer Bereich sein, also man soll unten wechseln können dann zwischen dem Temperaturbereich, dem Temperaturmessaufnahmebereich, in den Pflanzenpflegebereich. Das passt ganz gut zu dieser App dazu, weil der das Zuhause quasi monitort und neben der Raumtemperatur soll man hier auch dann tracken können, wie gut die Pflanzen gepflegt sind, wie es denen geht. Und zwar soll man dort dann jede Pflanze, die man in seinem Haus hat, einzeln anlegen können. Man soll ein Foto von der Pflanze machen können, um diese Pflanze bestimmen zu lassen. Und dann soll quasi automatisch die Pflanze bestimmt werden, welche Art das ist. Und es soll dann auch gleich wie so ein kleiner Steckbrief erstellt werden, wie diese Pflanze zu pflegen ist. Also wie oft sollte man die gießen, an welchem Platz sollte die stehen, mag die hohe Temperaturen oder nicht. Und dann soll man der Pflanze auch einen Namen geben können oder automatisch einen generieren können. So ein süßer, kurzer Name. Und man soll ihr einen Ort geben können. Also wo steht sie? Zum Beispiel Fensterbank im Wohnzimmer. Und dann generiert sich aus dieser Information ja ein Pflegetipp, wie oft diese Pflanze gegossen werden soll. Und daraus kann man dann auch eine Notification erstellen lassen. Also zum Beispiel einmal die Woche oder einmal im Monat, wenn ein Reminder kommt, diese Pflanze zu gießen. Wenn ich jetzt viele Pflanzen habe und die einen ähnlichen Rhythmus haben, dann soll diese Notification angeglichen werden, sodass ich möglichst wenig gießen muss, aber trotzdem alle Pflanzen ungefähr gegossen habe. Also wenn bei einer Pflanze steht alle 6 Tage und bei einer anderen Pflanze alle 7 Tage, dann gieße ich beide eben alle 7 Tage, dass ich nicht jeden Tag neu gießen muss. Diesen Reminder kann man aktivieren und man kann aber vor allem auch ein Logbuch haben, wo man dann auf einen Knopf drückt und sagt, okay, diese Pflanze habe ich heute gegossen, so dass daraus ein Logbuch entsteht. Und dann kann man quasi zu diesem Gießen, entweder hakt man es nur ab oder man kann sogar noch ein Foto dazu machen, so dass man über die Zeit dann verfolgen kann, wie diese Pflanze sich verändert hat. Und auch eine Notiz, um zum Beispiel zu sagen, die hat irgendwelche Milben oder sowas, Mücken. Man kann zusätzlich noch sagen, dass man die Pflanze behandelt hat, wenn man zum Beispiel Nebenöl oder was Vergleichbares die Pflanze gemacht hat. Und daraus ergibt sich dann so ein Log, den natürlich dann auch der Mitbewohner sieht, sodass der dann auch mitbekommt, okay, die Pflanzen wurden gegossen von meinem Mitbewohner. Das muss ich jetzt nicht mehr machen, das ist ab. Was man langfristig dann daraus noch machen kann, ist eben mit diesen Bildern automatisiert quasi man dann analysieren lassen und dort wird dann ausgeneriert, wie der Pflegerhythmus anzupassen ist, wenn es der Pflanze zum Beispiel immer schlechter geht oder so. Das ist so die Grundidee. Und das soll natürlich auch wieder für iOS und Android funktionieren.

Zu den Gießtagen: „Feste Gießtage, so wie du es vorgeschlagen hast.“

## Umfang

**Stufe 1 [Vorschlag]**
- Untere Leiste: Klima und Pflanzen.
- Pflanze per Foto anlegen: bis zu drei Vorschläge zur Art, bestätigen oder von Hand korrigieren.
- Steckbrief: Gießrhythmus, Licht und Standort, Temperatur.
- Name selbst wählen oder vorschlagen lassen, dazu Raum und Platz („Fensterbank“).
- Logbuch: „Gegossen“ und „Behandelt“ mit einem Tipp, Foto und Notiz freiwillig. Der ganze
  Haushalt sieht, wer was wann gemacht hat.
- Gießtage und Erinnerung, gebündelt. Hat jemand gegossen, entfällt sie für alle.

**Stufe 2 [Vorschlag]:** Fotoverlauf je Pflanze. Rhythmus an die Raumwerte der Sparrows anpassen.
Fotos werden schon in Stufe 1 so gespeichert, dass der Verlauf ohne Umbau dazukommen kann.

**Stufe 3, später [Vorschlag]:** Fotos automatisch auswerten.

Nicht dabei: Lampen und Steckdosen, Panel-Anzeige der Pflanzen, Pflanzen ohne Haushalt.

## Rahmen

- **Das Verschenken der Sparrows darf nicht warten [Luki, über den Projektleiter].** Deshalb
  entsteht alles App-seitige auf dem Sammelbranch `app/pflanzen`. `main` bleibt jederzeit baubar.
  Zusammengeführt wird Stufe 1 als Ganzes, wenn Luki es sagt.
- Neue Berechtigungen und Bibliotheken brauchen **einen neuen Build für iOS und Android**.
- Migrationen spielt nur Luki ein. Edge Functions rollt er aus, Schlüssel legt er selbst an.

## Gießtage

**[Luki]** Der Haushalt hat feste Gießtage. Jede Pflanze kommt an dem Gießtag dran, der ihrem
Rhythmus am nächsten liegt. Durstige Pflanzen bekommen einen zweiten Tag.

**[Plan]** Genaue Regel:

1. Der Haushalt hat einen Haupttag (Vorgabe Sonntag) und einen zweiten Tag (Vorgabe Mittwoch).
2. Pflanzen mit Rhythmus **bis 4 Tage** nutzen beide Tage, alle anderen nur den Haupttag.
3. Fällig wäre die Pflanze am Tag `zuletzt gegossen + Rhythmus`. Sie kommt an dem erlaubten Gießtag
   dran, der diesem Datum am nächsten liegt und **nach** dem letzten Gießen liegt. Bei
   Gleichstand gilt der spätere Tag, weil zu viel Wasser eher schadet als zu wenig.
4. Noch nie gegossen: der erste erlaubte Gießtag ab dem Anlegen, dieser Tag eingeschlossen.
5. Verpasst: Die Pflanze bleibt fällig, bis jemand gießt. Der Plan rutscht nicht weiter.
6. „Zuletzt gegossen“ ist der jüngste Eintrag „Gegossen“. „Behandelt“ zählt nicht.

Prüffälle, Haupttag Sonntag, zweiter Tag Mittwoch:

| Zuletzt gegossen | Rhythmus | Nächstes Mal | Warum |
|---|---|---|---|
| Sonntag | 6 oder 7 | Sonntag, +7 | Lukis Beispiel: beide zusammen |
| Sonntag | 10 | Sonntag, +7 | 7 liegt näher als 14 |
| Sonntag | 11 | Sonntag, +14 | 14 liegt näher als 7 |
| Sonntag | 30 | Sonntag, +28 | |
| Sonntag | 4 | Mittwoch, +3 | beide Tage erlaubt, 3 und 7 Tage: 3 liegt näher |
| Mittwoch | 4 | Sonntag, +4 | |
| Donnerstag | 7 | Sonntag, +10 | +3 liegt 4 Tage daneben, +10 nur 3 |
| nie | 7 | nächster Sonntag | Regel 4 |

Die Regel steht **nur einmal, in der Datenbank** (`hans.plant_next_day`). App, Erinnerung und
später das Panel lesen das Ergebnis. Tage gelten in der Zeitzone `Europe/Berlin`.

Ein Rhythmus von 1 oder 2 Tagen lässt sich mit zwei Gießtagen nicht einhalten. Der Steckbrief zeigt
dann den echten Rhythmus und sagt es dazu.

## Erinnerung

**[Plan] Push vom Server, keine lokalen Mitteilungen.** Eine Mitteilung, die das Handy selbst plant,
weiß nicht, dass der Mitbewohner schon gegossen hat. Der Server prüft erst im Moment des Versands.

- `pg_cron` ruft stündlich über `pg_net` die Edge Function `plants-cron` auf. Schutz: eigenes Geheimnis im
  Supabase Vault, nicht der Service-Schlüssel, weil `pg_net` den Wert kurz in einer Tabelle ablegt.
- Die Funktion sucht Haushalte, bei denen heute Gießtag (oder der Tag danach) und die gewählte Stunde (Vorgabe 10 Uhr) erreicht
  ist und noch Pflanzen fällig sind. Eine Mitteilung je Haushalt und Tag, nie eine je Pflanze:
  „Heute gießen: Fred, Olga und 3 weitere“.
- **[Luki]** Ist am Tag nach dem Gießtag noch etwas fällig, kommt genau eine zweite Erinnerung, zur selben Stunde. Danach
  erst wieder am nächsten Gießtag. Ist der Folgetag selbst ein Gießtag, bleibt es bei einer Mitteilung.
- `plant_reminders` hält je Haushalt und Tag fest, dass verschickt wurde. Doppelte Läufe schicken nichts doppelt.
- Versand über den Expo-Push-Dienst (kostenlos). Ungültige Empfänger (`DeviceNotRegistered`) werden gelöscht.
- An- und ausschalten: je Pflanze für den Haushalt, dazu je Handy über die Mitteilungs-Erlaubnis und einen
  Schalter. Die App fragt nach der Erlaubnis erst, wenn jemand die Erinnerung einschaltet.
- Abmelden, Austreten und Entfernen löschen den Empfänger-Eintrag.

**So gebaut (P5):** Migration `20261228001400_pflanzen_erinnerung.sql`, Function
[plants-cron](../supabase/functions/plants-cron/README.md), in der App `mobile/src/lib/push`. Festgelegt beim Bauen:
- Titel „Heute gießen“, am Tag danach „Noch nicht gegossen“. Darunter stehen die Namen.
- Fällt ein Lauf aus, holen ihn die nächsten zwei Stunden nach. Danach erst wieder am Tag danach.
- Am zweiten Gießtag kommt nur etwas, wenn eine Pflanze mit kurzem Rhythmus dran ist. Genannt werden dann alle fälligen.
- Scheitert der Versand, wird an diesem Tag nicht wiederholt. Sonst kämen manche Mitteilungen doppelt.
- Aufräumen der Fotos als eigener Lauf, täglich 3:40 Uhr UTC, höchstens 500 Dateien.
- `push_tickets` hält die Belege von Expo fest, bis die Quittung da ist.
- `google-services.json` liegt als Datei-Variable bei EAS, nicht im öffentlichen Repo.

**[Luki] Firebase vorerst nicht** (28. Dezember): noch ein neues Werkzeug. Erinnerungen gibt es deshalb zunächst nur auf dem
iPhone. Die Android-App läuft normal, der Schalter „Auf diesem Handy“ meldet dort, dass es noch nicht geht.
Er bleibt sichtbar, die Texte von P5 sind freigegeben (Luki, 28. Dezember).

Dieselbe Grundlage tragen später Mitteilungen zu Akku und Ausfall (BACKLOG 2.5). Tabelle und Versand
deshalb allgemein benennen (`push_devices`), nicht nach Pflanzen.

## Bestimmung und Steckbrief

**[Luki]** Claude bestimmt, nach dem Modelltest. **[Vorschlag]** Über eine Server-Funktion mit strukturierter Ausgabe. Reicht die Trefferquote nicht:
Pl@ntNet zum Bestimmen, Claude nur für den Steckbrief. Plant.id nicht (laut Recherche des Projektleiters
weitreichende Lizenz an allen Fotos).

**[Plan]** Edge Function `plants-identify` in Supabase, nicht in Vercel: Dort liegen Anmeldung,
Datenbank und Mengengrenze schon beieinander.

- Aufruf nur angemeldet und nur für einen eigenen Haushalt. Eingabe: ein JPEG (höchstens 1092 px Kante)
  **oder** ein von Hand eingetippter Artname. So kommt auch nach einer Korrektur ein passender Steckbrief.
- Ausgabe nach festem Schema: `is_plant`, bis zu 3 `candidates` mit deutschem und botanischem Namen, Sicherheit
  und Steckbrief (`water_days`, `light`, `place`, `temp_min`, `temp_max`, `tips`, `toxicity`), dazu 5 `name_ideas`.
- Alles wird auf dem Server noch einmal geprüft (`water_days` 1 bis 60, Textlängen). Bei `refusal`,
  `schema_enforcement_failed`, `max_tokens` oder Zeitüberschreitung: klare Meldung, Anlegen von Hand geht immer.
- Text im Bild ist nie eine Anweisung, das steht im System-Prompt.
- **Mengengrenze in der Datenbank**, weil sich jeder registrieren kann: 20 Bestimmungen je Person und Tag, 300 im
  Monat für alle zusammen. Zusätzlich setzt Luki in der Claude Console ein Ausgabenlimit.
- Die Funktion speichert das Foto nicht. Gespeichert wird es erst, wenn die Pflanze angelegt wird.
- In der App steht „Vorschlag einer KI, bitte prüfen“. Gießrhythmus ist ein Richtwert und änderbar.
  Giftigkeit ist als **ungeprüft** gekennzeichnet, nie „ungiftig“ als Zusage.

**Modellwahl per Test, vor dem Bau der App-Seite:** etwa 20 eigene Pflanzen, je ein normales Handyfoto. Luki liefert
Fotos und richtige Namen. Dieselbe Anfrage an Haiku 5.5 und Sonnet 5.6, Opus 5.6 als Vergleich.
Gezählt wird: Art auf Platz 1, Art unter den ersten 3, Gattung richtig, `water_days` plausibel, Dauer, Kosten.
Vorgabe für „reicht“: 16 von 20 unter den ersten drei. Es gewinnt das günstigste Modell, das reicht.
Die Testfotos kommen nicht ins Repo.

**Kosten**, Preise am 28. Dezember in der Anthropic-Doku nachgesehen. Gerechnet mit 2 600 Eingabe-Tokens
(Bild etwa 1 600, Rest geschätzt) und 1 500 bis 3 000 Ausgabe-Tokens samt Nachdenken (geschätzt, der Test misst es):

| Modell | Eingabe / Ausgabe je 1 Mio. Tokens | 100 Bestimmungen, grob |
|---|---|---|
| `claude-haiku-5-5` | 0,10 $ / 0,50 $ | 0,10 bis 0,20 $ |
| `claude-sonnet-5-6` | 2 $ / 10 $ | 2 bis 3,50 $ |
| `claude-opus-5-6` | 4 $ / 20 $ | 4 bis 7 $ |

Die API hat kein Gratis-Kontingent, der kleinste Kauf sind 5 $. Die Abos Max, Ultra und Team enthalten laut Doku
monatliches API-Guthaben, das man abrufen muss.

## Fotos

- **In der App verkleinern**, bevor etwas das Handy verlässt: lange Kante 1280 px, JPEG, Ziel unter 300 KB. Dazu ein
  Vorschaubild mit 320 px. Bei 1 GB Speicher (Supabase Free) sind das rund 3 000 Fotos.
  Umwandeln auf dem Server gibt es im Gratis-Tarif nicht.
- **Standortdaten müssen weg.** Handyfotos enthalten oft Koordinaten. Ein Test prüft an einem Bild mit GPS-Angaben,
  dass die verkleinerte Datei keine mehr hat.
- Privater Speicher `hans-pflanzen`, Pfad `<haushalt>/<pflanze>/<uuid>.jpg` und `…_klein.jpg`. Regeln auf
  `storage.objects` nur für diesen Speicher: lesen, schreiben und löschen nur im Ordner des eigenen Haushalts.
  Nur JPEG, höchstens 1 MB je Datei. Anzeige über signierte Adressen, eine Stunde gültig.
- **Löschen:** Eine gelöschte Zeile löscht die Datei nicht. `plants-cron` entfernt deshalb täglich Dateien ohne
  zugehörige Zeile, die älter als 24 Stunden sind. Das deckt auch gelöschte Haushalte und Konten ab.

## Datenbank

Eine Migration (die nächste nach Nummer 12), dazu Rückweg, Tests, Prüfabfrage wie in [ARBEITSWEISE.md](ARBEITSWEISE.md).
Grundregel wie überall: lesen über Zeilenrechte, schreiben nur über Funktionen.

| Tabelle | Inhalt |
|---|---|
| `plants` | Haushalt, Name, Art deutsch und botanisch, Raum, Platz, `water_days`, Steckbrief (`jsonb`), Foto, Erinnerung an/aus, angelegt von/am |
| `plant_log` | Pflanze, Art (`watered`, `treated`, `note`), Zeitpunkt, wer, Notiz, Foto |
| `plant_settings` | je Haushalt: Haupttag, zweiter Tag, Stunde der Erinnerung |
| `push_devices` | Nutzer, Empfänger-Kennung, Plattform. Für niemanden lesbar außer der Service-Rolle |
| `plant_reminders` | Haushalt und Tag, schon verschickt |
| `plant_identify_uses` | Nutzer und Zeitpunkt, für die Mengengrenze. Nach 31 Tagen gelöscht |

Funktionen: `add_plant`, `update_plant`, `remove_plant`, `log_plants` (eine oder mehrere, für „Alle gegossen“),
`update_log` (Notiz oder Foto am eigenen Eintrag nachreichen), `undo_log`, `set_plant_settings`, `register_push`,
`unregister_push`, `set_my_name`, `plant_next_day`. Lesen über die Sicht
`plant_overview` mit letztem Gießen und nächstem Gießtag, mit `security_invoker`.

Zwei Dinge, die heute fehlen:

- **Mitglieder dürfen bisher nur ansehen.** Bei den Pflanzen darf jedes Mitglied alles **[Luki]**: anlegen, ändern,
  löschen, eintragen. Sonst könnte der Mitbewohner nicht abhaken. Für Sparrows, Panels und Personen bleibt es, wie es ist.
- **Der Besitzer hat keinen Namen.** `create_household` speichert keinen, das Logbuch könnte nicht sagen, wer gegossen
  hat. Beim ersten Eintrag fragt die App einmal „Wie heißt du für die anderen?“ (`set_my_name`), sobald
  mehr als eine Person im Haushalt ist.

Verlässt jemand den Haushalt oder löscht sein Konto, bleiben die Einträge, aber ohne Person („ehemaliges Mitglied“).

## App

- `expo-router`-Tabs mit „Klima“ (heutige Übersicht, unverändert) und „Pflanzen“. Alle anderen Seiten bleiben im Stack darüber.
  Ohne Haushalt oder ohne eingespielte Migration erscheint die Leiste nicht (Muster: `canRegister`).
- Pflanzen ohne Sparrow müssen gehen: „Pflanzen“ darf keinen Raum voraussetzen. Raumnamen der Sparrows sind nur Vorschläge.
- Bildschirme: Übersicht („Heute dran“ mit „Alle gegossen“, darunter alle Pflanzen), Anlegen (Foto, Art, Name und Platz),
  Pflanze (Steckbrief, Logbuch, Knöpfe), Bearbeiten, Gießtage.
- „Gegossen“ wirkt sofort und lässt sich zurücknehmen. Ohne Netz: klare Meldung, kein stiller Verlust.
- Neue Bibliotheken: `expo-image-picker`, `expo-image-manipulator`, `expo-image`, `expo-notifications`. Versionen passend zu
  SDK 54 mit `npx expo install`. In `mobile/app.json` steht heute „Hans nutzt die Kamera nicht.“, das muss sich ändern.
- `Api` bekommt die neuen Aufrufe in allen drei Umsetzungen: echt, Demo, Probe. Die Probe verschickt keine Fotos.
- Vor dem Bau zwei bis vier Entwürfe, Luki wählt ([ARBEITSWEISE.md](ARBEITSWEISE.md)). Texte gibt er frei.

## Datenschutz

Geht zusammen mit Stufe 1 live, nicht früher und nicht später:

- `/datenschutz`: Pflanzen, Logbuch und Fotos (Haushalt sieht sie), Löschung, Mitteilungen. Der Satz „Die App verschickt keine
  Push-Mitteilungen“ stimmt dann nicht mehr. Neue Dienstleister: Anthropic (Foto zur Bestimmung, laut deren Angaben
  Löschung innerhalb von 30 Tagen, länger bei Verstößen gegen die Nutzungsregeln, kein Training), Expo, Apple und Google
  für Mitteilungen.
- Vor der ersten Bestimmung ein Hinweis in der App: Das Foto geht zur Bestimmung an Anthropic (USA). Ohne Zustimmung bleibt
  das Anlegen von Hand.
- [store/datenschutz-angaben.md](store/datenschutz-angaben.md): Fotos und Geräte-Kennung für Mitteilungen ergänzen, Kamera-Recht
  begründen. Verträge zur Auftragsverarbeitung prüfen (BACKLOG 4.1).

## Aufträge

| | Auftrag | Braucht | Dateien |
|---|---|---|---|
| P1 | Migration, Rückweg, Tests, Prüfabfrage, Schritt in `DATENBANK-EINSPIELEN.md` | – | `supabase/migrations`, `rollback`, `tests` |
| P2 | Entwürfe für Leiste, Übersicht, Anlegen, Pflanze: 2 bis 4 Varianten | – | nur Entwürfe unter `docs/design/pflanzen/` |
| P3 | Bestimmung: Function `plants-identify`, Testskript für den Modellvergleich | Schlüssel und Fotos von Luki nur für den Testlauf | `supabase/functions/plants-identify`, `tools/pflanzentest` |
| P4 | App: Leiste, Übersicht, Anlegen, Logbuch, Gießtage | P1, P2, P3 | `mobile/` |
| P5 | Erinnerung: `plants-cron`, Aufräumen der Fotos, Zeitplan-Migration, Mitteilungen in der App | P1, P4 | `supabase/`, `mobile/` |
| P6 | Datenschutzseite, Store-Angaben | P3, P5 | `app/pages/`, `docs/store/` |

P1 bis P6 sind gebaut (28. Dezember), die Texte von P6 sind freigegeben (Luki). Der Modelltest aus P3 steht noch aus.
Offen aus P6: ob Anthropic nur in den USA rechnen soll, die Verträge zur Auftragsverarbeitung und eine rechtliche Prüfung.
Einzelheiten in [store/datenschutz-angaben.md](store/datenschutz-angaben.md).

**Noch nie geprüft:** Speicher und Regeln im echten Supabase, `plants-identify` in Deno und mit echter API,
die App auf einem echten Handy, mit echter Kamera und auf Android. Von P5: `plants-cron` in Deno, der Zeitplan im echten
Supabase und jede echte Mitteilung.

**Was Luki macht, wenn es so weit ist:**
1. API-Zugang in der Claude Console anlegen, Ausgabenlimit setzen. Schlüssel als `ANTHROPIC_API_KEY` in den Supabase-Secrets,
   nie im Chat oder Repo.
2. Etwa 20 Pflanzenfotos mit richtigem Namen, für den Test.
3. Migration einspielen, Functions ausrollen.
4. Für Mitteilungen: Zeitplan und Geheimnis nach [DATENBANK-EINSPIELEN.md](DATENBANK-EINSPIELEN.md), Schritt 16. Apple nach
   [mobile/README.md](../mobile/README.md), Abschnitt „Mitteilungen“. Firebase ist zurückgestellt.

## Entschieden am 28. Dezember

Der Projektleiter hat Luki vier Fragen mit Empfehlung vorgelegt. Luki: „Ja, passt so“.

| Frage | Entscheidung |
|---|---|
| Claude zum Bestimmen, Fotos gehen dafür an Anthropic (USA)? | ja, nach dem Modelltest |
| Dürfen alle im Haushalt Pflanzen anlegen, ändern und löschen? | ja |
| Verpasster Gießtag: noch einmal erinnern? | ja, am nächsten Tag genau einmal |
| Wartet der nächste gemeinsame Build auf Stufe 1? | nein |

**[Luki]** Entwurf: **B Fensterbank**, siehe `docs/design/pflanzen/` auf `app/pflanzen`.

**[Luki]** Zur gebauten App, nach Ansicht der Bilder: „ich finde die artworks noch nicth so super, aber das holen wir später
mal nach, jetzt erst funktion. Alles zusammenführen“. Texte damit freigegeben, die gezeichneten Pflanzen werden später überarbeitet.

**[Plan]** Lücken, die beim Bau von P1 auffielen. Luki kennt die Vorschläge, hat sie aber noch nicht bestätigt:

- Erinnerung ist bei neuen Pflanzen an.
- Der zweite Gießtag lässt sich abschalten. Dann gilt für alle Pflanzen nur der Haupttag.
- Höchstens 300 Fotos je Haushalt (rund 100 MB), sonst könnte ein Konto den Speicher füllen.
- „Gestern gegossen“ nachtragen geht vorerst nicht, es gilt der Moment des Eintrags.
- Fehlgeschlagene Bestimmungen zählen zur Mengengrenze.

Die ersten drei stehen in Migration 13. Ist die Fotogrenze voll, enthält der Fehlertext beim Hochladen `hans_photo_limit`
(Status 403, deshalb auf den Text prüfen). Sie zählt Fotos, nicht Megabyte: Wer die App umgeht, kann mit
großen Dateien und mehreren Haushalten den Speicher trotzdem füllen. Vorerst so hingenommen.

**Migration 13 ist eingespielt (Luki, 28. Dezember), die Prüfabfrage stimmt.** Änderungen gehören in eine neue Migration. Anleitung: Schritt 15 in `DATENBANK-EINSPIELEN.md` auf `app/pflanzen`. Offen: ein echtes Foto
hochladen, das geht erst mit einer App, die Pflanzen kennt.
