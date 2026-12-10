-- Hans: Messwerte nach 30 Tagen zu Stundenwerten verdichten.
-- Legt nur die Funktion an und löscht noch nichts. Rückweg: supabase/rollback/20261211000500_verdichtung.sql
--
--   select * from hans.compact_measurements();        -- Trockenlauf, ändert nichts
--   select * from hans.compact_measurements(false);   -- ernst, NICHT umkehrbar

begin;

create function hans.compact_measurements(dry_run boolean default true)
returns table (tabelle text, zeilen_vorher bigint, zeilen_nachher bigint)
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  cutoff constant timestamptz := date_trunc('hour', now() - interval '30 days');
  before_m bigint; after_m bigint; before_s bigint; after_s bigint;
begin
  select count(*), count(distinct (device_id, date_trunc('hour', measured_at)))
    into before_m, after_m from measurements where measured_at < cutoff;
  select count(*), count(distinct (sparrow_id, metric, date_trunc('hour', recorded_at)))
    into before_s, after_s from sensor_readings where recorded_at < cutoff;

  if not dry_run then
    -- Neue Tabellen
    with del as (
      delete from measurements where measured_at < cutoff returning *
    )
    insert into measurements_hourly as h
    select device_id, date_trunc('hour', measured_at), count(*),
           avg(temperature), min(temperature), max(temperature),
           avg(humidity), min(humidity), max(humidity),
           avg(pressure), min(pressure), max(pressure),
           avg(light), min(light), max(light)
      from del group by 1, 2
    -- Nachzügler zu einer schon verdichteten Stunde: nach Anzahl gewichten
    on conflict (device_id, hour) do update set
      n = h.n + excluded.n,
      temperature_avg = coalesce((h.temperature_avg * h.n + excluded.temperature_avg * excluded.n) / (h.n + excluded.n), h.temperature_avg, excluded.temperature_avg),
      temperature_min = least(h.temperature_min, excluded.temperature_min),
      temperature_max = greatest(h.temperature_max, excluded.temperature_max),
      humidity_avg = coalesce((h.humidity_avg * h.n + excluded.humidity_avg * excluded.n) / (h.n + excluded.n), h.humidity_avg, excluded.humidity_avg),
      humidity_min = least(h.humidity_min, excluded.humidity_min),
      humidity_max = greatest(h.humidity_max, excluded.humidity_max),
      pressure_avg = coalesce((h.pressure_avg * h.n + excluded.pressure_avg * excluded.n) / (h.n + excluded.n), h.pressure_avg, excluded.pressure_avg),
      pressure_min = least(h.pressure_min, excluded.pressure_min),
      pressure_max = greatest(h.pressure_max, excluded.pressure_max),
      light_avg = coalesce((h.light_avg * h.n + excluded.light_avg * excluded.n) / (h.n + excluded.n), h.light_avg, excluded.light_avg),
      light_min = least(h.light_min, excluded.light_min),
      light_max = greatest(h.light_max, excluded.light_max);

    -- Alte Tabelle: eine Zeile je Sparrow, Messgröße und Stunde ersetzt die Einzelwerte.
    -- Stunden mit nur einer Zeile bleiben unberührt, ein zweiter Lauf ändert also nichts.
    with viele as (
      select s.sparrow_id, s.metric, date_trunc('hour', s.recorded_at) as hour
        from sensor_readings s where s.recorded_at < cutoff
       group by 1, 2, 3 having count(*) > 1
    ), del as (
      delete from sensor_readings s using viele v
       where s.recorded_at < cutoff and s.sparrow_id = v.sparrow_id and s.metric = v.metric
         and date_trunc('hour', s.recorded_at) = v.hour
      returning s.sparrow_id, s.metric, s.value, v.hour
    )
    insert into sensor_readings (sparrow_id, metric, value, recorded_at)
    select del.sparrow_id, del.metric, avg(del.value), del.hour from del group by 1, 2, 4;
  end if;

  return query values ('measurements → measurements_hourly', before_m, after_m),
                      ('sensor_readings', before_s, after_s);
end;
$$;
revoke all on function hans.compact_measurements(boolean) from public, anon, authenticated;

commit;
