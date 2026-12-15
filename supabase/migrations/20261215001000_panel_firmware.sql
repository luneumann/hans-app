-- Hans: neue Panel-Firmware. Meldung nur mit dem Schlüssel, Releases fürs Panel, Umstieg des
-- bisherigen Panels (Flur) auf seinen eigenen Schlüssel.
-- Einspielen nach 20261214000800 und 20261214000900. Unabhängig von 20261211000600.
-- Bestehende Funktionen bleiben, wie sie sind: Sparrows und die alten Geräte merken nichts.
-- Rückweg: supabase/rollback/20261215001000_panel_firmware.sql

begin;

do $$
begin
  if to_regclass('hans.display_settings') is null then
    raise exception 'Zuerst 20261214000800_displays.sql einspielen';
  end if;
  if to_regclass('hans.firmware_releases') is null then
    raise exception 'Zuerst 20261214000900_firmware_updates.sql einspielen';
  end if;
  if to_regprocedure('hans.display_report(text,jsonb)') is not null then
    raise exception 'Migration 10 ist schon eingespielt, es wurde nichts geändert';
  end if;
end;
$$;

-- Meldung eines Displays --------------------------------------------------------------------
-- Ein Display kennt seine Geräte-ID nicht: Angelegt hat die Zeile display_hello beim ersten
-- Bildabruf. Es weist sich nur mit seinem Schlüssel aus, der unter den Displays eindeutig ist
-- (Index household_devices_display_secret). Alles Weitere macht device_report wie bei den
-- Sparrows. Für Sparrows gibt es diesen Weg nicht.
create function hans.display_report(secret text, body jsonb) returns jsonb
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  dev uuid;
begin
  if secret ~ '^[0-9a-f]{64}$' then
    select d.id into dev from household_devices d
     where d.kind = 'display' and d.secret_hash = sha256_hex(display_report.secret);
  end if;
  -- Ohne Treffer antwortet device_report mit 401
  return device_report(dev, display_report.secret, display_report.body);
end;
$$;

-- Releases fürs Panel -----------------------------------------------------------------------
-- Sein App-Slot ist größer (firmware/hans_display/partitions.csv: 0x400000)
alter table hans.firmware_releases drop constraint firmware_releases_size_check;
alter table hans.firmware_releases add constraint firmware_releases_size_check
  check (size between 1 and case kind when 'display' then 4194304 else 1966080 end);
update storage.buckets set file_size_limit = 4194304 where id = 'hans-firmware';

-- Wie release_exists(hw, version) und release_promote(hw, version), aber mit Gerätetyp. Die
-- alten beiden bleiben für Sparrows.
create function hans.release_exists(kind text, hw text, version text) returns boolean
language sql stable security definer set search_path = hans, pg_temp as $$
  select exists (select 1 from firmware_releases r
                  where r.kind = release_exists.kind and r.hw = release_exists.hw
                    and r.version_key = version_key(release_exists.version));
$$;

create function hans.release_promote(kind text, hw text, version text) returns text
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  r firmware_releases;
begin
  select * into r from firmware_releases f
   where f.kind = release_promote.kind and f.hw = release_promote.hw
     and f.version_key = version_key(release_promote.version)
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

-- Umstieg des bisherigen Panels --------------------------------------------------------------
-- Nur für den SQL Editor, niemand bekommt ein Recht darauf. Das umgestellte Panel hat sich als
-- neues Gerät gemeldet und zeigt einen Code. Hier wandert sein Schlüssel auf die Zeile des
-- bisherigen Panels (hallway). Haushalt, Raum, Verlauf, Layout und Update-Kanal bleiben dadurch,
-- die neue Zeile verschwindet. Der alte gemeinsame Token zeigt weiter auf dieselbe Zeile: Mit der
-- alten Firmware liefe alles wie vorher.
create function hans.takeover_legacy_display(code text) returns text
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  old household_devices;
  neu household_devices;
begin
  select d.* into old from legacy_sparrows l join household_devices d on d.id = l.device_id
   where l.sparrow_id = 'hallway' and d.kind = 'display' for update of d;
  if not found or old.household_id is null then
    raise exception 'Das bisherige Panel gehört zu keinem Haushalt, es wurde nichts geändert';
  end if;
  select * into neu from household_devices d
   where d.kind = 'display' and d.household_id is null and d.id <> old.id
     and d.pair_code_hash = sha256_hex(clean_code(takeover_legacy_display.code)) for update;
  if not found then
    raise exception 'Kein Panel zeigt diesen Code, es wurde nichts geändert. Gilt nur für ein Panel ohne Haushalt.';
  end if;
  delete from household_devices where id = neu.id;
  -- Runde weiter als beide, damit der gezeigte Code nie wieder gilt. Firmware und Revision
  -- gehören zur alten Firmware, die nächste Meldung trägt sie neu ein.
  update household_devices
     set secret_hash = neu.secret_hash, pair_code_hash = null,
         code_round = greatest(old.code_round, neu.code_round) + 1,
         image_at = neu.image_at, last_seen_at = null, firmware = null, hw = null
   where id = old.id;
  return 'ok: ' || coalesce(old.room_name, old.label) || ' hat jetzt die neue Firmware';
end;
$$;

-- Rechte -------------------------------------------------------------------------------------
revoke all on function hans.display_report(text, jsonb), hans.release_exists(text, text, text),
  hans.release_promote(text, text, text), hans.takeover_legacy_display(text)
  from public, anon, authenticated, service_role;
grant execute on function hans.display_report(text, jsonb), hans.release_exists(text, text, text),
  hans.release_promote(text, text, text) to service_role;

notify pgrst, 'reload schema';

commit;
