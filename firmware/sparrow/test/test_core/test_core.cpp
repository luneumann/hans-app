#include <unity.h>

#include <unistd.h>

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <regex>
#include <sstream>
#include <vector>

#include "core.h"
#include "keys.h"
#include "update.h"

using namespace core;

void setUp() {}
void tearDown() {}

static void eq(const char* want, const std::string& got) { TEST_ASSERT_EQUAL_STRING(want, got.c_str()); }

// ── Identität
void test_id_format() {
  // dieselben Muster wie in supabase/functions/device/handler.ts
  std::regex uuid("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");
  uint8_t ff[16], rnd[16];
  for (int i = 0; i < 16; i++) { ff[i] = 0xff; rnd[i] = i; }
  eq("ffffffff-ffff-4fff-bfff-ffffffffffff", uuidFromRandom(ff));
  eq("00010203-0405-4607-8809-0a0b0c0d0e0f", uuidFromRandom(rnd));
  TEST_ASSERT_TRUE(std::regex_match(uuidFromRandom(ff), uuid));
}
void test_secret_format() {
  uint8_t s[32];
  for (int i = 0; i < 32; i++) s[i] = 255 - i;
  TEST_ASSERT_TRUE(std::regex_match(toHex(s, 32), std::regex("^[0-9a-f]{64}$")));
  uint8_t z[2] = {0x00, 0x0a};
  eq("000a", toHex(z, 2));
}
void test_short_name() {
  uint8_t mac[6] = {1, 2, 3, 4, 0xa3, 0x0f};
  eq("Sparrow A30F", shortName(mac));
}

// ── Messwerte
void test_reading_limits() {
  TEST_ASSERT_FALSE(hasValues(makeReading(0, NAN, NAN, NAN)));
  TEST_ASSERT_FALSE(hasValues(makeReading(0, -60.1f, 100.1f, 299.f)));
  Reading r = makeReading(0, -60.f, 100.f, 1200.f);
  TEST_ASSERT_EQUAL(-6000, r.temp);
  TEST_ASSERT_EQUAL(10000, r.humidity);
  TEST_ASSERT_EQUAL(12000, r.pressure);
  TEST_ASSERT_EQUAL(10, sizeof(Reading));
}

// ── Meldung
void test_report_json() {
  ReadingBuffer<4> b{};
  b.push(makeReading(700, 21.5f, 48.f, 1013.1f));
  b.push(makeReading(1000, -4.25f, NAN, 1013.1f));
  Status s;
  s.hasBattery = true; s.batteryV = 3.95f; s.batteryPct = 78; s.rssi = -61; s.firmware = "1.1.0"; s.hw = "V2.0";
  size_t n;
  eq("{\"status\":{\"battery_pct\":78,\"battery_v\":3.95,\"rssi\":-61,\"firmware\":\"1.1.0\",\"hw\":\"V2.0\"},"
     "\"measurements\":[{\"age_s\":300,\"temperature\":21.50,\"humidity\":48.00,\"pressure\":1013.1},"
     "{\"age_s\":0,\"temperature\":-4.25,\"pressure\":1013.1}]}",
     buildReport(s, b, 1000, n));
  TEST_ASSERT_EQUAL(2, n);
}
void test_report_without_battery_and_readings() {
  ReadingBuffer<4> b{};
  Status s;
  s.rssi = -70; s.firmware = "1.1.0"; s.hw = "V2.0";
  size_t n;
  eq("{\"status\":{\"rssi\":-70,\"firmware\":\"1.1.0\",\"hw\":\"V2.0\"},\"measurements\":[]}", buildReport(s, b, 5, n));
  TEST_ASSERT_EQUAL(0, n);
  eq("{\"status\":{\"rssi\":-70,\"firmware\":\"1.1.0\",\"hw\":\"V2.0\"},\"ota\":{\"x\":1},\"measurements\":[]}",
     buildReport(s, b, 5, n, "{\"x\":1}"));  // ota oben, nicht in status
}
void test_report_stays_within_limits() {
  static ReadingBuffer<500> b{};
  for (int i = 0; i < 400; i++) b.push(makeReading(0, -59.99f, 99.99f, 1199.9f));
  size_t n;
  std::string j = buildReport(Status{}, b, MAX_AGE_S, n);
  TEST_ASSERT_EQUAL(300, n);
  TEST_ASSERT_TRUE(j.size() < 64 * 1024);
}
void test_age_never_negative() {
  TEST_ASSERT_EQUAL(0, ageOf(makeReading(50, 20, 50, 1000), 40));
  TEST_ASSERT_EQUAL(10, ageOf(makeReading(50, 20, 50, 1000), 60));
}

// ── Puffer
void test_buffer_order_and_drop() {
  ReadingBuffer<3> b{};
  for (uint32_t t = 1; t <= 5; t++) b.push(makeReading(t, 20, 50, 1000));
  TEST_ASSERT_EQUAL(3, b.count);
  TEST_ASSERT_EQUAL(3, b.at(0).at);
  TEST_ASSERT_EQUAL(5, b.at(2).at);
  b.dropOldest(2);
  TEST_ASSERT_EQUAL(1, b.count);
  TEST_ASSERT_EQUAL(5, b.at(0).at);
  b.push(makeReading(6, 20, 50, 1000));
  TEST_ASSERT_EQUAL(6, b.at(1).at);
  b.dropOldest(99);
  TEST_ASSERT_EQUAL(0, b.count);
}
// Nach einem Ausfall gehen erst die ältesten 300 weg, der Rest beim nächsten Aufwachen
void test_backlog_in_two_reports() {
  static ReadingBuffer<500> b{};
  for (uint32_t t = 0; t < 350; t++) b.push(makeReading(t * 300, 20, 50, 1000));
  size_t n;
  buildReport(Status{}, b, 350 * 300, n);
  b.dropOldest(n);
  TEST_ASSERT_EQUAL(50, b.count);
  TEST_ASSERT_EQUAL(300 * 300, b.at(0).at);
}

