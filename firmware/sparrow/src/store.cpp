#include "store.h"

#include <Preferences.h>
#include <esp_system.h>
#include <mbedtls/sha256.h>
#include <nvs_flash.h>

#include "core.h"

namespace {
constexpr const char* PARTITION = "ident";

// Rohbytes in einem einzigen Eintrag: Entweder ist beides gespeichert oder nichts
struct __attribute__((packed)) Raw {
  uint8_t id[16];
  uint8_t secret[32];
};

Identity toIdentity(const Raw& r) { return {core::uuidFromRandom(r.id), core::toHex(r.secret, sizeof r.secret)}; }

bool openPartition() {
  static bool open = false;
  if (open) return true;
  esp_err_t err = nvs_flash_init_partition(PARTITION);
  if (err == ESP_ERR_NVS_NO_FREE_PAGES) {
    // Kein einziger lesbarer Eintrag, z. B. Reste einer fremden Firmware
    nvs_flash_erase_partition(PARTITION);
    err = nvs_flash_init_partition(PARTITION);
  }
  open = err == ESP_OK;
  return open;
}
}  // namespace

Load loadIdentity(Identity& out) {
  if (!openPartition()) return Load::Error;
  nvs_handle_t h;
  esp_err_t err = nvs_open_from_partition(PARTITION, "id", NVS_READONLY, &h);
  if (err == ESP_ERR_NVS_NOT_FOUND) return Load::Missing;
  if (err != ESP_OK) return Load::Error;
  Raw r;
  size_t n = sizeof r;
  err = nvs_get_blob(h, "v1", &r, &n);
  nvs_close(h);
  if (err == ESP_ERR_NVS_NOT_FOUND) return Load::Missing;
  if (err != ESP_OK || n != sizeof r) return Load::Error;
  out = toIdentity(r);
  return Load::Ok;
}

bool createIdentity(Identity& out) {
  if (!openPartition()) return false;
  Raw r;
  esp_fill_random(&r, sizeof r);
  nvs_handle_t h;
  if (nvs_open_from_partition(PARTITION, "id", NVS_READWRITE, &h) != ESP_OK) return false;
  bool ok = nvs_set_blob(h, "v1", &r, sizeof r) == ESP_OK && nvs_commit(h) == ESP_OK;
  nvs_close(h);
  return ok && loadIdentity(out) == Load::Ok;  // zurücklesen statt vertrauen
}

std::string secretHash(const Identity& id) {
  uint8_t h[32];
  mbedtls_sha256_ret((const uint8_t*)id.secret.data(), id.secret.size(), h, 0);
  return core::toHex(h, sizeof h);
}

// Ohne Preferences: Das sagt nicht, ob etwas fehlt oder nur gerade nicht zu lesen ist
Load loadWifi(WifiCreds& out) {
  nvs_handle_t h;
  esp_err_t err = nvs_open("hans", NVS_READONLY, &h);
  if (err == ESP_ERR_NVS_NOT_FOUND) return Load::Missing;
  if (err != ESP_OK) return Load::Error;
  size_t n = sizeof out;
  err = nvs_get_blob(h, "wifi", &out, &n);
  nvs_close(h);
  if (err == ESP_ERR_NVS_NOT_FOUND) return Load::Missing;
  if (err != ESP_OK) return Load::Error;
  out.ssid[32] = out.pass[64] = 0;
  return n == sizeof out && out.ssid[0] ? Load::Ok : Load::Missing;
}

bool saveWifi(const WifiCreds& c) {
  Preferences p;
  if (!p.begin("hans", false)) return false;
  bool ok = p.putBytes("wifi", &c, sizeof c) == sizeof c;
  p.end();
  return ok;
}

core::OtaMemory loadOta() {
  core::OtaMemory m;
  Preferences p;
  if (!p.begin("ota", true)) return m;
  bool ok = p.getBytesLength("v1") == sizeof m && p.getBytes("v1", &m, sizeof m) == sizeof m && m.format == 1;
  p.end();
  return ok ? m : core::OtaMemory{};
}

bool saveOta(const core::OtaMemory& m) {
  Preferences p;
  if (!p.begin("ota", false)) return false;
  bool ok = p.putBytes("v1", &m, sizeof m) == sizeof m;
  p.end();
  return ok;
}

std::string deviceName() {
  uint8_t mac[6];
  esp_efuse_mac_get_default(mac);
  return core::shortName(mac);
}
