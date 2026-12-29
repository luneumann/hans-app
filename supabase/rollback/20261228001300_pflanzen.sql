-- Rückweg: Pflanzen, Logbuch, Gießtage und Empfänger für Mitteilungen LÖSCHEN. Namen aus
-- set_my_name bleiben. Der Speicher „hans-pflanzen“ bleibt samt Fotos, aber ohne Regeln und Grenze: Nur die
-- Service-Rolle kommt noch heran. Löschen lässt er sich im Dashboard (Storage).
begin;

drop policy hans_pflanzen_read on storage.objects;
drop policy hans_pflanzen_insert on storage.objects;
drop policy hans_pflanzen_delete on storage.objects;

drop trigger hans_pflanzen_limit on storage.objects;
drop trigger member_gone_plants on hans.household_members;
drop trigger household_plant_settings on hans.households;

drop view hans.plant_overview;
drop function hans.plant_photo_limit(), hans.take_identify_use(uuid), hans.unregister_push(text), hans.register_push(text, text),
  hans.set_my_name(uuid, text), hans.set_plant_settings(uuid, int, int, int), hans.undo_log(uuid[]), hans.update_log(uuid, jsonb),
  hans.log_plants(uuid[], text, text, text), hans.remove_plant(uuid), hans.update_plant(uuid, jsonb),
  hans.add_plant(uuid, jsonb, uuid), hans.plant_next_day(timestamptz, timestamptz, int, int, int),
  hans.apply_plant(hans.plants, jsonb);
drop table hans.plant_identify_uses, hans.plant_reminders, hans.push_devices, hans.plant_settings,
  hans.plant_log, hans.plants;
drop function hans.clean_photo(text, uuid, uuid), hans.is_plant_file(text), hans.clean_text(text, int),
  hans.require_member(uuid), hans.my_plants(), hans.member_gone_plants(), hans.household_plant_settings();

notify pgrst, 'reload schema';
commit;
