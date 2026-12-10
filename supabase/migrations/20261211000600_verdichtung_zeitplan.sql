-- Hans: tägliche Verdichtung. Ab hier werden alte Einzelwerte jede Nacht unwiderruflich gelöscht.
-- Erst einspielen, wenn Sicherung, Trockenlauf und ein erster Lauf von Hand erledigt sind
-- (docs/DATENBANK-EINSPIELEN.md). Rückweg: supabase/rollback/20261211000600_verdichtung_zeitplan.sql

do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'cron') then
    raise exception 'Zuerst die Erweiterung pg_cron einschalten: Dashboard → Database → Extensions';
  end if;
end;
$$;

select cron.schedule('hans-verdichtung', '17 3 * * *', 'select hans.compact_measurements(false)');
