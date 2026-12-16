import { ApiError, OFFLINE_TEXT } from "../errors";
import { parsePlaces, type Place } from "./places";

/** Ortssuche bei Open-Meteo, ohne Schlüssel und ohne Konto. Dorthin geht nur der getippte Text. */
export async function searchPlaces(text: string, get: typeof fetch = fetch): Promise<Place[]> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10_000);
  try {
    const res = await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(text)}&count=20&language=de&format=json`, { signal: ctl.signal })
      .catch(() => { throw new ApiError("offline", OFFLINE_TEXT); });
    const json = res.ok ? await res.json().catch(() => null) : null;
    if (!json) throw new ApiError("other", "Die Ortssuche antwortet gerade nicht. Versuch es gleich noch einmal.");
    return parsePlaces(json);
  } finally {
    clearTimeout(timer);
  }
}
