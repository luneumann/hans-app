-- Rückweg: Displays verlieren Layout und Räume, Panels mit eigenem Schlüssel bekommen keinen
-- Code mehr. Die Display-Zeilen selbst bleiben in household_devices stehen.
begin;
drop function hans.set_display(uuid, smallint, uuid[]);
drop function hans.display_hello(text, smallint, boolean);
drop function hans.display_code(text, integer);
drop trigger display_household_changed on hans.household_devices;
drop function hans.display_household_changed();
drop table hans.display_settings;
drop index hans.household_devices_display_secret;
alter table hans.household_devices drop column code_round, drop column image_at;
notify pgrst, 'reload schema';
commit;