// ── Antworten
void test_status_codes() {
  TEST_ASSERT_TRUE(afterResponse(200) == After::DropSent);
  TEST_ASSERT_TRUE(afterResponse(400) == After::DiscardAll);
  TEST_ASSERT_TRUE(afterResponse(413) == After::DiscardAll);
  for (int code : {401, 429, 500, 404, 503, 302, 0, -1}) TEST_ASSERT_TRUE(afterResponse(code) == After::Keep);
}
void test_wifi_backoff() {
  int tries = 0;
  for (int f = 0; f < 288; f++) tries += shouldTryWifi(f);
  TEST_ASSERT_TRUE(shouldTryWifi(0) && shouldTryWifi(2) && !shouldTryWifi(3) && shouldTryWifi(6));
  TEST_ASSERT_EQUAL(50, tries);  // ein ganzer Tag ohne WLAN
}

// ── Akku
void test_battery_percent() {
  TEST_ASSERT_EQUAL(0, batteryPercent(2.9f));
  TEST_ASSERT_EQUAL(0, batteryPercent(NAN));
  TEST_ASSERT_EQUAL(50, batteryPercent(3.80f));
  TEST_ASSERT_EQUAL(60, batteryPercent(3.85f));
  TEST_ASSERT_EQUAL(100, batteryPercent(4.25f));
  int last = 0;
  for (float v = 3.0f; v < 4.3f; v += 0.01f) {
    TEST_ASSERT_TRUE(batteryPercent(v) >= last);
    last = batteryPercent(v);
  }
}
void test_divider_detection() {
  TEST_ASSERT_TRUE(dividerPresent(1950, 560));   // Akku 3,9 V
  TEST_ASSERT_TRUE(dividerPresent(1500, 320));   // fast leer
  TEST_ASSERT_FALSE(dividerPresent(1800, 0));    // offener Pin mit Zufallsspannung
  TEST_ASSERT_FALSE(dividerPresent(0, 0));       // Teiler ohne Akku
  TEST_ASSERT_FALSE(dividerPresent(2500, 900));  // mehr als ein LiPo liefern kann
}
void test_battery_low_hysteresis() {
  TEST_ASSERT_TRUE(batteryTooLow(3.29f, false));
  TEST_ASSERT_FALSE(batteryTooLow(3.35f, false));
  TEST_ASSERT_TRUE(batteryTooLow(3.35f, true));
  TEST_ASSERT_FALSE(batteryTooLow(3.50f, true));
}

// ── Start
void test_start() {
  // Strom an oder RESET öffnet immer die Einrichtung, mit und ohne WLAN
  TEST_ASSERT_TRUE(decideStart(Reset::Button, false, false, false) == Start::Setup);
  TEST_ASSERT_TRUE(decideStart(Reset::Button, true, false, false) == Start::Setup);
  // Neu eingestecktes Kabel ebenso, auch nach Absturz oder ohne WLAN
  for (Reset reset : {Reset::Sleep, Reset::Software, Reset::Crash}) {
    TEST_ASSERT_TRUE(decideStart(reset, true, true, false) == Start::Setup);
    TEST_ASSERT_TRUE(decideStart(reset, false, true, false) == Start::Setup);
  }
  TEST_ASSERT_TRUE(decideStart(Reset::Sleep, true, false, true) == Start::Measure);
  TEST_ASSERT_TRUE(decideStart(Reset::Sleep, false, false, false) == Start::SleepForever);
  TEST_ASSERT_TRUE(decideStart(Reset::Software, true, false, true) == Start::Setup);
  TEST_ASSERT_TRUE(decideStart(Reset::Software, true, false, false) == Start::Measure);
  TEST_ASSERT_TRUE(decideStart(Reset::Crash, true, false, false) == Start::SleepShort);
  TEST_ASSERT_TRUE(decideStart(Reset::Crash, false, false, false) == Start::SleepForever);
}

void test_start_on_trial() {
  for (Reset reset : {Reset::Sleep, Reset::Button, Reset::Software, Reset::Crash}) {
    TEST_ASSERT_TRUE(decideStart(reset, true, true, true, true) == Start::Measure);
    TEST_ASSERT_TRUE(decideStart(reset, false, true, true, true) == Start::SleepForever);  // fällt dabei zurück
  }
}

// ── Ladekabel
void test_cable_only_the_edge_counts() {
  CableMemory m = {};
  TEST_ASSERT_FALSE(cableBoot(m, false, false));
  TEST_ASSERT_TRUE(cableSleep(m, false) == CableWake::High);
  TEST_ASSERT_TRUE(cableBoot(m, true, true));                  // eingesteckt
  TEST_ASSERT_TRUE(cableSleep(m, true) == CableWake::Low);     // steckt: nicht auf HIGH wecken
  TEST_ASSERT_FALSE(cableBoot(m, true, false));                // Timer: öffnet nicht noch einmal
  TEST_ASSERT_TRUE(cableSleep(m, true) == CableWake::Low);
  TEST_ASSERT_FALSE(cableBoot(m, false, true));                // abgezogen
  TEST_ASSERT_TRUE(cableSleep(m, false) == CableWake::High);
  TEST_ASSERT_TRUE(cableBoot(m, true, true));                  // wieder eingesteckt
}

