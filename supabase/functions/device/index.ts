// Edge Function "device": einzige Schnittstelle für neue Sparrows und Displays.
// Beschreibung: docs/GERAETE-SCHNITTSTELLE.md und docs/UPDATES.md. Die Prüfung des
// Geräteschlüssels, alle Regeln und das Update-Angebot liegen in der SQL-Funktion
// hans.device_report, die nur die Service-Rolle aufrufen darf. Displays melden ohne ID über
// hans.display_report (Migration 10). Hier entsteht nur die signierte Download-URL.

import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { DOWNLOAD_SECONDS, handle } from "./handler.ts";

const BUCKET = "hans-firmware";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
  db: { schema: "hans" },
});

Deno.serve((req) =>
  handle(
    req,
    async (device, secret, body) => {
      const { data, error } = device === null
        ? await sb.rpc("display_report", { secret, body })
        : await sb.rpc("device_report", { device, secret, body });
      if (error) throw error;
      return data;
    },
    async (path) => {
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, DOWNLOAD_SECONDS);
      if (error) throw error;
      return data?.signedUrl ?? null;
    },
  )
);
