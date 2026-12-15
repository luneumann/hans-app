-- Hans: E-Ink-Displays je Haushalt. Layout, gewählte Räume, Zuordnung per Code.
-- Einspielen nach 20261211000700, unabhängig von 20261211000600 (Verdichtung) und
-- 20261214000900 (Firmware-Updates): läuft davor und danach.
-- Rückweg: supabase/rollback/20261214000800_displays.sql
--
-- Baut auf household_devices auf: Ein Display ist dort eine Zeile mit kind = 'display', der
-- Geräteschlüssel steht wie bei den Sparrows nur als sha256 in secret_hash. Zugeordnet wird mit
-- dem vorhandenen claim_device und dem vorhandenen pair_code_hash, entfernt mit remove_device,
-- der Wetterort steht schon in household_settings (set_weather_place). Neu sind nur:
--   - display_settings: Layout und gewählte Räume je Display
--   - display_hello: der Server fragt damit für ein Panel nach (nur Service-Rolle)
--   - set_display: Layout und Räume aus der App setzen (nur Besitzer)
--
-- Ablauf für ein neues Panel: Es schickt seinen Schlüssel (64 Zeichen Hex) an /api/epaper.png.
-- Der Server ruft display_hello. Kennt die Datenbank den Schlüssel nicht, legt sie das Display
-- ohne Haushalt an. Solange es keinem Haushalt gehört, bekommt der Server einen Code zum
-- Anzeigen. Der Code wird aus Schlüssel und Runde berechnet, gespeichert ist nur sein Hash.
-- Die App ordnet das Display mit claim_device(code, haushalt, raum) zu. Danach ist der Code
-- verbraucht: Wird das Display wieder entfernt, zeigt es einen neuen.

begin;

do $$
begin
  if to_regprocedure('hans.register_sparrow(uuid,uuid,text,text,text,boolean)') is null then
    raise exception 'Zuerst 20261211000700_sparrow_anmeldung.sql einspielen';
  end if;
  if to_regclass('hans.display_settings') is not null then
    raise exception 'Migration 8 ist schon eingespielt, es wurde nichts geändert';
  end if;
end;
$$;

-- Runde des Codes: Mit jeder Zuordnung eine weiter, damit ein alter Code nicht mehr passt
-- image_at: letzter Bildabruf. Nicht last_seen_at, denn daran bremst device_report, und ein
-- Panel soll direkt nach dem Bild auch seine Messung melden können.
alter table hans.household_devices
  add column code_round integer not null default 0,
  add column image_at   timestamptz;
grant select (image_at) on hans.household_devices to authenticated;

-- Ein Schlüssel gehört zu höchstens einem Display
create unique index household_devices_display_secret on hans.household_devices (secret_hash)
  where kind = 'display';

-- Einstellungen je Display ------------------------------------------------------------------
-- layout 1: drei Räume und drei Tage Wetter (Lukis Entwurf), layout 2: das bisherige Bild.
-- rooms: IDs der Sparrows für Layout 1, in Anzeigereihenfolge. Leer heißt: der Server wählt.
-- Ein Draußen-Sparrow kommt immer dazu, wenn der Haushalt einen hat (macht der Server).
create table hans.display_settings (
  device_id  uuid primary key references hans.household_devices on delete cascade,
  layout     smallint not null default 1 check (layout in (1, 2)),
  rooms      uuid[] not null default '{}' check (cardinality(rooms) <= 3),
  updated_at timestamptz not null default now()
);

alter table hans.display_settings enable row level security;
revoke all on hans.display_settings from public, anon, authenticated;
grant all on hans.display_settings to service_role;
grant select on hans.display_settings to authenticated;
-- Lesen dürfen alle Mitglieder des Haushalts, geschrieben wird nur über set_display
create policy display_settings_read on hans.display_settings for select to authenticated
  using (device_id in (select hans.my_devices()));

-- Wechselt ein Display den Haushalt, gehen Layout und Räume mit, denn die Räume gehören dem
-- alten Haushalt. Bei einer Zuordnung ist der Code verbraucht: neue Runde, Hash weg.
create function hans.display_household_changed() returns trigger
language plpgsql security definer set search_path = hans, pg_temp as $$
begin
  delete from display_settings where device_id = old.id;
  if new.household_id is not null then
    new.code_round := old.code_round + 1;
    new.pair_code_hash := null;
  end if;
  return new;
end;
$$;
create trigger display_household_changed before update on hans.household_devices
  for each row when (old.kind = 'display' and old.household_id is distinct from new.household_id)
  execute function hans.display_household_changed();

-- Code fürs Panel ---------------------------------------------------------------------------
-- 8 Zeichen ohne Verwechslungsgefahr (40 Bit), aus Schlüssel und Runde berechnet. So bleibt er
-- zwischen zwei Bildern gleich, ohne dass er irgendwo im Klartext liegt.
create function hans.display_code(secret text, round integer) returns text
language plpgsql immutable set search_path = hans, pg_temp as $$
declare
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw bytea := decode(sha256_hex('hans-display-code:' || round || ':' || secret), 'hex');
  res text := '';
begin
  for i in 0..7 loop
    res := res || substr(abc, get_byte(raw, i) % 32 + 1, 1);
  end loop;
  return res;
end;
$$;

