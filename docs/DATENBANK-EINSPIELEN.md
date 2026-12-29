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
npx supabase db dump --db-url "$HANS_DB" --data-only --use-copy -f ~/Hans-Sicherung/daten.sql
```

Beide Dateien müssen gefüllt sein, `daten.sql` mehrere Megabyte groß. Sie gehören nicht ins Repo.

`daten.sql` läuft bewusst ohne `--schema`, damit die Konten (Schema `auth`) mitkommen. Ohne sie
lassen sich Haushalte nicht zurückspielen. Die Pflanzenfotos liegen im Speicher und sind in keiner
der beiden Dateien.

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

- App öffnen: Werte wie vorher, nach 5 Minuten neue.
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

## 10. Firmware-Updates

Braucht Schritt 9, Schritt 7 darf offen bleiben. Migration 8 ist unabhängig davon.
`20261214000900_firmware_updates.sql` einspielen. Sie legt den privaten Bucket
`hans-firmware` an und setzt alle Geräte in Haushalten, in denen ein Admin Mitglied ist,
auf den Kanal `luki`, alle übrigen auf `stable`. Dann prüfen:

```sql
select (select public from storage.buckets where id = 'hans-firmware') as bucket_oeffentlich,
       has_table_privilege('authenticated', 'hans.firmware_releases', 'select') as releases_lesbar,
       has_function_privilege('service_role', 'hans.device_report(uuid,text,jsonb)', 'execute') as annahme,
       (select string_agg(channel || ': ' || n, ', ' order by channel)
          from (select channel, count(*) n from hans.household_devices group by 1) k) as kanaele;
```

Richtig ist `bucket_oeffentlich` = false, `releases_lesbar` = false, `annahme` = true. Unter
`kanaele` stehen Lukis Geräte bei `luki`. Fehlt ein eigenes Gerät dort, in der App angemeldet
als Admin oder hier:

```sql
update hans.household_devices set channel = 'luki' where id = 'GERAETE-ID';
```

Danach beide Functions neu ausrollen und den Release-Token anlegen, wie in
[UPDATES.md](UPDATES.md) unter „Release-Token“ beschrieben:

```bash
npx supabase functions deploy device --use-api --project-ref PROJEKT-KENNUNG
```

```bash
npx supabase functions deploy release --use-api --project-ref PROJEKT-KENNUNG
```

Rückweg: Der Bucket bleibt stehen, er lässt sich nur unter **Storage** im Dashboard löschen.

## 11. Displays je Haushalt

Braucht die Migrationen 1 bis 5 und 7. Schritt 7 (Verdichtung) darf offen bleiben, und
ob Schritt 10 vorher oder nachher kommt, ist egal.
**Vor** dem Ausrollen des neuen Servers einspielen, sonst zeigt das Panel einen Fehler.

1. `20261214000800_displays.sql` einspielen. Das bisherige Panel (Flur) wird dabei das
   erste Display des eigenen Haushalts, mit Layout 2 (dem bisherigen Bild). Es meldet sich
   weiter mit dem alten `EPAPER_TOKEN`, der in Vercel bleibt, bis das Panel die neue
   Firmware hat. Versehentlich ein zweites Mal ausgeführt, bricht die Datei mit
   „Migration 8 ist schon eingespielt“ ab und ändert nichts.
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

## 12. Neue Panel-Firmware

Braucht die Schritte 10 und 11. Vor dem ersten Panel mit neuer Firmware. Das bisherige Panel und
alle Sparrows laufen dabei unverändert weiter.

1. `20261215001000_panel_firmware.sql` einspielen. Fehlt Migration 8 oder 9, oder läuft die Datei ein
   zweites Mal, bricht sie mit einer klaren Meldung ab und ändert nichts. Dann prüfen:

```sql
select has_function_privilege('service_role', 'hans.display_report(text,jsonb)', 'execute') as meldung,
       has_function_privilege('anon', 'hans.display_report(text,jsonb)', 'execute')
         or has_function_privilege('authenticated', 'hans.takeover_legacy_display(text)', 'execute') as offen,
       (select file_size_limit from storage.buckets where id = 'hans-firmware') as groesse;
```

Richtig ist `meldung` = true, `offen` = false und `groesse` = 4194304.

2. Danach, nicht vorher, beide Functions neu ausrollen:

```bash
npx supabase functions deploy device --use-api --project-ref PROJEKT-KENNUNG
```

```bash
npx supabase functions deploy release --use-api --project-ref PROJEKT-KENNUNG
```

3. Weiter mit dem Panel selbst:
   [README der Panel-Firmware](../firmware/hans_display/README.md#lukis-bisheriges-panel-umstellen).

## 13. Entfernen alter Geräte sperren

Braucht nur Migration 2, alles andere ist egal. App und Geräte laufen auch ohne diesen Schritt: Die
App warnt dann vor dem Entfernen, statt es zu sperren.

`20261216001100_entfernen_sperren.sql` einspielen. Ein zweites Mal ausgeführt, bricht die Datei mit
„Migration 11 ist schon eingespielt“ ab und ändert nichts. Dann prüfen:

```sql
select has_column_privilege('authenticated', 'hans.household_devices', 'removable', 'select') as app,
       has_column_privilege('authenticated', 'hans.household_devices', 'secret_hash', 'select') as schluessel_lesbar,
       pg_get_functiondef('hans.remove_device(uuid)'::regprocedure) like '%alte Firmware%' as server_sperrt,
       (select string_agg(coalesce(room_name, label), ', ' order by room_name)
          from hans.household_devices where not removable) as gesperrt;
