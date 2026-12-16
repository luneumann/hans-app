import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, View } from "react-native";
import { useBackend } from "@/lib/backend";
import { errorText } from "@/lib/errors";
import { codeReady, formatCode, misread, roomsMissing, toggleRoom, type Layout, type Options, type Panel } from "@/lib/panel/panel";
import { PlaceSearch, type Place } from "@/lib/panel/places";
import { PROBE_PANEL } from "@/lib/probe";
import { color, font, radius, space } from "@/lib/theme";
import { Button, Card, ErrorText, Field, Icon, Label, Row, Text } from "./ui";

/* eslint-disable @typescript-eslint/no-require-imports */
/** Erzeugt mit `npm run panel:vorschau`, mit erfundenen Werten. */
export const LAYOUTS: Record<Layout, { name: string; text: string; image: number }> = {
  1: { name: "Räume und Wetter", text: "Drei Räume, darunter drei Tage Wetter.", image: require("../../assets/panel/layout-1.png") },
  2: { name: "Ganze Wohnung", text: "Durchschnitt drinnen mit Verlauf. Von 21 bis 10 Uhr mit Wetter.", image: require("../../assets/panel/layout-2.png") },
};

export const NEXT_IMAGE = "Drück kurz eine Taste am Panel, dann holt es das neue Bild. Sonst dauert es bis zu 15 Minuten, nachts bis zu einer Stunde.";

type Loaded = { home: string; panels: Panel[]; place: string | null };
/** Panels und Wetterort des Haushalts, neu geladen bei jedem Öffnen der Seite. */
export function usePanels(home: string | undefined) {
  const { api } = useBackend();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const run = useRef(0);
  const load = useCallback(async () => {
    if (!home) return;
    const me = ++run.current;
    try {
      const [panels, place] = await Promise.all([api.panels(home), api.weatherPlace(home)]);
      if (me !== run.current) return;
      setData({ home, panels, place });
      setError("");
    } catch (e) {
      if (me === run.current) setError(errorText(e));
    }
  }, [api, home]);
  useFocusEffect(useCallback(() => {
    load();
    return () => { run.current++; };
  }, [load]));
  return { data: data?.home === home ? data : null, error, load };
}

/** Code vom Panel. Groß, mit Lücke, egal wie getippt. wait: Der Code kommt erst noch, also keine Tastatur über dem Hinweis. */
export function CodeForm({ busy, error, wait, onClaim }: { wait?: boolean; busy?: boolean; error?: string; onClaim: (code: string) => void }) {
  const { probe } = useBackend();
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(""); // die Meldung gilt nur für den Code, der geprüft wurde
  const ok = codeReady(code);
  const go = () => { if (!ok || busy) return; setSent(code); onClaim(code); };
  return (
    <View style={{ gap: space.m }}>
      {probe && <Text kind="small" tone="muted">In der Probe gibt es kein Panel. Der Code ist {PROBE_PANEL}.</Text>}
      <Field label="Code" value={code} onChangeText={(t) => setCode(formatCode(t))} placeholder="XXXX XXXX" autoFocus={!wait} autoCapitalize="characters" autoCorrect={false} spellCheck={false}
        autoComplete="off" textContentType="none" keyboardType={Platform.OS === "android" ? "visible-password" : "ascii-capable"} returnKeyType="go" onSubmitEditing={go}
        style={{ fontFamily: font.mono, fontSize: 28, letterSpacing: 4, textAlign: "center", minHeight: 68 }} />
      {misread(code) && <Text kind="small" tone="muted">I, O, 0 und 1 kommen im Code nicht vor. Schau noch einmal hin.</Text>}
      <ErrorText>{code === sent ? error : ""}</ErrorText>
      <Button title="Weiter" onPress={go} loading={busy} disabled={!ok} />
    </View>
  );
}

