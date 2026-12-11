import { CameraView, useCameraPermissions } from "expo-camera";
import { useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from "react-native";
import { Hans } from "@/components/hans";
import { useFault } from "@/components/probe";
import { Button, Card, ErrorText, Field, Icon, Label, Row, Segments, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { value } from "@/lib/format";
import { cleanName, NAME_MAX } from "@/lib/inviteText";
import { isUnfinished } from "@/lib/readings";
import { parsePairCode, typedCode } from "@/lib/setup/code";
import type { Problem, Step } from "@/lib/setup/flow";
import type { JoinPhase, Net } from "@/lib/setup/radio";
import { color, font, radius, space } from "@/lib/theme";

type At<K extends Step["at"]> = Extract<Step, { at: K }>;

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
    <Page title="Dein neuer Sparrow ist noch nicht fertig" text="Halte ihn bereit. Du scannst seinen Code noch einmal.">
      <View style={{ gap: space.m }}>
        <Button title="Weiter einrichten" onPress={onGo} />
        <Button title="Doch nicht hinzufügen" kind="quiet" loading={busy} onPress={async () => { setBusy(true); await onDiscard(); setBusy(false); }} />
      </View>
    </Page>
  );
}

export function CodeStep({ step, wifi, onCode }: { step: At<"code">; wifi: boolean; onCode: (code: string) => void }) {
  const { probe } = useBackend();
  const fault = useFault();
  const [permission, request] = useCameraPermissions();
  const [code, setCode] = useState(typedCode(step.code));
  const seen = useRef<string | null>(step.error ? parsePairCode(step.code) : null); // denselben Code nicht immer wieder losschicken
  const valid = parsePairCode(code);

  function send(c: string) {
    seen.current = c;
    setCode(typedCode(c));
    onCode(c);
  }
  function scanned({ data }: { data: string }) {
    const c = parsePairCode(data);
    if (c && !step.busy && seen.current !== c) send(c);
  }

  const denied = fault === "camera" || (!!permission && !permission.granted && !permission.canAskAgain);
  return (
    <Page title="Schalte deinen Sparrow ein" text={wifi ? "Scanne dann den Code auf dem Sparrow, dessen WLAN du wechseln willst." : "Scanne dann seinen Code."}>
      <View style={st.camera}>
        {!denied && permission?.granted ? (
          <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={step.busy ? undefined : scanned} />
        ) : (
          <View style={st.cameraOff}>
            {denied && <Text style={{ textAlign: "center" }}>Hans darf die Kamera nicht benutzen. Erlaube es in den Einstellungen oder tippe den Code ein.</Text>}
            {denied
              ? <Button title="Einstellungen öffnen" kind="quiet" onPress={() => Linking.openSettings()} />
              : permission && <Button title="Code scannen" kind="quiet" onPress={() => { request(); }} />}
          </View>
        )}
      </View>
      <View style={{ gap: space.m }}>
        <Field label="Oder Code eintippen" value={code} onChangeText={(t) => setCode(typedCode(t))} placeholder="ABCDE FGHJK" autoCapitalize="characters" autoCorrect={false} spellCheck={false}
          returnKeyType="done" onSubmitEditing={() => valid && send(valid)} maxFontSizeMultiplier={1.5} style={{ fontFamily: font.mono, fontSize: 20, letterSpacing: 2 }} />
        <ErrorText>{step.error}</ErrorText>
        <Button title="Weiter" onPress={() => valid && send(valid)} loading={step.busy} disabled={!valid} />
        {probe && !valid && <Button title="Probe-Code einsetzen" kind="quiet" onPress={() => setCode(typedCode(probe.nextCode(wifi)))} />}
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

export const SearchStep = () => <Busy title="Hans sucht deinen Sparrow" text="Bleib mit dem iPhone in der Nähe." />;

const PROBLEMS: Record<Problem, { title: string; text: string; tips?: string[]; settings?: boolean; code?: boolean }> = {
  bt_off: { title: "Bluetooth ist aus", text: "Schalte es im Kontrollzentrum ein, dann geht es hier weiter." },
  bt_denied: { title: "Bluetooth ist nicht erlaubt", text: "Nur so findet Hans deinen Sparrow. Erlaube es in den Einstellungen unter „Hans“.", settings: true },
  not_found: { title: "Nicht gefunden", text: "Das hilft meistens:", tips: ["Ist der Sparrow eingeschaltet?", "Geh mit dem iPhone näher heran.", "Schalte ihn aus und wieder ein."], code: true },
  code: { title: "Das ist ein anderer Sparrow", text: "Der Code passt nicht zu dem Sparrow, den Hans hier findet. Vergleich ihn noch einmal.", code: true },
  lost: { title: "Die Verbindung ist abgerissen", text: "Geh näher an den Sparrow und versuch es noch einmal." },
};

export function ProblemStep({ step, onAgain, onCode }: { step: At<"problem">; onAgain: () => void; onCode: () => void }) {
  const p = PROBLEMS[step.kind];
  return (
    <Page title={p.title} text={p.text}>
      {p.tips && <Card>{p.tips.map((t, i) => <Row key={t} first={i === 0} title={t} />)}</Card>}
      <View style={{ gap: space.m }}>
        {p.settings && <Button title="Einstellungen öffnen" onPress={() => Linking.openSettings()} />}
        <Button title="Nochmal versuchen" kind={p.settings ? "quiet" : "primary"} onPress={onAgain} />
        {p.code && <Button title="Anderer Code" kind="quiet" onPress={onCode} />}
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

const PHASES: { key: JoinPhase; text: string }[] = [
  { key: "connecting", text: "Mit dem WLAN verbinden" },
  { key: "ip", text: "Beim Router anmelden" },
  { key: "internet", text: "Internet prüfen" },
];

export function JoiningStep({ step }: { step: At<"joining"> }) {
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
  camera: { aspectRatio: 1.35, borderRadius: radius.l, overflow: "hidden", backgroundColor: color.pressed },
  cameraOff: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.m, padding: space.l },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.s },
  chip: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.l, borderRadius: radius.pill, backgroundColor: color.surface },
  big: { fontFamily: font.medium, fontSize: 64, lineHeight: 74, letterSpacing: -2, fontVariant: ["tabular-nums"] },
});
