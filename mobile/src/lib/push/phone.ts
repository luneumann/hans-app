import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { Phone } from "./push";

/** Steht auch in supabase/functions/plants-cron/handler.ts. Fehlt der Kanal auf dem Handy, zeigt Android nichts an. */
export const CHANNEL = "pflanzen";
/** So heißt er in den Einstellungen von Android */
const CHANNEL_NAME = "Gieß-Erinnerungen";

/** Auf Android muss der Kanal da sein, bevor das Handy nach der Erlaubnis fragt. */
async function channel() {
  if (Platform.OS === "android") await Notifications.setNotificationChannelAsync(CHANNEL, { name: CHANNEL_NAME, importance: Notifications.AndroidImportance.DEFAULT });
}
const allowed = (p: Notifications.NotificationPermissionsStatus) => p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;

export const phone: Phone = {
  platform: Platform.OS === "ios" ? "ios" : "android",
  async permission() {
    const p = await Notifications.getPermissionsAsync();
    return allowed(p) ? "granted" : p.canAskAgain ? "open" : "denied";
  },
  async ask() {
    await channel();
    return allowed(await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } }));
  },
  async token() {
    await channel();
    return (await Notifications.getExpoPushTokenAsync({ projectId: Constants.expoConfig?.extra?.eas?.projectId })).data;
  },
  async release() {
    // Sonst meldete die Bibliothek eine geänderte Kennung weiter von selbst bei Expo
    await Notifications.setAutoServerRegistrationEnabledAsync(false);
    await Notifications.unregisterForNotificationsAsync();
  },
};
