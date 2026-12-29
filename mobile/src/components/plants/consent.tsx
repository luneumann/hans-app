import { View } from "react-native";
import { Button, Text } from "@/components/ui";
import { CONSENT } from "@/lib/plants/texts";
import { space } from "@/lib/theme";

/** Steht vor der ersten Bestimmung. Ohne Zustimmung verlässt nichts das Handy Richtung KI. */
export function Consent({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return (
    <View style={{ gap: space.l }}>
      <Text kind="display" accessibilityRole="header" style={{ textAlign: "center" }}>{CONSENT.title}</Text>
      <Text tone="muted" style={{ textAlign: "center" }}>{CONSENT.text}</Text>
      <View style={{ gap: space.s }}>
        <Button title={CONSENT.yes} onPress={onYes} />
        <Button title={CONSENT.no} kind="quiet" onPress={onNo} />
      </View>
    </View>
  );
}
