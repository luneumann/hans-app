-- Hans: Bereich „Pflanzen“ (docs/PFLANZEN.md). Pflanzen, Logbuch, Gießtage, Empfänger für
-- Mitteilungen, Mengengrenze der Bestimmung, privater Speicher für Fotos.
-- Einspielen nach 20261211000200. Unabhängig von allen späteren Migrationen.
-- Legt nur Neues an. Zeitplan und Versand der Erinnerung kommen mit einer eigenen Migration.
-- Rückweg: supabase/rollback/20261228001300_pflanzen.sql
--
-- Anders als bei Geräten darf hier jedes Mitglied alles: anlegen, ändern, eintragen, löschen.
-- Gelesen wird über Zeilenrechte, geschrieben nur über Funktionen. Anonym geht nichts.
-- Wochentage überall nach ISO: 1 = Montag bis 7 = Sonntag.

begin;

do $$
begin
  if to_regprocedure('hans.clean_name(text)') is null then
    raise exception 'Zuerst 20261211000200_haushalte_funktionen.sql einspielen';
  end if;
  if to_regclass('hans.plants') is not null then
    raise exception 'Migration 13 ist schon eingespielt, es wurde nichts geändert';
  end if;
  -- Ohne Zeilenrechte wären die Regeln für den Speicher wirkungslos
  if not coalesce((select relrowsecurity from pg_class where oid = to_regclass('storage.objects')), false) then
    raise exception 'storage.objects fehlt oder hat keine Zeilenrechte, es wurde nichts geändert';
  end if;
  -- Die Fotogrenze zählt an den Zeilenrechten vorbei. Ohne dieses Recht zählte sie still immer null.
  if not (select rolsuper or rolbypassrls from pg_roles where rolname = current_user) then
    raise exception 'Bitte als Rolle postgres ausführen (SQL Editor), es wurde nichts geändert';
  end if;
end;
$$;

-- Tabellen ----------------------------------------------------------------------------------
create table hans.plants (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references hans.households on delete cascade,
  name          text not null check (char_length(name) between 1 and 40),
  species       text check (char_length(species) between 1 and 80),        -- deutsch
  species_latin text check (char_length(species_latin) between 1 and 80),  -- botanisch
  room          text check (char_length(room) between 1 and 40),
  place         text check (char_length(place) between 1 and 80),
  water_days    smallint not null check (water_days between 1 and 60),
  care          jsonb check (jsonb_typeof(care) = 'object' and char_length(care::text) <= 8000),  -- Steckbrief
  photo         text check (char_length(photo) <= 200),   -- Pfad im Speicher hans-pflanzen
  remind        boolean not null default true,
  created_by    uuid references auth.users on delete set null,
  created_at    timestamptz not null default now()
);
create index plants_household on hans.plants (household_id);
create index plants_created_by on hans.plants (created_by);

create table hans.plant_log (
  id        uuid primary key default gen_random_uuid(),
  plant_id  uuid not null references hans.plants on delete cascade,
  kind      text not null check (kind in ('watered', 'treated', 'note')),
  logged_at timestamptz not null default now(),
  user_id   uuid references auth.users on delete set null,   -- leer: ehemaliges Mitglied
  note      text check (char_length(note) between 1 and 500),
  photo     text check (char_length(photo) <= 200),
  check (kind <> 'note' or note is not null or photo is not null)
);
create index plant_log_plant on hans.plant_log (plant_id, kind, logged_at desc);
create index plant_log_user on hans.plant_log (user_id);

-- Jeder Haushalt hat genau eine Zeile, die Vorgaben stehen nur hier
create table hans.plant_settings (
  household_id uuid primary key references hans.households on delete cascade,
  main_day     smallint not null default 7 check (main_day between 1 and 7),
  second_day   smallint default 3 check (second_day between 1 and 7),   -- leer: nur der Haupttag
  remind_hour  smallint not null default 10 check (remind_hour between 0 and 23),
  updated_at   timestamptz not null default now(),
  check (second_day is null or second_day <> main_day)
);

