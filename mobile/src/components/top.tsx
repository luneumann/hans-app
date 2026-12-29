import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import type { ReactNode } from "react";
import type { ApiError } from "@/lib/errors";
import { useStore } from "@/lib/store";
import { radius, space } from "@/lib/theme";
import { Icon, IconButton, Text } from "./ui";

/** Kopfzeile beider Bereiche: Haushalt links, Knöpfe rechts. */
export function Top({ children }: { children?: ReactNode }) {
  const router = useRouter();
  const { household, households } = useStore();
  const several = (households?.length ?? 0) > 1;
  return (
    <View style={st.top}>
      <Pressable
        disabled={!several}
        onPress={() => router.push("/switch")}
        accessibilityRole={several ? "button" : "header"}
        accessibilityHint={several ? "Haushalt wechseln" : undefined}
        style={({ pressed }) => [st.name, pressed && { opacity: 0.6 }]}
      >
        <Text kind="title" numberOfLines={1} maxFontSizeMultiplier={1.6} style={{ flexShrink: 1 }}>{household?.name ?? "Hans"}</Text>
        {several && <Icon name="down" size={18} />}
      </Pressable>
      <View style={{ flexDirection: "row" }}>
        {children}
        {household && <IconButton name="gear" label="Haushalt" onPress={() => router.push("/household")} />}
      </View>
    </View>
  );
}

/** Steht über alten Werten, wenn das Laden scheitert. */
export function Banner({ error }: { error: ApiError | null }) {
  if (!error) return null;
  return (
    <View style={st.banner}>
      <Text kind="small" style={{ flex: 1 }} accessibilityRole="alert">
        {error.kind === "offline" ? "Keine Verbindung. Du siehst den letzten Stand." : error.message}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: space.l, paddingRight: space.s, minHeight: 52 },
  name: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1, minHeight: 44 },
  banner: { backgroundColor: "#fdf0cf", borderRadius: radius.m, padding: space.m, flexDirection: "row" },
});