void test_cable_missed_removal_and_plug_while_awake() {
  CableMemory m = {};
  cableBoot(m, true, false);
  // Abziehen erst beim Schlafengehen bemerkt: Das nächste Einstecken zählt
  TEST_ASSERT_TRUE(cableSleep(m, false) == CableWake::High);
  // Im Wachen eingesteckt: auf HIGH wecken, das geschieht sofort und öffnet genau einmal
  TEST_ASSERT_TRUE(cableSleep(m, true) == CableWake::High);
  TEST_ASSERT_TRUE(cableBoot(m, true, true));
  TEST_ASSERT_TRUE(cableSleep(m, true) == CableWake::Low);
}

void test_cable_memory_after_power_on() {
  CableMemory m;
  memset(&m, 0xA5, sizeof m);
  TEST_ASSERT_TRUE(cableBoot(m, true, false));
  TEST_ASSERT_FALSE(cableBoot(m, true, false));  // übersteht Neustart und Absturz
}

void test_cable_idle_wakes_stop() {
  CableMemory m = {};
  cableBoot(m, false, false);
  for (int i = 1; i < MAX_IDLE_WAKES; i++) {
    TEST_ASSERT_FALSE(cableBoot(m, false, true));
    TEST_ASSERT_TRUE(cableSleep(m, false) == CableWake::High);
  }
  cableBoot(m, false, true);
  TEST_ASSERT_TRUE(cableSleep(m, false) == CableWake::Off);
  cableBoot(m, false, false);  // der Timer versucht es wieder
  TEST_ASSERT_TRUE(cableSleep(m, false) == CableWake::High);
}

void test_cable_sleep_seconds() {
  TEST_ASSERT_EQUAL_UINT32(0, sleepSeconds(0, false, CableWake::High, 300));  // ohne Kabel wie bisher
  TEST_ASSERT_EQUAL_UINT32(300, sleepSeconds(0, true, CableWake::Low, 300));
  TEST_ASSERT_EQUAL_UINT32(300, sleepSeconds(0, false, CableWake::Off, 300));
  TEST_ASSERT_EQUAL_UINT32(60, sleepSeconds(60, true, CableWake::Low, 300));
}

void test_cable_debounce() {
  Debounce d(0, false, 50);
  TEST_ASSERT_FALSE(d.update(10, true));
  TEST_ASSERT_FALSE(d.update(20, false));  // prellt
  TEST_ASSERT_FALSE(d.update(30, true));
  TEST_ASSERT_FALSE(d.update(79, true));
  TEST_ASSERT_TRUE(d.update(80, true));
  Debounce wrap(UINT32_MAX - 10, true, 50);
  TEST_ASSERT_TRUE(wrap.update(40, true));
}

// ── Einrichtung
void test_phase_names() {
  eq("waiting", phaseName(Phase::Waiting));
  eq("wifi_failed", phaseName(Phase::WifiFailed));
  eq("server_unreachable", phaseName(Phase::ServerUnreachable));
}
void test_setup_success() {
  SetupAttempt a(45000);
  TEST_ASSERT_FALSE(a.connected(10));  // ohne WLAN-Daten zählt nichts
  TEST_ASSERT_TRUE(a.phase() == Phase::Waiting);
  a.credentials(1000);
  TEST_ASSERT_TRUE(a.phase() == Phase::Connecting);
  TEST_ASSERT_FALSE(a.expired(46000));
  TEST_ASSERT_TRUE(a.connected(20000));
  TEST_ASSERT_TRUE(a.phase() == Phase::Checking);
  TEST_ASSERT_FALSE(a.expired(90000));  // die Frist gilt nur fürs Verbinden
  TEST_ASSERT_TRUE(a.checked(Phase::NoInternet, 25000));
  TEST_ASSERT_TRUE(a.checked(Phase::Online, 35000));
  TEST_ASSERT_TRUE(a.phase() == Phase::Online);
  TEST_ASSERT_FALSE(a.checked(Phase::NoInternet, 45000));  // online bleibt online
}
void test_setup_rejected_then_again() {
  SetupAttempt a(45000);
  a.credentials(0);
  TEST_ASSERT_TRUE(a.rejected(true, 5000));
  TEST_ASSERT_TRUE(a.phase() == Phase::WrongPassword);
  TEST_ASSERT_FALSE(a.expired(60000));
  a.credentials(60000);  // neues Passwort
  TEST_ASSERT_TRUE(a.rejected(false, 62000));
  TEST_ASSERT_TRUE(a.phase() == Phase::NetworkNotFound);
}
void test_setup_wifi_failed_is_final() {
  SetupAttempt a(45000);
  a.credentials(1000);
  TEST_ASSERT_FALSE(a.expired(46000));
  TEST_ASSERT_TRUE(a.expired(46001));
  TEST_ASSERT_TRUE(a.phase() == Phase::WifiFailed);
  TEST_ASSERT_FALSE(a.expired(50000));  // nur einmal abbrechen
  // Späte Meldungen desselben Versuchs: nichts speichern, nichts ändern
  TEST_ASSERT_FALSE(a.connected(50000));
  TEST_ASSERT_FALSE(a.rejected(true, 50000));
  TEST_ASSERT_FALSE(a.checked(Phase::Online, 51000));
  TEST_ASSERT_TRUE(a.phase() == Phase::WifiFailed);
  // Erst neue WLAN-Daten beginnen einen neuen Versuch
  a.credentials(60000);
  TEST_ASSERT_TRUE(a.phase() == Phase::Connecting);
  TEST_ASSERT_TRUE(a.connected(61000));
}
void test_setup_save_failed() {
  SetupAttempt a(45000);
  a.credentials(0);
  TEST_ASSERT_TRUE(a.connected(3000));
  a.saveFailed(3001);
  TEST_ASSERT_TRUE(a.phase() == Phase::WifiFailed);
  TEST_ASSERT_FALSE(a.checked(Phase::Online, 4000));
}

