#include "setup_mode.h"

#include <Arduino.h>
#include <atomic>
#include <esp_event.h>
#include <esp_netif.h>
#include <esp_wifi.h>
#include <wifi_provisioning/manager.h>
#include <wifi_provisioning/scheme_ble.h>

#include "cable.h"
#include "config.h"
#include "core.h"
#include "server.h"
#include "store.h"

// Hier läuft bewusst nicht die WiFi-Klasse von Arduino: Sie verbindet nach einem Fehlschlag von
// selbst neu und überdeckt damit Espressifs Meldung "falsches Passwort".

namespace {

using core::Phase;

// Alle Zustandswechsel unter dieser Sperre: Die Ereignisse des Provisioning-Managers kommen aus
// dessen Ereignisschleife, Frist und Internetprüfung aus der Hauptschleife.
portMUX_TYPE lock = portMUX_INITIALIZER_UNLOCKED;
core::SetupAttempt attempt(SETUP_CONNECT_S * 1000);
std::atomic<bool> needsReset{false};
std::atomic<bool> gotIp{false};
std::atomic<int> endAction{0};  // 1 = fertig, 2 = von vorn
wifi_sta_config_t received;     // nur aus der Ereignisschleife beschrieben
std::string infoJson;

constexpr uint32_t MAGIC = 0x48414e53;
RTC_NOINIT_ATTR uint32_t setupRequest;

Phase currentPhase() {
  taskENTER_CRITICAL(&lock);
  Phase p = attempt.phase();
  taskEXIT_CRITICAL(&lock);
  return p;
}

// Führt einen Wechsel unter der Sperre aus und meldet ihn, wenn er gezählt hat
template <typename F>
bool change(F f) {
  taskENTER_CRITICAL(&lock);
  bool changed = f(millis());
  Phase p = attempt.phase();
  taskEXIT_CRITICAL(&lock);
  if (changed) Serial.printf("[Einrichtung] %s\n", core::phaseName(p));
  return changed;
}

void onProvEvent(void*, esp_event_base_t, int32_t event, void* data) {
  switch (event) {
    case WIFI_PROV_CRED_RECV:
      received = *(wifi_sta_config_t*)data;
      gotIp = false;
      change([](uint32_t now) { attempt.credentials(now); return true; });
      break;
    case WIFI_PROV_CRED_FAIL: {
      bool wrong = *(wifi_prov_sta_fail_reason_t*)data == WIFI_PROV_STA_AUTH_ERROR;
      gotIp = false;
      // Nach wifi_failed zählt die Meldung nicht mehr, der Manager bleibt dann wie er ist
      if (change([wrong](uint32_t now) { return attempt.rejected(wrong, now); })) needsReset = true;
      break;
    }
    case WIFI_PROV_CRED_SUCCESS: {
      // Nach wifi_failed nichts speichern: Die Frist ist um, die App hat schon aufgegeben
      if (!change([](uint32_t now) { return attempt.connected(now); })) break;
      // Erst jetzt speichern: Ein Fehlversuch beim WLAN-Wechsel lässt die alten Daten stehen
      WifiCreds c = {};
      memcpy(c.ssid, received.ssid, 32);
      memcpy(c.pass, received.password, 64);
      if (saveWifi(c)) gotIp = true;
      else change([](uint32_t now) { attempt.saveFailed(now); return true; });
      break;
    }
  }
}

esp_err_t reply(uint8_t** out, ssize_t* outlen, const std::string& s) {
  *out = (uint8_t*)malloc(s.size());
  if (!*out) return ESP_ERR_NO_MEM;
  memcpy(*out, s.data(), s.size());
  *outlen = s.size();
  return ESP_OK;
}

esp_err_t onInfo(uint32_t, const uint8_t*, ssize_t, uint8_t** out, ssize_t* outlen, void*) {
  return reply(out, outlen, infoJson);
}

esp_err_t onStatus(uint32_t, const uint8_t*, ssize_t, uint8_t** out, ssize_t* outlen, void*) {
  return reply(out, outlen, std::string("{\"state\":\"") + core::phaseName(currentPhase()) + "\"}");
}

esp_err_t onEnd(uint32_t, const uint8_t* in, ssize_t len, uint8_t** out, ssize_t* outlen, void*) {
  std::string req(in && len > 0 ? (const char*)in : "", in && len > 0 ? len : 0);
  WifiCreds c;
  int action = req == "again" ? 2 : req == "done" && loadWifi(c) == Load::Ok ? 1 : 0;
  if (action) endAction = action;
  return reply(out, outlen, action ? "{\"ok\":true}" : "{\"ok\":false}");
}

[[noreturn]] void sleepForever(const char* why) {
  Serial.printf("[Einrichtung] %s Schlafe, USB-C einstecken öffnet die Einrichtung erneut.\n", why);
  cableSeen();
  deepSleep(0);
}

[[noreturn]] void restart(bool setupAgain) {
  setupRequest = setupAgain ? MAGIC : 0;
  cableSeen();
  Serial.flush();
  esp_restart();
  for (;;) {}
}

bool startBluetooth(const std::string& name) {
  wifi_prov_mgr_config_t cfg = {};
  cfg.scheme = wifi_prov_scheme_ble;
  if (wifi_prov_mgr_init(cfg) != ESP_OK) return false;
  wifi_prov_mgr_disable_auto_stop(1000);  // sonst schließt Bluetooth vor der Internetprüfung
  if (wifi_prov_mgr_endpoint_create("hans-info") != ESP_OK || wifi_prov_mgr_endpoint_create("hans-status") != ESP_OK ||
      wifi_prov_mgr_endpoint_create("hans-end") != ESP_OK)
    return false;
  if (wifi_prov_mgr_start_provisioning(WIFI_PROV_SECURITY_1, nullptr, name.c_str(), nullptr) != ESP_OK) return false;
  return wifi_prov_mgr_endpoint_register("hans-info", onInfo, nullptr) == ESP_OK &&
         wifi_prov_mgr_endpoint_register("hans-status", onStatus, nullptr) == ESP_OK &&
         wifi_prov_mgr_endpoint_register("hans-end", onEnd, nullptr) == ESP_OK;
}

}  // namespace

