#include "core.h"

#include <cstdio>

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

std::string shortName(const uint8_t (&mac)[6]) {
  char s[16];
  snprintf(s, sizeof s, "Panel %02X%02X", mac[4], mac[5]);
  return s;
}

Reading makeReading(uint32_t at, float t, float h) {
  Reading r;
  r.at = at;
  r.temp = t >= -60 && t <= 85 ? (int16_t)lroundf(t * 100) : NO_TEMP;
  r.humidity = h >= 0 && h <= 100 ? (uint16_t)lroundf(h * 100) : NO_VALUE;
  return r;
}

bool hasValues(const Reading& r) { return r.temp != NO_TEMP || r.humidity != NO_VALUE; }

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
  out += '}';
}

After afterResponse(int code) {
  if (code == 200) return After::DropSent;
  if (code == 400 || code == 413) return After::DiscardAll;
  return After::Keep;  // 401, 429, 5xx, keine Antwort und alles Unbekannte
}

std::string imageUrl(const std::string& base, const std::string& secret, int batteryPct) {
  std::string url = base + "/api/epaper.png?token=" + secret;
  if (batteryPct >= 0 && batteryPct <= 100) url += "&battery=" + std::to_string(batteryPct);
  return url;
}

uint32_t fingerprint(const uint8_t* data, size_t n) {
  uint32_t h = 2166136261u;  // FNV-1a
  for (size_t i = 0; i < n; i++) h = (h ^ data[i]) * 16777619u;
  return h ? h : 1;  // 0 heißt: kein Bild
}

int batteryPercent(float v) {
  // Kurve aus der bisherigen Firmware, am E1002 in Betrieb
  static const struct { float v; int pct; } curve[] = {
    {3.27f, 0}, {3.30f, 5}, {3.41f, 10}, {3.49f, 20}, {3.58f, 30}, {3.68f, 40},
    {3.75f, 50}, {3.80f, 60}, {3.85f, 70}, {3.91f, 80}, {3.96f, 90}, {4.15f, 100},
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

bool batteryPlausible(float v) { return v >= 2.5f && v <= 5.5f; }

bool batteryTooLow(float v, bool wasLow) { return v < (wasLow ? 3.50f : 3.35f); }

Start decideStart(Reset reset, bool ready, bool setupRequested, bool trial) {
  if (trial) return ready ? Start::Run : Start::SleepForever;  // fällt dabei auf die alte Version zurück
  if (setupRequested) return Start::Setup;
  if (reset == Reset::Crash) return ready ? Start::SleepShort : Start::SleepForever;  // keine Absturzschleife
  return ready ? Start::Run : Start::Setup;
}

Keys::Event Keys::update(uint32_t now, bool green, bool white) {
  if (green) {
    if (!greenDown_) {
      greenDown_ = true;
      greenSince_ = now;
      held_ = quiet_ = false;
    }
    if (!held_ && now - greenSince_ >= hold_) {
      held_ = true;
      return Event::GreenHeld;
    }
  } else if (greenDown_) {
    greenDown_ = false;
    bool counts = !held_ && !quiet_ && now - greenSince_ >= DEBOUNCE_MS;
    held_ = quiet_ = false;
    if (counts) return Event::Short;
  }
  if (white && !whiteDown_) {
    whiteDown_ = true;
    whiteSince_ = now;
  } else if (!white && whiteDown_) {
    whiteDown_ = false;
    if (now - whiteSince_ >= DEBOUNCE_MS) return Event::Short;
  }
  return Event::None;
}

Session::Step Session::step(uint32_t now) const {
  if (!fetched_) return Step::Fetch;
  if (!paired_) {
    if (!attended_ || now - start_ >= ATTEND_MS) return Step::Sleep;
    return now - last_ >= POLL_MS ? Step::Fetch : Step::Wait;
  }
  if (joined_ && follows_ < 2) {
    uint32_t due = follows_ == 0 ? FOLLOW_1_MS : FOLLOW_2_MS;
    return now - joinedAt_ >= due ? Step::Fetch : Step::Wait;
  }
  return Step::Sleep;
}

void Session::fetched(uint32_t now) {
  if (joined_ && follows_ < 2 && now - joinedAt_ >= (follows_ == 0 ? FOLLOW_1_MS : FOLLOW_2_MS)) follows_++;
  fetched_ = true;
  last_ = now;
}

void Session::paired(bool yes, uint32_t now) {
  if (!paired_ && yes) {
    joined_ = true;
    joinedAt_ = now;
    follows_ = 0;
  }
  if (!yes) joined_ = false;
  paired_ = yes;
}

void Session::pressed(uint32_t now) {
  start_ = now;
  attended_ = true;
  fetched_ = false;
}

bool showNoConnection(uint16_t failures) { return failures >= FAILURES_UNTIL_NOTICE; }

uint32_t parseSleep(const char* value) {
  uint32_t s = 0;
  size_t n = 0;
  for (; value && value[n]; n++) {
    if (n >= 4 || value[n] < '0' || value[n] > '9') return SLEEP_MIN_S;
    s = s * 10 + (value[n] - '0');
  }
  return s >= SLEEP_MIN_S && s <= SLEEP_MAX_S ? s : SLEEP_MIN_S;
}

uint32_t sleepSeconds(uint16_t failures, uint32_t serverS, uint32_t sinceS) {
  if (failures) return showNoConnection(failures) ? 3600 : SLEEP_MIN_S;
  return serverS > sinceS + SLEEP_MIN_S ? serverS - sinceS : SLEEP_MIN_S;
}

const char* phaseName(Phase p) {
  static const char* const names[] = {"waiting",  "connecting", "wrong_password", "network_not_found", "wifi_failed",
                                      "checking", "online",     "no_internet",    "server_unreachable"};
  return names[(int)p];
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

std::string infoJson(const std::string& name, const char* firmware, const char* hw, bool paired) {
  return "{\"v\":1,\"kind\":\"panel\",\"name\":\"" + name + "\",\"firmware\":\"" + firmware + "\",\"hw\":\"" + hw +
         "\",\"paired\":" + (paired ? "true" : "false") + "}";
}

}  // namespace core
