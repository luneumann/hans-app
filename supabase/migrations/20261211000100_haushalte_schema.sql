-- Hans: Haushalte, Mitglieder, Einladungen, Geräte, Messungen und die Zugriffsregeln.
-- Einspielen: docs/DATENBANK-EINSPIELEN.md. Legt nur Neues an, Bestehendes bleibt unverändert.
-- Rückweg: supabase/rollback/20261211000100_haushalte_schema.sql
--
-- Grundregel: Angemeldete Nutzer lesen nur den eigenen Haushalt (RLS). Geschrieben wird
-- ausschließlich über die Funktionen der nächsten Migration. Anonym gibt es keinen Zugriff.

begin;

do $$
begin
  if to_regclass('hans.sensor_readings') is null or to_regclass('hans.devices') is null then
    raise exception 'hans.sensor_readings oder hans.devices fehlt: falsche Datenbank?';
  end if;
end;
$$;

-- Haushalte -------------------------------------------------------------------------------
create table hans.households (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);

create table hans.household_members (
  household_id uuid not null references hans.households on delete cascade,
  user_id      uuid not null references auth.users on delete cascade,
  role         text not null check (role in ('owner', 'member')),
  name         text check (char_length(name) between 1 and 40),
  created_at   timestamptz not null default clock_timestamp(),
  primary key (household_id, user_id)
);
create index household_members_user on hans.household_members (user_id);
create unique index household_one_owner on hans.household_members (household_id) where role = 'owner';

create table hans.household_settings (
  household_id  uuid primary key references hans.households on delete cascade,
  weather_place text check (char_length(weather_place) <= 80),
  weather_lat   double precision check (weather_lat between -90 and 90),
  weather_lon   double precision check (weather_lon between -180 and 180),
  updated_at    timestamptz not null default now(),
  check ((weather_lat is null) = (weather_lon is null))
);

create table hans.invites (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references hans.households on delete cascade,
  created_by   uuid not null references auth.users on delete cascade,
  name         text not null check (char_length(name) between 1 and 40),
  token_hash   text not null unique,               -- sha256, Klartext nur im verschickten Link
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '48 hours',
  used_at      timestamptz,
  used_by      uuid references auth.users on delete set null,
  revoked_at   timestamptz
);
create index invites_household on hans.invites (household_id);

-- Geräte ----------------------------------------------------------------------------------
-- label ist der Name für den Admin (z. B. „Sparrow 07“) und darf nichts über die Wohnung verraten.
create table hans.household_devices (
  id             uuid primary key default gen_random_uuid(),
  kind           text not null check (kind in ('sparrow', 'display')),
  label          text not null unique check (char_length(label) between 1 and 40),
  secret_hash    text,                             -- sha256, leer nur bei den alten Sparrows
  pair_code_hash text unique,
  household_id   uuid references hans.households on delete set null,
  room_name      text check (char_length(room_name) between 1 and 40),
  is_outdoor     boolean,
  paired_at      timestamptz,
  created_at     timestamptz not null default now(),
  -- Gerätestatus
  last_seen_at   timestamptz,
  battery_pct    smallint,
  battery_v      real,
  rssi           smallint,
  firmware       text check (char_length(firmware) <= 40),
  constraint unpaired_is_blank
    check (household_id is not null or (room_name is null and is_outdoor is null and paired_at is null))
);
create index household_devices_household on hans.household_devices (household_id);

-- Messungen -------------------------------------------------------------------------------
create table hans.measurements (
  device_id   uuid not null references hans.household_devices on delete cascade,
  measured_at timestamptz not null,
  temperature real,
  humidity    real,
  pressure    real,
  light       real,
  primary key (device_id, measured_at)
);
-- Für die Verdichtung nach Alter; BRIN kostet fast keinen Speicher
create index measurements_time on hans.measurements using brin (measured_at);

create table hans.measurements_hourly (
  device_id uuid not null references hans.household_devices on delete cascade,
  hour      timestamptz not null,
  n         integer not null,
  temperature_avg real, temperature_min real, temperature_max real,
  humidity_avg    real, humidity_min    real, humidity_max    real,
  pressure_avg    real, pressure_min    real, pressure_max    real,
  light_avg       real, light_min       real, light_max       real,
  primary key (device_id, hour)
);

