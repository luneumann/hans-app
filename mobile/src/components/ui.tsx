import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Switch, Text as RNText, TextInput, useWindowDimensions, View, type ScrollViewProps, type TextInputProps, type TextProps, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { useBackend } from "@/lib/backend";
import { color, font, radius, space } from "@/lib/theme";

/** Ab hier (große Schrift) stapeln sich Zeilen statt nebeneinander zu stehen. */
export function useBigText() {
  return useWindowDimensions().fontScale >= 1.5;
}

const TEXT = {
  display: { fontFamily: font.semi, fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  title: { fontFamily: font.semi, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: font.body, fontSize: 16, lineHeight: 23 },
  strong: { fontFamily: font.medium, fontSize: 17, lineHeight: 23 },
  small: { fontFamily: font.body, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: font.mono, fontSize: 12, lineHeight: 16, letterSpacing: 1.2, textTransform: "uppercase" as const },
};

export function Text({ kind = "body", tone = "ink", style, ...rest }: TextProps & { kind?: keyof typeof TEXT; tone?: "ink" | "muted" | "bad" | "accent" | "onAccent" }) {
  const tint = { ink: color.ink, muted: color.muted, bad: color.badInk, accent: color.accent, onAccent: color.onAccent }[tone];
  return <RNText maxFontSizeMultiplier={kind === "display" ? 1.7 : 2.4} {...rest} style={[TEXT[kind], { color: tint }, style]} />;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text kind="label" tone="muted" accessibilityRole="header" style={{ paddingHorizontal: space.xs, marginBottom: space.s }}>{children}</Text>;
}

const ICONS = {
  back: <Path d="M15 5l-7 7 7 7" />,
  close: <Path d="M6 6l12 12M18 6L6 18" />,
  down: <Path d="M6 9l6 6 6-6" />,
  up: <Path d="M6 15l6-6 6 6" />,
  right: <Path d="M9 5l7 7-7 7" />,
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  pencil: <Path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  minus: <Path d="M5 12h14" />,
  drop: <Path d="M12 3.5C8.5 8 6 11 6 14.5a6 6 0 0 0 12 0C18 11 15.5 8 12 3.5z" />,
  calendar: <Path d="M5 6h14v14H5zM5 10.5h14M9 3.5V7M15 3.5V7" />,
  leaf: <Path d="M5 19C4 10 9 5 19 5c0 10-5 15-14 14zM5 19l8-8" />,
  warmth: <Path d="M10 13.5V5.5a2 2 0 0 1 4 0v8a4 4 0 1 1-4 0zM12 9v8" />,
  sun: (
    <>
      <Circle cx={12} cy={12} r={4} />
      <Path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </>
  ),
  gear: (
    <>
      <Circle cx={12} cy={12} r={3} />
      <Circle cx={12} cy={12} r={7} />
      <Path d="M12 5V2.5M12 21.5V19M5 12H2.5M21.5 12H19M7.05 7.05L5.3 5.3M18.7 18.7l-1.75-1.75M7.05 16.95L5.3 18.7M18.7 5.3l-1.75 1.75" />
    </>
  ),
};
export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, tint = color.ink }: { name: IconName; size?: number; tint?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={tint} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {ICONS[name]}
    </Svg>
  );
}

export function IconButton({ name, label, onPress, tint }: { name: IconName; label: string; onPress: () => void; tint?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.round, pressed && { backgroundColor: color.pressed }]}>
      <Icon name={name} tint={tint} />
    </Pressable>
  );
}

/** Beim Laden Spinner statt Text, gleiche Größe, gesperrt. */
export function Button({ title, onPress, loading, disabled, kind = "primary", style }: {
  title: string; onPress: () => void; loading?: boolean; disabled?: boolean; kind?: "primary" | "quiet" | "danger"; style?: ViewStyle;
}) {
  const bg = { primary: color.accent, quiet: color.accentSoft, danger: color.badInk }[kind];
  const tone = kind === "quiet" ? "accent" : "onAccent";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      style={({ pressed }) => [s.button, { backgroundColor: bg }, disabled && !loading && { opacity: 0.4 }, pressed && { opacity: 0.75 }, style]}
    >
      <Text kind="strong" tone={tone} style={[{ textAlign: "center" }, loading && { opacity: 0 }]}>{title}</Text>
      {loading && <ActivityIndicator style={StyleSheet.absoluteFill} color={kind === "quiet" ? color.accent : color.onAccent} />}
    </Pressable>
  );
}

export function TextButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [{ minHeight: 44, justifyContent: "center", paddingHorizontal: space.s }, pressed && { opacity: 0.6 }]}>
      <Text kind="strong" tone="accent" style={{ textAlign: "center" }}>{title}</Text>
    </Pressable>
  );
}

export function ErrorText({ children }: { children?: string | null }) {
  return children ? <Text tone="bad" kind="small" accessibilityLiveRegion="polite" accessibilityRole="alert">{children}</Text> : null;
}

