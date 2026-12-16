// Das Panel als ESPHome-Komponente. Die Hauptschleife misst, liest die Tasten, steuert die Lampe,
// zeichnet und schläft. Funk und alles, was warten muss, läuft in einem eigenen Task (work()).
#pragma once
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>

#include <atomic>
#include <string>

#include "core.h"
#include "esphome/components/adc/adc_sensor.h"
#include "esphome/components/display/display.h"
#include "esphome/components/font/font.h"
#include "esphome/components/runtime_image/runtime_image.h"
#include "esphome/components/sensor/sensor.h"
#include "esphome/core/component.h"
#include "net.h"
#include "update.h"

namespace esphome::hans_panel {

// Was auf dem Bildschirm steht. Liegt im RTC-Speicher: nur hinten ergänzen.
enum class Screen : uint8_t { Unknown, Frame, Instructions, NoConnection, LowBattery };

class HansPanel : public Component {
 public:
  void setup() override;
  void loop() override;
  float get_setup_priority() const override { return setup_priority::LATE; }

  void set_display(display::Display* d) { display_ = d; }
  void set_climate(PollingComponent* c, sensor::Sensor* t, sensor::Sensor* h) { climate_ = c; temp_ = t; humidity_ = h; }
  void set_battery(adc::ADCSensor* b) { battery_ = b; }
  void set_fonts(font::Font* name, font::Font* title, font::Font* text) { nameFont_ = name; titleFont_ = title; textFont_ = text; }
  void set_servers(const char* image, const char* device) { hans::setServers(image, device); }
  void set_hardware(const char* hw) { hw_ = hw; }

  // Aus dem lambda der Anzeige
  void draw(display::Display& it);

 private:
  enum class Led { Off, Blink, On };

  // ── Hauptschleife
  void measure();
  void readKeys();
  void paintStep();
  void finishPaint(bool ok);
  void sleepNow(uint32_t seconds);
  void drawText(display::Display& it);
  bool anyKeyDown() const;

  // ── eigener Task
  static void workerMain(void* self);
  void work();
  void setupMode();
  void run(const std::string& secret);
  void prove(const std::string& secret);
  int report(const std::string& secret);
  bool refresh(const std::string& secret, bool attended);
  void maybeUpdate();
  uint32_t nextSleep() const;
  // Auftrag an die Hauptschleife. Wartet, bis er fertig ist, wenn wait gesetzt ist.
  void paint(Screen what, const hans::Buffer* png = nullptr, uint32_t print = 0, bool wait = true);
  bool waitForPaint(uint32_t ms);
  [[noreturn]] void endWork(uint32_t sleepSeconds);
  [[noreturn]] void restart();
  [[noreturn]] void rollBackOrSleep();

  display::Display* display_{};
  PollingComponent* climate_{};
  sensor::Sensor *temp_{}, *humidity_{};
  adc::ADCSensor* battery_{};
  font::Font *nameFont_{}, *titleFont_{}, *textFont_{};
  const char* hw_{""};
  std::string name_;

  core::Start start_{core::Start::Run};
  bool attended_{false};
  bool wifiKnown_{false};
  core::Keys keys_{5000};
  std::atomic<Led> led_{Led::Off};
  bool wantSetup_{false};
  uint32_t wantSetupAt_{0};
  std::atomic<bool> pressed_{false};
  std::atomic<bool> busyUpdating_{false};  // Bewährung oder Laden: Tasten warten

  // Messen, bevor der Task startet
  enum class Boot { Power, Measure, Running } boot_{Boot::Power};
  uint32_t bootAt_{0};
  core::Status status_;

  // Zeichnen: der Task schreibt den Auftrag, dann paintBusy_
  std::atomic<bool> paintBusy_{false};
  enum class Paint { Idle, Decode, Refresh } paint_{Paint::Idle};
  Screen paintWhat_{Screen::Unknown};
  const hans::Buffer* paintPng_{};
  uint32_t paintPrint_{0}, paintAt_{0};
  size_t paintPos_{0};
  runtime_image::RuntimeImage frame_{runtime_image::PNG, image::IMAGE_TYPE_RGB565, image::TRANSPARENCY_OPAQUE};

  // Schlafen: -1 = noch nicht
  std::atomic<int64_t> sleepFor_{-1};
  uint32_t keyDownSince_{0};

  // Nur im Task
  bool trial_{false};
  core::OtaMemory ota_;
  core::ServerReply reply_;
  uint32_t replyAt_{0}, reportAt_{0};
  uint32_t serverSleepS_{core::SLEEP_MIN_S}, imageAt_{0};
};

}  // namespace esphome::hans_panel
