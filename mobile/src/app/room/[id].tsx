import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, RefreshControl, View } from "react-native";
import { Chart } from "@/components/chart";
import { RemoveDevice } from "@/components/remove";
import { Button, Card, Screen, Segments, Text } from "@/components/ui";
import { comfortText, feelsLike } from "@/lib/comfort";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { METRIC_NAME, spoken, value } from "@/lib/format";
import { RANGE_MS, series, type Range } from "@/lib/history";
import { agoText, freshness, type Measurement, type Metric } from "@/lib/readings";
import { useStore } from "@/lib/store";
import { color, font, space } from "@/lib/theme";

type Loaded = { range: Range; rows: Measurement[]; from: number; to: number };
const EVERY = 5 * 60_000;

export default function RoomScreen() {
  const { api } = useBackend();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household, rooms, now, refresh } = useStore();
  const room = rooms?.find((r) => r.id === id);
  const [metric, setMetric] = useState<Metric>("temperature");
  const [range, setRange] = useState<Range>("24h");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pulling, setPulling] = useState(false);
  const run = useRef(0);

  const load = useCallback(async () => {
    const me = ++run.current;
    const to = Date.now(), from = to - RANGE_MS[range];
    setBusy(true);
    setError("");
    try {
      const rows = await api.history(id, new Date(from).toISOString());
      if (me === run.current) setLoaded({ range, rows, from, to });
    } catch (e) {
      if (me === run.current) setError(errorText(e));
    }
    if (me === run.current) setBusy(false);
  }, [id, range]);

  useEffect(() => {
    load();
    const timer = setInterval(load, EVERY);
    return () => {
      clearInterval(timer);
      run.current++;
    };
  }, [load]);

  if (!room) return <Screen title="Raum"><Text>Diesen Raum gibt es hier nicht mehr.</Text></Screen>;

  const l = room.latest;
  const state = freshness(room, now);
  const old = state === "stale" || state === "silent";
  const felt = room.outdoor && l ? feelsLike(l.temperature, l.humidity) : null;
  const verdict = room.outdoor
    ? felt !== null && l?.temperature != null && felt - l.temperature >= 1 ? `fühlt sich an wie ${value(felt, "temperature")}` : null
    : l ? comfortText(l.temperature, l.humidity) : null;

  const data = loaded?.range === range ? loaded : null;
  const line = data && series(data.rows, metric, range);

  return (
    <Screen title={room.name} refreshControl={
      <RefreshControl refreshing={pulling} tintColor={color.accent} onRefresh={async () => { setPulling(true); await Promise.all([refresh(), load()]); setPulling(false); }} />
    }>
      <View style={{ gap: space.xs, paddingHorizontal: space.xs }}>
        {l ? (
          <>
            <Text maxFontSizeMultiplier={1.4} accessibilityLabel={spoken(l.temperature, "temperature")} tone={old ? "muted" : "ink"} style={{ fontFamily: font.medium, fontSize: 64, lineHeight: 74, letterSpacing: -2, fontVariant: ["tabular-nums"] }}>
              {value(l.temperature, "temperature")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: space.l }}>
              <Text kind="strong" accessibilityLabel={spoken(l.humidity, "humidity")}>{value(l.humidity, "humidity")}</Text>
              <Text kind="strong" accessibilityLabel={spoken(l.pressure, "pressure")}>{value(l.pressure, "pressure")}</Text>
              {verdict && !old && <Text kind="strong" tone="muted">{verdict}</Text>}
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {old && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color.neutral }} />}
              <Text kind="small" tone="muted" style={{ flexShrink: 1 }}>{old ? `Letzter Wert ${agoText(l.at, now)}` : agoText(l.at, now)}</Text>
            </View>
          </>
        ) : (
          <Text tone="muted">{state === "waiting" ? "Wartet auf die ersten Werte." : "Noch keine Werte."}</Text>
        )}
      </View>

      <View style={{ gap: space.m }}>
        <Segments value={range} onChange={setRange} options={[{ key: "24h", text: "24 Stunden" }, { key: "7d", text: "7 Tage" }]} />
        <Card style={{ padding: space.l, minHeight: 280, justifyContent: "center" }}>
          {line?.points.length ? (
            <Chart {...line} metric={metric} range={range} from={data!.from} to={data!.to} />
          ) : busy ? (
            <ActivityIndicator color={color.accent} accessibilityLabel="Lädt" />
          ) : error ? (
            <View style={{ gap: space.m }}>
              <Text style={{ textAlign: "center" }}>{error}</Text>
              <Button title="Nochmal versuchen" kind="quiet" onPress={load} />
            </View>
          ) : (
            <Text tone="muted" style={{ textAlign: "center" }}>In dieser Zeit kam nichts an.</Text>
          )}
          {error && line?.points.length ? <Text kind="small" tone="bad" style={{ marginTop: space.s }}>{error}</Text> : null}
        </Card>
        <Segments value={metric} onChange={setMetric} options={(["temperature", "humidity", "pressure"] as const).map((key) => ({ key, text: METRIC_NAME[key] }))} />
      </View>

      {household?.role === "owner" && (
        <RemoveDevice id={room.id} title="Sparrow entfernen" question={`Sparrow „${room.name}“ entfernen?`} action="Entfernen und löschen"
          text="Sein ganzer Verlauf wird gelöscht, für alle im Haushalt. Das lässt sich nicht rückgängig machen." />
      )}
    </Screen>
  );
}
