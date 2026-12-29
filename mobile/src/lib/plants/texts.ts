import type { Candidate, Light, LogKind, Toxicity } from "./plants";

/** Texte des Bereichs „Pflanzen“, die an mehreren Stellen oder in Tests gebraucht werden. Vorläufig bis zur Freigabe durch Luki. */
export const AI_NOTE = "Vorschlag einer KI, bitte prüfen.";
export const PHOTO_GOES = "Zum Bestimmen geht das Foto an Anthropic in den USA und anderen Ländern.";
export const CONSENT = {
  title: "Darf Hans nachschauen?",
  text: "Zum Bestimmen geht dein Foto an Anthropic, eine Firma für KI. Gespeichert wird es in den USA, ausgewertet auch in anderen Ländern in Europa, Asien und Australien. Trägst du die Art selbst ein und willst einen Steckbrief, geht nur ihr Name dorthin. Dein Name und deine E-Mail-Adresse gehen nicht mit.",
  yes: "Einverstanden",
  no: "Lieber selbst eintragen",
};

export const LIGHT_TEXT: Record<Light, string> = { full_sun: "sonnig", bright: "hell", partial: "halbschattig", low: "schattig" };
export const SURE_TEXT: Record<Candidate["confidence"], string> = { high: "sehr sicher", medium: "möglich", low: "eher nicht" };

/** Immer als ungeprüft gekennzeichnet und nie „ungiftig“. */
export const TOXIC_LABEL = "Giftigkeit ungeprüft";
export const TOXIC_TEXT: Record<Toxicity, string> = {
  toxic: "Laut KI giftig für Menschen oder Haustiere.",
  irritant: "Laut KI reizt sie Haut oder Schleimhäute.",
  unknown: "Die KI weiß dazu nichts Sicheres. Halte sie vorsichtshalber von Kindern und Tieren fern.",
};

export const LOG_TEXT: Record<LogKind, string> = { watered: "Gegossen", treated: "Behandelt", note: "Notiz" };
export const MY_NAME = "Wie heißt du für die anderen?";

const BY_HAND = "Oder trag die Art selbst ein.";
const NOT_SEEN = `Hans erkennt die Pflanze nicht. Nimm bei Tageslicht ein neues Foto auf. ${BY_HAND}`;
export const NO_PLANT = `Auf dem Foto sieht Hans keine Pflanze. Nimm ein neues auf. ${BY_HAND}`;
export const NO_MATCH = NOT_SEEN;
export const NO_SPECIES = "Zu dieser Art findet Hans nichts. Prüf die Schreibweise oder mach ohne Steckbrief weiter.";
/** Fehlercodes von supabase/functions/plants-identify. Anlegen von Hand geht immer. photo: ob ein Foto oder nur der Name der Art geschickt wurde. */
export function identifyText(code: string, photo = true): string {
  const go = photo ? "Trag die Art selbst ein." : "Mach erst einmal ohne Steckbrief weiter.";
  switch (code) {
    case "limit_user": return `Für heute hast du alle 20 Bestimmungen verbraucht. ${go}`;
    case "limit_total": return `Für diesen Monat sind alle Bestimmungen verbraucht. ${go}`;
    case "too_large": case "unsupported_image": case "bad_request": return photo ? `Mit diesem Foto klappt es nicht. Nimm ein neues auf. ${BY_HAND}` : NO_SPECIES;
    case "refused": return photo ? NOT_SEEN : NO_SPECIES;
    case "schema_failed": case "truncated": case "invalid_result": case "overloaded": case "timeout": case "server_error":
      return `Die Bestimmung hat gerade nicht geantwortet. Versuch es gleich noch einmal. ${photo ? BY_HAND : "Oder mach ohne Steckbrief weiter."}`;
    default: return `Die Bestimmung ist gerade nicht verfügbar. ${go}`;
  }
}

export const PLANT_GONE = "Diese Pflanze gibt es nicht mehr, oder du gehörst nicht mehr zum Haushalt.";
export const ENTRY_GONE = "Diesen Eintrag gibt es nicht mehr.";
export const PHOTO_FAILED = "Das Foto ließ sich nicht speichern. Versuch es gleich noch einmal.";
export const PHOTO_LIMIT = "Mehr als 300 Fotos passen nicht hinein.";
export const OFTEN = "Sie braucht öfter Wasser, als ihr Gießtage habt. Schau zwischendurch nach ihr.";

// Erinnerung. Der Text der Mitteilung selbst steht in supabase/functions/plants-cron/handler.ts
export const REMIND_ELSEWHERE = "Dieses Handy erinnert noch nicht. Das schaltest du unter „Gießtage“ ein.";
export const PUSH_BLOCKED = "Dein Handy erlaubt Hans keine Mitteilungen. Das änderst du in den Einstellungen.";
export const pushDetail = (hour: number) => `am Gießtag um ${hour} Uhr, wenn noch niemand gegossen hat`;
