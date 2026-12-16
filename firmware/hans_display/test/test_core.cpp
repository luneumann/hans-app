// Zustände des Panels: Start, Tasten, Sitzung, Einrichtung, Akku, Meldung
#include <regex>

#include "../components/hans_panel/core.h"
#include "check.h"

using namespace core;
#define EQ_(want, got) SAME((long long)(want), (long long)(got))
static void eq(const char* want, const std::string& got) { SAME(std::string(want), got); }

// ── Identität und Meldung
void test_name_and_secret() {
  uint8_t mac[6] = {1, 2, 3, 4, 0xa3, 0x0f}, s[32];
  eq("Panel A30F", shortName(mac));
  for (int i = 0; i < 32; i++) s[i] = 255 - i;
  YES(std::regex_match(toHex(s, 32), std::regex("^[0-9a-f]{64}$")));
}
void test_info() {
  eq("{\"v\":1,\"kind\":\"panel\",\"name\":\"Panel A3F2\",\"firmware\":\"2.0.0\",\"hw\":\"E1002\",\"paired\":false}",
     infoJson("Panel A3F2", "2.0.0", "E1002", false));
  YES(infoJson("Panel A3F2", "2.0.0", "E1002", true).find("\"paired\":true") != std::string::npos);
}
void test_reading_limits() {
  NO(hasValues(makeReading(0, NAN, NAN)));
  NO(hasValues(makeReading(0, -60.1f, 100.1f)));
  Reading r = makeReading(0, -60.f, 100.f);
  EQ_(-6000, r.temp);
  EQ_(10000, r.humidity);
}
void test_report() {
  ReadingBuffer<4> b{};
  b.push(makeReading(700, 21.5f, 48.f));
  b.push(makeReading(1000, NAN, 47.25f));
  Status s;
  s.hasBattery = true; s.batteryV = 3.91f; s.batteryPct = 80; s.rssi = -61; s.firmware = "2.0.0"; s.hw = "E1002";
  eq("{\"status\":{\"battery_pct\":80,\"battery_v\":3.91,\"rssi\":-61,\"firmware\":\"2.0.0\",\"hw\":\"E1002\"},"
     "\"ota\":{\"a\":1},\"measurements\":[{\"age_s\":300,\"temperature\":21.50,\"humidity\":48.00},{\"age_s\":0,\"humidity\":47.25}]}",
     buildReport(s, b, 1000, "{\"a\":1}"));
  b.clear();
  s.hasBattery = false;
  eq("{\"status\":{\"rssi\":-61,\"firmware\":\"2.0.0\",\"hw\":\"E1002\"},\"measurements\":[]}", buildReport(s, b, 1000));
  EQ_(0, ageOf(makeReading(500, 1, 1), 400));  // die Uhr ging zurück
}
void test_buffer_wraps() {
  ReadingBuffer<3> b{};
  for (int i = 1; i <= 5; i++) b.push(makeReading(i, 20, 50));
  EQ_(3, b.count);
  EQ_(3, b.at(0).at);
  b.dropOldest(2);
  EQ_(5, b.at(0).at);
  b.dropOldest(9);
  EQ_(0, b.count);
}
void test_after_response() {
  YES(afterResponse(200) == After::DropSent);
  for (int c : {400, 413}) YES(afterResponse(c) == After::DiscardAll);
  for (int c : {-1, 0, 201, 302, 401, 404, 429, 500, 503}) YES(afterResponse(c) == After::Keep);
}
void test_image() {
  eq("https://h.test/api/epaper.png?token=ab&battery=80", imageUrl("https://h.test", "ab", 80));
  eq("https://h.test/api/epaper.png?token=ab", imageUrl("https://h.test", "ab", -1));
  uint8_t a[] = {1, 2, 3}, b[] = {1, 2, 4};
  YES(fingerprint(a, 3) != fingerprint(b, 3));
  YES(fingerprint(a, 0) != 0);
}

// ── Akku
void test_battery() {
  EQ_(0, batteryPercent(3.0f));
  EQ_(0, batteryPercent(NAN));
  EQ_(60, batteryPercent(3.80f));
  EQ_(75, batteryPercent(3.88f));
  EQ_(100, batteryPercent(4.3f));
  for (float v = 3.0f, last = 0; v < 4.3f; v += 0.01f) { YES(batteryPercent(v) >= last); last = batteryPercent(v); }
  NO(batteryPlausible(0.2f)); NO(batteryPlausible(NAN)); YES(batteryPlausible(3.7f));
  NO(batteryTooLow(3.36f, false)); YES(batteryTooLow(3.34f, false));
  YES(batteryTooLow(3.45f, true)); NO(batteryTooLow(3.51f, true));
}

