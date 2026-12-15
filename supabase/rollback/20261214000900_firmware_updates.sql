-- Rückweg: keine Update-Angebote mehr, device_report wie in Migration 2. Releases, Kanäle und
-- Update-Stände sind danach weg. Der Bucket „hans-firmware“ bleibt samt Images, Supabase lässt
-- ihn nur im Dashboard (Storage) löschen.
begin;

drop function hans.firmware_offer(text, text, text, text);
drop function hans.admin_set_channel(uuid, text);
drop function hans.release_exists(text, text);
drop function hans.release_promote(text, text);
drop table hans.firmware_releases;
drop function hans.version_key(text);

drop function hans.admin_device_status();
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
revoke all on function hans.admin_device_status() from public, anon, authenticated;
grant execute on function hans.admin_device_status() to authenticated;

alter table hans.household_devices
  drop column channel, drop column hw, drop column ota_version, drop column ota_result, drop column ota_at;

create or replace function hans.device_report(device uuid, secret text, body jsonb) returns jsonb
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

notify pgrst, 'reload schema';
commit;
