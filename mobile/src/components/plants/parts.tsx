import { Image } from "expo-image";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { Field, Icon, IconButton, Label, Text } from "@/components/ui";
import { pickPhoto } from "@/lib/plants/camera";
import { smallPath } from "@/lib/plants/photo";
import type { Plant } from "@/lib/plants/plants";
import { usePlants } from "@/lib/plants/store";
import { color, radius, space } from "@/lib/theme";
import { Drawing } from "./drawings";

/** Foto aus dem Speicher. Einmal geladen, zeigt das Handy es auch ohne Netz. `instead` steht da, wenn es fehlt. */
export function StoredPhoto({ path, small, instead }: { path: string; small?: boolean; instead?: ReactNode }) {
  const { photoUrl, error } = usePlants();
  const offline = error?.kind === "offline"; // wieder im Netz: noch einmal versuchen
  const file = small ? smallPath(path) : path;
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setUri(null);
    setFailed(false);
    // Ohne Adresse (kein Netz) zählt nur der Schlüssel: Liegt das Bild auf dem Handy, erscheint es trotzdem
    photoUrl(file).then((u) => { if (alive) setUri(u ?? `https://foto.invalid/${file}`); });
    return () => { alive = false; };
  }, [file, photoUrl, offline]);
  if (failed) return instead ?? null;
  return uri && <Image source={uri.startsWith("data:") ? { uri } : { uri, cacheKey: file }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} onError={() => setFailed(true)} />;
}

/** Bogen mit Fensterbank, das Zeichen dieses Bereichs. */
export function Arch({ height, children }: { height: number; children?: ReactNode }) {
  return (
    <View>
      <View style={[st.arch, { height }]}>{children}</View>
      <View style={st.sill} />
    </View>
  );
}

type Pictured = Pick<Plant, "species" | "speciesLatin" | "photo">;
/** Foto der Pflanze oder eine Zeichnung. */
export function PlantArch({ plant, height, small }: { plant: Pictured; height: number; small?: boolean }) {
  const drawing = <Drawing plant={plant} width={height * 0.8} height={height * 0.8} />;
  return <Arch height={height}>{plant.photo ? <StoredPhoto path={plant.photo} small={small} instead={drawing} /> : drawing}</Arch>;
}

/** Großes Bild oben auf der Seite: Foto vom Handy, Pflanze oder ein leerer Platz. */
export function Hero({ plant, uri, height = 270, onPress }: { plant?: Pictured; uri?: string | null; height?: number; onPress?: () => void }) {
  const inner = plant && !uri ? <PlantArch plant={plant} height={height} /> : (
    <Arch height={height}>
      {uri ? <Image source={{ uri }} cachePolicy="memory" style={StyleSheet.absoluteFill} contentFit="cover" /> : <View style={{ flex: 1, justifyContent: "center" }}><Icon name="plus" tint={color.muted} /></View>}
    </Arch>
  );
  const style = { width: height * 0.875, alignSelf: "center" as const };
  if (!onPress) return <View style={style}>{inner}</View>;
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Foto wählen" style={({ pressed }) => [style, pressed && { opacity: 0.7 }]}>{inner}</Pressable>;
}

/** fill: teilt sich die Zeile gleichmäßig mit den anderen */
export function Chip({ text, on, onPress, soft, label, fill }: { text: string; on?: boolean; soft?: boolean; onPress: () => void; label?: string; fill?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [st.chip, fill && { flex: 1, paddingHorizontal: 0, alignItems: "center" }, soft && { backgroundColor: color.accentSoft }, on && { backgroundColor: color.accent }, pressed && { opacity: 0.6 }]}>
      <Text tone={on ? "onAccent" : soft ? "accent" : "ink"}>{text}</Text>
    </Pressable>
  );
}
export const Chips = ({ children }: { children: ReactNode }) => <View style={st.chips}>{children}</View>;

/** Vorschläge zum Antippen, dahinter „Anderer“ für eigene Worte. Noch einmal tippen wählt ab. */
export function Choice({ label, ideas, value, onChange, max, placeholder }: { label: string; ideas: string[]; value: string; onChange: (v: string) => void; max: number; placeholder: string }) {
  const [own, setOwn] = useState(value !== "" && !ideas.includes(value));
  return (
    <View style={{ gap: space.m }}>
      <View>
        <Label>{label}</Label>
        <Chips>
          {ideas.map((i) => <Chip key={i} text={i} on={!own && value === i} onPress={() => { setOwn(false); onChange(!own && value === i ? "" : i); }} />)}
          <Chip text="Anderer" on={own} onPress={() => { setOwn(!own); onChange(""); }} />
        </Chips>
      </View>
      {own && <Field label={`${label}, eigener Name`} value={value} onChangeText={onChange} maxLength={max} placeholder={placeholder} returnKeyType="done" />}
    </View>
  );
}

/** Zeile mit Minus und Plus. */
export function Stepper({ title, text, less, more, onLess, onMore, first }: { title: string; text: string; less: string; more: string; onLess?: () => void; onMore?: () => void; first?: boolean }) {
  return (
    <View style={[st.stepper, !first && st.line]}>
      <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 140 }} accessible accessibilityLabel={`${title}, ${text}`} accessibilityLiveRegion="polite">
        <Text kind="small" tone="muted">{title}</Text>
        <Text kind="strong">{text}</Text>
      </View>
      <View style={{ flexDirection: "row", gap: space.xs }}>
        <IconButton name="minus" label={less} tint={onLess ? color.accent : color.line} onPress={() => onLess?.()} />
        <IconButton name="plus" label={more} tint={onMore ? color.accent : color.line} onPress={() => onMore?.()} />
      </View>
    </View>
  );
}

/** Fragt, woher das Foto kommt. */
export function askPhoto(onPick: (uri: string) => void, onRemove?: () => void) {
  const go = async (from: "camera" | "library") => {
    const r = await pickPhoto(from);
    if (r && "uri" in r) onPick(r.uri);
    else if (r) Alert.alert("Kein Foto", r.error);
  };
  Alert.alert("Foto", undefined, [
    { text: "Foto aufnehmen", onPress: () => { go("camera"); } },
    { text: "Aus deinen Fotos wählen", onPress: () => { go("library"); } },
    // Android zeigt höchstens drei Knöpfe, dort schließt ein Tipp daneben
    onRemove ? { text: "Foto entfernen", style: "destructive", onPress: onRemove } : { text: "Abbrechen", style: "cancel" },
  ], { cancelable: true });
}

const st = StyleSheet.create({
  arch: { borderTopLeftRadius: 999, borderTopRightRadius: 999, backgroundColor: color.pressed, overflow: "hidden", alignItems: "center", justifyContent: "flex-end" },
  sill: { height: 8, borderRadius: 4, backgroundColor: color.muted, marginHorizontal: -2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.s },
  chip: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center", paddingHorizontal: space.l, borderRadius: radius.pill, backgroundColor: color.surface },
  stepper: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.s, paddingLeft: space.l, paddingRight: space.s, paddingVertical: space.m, minHeight: 56 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
});