-- Empfänger für Mitteilungen, nicht nur für Pflanzen. Lesen darf nur die Service-Rolle.
create table hans.push_devices (
  token      text primary key check (token ~ '^Expo(nent)?PushToken\[[^][[:space:]]{1,200}\]$'),
  user_id    uuid not null references auth.users on delete cascade,
  platform   text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default clock_timestamp()
);
create index push_devices_user on hans.push_devices (user_id);

create table hans.plant_reminders (
  household_id uuid not null references hans.households on delete cascade,
  day          date not null,
  sent_at      timestamptz not null default now(),
  primary key (household_id, day)
);

-- Ein gelöschtes Konto nimmt seine Zählung nicht mit, sonst ließe sich die Monatsgrenze mit
-- immer neuen Konten umgehen. Übrig bleibt nur der Zeitpunkt, ohne Person.
create table hans.plant_identify_uses (
  id      bigint generated always as identity primary key,
  user_id uuid references auth.users on delete set null,
  used_at timestamptz not null default now()
);
create index plant_identify_uses_time on hans.plant_identify_uses (used_at);
create index plant_identify_uses_user on hans.plant_identify_uses (user_id);

-- Gießtage je Haushalt, für vorhandene und neue -----------------------------------------------
create function hans.household_plant_settings() returns trigger
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  insert into plant_settings (household_id) values (new.id) on conflict do nothing;
  return null;
end;
$$;
create trigger household_plant_settings after insert on hans.households
  for each row execute function hans.household_plant_settings();
insert into hans.plant_settings (household_id) select id from hans.households;

-- Austreten, Entfernen, Konto löschen ----------------------------------------------------------
-- Die Einträge bleiben, aber ohne Person. Ging der Letzte, ist der Haushalt samt Pflanzen weg.
-- Der Empfänger für Mitteilungen verschwindet mit dem letzten Haushalt der Person.
create function hans.member_gone_plants() returns trigger
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  -- Wartet auf laufende Einträge (require_member hält dieselbe Zeile)
  perform 1 from households where id = old.household_id for update;
  if found then
    update plant_log set user_id = null
     where user_id = old.user_id and plant_id in (select id from plants where household_id = old.household_id);
    update plants set created_by = null where created_by = old.user_id and household_id = old.household_id;
  end if;
  delete from push_devices where user_id = old.user_id
     and not exists (select 1 from household_members where user_id = old.user_id);
  return null;
end;
$$;
create trigger member_gone_plants after delete on hans.household_members
  for each row execute function hans.member_gone_plants();

-- Helfer ------------------------------------------------------------------------------------
create function hans.my_plants() returns setof uuid
language sql stable security definer set search_path = hans, pg_temp as $$
  select id from plants where household_id in (select my_households());
$$;

-- Erst die Sperre, dann nachsehen: So hinterlässt ein gleichzeitiger Austritt keinen Eintrag mit
-- dem Namen von jemandem, der nicht mehr dazugehört.
create function hans.require_member(h uuid) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  perform 1 from households where id = h for key share;
  if not exists (select 1 from household_members where household_id = h and user_id = auth.uid()) then
    raise exception 'kein Zugriff' using errcode = '42501';
  end if;
end;
$$;

-- Leer wird null, zu lang wird abgelehnt
create function hans.clean_text(s text, max int) returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  t text := nullif(btrim(s, E' \t\r\n'), '');
begin
  if char_length(t) > max then
    raise exception 'Text ist zu lang (höchstens % Zeichen)', max using errcode = '22023';
  end if;
  return t;
end;
$$;

-- <haushalt>/<pflanze>/<uuid>.jpg, das Vorschaubild daneben als <uuid>_klein.jpg
create function hans.is_plant_file(path text) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(path ~ '^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/){2}[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(_klein)?\.jpg$', false);
$$;

