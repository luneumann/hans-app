// Edge Function "release": nimmt ein signiertes Image für Sparrow oder Panel an, von release.sh im
// jeweiligen Ordner unter firmware/.
// Ablauf und Token: docs/UPDATES.md, „Releases und Kanäle“. Geschützt nur mit dem eigenen
// Release-Token (Hash im Secret HANS_RELEASE_TOKEN_SHA256), nie mit dem Service-Role-Key.
// Die Signatur wird hier selbst gegen die zwei zentralen öffentlichen Schlüssel geprüft.

import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { handle, importPublicKey, type Kind, type Store } from "./handler.ts";
import { PUBLIC_KEYS } from "./keys.ts";

const BUCKET = "hans-firmware";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
  db: { schema: "hans" },
});

const keys = (await Promise.all(PUBLIC_KEYS.map(importPublicKey))).filter((k): k is CryptoKey => k !== null);
if (keys.length !== PUBLIC_KEYS.length) console.error("release: öffentlicher Schlüssel ungültig");

// Für Sparrows ohne kind: So funktionieren ihre Releases auch ohne Migration 10
const target = (kind: Kind, hw: string, version: string) =>
  kind === "sparrow" ? { hw, version } : { kind, hw, version };

const store: Store = {
  async exists(kind, hw, version) {
    const { data, error } = await sb.rpc("release_exists", target(kind, hw, version));
    if (error) throw error;
    return data === true;
  },
  async upload(path, image) {
    const { error } = await sb.storage.from(BUCKET)
      .upload(path, image, { contentType: "application/octet-stream", upsert: true });
    if (error) throw error;
  },
  async remove(path) {
    await sb.storage.from(BUCKET).remove([path]);
  },
  async insert(r) {
    const { error } = await sb.from("firmware_releases").insert({ ...r, luki_at: new Date().toISOString() });
    if (error) throw error;
  },
  async promote(kind, hw, version) {
    const { data, error } = await sb.rpc("release_promote", target(kind, hw, version));
    if (error) throw error;
    return data;
  },
};

Deno.serve((req) => handle(req, { tokenSha256: Deno.env.get("HANS_RELEASE_TOKEN_SHA256"), keys }, store));
