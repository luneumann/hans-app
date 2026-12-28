// Edge Function "plants-cron": Gieß-Erinnerungen verschicken und verwaiste Pflanzenfotos löschen.
// Beschreibung: README.md in diesem Ordner und docs/PFLANZEN.md. Aufgerufen nur vom Zeitplan der Datenbank
// (Migration 14), geschützt mit einem eigenen Geheimnis (Hash im Secret HANS_PLANTS_CRON_SHA256).

import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { type Deps, handle } from "./handler.ts";

const BUCKET = "hans-pflanzen";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
  db: { schema: "hans" },
});
async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb.rpc(name, args);
  if (error) throw error;
  return data as T;
}

const deps: Deps = {
  take: () => call("take_plant_reminders"),
  notePush: (accepted, gone, since) => call("note_push", { accepted, gone, since }),
  openTickets: () => call("open_push_tickets"),
  settleTickets: (done, gone) => call("settle_push_tickets", { done, gone }),
  orphans: (max_files) => call("orphan_plant_photos", { max_files }),
  removePhotos: async (paths) => {
    const { data, error } = await sb.storage.from(BUCKET).remove(paths);
    if (error) throw error;
    return data.length;
  },
  net: { fetch, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) },
};

Deno.serve((req) => handle(req, { secretSha256: Deno.env.get("HANS_PLANTS_CRON_SHA256") }, deps));