// ── Updates
static const char* SHA = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
static const uint32_t NOW = 1797000000, DAY = 24 * 3600;

static ServerReply anOffer() {
  ServerReply r;
  r.time = NOW;
  r.hasOffer = true;
  r.offer.version = "1.2.0"; r.offer.hw = "V2.0"; r.offer.url = "https://example.test/x.bin?token=a.b-c_d";
  r.offer.size = 1634567; r.offer.sha256 = SHA; r.offer.sig = "MEUCIQ==";
  return r;
}
static Situation aSparrow() {
  Situation s;
  s.running = "1.1.0"; s.hw = "V2.0"; s.hasBattery = true; s.volts = 3.95f; s.slotSize = 0x1E0000;
  return s;
}
static bool yes(const std::string&, const std::string&) { return true; }
static bool no(const std::string&, const std::string&) { return false; }
static bool isNothing(const UpdatePlan& p) { return p.step == UpdateStep::Nothing; }
static bool isLoad(const UpdatePlan& p) { return p.step == UpdateStep::Load; }
static bool isRefused(const UpdatePlan& p, OtaResult r) { return p.step == UpdateStep::Refuse && p.result == r; }

void test_versions() {
  for (const char* v : {"1", "1.1", "1.1.0", "1.2.3.4", "999999999.0"}) TEST_ASSERT_TRUE(validVersion(v));
  for (const char* v : {"", ".", "1.", ".1", "1..2", "1.2.3.4.5", "1.1a", "v1.1", "-1", "1 ", "1.1\n", "1234567890"})
    TEST_ASSERT_FALSE(validVersion(v));
  TEST_ASSERT_TRUE(compareVersions("1.10.0", "1.9.0") > 0);
  TEST_ASSERT_TRUE(compareVersions("1.9.9", "1.10") < 0);
  TEST_ASSERT_TRUE(compareVersions("1.1.0.1", "1.1") > 0);
  TEST_ASSERT_TRUE(compareVersions("999999999", "999999998.9") > 0);
  TEST_ASSERT_EQUAL(0, compareVersions("1.1", "1.1.0"));
  TEST_ASSERT_EQUAL(0, compareVersions("01.1", "1.1.0.0"));
}

void test_reply() {
  ServerReply r = parseReply("{\"ok\":true,\"paired\":true,\"saved\":2,\"time\":1797000000}");
  TEST_ASSERT_EQUAL(NOW, r.time);
  TEST_ASSERT_FALSE(r.hasOffer);
  r = parseReply(" { \"ok\": true, \"neu\": [1, {\"a\": null}, \"\\u00fc\"], \"time\": 1797000000, \"update\": {\"version\": \"1.2.0\","
                 "\"hw\":\"V2.0\",\"url\":\"https:\\/\\/a.test\\/b?t=1\\u0026u=2\",\"size\":1634567,\"sha256\":\"ab\",\"sig\":\"cd\",\"x\":-1.5e3}}\n");
  TEST_ASSERT_TRUE(r.hasOffer);
  TEST_ASSERT_EQUAL(NOW, r.time);
  eq("1.2.0", r.offer.version); eq("V2.0", r.offer.hw); eq("https://a.test/b?t=1&u=2", r.offer.url);
  eq("ab", r.offer.sha256); eq("cd", r.offer.sig);
  TEST_ASSERT_EQUAL(1634567, r.offer.size);
  TEST_ASSERT_FALSE(parseReply("{\"time\":1,\"update\":null}").hasOffer);
}
void test_reply_broken() {
  const std::string good = "{\"time\":1797000000,\"update\":{\"version\":\"1.2.0\",\"size\":5}}";
  TEST_ASSERT_TRUE(parseReply(good).hasOffer);
  for (size_t n = 0; n < good.size(); n++) {  // an jeder Stelle abgeschnitten
    ServerReply r = parseReply(good.substr(0, n));
    TEST_ASSERT_TRUE(!r.hasOffer && r.time == 0);
  }
  for (const char* s : {"[]", "null", "{\"time\":1}x", "{\"time\":-1}", "{\"time\":4294967296}", "{\"time\":1.5}", "{\"time\":\"1\"}",
                        "{\"time\":1,\"update\":{\"size\":\"5\"}}", "{\"time\":1,\"update\":{\"version\":12}}", "{\"a\":\"\\x\"}"}) {
    ServerReply r = parseReply(s);
    TEST_ASSERT_TRUE(!r.hasOffer && r.time == 0);
  }
  TEST_ASSERT_EQUAL(0, parseReply("{\"a\":" + std::string(5000, '[')).time);  // Tiefe begrenzt
}

void test_signed_text() {
  eq(std::string("hans-sparrow-fw\n1.2.0\nV2.0\n1634567\n").append(SHA).c_str(), signedText(anOffer().offer));
}
void test_base64() {
  std::string out;
  TEST_ASSERT_TRUE(decodeBase64("TWFu", out)); eq("Man", out);
  TEST_ASSERT_TRUE(decodeBase64("TWE=", out)); eq("Ma", out);
  TEST_ASSERT_TRUE(decodeBase64("TQ==", out)); eq("M", out);
  TEST_ASSERT_TRUE(decodeBase64("+/+/", out));
  TEST_ASSERT_EQUAL(0xfb, (uint8_t)out[0]);
  for (const char* s : {"", "TWF", "TW=u", "T===", "====", "TW-_", "TWF\n"}) TEST_ASSERT_FALSE(decodeBase64(s, out));
}
void test_url() {
  TEST_ASSERT_TRUE(safeUrl(anOffer().offer.url));
  for (const char* u : {"", "https://", "http://example.test/x", "HTTP://example.test", "ftp://example.test/", "//example.test/x",
                        " https://example.test", "https://example.test/a b", "https://example.test/\r\nX: y"})
    TEST_ASSERT_FALSE(safeUrl(u));
  TEST_ASSERT_FALSE(safeUrl("https://example.test/" + std::string(2000, 'a')));
}
void test_image_version() {
  uint8_t b[IMAGE_HEAD] = {0xe9};
  b[32] = 0x32; b[33] = 0x54; b[34] = 0xcd; b[35] = 0xab;
  memcpy(b + 48, "1.2.0", 5);
  eq("1.2.0", imageVersion(b, sizeof b));
  eq("", imageVersion(b, sizeof b - 1));
  memset(b + 48, '1', 32);  // ohne Null am Ende nicht weiterlesen
  TEST_ASSERT_EQUAL(32, imageVersion(b, sizeof b).size());
  b[32] = 0;
  eq("", imageVersion(b, sizeof b));
}

