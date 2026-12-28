import { fromBase64, stripJpeg, toBase64 } from "./jpeg";
import { uuid } from "./plants";

/** Fertig zum Speichern: verkleinert, richtig herum, ohne Standort und andere Angaben. */
export type Photo = { id: string; big: Uint8Array; small: Uint8Array };

export const BIG = 1280, SMALL = 320, IDENTIFY = 1092;
export const MAX_BYTES = 300_000;

/** Rechnet ein Bild um, richtig herum. edge: längste Kante, kleinere Bilder bleiben. Antwort: JPEG als base64. */
export type Render = (uri: string, edge: number, quality: number) => Promise<string>;

/** Nimmt die beste Qualität, die unter die Grenze passt. Hilft das nicht, wird das Bild kleiner. */
async function shrink(render: Render, uri: string, edge: number, max: number): Promise<Uint8Array> {
  let best: Uint8Array | null = null;
  for (const [scale, quality] of [[1, 0.8], [1, 0.65], [1, 0.5], [0.8, 0.5], [0.6, 0.45]]) {
    best = stripJpeg(fromBase64(await render(uri, Math.round(edge * scale), quality)));
    if (best.length <= max) return best;
  }
  throw new Error("Das Foto lässt sich nicht klein genug machen");
}

export async function preparePhoto(render: Render, uri: string): Promise<Photo> {
  const big = await shrink(render, uri, BIG, MAX_BYTES);
  const small = await shrink(render, uri, SMALL, 60_000);
  return { id: uuid(), big, small };
}

/** Eigene, kleinere Fassung für die Bestimmung, ebenfalls ohne Angaben. */
export async function identifyImage(render: Render, uri: string): Promise<string> {
  return toBase64(await shrink(render, uri, IDENTIFY, MAX_BYTES));
}

export const photoPath = (household: string, plant: string, photo: Photo) => `${household}/${plant}/${photo.id}.jpg`;
/** Vorschaubild neben dem großen */
export const smallPath = (path: string) => path.replace(/\.jpg$/, "_klein.jpg");
export const dataUri = (b: Uint8Array) => `data:image/jpeg;base64,${toBase64(b)}`;