bool takeSetupRequest() {
  bool yes = setupRequest == MAGIC;
  setupRequest = 0;
  return yes;
}

void runSetup() {
  const std::string name = deviceName();

  esp_netif_init();
  esp_event_loop_create_default();
  esp_netif_create_default_wifi_sta();
  wifi_init_config_t wifiCfg = WIFI_INIT_CONFIG_DEFAULT();
  if (esp_wifi_init(&wifiCfg) != ESP_OK || esp_wifi_set_mode(WIFI_MODE_STA) != ESP_OK || esp_wifi_start() != ESP_OK)
    sleepForever("Funk startet nicht.");

  Identity id;
  Load got = loadIdentity(id);
  // Nur wenn sicher keine da ist. Ein Lesefehler darf eine vorhandene nicht ersetzen.
  if (got == Load::Missing && createIdentity(id)) got = Load::Ok;
  if (got != Load::Ok) sleepForever("Geräte-ID ist nicht lesbar.");

  infoJson = "{\"v\":1,\"id\":\"" + id.id + "\",\"name\":\"" + name + "\",\"secret_sha256\":\"" + secretHash(id) +
             "\",\"firmware\":\"" FIRMWARE_VERSION "\"}";

  esp_event_handler_register(WIFI_PROV_EVENT, ESP_EVENT_ANY_ID, onProvEvent, nullptr);
  if (!startBluetooth(name)) sleepForever("Bluetooth startet nicht.");
  Serial.printf("[Einrichtung] Bluetooth offen als %s, Geräte-ID %s, freier Speicher %u\n", name.c_str(), id.id.c_str(),
                (unsigned)ESP.getFreeHeap());

  const uint32_t start = millis();
  uint32_t window = SETUP_WINDOW_S * 1000, lastCheck = 0, lastLine = millis();
  bool extended = false;

  while (millis() - start < window && !endAction) {
    if (needsReset.exchange(false)) wifi_prov_mgr_reset_sm_state_on_failure();  // neuer Versuch möglich
    Phase p = currentPhase();
    if (p == Phase::Connecting && !extended) {  // wer gerade tippt, wird nicht abgehängt
      window += SETUP_EXTRA_S * 1000;
      extended = true;
    }
    if (change([](uint32_t now) { return attempt.expired(now); })) {
      // Den Versuch wirklich beenden. esp_wifi_disconnect() genügt nicht: Der Manager verbindet
      // nach jeder Trennung ohne Passwort- oder Netzfehler sofort neu. Ohne laufenden Funk
      // scheitert dieser Versuch, und neue Ereignisse dieses Versuchs gibt es nicht mehr.
      gotIp = false;
      esp_wifi_stop();
      continue;
    }
    bool retry = p == Phase::NoInternet || p == Phase::ServerUnreachable;
    if (gotIp && (p == Phase::Checking || (retry && millis() - lastCheck > 10000))) {
      Reach r = checkServer();
      lastCheck = millis();
      Phase result = r == Reach::Online ? Phase::Online : r == Reach::NoInternet ? Phase::NoInternet : Phase::ServerUnreachable;
      // Während der Prüfung kann die Verbindung abgerissen sein
      if (gotIp) change([result](uint32_t now) { return attempt.checked(result, now); });
    }
    if (millis() - lastLine > 5000) {
      Serial.printf("HANS %s %s einrichtungsbereit\n", name.c_str(), FIRMWARE_VERSION);
      lastLine = millis();
    }
    delay(100);
  }

  if (endAction) delay(1500);  // die Antwort an die App noch zustellen
  WifiCreds c;
  if (endAction == 2) restart(true);
  if (loadWifi(c) != Load::Missing) restart(false);
  sleepForever("Fenster abgelaufen.");
}
