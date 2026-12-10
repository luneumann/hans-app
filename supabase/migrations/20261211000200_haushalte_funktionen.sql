-- Hans: alle Schreibwege der App und der Geräte.
-- Einspielen nach 20261211000100. Rückweg: supabase/rollback/20261211000200_haushalte_funktionen.sql
--
-- Nur der Besitzer ändert etwas am Haushalt, Mitglieder lesen. Codes und Schlüssel verlassen
-- die Datenbank genau einmal als Antwort, gespeichert wird der sha256-Hash.

begin;

-- Kleine Helfer -----------------------------------------------------------------------------
create function hans.sha256_hex(s text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select encode(sha256(convert_to(s, 'UTF8')), 'hex');
$$;

-- 256 Bit aus zwei Zufalls-UUIDs (244 Bit Zufall)
create function hans.new_secret() returns text
language sql volatile set search_path = hans, pg_temp as $$
  select sha256_hex(gen_random_uuid()::text || gen_random_uuid()::text);
$$;

-- Kopplungscode: 10 Zeichen ohne Verwechslungsgefahr (50 Bit)
create function hans.new_pair_code() returns text
language plpgsql volatile set search_path = hans, pg_temp as $$
declare
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw bytea := decode(new_secret(), 'hex');
  res text := '';
begin
  for i in 0..9 loop
    res := res || substr(abc, get_byte(raw, i) % 32 + 1, 1);
  end loop;
  return res;
end;
$$;

-- „ab-cd ef“ → „ABCDEF“
create function hans.clean_code(s text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select regexp_replace(upper(coalesce(s, '')), '[^A-Z0-9]', '', 'g');
$$;

create function hans.clean_name(s text) returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  n text := btrim(regexp_replace(coalesce(s, ''), '\s+', ' ', 'g'));
begin
  if char_length(n) not between 1 and 40 then
    raise exception 'Name fehlt oder ist zu lang (höchstens 40 Zeichen)' using errcode = '22023';
  end if;
  return n;
end;
$$;

create function hans.require_owner(h uuid) returns void
language plpgsql stable security definer set search_path = hans, pg_temp as $$
begin
  if h is null or not exists (select 1 from household_members
      where household_id = h and user_id = auth.uid() and role = 'owner') then
    raise exception 'kein Zugriff' using errcode = '42501';
  end if;
end;
$$;

create function hans.require_admin() returns void
language plpgsql stable security definer set search_path = hans, pg_temp as $$
begin
  if not exists (select 1 from app_admins where user_id = auth.uid()) then
    raise exception 'kein Zugriff' using errcode = '42501';
  end if;
end;
$$;

-- Fehlversuche: höchstens 5 je Konto in 15 Minuten, gemeinsam für Kopplungscode und Einladung.
-- Die Zeilensperre lässt parallele Versuche desselben Kontos nacheinander laufen. Aufrufer
-- melden Fehler als Antwort statt als Ausnahme, sonst rollte die Transaktion den Zähler zurück.
create function hans.code_wait() returns int
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  f timestamptz[];
begin
  insert into code_attempts (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  select fails into f from code_attempts where user_id = auth.uid() for update;
  select coalesce(array_agg(t order by t), '{}') into f
    from unnest(f) t where t > clock_timestamp() - interval '15 minutes';
  update code_attempts set fails = f where user_id = auth.uid();
  if cardinality(f) < 5 then
    return 0;
  end if;
  return greatest(1, ceil(extract(epoch from f[1] + interval '15 minutes' - clock_timestamp()) / 60)::int);
end;
$$;

create function hans.code_failed() returns void
language sql security definer set search_path = hans, pg_temp as $$
  update code_attempts set fails = fails || clock_timestamp() where user_id = auth.uid();
$$;

-- Haushalt ------------------------------------------------------------------------------------
create function hans.create_household(name text) returns uuid
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  h uuid;
begin
  if auth.uid() is null then
    raise exception 'nicht angemeldet' using errcode = '42501';
  end if;
  if (select count(*) from household_members m where m.user_id = auth.uid() and m.role = 'owner') >= 5 then
    raise exception 'Höchstens fünf eigene Haushalte' using errcode = '22023';
  end if;
  insert into households (name) values (clean_name(create_household.name)) returning id into h;
  insert into household_members (household_id, user_id, role) values (h, auth.uid(), 'owner');
  insert into household_settings (household_id) values (h);
  return h;
end;
$$;

create function hans.rename_household(household uuid, name text) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  perform require_owner(household);
  update households set name = clean_name(rename_household.name) where id = household;
end;
$$;

create function hans.set_weather_place(household uuid, place text, lat double precision, lon double precision)
returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  perform require_owner(household);
  insert into household_settings (household_id, weather_place, weather_lat, weather_lon, updated_at)
  values (household, nullif(btrim(place), ''), lat, lon, now())
  on conflict (household_id) do update set weather_place = excluded.weather_place,
    weather_lat = excluded.weather_lat, weather_lon = excluded.weather_lon, updated_at = now();
end;
$$;

-- Einladungen -----------------------------------------------------------------------------------
create function hans.create_invite(household uuid, invitee text) returns jsonb
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  tok text := left(new_secret(), 40);
  inv invites;
begin
  perform require_owner(household);
  insert into invites (household_id, created_by, name, token_hash)
  values (household, auth.uid(), clean_name(invitee), sha256_hex(tok))
  returning * into inv;
  return jsonb_build_object('id', inv.id, 'token', tok, 'expires_at', inv.expires_at);
end;
$$;

-- 'revoked', oder 'used', wenn sie schon eingelöst ist
create function hans.revoke_invite(invite uuid) returns text
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  inv invites;
begin
  select * into inv from invites where id = invite for update;
  perform require_owner(inv.household_id);
  if inv.used_at is not null then
    return 'used';
  end if;
  update invites set revoked_at = coalesce(revoked_at, now()) where id = invite;
  return 'revoked';
end;
$$;

-- status: ok | member | used | revoked | expired | unknown | limited (dann mit minutes).
-- Als Fehlversuch zählt nur ein unbekanntes Token, alles andere ist nicht geraten.
create function hans.redeem_invite(token text) returns jsonb
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  wait int;
  inv  invites;
begin
  if auth.uid() is null then
    raise exception 'nicht angemeldet' using errcode = '42501';
  end if;
  wait := code_wait();
  if wait > 0 then
    return jsonb_build_object('status', 'limited', 'minutes', wait);
  end if;
  select * into inv from invites where token_hash = sha256_hex(lower(btrim(token))) for update;
  if not found then
    perform code_failed();
    return jsonb_build_object('status', 'unknown');
  end if;
  if inv.household_id in (select my_households()) then
    return jsonb_build_object('status', 'member', 'household_id', inv.household_id);
  end if;
  if inv.used_at is not null then
    return jsonb_build_object('status', 'used');
  end if;
  -- Zurückgezogen, oder wer eingeladen hat, ist selbst nicht mehr Besitzer
  if inv.revoked_at is not null or not exists (select 1 from household_members
      where household_id = inv.household_id and user_id = inv.created_by and role = 'owner') then
    return jsonb_build_object('status', 'revoked');
  end if;
  if inv.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;
  insert into household_members (household_id, user_id, role, name)
  values (inv.household_id, auth.uid(), 'member', inv.name)
  on conflict (household_id, user_id) do nothing;
  update invites set used_at = now(), used_by = auth.uid() where id = inv.id;
  return jsonb_build_object('status', 'ok', 'household_id', inv.household_id);
end;
$$;

create function hans.remove_member(household uuid, member uuid) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  perform require_owner(household);
  if member = auth.uid() then
    raise exception 'Zum Austreten leave_household verwenden' using errcode = '22023';
  end if;
  delete from household_members where household_id = household and user_id = member;
end;
$$;

-- Erben und Aufräumen übernimmt der Trigger member_gone
create function hans.leave_household(household uuid) returns void
language sql security definer set search_path = hans, pg_temp as $$
  delete from household_members where household_id = household and user_id = auth.uid();
$$;

create function hans.delete_my_account() returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'nicht angemeldet' using errcode = '42501';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

-- Geräte in der App -------------------------------------------------------------------------
-- status: ok (mit device_id) | unknown | taken | limited (mit minutes)
create function hans.claim_device(code text, household uuid, room text, outdoor boolean default false)
returns jsonb
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  wait int;
  dev  household_devices;
  rm   text := clean_name(room);
begin
  perform require_owner(household);
  wait := code_wait();
  if wait > 0 then
    return jsonb_build_object('status', 'limited', 'minutes', wait);
  end if;
  select * into dev from household_devices where pair_code_hash = sha256_hex(clean_code(code)) for update;
  if not found then
    perform code_failed();
    return jsonb_build_object('status', 'unknown');
  end if;
  if dev.household_id is not null and dev.household_id <> household then
    perform code_failed();
    return jsonb_build_object('status', 'taken');
  end if;
  update household_devices set household_id = household, room_name = rm,
         is_outdoor = coalesce(outdoor, false), paired_at = coalesce(paired_at, now())
   where id = dev.id;
  return jsonb_build_object('status', 'ok', 'device_id', dev.id, 'kind', dev.kind);
end;
$$;

create function hans.update_device(device uuid, room text, outdoor boolean) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  perform require_owner((select household_id from household_devices where id = device));
  update household_devices set room_name = clean_name(room), is_outdoor = coalesce(outdoor, false)
   where id = device;
end;
$$;

-- Entfernen löscht den Verlauf (Trigger device_household_changed). Das Gerät selbst bleibt
-- bekannt und lässt sich mit demselben Code neu koppeln, nur alte Sparrows verschwinden ganz.
create function hans.remove_device(device uuid) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  perform require_owner((select household_id from household_devices where id = device));
  delete from household_devices where id = device and secret_hash is null;
  update household_devices set household_id = null where id = device;
end;
$$;

-- Admin ---------------------------------------------------------------------------------------
-- Schlüssel und Code stehen nur in dieser Antwort
create function hans.admin_register_device(kind text, label text) returns jsonb
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  sec  text := new_secret();
  code text := new_pair_code();
  dev  uuid;
begin
  perform require_admin();
  insert into household_devices (kind, label, secret_hash, pair_code_hash)
  values (admin_register_device.kind, clean_name(admin_register_device.label), sha256_hex(sec), sha256_hex(code))
  returning id into dev;
  return jsonb_build_object('device_id', dev, 'secret', sec, 'pair_code', code);
end;
$$;

-- Feste Spaltenliste: kein Raum, kein Haushalt, keine Werte
create function hans.admin_device_status()
returns table (device_id uuid, label text, kind text, paired boolean, last_seen_at timestamptz,
  battery_pct smallint, battery_v real, rssi smallint, firmware text)
language plpgsql stable security definer set search_path = hans, pg_temp as $$
begin
  perform require_admin();
  return query select d.id, d.label, d.kind, d.household_id is not null, d.last_seen_at,
                      d.battery_pct, d.battery_v, d.rssi, d.firmware
                 from household_devices d order by d.label;
end;
$$;

-- Annahme von Gerätemeldungen -----------------------------------------------------------------
-- Zahl aus dem JSON, außerhalb der Grenzen oder keine Zahl: null
create function hans.json_num(j jsonb, key text, lo numeric, hi numeric) returns numeric
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when jsonb_typeof(j -> key) = 'number' then
           case when (j ->> key)::numeric between lo and hi then (j ->> key)::numeric end
         end;
$$;

-- Nur für die Edge Function „device“ (Service-Rolle). Antwort: {http, body}.
create function hans.device_report(device uuid, secret text, body jsonb) returns jsonb
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  dev   household_devices;
  st    jsonb := coalesce(body -> 'status', '{}');
  ms    jsonb := coalesce(body -> 'measurements', '[]');
  saved int := 0;
begin
  select * into dev from household_devices where id = device for update;
  if not found or dev.secret_hash is null or secret is null or dev.secret_hash <> sha256_hex(secret) then
    return jsonb_build_object('http', 401, 'body', jsonb_build_object('error', 'unauthorized'));
  end if;
  if jsonb_typeof(body) is distinct from 'object' or jsonb_typeof(st) <> 'object'
     or jsonb_typeof(ms) <> 'array' or jsonb_array_length(ms) > 300 then
    return jsonb_build_object('http', 400, 'body', jsonb_build_object('error', 'bad_request'));
  end if;
  if dev.last_seen_at > clock_timestamp() - interval '30 seconds' then
    return jsonb_build_object('http', 429, 'body', jsonb_build_object('error', 'too_fast'));
  end if;

  update household_devices set
    last_seen_at = clock_timestamp(),
    battery_pct  = coalesce(json_num(st, 'battery_pct', 0, 100)::smallint, battery_pct),
    battery_v    = coalesce(json_num(st, 'battery_v', 0, 10)::real, battery_v),
    rssi         = coalesce(json_num(st, 'rssi', -127, 0)::smallint, rssi),
    firmware     = coalesce(left(case when jsonb_typeof(st -> 'firmware') = 'string' then st ->> 'firmware' end, 40), firmware)
  where id = dev.id;

  -- Messungen von vor dem Koppeln stammen aus einer anderen Wohnung und werden verworfen.
  -- Auf die Sekunde gerundet, damit eine wiederholte Meldung höchstens einmal zählt.
  if dev.household_id is not null then
    insert into measurements (device_id, measured_at, temperature, humidity, pressure, light)
    select dev.id, x.at, x.t, x.h, x.p, x.l
      from (select date_trunc('second', now() - make_interval(secs => json_num(m, 'age_s', 0, 604800)::double precision)) as at,
                   json_num(m, 'temperature', -60, 85)::real as t,
                   json_num(m, 'humidity', 0, 100)::real     as h,
                   json_num(m, 'pressure', 300, 1200)::real  as p,
                   json_num(m, 'light', 0, 200000)::real     as l
              from jsonb_array_elements(ms) m
             where jsonb_typeof(m) = 'object') x
     where x.at is not null and x.at >= date_trunc('second', dev.paired_at)
       and (x.t is not null or x.h is not null or x.p is not null or x.l is not null)
    on conflict do nothing;
    get diagnostics saved = row_count;
  end if;

  return jsonb_build_object('http', 200, 'body', jsonb_build_object(
    'ok', true, 'paired', dev.household_id is not null, 'saved', saved,
    'time', floor(extract(epoch from clock_timestamp()))::bigint));
end;
$$;

-- Ausführrechte: alles zu, dann einzeln auf -----------------------------------------------------
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
     where p.pronamespace = 'hans'::regnamespace and p.proname in (
      'sha256_hex', 'new_secret', 'new_pair_code', 'clean_code', 'clean_name', 'require_owner', 'require_admin',
      'code_wait', 'code_failed', 'create_household', 'rename_household', 'set_weather_place', 'create_invite',
      'revoke_invite', 'redeem_invite', 'remove_member', 'leave_household', 'delete_my_account', 'claim_device',
      'update_device', 'remove_device', 'admin_register_device', 'admin_device_status', 'json_num', 'device_report')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;

grant execute on function
  hans.create_household(text), hans.rename_household(uuid, text),
  hans.set_weather_place(uuid, text, double precision, double precision),
  hans.create_invite(uuid, text), hans.revoke_invite(uuid), hans.redeem_invite(text),
  hans.remove_member(uuid, uuid), hans.leave_household(uuid), hans.delete_my_account(),
  hans.claim_device(text, uuid, text, boolean), hans.update_device(uuid, text, boolean), hans.remove_device(uuid),
  hans.admin_register_device(text, text), hans.admin_device_status()
to authenticated;
grant execute on function hans.device_report(uuid, text, jsonb) to service_role;

notify pgrst, 'reload schema';

commit;
