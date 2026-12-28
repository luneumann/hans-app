import * as Haptics from "expo-haptics";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Hero, StoredPhoto } from "@/components/plants/parts";
import { Button, Card, ErrorText, Icon, IconButton, Row, s, Screen, Segments, Text, TextButton, useBigText, type IconName } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { isDue, logBy, logTime, whenText, type LogEntry, type LogKind, type Plant } from "@/lib/plants/plants";
import { usePlants } from "@/lib/plants/store";
import { AI_NOTE, LIGHT_TEXT, LOG_TEXT, OFTEN, TOXIC_LABEL, TOXIC_TEXT } from "@/lib/plants/texts";
import { useStore } from "@/lib/store";
import { color, radius, space } from "@/lib/theme";

const ICON: Record<LogKind, IconName> = { watered: "drop", treated: "leaf", note: "pencil" };

export default function PlantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = usePlants();
  const plant = data?.plants.find((p) => p.id === id);
  if (!plant) return <Screen title="Pflanze"><Text>Diese Pflanze gibt es nicht mehr.</Text></Screen>;
  return <Page plant={plant} />;
}

function Page({ plant }: { plant: Plant }) {
  const router = useRouter();
  const big = useBigText();
  const { api } = useBackend();
  const { now, user } = useStore();
  const { members, log, unwater, undo, askName, watered, refresh } = usePlants();
  const [tab, setTab] = useState<"care" | "log">("care");
  const [entries, setEntries] = useState<LogEntry[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<LogKind | "undo" | null>(null);
  const [just, setJust] = useState<{ kind: "watered" | "treated"; id: string } | null>(null);
  const run = useRef(0);

  const load = useCallback(async () => {
    const me = ++run.current;
    try {
      const list = await api.plantLog(plant.id);
      if (me !== run.current) return;
      setEntries(list);
      setJust((j) => (j && list.some((l) => l.id === j.id && !l.note && !l.photo) ? j : null)); // ergänzt oder gelöscht
      setError("");
    } catch (e) {
      if (me === run.current) setError(errorText(e));
    }
  }, [api, plant.id]);
  useFocusEffect(useCallback(() => { load(); refresh(); }, [load, refresh]));

  async function enter(kind: "watered" | "treated") {
    setBusy(kind);
    const ids = await log([plant.id], kind);
    if (ids) {
      Haptics.selectionAsync().catch(() => {});
      setJust({ kind, id: ids[0] });
      askName();
      await load();
    }
    setBusy(null);
  }
  async function takeBack() {
    if (!just) return;
    setBusy("undo");
    if (just.kind === "watered" && watered(plant.id)) { await unwater([plant.id]); setJust(null); }
    else if (await undo([just.id])) setJust(null);
    await load();
    setBusy(null);
  }
  const remove = (l: LogEntry) => Alert.alert("Eintrag löschen?", `${LOG_TEXT[l.kind]}, ${logTime(l.at)}. Er verschwindet für alle.`, [
    { text: "Abbrechen", style: "cancel" },
    { text: "Löschen", style: "destructive", onPress: async () => { if (await undo([l.id], plant.id)) load(); } },
  ]);

  const care = plant.care;
  const where = [plant.species, plant.room, plant.place].filter(Boolean).join(", ");
  const due = isDue(plant, now) && !watered(plant.id);
  const when = whenText(plant.nextDay, now);
  const facts: [IconName, string, string][] = [
    ["drop", plant.waterDays === 1 ? "1 Tag" : `${plant.waterDays} Tage`, "Gießen"],
    ...(care ? [["sun", LIGHT_TEXT[care.light], "Licht"], ["warmth", `${care.temp_min}–${care.temp_max}°`, "Wärme"]] as [IconName, string, string][] : []),
  ];
  const tips = care ? [care.place, ...care.tips].filter(Boolean).join(" ") : "";

  return (
    <SafeAreaView style={s.screen} edges={["top", "bottom"]}>
      <View style={[s.header, { justifyContent: "space-between" }]}>
        <IconButton name="back" label="Zurück" onPress={() => (router.canGoBack() ? router.back() : router.replace("/plants"))} />
        <IconButton name="pencil" label={`${plant.name} bearbeiten`} onPress={() => router.push({ pathname: "/plant-edit", params: { id: plant.id } })} />
      </View>
      <ScrollView contentContainerStyle={s.content}>
        <Hero plant={plant} height={big ? 200 : 270} />
        <View style={{ gap: space.xs }}>
          <Text kind="display" accessibilityRole="header" style={{ textAlign: "center" }}>{plant.name}</Text>
          {where !== "" && <Text tone="muted" style={{ textAlign: "center" }}>{where}</Text>}
          {!watered(plant.id) && <Text kind="small" tone={due ? "accent" : "muted"} style={{ textAlign: "center" }}>{due ? (when === "heute" ? "Heute gießen" : `Gießen, fällig ${when}`) : `Wieder gießen: ${when}`}</Text>}
        </View>
        <Segments value={tab} onChange={setTab} options={[{ key: "care", text: "Steckbrief" }, { key: "log", text: "Logbuch" }]} />
        {tab === "care" ? (
          <>
            <View style={{ flexDirection: big ? "column" : "row", gap: space.s }}>
              {facts.map(([icon, text, label]) => (
                <View key={label} accessible accessibilityLabel={`${label}: ${text}`} style={[st.fact, !big && { flex: 1 }]}>
                  <Icon name={icon} tint={color.accent} />
                  <Text kind="strong" numberOfLines={big ? undefined : 1} adjustsFontSizeToFit={!big} style={{ textAlign: "center" }}>{text}</Text>
                  <Text kind="small" tone="muted">{label}</Text>
                </View>
              ))}
            </View>
            {care ? (
              <>
                <Card>
                  {tips !== "" && <Row first title={tips} />}
                  {plant.waterDays <= 2 && <Row first={tips === ""} title={OFTEN} />}
                  <View style={[s.row, (tips !== "" || plant.waterDays <= 2) && st.line]}>
                    <View style={{ flex: 1 }}>
                      <Text kind="small" tone="bad">{TOXIC_LABEL}</Text>
                      <Text>{TOXIC_TEXT[care.toxicity]}</Text>
                    </View>
                  </View>
                </Card>
                <Text kind="small" tone="muted" style={{ textAlign: "center" }}>{AI_NOTE}</Text>
              </>
            ) : (
              <View style={{ gap: space.m }}>
                {plant.waterDays <= 2 && <Text tone="muted" style={{ textAlign: "center" }}>{OFTEN}</Text>}
                <Text tone="muted" style={{ textAlign: "center" }}>Noch kein Steckbrief. Mit der Art kann Hans einen holen.</Text>
                <Button title="Steckbrief holen" kind="quiet" onPress={() => router.push({ pathname: "/plant-edit", params: { id: plant.id } })} />
              </View>
            )}
          </>
        ) : (
          <>
            {error !== "" && (
              <View style={{ gap: space.m }}>
                <ErrorText>{error}</ErrorText>
                <Button title="Nochmal versuchen" kind="quiet" onPress={load} />
              </View>
            )}
            {entries?.length ? (
              <Card>
                {entries.map((l, i) => (
                  <View key={l.id} style={[s.row, { alignItems: "flex-start", paddingRight: space.s }, i > 0 && st.line]}>
                    {!big && <Icon name={ICON[l.kind]} tint={l.kind === "watered" ? color.accent : color.ink} />}
                    <View style={{ flex: 1 }}>
                      <Text>{LOG_TEXT[l.kind]} {logBy(l.userId, user?.id, members)}</Text>
                      <Text kind="small" tone="muted">{logTime(l.at)}</Text>
                      {l.note && <Text kind="small">{l.note}</Text>}
                      {big && l.photo && <View style={[st.thumb, { marginTop: space.s }]}><StoredPhoto path={l.photo} small /></View>}
                    </View>
                    {!big && l.photo && <View style={st.thumb}><StoredPhoto path={l.photo} small /></View>}
                    <IconButton name="close" label={`${LOG_TEXT[l.kind]}, ${logTime(l.at)} löschen`} tint={color.muted} onPress={() => remove(l)} />
                  </View>
                ))}
              </Card>
            ) : entries ? (
              <Text tone="muted" style={{ textAlign: "center" }}>Noch kein Eintrag.</Text>
            ) : error === "" && <ActivityIndicator color={color.accent} accessibilityLabel="Lädt" />}
            <Button title="Notiz oder Foto hinzufügen" kind="quiet" onPress={() => router.push({ pathname: "/plant-entry", params: { id: plant.id, kind: "note" } })} />
          </>
        )}
      </ScrollView>
      <View style={st.stick}>
        {just ? (
          <>
            <View style={st.done} accessibilityLiveRegion="polite">
              <Text kind="strong" style={{ flexShrink: 1 }}>Steht im Logbuch.</Text>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                {busy === "undo" ? <ActivityIndicator color={color.accent} /> : <TextButton title="Rückgängig" onPress={takeBack} />}
                <IconButton name="close" label="Fertig" tint={color.muted} onPress={() => setJust(null)} />
              </View>
            </View>
            <Button title="Foto oder Notiz dazu" kind="quiet" disabled={!!busy} onPress={() => router.push({ pathname: "/plant-entry", params: { id: plant.id, kind: just.kind, entry: just.id } })} />
          </>
        ) : (
          <View style={{ flexDirection: big ? "column" : "row", gap: space.s }}>
            <Button title="Gegossen" onPress={() => { enter("watered"); }} loading={busy === "watered"} disabled={!!busy} style={big ? undefined : { flex: 1 }} />
            <Button title="Behandelt" kind="quiet" onPress={() => { enter("treated"); }} loading={busy === "treated"} disabled={!!busy} style={big ? undefined : { flex: 1 }} />
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  fact: { backgroundColor: color.surface, borderRadius: radius.l, paddingVertical: 14, paddingHorizontal: space.s, alignItems: "center", gap: 2 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  thumb: { width: 64, height: 64, borderRadius: radius.m, overflow: "hidden", backgroundColor: color.pressed },
  stick: { paddingHorizontal: space.l, paddingVertical: space.s, gap: space.xs, backgroundColor: color.bg },
  done: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", paddingLeft: space.xs, minHeight: 44 },
});
