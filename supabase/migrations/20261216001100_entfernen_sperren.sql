-- Hans: Geräte ohne eigenen Schlüssel lassen sich nicht entfernen.
-- Das sind die alten Sparrows und das bisherige Panel vor seinem Umstieg. Sie ließen sich nicht
-- neu koppeln, ihr Verlauf wäre weg. Bekommt ein Gerät einen Schlüssel (beim Panel mit
-- takeover_legacy_display), geht es von selbst wieder.
-- Einspielen nach 20261211000200. Unabhängig von allen späteren Migrationen.
-- Rückweg: supabase/rollback/20261216001100_entfernen_sperren.sql

begin;

do $$
begin
  if to_regprocedure('hans.remove_device(uuid)') is null then
    raise exception 'Zuerst 20261211000200_haushalte_funktionen.sql einspielen';
  end if;
  if exists (select 1 from pg_attribute where attrelid = 'hans.household_devices'::regclass
              and attname = 'removable' and not attisdropped) then
    raise exception 'Migration 11 ist schon eingespielt, es wurde nichts geändert';
  end if;
end;
$$;

-- Die App darf secret_hash nicht lesen. Sie erfährt nur Ja oder Nein, und nur für den eigenen
-- Haushalt (Regel devices_read). Die Datenbank rechnet die Spalte selbst aus.
alter table hans.household_devices
  add column removable boolean not null generated always as (secret_hash is not null) stored;
grant select (removable) on hans.household_devices to authenticated;

-- Wie bisher, nur verschwinden alte Geräte nicht mehr, sondern werden abgelehnt. Die App zeigt den
-- Text von 22023 an. Die Rechte der Funktion bleiben.
create or replace function hans.remove_device(device uuid) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  perform require_owner((select household_id from household_devices where id = device));
  perform 1 from household_devices where id = device and secret_hash is null for update;
  if found then
    raise exception 'Dieses Gerät hat noch die alte Firmware. Es ließe sich nicht wieder hinzufügen, deshalb geht Entfernen nicht.'
      using errcode = '22023';
  end if;
  update household_devices set household_id = null where id = device;
end;
$$;

notify pgrst, 'reload schema';

commit;
