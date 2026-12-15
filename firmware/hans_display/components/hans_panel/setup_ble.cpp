#include "setup_ble.h"

#include <esp_event.h>
#include <esp_wifi.h>
#include <freertos/FreeRTOS.h>
#include <wifi_provisioning/manager.h>
#include <wifi_provisioning/scheme_ble.h>

#include <atomic>
#include <cstdlib>
#include <cstring>

#include "core.h"
#include "esphome/core/hal.h"
#include "esphome/core/log.h"
#include "net.h"
#include "store.h"

namespace hans {
namespace {
using core::Phase;
using esphome::millis;
const char* const TAG = "hans.einrichtung";

constexpr uint32_t WINDOW_MS = 10 * 60 * 1000;
constexpr uint32_t EXTRA_MS = 5 * 60 * 1000;
constexpr uint32_t CONNECT_MS = 45 * 1000;

// Alle Zustandswechsel unter dieser Sperre: Die Ereignisse des Provisioning-Managers kommen aus
// dessen Ereignisschleife, Frist und Internetprüfung aus dem Task der Einrichtung.
portMUX_TYPE lock = portMUX_INITIALIZER_UNLOCKED;
core::SetupAttempt attempt(CONNECT_MS);
std::atomic<bool> needsReset{false};
std::atomic<bool> gotIp{false};
std::atomic<int> endAction{0};  // 1 = fertig, 2 = von vorn
wifi_sta_config_t received;     // nur aus der Ereignisschleife beschrieben
std::string info;

Phase currentPhase() {
  taskENTER_CRITICAL(&lock);
  Phase p = attempt.phase();
  taskEXIT_CRITICAL(&lock);
  return p;
}

// Führt einen Wechsel unter der Sperre aus und meldet ihn, wenn er gezählt hat
template <typename F>
bool change(F f) {
  uint32_t now = millis();
  taskENTER_CRITICAL(&lock);
  bool changed = f(now);
  Phase p = attempt.phase();
  taskEXIT_CRITICAL(&lock);
  if (changed) ESP_LOGI(TAG, "%s", core::phaseName(p));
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
      // Der Grund in data ist bei ESP-IDF 5.5 der des vorigen Versuchs, der richtige steht im Manager
      wifi_prov_sta_fail_reason_t reason = *(wifi_prov_sta_fail_reason_t*)data;
      wifi_prov_mgr_get_wifi_disconnect_reason(&reason);
      bool wrong = reason == WIFI_PROV_STA_AUTH_ERROR;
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
  *out = (uint8_t*)malloc(s.size());  // gibt protocomm wieder frei
  if (!*out) return ESP_ERR_NO_MEM;
  memcpy(*out, s.data(), s.size());
  *outlen = s.size();
  return ESP_OK;
}

esp_err_t onInfo(uint32_t, const uint8_t*, ssize_t, uint8_t** out, ssize_t* outlen, void*) {
  return reply(out, outlen, info);
}

esp_err_t onStatus(uint32_t, const uint8_t*, ssize_t, uint8_t** out, ssize_t* outlen, void*) {
  return reply(out, outlen, std::string("{\"state\":\"") + core::phaseName(currentPhase()) + "\"}");
}

esp_err_t onEnd(uint32_t, const uint8_t* in, ssize_t len, uint8_t** out, ssize_t* outlen, void*) {
  std::string req(in && len > 0 ? (const char*)in : "", in && len > 0 ? len : 0);
  WifiCreds c;
  int action = req == "again" ? 2 : req == "done" && loadWifi(c) ? 1 : 0;
  if (action) endAction = action;
  return reply(out, outlen, action ? "{\"ok\":true}" : "{\"ok\":false}");
}

bool startBluetooth(const std::string& name) {
  wifi_prov_mgr_config_t cfg = {};
  cfg.scheme = wifi_prov_scheme_ble;
  if (wifi_prov_mgr_init(cfg) != ESP_OK) return false;
  wifi_prov_mgr_disable_auto_stop(1000);  // sonst schließt Bluetooth vor der Internetprüfung
  for (const char* e : {"hans-info", "hans-status", "hans-end"})
    if (wifi_prov_mgr_endpoint_create(e) != ESP_OK) return false;
  if (wifi_prov_mgr_start_provisioning(WIFI_PROV_SECURITY_1, nullptr, name.c_str(), nullptr) != ESP_OK) return false;
  return wifi_prov_mgr_endpoint_register("hans-info", onInfo, nullptr) == ESP_OK &&
         wifi_prov_mgr_endpoint_register("hans-status", onStatus, nullptr) == ESP_OK &&
         wifi_prov_mgr_endpoint_register("hans-end", onEnd, nullptr) == ESP_OK;
}
}  // namespace

SetupEnd runSetup(const std::string& name, const std::string& infoJson, const std::function<void()>& visible,
                  const std::function<void()>& alive) {
  info = infoJson;
  if (!startRadio() ||
      esp_event_handler_register(WIFI_PROV_EVENT, ESP_EVENT_ANY_ID, onProvEvent, nullptr) != ESP_OK ||
      !startBluetooth(name)) {
    ESP_LOGE(TAG, "Bluetooth startet nicht");
    return SetupEnd::Failed;
  }
  ESP_LOGI(TAG, "Bluetooth offen als %s", name.c_str());
  visible();

  const uint32_t start = millis();
  uint32_t window = WINDOW_MS, lastCheck = 0;
  bool extended = false;

  while (millis() - start < window && !endAction) {
    alive();
    if (needsReset.exchange(false)) wifi_prov_mgr_reset_sm_state_on_failure();  // neuer Versuch möglich
    Phase p = currentPhase();
    if (p == Phase::Connecting && !extended) {  // wer gerade tippt, wird nicht abgehängt
      window += EXTRA_MS;
      extended = true;
    }
    if (change([](uint32_t now) { return attempt.expired(now); })) {
      // Den Versuch wirklich beenden. esp_wifi_disconnect() genügt nicht: Der Manager verbindet
      // nach jeder Trennung ohne Passwort- oder Netzfehler sofort neu.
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
    vTaskDelay(pdMS_TO_TICKS(100));
  }
  if (!endAction) return SetupEnd::Expired;
  vTaskDelay(pdMS_TO_TICKS(1500));  // die Antwort an die App noch zustellen
  return endAction == 2 ? SetupEnd::Again : SetupEnd::Done;
}

}  // namespace hans
