-- Hans: Die alten Tabellen sind nur noch für Haushalt 1 lesbar.
-- Einspielen erst NACH hans.adopt_legacy_home(...), sonst bricht diese Migration ab.
-- Rückweg: supabase/rollback/20261211000400_alte_tabellen_sperren.sql
--
-- Restriktive Policies gelten zusätzlich zu den vorhandenen, die unverändert bleiben.
-- Anonymes Einfügen (Sparrows, Display, Nistkasten) bleibt wie bisher möglich.
-- Die Service-Rolle (E-Ink-Bild) ist von RLS nicht betroffen.

begin;

do $$
declare
  t regclass;
  x text;
begin
  if not exists (select 1 from hans.legacy_home g join hans.household_members m using (household_id)
                  where m.role = 'owner') then
    raise exception 'Haushalt 1 hat keinen Besitzer. Zuerst hans.adopt_legacy_home(...) ausführen';
  end if;
  foreach t in array array['hans.sensor_readings', 'hans.devices', 'public.birdhouse_visits']::regclass[]
  loop
    if not (select relrowsecurity and relkind in ('r', 'p') from pg_class where oid = t) then
      raise exception '% ist keine Tabelle mit eingeschalteter RLS', t;
    end if;
  end loop;
  -- Eine Sicht ohne security_invoker würde die Regeln umgehen
  select string_agg(c.oid::regclass::text, ', ') into x
    from pg_class c
   where c.relnamespace in ('hans'::regnamespace, 'public'::regnamespace) and c.relkind in ('v', 'm')
     and not coalesce('security_invoker=true' = any (c.reloptions) or 'security_invoker=on' = any (c.reloptions), false);
  if x is not null then
    raise exception 'Sicht ohne security_invoker: %', x;
  end if;
  -- Prüft eine vorhandene Regel beim Einfügen andere Tabellen, könnte die Sperre das Einfügen verhindern
  select string_agg(policyname, ', ') into x from pg_policies
   where (schemaname, tablename) in (('hans', 'sensor_readings'), ('hans', 'devices'), ('public', 'birdhouse_visits'))
     and cmd in ('INSERT', 'ALL') and with_check ~* '\mselect\M';
  if x is not null then
    raise exception 'Regel mit Unterabfrage, bitte erst prüfen: %', x;
  end if;
end;
$$;

create function hans.is_legacy_member() returns boolean
language sql stable security definer set search_path = hans, pg_temp as $$
  select exists (select 1 from legacy_home g join household_members m using (household_id)
                  where m.user_id = auth.uid());
$$;
revoke all on function hans.is_legacy_member() from public;
grant execute on function hans.is_legacy_member() to anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['hans.sensor_readings', 'hans.devices', 'public.birdhouse_visits']
  loop
    execute format('create policy home1_select on %s as restrictive for select to anon, authenticated
                    using ((select hans.is_legacy_member()))', t);
    execute format('create policy home1_update on %s as restrictive for update to anon, authenticated
                    using ((select hans.is_legacy_member())) with check ((select hans.is_legacy_member()))', t);
    execute format('create policy home1_delete on %s as restrictive for delete to anon, authenticated
                    using ((select hans.is_legacy_member()))', t);
    execute format('create policy home1_insert on %s as restrictive for insert to authenticated
                    with check ((select hans.is_legacy_member()))', t);
  end loop;
end;
$$;

notify pgrst, 'reload schema';

commit;
