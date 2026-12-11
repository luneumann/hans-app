import { useRouter } from "expo-router";
import { useSyncExternalStore } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBackend } from "@/lib/backend";
import { FAULTS } from "@/lib/probe";
import { color, font, space } from "@/lib/theme";
import { Icon, Text } from "./ui";

export function useFault() {
  const { probe } = useBackend();
  return useSyncExternalStore(probe?.watch ?? noop, probe?.fault ?? none);
}
const noop = () => () => {};
const none = () => null;

/** Steht in der Probe immer ganz oben. Antippen: auswählen, was schiefgehen soll. */
export function ProbeBar() {
  const router = useRouter();
  const { endProbe } = useBackend();
  const { top } = useSafeAreaInsets();
  const fault = useFault();
  const end = () => Alert.alert("Probe beenden?", "Alles aus der Probe verschwindet. Deine echten Daten sind unverändert.", [
    { text: "Weiter proben", style: "cancel" },
    { text: "Beenden", onPress: endProbe },
  ]);
  return (
    <View style={[st.bar, { paddingTop: top }]}>
      <Pressable onPress={() => router.navigate("/probe")} accessibilityRole="button" accessibilityHint="Auswählen, was schiefgehen soll" style={({ pressed }) => [st.left, pressed && { opacity: 0.6 }]}>
        <Text kind="small" numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semi, flexShrink: 1 }}>{fault ? `Probe: ${FAULTS[fault]}` : "Probe, alles erfunden"}</Text>
        <Icon name="down" size={16} />
      </Pressable>
      <Pressable onPress={end} accessibilityRole="button" accessibilityLabel="Probe beenden" style={({ pressed }) => [st.end, pressed && { opacity: 0.6 }]}>
        <Text kind="small" maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semi }}>Beenden</Text>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  bar: { backgroundColor: color.probe, flexDirection: "row", alignItems: "center", paddingLeft: space.l },
  left: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  end: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.l },
});
