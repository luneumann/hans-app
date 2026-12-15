-- Hans: Firmware-Updates über den Server (docs/UPDATES.md).
-- Releases mit Kanal-Freigabe, Kanal und Update-Stand je Gerät, Angebot in device_report.
-- Einspielen nach 20261211000700. Unabhängig von 20261211000600 und 20261214000800.
-- Rückweg: supabase/rollback/20261214000900_firmware_updates.sql

begin;

-- Versionen Teil für Teil als Zahl, auf vier Teile mit Nullen aufgefüllt: 1.10 = 1.10.0.0 > 1.9.0.
-- Alles andere (Buchstaben, leere Teile, mehr als vier Teile) ist null und bekommt kein Angebot.
create function hans.version_key(v text) returns int[]
language sql immutable strict set search_path = pg_catalog, pg_temp as $$
  select case when v ~ '^[0-9]{1,9}(\.[0-9]{1,9}){0,3}$' then
    (string_to_array(v, '.') || array_fill('0'::text, array[4]))[1:4]::int[]
  end;
$$;

-- Releases --------------------------------------------------------------------------------
-- Angelegt nur über die Edge Function „release“, nachdem sie Größe, sha256 und Signatur geprüft hat.
-- Freigegeben ist ein Release für einen Kanal, sobald der Zeitpunkt dafür gesetzt ist.
create table hans.firmware_releases (
  id          bigint generated always as identity primary key,
  kind        text not null default 'sparrow' check (kind in ('sparrow', 'display')),
  version     text not null check (version ~ '^[0-9]{1,9}(\.[0-9]{1,9}){0,3}$'),
  hw          text not null check (hw ~ '^[A-Za-z0-9._-]{1,20}$'),
  size        int  not null check (size between 1 and 1966080),   -- app0/app1 je 0x1E0000
  sha256      text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  sig         text not null check (sig ~ '^[A-Za-z0-9+/]{40,200}={0,2}$'),
  path        text not null unique check (char_length(path) between 1 and 200),
  luki_at     timestamptz,
  stable_at   timestamptz,
  created_at  timestamptz not null default now(),
  version_key int[] generated always as (hans.version_key(version)) stored,
  unique (kind, hw, version_key)
);

-- Für die Edge Function „release“ (Service-Rolle). Version numerisch: 1.1 ist dasselbe wie 1.1.0.
create function hans.release_exists(hw text, version text) returns boolean
language sql stable security definer set search_path = hans, pg_temp as $$
  select exists (select 1 from firmware_releases r
                  where r.kind = 'sparrow' and r.hw = release_exists.hw
                    and r.version_key = version_key(release_exists.version));
$$;

-- Freigabe für stable. Antwort: ok | already | missing
create function hans.release_promote(hw text, version text) returns text
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  r firmware_releases;
begin
  select * into r from firmware_releases f
   where f.kind = 'sparrow' and f.hw = release_promote.hw and f.version_key = version_key(release_promote.version)
   for update;
  if not found then
    return 'missing';
  end if;
  if r.stable_at is not null then
    return 'already';
  end if;
  update firmware_releases set stable_at = now(), luki_at = coalesce(luki_at, now()) where id = r.id;
  return 'ok';
end;
$$;

-- Gerät: Kanal, Revision, letzter Update-Versuch ----------------------------------------
alter table hans.household_devices
  add column channel     text not null default 'stable' check (channel in ('luki', 'stable')),
  add column hw          text check (hw ~ '^[A-Za-z0-9._-]{1,20}$'),
  add column ota_version text check (char_length(ota_version) <= 40),
  add column ota_result  text check (ota_result in ('ok', 'rolled_back', 'download_failed', 'bad_signature', 'low_battery')),
  add column ota_at      timestamptz;

-- Lukis Geräte: alle in Haushalten, in denen ein Admin Mitglied ist. Keine Namen im Code.
update hans.household_devices set channel = 'luki'
 where household_id in (select m.household_id from hans.household_members m
                          join hans.app_admins a on a.user_id = m.user_id);

-- Kanal später ändern, nur für Admins
create function hans.admin_set_channel(device uuid, channel text) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  perform require_admin();
  if channel is null or channel not in ('luki', 'stable') then
    raise exception 'Kanal ist luki oder stable' using errcode = '22023';
  end if;
  update household_devices d set channel = admin_set_channel.channel where d.id = device;
  if not found then
    raise exception 'Gerät gibt es nicht' using errcode = '22023';
  end if;
end;
$$;

-- Geräteübersicht für Admins: dazu Revision, Kanal und letzter Update-Versuch
drop function hans.admin_device_status();
create function hans.admin_device_status()
returns table (device_id uuid, label text, kind text, paired boolean, last_seen_at timestamptz,
  battery_pct smallint, battery_v real, rssi smallint, firmware text,
  hw text, channel text, ota_version text, ota_result text, ota_at timestamptz)
language plpgsql stable security definer set search_path = hans, pg_temp as $$
begin
  perform require_admin();
  return query select d.id, d.label, d.kind, d.household_id is not null, d.last_seen_at,
                      d.battery_pct, d.battery_v, d.rssi, d.firmware,
                      d.hw, d.channel, d.ota_version, d.ota_result, d.ota_at
                 from household_devices d order by d.label;
