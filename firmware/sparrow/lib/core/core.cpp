#include "core.h"

#include <cstdio>
#include <cstring>

namespace core {

std::string toHex(const uint8_t* bytes, size_t n) {
  static const char* digits = "0123456789abcdef";
  std::string out;
  out.reserve(n * 2);
  for (size_t i = 0; i < n; i++) {
    out += digits[bytes[i] >> 4];
    out += digits[bytes[i] & 15];
  }
  return out;
}

std::string uuidFromRandom(const uint8_t (&rnd)[16]) {
  uint8_t b[16];
  for (int i = 0; i < 16; i++) b[i] = rnd[i];
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  std::string h = toHex(b, 16);
  return h.substr(0, 8) + "-" + h.substr(8, 4) + "-" + h.substr(12, 4) + "-" + h.substr(16, 4) + "-" + h.substr(20);
}

std::string shortName(const uint8_t (&mac)[6]) {
  char s[16];
  snprintf(s, sizeof s, "Sparrow %02X%02X", mac[4], mac[5]);
  return s;
}

Reading makeReading(uint32_t at, float t, float h, float p) {
  Reading r;
  r.at = at;
  r.temp = t >= -60 && t <= 85 ? (int16_t)lroundf(t * 100) : NO_TEMP;
  r.humidity = h >= 0 && h <= 100 ? (uint16_t)lroundf(h * 100) : NO_VALUE;
  r.pressure = p >= 300 && p <= 1200 ? (uint16_t)lroundf(p * 10) : NO_VALUE;
  return r;
}

bool hasValues(const Reading& r) {
  return r.temp != NO_TEMP || r.humidity != NO_VALUE || r.pressure != NO_VALUE;
}

std::string statusJson(const Status& s) {
  char b[64];
  std::string out = "{";
  if (s.hasBattery) {
    snprintf(b, sizeof b, "\"battery_pct\":%d,\"battery_v\":%.2f,", s.batteryPct, s.batteryV);
    out += b;
  }
  snprintf(b, sizeof b, "\"rssi\":%d,\"firmware\":\"", s.rssi);
  return out + b + s.firmware + "\",\"hw\":\"" + s.hw + "\"}";
}

uint32_t ageOf(const Reading& r, uint32_t now) { return now > r.at ? now - r.at : 0; }

void appendReading(std::string& out, const Reading& r, uint32_t now) {
  char b[40];
  snprintf(b, sizeof b, "{\"age_s\":%lu", (unsigned long)ageOf(r, now));
  out += b;
  if (r.temp != NO_TEMP) {
    snprintf(b, sizeof b, ",\"temperature\":%.2f", r.temp / 100.0);
    out += b;
  }
  if (r.humidity != NO_VALUE) {
    snprintf(b, sizeof b, ",\"humidity\":%.2f", r.humidity / 100.0);
    out += b;
  }
  if (r.pressure != NO_VALUE) {
    snprintf(b, sizeof b, ",\"pressure\":%.1f", r.pressure / 10.0);
    out += b;
  }
  out += '}';
}

After afterResponse(int code) {
  if (code == 200) return After::DropSent;
  if (code == 400 || code == 413) return After::DiscardAll;
  return After::Keep;  // 401, 429, 5xx, keine Antwort und alles Unbekannte
}

bool shouldTryWifi(uint16_t failures) { return failures < 3 || failures % 6 == 0; }

uint32_t wifiWaitMs(uint16_t failures, bool slowRouter) {
  return slowRouter || failures == 1 || failures == 2 ? WIFI_WAIT_LONG_MS : WIFI_WAIT_MS;
}

int pickAp(const std::vector<Ap>& found, const uint8_t* avoid) {
  int best = -1, avoided = -1;
  for (size_t i = 0; i < found.size(); i++) {
    int& slot = avoid && memcmp(found[i].bssid, avoid, 6) == 0 ? avoided : best;
    if (slot < 0 || found[i].rssi > found[slot].rssi) slot = i;
  }
  return best >= 0 ? best : avoided;
}

uint32_t versionId(const std::string& version) {  // FNV-1a
  uint32_t h = 2166136261u;
  for (unsigned char c : version) h = (h ^ c) * 16777619u;
  return h;
}

static void setFailures(CrashGuard& g, uint16_t n) {
  g.failures = n;
  g.inverse = ~n;
}

void guardStart(CrashGuard& g, uint32_t firmware, bool crashed) {
  constexpr uint32_t MAGIC = 0x48475244;
  if (g.magic != MAGIC || g.firmware != firmware || g.failures != (uint16_t)~g.inverse) {
    g.magic = MAGIC;
    g.firmware = firmware;
    g.serverTime = 0;
    setFailures(g, 0);  // ein Absturz davor gehört nicht sicher zu dieser Firmware
    return;
  }
  if (crashed) guardFailed(g);
}

void guardFailed(CrashGuard& g) {
  if (g.failures < UINT16_MAX) setFailures(g, g.failures + 1);
}

void guardGood(CrashGuard& g) { setFailures(g, 0); }

bool guardExhausted(const CrashGuard& g) { return g.failures >= MAX_FAILURES; }

int batteryPercent(float v) {
  // Ruhespannung eines 1-Zellen-LiPo, dazwischen linear
  static const struct { float v; int pct; } curve[] = {
    {3.30f, 0}, {3.50f, 5}, {3.60f, 10}, {3.70f, 25}, {3.75f, 40},
    {3.80f, 50}, {3.90f, 70}, {4.00f, 85}, {4.10f, 95}, {4.18f, 100},
  };
  constexpr int n = sizeof curve / sizeof curve[0];
  if (!(v > curve[0].v)) return 0;
  for (int i = 1; i < n; i++) {
    if (v < curve[i].v) {
      float f = (v - curve[i - 1].v) / (curve[i].v - curve[i - 1].v);
      return curve[i - 1].pct + (int)lroundf(f * (curve[i].pct - curve[i - 1].pct));
    }
  }
  return 100;
}

bool dividerPresent(int plainMv, int pulledMv) {
  return plainMv >= 1250 && plainMv <= 2300 && pulledMv >= 150;
}

bool batteryTooLow(float v, bool wasLow) { return v < (wasLow ? 3.45f : 3.30f); }

Start decideStart(Reset reset, bool ready, bool cablePlugged, bool setupRequested, bool trial) {
  if (trial) return ready ? Start::Measure : Start::SleepForever;
  if (reset == Reset::Button || cablePlugged) return Start::Setup;
  if (reset == Reset::Software && setupRequested) return Start::Setup;
  if (!ready) return Start::SleepForever;  // ohne WLAN gibt es nichts zu tun, Einstecken öffnet die Einrichtung
  if (reset == Reset::Crash) return Start::SleepShort;  // eine Absturzschleife darf den Akku nicht leeren
  return Start::Measure;
}

static void cableCheck(CableMemory& m) {
  constexpr uint32_t MAGIC = 0x4b41424c;
  if (m.magic == MAGIC && m.armed <= 1 && m.idleWakes <= MAX_IDLE_WAKES) return;
  m = {MAGIC, 1, 0};
}

bool cableBoot(CableMemory& m, bool present, bool pinWake) {
  cableCheck(m);
  const bool plugged = present && m.armed;
  const bool removed = !present && !m.armed;
  if (!pinWake || plugged || removed) m.idleWakes = 0;
  else if (m.idleWakes < MAX_IDLE_WAKES) m.idleWakes++;
  m.armed = !present;
  return plugged;
}

CableWake cableSleep(CableMemory& m, bool present) {
  cableCheck(m);
  if (!present) m.armed = 1;
  if (m.idleWakes >= MAX_IDLE_WAKES) return CableWake::Off;
  return present && !m.armed ? CableWake::Low : CableWake::High;
}

uint32_t sleepSeconds(uint32_t wanted, bool present, CableWake wake, uint32_t fallback) {
  return !wanted && (present || wake == CableWake::Off) ? fallback : wanted;
}

const char* phaseName(Phase p) {
  static const char* const names[] = {"waiting",  "connecting", "wrong_password", "network_not_found", "wifi_failed",
                                      "checking", "online",     "no_internet",    "server_unreachable"};
  return names[(int)p];
}

bool redirectsToServer(int code, const std::string& location, const std::string& base) {
  if (code != 301 && code != 302 && code != 307 && code != 308) return false;
  if (base.empty() || location.compare(0, base.size(), base) != 0) return false;
  // Danach muss der Pfad kommen, sonst gilt auch https://server.example.org als https://server.example
  return location.size() == base.size() || location[base.size()] == '/';
}

void SetupAttempt::credentials(uint32_t now) { set(Phase::Connecting, now); }

bool SetupAttempt::connected(uint32_t now) {
  if (phase_ != Phase::Connecting) return false;
  set(Phase::Checking, now);
  return true;
}

bool SetupAttempt::rejected(bool wrongPassword, uint32_t now) {
  if (phase_ != Phase::Connecting) return false;
  set(wrongPassword ? Phase::WrongPassword : Phase::NetworkNotFound, now);
  return true;
}

bool SetupAttempt::expired(uint32_t now) {
  if (phase_ != Phase::Connecting || now - since_ <= limit_) return false;
  set(Phase::WifiFailed, now);
  return true;
}

void SetupAttempt::saveFailed(uint32_t now) {
  if (phase_ == Phase::Checking) set(Phase::WifiFailed, now);
}

bool SetupAttempt::checked(Phase result, uint32_t now) {
  bool checking = phase_ == Phase::Checking || phase_ == Phase::NoInternet || phase_ == Phase::ServerUnreachable;
  bool valid = result == Phase::Online || result == Phase::NoInternet || result == Phase::ServerUnreachable;
  if (!checking || !valid) return false;
  set(result, now);
  return true;
}

}  // namespace core
