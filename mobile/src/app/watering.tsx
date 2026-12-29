import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, View } from "react-native";
import { Chip, Stepper } from "@/components/plants/parts";
import { Button, Card, ErrorText, Icon, Label, Row, s, Screen, Segments, Text, TextButton, Toggle, useBigText } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { chooseDay, listNames, thirsty, WEEKDAYS, weekday, type PlantSettings } from "@/lib/plants/plants";
import { usePlants } from "@/lib/plants/store";
import { PUSH_BLOCKED, pushDetail } from "@/lib/plants/texts";
import { usePush } from "@/lib/push/use";
import { useStore } from "@/lib/store";
import { color, space } from "@/lib/theme";

/** Gießtage und Uhrzeit, gelten für den ganzen Haushalt. */
export default function Watering() {
  const router = useRouter();
  const big = useBigText();
  const { api } = useBackend();
  const { household } = useStore();
  const { data, members, myName, refresh } = usePlants();
  const push = usePush();
  const [which, setWhich] = useState<"main" | "second">("main");
  const [edited, setEdited] = useState<PlantSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!data || !household) return <Screen title="Gießtage"><ActivityIndicator color={color.accent} accessibilityLabel="Lädt" /></Screen>;

  const now = edited ?? data.settings;
  const set = (part: Partial<PlantSettings>) => { setEdited({ ...now, ...part }); setError(""); };
  const changed = JSON.stringify(now) !== JSON.stringify(data.settings);
  const often = data.plants.filter(thirsty).map((p) => p.name);
  async function save() {
    setBusy(true);
    setError("");
    try {
      await api.setPlantSettings(household!.id, now);
      await refresh();
      router.back();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  const off = which === "second" && now.secondDay === null;

  return (
    <Screen title="Gießtage">
      <Text kind="display" accessibilityRole="header">{members.length > 1 ? "Wann gießt ihr?" : "Wann gießt du?"}</Text>
      <Segments value={which} onChange={setWhich} options={[{ key: "main", text: "Haupttag" }, { key: "second", text: "Zweiter Tag" }]} />
      {which === "second" && (
        <Card>
          <Toggle first title="Zweiter Gießtag" value={!off} onChange={(on) => set({ secondDay: on ? data.settings.secondDay !== null && data.settings.secondDay !== now.mainDay ? data.settings.secondDay : (now.mainDay + 2) % 7 + 1 : null })} />
        </Card>
      )}
      {!off && (
        <View style={[st.days, big && { flexWrap: "wrap" }]}>
          {WEEKDAYS.map((d, i) => {
            const day = i + 1, mine = which === "main" ? now.mainDay : now.secondDay, other = which === "main" ? now.secondDay : now.mainDay;
            return <Chip key={d} text={d.slice(0, 2)} label={d} fill={!big} on={day === mine} soft={day === other} onPress={() => { setEdited(chooseDay(now, which, day)); setError(""); }} />;
          })}
        </View>
      )}
      <Card>
        <Row first title={weekday(now.mainDay)} detail="alle Pflanzen" />
        {now.secondDay !== null && <Row title={weekday(now.secondDay)} detail={often.length ? `zusätzlich ${listNames(often)}, ${often.length === 1 ? "die braucht" : "die brauchen"} mehr` : "für durstige Pflanzen, gerade keine"} />}
      </Card>
      <View>
        <Label>Erinnerung</Label>
        <Card>
          <Toggle first title="Auf diesem Handy" detail={pushDetail(now.remindHour)} value={push.state === "on"} busy={push.busy || !push.state} onChange={push.set} />
          <Stepper title="Uhrzeit, für alle" text={`${now.remindHour} Uhr`} less="Früher" more="Später"
            onLess={now.remindHour > 0 ? () => set({ remindHour: now.remindHour - 1 }) : undefined} onMore={now.remindHour < 23 ? () => set({ remindHour: now.remindHour + 1 }) : undefined} />
        </Card>
        {push.error !== "" && <View style={st.below}><ErrorText>{push.error}</ErrorText></View>}
        {push.state === "blocked" && (
          <View style={st.below}>
            <ErrorText>{PUSH_BLOCKED}</ErrorText>
            <TextButton title="Einstellungen öffnen" onPress={() => { Linking.openSettings().catch(() => {}); }} />
          </View>
        )}
      </View>
      {(changed || busy) && (
        <View style={{ gap: space.s }}>
          <ErrorText>{error}</ErrorText>
          <Button title="Speichern" onPress={save} loading={busy} />
        </View>
      )}
      {members.length > 1 && (
        <View>
          <Label>Logbuch</Label>
          <Card><Row first title="Dein Name für die anderen" detail={myName ?? "noch keiner"} onPress={() => router.push("/my-name")} right={<Icon name="right" size={18} tint={color.muted} />} /></Card>
        </View>
      )}
    </Screen>
  );
}
const st = StyleSheet.create({ days: { flexDirection: "row", gap: space.xs }, below: { paddingHorizontal: space.xs, paddingTop: space.s, gap: space.xs } });
