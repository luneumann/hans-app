import * as Haptics from "expo-haptics";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Hans } from "@/components/hans";
import { Hero, PlantArch } from "@/components/plants/parts";
import { Banner, Top } from "@/components/top";
import { Button, Icon, IconButton, Label, s, Text, TextButton, useBigText } from "@/components/ui";
import { byRoom, isDue, listNames, nextText, shelves, whenText, type Plant } from "@/lib/plants/plants";
import { usePlants } from "@/lib/plants/store";
import { useStore } from "@/lib/store";
import { color, radius, space } from "@/lib/theme";

const GAP = 8;

export default function Plants() {
  const router = useRouter();
  const { now } = useStore();
  const { available, data, error, refresh, thirsty, watered, log, unwater, askName } = usePlants();
  const { width, fontScale } = useWindowDimensions();
  const big = useBigText();
  const [pulling, setPulling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));
  if (!available) return <Redirect href="/" />;

  const plants = data?.plants;
  const retry = async () => { setBusy(true); await refresh(); setBusy(false); };
  const water = async (ids: string[]) => {
    Haptics.selectionAsync().catch(() => {});
    if (await log(ids, "watered")) askName();
  };
  const all = async () => { setSaving(true); await water(thirsty.map((p) => p.id)); setSaving(false); };
  const done = plants?.filter((p) => watered(p.id)) ?? [];
  const card = (p: Plant, w?: number) => (
    <PlantCard key={p.id} plant={p} width={w} now={now} watered={watered(p.id)} onOpen={() => router.push({ pathname: "/plant/[id]", params: { id: p.id } })}
      onWater={() => { water([p.id]); }} onUndo={() => { unwater([p.id]); }} />
  );
  const columns = fontScale > 1.2 ? 2 : 3;
  const slot = Math.floor((width - 2 * space.l - (columns - 1) * GAP) / columns);

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <Top>{!!plants?.length && <IconButton name="calendar" label="Gießtage" onPress={() => router.push("/watering")} />}</Top>
      <ScrollView
        contentContainerStyle={[s.content, { flexGrow: 1 }]}
        refreshControl={<RefreshControl refreshing={pulling} tintColor={color.accent} onRefresh={async () => { setPulling(true); await refresh(); setPulling(false); }} />}
      >
        {!plants ? (
          <View style={st.center}>
            <Hans mood={error ? "tired" : "good"} />
            {error ? (
              <>
                <Text style={{ textAlign: "center" }}>{error.message}</Text>
                <Button title="Nochmal versuchen" onPress={retry} loading={busy} />
              </>
            ) : (
              <>
                <ActivityIndicator color={color.accent} />
                <Text tone="muted">Hans schaut nach …</Text>
              </>
            )}
          </View>
        ) : plants.length === 0 ? (
          <>
            <Banner error={error} />
            <View style={st.center}>
              <Hero height={big ? 180 : 270} />
              <View style={{ gap: space.s }}>
                <Text kind="display" accessibilityRole="header" style={{ textAlign: "center" }}>Hier ist noch Platz.</Text>
                <Text tone="muted" style={{ textAlign: "center" }}>Leg deine erste Pflanze an. Ein Foto reicht.</Text>
              </View>
              <Button title="Pflanze hinzufügen" onPress={() => router.push("/plant-new")} style={{ alignSelf: "stretch" }} />
            </View>
          </>
        ) : (
          <>
            <Banner error={error} />
            <View style={{ gap: space.m }}>
              <View style={{ gap: space.xs }}>
                <Text kind="display" accessibilityRole="header">{thirsty.length || saving ? "Heute gießen" : "Alle versorgt"}</Text>
                <Text tone="muted">{saving ? listNames(done.map((p) => p.name)) : thirsty.length ? listNames(thirsty.map((p) => p.name)) : nextText(plants, now)}</Text>
              </View>
              {thirsty.length > 0 || saving ? (
                <Button title={thirsty.length === 1 && !saving ? "Gegossen" : "Alle gegossen"} onPress={all} loading={saving} />
              ) : done.length > 0 && (
                <View style={st.undo} accessibilityLiveRegion="polite">
                  <Text style={{ flexShrink: 1 }}>{done.length === 1 ? `${done[0].name} ist gegossen.` : "Alle gegossen."}</Text>
                  <TextButton title="Rückgängig" onPress={() => { unwater(done.map((p) => p.id)); }} />
                </View>
              )}
            </View>
            {big ? byRoom(plants).map(({ room, plants: list }) => (
              <View key={room}>
                <Label>{room}</Label>
                <View style={{ gap: space.l }}>{list.map((p) => card(p))}</View>
              </View>
            )) : shelves(plants, columns).map((row, i) => (
              <View key={i} style={{ flexDirection: "row", gap: GAP }}>
                {row.map((part) => (
                  <View key={part.room} style={{ width: slot * part.plants.length + GAP * (part.plants.length - 1) }}>
                    {!part.more && <Text kind="label" tone="muted" accessibilityRole="header" numberOfLines={1} style={{ paddingHorizontal: space.xs, marginBottom: space.s }}>{part.room}</Text>}
                    <View style={{ flexDirection: "row", gap: GAP }}>{part.plants.map((p) => card(p, slot))}</View>
                  </View>
                ))}
              </View>
            ))}
            <Button title="Pflanze hinzufügen" kind="quiet" onPress={() => router.push("/plant-new")} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Mit Breite: Bogen im Regal. Ohne: ganze Zeile, bei großer Schrift. */
function PlantCard({ plant, width, now, watered, onOpen, onWater, onUndo }: { plant: Plant; width?: number; now: number; watered: boolean; onOpen: () => void; onWater: () => void; onUndo: () => void }) {
  const due = isDue(plant, now) && !watered;
  const when = watered ? "gegossen" : whenText(plant.nextDay, now);
  const caption = (
    <View style={width ? { paddingHorizontal: space.xs, paddingTop: space.s } : { flex: 1 }}>
      <Text kind="strong" numberOfLines={width ? 1 : 2}>{plant.name}</Text>
      <Text kind="small" tone={due ? "accent" : "muted"} numberOfLines={width ? 1 : 2}>{when}</Text>
    </View>
  );
  const drop = (due || watered) && (
    <Pressable onPress={watered ? onUndo : onWater} accessibilityRole="button" accessibilityLabel={watered ? `${plant.name} doch nicht gegossen` : `${plant.name} gegossen`} hitSlop={4}
      style={({ pressed }) => [st.drop, width ? st.onArch : { width: 52, height: 52 }, watered && { backgroundColor: color.accentSoft }, pressed && { opacity: 0.6 }]}>
      <Icon name={watered ? "check" : "drop"} tint={watered ? color.accent : color.onAccent} />
    </Pressable>
  );
  return (
    <View style={width ? { width } : { flexDirection: "row", alignItems: "center", gap: space.m }}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${plant.name}, ${due ? `gießen, ${when}` : watered ? when : `nächstes Gießen ${when}`}`}
        style={({ pressed }) => [!width && { flex: 1, flexDirection: "row", alignItems: "center", gap: space.l }, pressed && { opacity: 0.7 }]}>
        <View style={{ width: width ?? 104 }}><PlantArch plant={plant} height={width ? ARCH : 120} small /></View>
        {caption}
      </Pressable>
      {drop}
    </View>
  );
}

const ARCH = 136;
const st = StyleSheet.create({
  center: { flexGrow: 1, justifyContent: "center", alignItems: "center", gap: space.l, paddingBottom: space.xxl },
  undo: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: space.s, minHeight: 52, paddingLeft: space.xs },
  drop: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: color.accent, alignItems: "center", justifyContent: "center" },
  onArch: { position: "absolute", right: 0, top: ARCH - 48 },
});
