// WLAN-Einrichtung per Bluetooth. Protokoll für die App: docs/PANEL-EINRICHTUNG.md.
// Übernommen von firmware/sparrow/src/setup_mode.cpp. Blockiert, läuft im eigenen Task.
#pragma once
#include <cstdint>
#include <functional>
#include <string>

namespace hans {

enum class SetupEnd { Done, Again, Expired, Failed };

// visible wird gerufen, sobald das Panel per Bluetooth zu sehen ist, alive bei jedem Durchlauf
SetupEnd runSetup(const std::string& name, const std::string& infoJson, const std::function<void()>& visible,
                  const std::function<void()>& alive);

}  // namespace hans
