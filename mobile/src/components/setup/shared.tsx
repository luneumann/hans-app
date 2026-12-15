import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Hans } from "@/components/hans";
import { Button, ErrorText, Field, Segments, Text } from "@/components/ui";
import { cleanName, NAME_MAX } from "@/lib/inviteText";
import { NEW_PANEL } from "@/lib/panel/panel";
import { isUnfinished } from "@/lib/readings";
import { color, radius, space } from "@/lib/theme";

/** Seiten, die Sparrow und Panel beim Einrichten teilen. */
type Saving = { busy?: boolean; error?: string };

/** Jede Seite: eine Überschrift, höchstens zwei kurze Sätze. */
export function Page({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <View style={{ gap: space.xl }}>
      <View style={{ gap: space.s }}>
        <Text kind="display" accessibilityRole="header">{title}</Text>
        {text ? <Text tone="muted">{text}</Text> : null}
      </View>
      {children}
    </View>
  );
}

export function Busy({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <View style={st.center}>
      <Hans />
      <View style={{ gap: space.s }} accessibilityLiveRegion="polite">
        <Text kind="display" style={{ textAlign: "center" }}>{title}</Text>
        {text ? <Text tone="muted" style={{ textAlign: "center" }}>{text}</Text> : null}
      </View>
      <ActivityIndicator color={color.accent} />
      {children}
    </View>
  );
}

export function HomeStep({ step, onSave }: { step: Saving; onSave: (name: string) => void }) {
  const [name, setName] = useState("Zuhause");
  const clean = cleanName(name);
  const save = () => { if (clean) onSave(clean); };
  return (
    <Page title="Wie heißt deine Wohnung?">
      <View style={{ gap: space.m }}>
        <Field label="Name" value={name} onChangeText={setName} maxLength={NAME_MAX} returnKeyType="done" onSubmitEditing={save} />
        <ErrorText>{step.error}</ErrorText>
        <Button title="Weiter" onPress={save} loading={step.busy} disabled={!clean} />
      </View>
    </Page>
  );
}

const INSIDE = ["Wohnzimmer", "Schlafzimmer", "Küche", "Bad", "Kinderzimmer", "Flur"];
const OUTSIDE = ["Balkon", "Terrasse", "Garten"];

/** Raum für Sparrow oder Panel. indoorOnly: ohne Draußen, ein Panel hängt nicht im Regen. */
export function RoomStep({ step, taken, title = "Wo steht dein Sparrow?", action = "Weiter", indoorOnly, onSave }: {
  step: Saving & { name: string; outdoor: boolean }; taken: string[]; title?: string; action?: string; indoorOnly?: boolean; onSave: (name: string, outdoor: boolean) => void;
}) {
  const [name, setName] = useState(step.name);
  const [outdoor, setOutdoor] = useState(step.outdoor);
  const clean = cleanName(name);
  const reserved = !!clean && (isUnfinished({ name: clean }) || clean === NEW_PANEL);
  const doubled = !!clean && clean !== step.name && taken.includes(clean);
  const ok = !!clean && !reserved;
  const ideas = [...INSIDE, ...(indoorOnly ? [] : OUTSIDE)].filter((n) => !taken.includes(n));
  return (
    <Page title={title}>
      <View style={st.chips}>
        {ideas.map((n) => {
          const on = n === clean;
          return (
            <Pressable key={n} onPress={() => { setName(n); setOutdoor(OUTSIDE.includes(n)); }} accessibilityRole="button" accessibilityState={{ selected: on }}
              style={({ pressed }) => [st.chip, on && { backgroundColor: color.accent }, pressed && { opacity: 0.6 }]}>
              <Text tone={on ? "onAccent" : "ink"}>{n}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ gap: space.m }}>
        <Field label="Oder ein eigener Name" value={name} onChangeText={setName} maxLength={NAME_MAX} returnKeyType="done" />
        {!indoorOnly && <Segments value={outdoor ? "out" : "in"} onChange={(k) => setOutdoor(k === "out")} options={[{ key: "in", text: "Drinnen" }, { key: "out", text: "Draußen" }]} />}
        {doubled && <Text kind="small" tone="muted">Den Raum „{clean}“ gibt es schon.</Text>}
        {reserved && <Text kind="small" tone="muted">Bitte nimm einen anderen Namen.</Text>}
        <ErrorText>{step.error}</ErrorText>
        <Button title={action} onPress={() => ok && onSave(clean, outdoor)} loading={step.busy} disabled={!ok} />
      </View>
    </Page>
  );
}

const st = StyleSheet.create({
  center: { flexGrow: 1, justifyContent: "center", alignItems: "center", gap: space.xl, paddingBottom: space.xl },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.s },
  chip: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.l, borderRadius: radius.pill, backgroundColor: color.surface },
});
