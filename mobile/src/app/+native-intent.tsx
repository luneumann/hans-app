import { parseInvite } from "@/lib/inviteText";
import { savePending } from "@/lib/pending";

/**
 * Startet die App erst durch einen Einladungslink, läge unter der Einladung keine Seite.
 * Deshalb normal starten und die Einladung merken, Übersicht oder Anmeldung machen damit weiter.
 */
export async function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  const token = initial && /invite/.test(path) ? parseInvite(path) : null;
  if (!token) return path;
  await savePending(token);
  return "/";
}