/** Beide Layouts als kleines Bild, bei Layout 1 dazu die Räume. roomsOnly: nur die Räume. */
export function LayoutForm({ options, layout: first, rooms: firstRooms, action, roomsOnly, busy, error, onSave }: {
  options: Options; layout: Layout; rooms: string[]; action: string; roomsOnly?: boolean; busy?: boolean; error?: string; onSave: (layout: Layout, rooms: string[]) => void;
}) {
  const [layout, setLayout] = useState(first);
  const [rooms, setRooms] = useState(firstRooms);
  const missing = layout === 1 ? roomsMissing(options, rooms) : 0;
  return (
    <View style={{ gap: space.xl }}>
      {!roomsOnly && <View style={{ gap: space.m }} accessibilityRole="radiogroup">
        {([1, 2] as const).map((l) => {
          const on = l === layout;
          return (
            <Pressable key={l} onPress={() => setLayout(l)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${LAYOUTS[l].name}. ${LAYOUTS[l].text}`}
              style={({ pressed }) => [st.layout, on && { borderColor: color.accent }, pressed && { opacity: 0.7 }]}>
              <Preview layout={l} />
              <View style={st.caption}>
                <View style={{ flex: 1 }}>
                  <Text kind="strong">{LAYOUTS[l].name}</Text>
                  <Text kind="small" tone="muted">{LAYOUTS[l].text}</Text>
                </View>
                {on && <Icon name="check" tint={color.accent} />}
              </View>
            </Pressable>
          );
        })}
      </View>}
      {layout === 1 && <RoomChoice options={options} rooms={rooms} onChange={setRooms} />}
      <View style={{ gap: space.m }}>
        <ErrorText>{error}</ErrorText>
        {/* Ohne vollständige Auswahl bleibt bei Layout 2 die alte stehen */}
        <Button title={action} onPress={() => onSave(layout, roomsMissing(options, rooms) > 0 ? firstRooms : rooms)} loading={busy} disabled={missing > 0} />
      </View>
    </View>
  );
}

export function Preview({ layout }: { layout: Layout }) {
  return <Image source={LAYOUTS[layout].image} style={st.image} resizeMode="contain" accessible={false} />;
}

function RoomChoice({ options: o, rooms, onChange }: { options: Options; rooms: string[]; onChange: (rooms: string[]) => void }) {
  if (!o.indoor.length && !o.outdoor.length) {
    return <Text tone="muted">Noch misst kein Sparrow. Sobald einer dazukommt, zeigt das Panel ihn von selbst.</Text>;
  }
  const choice = o.indoor.length > o.slots;
  const missing = roomsMissing(o, rooms);
  const full = missing <= 0;
  return (
    <View style={{ gap: space.xl }}>
      {o.indoor.length > 0 && (
        <View style={{ gap: space.s }}>
          <View>
            <Label>{choice ? `${o.slots === 2 ? "Zwei" : "Drei"} Räume drinnen` : "Drinnen"}</Label>
            <Card>
              {o.indoor.map((r, i) => {
                const at = rooms.indexOf(r.id);
                return (
                  <Row key={r.id} first={i === 0} title={r.name} tone={choice && full && at < 0 ? "muted" : undefined}
                    label={at < 0 ? `${r.name}, nicht gewählt` : `${r.name}, Spalte ${at + 1}`}
                    onPress={choice && (at >= 0 || !full) ? () => onChange(toggleRoom(o, rooms, r.id)) : undefined}
                    right={at >= 0 && <View style={st.number}><Text kind="small" tone="onAccent" maxFontSizeMultiplier={1.3} style={{ fontFamily: font.semi }}>{at + 1}</Text></View>} />
                );
              })}
            </Card>
          </View>
          {choice && (
            <Text kind="small" tone="muted" style={{ paddingHorizontal: space.xs }}>
              {full ? "Zum Tauschen erst einen Raum abwählen." : missing === 1 ? "Wähle noch einen Raum." : `Wähle noch ${missing} Räume.`}
            </Text>
          )}
        </View>
      )}
      {o.outdoor.length > 0 && (
        <View>
          <Label>{o.outdoor.length > 1 ? "Einer draußen" : "Draußen, immer dabei"}</Label>
          <Card>
            {o.outdoor.map((r, i) => {
              const on = rooms.includes(r.id);
              return (
                <Row key={r.id} first={i === 0} title={r.name} label={on ? `${r.name}, gewählt` : `${r.name}, nicht gewählt`}
                  onPress={o.outdoor.length > 1 ? () => onChange(toggleRoom(o, rooms, r.id)) : undefined} right={on && <Icon name="check" tint={color.accent} />} />
              );
            })}
          </Card>
        </View>
      )}
    </View>
  );
}

/** Ortsnamen suchen. Gespeichert wird beim Antippen. */
export function PlaceForm({ busy, error, onPick }: { busy?: boolean; error?: string; onPick: (place: Place) => void }) {
  const { api, probe } = useBackend();
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Place | null>(null);
  const [search] = useState(() => new PlaceSearch((t) => api.searchPlaces(t)));
  const state = useSyncExternalStore(search.subscribe, search.current);
  useEffect(() => () => search.stop(), [search]);
  const pick = (p: Place) => {
    if (busy) return;
    setPicked(p);
    onPick(p);
  };
  return (
    <View style={{ gap: space.m }}>
      <Field label="Ort" value={text} onChangeText={(t) => { setText(t); search.type(t); }} placeholder="Ort oder Postleitzahl" autoFocus autoCorrect={false} autoComplete="off" textContentType="none" returnKeyType="search" maxLength={80} />
      <Text kind="small" tone="muted">
        {probe ? "In der Probe gibt es nur Musterstadt und Beispielhausen, gesucht wird nirgends." : "Was du hier eintippst, geht an den Wetterdienst Open-Meteo. Deinen Standort fragt Hans nicht ab."}
      </Text>
      <View accessibilityLiveRegion="polite" style={{ gap: space.m }}>
        <ErrorText>{error}</ErrorText>
        {state.at === "searching" && <ActivityIndicator color={color.accent} style={{ padding: space.l }} accessibilityLabel="Sucht" />}
        {state.at === "none" && <Text>Keinen Ort namens „{state.text}“ gefunden. Prüf die Schreibweise oder nimm den nächstgrößeren Ort.</Text>}
        {state.at === "error" && (
          <>
            <ErrorText>{state.message}</ErrorText>
            <Button title="Nochmal versuchen" kind="quiet" onPress={() => search.retry()} />
          </>
        )}
        {state.at === "hits" && (
          <Card>
            {state.places.map((p, i) => (
              <Row key={`${p.name}|${p.detail}`} first={i === 0} title={p.name} detail={p.detail} label={`${p.name}, ${p.detail}`} onPress={() => pick(p)}
                right={busy && picked === p ? <ActivityIndicator color={color.accent} /> : <Icon name="right" size={18} tint={color.muted} />} />
            ))}
          </Card>
        )}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  layout: { backgroundColor: color.surface, borderRadius: radius.l, overflow: "hidden", borderWidth: 2, borderColor: "transparent" },
  caption: { flexDirection: "row", alignItems: "center", gap: space.m, paddingHorizontal: space.l, paddingVertical: space.m },
  image: { width: "100%", height: undefined, aspectRatio: 800 / 480 },
  number: { minWidth: 28, height: 28, borderRadius: radius.pill, backgroundColor: color.accent, alignItems: "center", justifyContent: "center" },
});
