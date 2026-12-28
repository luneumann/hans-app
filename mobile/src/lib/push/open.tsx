import * as Notifications from "expo-notifications";
import { usePathname, useRouter } from "expo-router";
import { useEffect } from "react";
import { useBackend } from "../backend";
import { usePlants } from "../plants/store";
import { useStore } from "../store";
import { tapTarget } from "./tap";

// Auch bei offener App oben anzeigen, aber ohne Ton
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/** Tippen auf eine Mitteilung öffnet „Pflanzen“, auch wenn die App dabei erst startet. */
export function OpenFromPush() {
  const tapped = Notifications.useLastNotificationResponse();
  const router = useRouter();
  const path = usePathname();
  const { probe } = useBackend();
  const { user, households, household, select } = useStore();
  const { available, refresh } = usePlants();

  useEffect(() => {
    if (!tapped) return;
    const to = tapTarget(tapped.notification.request.content.data, { probe: !!probe, user, path, households, selected: household?.id ?? null, available });
    if (to.do === "wait") return;
    if (to.do === "select") return select(to.household);
    Notifications.clearLastNotificationResponse();
    if (to.do !== "open") return;
    refresh();
    // Zwischen den Reitern gibt es nichts zu schließen, dismissTo täte dort nichts
    if (path === "/") router.navigate("/plants");
    else if (path !== "/plants") router.dismissTo("/plants");
  }, [tapped, probe, user, path, households, household, available, select, refresh, router]);
  return null;
}