```

Richtig ist `app` = true, `schluessel_lesbar` = false und `server_sperrt` = true. Unter `gesperrt`
stehen nur die alten Sparrows und, solange es nicht umgestellt ist, das bisherige Panel.

Die Sperre gilt nur für „Entfernen“. Tritt der Letzte aus dem Haushalt aus oder löscht sein Konto,
verlieren auch diese Geräte Haushalt und Verlauf.

## 14. Alten Sparrow umstellen, Verlauf mitnehmen

Der neue Sparrow ist ein eigenes Board und kommt als neues Gerät in die App. Der alte Eintrag bleibt
daneben stehen und lässt sich dort nicht entfernen. Hier wandert sein Verlauf zum neuen Sparrow,
danach verschwindet er (Luki, 16. Dezember).

**Einmal vorbereiten.** Braucht die Schritte 10 und 11, Schritt 7 darf offen bleiben.
`20261216001200_alten_sparrow_uebernehmen.sql` einspielen. Das ändert noch keine Daten. Ein zweites
Mal ausgeführt, bricht die Datei mit „Migration 12 ist schon eingespielt“ ab. Dann prüfen:

```sql
select to_regprocedure('hans.takeover_legacy_sparrow(text)') is not null as da,
       has_function_privilege('anon', 'hans.takeover_legacy_sparrow(text)', 'execute')
         or has_function_privilege('authenticated', 'hans.takeover_legacy_sparrow(text)', 'execute') as offen,
       (select string_agg(d.room_name, ', ' order by d.room_name)
          from hans.legacy_sparrows l join hans.household_devices d on d.id = l.device_id
         where d.kind = 'sparrow') as alte_sparrows;
```

Richtig ist `da` = true und `offen` = false. Unter `alte_sparrows` stehen die noch nicht umgestellten.

**Je Sparrow:**

1. Neuen Sparrow in der App einrichten, im selben Haushalt und mit **demselben Raumnamen** wie der
   alte. Gibt es einen Raumnamen doppelt, vorher in der App ändern.
2. Alten Sparrow ausstecken und 30 Minuten warten. Der neue muss in der Zeit Werte liefern.
3. Im SQL Editor ausführen, Raumname anpassen:

```sql
select hans.takeover_legacy_sparrow('Balkon');
```

Richtig ist z. B. `ok: Balkon hat den alten Verlauf, 8640 Messungen und 0 Stundenwerte`. Kommt eine
Fehlermeldung, hat sich nichts geändert, sie nennt den Grund.

- **Nicht umkehrbar.** Den alten Sparrow danach nicht wieder einstecken: Seine Werte kämen nicht mehr
  in der App an.
- Liefen beide nebeneinander, gilt für diese Zeit der neue. Alte Werte füllen nur seine Lücken.
- Zeigt ein Panel den alten Raum, zeigt es danach den neuen in derselben Spalte.
- Der Update-Kanal (`luki`) zieht mit um.
- Ob der Raum draußen ist, bestimmt die Angabe beim neuen Sparrow.

## 15. Pflanzen

Braucht nur die Migrationen 1 und 2, alles andere ist egal. App, Sparrows und Panel laufen unverändert
weiter: Es kommt nur Neues dazu, der Bereich erscheint erst mit einer App, die ihn kennt.

`20261228001300_pflanzen.sql` einspielen. Ein zweites Mal ausgeführt, bricht die Datei mit
„Migration 13 ist schon eingespielt“ ab und ändert nichts. Dann prüfen:

```sql
select has_function_privilege('authenticated', 'hans.add_plant(uuid,jsonb,uuid)', 'execute') as app,
       has_function_privilege('anon', 'hans.add_plant(uuid,jsonb,uuid)', 'execute')
         or has_table_privilege('anon', 'hans.plant_overview', 'select')
         or has_table_privilege('authenticated', 'hans.plants', 'insert')
         or has_table_privilege('authenticated', 'hans.push_devices', 'select')
         or has_function_privilege('authenticated', 'hans.take_identify_use(uuid)', 'execute') as offen,
       (select not public and file_size_limit = 1048576 and allowed_mime_types = array['image/jpeg']
          from storage.buckets where id = 'hans-pflanzen') as speicher_privat,
       (select count(*) from hans.households) = (select count(*) from hans.plant_settings) as giesstage,
       hans.plant_next_day('2027-01-07 12:00+01', now(), 7, 7, 3) = '2027-01-17'
         and hans.plant_next_day('2027-01-03 12:00+01', now(), 4, 7, null) = '2027-01-10' as regel,
       exists (select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid join pg_roles r on r.oid = p.proowner
                where t.tgrelid = 'storage.objects'::regclass and t.tgname = 'hans_pflanzen_limit'
                  and t.tgenabled <> 'D' and p.prosecdef and (r.rolbypassrls or r.rolsuper)) as fotogrenze,
       (select string_agg(policyname, ', ' order by policyname) from pg_policies
         where schemaname = 'storage' and tablename = 'objects') as speicher_regeln;
