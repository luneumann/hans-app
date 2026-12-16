#include "panel.h"

#include <driver/gpio.h>
#include <driver/rtc_io.h>
#include <esp_attr.h>
#include <esp_crc.h>
#include <esp_heap_caps.h>
#include <esp_ota_ops.h>
#include <esp_sleep.h>
#include <esp_system.h>
#include <esp_timer.h>
#include <esp_wifi.h>
#include <sys/time.h>

#include <cstring>

#include "esphome/core/application.h"
#include "esphome/core/log.h"
#include "setup_ble.h"
#include "signature.h"
#include "store.h"
#include "updater.h"

#ifndef USE_OTA_ROLLBACK
#error "Ohne USE_OTA_ROLLBACK bestätigt ESPHome jedes neue Image beim Start selbst, ein Rückfall wäre unmöglich"
#endif

namespace esphome::hans_panel {
namespace {
const char* const TAG = "hans";
const char* const VERSION = ESPHOME_PROJECT_VERSION;

// Pins des reTerminal E1002
constexpr gpio_num_t KEY_GREEN = GPIO_NUM_3, KEY_WHITE_1 = GPIO_NUM_4, KEY_WHITE_2 = GPIO_NUM_5;
constexpr gpio_num_t KEYS[] = {KEY_GREEN, KEY_WHITE_1, KEY_WHITE_2};
constexpr gpio_num_t LED = GPIO_NUM_6;  // leuchtet bei LOW
constexpr gpio_num_t BATTERY_ENABLE = GPIO_NUM_21;

constexpr uint32_t FOREVER = 0;  // schlafen, bis jemand eine Taste drückt
constexpr uint32_t LOW_BATTERY_SLEEP_S = 6 * 3600;
constexpr uint32_t REPORT_EVERY_MS = 31 * 1000;  // der Server nimmt höchstens alle 30 s eine Meldung
constexpr uint32_t TRIAL_MS = 5 * 60 * 1000, TRIAL_RETRY_MS = 35 * 1000;
constexpr uint32_t DOWNLOAD_MS = 4 * 60 * 1000;
constexpr uint32_t OFFER_VALID_MS = 10 * 60 * 1000;  // die Download-Adresse läuft ab
constexpr uint32_t PAINT_LIMIT_MS = 90 * 1000;
constexpr uint32_t STEP_LIMIT_S = 240;  // länger braucht kein Schritt, sonst greift die Notbremse

// Übersteht Tiefschlaf und Neustart, nicht aber Stromausfall. Dann gilt alles als unbekannt.
struct Kept {
  uint32_t magic;
  uint32_t print;          // Prüfsumme des gezeigten Bildes
  uint16_t failures;       // so oft in Folge ohne Bild
  Screen shown;
  bool setupRequested;
  bool attended;           // nach dem Neustart steht jemand davor
  bool batteryLow;
  uint32_t crc;
};
RTC_NOINIT_ATTR Kept kept;
constexpr uint32_t MAGIC = 0x484E5331;

uint32_t keptCrc() { return esp_rom_crc32_le(0, (const uint8_t*)&kept, offsetof(Kept, crc)); }
void keep() { kept.crc = keptCrc(); }
void loadKept() {
  if (kept.magic == MAGIC && kept.crc == keptCrc()) return;
  memset(&kept, 0, sizeof kept);
  kept.magic = MAGIC;
  keep();
}

RTC_DATA_ATTR core::ReadingBuffer<200> readings;  // gut zwei Tage ohne Server

// Läuft im Tiefschlaf weiter. Keine echte Uhrzeit, nur Abstände.
uint32_t clockSeconds() {
  timeval t;
  gettimeofday(&t, nullptr);
  return t.tv_sec;
}

// Notbremse: greift, wenn der Task seconds lang nicht weiterkommt. Absturz heißt danach: eine
// Viertelstunde schlafen. Ein Image auf Bewährung verwirft dabei der Bootloader.
void brakeIn(uint32_t seconds) {
  static esp_timer_handle_t brake;
  if (!brake) {
    esp_timer_create_args_t a = {};
    a.callback = [](void*) { abort(); };
    a.name = "notbremse";
    if (esp_timer_create(&a, &brake) != ESP_OK) return;
  }
  esp_timer_stop(brake);
  esp_timer_start_once(brake, seconds * 1000000ULL);
}

bool keyDown(gpio_num_t pin) { return gpio_get_level(pin) == 0; }
void pause(uint32_t ms) { vTaskDelay(pdMS_TO_TICKS(ms)); }

core::Reset resetKind() {
  switch (esp_reset_reason()) {
    case ESP_RST_DEEPSLEEP:
      return esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_EXT1 ? core::Reset::Key : core::Reset::Timer;
    case ESP_RST_SW: return core::Reset::Software;
    case ESP_RST_PANIC:
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT:
    case ESP_RST_BROWNOUT: return core::Reset::Crash;
    default: return core::Reset::PowerOn;  // Strom an, RESET, frisch geflasht
  }
}
}  // namespace

// ── Hauptschleife ──────────────────────────────────────────────────────────

void HansPanel::setup() {
  loadKept();
  const core::Reset reset = resetKind();
  trial_ = hans::onTrial();
  busyUpdating_ = trial_;
  brakeIn(STEP_LIMIT_S);

  for (gpio_num_t pin : KEYS) {
    rtc_gpio_deinit(pin);
    gpio_config_t c = {};
    c.pin_bit_mask = 1ULL << pin;
    c.mode = GPIO_MODE_INPUT;
    c.pull_up_en = GPIO_PULLUP_ENABLE;
    gpio_config(&c);
  }
  for (gpio_num_t pin : {LED, BATTERY_ENABLE}) {
    rtc_gpio_deinit(pin);
    gpio_set_level(pin, 1);  // Lampe aus, Akkumessung an
    gpio_config_t c = {};
    c.pin_bit_mask = 1ULL << pin;
    c.mode = GPIO_MODE_OUTPUT;
    gpio_config(&c);
  }
  if (reset == core::Reset::Key && (esp_sleep_get_ext1_wakeup_status() & (1ULL << KEY_GREEN))) keys_.wokenByGreen();

  name_ = hans::deviceName();
  hans::WifiCreds wifi;
  wifiKnown_ = hans::loadWifi(wifi);
  start_ = core::decideStart(reset, wifiKnown_, kept.setupRequested, trial_);
  attended_ = kept.attended || reset == core::Reset::PowerOn || reset == core::Reset::Key;
  kept.setupRequested = kept.attended = false;
  keep();

  status_.firmware = VERSION;
  status_.hw = hw_;
  ESP_LOGI(TAG, "%s, Firmware %s%s", name_.c_str(), VERSION, trial_ ? " auf Bewährung" : "");
  bootAt_ = millis();
}

void HansPanel::loop() {
  if (boot_ != Boot::Running) measure();
  readKeys();

  bool on = led_ == Led::On || (led_ == Led::Blink && millis() % 2000 < 300);
  gpio_set_level(LED, on ? 0 : 1);

  paintStep();
  if (paintBusy_) return;  // erst fertig zeichnen: Ein abgebrochener Aufbau bleibt als Schmutz stehen

  // Lampe stehen lassen, bis die Taste los ist: Sie sagt, dass die 5 Sekunden um sind
  uint32_t held = millis() - wantSetupAt_;
  if (wantSetup_ && !busyUpdating_ && held > 800 && (!keyDown(KEY_GREEN) || held > 10000)) {
    kept.setupRequested = true;
    keep();
    esp_restart();
  }
  int64_t seconds = sleepFor_;
  if (seconds >= 0 && !wantSetup_) sleepNow(seconds);
}

// Vor dem Funk messen: Der zieht die Akkuspannung herunter und wärmt das Gehäuse
void HansPanel::measure() {
  if (boot_ == Boot::Power) {
    if (millis() - bootAt_ < 200) return;  // Spannungsteiler einschwingen lassen
    battery_->update();
    climate_->update();
    boot_ = Boot::Measure;
    bootAt_ = millis();
    return;
  }
  bool complete = temp_->has_state() && humidity_->has_state();
  if (!complete && millis() - bootAt_ < 1000) return;

  float volts = battery_->has_state() ? battery_->state : NAN;
  if (core::batteryPlausible(volts)) {
    status_.hasBattery = true;
    status_.batteryV = volts;
    status_.batteryPct = core::batteryPercent(volts);
  }
  if (complete) {
    core::Reading r = core::makeReading(clockSeconds(), temp_->state, humidity_->state);
    if (core::hasValues(r)) readings.push(r);
  }
  ESP_LOGI(TAG, "Akku %.2f V, %d %%, Messung %s", volts, status_.batteryPct, complete ? "ok" : "fehlt");
  boot_ = Boot::Running;
  // 12 KB: Die Zertifikatsprüfung braucht rund 8
  if (xTaskCreatePinnedToCore(workerMain, "hans", 12 * 1024, this, 1, nullptr, 0) != pdPASS) abort();
}

void HansPanel::readKeys() {
  auto event = keys_.update(millis(), keyDown(KEY_GREEN), keyDown(KEY_WHITE_1) || keyDown(KEY_WHITE_2));
  if (start_ == core::Start::Setup) return;  // schon offen
  if (event == core::Keys::Event::Short) pressed_ = true;
  if (event == core::Keys::Event::GreenHeld && !busyUpdating_) {
    led_ = Led::On;
    wantSetup_ = true;
    wantSetupAt_ = millis();
  }
}

bool HansPanel::anyKeyDown() const {
  for (gpio_num_t pin : KEYS)
    if (keyDown(pin)) return true;
  return false;
}

void HansPanel::paintStep() {
  switch (paint_) {
    case Paint::Idle:
      if (!paintBusy_) return;
      paintAt_ = millis();
      paintPos_ = 0;
      // Bis das neue Bild steht, ist unbekannt, was man sieht. Ausnahme leerer Akku: Reicht der
      // Strom nicht fürs Zeichnen, soll das Panel es nicht nach jedem Neustart wieder versuchen.
      kept.shown = paintWhat_ == Screen::LowBattery ? Screen::LowBattery : Screen::Unknown;
      kept.print = 0;
      keep();
      if (paintWhat_ == Screen::Frame) {
        if (!frame_.begin_decode(paintPng_->size)) return finishPaint(false);
        paint_ = Paint::Decode;
      } else {
        display_->update();
        paint_ = Paint::Refresh;
      }
      return;

    case Paint::Decode: {
      size_t n = std::min<size_t>(paintPng_->size - paintPos_, 4096);
      int used = n ? frame_.feed_data(paintPng_->data + paintPos_, n) : 0;
      if (used <= 0 && !frame_.is_decode_finished()) return finishPaint(false);
      paintPos_ += used;
      if (!frame_.is_decode_finished()) return;
      if (frame_.get_buffer_width() != 800 || frame_.get_buffer_height() != 480 || !frame_.end_decode())
        return finishPaint(false);
      display_->update();
      paint_ = Paint::Refresh;
      return;
    }

    case Paint::Refresh: {
      bool late = millis() - paintAt_ > PAINT_LIMIT_MS;
      if (display_->is_failed() || late) return finishPaint(false);
      if (display_->is_idle()) finishPaint(true);
      return;
    }
  }
}

void HansPanel::finishPaint(bool ok) {
  ESP_LOGI(TAG, "Bildschirm %s nach %u ms", ok ? "fertig" : "FEHLER", (unsigned)(millis() - paintAt_));
  if (ok) {
    kept.shown = paintWhat_;
    kept.print = paintPrint_;
    keep();
  }
  frame_.release();
  paint_ = Paint::Idle;
  paintBusy_ = false;
}

void HansPanel::sleepNow(uint32_t seconds) {
  // Gerade gedrückt? Dann noch wach bleiben, aber nicht ewig: Eine Taste kann klemmen.
  if (anyKeyDown()) {
    if (!keyDownSince_) keyDownSince_ = millis() | 1;
    if (millis() - keyDownSince_ < 10000) return;
  } else {
    keyDownSince_ = 0;
  }
  if (pressed_) {  // der Task ist schon zu Ende, also von vorn
    kept.attended = true;
    keep();
    esp_restart();
  }
  ESP_LOGI(TAG, "Schlafe %u s, kleinster freier interner Speicher %u", (unsigned)seconds,
           (unsigned)heap_caps_get_minimum_free_size(MALLOC_CAP_INTERNAL));
  App.run_safe_shutdown_hooks();
  gpio_set_level(LED, 1);
  gpio_set_level(BATTERY_ENABLE, 0);

  uint64_t wake = 0;
  for (gpio_num_t pin : KEYS) {
    if (keyDown(pin)) continue;  // klemmt, würde sofort wieder wecken
    rtc_gpio_init(pin);
    rtc_gpio_set_direction(pin, RTC_GPIO_MODE_INPUT_ONLY);
    rtc_gpio_pulldown_dis(pin);
    rtc_gpio_pullup_en(pin);
    wake |= 1ULL << pin;
  }
  esp_sleep_pd_config(ESP_PD_DOMAIN_RTC_PERIPH, ESP_PD_OPTION_ON);  // hält die Pull-ups
  if (wake) esp_sleep_enable_ext1_wakeup_io(wake, ESP_EXT1_WAKEUP_ANY_LOW);
  if (seconds == FOREVER && !wake) seconds = 900;
  if (seconds != FOREVER) esp_sleep_enable_timer_wakeup(seconds * 1000000ULL);
  esp_deep_sleep_start();
}

// ── Eigene Bildschirme ─────────────────────────────────────────────────────
// Schwarz auf Weiß und groß. Das Bild mit Code und Haushalt kommt fertig vom Server.

void HansPanel::draw(display::Display& it) {
  if (paintWhat_ == Screen::Frame) it.image(0, 0, &frame_);
  else drawText(it);
}

void HansPanel::drawText(display::Display& it) {
  const Color white(255, 255, 255), black(0, 0, 0);
  it.fill(white);
  int y = 56;
  auto line = [&](font::Font* f, int gap, const char* text) {
    it.print(64, y, f, black, display::TextAlign::TOP_LEFT, text, white);
    y += gap;
  };
  switch (paintWhat_) {
    case Screen::Instructions:
      line(titleFont_, 64, "Mit dem WLAN verbinden");
      line(nameFont_, 108, name_.c_str());
      line(textFont_, 40, "1.  In der Hans-App ein Panel hinzufügen.");
      line(textFont_, 40, "2.  Diesen Namen in der Liste antippen.");
      line(textFont_, 60, "3.  WLAN auswählen und Passwort eingeben.");
      line(textFont_, 36, "Nicht in der Liste? Die grüne Taste oben am Panel drücken,");
      line(textFont_, 36, "bis die Lampe blinkt. Hilft das nicht, USB-C einstecken.");
      break;
    case Screen::NoConnection:
      line(titleFont_, 84, "Keine Verbindung");
      line(textFont_, 40, "Das Panel erreicht Hans gerade nicht.");
      line(textFont_, 60, "Es versucht es von selbst weiter.");
      line(textFont_, 40, "Sofort versuchen: eine Taste kurz drücken.");
      line(textFont_, 40, "Neues WLAN: die grüne Taste 5 Sekunden halten,");
      line(textFont_, 60, "dann in der Hans-App das WLAN ändern.");
      line(textFont_, 40, name_.c_str());
      break;
    case Screen::LowBattery:
      line(titleFont_, 84, "Akku leer");
      line(textFont_, 40, "Bitte mit USB-C laden.");
      line(textFont_, 40, "Danach eine Taste drücken, dann geht es weiter.");
      break;
    default: break;
  }
}

// ── Eigener Task ───────────────────────────────────────────────────────────

void HansPanel::workerMain(void* self) { ((HansPanel*)self)->work(); }

void HansPanel::paint(Screen what, const hans::Buffer* png, uint32_t print, bool wait) {
  waitForPaint(PAINT_LIMIT_MS + 10000);
  paintWhat_ = what;
  paintPng_ = png;
  paintPrint_ = print;
  paintBusy_ = true;
  if (wait) waitForPaint(PAINT_LIMIT_MS + 10000);
}

bool HansPanel::waitForPaint(uint32_t ms) {
  for (uint32_t from = millis(); paintBusy_; pause(50))
    if (millis() - from > ms) abort();  // die Hauptschleife beendet jeden Auftrag nach PAINT_LIMIT_MS
  return true;
}

void HansPanel::endWork(uint32_t seconds) {
  brakeIn(STEP_LIMIT_S);
  sleepFor_ = seconds;
  for (;;) pause(1000);
}

void HansPanel::restart() {
  waitForPaint(PAINT_LIMIT_MS + 10000);
  keep();
  esp_restart();
  for (;;) pause(1000);
}

// Auf Bewährung wird nie geschlafen: Nach dem Tiefschlaf verwirft der Bootloader das Image ohnehin,
// aber erst dann. Ohne altes Image im anderen Slot geht es nach dem Schlaf weiter.
void HansPanel::rollBackOrSleep() {
  ESP_LOGE(TAG, "Neue Firmware bekommt keine Meldung durch, zurück zur alten");
  waitForPaint(PAINT_LIMIT_MS + 10000);
  hans::rollBack();
  endWork(900);
}

void HansPanel::work() {
  ota_ = hans::loadOta();
  if (core::otaAfterBoot(ota_, VERSION, trial_)) hans::saveOta(ota_);

  if (start_ == core::Start::SleepForever) trial_ ? rollBackOrSleep() : endWork(FOREVER);
  if (start_ == core::Start::SleepShort) endWork(900);

  if (status_.hasBattery && !trial_) {
    kept.batteryLow = core::batteryTooLow(status_.batteryV, kept.batteryLow);
    keep();
    if (kept.batteryLow) {
      if (kept.shown != Screen::LowBattery) paint(Screen::LowBattery);
      endWork(LOW_BATTERY_SLEEP_S);
    }
  }

  // Der Schlüssel entsteht bei laufendem Funk, erst dann liefert der Chip echten Zufall
  std::string secret;
  hans::Load loaded = hans::loadSecret(secret);
  if (loaded == hans::Load::Missing && hans::startRadio() && hans::createSecret(secret)) loaded = hans::Load::Ok;
  if (loaded != hans::Load::Ok) {
    // Nie ersetzen: Ein neuer Schlüssel hieße, das Panel gehört zu keinem Haushalt mehr
    ESP_LOGE(TAG, "Eigener Schlüssel ist nicht lesbar");
    trial_ ? rollBackOrSleep() : endWork(3600);
  }

  if (start_ == core::Start::Setup) setupMode();
  if (trial_) prove(secret);
  run(secret);
}

void HansPanel::setupMode() {
  const std::string info = core::infoJson(name_, VERSION, hw_, hans::loadPaired());
  hans::SetupEnd end = hans::runSetup(
      name_, info,
      [this] {
        led_ = Led::Blink;
        if (kept.shown != Screen::Instructions) paint(Screen::Instructions, nullptr, 0, false);
      },
      [] { brakeIn(STEP_LIMIT_S); });
  ESP_LOGI(TAG, "Einrichtung beendet, kleinster freier interner Speicher %u",
           (unsigned)heap_caps_get_minimum_free_size(MALLOC_CAP_INTERNAL));
  led_ = Led::Off;
  if (end == hans::SetupEnd::Again) {
    kept.setupRequested = true;
    restart();
  }
  hans::WifiCreds c;
  bool known = hans::loadWifi(c);
  if (known) {
    kept.failures = 0;
    kept.attended = end == hans::SetupEnd::Done;
    restart();  // Bluetooth gibt seinen Speicher erst mit dem Neustart ganz frei
  }
  if (kept.shown != Screen::Instructions && !paintBusy_) paint(Screen::Instructions);
  endWork(FOREVER);
}

// Holt das Bild und zeichnet es, wenn es sich geändert hat. Meldet dazwischen, denn erst der
// Abruf des Bildes legt ein neues Panel auf dem Server an.
bool HansPanel::refresh(const std::string& secret, bool attended) {
  hans::Buffer png;
  int code = -1;
  for (int attempt = 0; attempt < (attended ? 3 : 2) && code != 200; attempt++) {
    brakeIn(STEP_LIMIT_S);
    if (attempt) pause(3000);
    hans::WifiCreds wifi;
    if (!hans::loadWifi(wifi) || !hans::connectWifi(wifi, 20000)) continue;
    code = hans::fetchImage(secret, status_.hasBattery ? status_.batteryPct : -1, png, serverSleepS_);
    imageAt_ = millis();
    ESP_LOGI(TAG, "Bild: HTTP %d, %u Bytes, Schlafzeit %u s", code, (unsigned)png.size, (unsigned)serverSleepS_);
  }
  if (hans::wifiConnected() && (!reportAt_ || millis() - reportAt_ >= REPORT_EVERY_MS)) report(secret);

  if (code != 200) {
    if (kept.failures < 1000) kept.failures++;
    keep();
    // Wer davorsteht und noch kein Bild sieht, erfährt es sofort, sonst erst nach einer Stunde
    bool now = core::showNoConnection(kept.failures) || (attended && kept.shown != Screen::Frame);
    if (now && kept.shown != Screen::NoConnection) paint(Screen::NoConnection);
    return false;
  }
  kept.failures = 0;
  keep();
  uint32_t print = core::fingerprint(png.data, png.size);
  if (kept.shown != Screen::Frame || kept.print != print) paint(Screen::Frame, &png, print);
  return true;
}

// Meldet Zustand und Messungen. HTTP-Status oder -1.
int HansPanel::report(const std::string& secret) {
  brakeIn(STEP_LIMIT_S);
  core::Status s = status_;
  s.rssi = hans::wifiRssi();
  uint32_t now = clockSeconds();
  while (readings.count && core::ageOf(readings.at(0), now) > core::MAX_AGE_S) readings.dropOldest(1);
  size_t sent = readings.count;
  std::string answer;
  int code = hans::postReport(secret, core::buildReport(s, readings, now, core::otaJson(ota_, trial_)), answer);
  reportAt_ = millis() | 1;
  ESP_LOGI(TAG, "Meldung: %u Messungen, HTTP %d", (unsigned)sent, code);
  switch (core::afterResponse(code)) {
    case core::After::DropSent: readings.dropOldest(sent); break;
    // Auf Bewährung nichts verwerfen: Lehnt der Server die Meldung ab, taugt die neue Firmware
    // nicht, und eine leere Meldung danach darf sie nicht bestätigen
    case core::After::DiscardAll: if (!trial_) readings.clear(); break;
    case core::After::Keep: break;
  }
  if (code != 200) return code;

  bool wasTrial = trial_;
  if (trial_) {
    if (!hans::markGood()) return -1;
    trial_ = busyUpdating_ = false;
    ESP_LOGI(TAG, "Neue Firmware %s bestätigt", VERSION);
  }
  if (core::otaDelivered(ota_, wasTrial)) hans::saveOta(ota_);
  reply_ = core::parseReply(answer);
  replyAt_ = millis();
  if (reply_.paired >= 0) hans::savePaired(reply_.paired);
  return code;
}

// Erste Meldungen einer neuen Firmware: wach bleiben, bis der Server eine annimmt. Sonst zurück.
void HansPanel::prove(const std::string& secret) {
  core::Trial t(0, TRIAL_MS, TRIAL_RETRY_MS);
  for (;;) {
    switch (t.step(millis())) {
      case core::Trial::Step::Report: {
        int code = -1;
        hans::WifiCreds wifi;
        if (hans::loadWifi(wifi) && hans::connectWifi(wifi, 20000)) code = report(secret);
        t.answered(code, millis());
        break;
      }
      case core::Trial::Step::Wait: pause(200); break;
      case core::Trial::Step::Good: return;
      case core::Trial::Step::RollBack: rollBackOrSleep();
    }
  }
}

uint32_t HansPanel::nextSleep() const {
  return core::sleepSeconds(kept.failures, serverSleepS_, (millis() - imageAt_) / 1000);
}

void HansPanel::run(const std::string& secret) {
  core::Session session(millis(), attended_, hans::loadPaired());
  for (;;) {
    brakeIn(STEP_LIMIT_S);
    if (pressed_.exchange(false)) {
      attended_ = true;
      session.pressed(millis());
    }
    switch (session.step(millis())) {
      case core::Session::Step::Fetch: {
        uint32_t before = replyAt_;
        bool ok = refresh(secret, attended_);
        session.fetched(millis());
        if (replyAt_ != before && reply_.paired >= 0) session.paired(reply_.paired, millis());
        if (!ok && !session.waitingForHousehold()) endWork(nextSleep());
        break;
      }
      case core::Session::Step::Wait: pause(100); break;
      case core::Session::Step::Sleep:
        maybeUpdate();
        esp_wifi_stop();
        endWork(nextSleep());
    }
  }
}

// Nach einer angenommenen Meldung, wenn sonst nichts mehr zu tun ist. Startet bei Erfolg neu.
void HansPanel::maybeUpdate() {
  if (!reply_.hasOffer || !replyAt_ || millis() - replyAt_ > OFFER_VALID_MS || !hans::wifiConnected()) return;
  core::Situation s;
  s.running = VERSION;
  s.hw = hw_;
  s.hasBattery = status_.hasBattery;
  s.volts = status_.batteryV;
  s.buffered = readings.count;
  s.slotSize = hans::freeSlotSize();
  core::UpdatePlan plan = core::planUpdate(reply_, ota_, s, hans::verifySignature);
  ESP_LOGI(TAG, "Update-Angebot: %s", plan.why);
  if (plan.step == core::UpdateStep::Nothing) return;
  core::otaNote(ota_, plan, reply_);
  // Ohne gespeicherten Versuch kein Laden: Ein Absturz dabei begänne sonst jedes Mal von vorn
  if (!hans::saveOta(ota_) || plan.step != core::UpdateStep::Load) return;

  busyUpdating_ = true;
  brakeIn(DOWNLOAD_MS / 1000 + 60);
  esp_wifi_set_ps(WIFI_PS_NONE);
  const esp_partition_t* slot = hans::fetchFirmware(reply_.offer, millis() + DOWNLOAD_MS);
  if (slot) {
    // Erst merken, dann umschalten: Nur so ist nach einem Rückfall bekannt, dass es einer war
    core::otaSwitching(ota_);
    if (hans::saveOta(ota_) && hans::activate(slot)) {
      ESP_LOGI(TAG, "Update geladen und geprüft, starte neu");
      restart();
    }
  }
  ESP_LOGW(TAG, "Update fehlgeschlagen, nächster Versuch frühestens in einem Tag");
  core::otaFailed(ota_);
  hans::saveOta(ota_);
  busyUpdating_ = false;
}

}  // namespace esphome::hans_panel
