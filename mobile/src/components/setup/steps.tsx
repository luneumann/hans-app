import { useState, type ReactNode } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import { Hans } from "@/components/hans";
import { Button, Card, ErrorText, Field, Icon, Label, Row, Segments, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { value } from "@/lib/format";
import { cleanName, NAME_MAX } from "@/lib/inviteText";
import { isUnfinished } from "@/lib/readings";
import type { Problem, Step, Stuck } from "@/lib/setup/flow";
import type { Net } from "@/lib/setup/radio";
import { color, font, radius, space } from "@/lib/theme";

type At<K extends Step["at"]> = Extract<Step, { at: K }>;

const android = Platform.OS === "android";
/** iOS-Wortlaut bleibt, Android bekommt seine eigenen Namen. */
const PHONE = android ? "Handy" : "iPhone";

/** Jede Seite: eine Überschrift, höchstens zwei kurze Sätze. */
function Page({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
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

function Busy({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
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

export function HomeStep({ step, onSave }: { step: At<"home">; onSave: (name: string) => void }) {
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

export function ResumeStep({ onGo, onDiscard }: { onGo: () => void; onDiscard: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Page title="Dein neuer Sparrow ist noch nicht fertig" text="Halte ihn bereit.">
      <View style={{ gap: space.m }}>
        <Button title="Weiter einrichten" onPress={onGo} />
        <Button title="Doch nicht hinzufügen" kind="quiet" loading={busy} onPress={async () => { setBusy(true); await onDiscard(); setBusy(false); }} />
      </View>
    </Page>
  );
}

/**
 * Wie lange BOOT nach RESET gehalten wird, um das WLAN zu wechseln. Bis Firmware 1.0.1 auf den Geräten ist,
 * achtet der Sparrow erst rund drei Sekunden nach RESET auf BOOT, darum sechs. Danach: BOOT_HOLD = "zwei" und
 * BOOT_STEP = "2. RESET loslassen, dann BOOT halten" (plus die Sekunden).
 */
const BOOT_HOLD = "sechs";
const BOOT_STEP = `2. BOOT ${BOOT_HOLD} Sekunden halten`;

/** Hinweis, wenn die Suche keinen Sparrow findet. Wortlaut von Luki freigegeben. */
const NOT_FOUND = {
  title: "Kein Sparrow gefunden.",
  text: "Steck ihn per USB-C ein und drück kurz RESET. Bei leerem Akku startet die Einrichtung erst, wenn er am Kabel hängt.",
};

export const CheckStep = () => <Busy title="Einen Moment" />;

export function GuideStep({ wifi, onGo }: { wifi: boolean; onGo: () => void }) {
  const { probe } = useBackend();
  return (
    <Page title="Weck deinen Sparrow" text={wifi ? "Danach findet Hans ihn zehn Minuten lang." : "Drück an ihm kurz auf RESET. Danach findet Hans ihn zehn Minuten lang."}>
      {wifi && (
        <Card>
          <Row first title="1. RESET kurz drücken" />
          <Row title={BOOT_STEP} />
        </Card>
      )}
      <View style={{ gap: space.m }}>
        {probe && <Text kind="small" tone="muted">In der Probe brauchst du keinen Sparrow.</Text>}
        <Button title="Sparrow suchen" onPress={onGo} />
      </View>
    </Page>
  );
}

export function ChooseStep({ step, onPick, onAgain }: { step: At<"choose">; onPick: (name: string) => void; onAgain: () => void }) {
  return (
    <Page title="Welcher ist deiner?" text="Der Name steht auf der Karte in der Box.">
      <Card>
        {step.names.map((n, i) => <Row key={n} first={i === 0} title={n} onPress={() => onPick(n)} right={<Icon name="right" size={18} tint={color.muted} />} />)}
      </Card>
      <View style={{ gap: space.m }}>
        <Text kind="small" tone="muted">Deiner fehlt? Weck ihn noch einmal.</Text>
        <Button title="Neu suchen" kind="quiet" onPress={onAgain} />
      </View>
    </Page>
  );
}

export function KnownStep({ step, onWifi, onAnother }: { step: At<"known">; onWifi: () => void; onAnother: () => void }) {
  return (
    <Page title="Den kennt Hans schon" text={`Dieser Sparrow misst bei dir: ${step.room.name}.`}>
      <View style={{ gap: space.m }}>
        <Button title="Anderen Sparrow hinzufügen" onPress={onAnother} />
        <Button title="Sein WLAN wechseln" kind="quiet" onPress={onWifi} />
      </View>
    </Page>
  );
}

const SEARCHING = {
  search: { title: "Hans sucht deinen Sparrow", text: `Bleib mit dem ${PHONE} in der Nähe.` },
  connect: { title: "Hans verbindet sich", text: "Das dauert ein paar Sekunden." },
  restart: { title: "Dein Sparrow startet neu", text: "Gleich kannst du ein anderes WLAN wählen." },
};
export const SearchStep = ({ step }: { step: At<"search"> }) => <Busy {...SEARCHING[step.what]} />;

const minutes = (n?: number) => (n === 1 ? "einer Minute" : `${n ?? 15} Minuten`);
type ProblemText = { title: string; text: string; tips?: string[]; settings?: boolean; again?: string; other?: boolean };
/** again: Beschriftung, leer = kein Knopf · other: einen anderen Sparrow nehmen */
const PROBLEMS: Record<Problem, ProblemText> = {
  bt_off: { title: "Bluetooth ist aus", text: `Schalte es ${android ? "in den Schnelleinstellungen" : "im Kontrollzentrum"} ein, dann geht es hier weiter.` },
  bt_denied: { title: "Bluetooth ist nicht erlaubt", text: android
    ? `Nur so findet Hans deinen Sparrow. Erlaube in den Einstellungen unter „Berechtigungen“ „${Number(Platform.Version) >= 31 ? "Geräte in der Nähe" : "Standort"}“.`
    : "Nur so findet Hans deinen Sparrow. Erlaube es in den Einstellungen unter „Hans“.", settings: true },
  not_found: { ...NOT_FOUND, tips: [`War er schon im WLAN? Dann drück RESET und halte danach BOOT ${BOOT_HOLD} Sekunden.`, `Geh mit dem ${PHONE} näher heran.`] },
  lost: { title: "Die Verbindung ist abgerissen", text: "Geh näher an den Sparrow und versuch es noch einmal. Findet Hans ihn nicht, drück an ihm RESET." },
  update: { title: "Hans braucht ein Update", text: "Dein Sparrow ist neuer als diese App. Lade die neueste Version, dann geht es weiter.", again: "" },
  foreign: { title: "Der gehört nicht hierher", text: "Dieser Sparrow ist nicht in deiner Wohnung angemeldet. Vergleich den Namen auf der Karte in der Box.", again: "", other: true },
  taken: { title: "Er gehört schon jemandem", text: "Dieser Sparrow ist in einer anderen Wohnung angemeldet. Lass dich dorthin einladen oder frag Luki.", again: "", other: true },
  full: { title: "Mehr Sparrows gehen nicht", text: "In eine Wohnung passen höchstens 20. Frag Luki.", again: "" },
  limited: { title: "Zu viele Versuche", text: "Warte kurz und versuch es dann noch einmal." },
  not_ready: { title: "Das geht noch nicht", text: "Hans kann noch keine Sparrows anmelden. Frag Luki oder versuch es später." },
  server: { title: "Das hat nicht geklappt", text: "Versuch es noch einmal." },
};

export function ProblemStep({ step, onAgain, onOther, onClose }: { step: At<"problem">; onAgain: () => void; onOther: () => void; onClose: () => void }) {
  const p = PROBLEMS[step.kind];
  const again = p.again ?? "Nochmal versuchen";
  return (
    <Page title={p.title} text={step.kind === "limited" ? `Probier es in ${minutes(step.minutes)} wieder.` : step.text ?? p.text}>
      {p.tips && <Card>{p.tips.map((t, i) => <Row key={t} first={i === 0} title={t} />)}</Card>}
      <View style={{ gap: space.m }}>
        {p.settings && <Button title="Einstellungen öffnen" onPress={() => Linking.openSettings()} />}
        {again && <Button title={again} kind={p.settings ? "quiet" : "primary"} onPress={onAgain} />}
        {p.other && <Button title="Anderen Sparrow suchen" onPress={onOther} />}
        {!again && !p.other && <Button title="Schließen" onPress={onClose} />}
      </View>
    </Page>
  );
}

/** Signalstärke als vier Balken. */
function Bars({ signal }: { signal: number }) {
  const n = signal >= 65 ? 4 : signal >= 45 ? 3 : signal >= 25 ? 2 : 1;
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 2 }} accessible={false}>
      {[1, 2, 3, 4].map((i) => <View key={i} style={{ width: 4, borderRadius: 2, height: 3 + i * 4, backgroundColor: i <= n ? color.ink : color.line }} />)}
    </View>
  );
}
const strength = (n: number) => (n >= 65 ? "sehr gut" : n >= 45 ? "gut" : n >= 25 ? "schwach" : "sehr schwach");
const netNote = (n: Net) => (n.sec === "unsupported" ? "kann der Sparrow nicht" : n.sec === "open" ? "ohne Passwort" : null);

export function NetsStep({ step, onPick, onReload }: { step: At<"nets">; onPick: (n: Net) => void; onReload: () => void }) {
  if (!step.nets) return <Busy title="Gefunden" text="Dein Sparrow sucht jetzt nach WLAN." />;
  const none = step.nets.length === 0;
  return (
    <Page title={none ? "Kein WLAN gefunden" : "Welches WLAN?"} text={none ? "Stell den Sparrow näher an deinen Router." : undefined}>
      <ErrorText>{step.error}</ErrorText>
      {!none && (
        <Card>
          {step.nets.map((n, i) => (
            <Row key={n.ssid} first={i === 0} title={n.ssid} detail={netNote(n)} tone={n.sec === "unsupported" ? "muted" : undefined}
              label={`${n.ssid}, Empfang ${strength(n.signal)}`} onPress={n.sec === "unsupported" ? undefined : () => onPick(n)} right={<Bars signal={n.signal} />} />
          ))}
        </Card>
      )}
      <View style={{ gap: space.m }}>
        {!none && <Text kind="small" tone="muted">Fehlt deins? Der Sparrow kann nur 2,4 GHz. Das lässt sich im Router einschalten.</Text>}
        <Button title="Neu suchen" kind="quiet" onPress={onReload} />
      </View>
    </Page>
  );
}

export function PasswordStep({ step, value: text, onChange, onJoin }: { step: At<"password">; value: string; onChange: (t: string) => void; onJoin: (p: string) => void }) {
  const [show, setShow] = useState(false);
  const ok = text.length >= 8 && text.length <= 63;
  return (
    <Page title={`Passwort für „${step.net.ssid}“`} text="Es geht direkt an den Sparrow und wird sonst nirgends gespeichert.">
      <View style={{ gap: space.m }}>
        <Field label="WLAN-Passwort" value={text} onChangeText={onChange} autoFocus secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} spellCheck={false}
          textContentType="none" returnKeyType="go" onSubmitEditing={() => ok && onJoin(text)} />
        <ErrorText>{step.error}</ErrorText>
        <Button title="Verbinden" onPress={() => onJoin(text)} disabled={!ok} />
        <Button title={show ? "Passwort verbergen" : "Passwort zeigen"} kind="quiet" onPress={() => setShow(!show)} />
      </View>
    </Page>
  );
}

const PHASES = [
  { key: "connecting", text: "Mit dem WLAN verbinden" },
  { key: "checking", text: "Internet prüfen" },
];
const STUCK: Record<Stuck, { title: string; text: string }> = {
  wifi_failed: { title: "Das WLAN antwortet nicht", text: "Stell den Sparrow näher an den Router oder nimm ein anderes WLAN." },
  no_internet: { title: "Das WLAN hat kein Internet", text: "Sobald es wieder da ist, geht es hier von selbst weiter." },
  server_unreachable: { title: "Das WLAN lässt Hans nicht durch", text: "Verlangt es eine Anmeldeseite, wie im Hotel? Dann nimm ein anderes." },
};
/** Wenn die App nicht mehr nachfragt (Frist um), kann es nicht „von selbst weitergehen“. */
const GAVE_UP: Partial<Record<Stuck, string>> = {
  no_internet: "Prüf den Router. Dann versuch es noch einmal oder nimm ein anderes WLAN.",
};

export function JoiningStep({ step, onOther }: { step: At<"joining">; onOther: () => void }) {
  if (step.stuck) {
    const p = STUCK[step.stuck];
    const over = step.stuck === "wifi_failed" || step.gaveUp;
    return (
      <Page title={p.title} text={(step.gaveUp && GAVE_UP[step.stuck]) || p.text}>
        <Button title={over ? "Nochmal oder anderes WLAN" : "Anderes WLAN wählen"} onPress={onOther} />
        {!over && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.m }}>
            <ActivityIndicator color={color.accent} />
            <Text tone="muted" style={{ flexShrink: 1 }}>Dein Sparrow versucht es weiter.</Text>
          </View>
        )}
      </Page>
    );
  }
  const now = PHASES.findIndex((p) => p.key === step.phase);
  return (
    <Page title="Dein Sparrow verbindet sich" text="Das dauert bis zu einer Minute.">
      <Card>
        {PHASES.map((p, i) => (
          <Row key={p.key} first={i === 0} title={p.text} tone={i > now ? "muted" : undefined}
            right={i < now ? <Icon name="check" tint={color.accent} /> : i === now ? <ActivityIndicator color={color.accent} /> : null} />
        ))}
      </Card>
    </Page>
  );
}