end;
$$;

-- Angebot: neuestes für Kanal, Gerätetyp und Revision freigegebene Release, das neuer ist als
-- die laufende Version. Pfad statt URL, die signierte URL erzeugt die Edge Function.
create function hans.firmware_offer(kind text, channel text, hw text, firmware text) returns jsonb
language sql stable security definer set search_path = hans, pg_temp as $$
  select jsonb_build_object('version', r.version, 'hw', r.hw, 'size', r.size,
                            'sha256', r.sha256, 'sig', r.sig, 'path', r.path)
    from firmware_releases r
   where r.kind = firmware_offer.kind and r.hw = firmware_offer.hw
     and case firmware_offer.channel when 'luki' then r.luki_at when 'stable' then r.stable_at end is not null
     and r.version_key > version_key(firmware_offer.firmware)
   order by r.version_key desc
   limit 1;
$$;

-- Annahme von Gerätemeldungen: wie in Migration 2, dazu hw, ota und das Angebot -------------
-- firmware und hw stehen in "status", werden aber auch oben in der Meldung angenommen.
-- "ota" oben (oder in "status"), einmal nach einem Versuch.
create or replace function hans.device_report(device uuid, secret text, body jsonb) returns jsonb
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  dev   household_devices;
  st    jsonb := coalesce(body -> 'status', '{}');
  ms    jsonb := coalesce(body -> 'measurements', '[]');
  ota   jsonb;
  fw    text;
  hwv   text;
  saved int := 0;
  res   jsonb;
  offer jsonb;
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

  fw  := coalesce(case when jsonb_typeof(st -> 'firmware') = 'string' then st ->> 'firmware' end,
                  case when jsonb_typeof(body -> 'firmware') = 'string' then body ->> 'firmware' end);
  hwv := coalesce(case when jsonb_typeof(st -> 'hw') = 'string' then st ->> 'hw' end,
                  case when jsonb_typeof(body -> 'hw') = 'string' then body ->> 'hw' end);
  if hwv !~ '^[A-Za-z0-9._-]{1,20}$' then hwv := null; end if;
  ota := coalesce(case when jsonb_typeof(body -> 'ota') = 'object' then body -> 'ota' end,
                  case when jsonb_typeof(st -> 'ota') = 'object' then st -> 'ota' end);
  if ota is not null and (jsonb_typeof(ota -> 'result') is distinct from 'string'
     or ota ->> 'result' not in ('ok', 'rolled_back', 'download_failed', 'bad_signature', 'low_battery')) then
    ota := null;
  end if;

  update household_devices set
    last_seen_at = clock_timestamp(),
    battery_pct  = coalesce(json_num(st, 'battery_pct', 0, 100)::smallint, battery_pct),
    battery_v    = coalesce(json_num(st, 'battery_v', 0, 10)::real, battery_v),
    rssi         = coalesce(json_num(st, 'rssi', -127, 0)::smallint, rssi),
    firmware     = coalesce(left(fw, 40), firmware),
    hw           = coalesce(hwv, hw),
    ota_version  = case when ota is null then ota_version
                        else left(case when jsonb_typeof(ota -> 'version') = 'string' then ota ->> 'version' end, 40) end,
    ota_result   = coalesce(ota ->> 'result', ota_result),
    ota_at       = case when ota is null then ota_at else clock_timestamp() end
  where id = dev.id
  returning * into dev;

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

  res := jsonb_build_object(
    'ok', true, 'paired', dev.household_id is not null, 'saved', saved,
    'time', floor(extract(epoch from clock_timestamp()))::bigint);
  -- Angebot nur nach dem gerade Gemeldeten: ohne firmware und hw in dieser Meldung gibt es keins.
  if fw is not null and hwv is not null then
    offer := firmware_offer(dev.kind, dev.channel, hwv, fw);
    if offer is not null then
      res := res || jsonb_build_object('update', offer);
    end if;
  end if;
  return jsonb_build_object('http', 200, 'body', res);
end;
$$;

-- Privater Speicher für die Images. Keine Regeln auf storage.objects: nur die Service-Rolle
-- (Edge Functions) liest und schreibt, Geräte laden über signierte URLs.
insert into storage.buckets (id, name, public, file_size_limit)
values ('hans-firmware', 'hans-firmware', false, 1966080)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Rechte -----------------------------------------------------------------------------------
alter table hans.firmware_releases enable row level security;
revoke all on hans.firmware_releases from public, anon, authenticated;
grant all on hans.firmware_releases to service_role;

revoke all on function hans.version_key(text), hans.admin_set_channel(uuid, text),
  hans.admin_device_status(), hans.firmware_offer(text, text, text, text),
  hans.device_report(uuid, text, jsonb), hans.release_exists(text, text), hans.release_promote(text, text)
  from public, anon, authenticated;
-- version_key braucht die Service-Rolle für die berechnete Spalte beim Anlegen eines Release
grant execute on function hans.version_key(text) to service_role;
grant execute on function hans.admin_set_channel(uuid, text), hans.admin_device_status() to authenticated;
grant execute on function hans.device_report(uuid, text, jsonb), hans.release_exists(text, text),
  hans.release_promote(text, text) to service_role;

notify pgrst, 'reload schema';

commit;
