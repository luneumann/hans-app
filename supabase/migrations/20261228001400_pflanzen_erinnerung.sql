-- Hans: Gieß-Erinnerungen und Aufräumen der Pflanzenfotos (docs/PFLANZEN.md, „Erinnerung“ und „Fotos“).
-- Einspielen nach 20261228001300. Ab hier läuft der Zeitplan. Vorher müssen die Edge Function „plants-cron“
-- ausgerollt und zwei Werte im Vault hinterlegt sein, Reihenfolge: docs/DATENBANK-EINSPIELEN.md, Schritt 16.
-- Rückweg: supabase/rollback/20261228001400_pflanzen_erinnerung.sql
--
-- Die Datenbank entscheidet, wer woran erinnert wird und welche Fotos niemandem gehören. Verschickt und
-- gelöscht wird in der Edge Function, die alles hier nur mit der Service-Rolle erreicht.

begin;

do $$
declare
  url    text;
  secret text;
begin
  if to_regclass('hans.plant_reminders') is null then
    raise exception 'Zuerst 20261228001300_pflanzen.sql einspielen';
  end if;
  if to_regclass('hans.push_tickets') is not null then
    raise exception 'Migration 14 ist schon eingespielt, es wurde nichts geändert';
  end if;
  if to_regclass('cron.job') is null then
    raise exception 'Zuerst die Erweiterung pg_cron einschalten: Dashboard → Database → Extensions';
  end if;
  if not exists (select 1 from pg_proc where pronamespace = to_regnamespace('net') and proname = 'http_post') then
    raise exception 'Zuerst die Erweiterung pg_net einschalten: Dashboard → Database → Extensions';
  end if;
  if to_regclass('vault.decrypted_secrets') is null then
    raise exception 'Der Vault fehlt: Dashboard → Database → Extensions, supabase_vault einschalten';
  end if;
  select decrypted_secret into url    from vault.decrypted_secrets where name = 'hans_project_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'hans_plants_cron_secret';
  if url is null or url !~ '^https://[^/[:space:]]+$' then
    raise exception 'Im Vault fehlt hans_project_url, oder die Adresse stimmt nicht (https://…, ohne Schrägstrich am Ende)';
  end if;
  if secret is null or char_length(secret) < 32 then
    raise exception 'Im Vault fehlt hans_plants_cron_secret, oder es ist zu kurz';
  end if;
end;
$$;

-- Quittungen --------------------------------------------------------------------------------------
-- Der Versanddienst sagt erst später, ob ein Handy noch erreichbar ist. Bis dahin steht hier, wonach zu
-- fragen ist, höchstens einen Tag. Wird der Empfänger gelöscht, verschwindet auch das.
create table hans.push_tickets (
  ticket  text primary key check (char_length(ticket) between 1 and 100),
  token   text not null references hans.push_devices on delete cascade,
  sent_at timestamptz not null
);
create index push_tickets_token on hans.push_tickets (token);
create index push_tickets_time on hans.push_tickets (sent_at);

