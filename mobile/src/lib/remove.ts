/** Lässt sich das Gerät entfernen? null: Hans weiß es nicht, z. B. weil Migration 11 noch fehlt. */
export type Removable = boolean | null;

/** Geräte ohne eigenen Schlüssel. Sie ließen sich nicht neu koppeln. */
export const LOCKED_TEXT: Record<"sparrow" | "display", string> = {
  sparrow: "Dieser Sparrow hat noch die alte Firmware. Er ließe sich nicht wieder hinzufügen, deshalb geht Entfernen hier nicht.",
  display: "Dieses Panel hat noch die alte Firmware. Es ließe sich nicht wieder hinzufügen, deshalb geht Entfernen hier nicht.",
};
export const UNSURE_TEXT = "Hans kann nicht prüfen, ob sich dieses Gerät wieder hinzufügen lässt. Hat es noch die alte Firmware, entfern es nicht: Es käme nicht zurück.";

/** Gesperrt wird nur bei einem klaren Nein, bei Unklarheit gewarnt. */
export function removal(can: Removable, kind: "sparrow" | "display"): { locked: boolean; note: string | null } {
  if (can === false) return { locked: true, note: LOCKED_TEXT[kind] };
  return { locked: false, note: can === null ? UNSURE_TEXT : null };
}
