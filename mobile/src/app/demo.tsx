import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useEffect } from "react";
import { Card, Row, Screen } from "@/components/ui";
import { SCENARIOS, setScenario, type Scenario } from "@/lib/api.demo";
import { usePlants } from "@/lib/plants/store";
import { useStore } from "@/lib/store";

/** Nur in der Entwicklung: hans://demo oder direkt hans://demo?s=offline&go=/household */
export default function Demo() {
  const router = useRouter();
  const { s, go } = useLocalSearchParams<{ s?: Scenario; go?: string }>();
  const { refresh } = useStore();
  const plants = usePlants();

  const choose = (key: Scenario, target?: string) => {
    setScenario(key);
    refresh();
    plants.refresh();
    router.dismissTo("/");
    if (target) setTimeout(() => router.push(target as Href), 900);
  };
  useEffect(() => {
    if (s && s in SCENARIOS) choose(s, go);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, go]);

  return (
    <Screen title="Demo" modal>
      <Card>
        {Object.entries(SCENARIOS).map(([key, text], i) => <Row key={key} first={i === 0} title={text} onPress={() => choose(key as Scenario)} />)}
      </Card>
    </Screen>
  );
}
