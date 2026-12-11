// Was dauerhaft im Gerät bleibt: Identität und WLAN-Daten.
#pragma once
#include <string>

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

bool loadWifi(WifiCreds& out);
bool saveWifi(const WifiCreds& c);

std::string deviceName();
