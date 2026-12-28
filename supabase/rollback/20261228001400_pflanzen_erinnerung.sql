-- Rückweg: Zeitplan aus, keine Erinnerungen mehr, verwaiste Fotos bleiben liegen. Pflanzen, Logbuch,
-- Empfänger und schon Verschicktes bleiben. Die Edge Function darf stehen bleiben, niemand ruft sie mehr
-- auf. Die zwei Werte im Vault bleiben ebenfalls, sie werden beim nächsten Einspielen wieder gebraucht.
begin;

select cron.unschedule(jobname) from cron.job where jobname in ('hans-pflanzen-erinnerung', 'hans-pflanzen-fotos');
drop function hans.call_plants_cron(text), hans.orphan_plant_photos(int), hans.settle_push_tickets(text[], text[]),
  hans.open_push_tickets(), hans.note_push(jsonb, text[], timestamptz), hans.take_plant_reminders(timestamptz);
drop table hans.push_tickets;

notify pgrst, 'reload schema';
commit;