-- Erinnerung ----------------------------------------------------------------------------------------
-- Wer bekommt jetzt eine Mitteilung? Vermerkt es im selben Schritt in plant_reminders. Zwei gleichzeitige
-- Läufe bekommen denselben Haushalt deshalb nie beide, und nach einem gescheiterten Versand kommt an diesem
-- Tag nichts mehr: lieber einmal keine Mitteilung als zwei.
--
-- Erinnert wird, wenn heute oder gestern ein Gießtag der fälligen Pflanze war. Welche Tage für sie gelten,
-- weiß nur plant_next_day: „nie gegossen, gestern angelegt“ ergibt den ersten erlaubten Tag ab gestern. So
-- zählt der zweite Tag nur für durstige Pflanzen und die Regel steht weiter nur einmal da.
-- Genannt werden dann alle fälligen Pflanzen mit Erinnerung, so wie in der App unter „Heute gießen“.
--
-- Fenster: die eingestellte Stunde und die zwei danach. Fällt ein Lauf aus, holt der nächste es nach, aber
-- nie erst spät am Abend. Ohne Empfänger wird nichts vermerkt.
-- moment ist nur für Tests. Antwort als ein Wert, weil die API lange Listen von Zeilen abschneidet:
--   {"at": …, "homes": [{"household", "names" (höchstens 3), "count", "again", "tokens"}]}
create function hans.take_plant_reminders(moment timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  here  timestamp := moment at time zone 'Europe/Berlin';
  today date := here::date;
  noon  timestamptz := (here::date + time '12:00') at time zone 'Europe/Berlin';
  before timestamptz := (here::date - 1 + time '12:00') at time zone 'Europe/Berlin';
  res   jsonb;
begin
  delete from plant_reminders where day < today - 31;
  with due as (
    select o.household_id,
           array_agg(o.name order by o.next_day, o.created_at, o.id) as names,
           bool_or(plant_next_day(null, noon, o.water_days, s.main_day, s.second_day) = today) as on_day
      from plant_overview o
      join plant_settings s on s.household_id = o.household_id
     where o.remind and o.next_day <= today
       and extract(hour from here) between s.remind_hour and s.remind_hour + 2
     group by o.household_id
    having bool_or(plant_next_day(null, before, o.water_days, s.main_day, s.second_day) <= today)
  ), ready as (
    select due.*, r.tokens
      from due
     cross join lateral (select jsonb_agg(d.token order by d.token) as tokens
                           from household_members m join push_devices d on d.user_id = m.user_id
                          where m.household_id = due.household_id) r
     where r.tokens is not null
  ), won as (
    insert into plant_reminders (household_id, day) select household_id, today from ready
    on conflict do nothing returning household_id
  )
  select jsonb_agg(jsonb_build_object('household', household_id, 'names', to_jsonb(names[1:3]),
           'count', cardinality(names), 'again', not on_day, 'tokens', tokens) order by household_id)
    into res from ready join won using (household_id);
  return jsonb_build_object('at', clock_timestamp(), 'homes', coalesce(res, '[]'));
end;
$$;

-- Nach dem Versand. accepted: {"<Quittung>": "<Empfänger>"} · gone: Empfänger, die es nicht mehr gibt ·
-- since: "at" von oben. Hat sich ein Handy seitdem neu angemeldet, bleibt es stehen.
create function hans.note_push(accepted jsonb, gone text[], since timestamptz) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  delete from push_devices where token = any (gone) and updated_at <= since;
  insert into push_tickets (ticket, token, sent_at)
  select a.key, a.value, since from jsonb_each_text(accepted) a join push_devices d on d.token = a.value
  on conflict do nothing;
end;
$$;

-- Offene Quittungen, frühestens nach 15 Minuten. Nach einem Tag gibt es sie auch beim Dienst nicht mehr.
create function hans.open_push_tickets() returns text[]
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  delete from push_tickets where sent_at < now() - interval '24 hours';
  return array(select ticket from push_tickets where sent_at < now() - interval '15 minutes' order by sent_at, ticket limit 1000);
end;
$$;

-- done: beantwortet · gone: Quittungen, laut denen es das Handy nicht mehr gibt
create function hans.settle_push_tickets(done text[], gone text[]) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  delete from push_devices d using push_tickets t
   where t.ticket = any (gone) and d.token = t.token and d.updated_at <= t.sent_at;
  delete from push_tickets where ticket = any (done);
end;
$$;

-- Fotos ohne Pflanze ------------------------------------------------------------------------------------
-- Dateien, auf die weder eine Pflanze noch ein Eintrag zeigt, älteste zuerst. Zeilen kennen nur das große
-- Bild, das Vorschaubild gehört dazu. 24 Stunden Abstand, weil die App erst die Datei hochlädt und dann die
-- Zeile anlegt. Alles mit fremdem Namen bleibt liegen.
-- row_security = off: Verdeckten Zeilenrechte je eine Pflanze, gäbe es einen Fehler statt eines
-- Fotos, das fälschlich als verwaist gilt.
create function hans.orphan_plant_photos(max_files int) returns text[]
language sql stable security definer set search_path = hans, pg_temp set row_security = off as $$
  select array(
    select o.name from storage.objects o
     where o.bucket_id = 'hans-pflanzen' and is_plant_file(o.name)
       and greatest(o.created_at, o.updated_at) < now() - interval '24 hours'
       and not exists (select 1 from plants p where p.photo = replace(o.name, '_klein.jpg', '.jpg'))
       and not exists (select 1 from plant_log l where l.photo = replace(o.name, '_klein.jpg', '.jpg'))
     order by o.created_at, o.name
     limit least(greatest(max_files, 0), 500));
$$;

-- Zeitplan ------------------------------------------------------------------------------------------------
-- Ruft die Edge Function auf. pg_net legt den Aufruf samt Geheimnis kurz in einer Tabelle ab, deshalb ein
-- eigenes Geheimnis, das nur diese Function öffnet, und nie der Service-Schlüssel.
create function hans.call_plants_cron(job text) returns bigint
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  url    text := (select decrypted_secret from vault.decrypted_secrets where name = 'hans_project_url');
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'hans_plants_cron_secret');
begin
  if url is null or secret is null then
    raise exception 'Im Vault fehlt hans_project_url oder hans_plants_cron_secret';
  end if;
  return net.http_post(
    url := url || '/functions/v1/plants-cron',
    body := jsonb_build_object('job', job),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
    timeout_milliseconds := 120000);
end;
$$;

-- Rechte ------------------------------------------------------------------------------------------------------
alter table hans.push_tickets enable row level security;
revoke all on hans.push_tickets from public, anon, authenticated, service_role;
revoke all on function hans.take_plant_reminders(timestamptz), hans.note_push(jsonb, text[], timestamptz),
  hans.open_push_tickets(), hans.settle_push_tickets(text[], text[]), hans.orphan_plant_photos(int),
  hans.call_plants_cron(text)
from public, anon, authenticated, service_role;
grant execute on function hans.take_plant_reminders(timestamptz), hans.note_push(jsonb, text[], timestamptz),
  hans.open_push_tickets(), hans.settle_push_tickets(text[], text[]), hans.orphan_plant_photos(int)
to service_role;

-- pg_cron rechnet in Weltzeit. Stündlich ist das egal, das Aufräumen läuft bei uns um 4:40 oder 5:40 Uhr
select cron.schedule('hans-pflanzen-erinnerung', '0 * * * *', $$select hans.call_plants_cron('reminders')$$);
select cron.schedule('hans-pflanzen-fotos', '40 3 * * *', $$select hans.call_plants_cron('photos')$$);

notify pgrst, 'reload schema';

commit;
