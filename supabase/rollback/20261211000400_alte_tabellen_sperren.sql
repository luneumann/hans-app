-- Rückweg: Die alten Tabellen gelten wieder nur mit ihren ursprünglichen Regeln.
-- Vorher prüfen, dass kein Freund ein Konto hat: Danach gilt die Trennung dort nicht mehr.
begin;
do $$
declare
  t text;
begin
  foreach t in array array['hans.sensor_readings', 'hans.devices', 'public.birdhouse_visits']
  loop
    execute format('drop policy home1_select on %s', t);
    execute format('drop policy home1_update on %s', t);
    execute format('drop policy home1_delete on %s', t);
    execute format('drop policy home1_insert on %s', t);
  end loop;
end;
$$;
drop function hans.is_legacy_member();
notify pgrst, 'reload schema';
commit;
