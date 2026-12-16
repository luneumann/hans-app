import { ESPBluetoothState, ESPDevice, ESPProvisionManager, ESPSecurity, ESPTransport, ESPWifiAuthMode, type ESPWifiList } from "@orbital-systems/react-native-esp-idf-provisioning";
import { PermissionsAndroid, Platform, type Permission } from "react-native";
import { askBluetooth } from "./permissions";
import { parseInfo, parsePanelInfo, parseStatus, RadioError, type Link, type Net, type PanelRadio, type Radio, type SparrowRadio } from "./radio";
import { accepted, applyConfig, setConfig } from "./wifiConfig";

/** Zeitgrenze für eine einzelne Anfrage an das Gerät. */
const REPLY_MS = 10_000;
/**
 * Zeitgrenze für die WLAN-Übergabe (set und apply an prov-config). Erst danach fragt die App hans-status.
 * Festgelegt von „Sparrow Code“.
 */
export const HANDOVER_MS = 20_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Die Bibliothek antwortet in manchen Lagen nie. */
function within<T>(ms: number, job: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([job, new Promise<never>((_, no) => { timer = setTimeout(() => no(new RadioError("lost")), ms); })]).finally(() => clearTimeout(timer));
}

function toNet(w: ESPWifiList): Net {
  const a = w.auth;
  const wpa = a === ESPWifiAuthMode.wpaPsk || a === ESPWifiAuthMode.wpa2Psk || a === ESPWifiAuthMode.wpaWpa2Psk || a === ESPWifiAuthMode.wpa3Psk || a === ESPWifiAuthMode.wpa2Wpa3Psk;
  return { ssid: w.ssid, signal: Math.max(0, Math.min(100, 2 * (w.rssi + 100))), sec: a === ESPWifiAuthMode.open ? "open" : wpa ? "wpa" : "unsupported" };
}

function linkTo<I>(device: ESPDevice, parse: (text: string) => I): Link<I> {
  let last: Promise<unknown> = Promise.resolve();
  /** Immer nur eine Anfrage auf einmal, siehe wifiConfig.ts. */
  function ask<T>(ms: number, job: () => Promise<T>): Promise<T> {
    const mine = last.then(() => within(ms, job())).catch((e) => {
      // Nach einem Fehler ist nicht mehr sicher, ob beide noch denselben Zählerstand haben
      device.disconnect();
      throw e instanceof RadioError ? e : new RadioError("lost");
    });
    last = mine.catch(() => {});
    return mine;
  }
  const text = (path: string, data: string) => ask(REPLY_MS, () => device.sendData(path, data));
  const raw = (data: Uint8Array) => ask(REPLY_MS, () => device.sendRawData("prov-config", data));
  return {
    info: async () => parse(await text("hans-info", "{}")),
    status: async () => parseStatus(await text("hans-status", "{}")),
    scan: async () => (await ask(30_000, () => device.scanWifiList())).map(toNet),
    // Statt provision(): dieselben zwei Nachrichten, aber ohne das Nachfragen danach. Die Übergabe ist zu Ende,
    // sobald apply beantwortet ist; erst dann fragt flow.ts hans-status. Siehe wifiConfig.ts.
    join: (net, password) => within(HANDOVER_MS, (async () =>
      accepted(await raw(setConfig(net.ssid, password)), "set") && accepted(await raw(applyConfig()), "apply"))()),
    async end(how) { await text("hans-end", how); },
    close: () => device.disconnect(),
  };
}

/** prefix: so fangen die Bluetooth-Namen an · what: für die Rückfrage auf Android */
const radioFor = <I>(prefix: string, what: string, parse: (text: string) => I): Radio<I> => ({
  async state() {
    // Android meldet fehlende Rechte nie als Zustand, also vorher fragen. iOS fragt die Bibliothek selbst.
    if (Platform.OS === "android") {
      const os = {
        check: (p: string) => PermissionsAndroid.check(p as Permission),
        request: (p: string, r: Parameters<typeof PermissionsAndroid.request>[1]) => PermissionsAndroid.request(p as Permission, r),
      };
      if ((await askBluetooth(os, Platform.Version as number, what)) === "denied") return "denied";
    }
    // Solange iOS nach der Erlaubnis fragt, ist der Zustand unbekannt
    for (let i = 0; i < 60; i++) {
      const s = await ESPProvisionManager.getBluetoothState();
      if (s === ESPBluetoothState.poweredOn) return "on";
      if (s === ESPBluetoothState.unauthorized) return "denied";
      if (s === ESPBluetoothState.poweredOff || s === ESPBluetoothState.unsupported) return "off";
      await sleep(1000);
    }
    return "off";
  },
  async search() {
    // Findet die Suche nichts, meldet die Bibliothek das als Fehler
    const found = await within(15_000, ESPProvisionManager.searchESPDevices(prefix, ESPTransport.ble, ESPSecurity.secure)).catch(() => []);
    const names = [...new Set(found.map((d) => d.name))].sort();
    if (!names.length) throw new RadioError("not_found");
    return names;
  },
  async connect(name) {
    // Nicht das gefundene Gerät wiederverwenden: connect() sucht es neu und bekommt so eine frische Verbindung
    const device = new ESPDevice({ name, transport: ESPTransport.ble, security: ESPSecurity.secure });
    try {
      await within(45_000, device.connect(""));
    } catch {
      device.disconnect();
      throw new RadioError("lost");
    }
    return linkTo(device, parse);
  },
});

export const bluetooth: SparrowRadio = radioFor("Sparrow ", "deinen Sparrow", parseInfo);
export const panelBluetooth: PanelRadio = radioFor("Panel ", "dein Panel", parsePanelInfo);
