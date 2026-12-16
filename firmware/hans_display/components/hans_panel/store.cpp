#include "store.h"

#include <esp_mac.h>
#include <esp_random.h>
#include <nvs.h>
#include <nvs_flash.h>

#include "core.h"

namespace hans {
namespace {
constexpr const char* IDENT = "ident";

bool openIdent() {
  static bool open = false;
  if (open) return true;
  esp_err_t err = nvs_flash_init_partition(IDENT);
  if (err == ESP_ERR_NVS_NO_FREE_PAGES) {
    // Kein einziger lesbarer Eintrag, z. B. Reste einer fremden Firmware
    nvs_flash_erase_partition(IDENT);
    err = nvs_flash_init_partition(IDENT);
  }
  open = err == ESP_OK;
  return open;
}

bool getBlob(const char* space, const char* key, void* out, size_t size) {
  nvs_handle_t h;
  if (nvs_open(space, NVS_READONLY, &h) != ESP_OK) return false;
  size_t n = size;
  bool ok = nvs_get_blob(h, key, out, &n) == ESP_OK && n == size;
  nvs_close(h);
  return ok;
}

bool setBlob(const char* space, const char* key, const void* data, size_t size) {
  nvs_handle_t h;
  if (nvs_open(space, NVS_READWRITE, &h) != ESP_OK) return false;
  bool ok = nvs_set_blob(h, key, data, size) == ESP_OK && nvs_commit(h) == ESP_OK;
  nvs_close(h);
  return ok;
}
}  // namespace

Load loadSecret(std::string& out) {
  if (!openIdent()) return Load::Error;
  nvs_handle_t h;
  esp_err_t err = nvs_open_from_partition(IDENT, "id", NVS_READONLY, &h);
  if (err == ESP_ERR_NVS_NOT_FOUND) return Load::Missing;
  if (err != ESP_OK) return Load::Error;
  uint8_t raw[32];
  size_t n = sizeof raw;
  err = nvs_get_blob(h, "secret", raw, &n);
  nvs_close(h);
  if (err == ESP_ERR_NVS_NOT_FOUND) return Load::Missing;
  if (err != ESP_OK || n != sizeof raw) return Load::Error;
  out = core::toHex(raw, sizeof raw);
  return Load::Ok;
}

bool createSecret(std::string& out) {
  if (!openIdent()) return false;
  uint8_t raw[32];
  esp_fill_random(raw, sizeof raw);
  nvs_handle_t h;
  if (nvs_open_from_partition(IDENT, "id", NVS_READWRITE, &h) != ESP_OK) return false;
  bool ok = nvs_set_blob(h, "secret", raw, sizeof raw) == ESP_OK && nvs_commit(h) == ESP_OK;
  nvs_close(h);
  return ok && loadSecret(out) == Load::Ok;  // zurücklesen statt vertrauen
}

bool loadWifi(WifiCreds& out) {
  if (!getBlob("hans", "wifi", &out, sizeof out)) return false;
  out.ssid[32] = out.pass[64] = 0;
  return out.ssid[0];
}
bool saveWifi(const WifiCreds& c) { return setBlob("hans", "wifi", &c, sizeof c); }

bool loadPaired() {
  uint8_t v = 0;
  return getBlob("hans", "paired", &v, sizeof v) && v;
}
void savePaired(bool paired) {
  if (loadPaired() == paired) return;
  uint8_t v = paired;
  setBlob("hans", "paired", &v, sizeof v);
}

core::OtaMemory loadOta() {
  core::OtaMemory m;
  return getBlob("ota", "v1", &m, sizeof m) && m.format == 1 ? m : core::OtaMemory{};
}
bool saveOta(const core::OtaMemory& m) { return setBlob("ota", "v1", &m, sizeof m); }

std::string deviceName() {
  uint8_t mac[6];
  esp_efuse_mac_get_default(mac);
  return core::shortName(mac);
}

}  // namespace hans