void test_offer_accepted() {
  TEST_ASSERT_TRUE(isLoad(planUpdate(anOffer(), {}, aSparrow(), yes)));
  Situation s = aSparrow();
  s.volts = 1900 * 2.0f / 1000;  // genau 3,80 V, gerechnet wie im Gerät
  TEST_ASSERT_TRUE(isLoad(planUpdate(anOffer(), {}, s, yes)));
}
void test_offer_signature() {
  TEST_ASSERT_TRUE(isRefused(planUpdate(anOffer(), {}, aSparrow(), no), OtaResult::BadSignature));
  // Unbrauchbare Felder scheitern, ohne dass überhaupt geprüft wird
  auto broken = [](void (*f)(Offer&)) {
    ServerReply r = anOffer();
    f(r.offer);
    return isRefused(planUpdate(r, {}, aSparrow(), yes), OtaResult::BadSignature);
  };
  TEST_ASSERT_TRUE(broken([](Offer& o) { o.sig = "?"; }));
  TEST_ASSERT_TRUE(broken([](Offer& o) { o.sig = ""; }));
  TEST_ASSERT_TRUE(broken([](Offer& o) { o.hw = "V2.0\n5"; }));
  TEST_ASSERT_TRUE(broken([](Offer& o) { o.hw = ""; }));
  TEST_ASSERT_TRUE(broken([](Offer& o) { o.sha256[0] = 'A'; }));
  TEST_ASSERT_TRUE(broken([](Offer& o) { o.sha256.pop_back(); }));
  TEST_ASSERT_TRUE(broken([](Offer& o) { o.size = 0; }));
}
void test_offer_ignored() {
  for (const char* v : {"1.1.0", "1.1", "1.0.9", "0.9", "", "1.2\n", "1.2.0-beta"}) {
    ServerReply r = anOffer();
    r.offer.version = v;
    TEST_ASSERT_TRUE(isNothing(planUpdate(r, {}, aSparrow(), yes)));
  }
  ServerReply r = anOffer();
  r.offer.hw = "V3.0";
  TEST_ASSERT_TRUE(isNothing(planUpdate(r, {}, aSparrow(), yes)));
  r = anOffer();
  r.time = 0;
  TEST_ASSERT_TRUE(isNothing(planUpdate(r, {}, aSparrow(), yes)));
  r = anOffer();
  r.hasOffer = false;
  TEST_ASSERT_TRUE(isNothing(planUpdate(r, {}, aSparrow(), yes)));
  Situation s = aSparrow();
  s.buffered = 1;  // der Neustart würde sie löschen
  TEST_ASSERT_TRUE(isNothing(planUpdate(anOffer(), {}, s, yes)));
}
void test_offer_size_and_url() {
  ServerReply r = anOffer();
  r.offer.size = 0x1E0000;
  TEST_ASSERT_TRUE(isLoad(planUpdate(r, {}, aSparrow(), yes)));
  r.offer.size++;
  TEST_ASSERT_TRUE(isRefused(planUpdate(r, {}, aSparrow(), yes), OtaResult::DownloadFailed));
  r = anOffer();
  r.offer.url = "http://example.test/x.bin";
  TEST_ASSERT_TRUE(isRefused(planUpdate(r, {}, aSparrow(), yes), OtaResult::DownloadFailed));
}
void test_offer_battery() {
  Situation s = aSparrow();
  for (float v : {3.79f, 0.f, NAN}) {
    s.volts = v;
    TEST_ASSERT_TRUE(isRefused(planUpdate(anOffer(), {}, s, yes), OtaResult::LowBattery));
  }
  // Ohne Messwert trotzdem laden, aber auch dann höchstens einmal am Tag
  Situation noDivider = aSparrow();
  noDivider.hasBattery = false;
  noDivider.volts = 0;
  TEST_ASSERT_TRUE(isLoad(planUpdate(anOffer(), {}, noDivider, yes)));
  OtaMemory tried;
  otaNote(tried, planUpdate(anOffer(), tried, noDivider, yes), anOffer());
  otaFailed(tried);
  TEST_ASSERT_TRUE(isNothing(planUpdate(anOffer(), tried, noDivider, yes)));

  // Nur einmal am Tag melden, aber sofort laden, sobald der Akku reicht
  OtaMemory m;
  s.volts = 3.70f;
  otaNote(m, planUpdate(anOffer(), m, s, yes), anOffer());
  eq("{\"version\":\"1.2.0\",\"result\":\"low_battery\"}", otaJson(m, false));
  TEST_ASSERT_TRUE(otaDelivered(m, false));
  ServerReply later = anOffer();
  later.time += 300;
  TEST_ASSERT_TRUE(isNothing(planUpdate(later, m, s, yes)));
  TEST_ASSERT_TRUE(isLoad(planUpdate(later, m, aSparrow(), yes)));
  later.time = NOW + DAY;
  TEST_ASSERT_TRUE(isRefused(planUpdate(later, m, s, yes), OtaResult::LowBattery));
}

