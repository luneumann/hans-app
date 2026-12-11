-- Rückweg: Sparrows lassen sich nicht mehr über die App anmelden. Schon angemeldete bleiben und
-- melden weiter. Namen müssen danach wieder eindeutig sein: Bei doppelten behält das vom Admin
-- angelegte, sonst das älteste Gerät seinen Namen, die übrigen bekommen den Anfang ihrer ID
-- angehängt („Sparrow A3F2 1b9d6bcd“). Das bleibt auch nach erneutem Einspielen so.
begin;
drop function hans.register_sparrow(uuid, uuid, text, text, text, boolean);
drop index hans.household_devices_admin_label;
alter table hans.household_devices drop column registered_by;
update hans.household_devices d
   set label = left(d.label, 31) || ' ' || left(d.id::text, 8)
  from (select id, row_number() over (partition by label order by pair_code_hash is null, created_at, id) as nr
          from hans.household_devices) x
 where x.id = d.id and x.nr > 1;
alter table hans.household_devices add constraint household_devices_label_key unique (label);
notify pgrst, 'reload schema';
commit;
