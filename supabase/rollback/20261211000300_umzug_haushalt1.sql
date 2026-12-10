-- Rückweg: Spiegelung abschalten. Die alte Tabelle sensor_readings bleibt vollständig erhalten.
-- Ein schon angelegter Haushalt 1 und seine kopierten Messungen werden gelöscht, dazu seine Geräte.
begin;
drop trigger mirror_legacy_reading on hans.sensor_readings;
drop function hans.mirror_legacy_reading(), hans.adopt_legacy_home(text), hans.copy_legacy_history();
delete from hans.household_devices where id in (select device_id from hans.legacy_sparrows);
delete from hans.households where id in (select household_id from hans.legacy_home);
drop table hans.legacy_sparrows, hans.legacy_home;
commit;