```

Richtig ist `offen` = false und `app`, `speicher_privat`, `giesstage`, `regel` und `fotogrenze` = true. Unter
`speicher_regeln` stehen genau `hans_pflanzen_delete, hans_pflanzen_insert, hans_pflanzen_read`. Steht dort
noch etwas, die Zeile in den Chat kopieren: Eine fremde Regel könnte auch diese Fotos öffnen.

Rückweg: Er löscht alle Pflanzen und Logbücher. Der Speicher `hans-pflanzen` bleibt samt Fotos stehen, ist
dann aber für alle gesperrt. Löschen lässt er sich nur unter **Storage** im Dashboard.

## 16. Gieß-Erinnerungen und Aufräumen der Fotos

Braucht Schritt 15. Ab hier verschickt Hans echte Mitteilungen, sobald jemand in der App „Auf diesem Handy“
einschaltet, und löscht täglich Fotos, zu denen es keine Pflanze mehr gibt. Die Reihenfolge ist wichtig: Der
Zeitplan läuft los, sobald die Migration eingespielt ist.

1. Unter **Database → Extensions** `pg_cron` und `pg_net` einschalten. Schritt 7 (Verdichtung) beginnt davon nicht.
2. Im SQL Editor zwei Werte in den Vault legen. Das Geheimnis würfelt die Datenbank selbst, es erscheint
   nirgends. Projekt-Kennung einsetzen, ohne Schrägstrich am Ende. Nur einmal ausführen:

```sql
select vault.create_secret('https://PROJEKT-KENNUNG.supabase.co', 'hans_project_url');
select vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hans_plants_cron_secret');
```

3. Den Prüfwert dazu anzeigen (64 Zeichen). Er verrät das Geheimnis nicht:

```sql
select encode(sha256(convert_to(decrypted_secret, 'UTF8')), 'hex') as pruefwert
from vault.decrypted_secrets where name = 'hans_plants_cron_secret';
```

   Unter **Edge Functions → Secrets** als `HANS_PLANTS_CRON_SHA256` eintragen.

4. Function ausrollen:

```bash
npx supabase functions deploy plants-cron --use-api --project-ref PROJEKT-KENNUNG
```

5. `20261228001400_pflanzen_erinnerung.sql` einspielen. Fehlt etwas aus 1 oder 2, oder läuft die Datei ein zweites
   Mal, bricht sie mit einer klaren Meldung ab und ändert nichts. Dann prüfen:

```sql
select (select count(*) from cron.job where jobname in ('hans-pflanzen-erinnerung', 'hans-pflanzen-fotos')) as zeitplan,
       has_function_privilege('service_role', 'hans.take_plant_reminders(timestamptz)', 'execute') as annahme,
       has_function_privilege('authenticated', 'hans.take_plant_reminders(timestamptz)', 'execute')
         or has_function_privilege('anon', 'hans.orphan_plant_photos(int)', 'execute')
         or has_function_privilege('service_role', 'hans.call_plants_cron(text)', 'execute')
         or has_table_privilege('authenticated', 'hans.push_tickets', 'select') as offen,
       (select count(*) from vault.decrypted_secrets
         where name in ('hans_project_url', 'hans_plants_cron_secret')) = 2 as vault;
```

Richtig ist `zeitplan` = 2, `annahme` = true, `offen` = false und `vault` = true.

6. Einen Lauf von Hand anstoßen. Er verschickt nur dann etwas, wenn gerade wirklich eine Erinnerung ansteht:

```sql
select hans.call_plants_cron('reminders');
```

   Nach einer halben Minute die Antwort ansehen:

```sql
select status_code, content, error_msg from net._http_response order by created desc limit 1;
```

   Richtig ist `status_code` = 200. Bei 401 stimmt der Prüfwert aus 3 nicht, bei 503 fehlt er, bei 404 ist
   die Function nicht ausgerollt, bei 500 den Inhalt in den Chat kopieren.

7. Dasselbe mit `'photos'` statt `'reminders'`. Unter `found` steht, wie viele Dateien verwaist waren, unter `removed`,
   wie viele gelöscht sind. Gelöschte Fotos kommen nicht zurück. Vorher nachsehen geht so:

```sql
select hans.orphan_plant_photos(500);
```

Ausbleibende Läufe zeigt **Integrations → Cron → History**. Rückweg: Er stoppt beides, Pflanzen und Empfänger bleiben.
Die Werte im Vault bleiben auch und werden beim nächsten Mal wieder benutzt.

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
