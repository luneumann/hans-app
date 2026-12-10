import { View } from "react-native";
import { Label, Text } from "./ui";

/** Offener Hinweis, dass Luki als Betreiber technisch herankäme (docs/PRD.md, Datenschutz). */
export function Privacy() {
  return (
    <View>
      <Label>Datenschutz</Label>
      <Text kind="small" tone="muted" style={{ paddingHorizontal: 4 }}>
        Eure Werte sieht nur euer Haushalt. Hans läuft auf Lukis Datenbank. Technisch könnte Luki dort hineinsehen, die App zeigt die Werte aber nur euch.
      </Text>
    </View>
  );
}
