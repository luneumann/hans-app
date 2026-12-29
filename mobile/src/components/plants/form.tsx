import { View } from "react-native";
import { usePush } from "@/lib/push/use";
import { Card, Field, Text, Toggle } from "@/components/ui";
import { NAME_MAX } from "@/lib/inviteText";
import { nextStep, PLACE_MAX, placeIdeas, rhythmText, ROOM_MAX, roomIdeas } from "@/lib/plants/plants";
import { usePlants } from "@/lib/plants/store";
import { REMIND_ELSEWHERE } from "@/lib/plants/texts";
import { useStore } from "@/lib/store";
import { space } from "@/lib/theme";
import { Chip, Chips, Choice, Stepper } from "./parts";

export type Draft = { name: string; room: string; place: string; waterDays: number; remind: boolean };

/** Name, Platz und Rhythmus, beim Anlegen und beim Bearbeiten gleich. */
export function PlantForm({ draft, onChange, names, titles }: { draft: Draft; onChange: (part: Partial<Draft>) => void; names?: string[]; titles?: boolean }) {
  const { data } = usePlants();
  const { rooms } = useStore();
  const push = usePush();
  const plants = data?.plants ?? [];
  const title = (t: string) => titles && <Text kind="display" accessibilityRole="header" style={{ textAlign: "center" }}>{t}</Text>;
  const less = nextStep(draft.waterDays, -1), more = nextStep(draft.waterDays, 1);
  return (
    <>
      {title("Wie heißt sie?")}
      <View style={{ gap: space.m }}>
        <Field label="Name" value={draft.name} onChangeText={(name) => onChange({ name })} maxLength={NAME_MAX} returnKeyType="done" />
        {!!names?.length && <Chips>{names.map((n) => <Chip key={n} text={n} on={n === draft.name.trim()} onPress={() => onChange({ name: n })} />)}</Chips>}
      </View>
      {title("Wo steht sie?")}
      <Choice label="Raum" ideas={roomIdeas((rooms ?? []).map((r) => r.name), plants)} value={draft.room} onChange={(room) => onChange({ room })} max={ROOM_MAX} placeholder="zum Beispiel Bad" />
      <Choice label="Platz" ideas={placeIdeas(plants)} value={draft.place} onChange={(place) => onChange({ place })} max={PLACE_MAX} placeholder="zum Beispiel Kommode" />
      <Card>
        <Stepper first title="Gießen" text={rhythmText(draft.waterDays)} less="Öfter gießen" more="Seltener gießen"
          onLess={less ? () => onChange({ waterDays: less }) : undefined} onMore={more ? () => onChange({ waterDays: more }) : undefined} />
        <Toggle title="Ans Gießen erinnern" detail={draft.remind && push.state && push.state !== "on" ? REMIND_ELSEWHERE : null} value={draft.remind} onChange={(remind) => onChange({ remind })} />
      </Card>
    </>
  );
}