-- In der Datenbank steht nur der Pfad des großen Bildes, und nur im Ordner der eigenen Pflanze
create function hans.clean_photo(path text, household uuid, plant uuid) returns text
language plpgsql immutable set search_path = hans, pg_temp as $$
begin
  if path is not null and not (is_plant_file(path) and path !~ '_klein\.jpg$'
      and starts_with(path, household || '/' || plant || '/')) then
    raise exception 'Das Foto gehört nicht zu dieser Pflanze' using errcode = '22023';
  end if;
  return path;
end;
$$;

-- Angaben aus der App auf eine Zeile anwenden. Nur genannte Felder ändern sich.
create function hans.apply_plant(p hans.plants, details jsonb) returns hans.plants
language plpgsql stable set search_path = hans, pg_temp as $$
declare
  bad text;
begin
  if jsonb_typeof(details) is distinct from 'object' then
    raise exception 'Angaben fehlen' using errcode = '22023';
  end if;
  select k into bad from jsonb_object_keys(details) k
   where k not in ('name', 'species', 'species_latin', 'room', 'place', 'water_days', 'care', 'photo', 'remind')
   limit 1;
  if found then
    raise exception 'Unbekannte Angabe: %', left(bad, 40) using errcode = '22023';
  end if;
  p := jsonb_populate_record(p, details);
  p.name          := clean_name(p.name);
  p.species       := clean_text(p.species, 80);
  p.species_latin := clean_text(p.species_latin, 80);
  p.room          := clean_text(p.room, 40);
  p.place         := clean_text(p.place, 80);
  p.photo         := clean_photo(p.photo, p.household_id, p.id);
  p.remind        := coalesce(p.remind, true);
  if p.water_days is null or p.water_days not between 1 and 60 then
    raise exception 'Der Gießrhythmus muss zwischen 1 und 60 Tagen liegen' using errcode = '22023';
  end if;
  if jsonb_typeof(p.care) = 'null' then
    p.care := null;
  end if;
  if jsonb_typeof(p.care) <> 'object' or char_length(p.care::text) > 8000 then
    raise exception 'Der Steckbrief ist ungültig oder zu lang' using errcode = '22023';
  end if;
  return p;
end;
$$;

-- Nächster Gießtag ----------------------------------------------------------------------------
-- Die Regel steht nur hier (docs/PFLANZEN.md, Gießtage). Bis 4 Tage Rhythmus gelten beide Tage,
-- sonst nur der Haupttag. Ist der zweite Tag leer, gilt für alle nur der Haupttag. Es gilt der erlaubte Tag nach dem letzten Gießen, der „zuletzt +
-- Rhythmus“ am nächsten liegt, bei Gleichstand der spätere. Nie gegossen: der erste erlaubte Tag
-- ab dem Anlegen, dieser eingeschlossen. Das Ergebnis hängt nicht von heute ab: Ein verpasster
-- Tag bleibt stehen und liegt dann in der Vergangenheit, bis jemand gießt.
create function hans.plant_next_day(watered_at timestamptz, created_at timestamptz,
  water_days int, main_day int, second_day int) returns date
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select s.start + i
    from (select (coalesce(watered_at, created_at) at time zone 'Europe/Berlin')::date as start) s,
         generate_series(case when watered_at is null then 0 else 1 end, water_days + 7) i
   where extract(isodow from s.start + i) = main_day
      or (second_day is not null and water_days <= 4 and extract(isodow from s.start + i) = second_day)
   order by case when watered_at is null then i else abs(i - water_days) end, i desc
   limit 1;
$$;

