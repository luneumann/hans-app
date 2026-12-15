// Sparrow: aufwachen, messen, melden, schlafen. Ein Image für alle Geräte.
// XIAO ESP32-C3 + BME280 + LiPo. Aufbau, Flashen und Verkabelung: README.md
#include <Adafruit_BME280.h>
#include <Arduino.h>
#include <WiFi.h>
#include <Wire.h>
#include <esp_adc_cal.h>
#include <esp_timer.h>
#include <sys/time.h>

#include "config.h"
#include "core.h"
#include "server.h"
#include "setup_mode.h"
#include "store.h"

SET_LOOP_TASK_STACK_SIZE(12 * 1024);  // die TLS-Prüfung braucht mehr als die üblichen 8 KB

// Überlebt den Tiefschlaf, nicht aber RESET oder Stromausfall
RTC_DATA_ATTR core::ReadingBuffer<BUFFER_SIZE> buffer;
RTC_DATA_ATTR uint16_t wifiFailures;
RTC_DATA_ATTR bool batteryWasLow;
RTC_DATA_ATTR uint8_t apBssid[6];
RTC_DATA_ATTR int32_t apChannel;

namespace {

// Läuft im Tiefschlaf weiter. Keine echte Uhrzeit, nur Abstände.
uint32_t clockSeconds() {
  timeval t;
  gettimeofday(&t, nullptr);
  return t.tv_sec;
}

[[noreturn]] void sleepFor(uint32_t seconds) {
  Serial.printf("[Schlaf] %lu s\n", (unsigned long)seconds);
  Serial.flush();
  esp_sleep_enable_timer_wakeup(seconds * 1000000ULL);
  esp_deep_sleep_start();
  for (;;) {}
}

[[noreturn]] void sleepForever() {
  Serial.println("[Schlaf] Nicht eingerichtet, RESET öffnet die Einrichtung.");
  Serial.flush();
  esp_deep_sleep_start();
  for (;;) {}
}

[[noreturn]] void sleepUntilNext() {
  uint32_t awake = millis() / 1000;
  sleepFor(awake + 60 < INTERVAL_S ? INTERVAL_S - awake : 60);
}

void startWatchdog() {
  esp_timer_create_args_t a = {};
  a.callback = [](void*) {
    esp_sleep_enable_timer_wakeup(INTERVAL_S * 1000000ULL);
    esp_deep_sleep_start();
  };
  a.name = "notbremse";
  esp_timer_handle_t t;
  if (esp_timer_create(&a, &t) == ESP_OK) esp_timer_start_once(t, MAX_AWAKE_S * 1000000ULL);
}

core::Reset resetKind() {
  switch (esp_reset_reason()) {
    case ESP_RST_DEEPSLEEP: return core::Reset::Sleep;
    case ESP_RST_SW: return core::Reset::Software;
    case ESP_RST_PANIC:
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT:
    case ESP_RST_BROWNOUT: return core::Reset::Crash;
    default: return core::Reset::Button;  // RESET, Strom an, frisch geflasht
  }
}

// Nach RESET: die Zeile für flash.sh ausgeben und dabei schon auf BOOT achten. GPIO9 ist
// Strapping-Pin, BOOT während des Resets gehalten startet den Flash-Modus. Gezählt wird deshalb
// ab dem Start der Firmware: RESET loslassen, dann BOOT 2 s halten. Logik in core::BootButton.
bool greetAndWatchBoot(bool watch) {
  pinMode(BOOT_BUTTON, INPUT_PULLUP);
  const std::string name = deviceName();
  if (watch) Serial.println("[Start] BOOT jetzt 2 s halten, um das WLAN zu wechseln.");
  const uint32_t start = millis();
  core::BootButton boot(start, BOOT_WINDOW_MS, BOOT_HOLD_MS);
  // Ohne WLAN-Daten öffnet RESET die Einrichtung ohnehin, dann nur die sechs Zeilen für flash.sh
  const uint32_t greetMs = 6 * HELLO_EVERY_MS;
  for (uint32_t lastLine = 0, lines = 0;; delay(20)) {
    uint32_t now = millis();
    if (!lines || now - lastLine >= HELLO_EVERY_MS) {
      Serial.printf("HANS %s %s\n", name.c_str(), FIRMWARE_VERSION);  // flash.sh wartet auf diese Zeile
      lastLine = now;
      lines++;
    }
    if (!watch) {
      if (now - start >= greetMs) return false;
      continue;
    }
    switch (boot.update(now, digitalRead(BOOT_BUTTON) == LOW)) {
      case core::BootButton::Result::Held: return true;
      case core::BootButton::Result::TimedOut: return false;
      case core::BootButton::Result::Waiting: break;
    }
  }
}

int readPinMv(const esp_adc_cal_characteristics_t& cal) {
  uint32_t sum = 0;
  for (int i = 0; i < 16; i++) sum += adc1_get_raw(BATTERY_CHANNEL);
  return esp_adc_cal_raw_to_voltage(sum / 16, &cal);
}

// Vor dem Funk messen: Der zieht die Spannung kurz herunter
bool readBattery(float& volts) {
  esp_adc_cal_characteristics_t cal;
  adc1_config_width(ADC_WIDTH_BIT_12);
  adc1_config_channel_atten(BATTERY_CHANNEL, ADC_ATTEN_DB_12);
  esp_adc_cal_characterize(ADC_UNIT_1, ADC_ATTEN_DB_12, ADC_WIDTH_BIT_12, 1100, &cal);
  gpio_set_pull_mode(BATTERY_PIN, GPIO_FLOATING);
  delay(5);
  int plain = readPinMv(cal);
  gpio_set_pull_mode(BATTERY_PIN, GPIO_PULLDOWN_ONLY);
  delay(20);
  int pulled = readPinMv(cal);
  gpio_set_pull_mode(BATTERY_PIN, GPIO_FLOATING);
  volts = plain * BATTERY_DIVIDER / 1000;
  bool present = core::dividerPresent(plain, pulled);
  Serial.printf("[Akku] Pin %d mV, mit Pulldown %d mV: %s\n", plain, pulled, present ? "Teiler erkannt" : "kein Teiler");
  return present;
}

core::Reading measure() {
  float t = NAN, h = NAN, p = NAN;
  Adafruit_BME280 bme;
  Wire.begin();
  if (bme.begin(0x76) || bme.begin(0x77)) {
    bme.setSampling(Adafruit_BME280::MODE_FORCED, Adafruit_BME280::SAMPLING_X1, Adafruit_BME280::SAMPLING_X1,
                    Adafruit_BME280::SAMPLING_X1, Adafruit_BME280::FILTER_OFF);
    if (bme.takeForcedMeasurement()) {
      t = bme.readTemperature();
      h = bme.readHumidity();
      p = bme.readPressure() / 100;
    }
    Serial.printf("[BME280] %.2f °C  %.2f %%  %.1f hPa\n", t, h, p);
  } else {
    Serial.println("[BME280] nicht gefunden");
  }
  return core::makeReading(clockSeconds(), t, h, p);
}

bool waitForWifi(uint32_t ms) {
  for (uint32_t start = millis(); millis() - start < ms; delay(20))
    if (WiFi.status() == WL_CONNECTED) return true;
  return false;
}

bool connectWifi(const WifiCreds& c) {
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  const char* pass = c.pass[0] ? c.pass : nullptr;
  // Erst direkt an den zuletzt benutzten Router, das spart die Suche über alle Kanäle
  if (apChannel) {
    WiFi.begin(c.ssid, pass, apChannel, apBssid);
    if (waitForWifi(4000)) return true;
    WiFi.disconnect();
  }
  WiFi.begin(c.ssid, pass);
  if (!waitForWifi(12000)) {
    apChannel = 0;
    return false;
  }
  apChannel = WiFi.channel();
  memcpy(apBssid, WiFi.BSSID(), 6);
  return true;
}

void report(const WifiCreds& wifi, const Identity& id, const core::Status& battery) {
  if (!core::shouldTryWifi(wifiFailures)) {
    wifiFailures++;
    return;
  }
  if (!connectWifi(wifi)) {
    wifiFailures = wifiFailures < 60000 ? wifiFailures + 1 : 6;
    Serial.printf("[WLAN] nicht verbunden, %u Messungen im Puffer\n", buffer.count);
    return;
  }
  wifiFailures = 0;

  core::Status s = battery;
  s.rssi = WiFi.RSSI();
  uint32_t now = clockSeconds();
  while (buffer.count && core::ageOf(buffer.at(0), now) > core::MAX_AGE_S) buffer.dropOldest(1);
  size_t sent;
  std::string body = core::buildReport(s, buffer, now, sent);
  int code = postReport(id, body);
  Serial.printf("[Meldung] %u Messungen, HTTP %d\n", (unsigned)sent, code);
  switch (core::afterResponse(code)) {
    case core::After::DropSent: buffer.dropOldest(sent); break;
    case core::After::DiscardAll: buffer.clear(); break;
    case core::After::Keep: break;
  }
  WiFi.disconnect(true);
}

}  // namespace

