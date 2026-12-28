/** Hier ginge beim Wegspringen etwas verloren: ein halb eingerichtetes Gerät, ein Foto oder getippter Text. */
const BUSY = ["/setup", "/panel-setup", "/plant-new", "/plant-edit", "/plant-entry"];

type Now = {
  probe: boolean;
  /** undefined: noch unbekannt */
  user: { id: string } | null | undefined;
  path: string;
  households: { id: string }[] | null;
  selected: string | null;
  /** Die App zeigt „Pflanzen“ für den gewählten Haushalt */
  available: boolean;
};
export type Tap = { do: "wait" | "ignore" | "open" } | { do: "select"; household: string };

/** Was passiert nach dem Tippen auf eine Mitteilung? Beim Kaltstart kommt „wait“, bis Konto und Haushalt da sind. */
export function tapTarget(data: Record<string, unknown> | null | undefined, now: Now): Tap {
  if (data?.open !== "plants" || now.probe || now.user === null || BUSY.includes(now.path)) return { do: "ignore" };
  if (!now.user || !now.households) return { do: "wait" };
  if (!now.households.length) return { do: "ignore" };
  const home = data.household;
  if (typeof home === "string" && home !== now.selected && now.households.some((h) => h.id === home)) return { do: "select", household: home };
  return { do: now.available ? "open" : "wait" };
}
