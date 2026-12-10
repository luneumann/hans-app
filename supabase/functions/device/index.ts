// Edge Function "device": einzige Schnittstelle für neue Sparrows und Displays.
// Beschreibung: docs/GERAETE-SCHNITTSTELLE.md. Die Prüfung des Geräteschlüssels und alle
// Regeln liegen in der SQL-Funktion hans.device_report, die nur die Service-Rolle aufrufen darf.

import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { handle } from "./handler.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
  db: { schema: "hans" },
});

Deno.serve((req) =>
  handle(req, async (device, secret, body) => {
    const { data, error } = await sb.rpc("device_report", { device, secret, body });
    if (error) throw error;
    return data;
  })
);
