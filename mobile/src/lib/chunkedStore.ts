/** Minimaler Schlüssel-Wert-Speicher, hier der iOS-Schlüsselbund. */
export type KV = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
};

const SIZE = 1800; // der Schlüsselbund verspricht nur 2048 Byte je Eintrag, eine Sitzung ist größer

/**
 * Speichert lange Werte in Stücken. Jeder neue Stand bekommt eigene Stücke (a/b), erst dann zeigt der
 * Eintrag `.meta` darauf: Bricht das Schreiben ab, gilt weiter der alte Stand.
 */
export function chunkedStore(kv: KV) {
  let queue: Promise<unknown> = Promise.resolve();
  const run = <T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.then(job, job);
    queue = next.catch(() => {});
    return next;
  };

  async function meta(key: string) {
    const m = (await kv.get(`${key}.meta`))?.match(/^([ab])(\d+)$/);
    return m ? { gen: m[1] as "a" | "b", n: Number(m[2]) } : null;
  }
  async function drop(key: string, m: { gen: string; n: number } | null) {
    if (m) for (let i = 0; i < m.n; i++) await kv.del(`${key}.${m.gen}${i}`);
  }

  return {
    getItem: (key: string) => run(async () => {
      const m = await meta(key);
      if (!m) return null;
      let s = "";
      for (let i = 0; i < m.n; i++) {
        const part = await kv.get(`${key}.${m.gen}${i}`);
        if (part === null) return null;
        s += part;
      }
      return decodeURIComponent(s);
    }),
    setItem: (key: string, value: string) => run(async () => {
      const old = await meta(key);
      const gen = old?.gen === "a" ? "b" : "a";
      const s = encodeURIComponent(value); // nur ASCII, also ein Byte je Zeichen
      const n = Math.max(1, Math.ceil(s.length / SIZE));
      for (let i = 0; i < n; i++) await kv.set(`${key}.${gen}${i}`, s.slice(i * SIZE, (i + 1) * SIZE));
      await kv.set(`${key}.meta`, `${gen}${n}`);
      await drop(key, old);
    }),
    removeItem: (key: string) => run(async () => {
      const m = await meta(key);
      await kv.del(`${key}.meta`);
      await drop(key, m);
    }),
  };
}