export function Field({ label, ...rest }: TextInputProps & { label: string }) {
  return (
    <View>
      <Label>{label}</Label>
      <TextInput accessibilityLabel={label} placeholderTextColor={color.muted} maxFontSizeMultiplier={2.4} {...rest} style={[s.input, rest.style]} />
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

/** Zeile in einer Karte, mit Tipp oder ohne. */
export function Row({ title, detail, right, onPress, tone, label, first }: {
  title: string; detail?: string | null; right?: ReactNode; onPress?: () => void; tone?: "ink" | "bad" | "muted"; label?: string; first?: boolean;
}) {
  const inner = (
    <>
      <View style={{ flex: 1 }}>
        <Text tone={tone}>{title}</Text>
        {detail ? <Text kind="small" tone="muted">{detail}</Text> : null}
      </View>
      {right}
    </>
  );
  const line = !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line };
  if (!onPress) return <View style={[s.row, line]}>{inner}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.row, line, pressed && { backgroundColor: color.pressed }]}>
      {inner}
    </Pressable>
  );
}

/** Zeile mit Schalter. busy: gesperrt, bis die Antwort da ist. */
export function Toggle({ title, detail, value, onChange, busy, first }: { title: string; detail?: string | null; value: boolean; onChange: (on: boolean) => void; busy?: boolean; first?: boolean }) {
  return (
    <Row first={first} title={title} detail={detail} right={
      <Switch value={value} onValueChange={onChange} disabled={busy} trackColor={{ true: color.accent, false: color.line }} thumbColor={color.surface} accessibilityLabel={title} accessibilityState={{ busy: !!busy, disabled: !!busy }} />
    } />
  );
}

export function Segments<T extends string>({ options, value, onChange }: { options: { key: T; text: string }[]; value: T; onChange: (k: T) => void }) {
  return (
    <View style={s.segments} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={({ pressed }) => [s.segment, on && { backgroundColor: color.surface }, pressed && !on && { opacity: 0.6 }]}>
            <Text kind="small" tone={on ? "ink" : "muted"} maxFontSizeMultiplier={1.5} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: on ? font.semi : font.body }}>{o.text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Fenster liegen über dem Probe-Balken, deshalb steht es dort noch einmal. */
export function ProbeMark() {
  return <View style={s.mark}><Text kind="small" maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semi }}>Probe</Text></View>;
}

/**
 * Platz für die Tastatur auf Android. Auf iOS macht das automaticallyAdjustKeyboardInsets an der ScrollView.
 * Der Versatz ist der Probe-Balken über der Seite (components/probe.tsx).
 */
export function KeyboardRoom({ children }: { children: ReactNode }) {
  const { probe } = useBackend();
  if (Platform.OS !== "android") return children;
  return <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={probe ? 44 + (StatusBar.currentHeight ?? 0) : 0} style={{ flex: 1 }}>{children}</KeyboardAvoidingView>;
}

/** Unten liegt auf Android die Navigationsleiste über der App. */
export const EDGES = Platform.OS === "android" ? ["top", "bottom"] as const : ["top"] as const;

// Nur iOS zeigt Fenster als Blatt unter der Statusleiste. Auf Android liegen sie bildschirmfüllend darunter.
const sheet = Platform.OS === "ios";
/** Seite mit Kopfzeile. `modal` zeigt ein Kreuz statt des Pfeils. */
export function Screen({ title, modal, children, ...scroll }: { title: string; modal?: boolean; children: ReactNode } & ScrollViewProps) {
  const router = useRouter();
  const { probe } = useBackend();
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  return (
    <KeyboardRoom>
      <SafeAreaView style={s.screen} edges={modal && sheet ? [] : EDGES}>
        <View style={[s.header, modal && sheet && { paddingTop: space.l }]}>
          <IconButton name={modal ? "close" : "back"} label={modal ? "Schließen" : "Zurück"} onPress={close} />
          <Text kind="title" accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={1.6} style={{ flex: 1 }}>{title}</Text>
          {modal && probe && <ProbeMark />}
        </View>
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets {...scroll}>
          {children}
        </ScrollView>
      </SafeAreaView>
    </KeyboardRoom>
  );
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  header: { flexDirection: "row", alignItems: "center", gap: space.xs, paddingHorizontal: space.s, paddingVertical: space.xs },
  content: { paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.xxl, gap: space.xl },
  round: { minWidth: 44, minHeight: 44, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  button: { minHeight: 52, borderRadius: radius.pill, paddingHorizontal: space.xl, paddingVertical: space.m, justifyContent: "center" },
  mark: { backgroundColor: color.probe, borderRadius: radius.pill, paddingHorizontal: space.m, paddingVertical: 3, marginRight: space.s },
  // letterSpacing ausdrücklich 0: iOS verwendet Textfelder wieder, sonst bleibt der Abstand aus einem Code-Feld stehen
  input: { backgroundColor: color.surface, borderRadius: radius.m, paddingHorizontal: space.l, paddingVertical: space.m, minHeight: 52, fontFamily: font.body, fontSize: 17, letterSpacing: 0, color: color.ink },
  card: { backgroundColor: color.surface, borderRadius: radius.l, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space.m, minHeight: 56, paddingHorizontal: space.l, paddingVertical: space.m },
  segments: { flexDirection: "row", backgroundColor: color.pressed, borderRadius: radius.pill, padding: 3 },
  segment: { flex: 1, minHeight: 44, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", paddingHorizontal: space.s },
});