// Höchstens ein Versuch am Tag, auch wenn der Sparrow dabei abstürzt
void test_retry_once_a_day() {
  OtaMemory m;
  UpdatePlan p = planUpdate(anOffer(), m, aSparrow(), yes);
  otaNote(m, p, anOffer());
  TEST_ASSERT_TRUE(m.stage == OtaStage::Loading);
  TEST_ASSERT_TRUE(otaAfterBoot(m, "1.1.0", false));  // mitten im Laden neu gestartet
  eq("{\"version\":\"1.2.0\",\"result\":\"download_failed\"}", otaJson(m, false));
  TEST_ASSERT_TRUE(otaDelivered(m, false));
  eq("", otaJson(m, false));
  TEST_ASSERT_FALSE(otaDelivered(m, false));
  TEST_ASSERT_FALSE(otaAfterBoot(m, "1.1.0", false));

  ServerReply r = anOffer();
  for (uint32_t t : {NOW, NOW + 300, NOW + DAY - 1, NOW - 5}) {
    r.time = t;
    TEST_ASSERT_TRUE(isNothing(planUpdate(r, m, aSparrow(), yes)));
  }
  r.offer.version = "1.3.0";  // gilt für jede Version
  TEST_ASSERT_TRUE(isNothing(planUpdate(r, m, aSparrow(), yes)));
  r.time = NOW + DAY;
  TEST_ASSERT_TRUE(isLoad(planUpdate(r, m, aSparrow(), yes)));
  m.lastAttempt = NOW + 100 * DAY;  // einmal falsche Serverzeit darf Updates nicht für immer sperren
  TEST_ASSERT_TRUE(isLoad(planUpdate(r, m, aSparrow(), yes)));
}
void test_bad_signature_once_a_day() {
  OtaMemory m;
  otaNote(m, planUpdate(anOffer(), m, aSparrow(), no), anOffer());
  eq("{\"version\":\"1.2.0\",\"result\":\"bad_signature\"}", otaJson(m, false));
  TEST_ASSERT_TRUE(otaDelivered(m, false));
  TEST_ASSERT_TRUE(isNothing(planUpdate(anOffer(), m, aSparrow(), yes)));
}

static OtaMemory switched() {
  OtaMemory m;
  otaNote(m, planUpdate(anOffer(), m, aSparrow(), yes), anOffer());
  otaSwitching(m);
  return m;
}
void test_update_ok() {
  OtaMemory m = switched();
  TEST_ASSERT_FALSE(otaAfterBoot(m, "1.2.0", true));  // nichts speichern: "ok" gilt noch nicht
  TEST_ASSERT_TRUE(m.stage == OtaStage::Switched);
  eq("{\"version\":\"1.2.0\",\"result\":\"ok\"}", otaJson(m, true));
  TEST_ASSERT_TRUE(otaDelivered(m, true));
  eq("", otaJson(m, false));
  TEST_ASSERT_EQUAL(0, m.lastAttempt);  // das nächste Release muss keinen Tag warten
  // Strom weg zwischen "gut markiert" und dem Löschen: nicht zweimal melden
  m = switched();
  TEST_ASSERT_TRUE(otaAfterBoot(m, "1.2.0", false));
  eq("", otaJson(m, false));
}
void test_rollback_is_reported() {
  OtaMemory m = switched();
  otaAfterBoot(m, "1.2.0", true);                    // neue Firmware startet, bekommt kein 200
  TEST_ASSERT_TRUE(otaAfterBoot(m, "1.1.0", false));  // die alte läuft wieder
  for (int i = 0; i < 2; i++) {                      // bleibt, bis der Server sie angenommen hat
    eq("{\"version\":\"1.2.0\",\"result\":\"rolled_back\"}", otaJson(m, false));
    TEST_ASSERT_FALSE(otaAfterBoot(m, "1.1.0", false));
  }
  TEST_ASSERT_TRUE(otaDelivered(m, false));
  eq("", otaJson(m, false));
  ServerReply r = anOffer();
  r.time += 600;
  TEST_ASSERT_TRUE(isNothing(planUpdate(r, m, aSparrow(), yes)));
}
// Schon bestätigt, stürzt danach aber ständig ab
void test_crashes_fall_back() {
  OtaMemory m;
  otaCrashed(m, "1.2.0", NOW);                        // 1.2.0 gibt auf
  TEST_ASSERT_FALSE(otaAfterBoot(m, "1.1.0", false));  // die alte läuft und meldet es
  eq("{\"version\":\"1.2.0\",\"result\":\"rolled_back\"}", otaJson(m, false));
  TEST_ASSERT_TRUE(otaDelivered(m, false));
  ServerReply r = anOffer();
  r.time = NOW + DAY - 1;
  TEST_ASSERT_TRUE(isNothing(planUpdate(r, m, aSparrow(), yes)));
  r.time = NOW + DAY;
  TEST_ASSERT_TRUE(isLoad(planUpdate(r, m, aSparrow(), yes)));
  otaCrashed(m, std::string(60, '1'), 0);
  TEST_ASSERT_EQUAL(39, strlen(m.version));
}
void test_memory_layout() {  // liest auch eine andere Firmware nach Update oder Rückfall
  TEST_ASSERT_EQUAL(52, sizeof(OtaMemory));
  OtaMemory m;
  ServerReply r = anOffer();
  r.offer.version = "999999999.999999999.999999999.999999999";  // längste gültige Version
  otaNote(m, planUpdate(r, m, aSparrow(), yes), r);
  eq(r.offer.version.c_str(), m.version);
}