-- Wechselt ein Gerät den Haushalt oder verliert ihn, verschwindet alles Private:
-- Verlauf, Raumname, Koppelzeit. Das gilt auch, wenn der Haushalt gelöscht wird.
create function hans.device_household_changed() returns trigger
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  if old.household_id is not null then
    delete from measurements where device_id = old.id;
    delete from measurements_hourly where device_id = old.id;
  end if;
  if new.household_id is null then
    new.room_name := null;
    new.is_outdoor := null;
    new.paired_at := null;
  end if;
  return new;
end;
$$;
create trigger device_household_changed before update on hans.household_devices
  for each row when (old.household_id is distinct from new.household_id)
  execute function hans.device_household_changed();

-- Geht der Besitzer, erbt das älteste Mitglied. Geht der Letzte, verschwindet der Haushalt.
create function hans.member_gone() returns trigger
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  -- Sperre, damit zwei gleichzeitige Austritte keinen Haushalt ohne Besitzer hinterlassen
  perform 1 from households where id = old.household_id for update;
  if not found then
    return null;
  end if;
  if exists (select 1 from household_members where household_id = old.household_id and role = 'owner') then
    return null;
  end if;
  update household_members set role = 'owner'
   where household_id = old.household_id
     and user_id = (select user_id from household_members where household_id = old.household_id
                     order by created_at, user_id limit 1);
  if not found then
    delete from households where id = old.household_id;
  end if;
  return null;
end;
$$;
create trigger member_gone after delete on hans.household_members
  for each row execute function hans.member_gone();

-- Admin, Fehlversuche ---------------------------------------------------------------------
create table hans.app_admins (
  user_id    uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
create table hans.code_attempts (
  user_id uuid primary key references auth.users on delete cascade,
  fails   timestamptz[] not null default '{}'
);

-- Hilfsfunktionen für die Regeln ------------------------------------------------------------
create function hans.my_households() returns setof uuid
language sql stable security definer set search_path = hans, pg_temp as $$
  select household_id from household_members where user_id = auth.uid();
$$;
create function hans.my_owned_households() returns setof uuid
language sql stable security definer set search_path = hans, pg_temp as $$
  select household_id from household_members where user_id = auth.uid() and role = 'owner';
$$;
create function hans.my_devices() returns setof uuid
language sql stable security definer set search_path = hans, pg_temp as $$
  select id from household_devices where household_id in (select my_households());
$$;

revoke all on function hans.device_household_changed(), hans.member_gone() from public, anon, authenticated;
revoke all on function hans.my_households(), hans.my_owned_households(), hans.my_devices() from public, anon;
grant execute on function hans.my_households(), hans.my_owned_households(), hans.my_devices() to authenticated;

-- Rechte und RLS ----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['households', 'household_members', 'household_settings', 'invites',
    'household_devices', 'measurements', 'measurements_hourly', 'app_admins', 'code_attempts']
  loop
    execute format('alter table hans.%I enable row level security', t);
    execute format('revoke all on hans.%I from public, anon, authenticated', t);
    execute format('grant all on hans.%I to service_role', t);
  end loop;
end;
$$;

grant select on hans.households, hans.household_members, hans.household_settings,
  hans.measurements, hans.measurements_hourly to authenticated;
-- Spaltenrechte: Hashes sind nie lesbar
grant select (id, household_id, name, created_at, expires_at, used_at, revoked_at)
  on hans.invites to authenticated;
grant select (id, kind, label, household_id, room_name, is_outdoor, paired_at,
  last_seen_at, battery_pct, battery_v, rssi, firmware) on hans.household_devices to authenticated;

create policy households_read on hans.households for select to authenticated
  using (id in (select hans.my_households()));
create policy members_read on hans.household_members for select to authenticated
  using (household_id in (select hans.my_households()));
create policy settings_read on hans.household_settings for select to authenticated
  using (household_id in (select hans.my_households()));
create policy invites_read on hans.invites for select to authenticated
  using (household_id in (select hans.my_owned_households()));
create policy devices_read on hans.household_devices for select to authenticated
  using (household_id in (select hans.my_households()));
create policy measurements_read on hans.measurements for select to authenticated
  using (device_id in (select hans.my_devices()));
create policy measurements_hourly_read on hans.measurements_hourly for select to authenticated
  using (device_id in (select hans.my_devices()));

notify pgrst, 'reload schema';

commit;
