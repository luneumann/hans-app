import { useRouter } from "expo-router";
import { useFault } from "@/components/probe";
import { Button, Card, Icon, Row, Screen, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { FAULTS, type Fault } from "@/lib/probe";
import { color } from "@/lib/theme";

/** Regie der Probe: was soll als Nächstes schiefgehen? */
export default function ProbeScreen() {
  const router = useRouter();
  const { probe, startProbe } = useBackend();
  const fault = useFault();
  if (!probe) return null;
  const choose = (f: Fault | null) => { probe.setFault(f); router.back(); };
  const check = (on: boolean) => on && <Icon name="check" tint={color.accent} />;
  return (
    <Screen title="Was soll passieren?" modal>
      <Text tone="muted">Ein Fehler passiert einmal, danach klappt der nächste Versuch. Die Kamera bleibt aus, bis du etwas anderes wählst.</Text>
      <Card>
        <Row first title="Alles klappt" right={check(!fault)} onPress={() => choose(null)} />
        {(Object.keys(FAULTS) as Fault[]).map((f) => <Row key={f} title={FAULTS[f]} right={check(fault === f)} onPress={() => choose(f)} />)}
      </Card>
      <Button title="Von vorn anfangen" kind="quiet" onPress={startProbe} />
    </Screen>
  );
}