-- Übersicht mit letztem Gießen und nächstem Gießtag. due: heute dran oder überfällig.
create view hans.plant_overview with (security_invoker = true) as
  select p.id, p.household_id, p.name, p.species, p.species_latin, p.room, p.place, p.water_days,
         p.care, p.photo, p.remind, p.created_by, p.created_at,
         w.logged_at as last_watered_at, w.user_id as last_watered_by,
         n.day as next_day, n.day <= (now() at time zone 'Europe/Berlin')::date as due
    from hans.plants p
    join hans.plant_settings s on s.household_id = p.household_id
    left join lateral (select l.logged_at, l.user_id from hans.plant_log l
                        where l.plant_id = p.id and l.kind = 'watered'
                        order by l.logged_at desc limit 1) w on true
    cross join lateral (select hans.plant_next_day(w.logged_at, p.created_at, p.water_days,
                          s.main_day, s.second_day) as day) n;

-- Pflanzen ----------------------------------------------------------------------------------
-- details: name und water_days Pflicht, dazu species, species_latin, room, place, care, photo,
-- remind. Die App darf die ID selbst erzeugen, dann kann sie das Foto vorher hochladen und nach
-- einem Netzfehler gefahrlos wiederholen: Gibt es die Pflanze im Haushalt schon, bleibt sie, wie sie ist.
create function hans.add_plant(household uuid, details jsonb, plant uuid default null) returns uuid
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  p plants;
begin
  perform require_member(household);
  -- Zählen und Anlegen nacheinander, sonst hält die Obergrenze gleichzeitigen Aufrufen nicht stand
  perform 1 from households where id = household for no key update;
  select * into p from plants where id = add_plant.plant;
  if found then
    if p.household_id <> household then
      raise exception 'kein Zugriff' using errcode = '42501';
    end if;
    return p.id;
  end if;
  if (select count(*) from plants where household_id = household) >= 200 then
    raise exception 'Höchstens 200 Pflanzen je Haushalt' using errcode = '22023';
  end if;
  p.id := coalesce(add_plant.plant, gen_random_uuid());
  p.household_id := household;
  p := apply_plant(p, details);
  p.created_by := auth.uid();
  p.created_at := now();
  insert into plants values (p.*);
  return p.id;
end;
$$;

-- Nur genannte Felder ändern sich, null leert ein freiwilliges Feld
create function hans.update_plant(plant uuid, details jsonb) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  p plants;
begin
  perform require_member((select household_id from plants where id = plant));
  select * into p from plants where id = plant for no key update;
  if not found then
    raise exception 'kein Zugriff' using errcode = '42501';
  end if;
  p := apply_plant(p, details);
  update plants set name = p.name, species = p.species, species_latin = p.species_latin, room = p.room,
         place = p.place, water_days = p.water_days, care = p.care, photo = p.photo, remind = p.remind
   where id = plant;
end;
$$;

-- Löscht auch das Logbuch. Die Fotos räumt später plants-cron weg.
create function hans.remove_plant(plant uuid) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  perform require_member((select household_id from plants where id = plant));
  delete from plants where id = plant;
end;
$$;

-- Logbuch ------------------------------------------------------------------------------------
-- Ein Eintrag je Pflanze, alle oder keiner. Alle Pflanzen aus demselben Haushalt, ein Foto nur bei
-- genau einer Pflanze. Antwort: die IDs der Einträge, für undo_log.
create function hans.log_plants(plant_ids uuid[], kind text, note text default null, photo text default null)
returns uuid[]
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  ids  uuid[] := array(select distinct i from unnest(plant_ids) i order by i);
  homes uuid[];
  txt  text := clean_text(log_plants.note, 500);
  res  uuid[];
