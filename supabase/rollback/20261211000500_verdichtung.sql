-- Rückweg: Verdichtung entfernen. Schon gelöschte Einzelwerte gibt es nur noch in der Sicherung.
begin;
drop function hans.compact_measurements(boolean);
commit;