-- Nur für den Server (Service-Rolle). legacy = true heißt: Der Server hat den alten globalen
-- EPAPER_TOKEN erkannt, gemeint ist Lukis bisheriges Panel aus dem Umzug (hallway).
-- status: paired (mit device_id, household_id, layout, rooms, legacy_home)
--       | unpaired (mit code) | unknown | busy
create function hans.display_hello(secret text, battery smallint default null, legacy boolean default false)
returns jsonb
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  dev household_devices;
  st  display_settings;
  bat smallint := case when battery between 0 and 100 then battery end;
  code text;
begin
  if legacy then
    select d.* into dev from legacy_sparrows l join household_devices d on d.id = l.device_id
     where l.sparrow_id = 'hallway' and d.kind = 'display'
     for update of d;
    if not found then
      return jsonb_build_object('status', 'unknown');
    end if;
  else
    if secret is null or secret !~ '^[0-9a-f]{64}$' then
      return jsonb_build_object('status', 'unknown');
    end if;
    select * into dev from household_devices
     where kind = 'display' and secret_hash = sha256_hex(secret) for update;
    if not found then
      -- Nie zugeordnete Panels, die seit 30 Tagen nicht gefragt haben, räumen wir hier weg.
      -- Meldet sich eins doch wieder, wird es neu angelegt. War ein Panel schon zugeordnet,
      -- bleibt die Zeile, sonst ginge die Runde verloren und sein erster Code gälte wieder.
      delete from household_devices where kind = 'display' and household_id is null
         and code_round = 0 and image_at < now() - interval '30 days';
      -- Neues Panel. Gegen Fluten: höchstens 30 neue je Stunde und 500 ohne Haushalt insgesamt.
      if (select count(*) from household_devices where kind = 'display' and household_id is null
            and created_at > now() - interval '1 hour') >= 30
         or (select count(*) from household_devices where kind = 'display' and household_id is null) >= 500 then
        return jsonb_build_object('status', 'busy');
      end if;
      insert into household_devices (kind, label, secret_hash)
      values ('display', 'Display ' || upper(left(sha256_hex(secret), 8)), sha256_hex(secret))
      on conflict (secret_hash) where kind = 'display' do nothing;
      select * into dev from household_devices
       where kind = 'display' and secret_hash = sha256_hex(secret) for update;
    end if;
  end if;

  update household_devices set image_at = clock_timestamp(), battery_pct = coalesce(bat, battery_pct)
   where id = dev.id;

  if dev.household_id is null then
    if legacy then
      return jsonb_build_object('status', 'unknown');
    end if;
    code := display_code(secret, dev.code_round);
    if dev.pair_code_hash is distinct from sha256_hex(code) then
      update household_devices set pair_code_hash = sha256_hex(code) where id = dev.id;
    end if;
    return jsonb_build_object('status', 'unpaired', 'code', code);
  end if;

  select * into st from display_settings where device_id = dev.id;
  return jsonb_build_object(
    'status', 'paired',
    'device_id', dev.id,
    'household_id', dev.household_id,
    'layout', coalesce(st.layout, 1),
    'rooms', to_jsonb(coalesce(st.rooms, '{}'::uuid[])),
    -- Nur Haushalt 1 sieht Vogelzahlen (Nistkasten-Pi meldet bisher nur dorthin)
    'legacy_home', exists (select 1 from legacy_home where household_id = dev.household_id));
end;
$$;

-- Layout und Räume aus der App ----------------------------------------------------------------
-- rooms: bis zu drei Sparrows desselben Haushalts, Reihenfolge = Spalten. Leer = Server wählt.
create function hans.set_display(device uuid, layout smallint, rooms uuid[] default '{}')
returns void
language plpgsql security definer set search_path = hans, pg_temp as $$
declare
  h  uuid;
  rs uuid[] := coalesce(rooms, '{}');
begin
  select household_id into h from household_devices where id = device and kind = 'display';
  perform require_owner(h);
  if layout is null or layout not in (1, 2) then
    raise exception 'Layout muss 1 oder 2 sein' using errcode = '22023';
  end if;
  if cardinality(rs) > 3 or cardinality(rs) <> (select count(distinct r) from unnest(rs) r)
     or exists (select 1 from unnest(rs) r where not exists (
       select 1 from household_devices d where d.id = r and d.household_id = h and d.kind = 'sparrow')) then
    raise exception 'Höchstens drei verschiedene Räume dieses Haushalts' using errcode = '22023';
  end if;
  insert into display_settings (device_id, layout, rooms, updated_at)
  values (device, set_display.layout, rs, now())
  on conflict (device_id) do update set layout = excluded.layout, rooms = excluded.rooms, updated_at = now();
end;
$$;

revoke all on function hans.display_household_changed(), hans.display_code(text, integer),
  hans.display_hello(text, smallint, boolean), hans.set_display(uuid, smallint, uuid[])
  from public, anon, authenticated;
grant execute on function hans.display_hello(text, smallint, boolean) to service_role;
grant execute on function hans.set_display(uuid, smallint, uuid[]) to authenticated;

-- Lukis bisheriges Panel: bleibt beim bisherigen Bild (Layout 2) ----------------------------
insert into hans.display_settings (device_id, layout)
select l.device_id, 2
  from hans.legacy_sparrows l join hans.household_devices d on d.id = l.device_id
 where l.sparrow_id = 'hallway' and d.kind = 'display' and d.household_id is not null
on conflict (device_id) do nothing;

notify pgrst, 'reload schema';

commit;