// ── Start
void test_start() {
  for (Reset r : {Reset::Timer, Reset::Key, Reset::PowerOn, Reset::Software}) {
    YES(decideStart(r, true, false, false) == Start::Run);
    YES(decideStart(r, false, false, false) == Start::Setup);
    YES(decideStart(r, true, true, false) == Start::Setup);
  }
  YES(decideStart(Reset::Crash, true, false, false) == Start::SleepShort);
  YES(decideStart(Reset::Crash, false, false, false) == Start::SleepForever);
  // Auf Bewährung nie in die Einrichtung: Dort käme keine Meldung zustande
  YES(decideStart(Reset::Software, true, true, true) == Start::Run);
  YES(decideStart(Reset::Software, false, true, true) == Start::SleepForever);
}

// ── Tasten
void test_keys_short() {
  Keys k(5000);
  YES(k.update(1000, false, false) == Keys::Event::None);
  YES(k.update(1020, true, false) == Keys::Event::None);
  YES(k.update(1200, false, false) == Keys::Event::Short);
  YES(k.update(2000, false, true) == Keys::Event::None);
  YES(k.update(2100, false, false) == Keys::Event::Short);
  k.update(3000, true, false);
  YES(k.update(3010, false, false) == Keys::Event::None);  // Prellen
}
void test_keys_hold() {
  Keys k(5000);
  k.update(1000, true, false);
  YES(k.update(5999, true, false) == Keys::Event::None);
  YES(k.update(6000, true, false) == Keys::Event::GreenHeld);
  YES(k.update(9000, true, false) == Keys::Event::None);   // nur einmal
  YES(k.update(9100, false, false) == Keys::Event::None);  // Loslassen ist kein kurzer Druck
  k.update(20000, false, true);
  YES(k.update(30000, false, true) == Keys::Event::None);  // weiß gehalten öffnet nichts
}
void test_keys_after_wake() {
  Keys k(5000);
  k.wokenByGreen();
  YES(k.update(400, true, false) == Keys::Event::None);
  YES(k.update(5000, true, false) == Keys::Event::GreenHeld);  // zählt ab dem Aufwachen
  Keys s(5000);
  s.wokenByGreen();
  YES(s.update(400, false, false) == Keys::Event::None);  // hat schon geladen
  s.update(1000, true, false);
  YES(s.update(1100, false, false) == Keys::Event::Short);  // der nächste Druck zählt
}

// ── Sitzung
using Step = Session::Step;
void test_session_normal() {
  Session s(1000, false, true);
  YES(s.step(1000) == Step::Fetch);
  s.fetched(5000);
  s.paired(true, 6000);
  YES(s.step(6000) == Step::Sleep);
}
void test_session_waits_for_code() {
  Session s(0, true, false);
  s.fetched(5000);
  s.paired(false, 6000);
  YES(s.step(19999) == Step::Wait);
  YES(s.step(20000) == Step::Fetch);
  s.fetched(20000);
  YES(s.step(ATTEND_MS - 1) == Step::Fetch);
  YES(s.step(ATTEND_MS) == Step::Sleep);
  // Haushalt kommt: gleich danach noch zweimal, dann schlafen
  Session j(0, true, false);
  j.fetched(5000);
  j.paired(false, 6000);
  j.fetched(20000);
  j.paired(true, 30000);
  YES(j.step(30000 + FOLLOW_1_MS - 1) == Step::Wait);
  YES(j.step(30000 + FOLLOW_1_MS) == Step::Fetch);
  j.fetched(30000 + FOLLOW_1_MS + 100);
  j.paired(true, 30000 + FOLLOW_1_MS + 200);  // stößt nicht von vorn an
  YES(j.step(30000 + FOLLOW_2_MS - 1) == Step::Wait);
  YES(j.step(30000 + FOLLOW_2_MS) == Step::Fetch);
  j.fetched(30000 + FOLLOW_2_MS);
  YES(j.step(30000 + FOLLOW_2_MS) == Step::Sleep);
}
void test_session_unattended() {  // Code steht seit Tagen da, niemand ist da: Akku sparen
  Session s(0, false, false);
  s.fetched(5000);
  YES(s.step(5001) == Step::Sleep);
  s.pressed(6000);
  YES(s.step(6000) == Step::Fetch);
  s.fetched(7000);
  YES(s.step(22000) == Step::Fetch);
}
void test_session_removed() {  // aus dem Haushalt entfernt, während es wach ist
  Session s(0, true, true);
  s.fetched(1000);
  s.paired(false, 2000);
  YES(s.waitingForHousehold());
  YES(s.step(16000) == Step::Fetch);
}
void test_no_connection() {
  NO(showNoConnection(3)); YES(showNoConnection(4));
  // Nach Fehlern zählt der Wunsch des Servers nicht
  EQ_(900, sleepSeconds(1, 3600, 0)); EQ_(900, sleepSeconds(3, 7200, 0)); EQ_(3600, sleepSeconds(4, 900, 0));
}
void test_sleep_from_server() {
  EQ_(900, parseSleep("900")); EQ_(3300, parseSleep("3300")); EQ_(7200, parseSleep("7200"));
  for (const char* v : {(const char*)nullptr, "", "0", "899", "7201", "-900", "+900", " 900", "900 ", "3600.5", "1e3", "0x384", "abc", "99999", "4294968196"})
    EQ_(900, parseSleep(v));
  // Nachts zieht das Panel die Zeit seit dem Bild ab: um 5:00:00 geholt, 40 s gezeichnet, um 6:00 wach
  EQ_(3560, sleepSeconds(0, 3600, 40));
  EQ_(900, sleepSeconds(0, 900, 40));     // am Tag wie bisher
  EQ_(900, sleepSeconds(0, 920, 40));
  EQ_(900, sleepSeconds(0, 3600, 5000));  // lange wach geblieben
}

