// WLAN und HTTPS. Alles blockiert und läuft deshalb nur im eigenen Task, nie in der
// Hauptschleife von ESPHome.
#pragma once
#include <cstdint>
#include <functional>
#include <string>

#include "store.h"

namespace hans {

// Adressen aus secrets.yaml, beim Bauen eingesetzt: nur https, ohne Schrägstrich am Ende
void setServers(const char* image, const char* device);

// Startet den Funk als Station, noch ohne Verbindung. Mehrfach aufrufen schadet nicht.
bool startRadio();
bool connectWifi(const WifiCreds& c, uint32_t timeoutMs);
bool wifiConnected();
int wifiRssi();

struct Buffer {  // im PSRAM
  uint8_t* data = nullptr;
  size_t size = 0;
  Buffer() = default;
  Buffer(const Buffer&) = delete;
  Buffer& operator=(const Buffer&) = delete;
  ~Buffer() { clear(); }
  bool append(const uint8_t* d, size_t n);
  void clear();

 private:
  size_t capacity_ = 0;
};

// HTTP-Status oder -1 ohne vollständige Antwort. sleepS: Schlafzeit vom Server, siehe core::parseSleep
int fetchImage(const std::string& secret, int batteryPct, Buffer& out, uint32_t& sleepS);
int postReport(const std::string& secret, const std::string& body, std::string& reply);
// Genau size Bytes oder false. Bricht ab, sobald millis() deadlineMs erreicht.
bool download(const std::string& url, uint32_t size, uint32_t deadlineMs,
              const std::function<bool(const uint8_t*, size_t)>& sink);

// Erreichbarkeit für die Einrichtung, ohne Schlüssel
enum class Reach { Online, NoInternet, ServerUnreachable };
Reach checkServer();

}  // namespace hans
