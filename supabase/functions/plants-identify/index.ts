// Edge Function "plants-identify": bestimmt eine Pflanze per Foto oder Artname über die Claude-API.
// Beschreibung: README.md in diesem Ordner und docs/PFLANZEN.md. Speichert nichts und protokolliert weder
// Foto noch Antwort. Der Schlüssel liegt als ANTHROPIC_API_KEY in den Supabase-Secrets.

import Anthropic from "npm:@anthropic-ai/sdk@1.25.0";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { ALLOWANCE_FUNCTION, allowanceArgs, readAllowance } from "./allowance.ts";
import { handle } from "./handler.ts";
import { identify } from "./identify.ts";

const apiKey = Deno.env.get("ANTHROPIC_API_KEY")?.trim();
// logLevel aus: Das SDK soll auch bei gesetztem ANTHROPIC_LOG keine Anfragen ausgeben
const claude = apiKey ? new Anthropic({ apiKey, logLevel: "off" }) : null;

/** Nur für die Mengengrenze */
const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
  db: { schema: "hans" },
});
/** Mit dem Token des Nutzers, damit auth.uid() gilt */
const asUser = (token: string) =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
    db: { schema: "hans" },
  });

Deno.serve((req) =>
  handle(req, {
    userId: async (token) => {
      const { data, error } = await asUser(token).auth.getUser(token);
      // 401 und 403: Token ungültig. Alles andere ist eine Störung
      if (error && error.status !== 401 && error.status !== 403) throw error;
      return data?.user?.id ?? null;
    },
    isMember: async (token, household) => {
      const { data, error } = await asUser(token).rpc("my_households");
      if (error) throw error;
      return Array.isArray(data) && data.includes(household.toLowerCase());
    },
    useAllowance: async (user) => readAllowance(await service.rpc(ALLOWANCE_FUNCTION, allowanceArgs(user))),
    identify: claude ? (input) => identify(claude, Anthropic, input) : null,
  })
);
