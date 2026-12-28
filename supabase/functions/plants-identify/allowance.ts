// Mengengrenze aus der Datenbank (Migration 13, Auftrag P1). Heißt die Funktion dort anders oder
// antwortet sie anders, ändert sich nur diese Datei.
//
// hans.take_identify_use(person uuid) returns jsonb, nur für die Service-Rolle. Prüft und zählt in einem:
//   {"status": "ok"}            gezählt, darf bestimmen
//   {"status": "user_limit"}    20 je Person und Tag erreicht
//   {"status": "total_limit"}   300 im Monat für alle erreicht

import type { Allowance } from "./handler.ts";

export const ALLOWANCE_FUNCTION = "take_identify_use";
export const allowanceArgs = (user: string) => ({ person: user });

/** Alles, was nicht eindeutig „erlaubt“ oder „Grenze erreicht“ heißt, ist ein Fehler */
export function readAllowance({ data, error }: { data: unknown; error: unknown }): Allowance {
  if (error) throw error;
  const status = (data as { status?: unknown } | null)?.status;
  if (status === "ok") return "ok";
  if (status === "user_limit") return "limit_user";
  if (status === "total_limit") return "limit_total";
  throw new Error("unexpected allowance reply");
}
