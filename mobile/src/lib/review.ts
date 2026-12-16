/**
 * Das Prüfer-Konto von Apple und Google. Nur diese eine Adresse meldet sich mit Passwort an, alle
 * anderen mit einem Code. Ohne EXPO_PUBLIC_REVIEW_EMAIL gibt es den Weg nicht.
 * Die Adresse steckt lesbar in der App, das Passwort nirgends.
 */
export function isReviewer(email: string | null | undefined, address = process.env.EXPO_PUBLIC_REVIEW_EMAIL ?? ""): boolean {
  const wanted = address.trim().toLowerCase();
  return wanted !== "" && (email ?? "").trim().toLowerCase() === wanted;
}