void test_trial() {
  const uint32_t limit = 300000, retry = 31000;
  Trial t(0, limit, retry);
  TEST_ASSERT_TRUE(t.step(1000) == Trial::Step::Report);
  t.answered(429, 5000);  // die alte Firmware hat gerade erst gemeldet
  TEST_ASSERT_TRUE(t.step(35999) == Trial::Step::Wait);
  TEST_ASSERT_TRUE(t.step(36000) == Trial::Step::Report);
  t.answered(200, 37000);
  TEST_ASSERT_TRUE(t.step(37000) == Trial::Step::Good);

  for (int code : {-1, 0, 201, 302, 400, 401, 413, 429, 500}) {  // nur 200 zählt
    Trial f(0, limit, retry);
    uint32_t now = 0;
    int reports = 0;
    for (; f.step(now) != Trial::Step::RollBack; now += 1000) {
      TEST_ASSERT_TRUE(f.step(now) != Trial::Step::Good);
      if (f.step(now) == Trial::Step::Report) { reports++; f.answered(code, now); }
    }
    TEST_ASSERT_EQUAL(limit, now);
    TEST_ASSERT_EQUAL(10, reports);
  }
  Trial late(0, limit, retry);  // 200 kommt, während die Frist abläuft
  late.answered(200, limit + 5000);
  TEST_ASSERT_TRUE(late.step(limit + 5000) == Trial::Step::Good);
}

// ── Schlüssel und Signatur
static std::string readFile(const std::string& path) {
  std::ifstream f(path, std::ios::binary);
  std::stringstream s;
  s << f.rdbuf();
  return s.str();
}
// Beide Schlüssel wörtlich und in derselben Reihenfolge wie auf dem Server, und sonst keiner
void test_keys_match_server() {
  std::string ts = readFile("../../supabase/functions/release/keys.ts");
  TEST_ASSERT_FALSE_MESSAGE(ts.empty(), "keys.ts nicht gefunden, Aufruf aus firmware/sparrow");
  std::regex pem("-----BEGIN PUBLIC KEY-----[^-]+-----END PUBLIC KEY-----");
  std::vector<std::string> keys(std::sregex_token_iterator(ts.begin(), ts.end(), pem), {});
  TEST_ASSERT_EQUAL(2, keys.size());
  eq((keys[0] + "\n").c_str(), KEY_MAIN);
  eq((keys[1] + "\n").c_str(), KEY_BACKUP);
}

// Mit einem Wegwerfschlüssel aus openssl: Text und Base64 passen zu einer echten Signatur. Den
// mbedtls-Aufruf in src/updater.cpp prüft das nicht, der steht auf der Prüfliste fürs Board.
void test_real_signature() {
  char dir[] = "/tmp/hans-test-XXXXXX";
  TEST_ASSERT_NOT_NULL(mkdtemp(dir));
  const std::string d = dir;
  auto sh = [](const std::string& c) { return system((c + " >/dev/null 2>&1").c_str()) == 0; };
  auto write = [&](const char* name, const std::string& text) { std::ofstream(d + "/" + name, std::ios::binary) << text; };

  ServerReply r = anOffer();
  bool made = sh("openssl ecparam -name prime256v1 -genkey -noout -out " + d + "/k.pem") &&
              sh("openssl ec -in " + d + "/k.pem -pubout -out " + d + "/p.pem");
  write("msg", std::string("hans-sparrow-fw\n1.2.0\nV2.0\n1634567\n") + SHA);
  made = made && sh("openssl dgst -sha256 -sign " + d + "/k.pem -out " + d + "/sig " + d + "/msg") &&
         sh("openssl base64 -A -in " + d + "/sig -out " + d + "/b64");
  r.offer.sig = readFile(d + "/b64");
  Verify openssl = [&](const std::string& text, const std::string& der) {
    write("text", text);
    write("der", der);
    return sh("openssl dgst -sha256 -verify " + d + "/p.pem -signature " + d + "/der " + d + "/text");
  };
  bool good = isLoad(planUpdate(r, {}, aSparrow(), openssl));
  auto tampered = [&](void (*f)(Offer&)) {
    ServerReply t = r;
    f(t.offer);
    return isRefused(planUpdate(t, {}, aSparrow(), openssl), OtaResult::BadSignature);
  };
  bool version = tampered([](Offer& o) { o.version = "1.2.1"; }), hw = tampered([](Offer& o) { o.hw = "V2.1"; }),
       size = tampered([](Offer& o) { o.size++; }), sha = tampered([](Offer& o) { o.sha256[5] = 'f'; });
  sh("rm -rf " + d);
  TEST_ASSERT_TRUE_MESSAGE(made, "openssl fehlt");
  TEST_ASSERT_TRUE(good);
  TEST_ASSERT_TRUE(version && hw && size && sha);
}

