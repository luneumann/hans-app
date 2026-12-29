/** Signierte Adressen gelten eine Stunde. Merkt sie sich etwas kürzer und fragt gebündelt. */
const KEEP_MS = 50 * 60_000;

export function createUrls(load: (paths: string[]) => Promise<Record<string, string>>, clock: () => number = Date.now) {
  const known = new Map<string, { url: string; until: number }>();
  let batch: { paths: Set<string>; done: Promise<Record<string, string>> } | null = null;
  return async function url(path: string): Promise<string | null> {
    const hit = known.get(path);
    if (hit && hit.until > clock()) return hit.url;
    if (!batch) {
      const paths = new Set<string>();
      batch = { paths, done: new Promise((ok) => setTimeout(ok, 0)).then(() => { batch = null; return load([...paths]); }) };
    }
    batch.paths.add(path);
    const found = (await batch.done.catch(() => ({}) as Record<string, string>))[path];
    if (!found) return null;
    known.set(path, { url: found, until: clock() + KEEP_MS });
    return found;
  };
}
