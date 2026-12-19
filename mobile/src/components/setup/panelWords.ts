import { Platform } from "react-native";
import { takesLonger, unreachable } from "@/lib/setup/texts";
import { PHONE, type Words } from "./steps";

/** Texte fürs Einrichten eines Panels, nach docs/PANEL-EINRICHTUNG.md. */
const android = Platform.OS === "android";
const nearby = Number(Platform.Version) >= 31 ? "Geräte in der Nähe" : "Standort";

export const PANEL: Words = {
  choose: { title: "Welches ist deins?", text: "Der Name steht groß auf dem Bildschirm.", missing: "Deins fehlt? Drück noch einmal die grüne Taste. Zeigt es schon ein Bild, halte sie 5 Sekunden." },
  searching: {
    search: { title: "Hans sucht dein Panel", text: `Bleib mit dem ${PHONE} in der Nähe.` },
    connect: { title: "Hans verbindet sich", text: "Das dauert ein paar Sekunden." },
    restart: { title: "Dein Panel startet neu", text: "Gleich kannst du ein anderes WLAN wählen." },
  },
  problems: {
    bt_off: { title: "Bluetooth ist aus", text: `Schalte es ${android ? "in den Schnelleinstellungen" : "im Kontrollzentrum"} ein, dann geht es hier weiter.` },
    bt_denied: { title: "Bluetooth ist nicht erlaubt", text: android
      ? `Nur so findet Hans dein Panel. Erlaube in den Einstellungen unter „Berechtigungen“ „${nearby}“.`
      : "Nur so findet Hans dein Panel. Erlaube es in den Einstellungen unter „Hans“.", settings: true },
    not_found: { title: "Kein Panel gefunden", text: "Drück kurz die grüne Taste am Panel. Zeigt es schon das Bild eines Haushalts, halte sie 5 Sekunden.", tips: [
      "Blinkt die Lampe nicht? Schalte das Panel am Schiebeschalter ein und steck USB-C an.",
      `Geh mit dem ${PHONE} näher heran.`,
    ] },
    lost: { title: "Die Verbindung ist abgerissen", text: "Geh näher an das Panel und versuch es noch einmal. Nach zehn Minuten endet die Einrichtung, dann hilft die grüne Taste." },
    update: { title: "Hans braucht ein Update", text: "Dein Panel ist neuer als diese App. Lade die neueste Version, dann geht es weiter.", again: "" },
    server: { title: "Das hat nicht geklappt", text: "Versuch es noch einmal." },
  },
  nets: {
    searching: "Dein Panel sucht jetzt nach WLAN.",
    none: "Stell das Panel näher an deinen Router.",
    unsupported: "kann das Panel nicht",
    band: "Fehlt deins? Das Panel kann nur 2,4 GHz. Das lässt sich im Router einschalten.",
  },
  password: `Es geht direkt an das Panel. Hans merkt es sich nur auf diesem ${PHONE}.`,
  joining: "Dein Panel verbindet sich",
  retrying: "Dein Panel versucht es weiter.",
  stuck: (later) => ({
    wifi_failed: { title: "Das WLAN antwortet nicht", text: "Prüf das Passwort und stell das Panel näher an den Router. Oder nimm ein anderes WLAN." },
    no_internet: { title: "Das WLAN hat kein Internet", text: "Sobald es wieder da ist, geht es hier von selbst weiter." },
    server_unreachable: unreachable("Dein Panel", later),
    unknown: takesLonger("Dein Panel", later),
  }),
};