begin
  if cardinality(ids) not between 1 and 200 then
    raise exception 'Keine oder zu viele Pflanzen gewählt' using errcode = '22023';
  end if;
  select array_agg(distinct p.household_id) into homes from plants p where p.id = any (ids);
  if cardinality(homes) is distinct from 1 then
    raise exception 'kein Zugriff' using errcode = '42501';
  end if;
  perform require_member(homes[1]);
  perform 1 from plants p where p.id = any (ids) order by p.id for key share;
  if (select count(*) from plants p where p.id = any (ids)) <> cardinality(ids) then
    raise exception 'kein Zugriff' using errcode = '42501';
  end if;
  if log_plants.kind is null or log_plants.kind not in ('watered', 'treated', 'note') then
    raise exception 'Unbekannte Art von Eintrag' using errcode = '22023';
  end if;
  if log_plants.photo is not null then
    if cardinality(ids) > 1 then
      raise exception 'Ein Foto geht nur bei einer einzelnen Pflanze' using errcode = '22023';
    end if;
    perform clean_photo(log_plants.photo, homes[1], ids[1]);
  end if;
  if log_plants.kind = 'note' and txt is null and log_plants.photo is null then
    raise exception 'Notiz oder Foto fehlt' using errcode = '22023';
  end if;
  with neu as (
    insert into plant_log (plant_id, kind, user_id, note, photo)
    select i, log_plants.kind, auth.uid(), txt, log_plants.photo from unnest(ids) i
    returning id)
  select array_agg(id) into res from neu;
  return res;
end;
$$;

-- Notiz oder Foto nachreichen, ändern oder mit null leeren. Nur genannte Felder ändern sich.
-- Anders als beim Löschen nur für den eigenen Eintrag, sonst stünden fremde Worte unter dem Namen.
-- Zeitpunkt, Art, Person und Pflanze bleiben, „Rückgängig“ findet den Eintrag also weiter.
create function hans.update_log(entry uuid, details jsonb) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  home uuid;
  l    plant_log;
  bad  text;
begin
  select p.household_id into home from plant_log x join plants p on p.id = x.plant_id where x.id = entry;
  perform require_member(home);
  select * into l from plant_log x where x.id = entry and x.user_id = auth.uid() for no key update;
  if not found then
    raise exception 'kein Zugriff' using errcode = '42501';
  end if;
  if jsonb_typeof(details) is distinct from 'object' then
    raise exception 'Angaben fehlen' using errcode = '22023';
  end if;
  select k into bad from jsonb_object_keys(details) k where k not in ('note', 'photo') limit 1;
  if found then
    raise exception 'Unbekannte Angabe: %', left(bad, 40) using errcode = '22023';
  end if;
  l := jsonb_populate_record(l, details);
  l.note  := clean_text(l.note, 500);
  l.photo := clean_photo(l.photo, home, l.plant_id);
  if l.kind = 'note' and l.note is null and l.photo is null then
    raise exception 'Notiz oder Foto fehlt' using errcode = '22023';
  end if;
  update plant_log x set note = l.note, photo = l.photo where x.id = entry;
end;
$$;

-- Antwort: wie viele Einträge weg sind. Fremde und schon gelöschte zählen nicht und sind nicht
-- zu unterscheiden, ein zweites Mal zurücknehmen schadet nicht.
create function hans.undo_log(log_ids uuid[]) returns int
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  n int;
begin
  delete from plant_log where id = any (log_ids) and plant_id in (select my_plants());
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Einstellungen, Name, Mitteilungen ------------------------------------------------------------
-- second_day leer: Es gibt nur den Haupttag
create function hans.set_plant_settings(household uuid, main_day int, second_day int, remind_hour int)
returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  perform require_member(household);
  if main_day is null or main_day not between 1 and 7
     or remind_hour is null or remind_hour not between 0 and 23
     or (second_day is not null and (second_day not between 1 and 7 or second_day = main_day)) then
    raise exception 'Einen oder zwei verschiedene Gießtage und eine Stunde von 0 bis 23 wählen' using errcode = '22023';
  end if;
  update plant_settings s set main_day = set_plant_settings.main_day, second_day = set_plant_settings.second_day,
         remind_hour = set_plant_settings.remind_hour, updated_at = now()
   where s.household_id = household;
end;
$$;

