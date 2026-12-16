-- Rückweg: Geräte ohne eigenen Schlüssel lassen sich wieder entfernen und verschwinden dabei samt
-- Verlauf. Die App läuft weiter und warnt dann vor dem Entfernen, statt zu sperren.
begin;

create or replace function hans.remove_device(device uuid) returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  perform require_owner((select household_id from household_devices where id = device));
  delete from household_devices where id = device and secret_hash is null;
  update household_devices set household_id = null where id = device;
end;
$$;

alter table hans.household_devices drop column removable;

notify pgrst, 'reload schema';
commit;
