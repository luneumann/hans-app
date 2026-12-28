/**
 * Handyfotos tragen oft Koordinaten mit sich. Hier fliegt alles raus, was nicht zum Bild selbst gehört: EXIF mit GPS,
 * XMP, IPTC, Kommentare und alles hinter dem Bildende (dort hängen manche Handys Videos an).
 * Bleibt übrig: JFIF, Farbprofil und die Bilddaten. Auch die Drehung aus dem EXIF geht verloren, das Bild muss
 * deshalb schon richtig herum gerechnet sein.
 */
export function stripJpeg(src: Uint8Array): Uint8Array {
  const bad = () => new Error("Kein lesbares JPEG");
  if (src[0] !== 0xff || src[1] !== 0xd8) throw bad();
  const keep: Uint8Array[] = [src.subarray(0, 2)];
  let i = 2;
  for (;;) {
    if (src[i] !== 0xff) throw bad();
    while (src[i + 1] === 0xff) i++; // Füllbytes
    const marker = src[i + 1];
    if (marker === undefined || marker === 0) throw bad();
    if (marker === 0xd9) { keep.push(src.subarray(i, i + 2)); break; }
    const end = i + 2 + (src[i + 2] << 8 | src[i + 3]);
    if (!(end >= i + 4 && end <= src.length)) throw bad();
    const icc = marker === 0xe2 && ascii(src, i + 4, 11) === "ICC_PROFILE";
    const jfif = marker === 0xe0 && ascii(src, i + 4, 4) === "JFIF";
    const adobe = marker === 0xee && ascii(src, i + 4, 5) === "Adobe"; // Farbmodell, ohne das stimmen die Farben nicht
    const extra = marker >= 0xe0 && marker <= 0xef || marker === 0xfe;
    if (!extra || icc || jfif || adobe) keep.push(src.subarray(i, end));
    i = end;
    if (marker !== 0xda) continue;
    // Bilddaten bis zum nächsten echten Marker
    const from = i;
    while (i < src.length && !(src[i] === 0xff && src[i + 1] !== 0 && src[i + 1] !== 0xff && !(src[i + 1] >= 0xd0 && src[i + 1] <= 0xd7))) i++;
    if (i >= src.length) throw bad();
    keep.push(src.subarray(from, i));
  }
  const out = new Uint8Array(keep.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of keep) { out.set(p, at); at += p.length; }
  return out;
}

function ascii(b: Uint8Array, at: number, n: number): string {
  return String.fromCharCode(...b.subarray(at, at + n));
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function fromBase64(text: string): Uint8Array {
  const raw = atob(text.replace(/\s/g, ""));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
export function toBase64(b: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < b.length; i += 3) {
    const n = b[i] << 16 | (b[i + 1] ?? 0) << 8 | (b[i + 2] ?? 0);
    parts.push(B64[n >> 18] + B64[n >> 12 & 63] + (i + 1 < b.length ? B64[n >> 6 & 63] : "=") + (i + 2 < b.length ? B64[n & 63] : "="));
  }
  return parts.join("");
}