-- Eigener Name für die anderen im Haushalt, auch für den Besitzer
create function hans.set_my_name(household uuid, name text) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  update household_members m set name = clean_name(set_my_name.name)
   where m.household_id = household and m.user_id = auth.uid();
  if not found then
    raise exception 'kein Zugriff' using errcode = '42501';
  end if;
end;
$$;

-- Meldet sich am selben Handy jemand anderes an, gehört der Empfänger danach dieser Person.
-- Je Person bleiben die zehn jüngsten.
create function hans.register_push(token text, platform text) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'nicht angemeldet' using errcode = '42501';
  end if;
  insert into push_devices as d (token, user_id, platform)
  values (register_push.token, auth.uid(), register_push.platform)
  on conflict on constraint push_devices_pkey do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = excluded.updated_at;
  delete from push_devices d where d.user_id = auth.uid() and d.token not in
    (select x.token from push_devices x where x.user_id = auth.uid() order by x.updated_at desc limit 10);
end;
$$;

create function hans.unregister_push(token text) returns void
language sql security definer set search_path = hans, pg_temp as $$
  delete from push_devices d where d.token = unregister_push.token and d.user_id = auth.uid();
$$;

-- Mengengrenze der Bestimmung --------------------------------------------------------------------
-- Nur für die Edge Function „plants-identify“ (Service-Rolle), VOR dem Aufruf der KI. Zählt und
-- prüft in einem Schritt. status: ok | user_limit (20 je Person und Tag) | total_limit (300 je
-- Monat für alle). Nur ok wird gezählt. Tag und Monat nach dem Kalender in Europe/Berlin.
create function hans.take_identify_use(person uuid) returns jsonb
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  today date := (now() at time zone 'Europe/Berlin')::date;
  day_start   timestamptz := today::timestamp at time zone 'Europe/Berlin';
  month_start timestamptz := date_trunc('month', today::timestamp) at time zone 'Europe/Berlin';
begin
  if person is null then
    raise exception 'Person fehlt' using errcode = '22023';
  end if;
  -- Einer nach dem anderen, auch über verschiedene Personen hinweg
  lock table plant_identify_uses in share row exclusive mode;
  -- Nie etwas aus dem laufenden Monat löschen, der im Oktober eine Stunde länger als 31 Tage ist
  delete from plant_identify_uses where used_at < least(month_start, now() - interval '31 days');
  if (select count(*) from plant_identify_uses where user_id = person and used_at >= day_start) >= 20 then
    return jsonb_build_object('status', 'user_limit');
  end if;
  if (select count(*) from plant_identify_uses where used_at >= month_start) >= 300 then
    return jsonb_build_object('status', 'total_limit');
  end if;
  insert into plant_identify_uses (user_id) values (person);
  return jsonb_build_object('status', 'ok');
end;
$$;

-- Fotogrenze ---------------------------------------------------------------------------------------
-- Höchstens 300 Fotos je Haushalt. Großes Bild und Vorschaubild zählen zusammen als eins, damit
-- passt zu einem angenommenen Bild immer auch das zweite. Dateien ohne Pflanze zählen mit, bis
-- plants-cron sie wegräumt. Trigger statt Regel: Supabase prüft Regeln in einem Probelauf, den es
-- zurückrollt, und schreibt danach an ihnen vorbei. Gleichzeitige Uploads kämen so durch.
-- NACH dem Einfügen, damit Fremde an den Regeln scheitern und nichts über den Haushalt erfahren.
-- Die App erkennt die volle Grenze am Text „hans_photo_limit“, 42501 reicht der Speicher durch.
create function hans.plant_photo_limit() returns trigger
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  home text := split_part(new.name, '/', 1);
begin
  perform pg_advisory_xact_lock(hashtextextended('hans.plant_photo_limit:' || home, 0));
  -- '0' ist das Zeichen nach '/': alles im Ordner des Haushalts, der Index bleibt nutzbar
  if (select count(distinct replace(o.name, '_klein.jpg', '.jpg')) from storage.objects o
       where o.bucket_id = new.bucket_id
         and o.name collate "C" >= home || '/' and o.name collate "C" < home || '0') > 300 then
    raise exception 'hans_photo_limit: Höchstens 300 Fotos je Haushalt' using errcode = '42501';
  end if;
  return null;