void setup() {
  Serial.begin(115200);
  Serial.setTxTimeoutMs(5);  // ohne angeschlossenen Mac nicht auf die Ausgabe warten
  core::Reset reset = resetKind();
  bool again = takeSetupRequest();

  WifiCreds wifi;
  Identity id;
  Load identity = loadIdentity(id);
  bool ready = loadWifi(wifi) && identity != Load::Missing;

  bool held = false;
  if (reset == core::Reset::Button) held = greetAndWatchBoot(ready);
  core::Start start = core::decideStart(reset, ready, held, again);
  if (start == core::Start::SleepForever) sleepForever();
  if (start == core::Start::SleepShort) sleepFor(INTERVAL_S);

  core::Status battery;
  battery.firmware = FIRMWARE_VERSION;
  float volts;
  if (readBattery(volts)) {
    batteryWasLow = core::batteryTooLow(volts, batteryWasLow);
    if (batteryWasLow) {
      Serial.printf("[Akku] %.2f V, zu leer\n", volts);
      sleepFor(LOW_BATTERY_SLEEP_S);
    }
    battery.hasBattery = true;
    battery.batteryV = volts;
    battery.batteryPct = core::batteryPercent(volts);
  }

  if (start == core::Start::Setup) runSetup();
  if (identity != Load::Ok) {
    Serial.println("[Start] Geräte-ID ist nicht lesbar.");
    sleepFor(INTERVAL_S);
  }

  startWatchdog();
  core::Reading r = measure();
  if (core::hasValues(r)) buffer.push(r);
  report(wifi, id, battery);
  sleepUntilNext();
}

void loop() {}
