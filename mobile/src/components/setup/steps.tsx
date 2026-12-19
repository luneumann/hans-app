import { useState } from "react";
import { ActivityIndicator, Linking, Platform, StyleSheet, View } from "react-native";
import { Hans } from "@/components/hans";
import { Busy, Page } from "@/components/setup/shared";
import { Button, Card, ErrorText, Field, Icon, Label, Row, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { value } from "@/lib/format";
import type { LinkStep, Problem, Step, Stuck } from "@/lib/setup/flow";
import type { Net } from "@/lib/setup/radio";
import { CONNECTED, DISCARD, LATER, takesLonger, unreachable } from "@/lib/setup/texts";
import { color, font, space } from "@/lib/theme";
import { passwordField } from "@/lib/wifiMemory";

type At<K extends (Step | LinkStep)["at"]> = Extract<Step | LinkStep, { at: K }>;
type Say = { title: string; text: string };

/** Was sich zwischen Sparrow und Panel unterscheidet, sind nur die Texte. Das Panel hat seine in panelWords.ts. */
export type Words = {
  choose: { title: string; text: string; missing: string };
  searching: Record<"search" | "connect" | "restart", Say>;
  problems: Partial<Record<Problem, ProblemText>> & { server: ProblemText };
  nets: { searching: string; none: string; unsupported: string; band: string };
  password: string;
  joining: string;
  retrying: string;
  /** later: Es gibt den Knopf „Später weitermachen“. */
  stuck: (later: boolean) => Record<Stuck, Say>;
};

const android = Platform.OS === "android";
/** iOS-Wortlaut bleibt, Android bekommt seine eigenen Namen. */
export const PHONE = android ? "Handy" : "iPhone";

export function ResumeStep({ step, onGo, onDiscard }: { step: At<"resume">; onGo: () => void; onDiscard: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Page title="Dein neuer Sparrow ist noch nicht fertig" text="Halte ihn bereit.">
      <View style={{ gap: space.m }}>
        <Button title="Weiter einrichten" onPress={onGo} loading={step.busy} disabled={busy} />
        <Button title={DISCARD} kind="quiet" loading={busy} disabled={step.busy} onPress={async () => { setBusy(true); await onDiscard(); setBusy(false); }} />
      </View>
    </Page>
  );
}

/**
 * Wie lange BOOT nach RESET gehalten wird, um das WLAN zu wechseln. Gilt ab Firmware 1.0.1:
 * gezählt wird ab dem Start, das Fenster ist 10 s lang (docs/SPARROW-EINRICHTUNG.md).
 */
const BOOT_HOLD = "zwei";
const BOOT_STEP = `2. RESET loslassen, dann BOOT ${BOOT_HOLD} Sekunden halten`;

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

export function ChooseStep({ step, words = SPARROW, onPick, onAgain }: { words?: Words; step: At<"choose">; onPick: (name: string) => void; onAgain: () => void }) {
  return (
    <Page title={words.choose.title} text={words.choose.text}>
      <Card>
        {step.names.map((n, i) => <Row key={n} first={i === 0} title={n} onPress={() => onPick(n)} right={<Icon name="right" size={18} tint={color.muted} />} />)}
      </Card>
      <View style={{ gap: space.m }}>
        <Text kind="small" tone="muted">{words.choose.missing}</Text>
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
export const SearchStep = ({ step, words = SPARROW }: { step: At<"search">; words?: Words }) => <Busy {...words.searching[step.what]} />;

const minutes = (n?: number) => (n === 1 ? "einer Minute" : `${n ?? 15} Minuten`);
export type ProblemText = { title: string; text: string; tips?: string[]; settings?: boolean; again?: string; other?: boolean };
/** again: Beschriftung, leer = kein Knopf · other: einen anderen Sparrow nehmen */
const PROBLEMS: Record<Problem, ProblemText> = {
  bt_off: { title: "Bluetooth ist aus", text: `Schalte es ${android ? "in den Schnelleinstellungen" : "im Kontrollzentrum"} ein, dann geht es hier weiter.` },
  bt_denied: { title: "Bluetooth ist nicht erlaubt", text: android
    ? `Nur so findet Hans deinen Sparrow. Erlaube in den Einstellungen unter „Berechtigungen“ „${Number(Platform.Version) >= 31 ? "Geräte in der Nähe" : "Standort"}“.`
    : "Nur so findet Hans deinen Sparrow. Erlaube es in den Einstellungen unter „Hans“.", settings: true },
  not_found: { ...NOT_FOUND, tips: [`War er schon im WLAN? Dann drück RESET, lass los und halte BOOT ${BOOT_HOLD} Sekunden.`, `Geh mit dem ${PHONE} näher heran.`] },
  lost: { title: "Die Verbindung ist abgerissen", text: "Geh näher an den Sparrow und versuch es noch einmal. Findet Hans ihn nicht, drück an ihm RESET." },
  update: { title: "Hans braucht ein Update", text: "Dein Sparrow ist neuer als diese App. Lade die neueste Version, dann geht es weiter.", again: "" },
  foreign: { title: "Der gehört nicht hierher", text: "Dieser Sparrow ist nicht in deiner Wohnung angemeldet. Vergleich den Namen auf der Karte in der Box.", again: "", other: true },
  taken: { title: "Er gehört schon jemandem", text: "Dieser Sparrow ist in einer anderen Wohnung angemeldet. Lass dich dorthin einladen oder frag Luki.", again: "", other: true },
  full: { title: "Mehr Sparrows gehen nicht", text: "In eine Wohnung passen höchstens 20. Frag Luki.", again: "" },
  limited: { title: "Zu viele Versuche", text: "Warte kurz und versuch es dann noch einmal." },
  not_ready: { title: "Das geht noch nicht", text: "Hans kann noch keine Sparrows anmelden. Frag Luki oder versuch es später." },
  server: { title: "Das hat nicht geklappt", text: "Versuch es noch einmal." },
};

export function ProblemStep({ step, words = SPARROW, onAgain, onOther, onLater, onClose }: { words?: Words; step: At<"problem">; onAgain: () => void; onOther?: () => void; onLater?: () => Promise<void>; onClose: () => void }) {
  const p = words.problems[step.kind] ?? words.problems.server;
  const again = p.again ?? "Nochmal versuchen";
  return (
    <Page title={p.title} text={step.kind === "limited" ? `Probier es in ${minutes(step.minutes)} wieder.` : step.text ?? p.text}>
      {p.tips && <Card>{p.tips.map((t, i) => <Row key={t} first={i === 0} title={t} />)}</Card>}
      <View style={{ gap: space.m }}>
        {p.settings && <Button title="Einstellungen öffnen" onPress={() => Linking.openSettings()} />}
        {again && <Button title={again} kind={p.settings ? "quiet" : "primary"} onPress={onAgain} />}
        {p.other && onOther && <Button title="Anderen Sparrow suchen" onPress={onOther} />}
        {onLater && <LaterButton onLater={onLater} kind={again || p.other ? "quiet" : undefined} />}
        {!again && !p.other && !onLater && <Button title="Schließen" onPress={onClose} />}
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
const netNote = (n: Net, words: Words) => (n.sec === "unsupported" ? words.nets.unsupported : n.sec === "open" ? "ohne Passwort" : null);

export function NetsStep({ step, words = SPARROW, onPick, onReload }: { words?: Words; step: At<"nets">; onPick: (n: Net) => void; onReload: () => void }) {
  if (!step.nets) return <Busy title="Gefunden" text={words.nets.searching} />;
  const none = step.nets.length === 0;
  return (
    <Page title={none ? "Kein WLAN gefunden" : "Welches WLAN?"} text={none ? words.nets.none : undefined}>
      <ErrorText>{step.error}</ErrorText>
      {!none && (
        <Card>
          {step.nets.map((n, i) => (
            <Row key={n.ssid} first={i === 0} title={n.ssid} detail={netNote(n, words)} tone={n.sec === "unsupported" ? "muted" : undefined}
              label={`${n.ssid}, Empfang ${strength(n.signal)}`} onPress={n.sec === "unsupported" ? undefined : () => onPick(n)} right={<Bars signal={n.signal} />} />
          ))}
        </Card>
      )}
      <View style={{ gap: space.m }}>
        {!none && <Text kind="small" tone="muted">{words.nets.band}</Text>}
        <Button title="Neu suchen" kind="quiet" onPress={onReload} />
      </View>
    </Page>
  );
}

const REMEMBERED = "Gemerkt vom letzten Mal. Zum Ändern einfach neu tippen.";

export function PasswordStep({ step, words = SPARROW, value: text, onChange, onJoin }: { words?: Words; step: At<"password">; value: string; onChange: (t: string) => void; onJoin: (p: string) => void }) {
  const [show, setShow] = useState(false);
  const { remembered, password, canJoin, canShow } = passwordField(text, step.saved);
  return (
    <Page title={`Passwort für „${step.net.ssid}“`} text={words.password}>
      <View style={{ gap: space.m }}>
        <Field label="WLAN-Passwort" value={text} onChangeText={onChange} autoFocus secureTextEntry={!show || !canShow}
          placeholder={remembered ? "••••••••••" : undefined} placeholderTextColor={color.ink} accessibilityHint={remembered ? REMEMBERED : undefined} autoCapitalize="none" autoCorrect={false} spellCheck={false}
          textContentType="none" returnKeyType="go" onSubmitEditing={() => canJoin && onJoin(password)} />
        {remembered && <Text kind="small" tone="muted">{REMEMBERED}</Text>}
        <ErrorText>{step.error}</ErrorText>
        <Button title="Verbinden" onPress={() => onJoin(password)} disabled={!canJoin} />
        {canShow && <Button title={show ? "Passwort verbergen" : "Passwort zeigen"} kind="quiet" onPress={() => setShow(!show)} />}
      </View>
    </Page>
  );
}

const PHASES = [
  { key: "connecting", text: "Mit dem WLAN verbinden" },
  { key: "checking", text: "Internet prüfen" },
];
const STUCK = (later: boolean): Record<Stuck, Say> => ({
  wifi_failed: { title: "Das WLAN antwortet nicht", text: "Stell den Sparrow näher an den Router oder nimm ein anderes WLAN." },
  no_internet: { title: "Das WLAN hat kein Internet", text: "Sobald es wieder da ist, geht es hier von selbst weiter." },
  server_unreachable: unreachable("Dein Sparrow", later),
  unknown: takesLonger("Dein Sparrow", later),
});
/** Wenn die App nicht mehr nachfragt (Frist um), kann es nicht „von selbst weitergehen“. */
const GAVE_UP: Partial<Record<Stuck, string>> = {
  no_internet: "Prüf den Router. Dann versuch es noch einmal oder nimm ein anderes WLAN.",
};

/** Gibt Rückmeldung, denn das Beenden kann ein paar Sekunden dauern. */
function LaterButton({ onLater, kind }: { onLater: () => Promise<void>; kind?: "quiet" }) {
  const [busy, setBusy] = useState(false);
  return <Button title={LATER} kind={kind} loading={busy} onPress={async () => { setBusy(true); await onLater(); }} />;
}

export function JoiningStep({ step, words = SPARROW, onOther, onLater }: { words?: Words; step: At<"joining">; onOther: () => void; onLater?: () => Promise<void> }) {
  if (step.stuck) {
    const p = words.stuck(!!onLater)[step.stuck];
    const over = step.stuck === "wifi_failed" || step.gaveUp;
    const first = step.stuck !== "wifi_failed" && !!onLater;
    return (
      <Page title={p.title} text={(step.gaveUp && GAVE_UP[step.stuck]) || p.text}>
        <View style={{ gap: space.m }}>
          {first && <LaterButton onLater={onLater} />}
          <Button title={over ? "Nochmal oder anderes WLAN" : "Anderes WLAN wählen"} kind={first ? "quiet" : "primary"} onPress={onOther} />
          {!first && onLater && <LaterButton onLater={onLater} kind="quiet" />}
        </View>
        {!over && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.m }}>
            <ActivityIndicator color={color.accent} />
            <Text tone="muted" style={{ flexShrink: 1 }}>{words.retrying}</Text>
          </View>
        )}
      </Page>
    );
  }
  const now = PHASES.findIndex((p) => p.key === step.phase);
  return (
    <Page title={words.joining} text="Das dauert bis zu einer Minute.">
      <Card>
        {PHASES.map((p, i) => (
          <Row key={p.key} first={i === 0} title={p.text} tone={i > now ? "muted" : undefined}
            right={i < now ? <Icon name="check" tint={color.accent} /> : i === now ? <ActivityIndicator color={color.accent} /> : null} />
        ))}
      </Card>
    </Page>
  );
}

const SPARROW: Words = {
  choose: { title: "Welcher ist deiner?", text: "Der Name steht auf der Karte in der Box.", missing: "Deiner fehlt? Weck ihn noch einmal." },
  searching: SEARCHING,
  problems: PROBLEMS,
  nets: {
    searching: "Dein Sparrow sucht jetzt nach WLAN.",
    none: "Stell den Sparrow näher an deinen Router.",
    unsupported: "kann der Sparrow nicht",
    band: "Fehlt deins? Der Sparrow kann nur 2,4 GHz. Das lässt sich im Router einschalten.",
  },
  password: `Es geht direkt an den Sparrow. Hans merkt es sich nur auf diesem ${PHONE}.`,
  joining: "Dein Sparrow verbindet sich",
  retrying: "Dein Sparrow versucht es weiter.",
  stuck: STUCK,
};

export function WaitingStep({ step, onClose }: { step: At<"waiting">; onClose: () => void }) {
  return (
    <Busy title="Gleich kommt der erste Wert" text={step.slow ? "Das dauert länger als sonst. Du musst nicht warten, der Wert erscheint von selbst in der Übersicht." : `Hans hört auf deinen Sparrow: ${step.name}.`}>
      <Button title="Zur Übersicht" kind={step.slow ? "primary" : "quiet"} onPress={onClose} style={{ alignSelf: "stretch" }} />
    </Busy>
  );
}

export function ConnectedStep({ onAnother, onClose }: { onAnother: () => void; onClose: () => void }) {
  return (
    <View style={st.center}>
      <Hans />
      <View style={{ gap: space.s }}>
        <Text kind="display" style={{ textAlign: "center" }}>{CONNECTED.title}</Text>
        <Text tone="muted" style={{ textAlign: "center" }}>{CONNECTED.text}</Text>
      </View>
      <View style={{ gap: space.m, alignSelf: "stretch" }}>
        <Button title="Zur Übersicht" onPress={onClose} />
        <Button title="Noch einen Sparrow" kind="quiet" onPress={onAnother} />
      </View>
    </View>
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
  big: { fontFamily: font.medium, fontSize: 64, lineHeight: 74, letterSpacing: -2, fontVariant: ["tabular-nums"] },
});
