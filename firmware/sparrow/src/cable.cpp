#include "cable.h"

#include <Arduino.h>
#include <esp_sleep.h>

#include "config.h"
#include "core.h"

namespace {
RTC_NOINIT_ATTR core::CableMemory memory;
}

bool cablePresent() {
  gpio_hold_dis(CABLE_PIN);  // hält vom Tiefschlaf noch
  gpio_set_direction(CABLE_PIN, GPIO_MODE_INPUT);
  // Mit Pulldown: Ein offener Pin (Board ohne Widerstände) liest sicher LOW
  gpio_set_pull_mode(CABLE_PIN, GPIO_PULLDOWN_ONLY);
  delay(2);
  const uint32_t start = millis();
  bool level = gpio_get_level(CABLE_PIN);
  core::Debounce d(start, level, CABLE_STABLE_MS);
  while (millis() - start < CABLE_LIMIT_MS) {
    delay(5);
    level = gpio_get_level(CABLE_PIN);
    if (d.update(millis(), level)) return level;
  }
  return false;  // wackelt noch: wie ohne Kabel, D2 weckt dann beim nächsten HIGH
}

bool cableStart(bool pinWake) { return core::cableBoot(memory, cablePresent(), pinWake); }

void cableSeen() { core::cableBoot(memory, cablePresent(), false); }

void deepSleep(uint32_t seconds) {
  const bool present = cablePresent();
  const core::CableWake wake = core::cableSleep(memory, present);
  // ESP-IDF schaltet dabei selbst einen Widerstand zu: bei HIGH nach GND, bei LOW nach 3V3
  if (wake != core::CableWake::Off)
    esp_deep_sleep_enable_gpio_wakeup(
        1ULL << CABLE_PIN, wake == core::CableWake::Low ? ESP_GPIO_WAKEUP_GPIO_LOW : ESP_GPIO_WAKEUP_GPIO_HIGH);
  seconds = core::sleepSeconds(seconds, present, wake, INTERVAL_S);
  if (seconds) esp_sleep_enable_timer_wakeup(seconds * 1000000ULL);
  Serial.flush();
  esp_deep_sleep_start();
  for (;;) {}
}
