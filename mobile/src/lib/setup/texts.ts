/**
 * Texte für Sparrows und Panels, die angemeldet oder verbunden, aber noch nicht fertig sind.
 * VORLÄUFIG, Luki gibt sie noch frei. Sie stehen nur hier, damit sie sich leicht tauschen lassen.
 */
export const LATER = "Später weitermachen";

type Device = "Dein Sparrow" | "Dein Panel";
const ifLater = (later: boolean) => (later ? "Du kannst später weitermachen. " : "");

/** server_unreachable. later: Es gibt den Knopf „Später weitermachen“. */
export const unreachable = (it: Device, later: boolean) => ({
  title: "Hans erreicht den Server noch nicht",
  text: `${it} ist im WLAN und versucht es weiter. ${ifLater(later)}Verlangt das WLAN eine Anmeldeseite, wie im Hotel? Dann nimm ein anderes.`,
});

/** Frist um, aber niemand weiß, woran es liegt. Das Panel gehört hier oft noch zu keiner Wohnung. */
export const takesLonger = (it: Device, later: boolean) => ({
  title: "Das dauert länger als gedacht",
  text: `${it === "Dein Sparrow" ? "Dein Sparrow gehört schon zu deiner Wohnung. " : ""}${later ? "Du kannst später weitermachen." : "Schau später in der Übersicht, ob er misst."}`,
});

export const DISCARD = "Doch nicht hinzufügen";
export const DISCARD_ASK = {
  title: `${DISCARD}?`,
  text: "Er verschwindet aus deiner Wohnung. Willst du ihn später doch, steck ihn ans Ladekabel und such ihn neu.",
};

/** Benannt, meldet sich, hat aber noch nichts gemessen */
export const CONNECTED = {
  title: "Dein Sparrow ist verbunden",
  text: "Er hat aber noch nichts gemessen. Der erste Wert erscheint von selbst in der Übersicht.",
};

/** Übersicht und Raumseite */
export const ROOM = {
  connected: "verbunden, misst noch nichts",
  seen: (ago: string) => `noch keine Werte, zuletzt gemeldet ${ago}`,
  summary: "Verbunden, aber noch ohne Werte.",
  unfinished: "Dein neuer Sparrow ist verbunden.",
};
