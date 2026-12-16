-- Rückweg: entfernt nur die Funktion. Schon übernommener Verlauf bleibt beim neuen Sparrow, der alte
-- Eintrag kommt nicht zurück.
begin;

drop function hans.takeover_legacy_sparrow(text);

commit;
