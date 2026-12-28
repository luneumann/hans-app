import { memo } from "react";
import { SvgXml } from "react-native-svg";
import type { Plant } from "@/lib/plants/plants";
import { color } from "@/lib/theme";

/** Gezeichnete Pflanzen für alle ohne Foto, aus docs/design/pflanzen/bauen.mjs. Dunkle Blätter und ein blaues, wie bei Hans. */
const INK = color.ink, BLUE = color.accent, RIB = color.pressed, POT = color.surface, RIM = color.line, GREY = color.muted;
const leaf = (x: number, y: number, l: number, w: number, a: number, f: string = INK, extra = "") =>
  `<g transform="translate(${x} ${y}) rotate(${a})"><path fill="${f}" d="M0 0C${w} ${-l * .2} ${w} ${-l * .75} 0 ${-l}C${-w} ${-l * .75} ${-w} ${-l * .2} 0 0"/><path d="M0 ${-l * .08}V${-l * .85}" stroke="${RIB}" stroke-width="1.1" stroke-linecap="round"/>${extra && `<path d="${extra}" stroke="${RIB}" stroke-width="2.4" stroke-linecap="round"/>`}</g>`;
const stem = (d: string, c: string = INK) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`;
const pot = `<path fill="${POT}" d="M36 76h28l-3 24H39z"/><rect fill="${RIM}" x="33" y="71" width="34" height="8" rx="2.5"/>`;
const slit = "M5 -9L17 -11M5 -16L17 -20M-5 -9L-17 -11M-5 -16L-17 -20";
const DRAW = {
  monstera: () => stem("M50 73C48 58 38 52 30 47M50 73C51 55 50 45 50 36M50 73C53 58 62 52 70 46M50 73C46 65 38 64 28 66M50 73C55 66 64 65 73 67")
    + leaf(30, 49, 30, 17, -32, INK, slit) + leaf(70, 48, 30, 17, 34, INK, slit) + leaf(30, 67, 21, 11, -78, BLUE) + leaf(71, 68, 21, 11, 80) + leaf(50, 40, 34, 19, 2, INK, slit),
  einblatt: () => stem("M50 73C49 50 45 30 40 20M52 73C55 52 61 40 65 32", GREY) + [-62, -38, 40, 64].map((a, i) => leaf(50, 74, 42, 10, a, i === 1 ? BLUE : INK)).join("") + leaf(50, 74, 48, 11, -12) + leaf(51, 74, 46, 11, 16)
    + `<g fill="${POT}" stroke="${GREY}" stroke-width="1.2"><path d="M40 21C28 12 34 2 42 1C48 8 47 16 40 21"/><path d="M65 33C57 24 62 14 71 13C76 21 73 29 65 33"/></g>`,
  kaktus: () => `<g stroke-linecap="round" fill="none"><path d="M50 73V28" stroke="${INK}" stroke-width="19"/><path d="M50 58H71V42" stroke="${BLUE}" stroke-width="10" stroke-linejoin="round"/><path d="M50 51H31V37" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/><path d="M45 28V68M50 25V68M55 28V68" stroke="${RIB}" stroke-width="1" stroke-dasharray="1.5 5"/></g>`,
  bogenhanf: () => [[42, -13, 46], [58, 14, 48], [46, -4, 62], [54, 6, 66]].map(([x, a, l], i) => `<g transform="translate(${x} 74) rotate(${a})"><path fill="${i === 1 ? BLUE : INK}" d="M-5 0C-7 ${-l * .6} -4 ${-l * .85} 0 ${-l}C4 ${-l * .85} 7 ${-l * .6} 5 0z"/><path d="M-3 ${-l * .2}l3 -3 3 3M-4 ${-l * .4}l4 -3 4 3M-3 ${-l * .6}l3 -3 3 3" stroke="${RIB}" fill="none"/></g>`).join(""),
  efeu: () => stem("M48 73C36 48 20 58 19 88M52 73C62 48 80 54 82 84M50 73C47 58 53 48 47 34")
    + [[30, 60, -40], [20, 74, -70], [19, 90, -110], [40, 60, 20], [70, 58, 40], [80, 70, 80], [82, 86, 110], [60, 62, -15], [49, 52, 45], [48, 42, -45], [47, 38, 10]].map(([x, y, a], i) => leaf(x, y, 17, 10, a, i === 4 ? BLUE : INK)).join(""),
  basilikum: () => stem("M50 73V32M50 62L34 50M50 62L66 50M50 50L38 38M50 50L63 38")
    + [[34, 51, -75], [34, 51, -20], [66, 51, 75], [66, 51, 20], [38, 39, -65], [38, 39, -5], [63, 39, 65], [63, 39, 5], [50, 35, -28], [50, 35, 28], [50, 62, -55], [50, 62, 55]].map(([x, y, a], i) => leaf(x, y, 19, 10, a, i === 8 ? BLUE : INK)).join(""),
  pilea: () => [[50, 18, 11], [30, 28, 11], [70, 27, 12], [20, 47, 10], [80, 47, 10], [41, 41, 10], [61, 44, 11], [28, 63, 9], [72, 64, 9]].map(([x, y, r], i) => stem(`M50 74Q${(x + 50) / 2 + 2} ${y + 14} ${x} ${y}`, GREY) + `<circle cx="${x}" cy="${y}" r="${r}" fill="${i === 6 ? BLUE : INK}"/><circle cx="${x}" cy="${y}" r="1.6" fill="${RIB}"/>`).join(""),
};
type Kind = keyof typeof DRAW;
const MATCH: [RegExp, Kind][] = [
  [/monstera|fensterblatt|philodendr/i, "monstera"], [/spathiph|einblatt|calathea|anthuri/i, "einblatt"], [/kaktus|cact|cereus|opunti|mammillar|echinops/i, "kaktus"],
  [/bogenhanf|sansevier|trifasciata|aloe/i, "bogenhanf"], [/efeu|hedera|epipremnum|scindapsus/i, "efeu"], [/pilea|ufopflanze|peperomia/i, "pilea"],
];
export const drawingFor = (species: string | null, latin: string | null): Kind => MATCH.find(([r]) => r.test(`${species} ${latin}`))?.[1] ?? "basilikum";

export const Drawing = memo(function Drawing({ plant, width, height, square }: { plant: Pick<Plant, "species" | "speciesLatin">; width: number; height: number; square?: boolean }) {
  const xml = `<svg viewBox="${square ? "-12 -8 124 124" : "0 0 100 100"}" preserveAspectRatio="xMidYMax meet">${DRAW[drawingFor(plant.species, plant.speciesLatin)]()}${pot}</svg>`;
  return <SvgXml xml={xml} width={width} height={height} />;
});
