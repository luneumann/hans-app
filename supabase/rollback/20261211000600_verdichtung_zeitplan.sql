-- Rückweg: tägliche Verdichtung abschalten. Schon gelöschte Einzelwerte gibt es nur noch in der Sicherung.
select cron.unschedule('hans-verdichtung');
