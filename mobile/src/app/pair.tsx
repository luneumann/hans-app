import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { Button, Screen, Text } from "@/components/ui";
import { useBackend } from "@/lib/backend";
import { useStore } from "@/lib/store";

/** Ziel des QR-Codes auf dem Sparrow (hans://pair?code=…), wenn ihn die iPhone-Kamera öffnet. */
export default function Pair() {
  const router = useRouter();
  const { radio } = useBackend();
  const { user } = useStore();
  const { code } = useLocalSearchParams<{ code?: string }>();
  if (radio && user) return <Redirect href={{ pathname: "/setup", params: { code: code ?? "" } }} />;
  return (
    <Screen title="Sparrow">
      <Text kind="display">{radio ? "Melde dich zuerst an" : "Bald geht es los"}</Text>
      <Text tone="muted">{radio ? "Scanne den Code danach noch einmal." : "Sparrows einrichten kann Hans noch nicht. Das kommt mit einem Update."}</Text>
      <Button title="Weiter" onPress={() => router.dismissTo(user ? "/" : "/login")} />
    </Screen>
  );
}