end;
$$;

-- Rechte und RLS ----------------------------------------------------------------------------------
do $$
declare
  t text;
  f regprocedure;
begin
  foreach t in array array['plants', 'plant_log', 'plant_settings', 'push_devices', 'plant_reminders', 'plant_identify_uses']
  loop
    execute format('alter table hans.%I enable row level security', t);
    execute format('revoke all on hans.%I from public, anon, authenticated', t);
    execute format('grant all on hans.%I to service_role', t);
  end loop;
  for f in
    select p.oid::regprocedure from pg_proc p
     where p.pronamespace = 'hans'::regnamespace and p.proname in (
      'household_plant_settings', 'member_gone_plants', 'my_plants', 'require_member', 'clean_text',
      'is_plant_file', 'clean_photo', 'apply_plant', 'plant_next_day', 'add_plant', 'update_plant', 'remove_plant',
      'log_plants', 'update_log', 'undo_log', 'set_plant_settings', 'set_my_name', 'register_push', 'unregister_push',
      'take_identify_use', 'plant_photo_limit')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;
revoke all on hans.plant_overview from public, anon, authenticated, service_role;

grant select on hans.plants, hans.plant_log, hans.plant_settings, hans.plant_overview to authenticated;
grant select on hans.plant_overview to service_role;
grant execute on function
  hans.my_plants(), hans.is_plant_file(text), hans.add_plant(uuid, jsonb, uuid), hans.update_plant(uuid, jsonb),
  hans.remove_plant(uuid), hans.log_plants(uuid[], text, text, text),
  hans.update_log(uuid, jsonb), hans.undo_log(uuid[]),
  hans.set_plant_settings(uuid, int, int, int), hans.set_my_name(uuid, text),
  hans.register_push(text, text), hans.unregister_push(text)
to authenticated;
grant execute on function hans.plant_next_day(timestamptz, timestamptz, int, int, int) to authenticated, service_role;
grant execute on function hans.take_identify_use(uuid) to service_role;

create policy plants_read on hans.plants for select to authenticated
  using (household_id in (select hans.my_households()));
create policy plant_log_read on hans.plant_log for select to authenticated
  using (plant_id in (select hans.my_plants()));
create policy plant_settings_read on hans.plant_settings for select to authenticated
  using (household_id in (select hans.my_households()));

-- Speicher für Fotos ---------------------------------------------------------------------------
-- Privat, nur JPEG, höchstens 1 MB. Regeln gelten nur für diesen Speicher und nur im Ordner des
-- eigenen Haushalts. Ohne Regel zum Ändern: Dateien werden nie überschrieben, ein neues Foto
-- bekommt einen neuen Namen. hans-firmware bleibt ohne Regel und damit zu.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hans-pflanzen', 'hans-pflanzen', false, 1048576, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create trigger hans_pflanzen_limit after insert on storage.objects
  for each row when (new.bucket_id = 'hans-pflanzen') execute function hans.plant_photo_limit();

create policy hans_pflanzen_read on storage.objects for select to authenticated
  using (bucket_id = 'hans-pflanzen' and hans.is_plant_file(name)
    and split_part(name, '/', 1) in (select h::text from hans.my_households() h));
create policy hans_pflanzen_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'hans-pflanzen' and hans.is_plant_file(name)
    and split_part(name, '/', 1) in (select h::text from hans.my_households() h));
create policy hans_pflanzen_delete on storage.objects for delete to authenticated
  using (bucket_id = 'hans-pflanzen' and hans.is_plant_file(name)
    and split_part(name, '/', 1) in (select h::text from hans.my_households() h));

notify pgrst, 'reload schema';

commit;
