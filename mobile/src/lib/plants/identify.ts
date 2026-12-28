import type { Api } from "../api";
import { errorText } from "../errors";
import type { Identified, IdentifyInput } from "./plants";
import { NO_MATCH, NO_PLANT, NO_SPECIES } from "./texts";

/** Fragt die KI. Kommt nichts Brauchbares, steht in `text`, was zu tun ist. Wirft nie: Von Hand geht es immer weiter. */
export async function identify(api: Api, household: string, input: IdentifyInput | Promise<IdentifyInput>): Promise<{ found: Identified } | { text: string }> {
  let byPhoto = true;
  try {
    const what = await input;
    byPhoto = "image" in what;
    const found = await api.identify(household, what);
    if (found.candidates.length) return { found };
    return { text: !byPhoto ? NO_SPECIES : found.is_plant ? NO_MATCH : NO_PLANT };
  } catch (e) {
    return { text: errorText(e) };
  }
}
