// Beschreibung am Anfang des Images. Ersetzt das gleichnamige Objekt aus der Arduino-Bibliothek,
// dort steht als Version die des ESP-IDF. Server und Sparrow vergleichen die Version hier mit der
// des Angebots (docs/UPDATES.md). Alle Symbole des Originals müssen hier stehen, sonst bindet der
// Linker es zusätzlich ein und bricht mit "multiple definition" ab.
#include <esp_attr.h>
#include <esp_ota_ops.h>

#include "version.h"

_Static_assert(sizeof(FIRMWARE_VERSION) <= 32, "FIRMWARE_VERSION ist zu lang");

// app_elf_sha256 trägt esptool beim Erzeugen der .bin ein
const __attribute__((used, section(".rodata_desc"))) esp_app_desc_t esp_app_desc = {
    .magic_word = ESP_APP_DESC_MAGIC_WORD,
    .version = FIRMWARE_VERSION,
    .project_name = "hans-sparrow",
#ifdef IDF_VER
    .idf_ver = IDF_VER,
#endif
};

const esp_app_desc_t* esp_ota_get_app_description(void) { return &esp_app_desc; }

// Wird auch nach einem Absturz aufgerufen, dann ist der Flash nicht lesbar: vorher ins RAM holen
static char elf_sha[sizeof esp_app_desc.app_elf_sha256 * 2 + 1];

static void __attribute__((constructor)) load_elf_sha(void) {
  static const char digits[] = "0123456789abcdef";
  // volatile: Der Compiler kennt nur die Nullen von oben, nicht den Eintrag von esptool
  const volatile uint8_t* sha = esp_app_desc.app_elf_sha256;
  for (size_t i = 0; i < sizeof esp_app_desc.app_elf_sha256; i++) {
    elf_sha[2 * i] = digits[sha[i] >> 4];
    elf_sha[2 * i + 1] = digits[sha[i] & 15];
  }
}

int IRAM_ATTR esp_ota_get_app_elf_sha256(char* dst, size_t size) {
  size_t n = size < sizeof elf_sha ? size : sizeof elf_sha;
  if (!n) return 0;
  for (size_t i = 0; i + 1 < n; i++) dst[i] = elf_sha[i];
  dst[n - 1] = 0;
  return n;
}
