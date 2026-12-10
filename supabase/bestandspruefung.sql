-- Hans: Bestandsprüfung, nur lesend. Ergebnis ist eine Zelle. Nicht ins Repo legen.
begin transaction read only;
select jsonb_pretty(jsonb_build_object(
  'version', current_setting('server_version'),
  'db_mb', pg_database_size(current_database()) / 1048576,
  'nutzer', (select count(*) from auth.users),
  'pg_cron', (select jsonb_agg(jsonb_build_object('v', default_version, 'an', installed_version))
              from pg_available_extensions where name = 'pg_cron'),
  'objekte', (select jsonb_agg(jsonb_build_object('s', n.nspname, 'n', c.relname, 'art', c.relkind,
       'eigner', pg_get_userbyid(c.relowner), 'rls', c.relrowsecurity, 'opt', c.reloptions,
       'mb', pg_total_relation_size(c.oid) / 1048576, 'acl', c.relacl::text))
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('hans','public') and c.relkind in ('r','p','v','m')),
  'spalten', (select jsonb_agg(jsonb_build_array(table_schema, table_name, column_name, data_type,
       is_nullable, column_default, is_identity) order by table_schema, table_name, ordinal_position)
     from information_schema.columns where table_schema in ('hans','public')),
  'constraints', (select jsonb_agg(jsonb_build_array(conrelid::regclass::text, conname, pg_get_constraintdef(oid)))
     from pg_constraint where connamespace in (select oid from pg_namespace where nspname in ('hans','public'))),
  'indizes', (select jsonb_agg(indexdef) from pg_indexes where schemaname in ('hans','public')),
  'policies', (select jsonb_agg(to_jsonb(p)) from pg_policies p where schemaname in ('hans','public')),
  'trigger', (select jsonb_agg(pg_get_triggerdef(oid)) from pg_trigger
     where not tgisinternal and tgrelid in (select c.oid from pg_class c join pg_namespace n
       on n.oid = c.relnamespace where n.nspname in ('hans','public'))),
  'funktionen', (select jsonb_agg(jsonb_build_object('s', n.nspname, 'n', p.proname, 'definer', p.prosecdef,
       'acl', p.proacl::text)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('hans','public')),
  'event_trigger', (select jsonb_agg(jsonb_build_array(evtname, evtevent, evtenabled, evtfoid::regproc::text))
     from pg_event_trigger),
  'default_rechte', (select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),
       defaclnamespace::regnamespace::text, defaclobjtype, defaclacl::text)) from pg_default_acl),
  'realtime', (select jsonb_agg(jsonb_build_array(schemaname, tablename)) from pg_publication_tables
     where pubname = 'supabase_realtime'),
  'alte_geraete', (select jsonb_agg(to_jsonb(d)) from hans.devices d),
  'messungen', (select jsonb_agg(to_jsonb(m)) from (select sparrow_id, metric, count(*) n,
       min(recorded_at) von, max(recorded_at) bis,
       count(*) filter (where recorded_at < now() - interval '30 days') aelter_30t
     from hans.sensor_readings group by 1, 2 order by 1, 2) m)
)) as bestand;
rollback;