void test_wifi_wait() {
  TEST_ASSERT_EQUAL(WIFI_WAIT_MS, wifiWaitMs(0, false));
  TEST_ASSERT_EQUAL(WIFI_WAIT_LONG_MS, wifiWaitMs(1, false));
  TEST_ASSERT_EQUAL(WIFI_WAIT_LONG_MS, wifiWaitMs(2, false));
  TEST_ASSERT_EQUAL(WIFI_WAIT_MS, wifiWaitMs(6, false));  // langer Ausfall: Akku schonen
  TEST_ASSERT_EQUAL(WIFI_WAIT_LONG_MS, wifiWaitMs(0, true));
}
void test_pick_ap() {
  Ap router = {{1, 1, 1, 1, 1, 1}, 1, -70}, repeater = {{2, 2, 2, 2, 2, 2}, 6, -45}, far = {{3, 3, 3, 3, 3, 3}, 11, -85};
  TEST_ASSERT_EQUAL(-1, pickAp({}, nullptr));
  TEST_ASSERT_EQUAL(-1, pickAp({}, router.bssid));
  TEST_ASSERT_EQUAL(1, pickAp({router, repeater, far}, nullptr));
  TEST_ASSERT_EQUAL(0, pickAp({router, repeater, far}, repeater.bssid));  // Repeater ohne Internet umgehen
  TEST_ASSERT_EQUAL(1, pickAp({router, repeater, far}, far.bssid));
  TEST_ASSERT_EQUAL(0, pickAp({repeater}, repeater.bssid));  // nur der ist da
}
void test_crash_guard() {
  CrashGuard g;
  memset(&g, 0xa5, sizeof g);  // nach Strom an steht dort Zufall
  guardStart(g, versionId("1.1.2"), true);
  TEST_ASSERT_EQUAL(0, g.failures);
  TEST_ASSERT_EQUAL(0, g.serverTime);
  g.serverTime = NOW;
  for (int i = 1; i < MAX_FAILURES; i++) {
    guardStart(g, versionId("1.1.2"), true);
    guardStart(g, versionId("1.1.2"), false);  // Aufwachen dazwischen ändert nichts
    TEST_ASSERT_EQUAL(i, g.failures);
    TEST_ASSERT_FALSE(guardExhausted(g));
  }
  CrashGuard good = g, other = g, damaged = g;
  guardFailed(g);  // die Notbremse zählt genauso
  TEST_ASSERT_TRUE(guardExhausted(g));
  TEST_ASSERT_EQUAL(NOW, g.serverTime);
  guardGood(good);
  guardStart(good, versionId("1.1.2"), true);
  TEST_ASSERT_EQUAL(1, good.failures);
  guardStart(other, versionId("1.1.3"), true);  // andere Firmware beginnt bei null
  TEST_ASSERT_EQUAL(0, other.failures);
  damaged.failures = 60000;
  guardStart(damaged, versionId("1.1.2"), false);
  TEST_ASSERT_FALSE(guardExhausted(damaged));
}

void test_redirect_to_server() {
  const std::string base = "https://abc.example.co";
  TEST_ASSERT_TRUE(redirectsToServer(301, "https://abc.example.co/", base));
  TEST_ASSERT_TRUE(redirectsToServer(308, "https://abc.example.co", base));
  // Anmeldeseiten: eigene Antwort, andere Adresse, ähnlicher Name, unverschlüsselt, keine Adresse
  TEST_ASSERT_FALSE(redirectsToServer(200, "", base));
  TEST_ASSERT_FALSE(redirectsToServer(200, "https://abc.example.co/", base));
  TEST_ASSERT_FALSE(redirectsToServer(302, "https://login.hotel.example/?to=https://abc.example.co/", base));
  TEST_ASSERT_FALSE(redirectsToServer(302, "https://abc.example.co.hotel.example/", base));
  TEST_ASSERT_FALSE(redirectsToServer(302, "http://abc.example.co/", base));
  TEST_ASSERT_FALSE(redirectsToServer(302, "", base));
  TEST_ASSERT_FALSE(redirectsToServer(-1, "https://abc.example.co/", base));
  TEST_ASSERT_FALSE(redirectsToServer(301, "https://abc.example.co/", ""));
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_redirect_to_server);
  RUN_TEST(test_wifi_wait);
  RUN_TEST(test_pick_ap);
  RUN_TEST(test_crash_guard);
  RUN_TEST(test_crashes_fall_back);
  RUN_TEST(test_id_format);
  RUN_TEST(test_secret_format);
  RUN_TEST(test_short_name);
  RUN_TEST(test_reading_limits);
  RUN_TEST(test_report_json);
  RUN_TEST(test_report_without_battery_and_readings);
  RUN_TEST(test_report_stays_within_limits);
  RUN_TEST(test_age_never_negative);
  RUN_TEST(test_buffer_order_and_drop);
  RUN_TEST(test_backlog_in_two_reports);
  RUN_TEST(test_status_codes);
  RUN_TEST(test_wifi_backoff);
  RUN_TEST(test_battery_percent);
  RUN_TEST(test_divider_detection);
  RUN_TEST(test_battery_low_hysteresis);
  RUN_TEST(test_start);
  RUN_TEST(test_cable_only_the_edge_counts);
  RUN_TEST(test_cable_missed_removal_and_plug_while_awake);
  RUN_TEST(test_cable_memory_after_power_on);
  RUN_TEST(test_cable_idle_wakes_stop);
  RUN_TEST(test_cable_sleep_seconds);
  RUN_TEST(test_cable_debounce);
  RUN_TEST(test_phase_names);
  RUN_TEST(test_setup_success);
  RUN_TEST(test_setup_rejected_then_again);
  RUN_TEST(test_setup_wifi_failed_is_final);
  RUN_TEST(test_setup_save_failed);
  RUN_TEST(test_start_on_trial);
  RUN_TEST(test_versions);
  RUN_TEST(test_reply);
  RUN_TEST(test_reply_broken);
  RUN_TEST(test_signed_text);
  RUN_TEST(test_base64);
  RUN_TEST(test_url);
  RUN_TEST(test_image_version);
  RUN_TEST(test_offer_accepted);
  RUN_TEST(test_offer_signature);
  RUN_TEST(test_offer_ignored);
  RUN_TEST(test_offer_size_and_url);
  RUN_TEST(test_offer_battery);
  RUN_TEST(test_retry_once_a_day);
  RUN_TEST(test_bad_signature_once_a_day);
  RUN_TEST(test_update_ok);
  RUN_TEST(test_rollback_is_reported);
  RUN_TEST(test_memory_layout);
  RUN_TEST(test_trial);
  RUN_TEST(test_keys_match_server);
  RUN_TEST(test_real_signature);
  return UNITY_END();
}
