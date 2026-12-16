-- Hans: Umstieg eines alten Sparrows. Sein Verlauf geht auf den neuen Sparrow im selben Raum über.
-- Einspielen nach 20261214000800 und 20261214000900. Unabhängig von 20261211000600 (Verdichtung): läuft davor und danach.
-- Legt nur die Funktion an und ändert noch nichts. Ablauf: docs/DATENBANK-EINSPIELEN.md, Schritt 14.
-- Rückweg: supabase/rollback/20261216001200_alten_sparrow_uebernehmen.sql

begin;

do $$
begin
  if to_regclass('hans.display_settings') is null then
    raise exception 'Zuerst 20261214000800_displays.sql einspielen';
  end if;
  if to_regprocedure('hans.admin_set_channel(uuid,text)') is null then
    raise exception 'Zuerst 20261214000900_firmware_updates.sql einspielen';
  end if;
  if to_regprocedure('hans.takeover_legacy_sparrow(text)') is not null then
    raise exception 'Migration 12 ist schon eingespielt, es wurde nichts geändert';
  end if;
end;
$$;

-- Nur für den SQL Editor, niemand bekommt ein Recht darauf. NICHT umkehrbar.
-- Anders als beim Panel bleibt hier die neue Zeile: Der Sparrow kennt seine Geräte-ID selbst.
-- Alter und neuer Sparrow werden am gleichen Raumnamen erkannt, im selben Haushalt.
create function hans.takeover_legacy_sparrow(room text) returns text
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  want text := lower(btrim(room));
  ids  uuid[];
  old  household_devices;
  neu  household_devices;
  nm   bigint;
  nh   bigint;
begin
  select array_agg(d.id) into ids from legacy_sparrows l join household_devices d on d.id = l.device_id
   where d.kind = 'sparrow' and d.secret_hash is null and d.household_id is not null
     and lower(btrim(d.room_name)) = want;
  if coalesce(cardinality(ids), 0) <> 1 then
    raise exception '% alte Sparrows heißen „%“, es muss genau einer sein. Es wurde nichts geändert.',
      coalesce(cardinality(ids), 0), room;
  end if;
  -- Sperrt den alten und alle möglichen neuen, damit währenddessen keine Meldung dazwischenkommt
  perform 1 from household_devices
   where kind = 'sparrow' and household_id = (select household_id from household_devices where id = ids[1])
   order by id for update;
  select * into old from household_devices where id = ids[1];

  select array_agg(id) into ids from household_devices
   where kind = 'sparrow' and secret_hash is not null and household_id = old.household_id
     and lower(btrim(room_name)) = want;
  if coalesce(cardinality(ids), 0) <> 1 then
    raise exception '% neue Sparrows in diesem Haushalt heißen „%“, es muss genau einer sein. Raumnamen in der App angleichen. Es wurde nichts geändert.',
      coalesce(cardinality(ids), 0), room;
  end if;
  select * into neu from household_devices where id = ids[1];

  -- Alte Sparrows melden alle 5 Minuten
  if old.last_seen_at > now() - interval '30 minutes' then
    raise exception 'Der alte Sparrow hat sich in den letzten 30 Minuten noch gemeldet. Ausstecken und danach 30 Minuten warten. Es wurde nichts geändert.';
  end if;
  if not exists (select 1 from measurements where device_id = neu.id)
     or neu.last_seen_at <= old.last_seen_at then
    raise exception 'Der neue Sparrow hat seit dem letzten Wert des alten noch nichts gemeldet. Es wurde nichts geändert.';
  end if;

  -- Liefen beide eine Weile nebeneinander, gilt der neue: Alte Werte füllen nur Lücken, sonst
  -- zählte diese Zeit doppelt. Beide messen alle 5 Minuten.
  insert into measurements (device_id, measured_at, temperature, humidity, pressure, light)
  select neu.id, m.measured_at, m.temperature, m.humidity, m.pressure, m.light
    from measurements m
   where m.device_id = old.id
     and not exists (select 1 from measurements x where x.device_id = neu.id
                       and x.measured_at between m.measured_at - interval '5 minutes'
                                             and m.measured_at + interval '5 minutes');
  get diagnostics nm = row_count;
  insert into measurements_hourly
  select (jsonb_populate_record(h, jsonb_build_object('device_id', neu.id))).*
    from measurements_hourly h where h.device_id = old.id
  on conflict do nothing;
  get diagnostics nh = row_count;

  -- Gleiche Spalte im Panel. Standen beide da, bleibt der Platz des alten.
  update display_settings
     set rooms = array_replace(array_remove(rooms, neu.id), old.id, neu.id), updated_at = now()
   where old.id = any (rooms);

  -- Lukis Geräte bekommen Firmware zuerst (Kanal luki), auch nach dem Umstieg
  update household_devices set channel = old.channel where id = neu.id;

  -- Nimmt den restlichen Verlauf und den Eintrag in legacy_sparrows mit
  delete from household_devices where id = old.id;
  return format('ok: %s hat den alten Verlauf, %s Messungen und %s Stundenwerte', neu.room_name, nm, nh);
end;
$$;

revoke all on function hans.takeover_legacy_sparrow(text) from public, anon, authenticated, service_role;

commit;
