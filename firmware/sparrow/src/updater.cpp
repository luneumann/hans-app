#include "updater.h"

#include <Arduino.h>
#include <esp_ota_ops.h>
#include <mbedtls/pk.h>
#include <mbedtls/sha256.h>

#include "core.h"
#include "keys.h"
#include "server.h"

// Arduino markiert ein neues Image sonst schon vor setup() als gut. Muss C-Linkage haben, sonst
// bleibt die schwache Vorgabe aus esp32-hal-misc.c aktiv.
extern "C" bool verifyRollbackLater() { return true; }

bool onTrial() {
  esp_ota_img_states_t state;
  return esp_ota_get_state_partition(esp_ota_get_running_partition(), &state) == ESP_OK &&
         state == ESP_OTA_IMG_PENDING_VERIFY;
}

bool markGood() { return esp_ota_mark_app_valid_cancel_rollback() == ESP_OK; }

void rollBack(const char* why) {
  Serial.printf("[Update] %s, zurück zur alten Firmware\n", why);
  Serial.flush();
  esp_ota_mark_app_invalid_rollback_and_reboot();
  Serial.println("[Update] Kein altes Image zum Zurückfallen");
}

bool canRollBack() { return esp_ota_check_rollback_is_possible(); }

uint32_t freeSlotSize() {
  const esp_partition_t* slot = esp_ota_get_next_update_partition(nullptr);
  return slot && slot != esp_ota_get_running_partition() ? slot->size : 0;
}

bool verifySignature(const std::string& text, const std::string& der) {
  uint8_t hash[32];
  if (mbedtls_sha256_ret((const uint8_t*)text.data(), text.size(), hash, 0) != 0) return false;
  auto signedBy = [&](const char* pem, size_t size) {  // size mit der Null am Ende, so will es mbedtls
    mbedtls_pk_context pk;
    mbedtls_pk_init(&pk);
    bool ok = mbedtls_pk_parse_public_key(&pk, (const uint8_t*)pem, size) == 0 &&
              mbedtls_pk_can_do(&pk, MBEDTLS_PK_ECDSA) &&
              mbedtls_pk_verify(&pk, MBEDTLS_MD_SHA256, hash, sizeof hash, (const uint8_t*)der.data(), der.size()) == 0;
    mbedtls_pk_free(&pk);
    return ok;
  };
  return signedBy(core::KEY_MAIN, sizeof core::KEY_MAIN) || signedBy(core::KEY_BACKUP, sizeof core::KEY_BACKUP);
}

const esp_partition_t* fetchImage(const core::Offer& o, uint32_t deadlineMs) {
  const esp_partition_t* slot = esp_ota_get_next_update_partition(nullptr);
  if (!slot || slot == esp_ota_get_running_partition() || o.size > slot->size) return nullptr;
  esp_ota_handle_t ota;
  // Löscht erst beim Schreiben, Sektor für Sektor
  if (esp_ota_begin(slot, OTA_WITH_SEQUENTIAL_WRITES, &ota) != ESP_OK) return nullptr;

  mbedtls_sha256_context sha;
  mbedtls_sha256_init(&sha);
  mbedtls_sha256_starts_ret(&sha, 0);
  bool ok = download(o.url, o.size, deadlineMs, [&](const uint8_t* data, size_t n) {
    return mbedtls_sha256_update_ret(&sha, data, n) == 0 && esp_ota_write(ota, data, n) == ESP_OK;
  });
  uint8_t hash[32] = {};
  ok = mbedtls_sha256_finish_ret(&sha, hash) == 0 && ok && core::toHex(hash, sizeof hash) == o.sha256;
  mbedtls_sha256_free(&sha);

  // esp_ota_end liest das Image aus dem Flash zurück und prüft seine eigene Prüfsumme und den Chip
  if (ok) ok = esp_ota_end(ota) == ESP_OK;
  else esp_ota_abort(ota);
  uint8_t head[core::IMAGE_HEAD];
  ok = ok && esp_partition_read(slot, 0, head, sizeof head) == ESP_OK &&
       core::imageVersion(head, sizeof head) == o.version && (int32_t)(millis() - deadlineMs) < 0;
  if (ok) return slot;
  // Ungeprüftes darf nicht startfähig liegen bleiben, der Bootloader weicht bei Schäden darauf aus
  esp_partition_erase_range(slot, 0, SPI_FLASH_SEC_SIZE);
  return nullptr;
}

bool activate(const esp_partition_t* slot) {
  // Nach dem Flashen per USB trägt das laufende Image noch keinen Stand. Als Ziel für einen späteren
  // Rückfall soll es ausdrücklich als gut gelten.
  markGood();
  return esp_ota_set_boot_partition(slot) == ESP_OK;
}
