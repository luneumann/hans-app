#include "updater.h"

#include <esp_ota_ops.h>
#include <mbedtls/sha256.h>

#include "core.h"
#include "esphome/core/hal.h"
#include "net.h"

namespace hans {

bool onTrial() {
  esp_ota_img_states_t state;
  return esp_ota_get_state_partition(esp_ota_get_running_partition(), &state) == ESP_OK &&
         state == ESP_OTA_IMG_PENDING_VERIFY;
}

bool markGood() { return esp_ota_mark_app_valid_cancel_rollback() == ESP_OK; }

void rollBack() { esp_ota_mark_app_invalid_rollback_and_reboot(); }

uint32_t freeSlotSize() {
  const esp_partition_t* slot = esp_ota_get_next_update_partition(nullptr);
  return slot && slot != esp_ota_get_running_partition() ? slot->size : 0;
}

const esp_partition_t* fetchFirmware(const core::Offer& o, uint32_t deadlineMs) {
  const esp_partition_t* slot = esp_ota_get_next_update_partition(nullptr);
  if (!slot || slot == esp_ota_get_running_partition() || o.size > slot->size) return nullptr;
  esp_ota_handle_t ota;
  // Löscht erst beim Schreiben, Sektor für Sektor
  if (esp_ota_begin(slot, OTA_WITH_SEQUENTIAL_WRITES, &ota) != ESP_OK) return nullptr;

  mbedtls_sha256_context sha;
  mbedtls_sha256_init(&sha);
  mbedtls_sha256_starts(&sha, 0);
  bool ok = download(o.url, o.size, deadlineMs, [&](const uint8_t* data, size_t n) {
    return mbedtls_sha256_update(&sha, data, n) == 0 && esp_ota_write(ota, data, n) == ESP_OK;
  });
  uint8_t hash[32] = {};
  ok = mbedtls_sha256_finish(&sha, hash) == 0 && ok && core::toHex(hash, sizeof hash) == o.sha256;
  mbedtls_sha256_free(&sha);

  // esp_ota_end liest das Image aus dem Flash zurück und prüft seine eigene Prüfsumme und den Chip
  if (ok) ok = esp_ota_end(ota) == ESP_OK;
  else esp_ota_abort(ota);
  uint8_t head[core::IMAGE_HEAD];
  ok = ok && esp_partition_read(slot, 0, head, sizeof head) == ESP_OK &&
       core::imageVersion(head, sizeof head) == o.version && (int32_t)(esphome::millis() - deadlineMs) < 0;
  if (ok) return slot;
  // Ungeprüftes darf nicht startfähig liegen bleiben, der Bootloader weicht bei Schäden darauf aus
  esp_partition_erase_range(slot, 0, 4096);
  return nullptr;
}

bool activate(const esp_partition_t* slot) { return esp_ota_set_boot_partition(slot) == ESP_OK; }

}  // namespace hans
