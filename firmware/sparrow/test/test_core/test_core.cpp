#include <unity.h>

#include <regex>

#include "core.h"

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
  s.hasBattery = true; s.batteryV = 3.95f; s.batteryPct = 78; s.rssi = -61; s.firmware = "1.0.0";
  size_t n;
  eq("{\"status\":{\"battery_pct\":78,\"battery_v\":3.95,\"rssi\":-61,\"firmware\":\"1.0.0\"},"
     "\"measurements\":[{\"age_s\":300,\"temperature\":21.50,\"humidity\":48.00,\"pressure\":1013.1},"
     "{\"age_s\":0,\"temperature\":-4.25,\"pressure\":1013.1}]}",
     buildReport(s, b, 1000, n));
  TEST_ASSERT_EQUAL(2, n);
}
void test_report_without_battery_and_readings() {
  ReadingBuffer<4> b{};
  Status s;
  s.rssi = -70; s.firmware = "1.0.0";
  size_t n;
  eq("{\"status\":{\"rssi\":-70,\"firmware\":\"1.0.0\"},\"measurements\":[]}", buildReport(s, b, 5, n));
  TEST_ASSERT_EQUAL(0, n);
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
  TEST_ASSERT_TRUE(decideStart(Reset::Button, false, false, false) == Start::Setup);
  TEST_ASSERT_TRUE(decideStart(Reset::Button, true, true, false) == Start::Setup);
  TEST_ASSERT_TRUE(decideStart(Reset::Button, true, false, false) == Start::Measure);
  TEST_ASSERT_TRUE(decideStart(Reset::Sleep, true, true, true) == Start::Measure);
  TEST_ASSERT_TRUE(decideStart(Reset::Sleep, false, false, false) == Start::SleepForever);
  TEST_ASSERT_TRUE(decideStart(Reset::Software, true, false, true) == Start::Setup);
  TEST_ASSERT_TRUE(decideStart(Reset::Software, true, false, false) == Start::Measure);
  TEST_ASSERT_TRUE(decideStart(Reset::Crash, true, false, false) == Start::SleepShort);
  TEST_ASSERT_TRUE(decideStart(Reset::Crash, false, false, false) == Start::SleepForever);
}

// BOOT nach RESET: 10 s Fenster ab Start, 2 s halten
void test_boot_counts_from_start() {
  BootButton b(1000, 10000, 2000);
  TEST_ASSERT_TRUE(b.update(1000, false) == BootButton::Result::Waiting);
  TEST_ASSERT_TRUE(b.update(1300, true) == BootButton::Result::Waiting);  // gleich nach dem Start gedrückt
  TEST_ASSERT_TRUE(b.update(3299, true) == BootButton::Result::Waiting);
  TEST_ASSERT_TRUE(b.update(3300, true) == BootButton::Result::Held);
}
void test_boot_release_restarts_hold() {
  BootButton b(0, 10000, 2000);
  TEST_ASSERT_TRUE(b.update(500, true) == BootButton::Result::Waiting);
  TEST_ASSERT_TRUE(b.update(2000, false) == BootButton::Result::Waiting);  // zu früh losgelassen
  TEST_ASSERT_TRUE(b.update(2100, true) == BootButton::Result::Waiting);
  TEST_ASSERT_TRUE(b.update(4000, true) == BootButton::Result::Waiting);
  TEST_ASSERT_TRUE(b.update(4100, true) == BootButton::Result::Held);
}
void test_boot_window() {
  BootButton quiet(0, 10000, 2000);
  TEST_ASSERT_TRUE(quiet.update(10000, false) == BootButton::Result::Waiting);
  TEST_ASSERT_TRUE(quiet.update(10001, false) == BootButton::Result::TimedOut);
  // im Fenster begonnen, danach zu Ende gehalten
  BootButton late(0, 10000, 2000);
  TEST_ASSERT_TRUE(late.update(9500, true) == BootButton::Result::Waiting);
  TEST_ASSERT_TRUE(late.update(11000, true) == BootButton::Result::Waiting);
  TEST_ASSERT_TRUE(late.update(11500, true) == BootButton::Result::Held);
  // nach dem Fenster begonnen zählt nicht
  BootButton tooLate(0, 10000, 2000);
  TEST_ASSERT_TRUE(tooLate.update(10500, true) == BootButton::Result::TimedOut);
  // millis() läuft nach 49 Tagen über, die Abstände stimmen trotzdem
  BootButton wrap(UINT32_MAX - 1000, 10000, 2000);
  TEST_ASSERT_TRUE(wrap.update(500, true) == BootButton::Result::Waiting);
  TEST_ASSERT_TRUE(wrap.update(2500, true) == BootButton::Result::Held);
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

int main() {
  UNITY_BEGIN();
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
  RUN_TEST(test_boot_counts_from_start);
  RUN_TEST(test_boot_release_restarts_hold);
  RUN_TEST(test_boot_window);
  RUN_TEST(test_phase_names);
  RUN_TEST(test_setup_success);
  RUN_TEST(test_setup_rejected_then_again);
  RUN_TEST(test_setup_wifi_failed_is_final);
  RUN_TEST(test_setup_save_failed);
  return UNITY_END();
}
