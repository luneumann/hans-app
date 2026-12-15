// Was dauerhaft im Gerät bleibt. Der Schlüssel liegt in der eigenen Partition "ident", getrennt
// von "nvs", das ESPHome bei einem Schaden selbst löscht. Updates tauschen nur app0/app1.
#pragma once
#include <string>

#include "update.h"

namespace hans {

struct WifiCreds {
  char ssid[33];
  char pass[65];
};

enum class Load { Ok, Missing, Error };

// 64 Hex-Zeichen, klein. Darf nie ins Log und nie über Bluetooth.
Load loadSecret(std::string& out);
// Nur bei laufendem Funk aufrufen, sonst ist der Zufall nicht kryptografisch sicher
bool createSecret(std::string& out);

bool loadWifi(WifiCreds& out);
bool saveWifi(const WifiCreds& c);

// Gehörte das Panel bei der letzten Antwort des Servers zu einem Haushalt?
bool loadPaired();
void savePaired(bool paired);

core::OtaMemory loadOta();
bool saveOta(const core::OtaMemory& m);

std::string deviceName();

}  // namespace hans
