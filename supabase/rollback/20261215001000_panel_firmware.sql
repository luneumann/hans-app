-- Rückweg: Panels mit neuer Firmware zeigen weiter ihr Bild, ihre Meldungen schlagen aber fehl und
-- sie bekommen keine Updates mehr. Panel-Releases verschwinden, ihre Images bleiben im Bucket.
-- Ein schon umgestelltes Panel behält seinen Schlüssel an der alten Zeile (Verlauf und Haushalt
-- bleiben). Mit der alten Firmware läuft es wie vorher.
begin;

drop function hans.takeover_legacy_display(text);
drop function hans.display_report(text, jsonb);
drop function hans.release_exists(text, text, text);
drop function hans.release_promote(text, text, text);

delete from hans.firmware_releases where kind = 'display';
alter table hans.firmware_releases drop constraint firmware_releases_size_check;
alter table hans.firmware_releases add constraint firmware_releases_size_check check (size between 1 and 1966080);
update storage.buckets set file_size_limit = 1966080 where id = 'hans-firmware';

notify pgrst, 'reload schema';
commit;
