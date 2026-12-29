import { Geist_400Regular, Geist_500Medium, Geist_600SemiBold } from "@expo-google-fonts/geist";
import { GeistMono_500Medium } from "@expo-google-fonts/geist-mono";
import { useFonts } from "expo-font";
import { Stack, useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ProbeBar } from "@/components/probe";
import { BackendProvider, isDemo, probeBackend, realBackend, useBackend, type Mode } from "@/lib/backend";
import { PlantsProvider } from "@/lib/plants/store";
import { OpenFromPush } from "@/lib/push/open";
import { createProbe, type Probe } from "@/lib/probe";
import { StoreProvider, useStore } from "@/lib/store";
import { color } from "@/lib/theme";

SplashScreen.preventAutoHideAsync();

function Routes() {
  const { user } = useStore();
  const { probe } = useBackend();
  const ready = user !== undefined;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  const modal = { presentation: "modal" as const };
  return (
    <>
      <OpenFromPush />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="plant/[id]" />
        {/* Ohne Wegwischen, sonst wären Foto und Angaben weg */}
        <Stack.Screen name="plant-new" options={{ gestureEnabled: false }} />
        <Stack.Screen name="plant-edit" options={modal} />
        <Stack.Screen name="plant-entry" options={modal} />
        <Stack.Screen name="watering" />
        <Stack.Screen name="my-name" options={modal} />
        <Stack.Screen name="room/[id]" />
        <Stack.Screen name="household" />
        <Stack.Screen name="switch" options={modal} />
        <Stack.Screen name="rename" options={modal} />
        <Stack.Screen name="share" options={modal} />
        <Stack.Screen name="delete-account" options={modal} />
        <Stack.Screen name="panel/[id]" />
        <Stack.Screen name="panel-edit" options={modal} />
        <Stack.Screen name="panel-setup" options={{ gestureEnabled: false }} />
        {/* Ohne Wegwischen: beim Schließen wird gefragt, was mit dem angefangenen Sparrow passiert */}
        <Stack.Screen name="setup" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      {/* Auch ohne Anmeldung erreichbar, dann wird die Einladung gemerkt */}
      <Stack.Screen name="invite" options={modal} />
      <Stack.Protected guard={!!probe}>
        <Stack.Screen name="probe" options={modal} />
      </Stack.Protected>
      <Stack.Protected guard={isDemo && !probe}>
        <Stack.Screen name="demo" options={modal} />
      </Stack.Protected>
    </Stack>
    </>
  );
}

/** Echt oder Probe. Beim Wechsel wird alles darunter neu aufgebaut, nichts bleibt hängen. */
function Modes({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [probe, setProbe] = useState<Probe | null>(null);
  const [round, setRound] = useState(0);
  const mode = useMemo<Mode>(() => {
    const change = (p: Probe | null) => {
      const swap = () => {
        setProbe(p);
        setRound((n) => n + 1);
      };
      if (!router.canDismiss()) return swap();
      router.dismissAll();
      setTimeout(swap, 50); // erst schließen lassen, dann umbauen
    };
    return { ...(probe ? probeBackend(probe) : realBackend), startProbe: () => change(createProbe()), endProbe: () => change(null) };
  }, [probe, router]);
  return (
    <BackendProvider value={mode}>
      <View style={{ flex: 1, backgroundColor: color.bg }}>
        {probe && <ProbeBar />}
        {/* Eigener Rahmen: unter dem Probe-Balken ist oben kein Sicherheitsabstand mehr nötig */}
        <SafeAreaProvider>
          <StoreProvider key={round}>
            <PlantsProvider>{children}</PlantsProvider>
          </StoreProvider>
        </SafeAreaProvider>
      </View>
    </BackendProvider>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold, GeistMono_500Medium });
  if (!loaded) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Modes>
        <Routes />
      </Modes>
    </SafeAreaProvider>
  );
}
