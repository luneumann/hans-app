-- Hans: Die bestehende Wohnung wird Haushalt 1.
-- Einspielen nach 20261211000200. Rückweg: supabase/rollback/20261211000300_umzug_haushalt1.sql
--
-- Diese Migration legt nur die Werkzeuge an. Den Umzug startet man danach von Hand, zwei Schritte
-- in docs/DATENBANK-EINSPIELEN.md: hans.adopt_legacy_home(...) und hans.copy_legacy_history().

begin;

-- Höchstens eine Zeile: welcher Haushalt zu den alten Tabellen gehört
create table hans.legacy_home (
  only_row     boolean primary key default true check (only_row),
  household_id uuid references hans.households on delete set null
);
create table hans.legacy_sparrows (
  sparrow_id text primary key,
  device_id  uuid not null unique references hans.household_devices on delete cascade,
  since      timestamptz not null default now()
);
alter table hans.legacy_home enable row level security;
alter table hans.legacy_sparrows enable row level security;
revoke all on hans.legacy_home, hans.legacy_sparrows from public, anon, authenticated;
grant all on hans.legacy_home, hans.legacy_sparrows to service_role;

-- Schritt 1: Haushalt, Besitzer, Admin und die vier alten Geräte anlegen
create function hans.adopt_legacy_home(owner_email text) returns uuid
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  u uuid;
  h uuid;
  d uuid;
  r record;
begin
  if exists (select 1 from legacy_home) then
    raise exception 'Der Umzug ist schon gelaufen';
  end if;
  select id into u from auth.users where lower(email) = lower(btrim(owner_email));
  if u is null then
    raise exception 'Kein Konto mit dieser E-Mail-Adresse';
  end if;
  insert into households (name) values ('Zuhause') returning id into h;
  insert into household_members (household_id, user_id, role) values (h, u, 'owner');
  insert into household_settings (household_id) values (h);
  insert into app_admins (user_id) values (u) on conflict do nothing;
  insert into legacy_home (household_id) values (h);
  for r in
    select * from (values ('living',  'Wohnzimmer',  false, 'sparrow', 'Alt 1'),
                          ('bedroom', 'Schlafzimmer', false, 'sparrow', 'Alt 2'),
                          ('balcony', 'Balkon',       true,  'sparrow', 'Alt 3'),
                          ('hallway', 'Flur',         false, 'display', 'Alt 4'))
      as v(sparrow_id, room, outdoor, kind, label)
  loop
    insert into household_devices (kind, label, household_id, room_name, is_outdoor, paired_at)
    values (r.kind, r.label, h, r.room, r.outdoor, now()) returning id into d;
    insert into legacy_sparrows (sparrow_id, device_id) values (r.sparrow_id, d);
  end loop;
  return h;
end;
$$;

-- Ab Schritt 1 spiegelt dieser Trigger neue Zeilen der alten Sparrows. Sie kommen einzeln je
-- Messgröße im Abstand weniger Sekunden und werden zu einer Messung zusammengefasst.
-- Ein Fehler hier darf das Speichern der alten Zeile nie verhindern.
create function hans.mirror_legacy_reading() returns trigger
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  dev uuid;
  at  timestamptz;
  n   int := 0;
begin
  if new.metric not in ('temperature', 'humidity', 'pressure', 'light') or new.value is null then
    return null;
  end if;
  select d.id into dev
    from legacy_sparrows l
    join household_devices d on d.id = l.device_id
    join legacy_home g on g.household_id = d.household_id
   where l.sparrow_id = new.sparrow_id::text;
  if dev is null then
    return null;
  end if;
  select max(measured_at) into at from measurements
   where device_id = dev and measured_at between new.recorded_at - interval '60 seconds' and new.recorded_at;
  if at is not null then
    execute format('update hans.measurements set %1$I = $1 where device_id = $2 and measured_at = $3 and %1$I is null', new.metric)
      using new.value::real, dev, at;
    get diagnostics n = row_count;
  end if;
  if n = 0 then
    execute format('insert into hans.measurements (device_id, measured_at, %1$I) values ($1, $2, $3)
                    on conflict (device_id, measured_at) do update set %1$I = excluded.%1$I', new.metric)
      using dev, new.recorded_at, new.value::real;
  end if;
  update household_devices set last_seen_at = greatest(last_seen_at, new.recorded_at) where id = dev;
  return null;
exception when others then
  raise warning 'Spiegelung fehlgeschlagen: %', sqlerrm;
  return null;
end;
$$;
create trigger mirror_legacy_reading after insert on hans.sensor_readings
  for each row when (new.recorded_at > now() - interval '1 hour')
  execute function hans.mirror_legacy_reading();

-- Schritt 2: Historie kopieren. Sperrt nichts, vor der ersten Verdichtung beliebig wiederholbar.
-- Zeilen eines Geräts mit höchstens 30 s Abstand gehören zu einer Messung.
create function hans.copy_legacy_history() returns bigint
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  n bigint;
begin
  if not exists (select 1 from legacy_home where household_id is not null) then
    raise exception 'Zuerst hans.adopt_legacy_home(...) ausführen';
  end if;
  if exists (select 1 from measurements_hourly where device_id in (select device_id from legacy_sparrows)) then
    raise exception 'Nach der Verdichtung nicht mehr kopieren, sonst zählen Werte doppelt';
  end if;
  with src as (
    select l.device_id, s.recorded_at, s.metric, s.value,
           case when s.recorded_at - lag(s.recorded_at) over w <= interval '30 seconds' then 0 else 1 end as neu
      from sensor_readings s
      join legacy_sparrows l on l.sparrow_id = s.sparrow_id::text
     where s.metric in ('temperature', 'humidity', 'pressure', 'light') and s.value is not null
       and s.recorded_at <= l.since
    window w as (partition by l.device_id order by s.recorded_at)
  ), grp as (
    select *, sum(neu) over (partition by device_id order by recorded_at) as g from src
  ), cut as (
    -- Dichte Folgen ohne Pause zusätzlich nach Minuten teilen
    select *, floor(extract(epoch from recorded_at - min(recorded_at) over (partition by device_id, g)) / 60) as teil from grp
  )
  insert into measurements (device_id, measured_at, temperature, humidity, pressure, light)
  select device_id, min(recorded_at),
         avg(value) filter (where metric = 'temperature'), avg(value) filter (where metric = 'humidity'),
         avg(value) filter (where metric = 'pressure'),    avg(value) filter (where metric = 'light')
    from cut group by device_id, g, teil
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function hans.adopt_legacy_home(text), hans.mirror_legacy_reading(), hans.copy_legacy_history()
  from public, anon, authenticated;

commit;
