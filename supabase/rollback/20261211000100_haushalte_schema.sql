-- Rückweg: Haushalte, Geräte und ihre Messungen LÖSCHEN. Die alten Tabellen bleiben unberührt.
begin;
drop table hans.measurements_hourly, hans.measurements, hans.household_devices, hans.invites,
  hans.household_settings, hans.household_members, hans.households, hans.app_admins, hans.code_attempts;
drop function hans.device_household_changed(), hans.member_gone(),
  hans.my_devices(), hans.my_owned_households(), hans.my_households();
notify pgrst, 'reload schema';
commit;
