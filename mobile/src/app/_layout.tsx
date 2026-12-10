import { Geist_400Regular, Geist_500Medium, Geist_600SemiBold } from "@expo-google-fonts/geist";
import { GeistMono_500Medium } from "@expo-google-fonts/geist-mono";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { isDemo } from "@/lib/backend";
import { StoreProvider, useStore } from "@/lib/store";
import { color } from "@/lib/theme";

SplashScreen.preventAutoHideAsync();

function Routes() {
  const { user } = useStore();
  const ready = user !== undefined;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  const modal = { presentation: "modal" as const };
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="index" />
        <Stack.Screen name="room/[id]" />
        <Stack.Screen name="household" />
        <Stack.Screen name="switch" options={modal} />
        <Stack.Screen name="rename" options={modal} />
        <Stack.Screen name="share" options={modal} />
        <Stack.Screen name="delete-account" options={modal} />
        {/* Hier kommt das Einrichten per Bluetooth hin: eigenes Fenster „setup“, ohne Wegwischen */}
      </Stack.Protected>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      {/* Auch ohne Anmeldung erreichbar, dann wird die Einladung gemerkt */}
      <Stack.Screen name="invite" options={modal} />
      <Stack.Protected guard={isDemo}>
        <Stack.Screen name="demo" options={modal} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold, GeistMono_500Medium });
  if (!loaded) return null;
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <StatusBar style="dark" />
        <Routes />
      </StoreProvider>
    </SafeAreaProvider>
  );
}
