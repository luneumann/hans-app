# Pflanzentest

Vergleicht Haiku 5.5, Sonnet 5.6 und Opus 5.6 an eigenen Pflanzenfotos, mit genau der Anfrage, die später die App
stellt. Fotos und Ergebnisse bleiben auf dem Rechner und kommen nicht ins Repo.

## 1. Fotos

Etwa 20 normale Handyfotos (JPEG oder HEIC) in den Ordner `tools/pflanzentest/fotos/` legen, daneben eine `liste.csv`.
Vorlage: [liste.beispiel.csv](liste.beispiel.csv). Eine Zeile je Foto:

```text
monstera.jpg;Monstera deliciosa;7-10
```

- **Botanischer Name**, nicht der deutsche. Nur die Gattung (`Phalaenopsis`) geht auch, dann zählt nur die Gattung.
- Gelten mehrere Namen, mit `|` trennen.
- Der **Gießabstand** in Tagen ist freiwillig. Ohne ihn steht der Wert nur in der Einzelliste und wird nicht gezählt.

## 2. Trockenlauf

Node ab Version 24. Kostet nichts, verschickt nichts, braucht keinen Zugang. Prüft Liste und Fotos und schätzt die Kosten.

```bash
cd tools/pflanzentest && npm install && npm start
```

## 3. Zugang

Einmal nötig ist ein Konto in der [Claude Console](https://platform.claude.com) mit Guthaben, der kleinste Kauf sind 5 $.
Max, Ultra und Team enthalten monatliches API-Guthaben, das man abrufen muss. Dort auch ein Ausgabenlimit setzen.
Dann einer der beiden Wege, nie über einen Chat:

- **Anmelden im Browser**, ohne Schlüssel: `ant auth login`
  ([Programm `ant` einrichten](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)).
- **Schlüssel**: in der Console anlegen und in die Datei `tools/pflanzentest/.env` schreiben, als
  `ANTHROPIC_API_KEY=…`. Die Datei ist von Git ausgeschlossen.

## 4. Echter Lauf

Kostet bei 20 Fotos und allen drei Modellen geschätzt 1,20 bis 2,20 $. Zeigt die Schätzung und fragt vorher nach.

```bash
npm start -- --echt
```

Bricht ab, sobald 5 $ gemessen sind (`--max-dollar 3` ändert das). Weniger Modelle: `--modelle haiku,sonnet`.
Die Tabelle erscheint am Ende und liegt mit allen Einzelheiten unter `ergebnisse/`.

„Reicht“ heißt: Art unter den ersten drei bei 16 von 20 Fotos. Das günstigste Modell, das reicht, kommt als `MODEL` in
[`identify.ts`](../../supabase/functions/plants-identify/identify.ts).

## Tests

`npm test`, ohne Netz. Prüft auch die Edge Function.
