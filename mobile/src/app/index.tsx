import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Hans } from "@/components/hans";
import { Start } from "@/components/start";
import { Button, EDGES, Icon, IconButton, Label, s, Text, useBigText } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { comfortText } from "@/lib/comfort";
import { spoken, value } from "@/lib/format";
import { agoText, batteryHint, emptyText, freshness, groupRooms, indoorSummary, silentText, splitRooms, type Room } from "@/lib/readings";
import { ROOM } from "@/lib/setup/texts";
import { useStore } from "@/lib/store";
import { color, font, radius, space } from "@/lib/theme";

export default function Overview() {
  const { api, pending, radio } = useBackend();
  const router = useRouter();
  const { household, households, rooms: all, panels, error, now, refresh } = useStore();
  const [pulling, setPulling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const big = useBigText();

  // Einladung, mit der die App gestartet oder die vor dem Anmelden geöffnet wurde
  useEffect(() => {
    pending.pendingInvite().then(async (token) => {
      if (!token) return;
      await pending.clearPending();
      router.push({ pathname: "/invite", params: { token } });
    });
  }, [router, pending]);

  if (households?.length === 0) return <Start />;

  const retry = async () => { setBusy(true); await refresh(); setBusy(false); };
  const owner = household?.role === "owner";
  // Angefangene Sparrows sieht nur, wer sie fertig einrichten kann
  const { ready: sparrows, unfinished } = all ? splitRooms(all) : { ready: null, unfinished: [] };
  // Panels, die selbst messen, stehen mit dabei, als Panel gekennzeichnet
  const rooms = sparrows && [...sparrows, ...panels];
  const groups = rooms && groupRooms(rooms, now);
  const summary = rooms && indoorSummary(rooms, now);
  const several = (households?.length ?? 0) > 1;

  return (
    <SafeAreaView style={s.screen} edges={EDGES}>
      <View style={styles.top}>
        <Pressable
          disabled={!several}
          onPress={() => router.push("/switch")}
          accessibilityRole={several ? "button" : "header"}
          accessibilityHint={several ? "Haushalt wechseln" : undefined}
          style={({ pressed }) => [styles.name, pressed && { opacity: 0.6 }]}
        >
          <Text kind="title" numberOfLines={1} maxFontSizeMultiplier={1.6} style={{ flexShrink: 1 }}>{household?.name ?? "Hans"}</Text>
          {several && <Icon name="down" size={18} />}
        </Pressable>
        {household && <IconButton name="gear" label="Haushalt" onPress={() => router.push("/household")} />}
      </View>

      <ScrollView
        contentContainerStyle={[s.content, { flexGrow: 1 }]}
        refreshControl={<RefreshControl refreshing={pulling} tintColor={color.accent} onRefresh={async () => { setPulling(true); await refresh(); setPulling(false); }} />}
      >
        {!rooms || !groups || !summary ? (
          <View style={styles.center}>
            <Hans mood={error ? "tired" : "good"} />
            {error ? (
              <>
                <Text style={{ textAlign: "center" }}>{error.message}</Text>
                <Button title="Nochmal versuchen" onPress={retry} loading={busy} />
                {!household && <Button title="Abmelden" kind="quiet" onPress={() => { api.signOut(); }} />}
              </>
            ) : (
              <>
                <ActivityIndicator color={color.accent} />
                <Text tone="muted">Hans schaut nach …</Text>
              </>
            )}
          </View>
        ) : (
          <>
            {error && (
              <View style={styles.banner}>
                <Text kind="small" style={{ flex: 1 }} accessibilityRole="alert">
                  {error.kind === "offline" ? "Keine Verbindung. Du siehst den letzten Stand." : error.message}
                </Text>
              </View>
            )}
            {owner && radio && unfinished.map((r) => (
              <Pressable key={r.id} onPress={() => router.push({ pathname: "/setup", params: { resume: r.id } })} accessibilityRole="button"
                style={({ pressed }) => [styles.unfinished, pressed && { opacity: 0.7 }]}>
                <View style={{ flex: 1 }}>
                  <Text kind="strong">{r.latest || r.seenAt ? "Raum benennen" : "Einrichten fortsetzen"}</Text>
                  <Text kind="small" tone="muted">{r.latest ? "Dein neuer Sparrow misst schon." : r.seenAt ? ROOM.unfinished : "Dein neuer Sparrow ist noch nicht fertig."}</Text>
                </View>
                <Icon name="right" size={18} tint={color.accent} />
              </Pressable>
            ))}
            {rooms.length === 0 ? (
              <View style={styles.center}>
                <Hans />
                <View style={{ gap: space.s }}>
                  <Text kind="display" style={{ textAlign: "center" }}>{unfinished.length && owner ? "Fast geschafft" : "Noch kein Sparrow"}</Text>
                  {!(owner && radio) && <Text tone="muted" style={{ textAlign: "center" }}>Sobald ein Sparrow zu dieser Wohnung gehört, siehst du hier seine Werte.</Text>}
                </View>
                {owner && radio && !unfinished.length && <Button title="Sparrow hinzufügen" onPress={() => router.push("/setup")} style={{ alignSelf: "stretch" }} />}
                {owner && !unfinished.length && <Button title="Panel einrichten" kind="quiet" onPress={() => router.push("/panel-setup")} style={{ alignSelf: "stretch" }} />}
              </View>
            ) : (
              <>
                <View style={{ alignItems: "center", gap: space.s }}>
                  <Hans mood={summary.mood} explain size={big ? 130 : 180} />
                  <Text kind="display" style={{ textAlign: "center" }}>{summary.text}</Text>
                </View>
                {groups.indoor.length > 0 && <Group title="Drinnen" rooms={groups.indoor} />}
                {groups.outdoor.length > 0 && <Group title="Draußen" rooms={groups.outdoor} />}
                {groups.silent.length > 0 && (
                  <View style={{ gap: space.s }}>
                    <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={({ pressed }) => [styles.fold, pressed && { opacity: 0.6 }]}>
                      <Text kind="small" tone="muted">{silentText(groups.silent)}</Text>
                      <Icon name={open ? "up" : "down"} size={16} tint={color.muted} />
                    </Pressable>
                    {open && groups.silent.map((r) => <RoomCard key={r.id} room={r} />)}
                  </View>
                )}
                {owner && radio && !sparrows?.length && !unfinished.length && <Button title="Sparrow hinzufügen" onPress={() => router.push("/setup")} />}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Group({ title, rooms }: { title: string; rooms: Room[] }) {
  return (
    <View>
      <Label>{title}</Label>
      <View style={{ gap: space.s }}>{rooms.map((r) => <RoomCard key={r.id} room={r} />)}</View>
    </View>
  );
}

function RoomCard({ room }: { room: Room }) {
  const router = useRouter();
  const { now } = useStore();
  const big = useBigText();
  const state = freshness(room, now);
  const l = room.latest;
  const panel = room.kind === "display";
  const old = state === "stale" || state === "silent";
  const note =
    !l ? emptyText(room, now)
    : old ? agoText(l.at, now)
    : room.outdoor ? "" : comfortText(l.temperature, l.humidity) ?? "";
  const battery = batteryHint(room.battery);
  return (
    <Pressable
      onPress={() => router.push({ pathname: panel ? "/panel/[id]" : "/room/[id]", params: { id: room.id } })}
      accessibilityRole="button"
      accessibilityLabel={[panel ? `Panel ${room.name}` : room.name, l && spoken(l.temperature, "temperature"), l && spoken(l.humidity, "humidity"), old && l ? `veraltet, ${note}` : note, battery].filter(Boolean).join(", ")}
      style={({ pressed }) => [styles.room, big && { flexDirection: "column", alignItems: "stretch" }, pressed && { backgroundColor: color.pressed }]}
    >
      <View style={[!big && { flex: 1 }, { gap: 2 }]}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.s }}>
          <Text kind="strong" style={{ flexShrink: 1 }}>{room.name}</Text>
          {panel && <View style={styles.tag}><Text maxFontSizeMultiplier={1.6} style={styles.tagText}>Panel</Text></View>}
        </View>
        {note !== "" && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {state === "stale" && <View style={styles.dot} />}
            <Text kind="small" tone="muted" style={{ flexShrink: 1 }}>{note}</Text>
          </View>
        )}
        {battery && <Text kind="small" tone="bad">{battery}</Text>}
      </View>
      {l && state !== "silent" && (
        <View style={{ alignItems: big ? "flex-start" : "flex-end" }}>
          <Text tone={old ? "muted" : "ink"} maxFontSizeMultiplier={1.6} style={styles.temp}>{value(l.temperature, "temperature")}</Text>
          <Text kind="small" tone="muted">{value(l.humidity, "humidity")}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: space.l, paddingRight: space.s, minHeight: 52 },
  name: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1, minHeight: 44 },
  center: { flexGrow: 1, justifyContent: "center", alignItems: "center", gap: space.l, paddingBottom: space.xxl },
  banner: { backgroundColor: "#fdf0cf", borderRadius: radius.m, padding: space.m, flexDirection: "row" },
  room: { flexDirection: "row", alignItems: "center", gap: space.m, backgroundColor: color.surface, borderRadius: radius.l, paddingHorizontal: space.l, paddingVertical: 14 },
  unfinished: { flexDirection: "row", alignItems: "center", gap: space.m, backgroundColor: color.accentSoft, borderRadius: radius.l, paddingHorizontal: space.l, paddingVertical: 14 },
  temp: { fontFamily: font.medium, fontSize: 30, lineHeight: 36, letterSpacing: -0.5, fontVariant: ["tabular-nums"] },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.neutral },
  tag: { backgroundColor: color.accentSoft, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 1 },
  tagText: { fontSize: 12, lineHeight: 18, color: color.accent },
  fold: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: space.xs },
});
