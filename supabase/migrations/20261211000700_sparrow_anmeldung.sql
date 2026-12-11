-- Hans: Sparrows mit selbst erzeugter Kennung über die App anmelden.
-- Einspielen nach 20261211000500, unabhängig von 20261211000600.
-- Rückweg: supabase/rollback/20261211000700_sparrow_anmeldung.sql

begin;

-- Der Kurzname kommt vom Gerät und darf doppelt sein, sonst könnte jemand Namen blockieren.
-- Vom Admin angelegte Geräte (nur sie haben einen Kopplungscode) bleiben untereinander eindeutig.
alter table hans.household_devices drop constraint household_devices_label_key;
create unique index household_devices_admin_label on hans.household_devices (label)
  where pair_code_hash is not null;

-- Wer das Gerät zuletzt angemeldet hat. Bleibt nach dem Entfernen stehen, damit sich die
-- Tabelle nicht durch Anmelden und Entfernen füllen lässt. In der App nicht lesbar.
alter table hans.household_devices
  add column registered_by uuid references auth.users on delete set null;

-- status: ok (mit device_id, kind) | taken | full | limited (mit minutes)
-- taken verrät bewusst nicht, warum. full: 20 Geräte im Haushalt, oder 100 vom selben Konto
-- angemeldete, entfernte mitgezählt. Bei full bleibt offen, ob es die ID schon gibt.
create function hans.register_sparrow(household uuid, device uuid, secret_sha256 text, name text,
  room text, outdoor boolean default false)
returns jsonb
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  wait int;
  dev  household_devices;
  rm   text := clean_name(room);
  done constant jsonb := jsonb_build_object('status', 'ok', 'device_id', device, 'kind', 'sparrow');
begin
  perform require_owner(household);
  if device is null or device::text !~ '^.{8}-.{4}-4.{3}-[89ab].{3}-.{12}$'
     or secret_sha256 is null or secret_sha256 !~ '^[0-9a-f]{64}$'
     or name is null or name !~ '^Sparrow [0-9A-F]{4}$' then
    raise exception 'Angaben des Sparrows sind ungültig' using errcode = '22023';
  end if;
  wait := code_wait();
  if wait > 0 then
    return jsonb_build_object('status', 'limited', 'minutes', wait);
  end if;
  -- Anmeldungen je Haushalt nacheinander, damit die Obergrenze hält. Schwächer als „for update“,
  -- damit claim_device (sperrt erst das Gerät, dann den Haushalt) nicht verklemmt.
  perform 1 from households where id = household for no key update;
  if not found then
    raise exception 'kein Zugriff' using errcode = '42501';
  end if;

  select * into dev from household_devices where id = device for update;
  if dev.household_id = household and dev.kind = 'sparrow' and dev.secret_hash = secret_sha256 then
    update household_devices set room_name = rm, is_outdoor = coalesce(outdoor, false) where id = device;
    return done;
  end if;

  if (select count(*) from household_devices where household_id = household) >= 20
     or (select count(*) from household_devices where registered_by = auth.uid() and id <> device) >= 100 then
    return jsonb_build_object('status', 'full');
  end if;

  if dev.id is null then
    insert into household_devices (id, kind, label, secret_hash, household_id, room_name, is_outdoor, paired_at, registered_by)
    values (device, 'sparrow', name, secret_sha256, household, rm, coalesce(outdoor, false), now(), auth.uid())
    on conflict (id) do nothing;
    if found then
      return done;
    end if;
    -- Jemand war im selben Moment schneller
    select * into dev from household_devices where id = device for update;
  end if;

  -- Vorher entfernt. Ohne Schlüssel (Altbestand) ist der Vergleich null, also vergeben.
  if dev.household_id is null and dev.kind = 'sparrow' and dev.secret_hash = secret_sha256 then
    update household_devices set household_id = household, room_name = rm,
           is_outdoor = coalesce(outdoor, false), paired_at = now(), registered_by = auth.uid(),
           label = case when pair_code_hash is null then name else label end
     where id = device;
    return done;
  end if;

  perform code_failed();
  return jsonb_build_object('status', 'taken');
end;
$$;

revoke all on function hans.register_sparrow(uuid, uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function hans.register_sparrow(uuid, uuid, text, text, text, boolean) to authenticated;

notify pgrst, 'reload schema';

commit;