// ── Einrichtung, wie beim Sparrow
void test_phase_names() {
  eq("waiting", phaseName(Phase::Waiting));
  eq("wifi_failed", phaseName(Phase::WifiFailed));
  eq("server_unreachable", phaseName(Phase::ServerUnreachable));
}
void test_setup_success() {
  SetupAttempt a(45000);
  NO(a.connected(10));  // ohne WLAN-Daten zählt nichts
  YES(a.phase() == Phase::Waiting);
  a.credentials(1000);
  YES(a.phase() == Phase::Connecting);
  NO(a.expired(46000));
  YES(a.connected(20000));
  YES(a.phase() == Phase::Checking);
  NO(a.expired(90000));  // die Frist gilt nur fürs Verbinden
  YES(a.checked(Phase::NoInternet, 25000));
  YES(a.checked(Phase::Online, 35000));
  YES(a.phase() == Phase::Online);
  NO(a.checked(Phase::NoInternet, 45000));  // online bleibt online
}
void test_setup_rejected_then_again() {
  SetupAttempt a(45000);
  a.credentials(0);
  YES(a.rejected(true, 5000));
  YES(a.phase() == Phase::WrongPassword);
  NO(a.expired(60000));
  a.credentials(60000);  // neues Passwort
  YES(a.rejected(false, 62000));
  YES(a.phase() == Phase::NetworkNotFound);
}
void test_setup_wifi_failed_is_final() {
  SetupAttempt a(45000);
  a.credentials(1000);
  NO(a.expired(46000));
  YES(a.expired(46001));
  YES(a.phase() == Phase::WifiFailed);
  NO(a.expired(50000));  // nur einmal abbrechen
  // Späte Meldungen desselben Versuchs: nichts speichern, nichts ändern
  NO(a.connected(50000));
  NO(a.rejected(true, 50000));
  NO(a.checked(Phase::Online, 51000));
  YES(a.phase() == Phase::WifiFailed);
  // Erst neue WLAN-Daten beginnen einen neuen Versuch
  a.credentials(60000);
  YES(a.phase() == Phase::Connecting);
  YES(a.connected(61000));
}
void test_setup_save_failed() {
  SetupAttempt a(45000);
  a.credentials(0);
  YES(a.connected(3000));
  a.saveFailed(3001);
  YES(a.phase() == Phase::WifiFailed);
  NO(a.checked(Phase::Online, 4000));
}


int main() {
  RUN(test_name_and_secret);
  RUN(test_info);
  RUN(test_reading_limits);
  RUN(test_report);
  RUN(test_buffer_wraps);
  RUN(test_after_response);
  RUN(test_image);
  RUN(test_battery);
  RUN(test_start);
  RUN(test_keys_short);
  RUN(test_keys_hold);
  RUN(test_keys_after_wake);
  RUN(test_session_normal);
  RUN(test_session_waits_for_code);
  RUN(test_session_unattended);
  RUN(test_session_removed);
  RUN(test_no_connection);
  RUN(test_sleep_from_server);
  RUN(test_phase_names);
  RUN(test_setup_success);
  RUN(test_setup_rejected_then_again);
  RUN(test_setup_wifi_failed_is_final);
  RUN(test_setup_save_failed);
}
