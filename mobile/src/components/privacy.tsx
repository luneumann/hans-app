import { Linking, Pressable, View } from "react-native";
import { PRIVACY_URL } from "@/lib/site";
import { Label, Text } from "./ui";

/** Offener Hinweis, dass Luki als Betreiber technisch herankäme (docs/PRD.md, Datenschutz). */
export function Privacy() {
  return (
    <View>
      <Label>Datenschutz</Label>
      <Text kind="small" tone="muted" style={{ paddingHorizontal: 4 }}>
        Eure Werte sieht nur euer Haushalt. Hans läuft auf Lukis Datenbank. Technisch könnte Luki dort hineinsehen, die App zeigt die Werte aber nur euch.
      </Text>
      <PrivacyLink />
    </View>
  );
}

/** Öffnet die Datenschutzerklärung im Browser. Ohne EXPO_PUBLIC_SITE_URL gibt es keinen Link. */
export function PrivacyLink({ center }: { center?: boolean }) {
  if (!PRIVACY_URL) return null;
  const url = PRIVACY_URL;
  return (
    <Pressable onPress={() => { Linking.openURL(url).catch(() => {}); }} accessibilityRole="link"
      style={({ pressed }) => [{ minHeight: 44, justifyContent: "center", paddingHorizontal: 4, alignSelf: center ? "center" : "flex-start" }, pressed && { opacity: 0.6 }]}>
      <Text kind="small" tone="accent">Datenschutzerklärung</Text>
    </Pressable>
  );
}
