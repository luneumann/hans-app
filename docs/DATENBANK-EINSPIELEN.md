# Datenbank für mehrere Haushalte einspielen

Alles im Supabase-Dashboard unter **SQL Editor**, Dateien aus `supabase/migrations/`
jeweils komplett einfügen und ausführen. Bricht eine ab, ist nichts passiert: nicht
weitermachen, Fehlermeldung in den Chat kopieren.

## 1. Bestandsprüfung

`supabase/bestandspruefung.sql` ausführen. Sie liest nur. Das Ergebnis in den Chat
kopieren und **auf das OK warten**: Die Migrationen setzen voraus, dass die alten
Tabellen so aussehen wie erwartet.

## 2. Sicherung

Docker Desktop starten. Die Adresse steht im Dashboard unter **Connect → Session pooler**,
das Datenbank-Passwort darin einsetzen. Im Terminal, die Eingabe bleibt unsichtbar:

```bash
read -s "HANS_DB?Adresse: "; export HANS_DB; mkdir -p ~/Hans-Sicherung
```

```bash
npx supabase db dump --db-url "$HANS_DB" --schema hans,public -f ~/Hans-Sicherung/schema.sql
```

```bash
npx supabase db dump --db-url "$HANS_DB" --schema hans,public --data-only --use-copy -f ~/Hans-Sicherung/daten.sql
```

Beide Dateien müssen gefüllt sein, `daten.sql` mehrere Megabyte groß. Sie gehören nicht ins Repo.

## 3. Migrationen 1 bis 3

1. `20261211000100_haushalte_schema.sql`
2. `20261211000200_haushalte_funktionen.sql`
3. `20261211000300_umzug_haushalt1.sql`

## 4. Umzug

Eigene Anmelde-Adresse einsetzen:

```sql
select hans.adopt_legacy_home('DEINE-ADRESSE');
```

Danach die Historie kopieren. Das kann bei vielen Daten etwas dauern:

```sql
select hans.copy_legacy_history();
```

## 5. Migrationen 4 und 5

4. `20261211000400_alte_tabellen_sperren.sql`
5. `20261211000500_verdichtung.sql`

## 6. Prüfen

- Web-Dashboard öffnen: Werte wie vorher, nach 5 Minuten neue.
- E-Ink-Bild: aktualisiert sich, Vogelzahl ist da.
- Neue Werte kommen auch in der neuen Tabelle an:

```sql
select d.room_name, max(m.measured_at) as zuletzt
from hans.household_devices d left join hans.measurements m on m.device_id = d.id
group by 1;
```

Jede Zeile eines laufenden Sparrows darf höchstens 10 Minuten alt sein.

## 7. Verdichtung, frühestens ein paar Tage später

**Nicht umkehrbar.** Vorher Schritt 2 wiederholen, in einen neuen Ordner. Trockenlauf:

```sql
select * from hans.compact_measurements();
```

Zeigt je Tabelle die Zeilen vorher und nachher. Passt das, einmal im Ernst:

```sql
select * from hans.compact_measurements(false);
```

Dann unter **Database → Extensions** `pg_cron` einschalten und
`20261211000600_verdichtung_zeitplan.sql` einspielen. Ab dann läuft sie jede Nacht.

## 8. Annahmestelle, erst mit den neuen Sparrows

Schema `hans` muss unter **Settings → API → Exposed schemas** stehen. Im Terminal:

```bash
npx supabase login
```

```bash
npx supabase functions deploy device --use-api --project-ref PROJEKT-KENNUNG
```

## 9. Sparrow-Anmeldung

Braucht nur die Migrationen 1 bis 5, Schritt 7 darf offen bleiben.
`20261211000700_sparrow_anmeldung.sql` einspielen, dann prüfen:

```sql
select has_function_privilege('authenticated', f, 'execute') as app,
       has_function_privilege('anon', f, 'execute') as anonym
from (values ('hans.register_sparrow(uuid,uuid,text,text,text,boolean)')) v(f);
```

Richtig ist `app` = true und `anonym` = false. Damit die App die Funktion erreicht, muss
`hans` unter **Settings → API → Exposed schemas** stehen (wie in Schritt 8).

## 10. Displays je Haushalt

Braucht die Migrationen 1 bis 5 und 7, Schritt 7 (Verdichtung) darf offen bleiben.
**Vor** dem Ausrollen des neuen Servers einspielen, sonst zeigt das Panel einen Fehler.

1. `20261214000800_displays.sql` einspielen. Das bisherige Panel (Flur) wird dabei das
   erste Display des eigenen Haushalts, mit Layout 2 (dem bisherigen Bild). Es meldet sich
   weiter mit dem alten `EPAPER_TOKEN`, der in Vercel bleibt, bis das Panel die neue
   Firmware hat.
2. Wetterort setzen. Der Server kennt keinen Ort mehr, ohne diesen Schritt fehlt auf dem
   Panel das Wetter. Ortsname und Koordinaten einsetzen (Dezimalgrad, Punkt statt Komma):

```sql
update hans.household_settings
   set weather_place = 'ORT', weather_lat = BREITE, weather_lon = LÄNGE, updated_at = now()
 where household_id = (select household_id from hans.legacy_home);
```

3. Prüfen:

```sql
select has_function_privilege('authenticated', 'hans.set_display(uuid,smallint,uuid[])', 'execute') as app,
       has_function_privilege('anon', 'hans.display_hello(text,smallint,boolean)', 'execute') as anonym,
       (select layout from hans.display_settings s join hans.legacy_sparrows l on l.device_id = s.device_id
         where l.sparrow_id = 'hallway') as layout_panel,
       (select weather_place is not null and weather_lat is not null from hans.household_settings
         where household_id = (select household_id from hans.legacy_home)) as wetterort;
```

Richtig ist `app` = true, `anonym` = false, `layout_panel` = 2 und `wetterort` = true.
Danach den Server ausrollen und das Panel einmal aufwecken: Es zeigt das bisherige Bild,
jetzt auf Deutsch.

## Rückweg

Dateien gleichen Namens aus `supabase/rollback/`, in **umgekehrter** Reihenfolge, nur für
die eingespielten Migrationen. Die alten Tabellen bleiben dabei erhalten. Die neuen Tabellen
werden mit Migration 3 und 1 gelöscht, samt Haushalten von Freunden. Verdichtete Einzelwerte
kommen nur aus der Sicherung zurück.

Nach dem Rückweg von Migration 7 bleiben angemeldete Sparrows erhalten und melden weiter. Bei
doppelten Namen hängt er allen bis auf einen den Anfang der Geräte-ID an, weil Namen dann wieder
eindeutig sein müssen (z. B. „Sparrow A3F2 1b9d6bcd“).

## Tests

```bash
cd supabase/tests && npm install && npm test
```

Startet ein echtes Postgres auf dem Mac und räumt es danach weg, ohne Docker.