const INSIDE = ["Wohnzimmer", "Schlafzimmer", "Küche", "Bad", "Kinderzimmer", "Flur"];
const OUTSIDE = ["Balkon", "Terrasse", "Garten"];

export function RoomStep({ step, taken, onSave }: { step: At<"room">; taken: string[]; onSave: (name: string, outdoor: boolean) => void }) {
  const [name, setName] = useState(step.name);
  const [outdoor, setOutdoor] = useState(step.outdoor);
  const clean = cleanName(name);
  const reserved = !!clean && isUnfinished({ name: clean });
  const doubled = !!clean && clean !== step.name && taken.includes(clean);
  const ok = !!clean && !reserved;
  const ideas = [...INSIDE, ...OUTSIDE].filter((n) => !taken.includes(n));
  return (
    <Page title="Wo steht dein Sparrow?">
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
        <Segments value={outdoor ? "out" : "in"} onChange={(k) => setOutdoor(k === "out")} options={[{ key: "in", text: "Drinnen" }, { key: "out", text: "Draußen" }]} />
        {doubled && <Text kind="small" tone="muted">Den Raum „{clean}“ gibt es schon.</Text>}
        {reserved && <Text kind="small" tone="muted">Bitte nimm einen anderen Namen.</Text>}
        <ErrorText>{step.error}</ErrorText>
        <Button title="Weiter" onPress={() => ok && onSave(clean, outdoor)} loading={step.busy} disabled={!ok} />
      </View>
    </Page>
  );
}

