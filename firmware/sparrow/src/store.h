// Was dauerhaft im Gerät bleibt: Identität und WLAN-Daten.
#pragma once
#include <string>

#include "update.h"

struct Identity {
  std::string id;      // UUID
  std::string secret;  // 64 Hex-Zeichen, darf nie ins Log
};

struct WifiCreds {
  char ssid[33];
  char pass[65];
};

enum class Load { Ok, Missing, Error };

Load loadIdentity(Identity& out);
// Nur bei laufendem Funk aufrufen, sonst ist der Zufall nicht kryptografisch sicher
bool createIdentity(Identity& out);
std::string secretHash(const Identity& id);  // wie hans.sha256_hex: über den Hex-Text

Load loadWifi(WifiCreds& out);
bool saveWifi(const WifiCreds& c);

// Stand des letzten Updates, eigener Namensraum in "nvs" neben den WLAN-Daten. Fehlt er oder stammt
// er aus einem anderen Format, beginnt er leer.
core::OtaMemory loadOta();
bool saveOta(const core::OtaMemory& m);

std::string deviceName();
