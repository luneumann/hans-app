-- Hans: „Testwohnung“ für das Prüfer-Konto von Apple und Google, mit zwei erfundenen Sparrows.
-- Im SQL Editor ausführen. PRUEFER-ADRESSE nur dort ersetzen, nie in dieser Datei.
-- Anleitung: docs/store/checkliste.md, Abschnitt 4.
--
-- Beliebig oft wiederholbar: Räumt die alte Testwohnung weg und legt sie neu an, auch nach „Konto
-- löschen“. Fasst nur den Haushalt mit der festen Kennung unten und die beiden Testgeräte an.
--
-- Die Werte reichen 90 Tage in die Zukunft, damit sie ohne Zeitplan immer frisch aussehen. Die App
-- blendet für das Prüfer-Konto alles aus, was noch nicht „gemessen“ ist. Danach neu ausführen.

begin;

do $$
declare
  adresse constant text := 'PRUEFER-ADRESSE';
  -- Kennungen vergibt sonst nur die Datenbank, kein Haushalt kann zufällig diese haben
  h constant uuid := '3f2ca462-7c83-403d-afea-087c3154515b';
  u uuid;
  d uuid;
  r record;
begin
  select id into u from auth.users where lower(email) = lower(btrim(adresse));
  if u is null then
    raise exception 'Kein Konto mit dieser Adresse. Zuerst unter Authentication → Users anlegen.';
  end if;
  if exists (select 1 from hans.app_admins where user_id = u) then
    raise exception 'Das ist ein Admin-Konto. Für die Prüfer ein eigenes Konto anlegen.';
  end if;

  delete from hans.household_devices
   where label in ('Testgerät 1', 'Testgerät 2') and (household_id is null or household_id = h);
  delete from hans.households where id = h;

  insert into hans.households (id, name) values (h, 'Testwohnung');
  insert into hans.household_members (household_id, user_id, role) values (h, u, 'owner');
  insert into hans.household_settings (household_id) values (h);

  for r in
    select * from (values ('Testgerät 1', 'Wohnzimmer', false, 21.4, 0.8, 47, 4),
                          ('Testgerät 2', 'Balkon',     true,   8.5, 3.5, 74, 9))
      as v(label, room, outdoor, t, swing, rh, rh_swing)
  loop
    -- Ein Schlüssel, den niemand kennt: Melden kann sich das Gerät nie, entfernen lässt es sich
    insert into hans.household_devices (kind, label, secret_hash, household_id, room_name, is_outdoor, paired_at, last_seen_at)
    values ('sparrow', r.label, hans.sha256_hex(hans.new_secret()), h, r.room, r.outdoor, now() - interval '7 days', now())
    returning id into d;
    -- Alle 15 Minuten ein Wert, am Nachmittag am wärmsten, dazu etwas Unruhe
    insert into hans.measurements (device_id, measured_at, temperature, humidity, pressure)
    select d, x.at,
           r.t + r.swing * x.day + 0.25 * sin(x.s / 2900) + 0.12 * sin(x.s / 700),
           r.rh - r.rh_swing * x.day + 1.5 * sin(x.s / 4100),
           1014 + 7 * sin(x.s / 90000)
      from (select at, extract(epoch from at)::float8 as s,
                   sin((extract(epoch from at)::float8 / 3600 - 9) / 24 * 2 * pi()) as day
              from generate_series(now() - interval '7 days', now() + interval '90 days', interval '15 minutes') at) x;
  end loop;
end;
$$;

commit;

-- Zur Kontrolle: zwei Zeilen, „frisch_bis“ in rund 90 Tagen
select h.name as haushalt, d.room_name as raum, count(m.*) as werte, max(m.measured_at)::date as frisch_bis
  from hans.household_devices d
  join hans.households h on h.id = d.household_id
  join hans.measurements m on m.device_id = d.id
 where d.label in ('Testgerät 1', 'Testgerät 2')
 group by 1, 2;