export function WaitingStep({ step, onClose }: { step: At<"waiting">; onClose: () => void }) {
  return (
    <Busy title="Gleich kommt der erste Wert" text={step.slow ? "Das dauert länger als sonst. Du musst nicht warten, der Wert erscheint von selbst in der Übersicht." : `Hans hört auf deinen Sparrow: ${step.name}.`}>
      <Button title="Zur Übersicht" kind={step.slow ? "primary" : "quiet"} onPress={onClose} style={{ alignSelf: "stretch" }} />
    </Busy>
  );
}

export function DoneStep({ step, onAnother, onClose }: { step: At<"done">; onAnother: () => void; onClose: () => void }) {
  const l = step.room?.latest;
  if (!l) {
    return (
      <View style={st.center}>
        <Hans mood="glowing" />
        <Text kind="display" style={{ textAlign: "center" }}>Das neue WLAN klappt</Text>
        <Button title="Fertig" onPress={onClose} style={{ alignSelf: "stretch" }} />
      </View>
    );
  }
  return (
    <View style={st.center}>
      <Hans mood="glowing" />
      <View style={{ alignItems: "center" }}>
        <Label>{step.name}</Label>
        <Text maxFontSizeMultiplier={1.4} style={st.big}>{value(l.temperature, "temperature")}</Text>
        {l.humidity !== null && <Text kind="strong" tone="muted">{value(l.humidity, "humidity")}</Text>}
      </View>
      {step.needsOutdoor && <Text style={{ textAlign: "center" }}>Draußen misst noch keiner. Hast du noch einen Sparrow?</Text>}
      <View style={{ gap: space.m, alignSelf: "stretch" }}>
        <Button title="Zur Übersicht" onPress={onClose} />
        <Button title="Noch einen Sparrow" kind="quiet" onPress={onAnother} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  center: { flexGrow: 1, justifyContent: "center", alignItems: "center", gap: space.xl, paddingBottom: space.xl },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.s },
  chip: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.l, borderRadius: radius.pill, backgroundColor: color.surface },
  big: { fontFamily: font.medium, fontSize: 64, lineHeight: 74, letterSpacing: -2, fontVariant: ["tabular-nums"] },
});
