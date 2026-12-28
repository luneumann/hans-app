/**
 * Behaglichkeit wie auf dem Panel (server/utils/epaper/comfort.ts), gleiche Grenzen und Formeln.
 * Drinnen gelten 18,5–24 °C und 30–60 % als angenehm (Ziel 20 °C, von Luki festgelegt), draußen wird nicht bewertet.
 */
const T_LO = 18.5, T_HI = 24;
const RH_LO = 30, RH_HI = 60;
export const T_IDEAL = 20, RH_IDEAL = 45;

type Num = number | null;
export type Mood = "tired" | "okay" | "good" | "glowing";

/** 0–100, volle Punkte nur bei 20 °C und 45 %. */
export function comfortScore(t: Num, rh: Num): Num {
  if (t === null || rh === null) return null;
  return Math.round(Math.max(0, Math.min(100, 100 - Math.abs(t - T_IDEAL) * 6 - Math.abs(rh - RH_IDEAL) * 0.6)));
}

/** „angenehm“, „kühl und feucht“ … Ohne Feuchte zählt nur die Temperatur. */
export function comfortText(t: Num, rh: Num): string | null {
  if (t === null) return null;
  const flags: string[] = [];
  if (t < T_LO) flags.push("kühl");
  else if (t > T_HI) flags.push("warm");
  if (rh !== null && rh < RH_LO) flags.push("trocken");
  else if (rh !== null && rh > RH_HI) flags.push("feucht");
  return flags.length ? flags.join(" und ") : "angenehm";
}

/** Grenzen wie HansMascot.vue. */
export function moodFor(score: Num): Mood {
  if (score === null || score < 35) return "tired";
  if (score < 65) return "okay";
  if (score < 85) return "good";
  return "glowing";
}

/** Gefühlte Temperatur draußen, ab 27 °C mit Hitzeindex (NWS), darunter die gemessene. */
export function feelsLike(t: Num, rh: Num): Num {
  if (t === null || rh === null) return null;
  if (t < 27) return +t.toFixed(1);
  const f = (t * 9) / 5 + 32;
  let hi =
    -42.379 + 2.04901523 * f + 10.14333127 * rh - 0.22475541 * f * rh -
    0.00683783 * f * f - 0.05481717 * rh * rh + 0.00122874 * f * f * rh +
    0.00085282 * f * rh * rh - 0.00000199 * f * f * rh * rh;
  if (rh < 13 && f >= 80 && f <= 112) hi -= ((13 - rh) / 4) * Math.sqrt((17 - Math.abs(f - 95)) / 17);
  return +(((hi - 32) * 5) / 9).toFixed(1);
}

export function mean(values: Num[]): Num {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
