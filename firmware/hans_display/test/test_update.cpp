// Angebot, Versionen, Gedächtnis und Bewährung. Entspricht den Tests des Sparrows
// (firmware/sparrow/test/test_core), damit sich beide Geräte gleich verhalten.
#include <cstring>

#include "../components/hans_panel/update.h"
#include "check.h"

using namespace core;
#define EQ_(want, got) SAME((long long)(want), (long long)(got))
static void eq(const char* want, const std::string& got) { SAME(std::string(want), got); }

// ── Updates
static const char* SHA = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
static const uint32_t NOW = 1797000000, DAY = 24 * 3600;

static ServerReply anOffer() {
  ServerReply r;
  r.time = NOW;
  r.hasOffer = true;
  r.offer.version = "1.2.0"; r.offer.hw = "E1002"; r.offer.url = "https://example.test/x.bin?token=a.b-c_d";
  r.offer.size = 1634567; r.offer.sha256 = SHA; r.offer.sig = "MEUCIQ==";
  return r;
}
static Situation aPanel() {
  Situation s;
  s.running = "1.1.0"; s.hw = "E1002"; s.hasBattery = true; s.volts = 3.95f; s.slotSize = 0x1E0000;
  return s;
}
static bool yes(const std::string&, const std::string&) { return true; }
static bool no(const std::string&, const std::string&) { return false; }
static bool isNothing(const UpdatePlan& p) { return p.step == UpdateStep::Nothing; }
static bool isLoad(const UpdatePlan& p) { return p.step == UpdateStep::Load; }
static bool isRefused(const UpdatePlan& p, OtaResult r) { return p.step == UpdateStep::Refuse && p.result == r; }

void test_versions() {
  for (const char* v : {"1", "1.1", "1.1.0", "1.2.3.4", "999999999.0"}) YES(validVersion(v));
  for (const char* v : {"", ".", "1.", ".1", "1..2", "1.2.3.4.5", "1.1a", "v1.1", "-1", "1 ", "1.1\n", "1234567890"})
    NO(validVersion(v));
  YES(compareVersions("1.10.0", "1.9.0") > 0);
  YES(compareVersions("1.9.9", "1.10") < 0);
  YES(compareVersions("1.1.0.1", "1.1") > 0);
  YES(compareVersions("999999999", "999999998.9") > 0);
  EQ_(0, compareVersions("1.1", "1.1.0"));
  EQ_(0, compareVersions("01.1", "1.1.0.0"));
}

void test_reply() {
  ServerReply r = parseReply("{\"ok\":true,\"paired\":true,\"saved\":2,\"time\":1797000000}");
  EQ_(NOW, r.time);
  NO(r.hasOffer);
  r = parseReply(" { \"ok\": true, \"neu\": [1, {\"a\": null}, \"\\u00fc\"], \"time\": 1797000000, \"update\": {\"version\": \"1.2.0\","
                 "\"hw\":\"E1002\",\"url\":\"https:\\/\\/a.test\\/b?t=1\\u0026u=2\",\"size\":1634567,\"sha256\":\"ab\",\"sig\":\"cd\",\"x\":-1.5e3}}\n");
  YES(r.hasOffer);
  EQ_(NOW, r.time);
  eq("1.2.0", r.offer.version); eq("E1002", r.offer.hw); eq("https://a.test/b?t=1&u=2", r.offer.url);
  eq("ab", r.offer.sha256); eq("cd", r.offer.sig);
  EQ_(1634567, r.offer.size);
  NO(parseReply("{\"time\":1,\"update\":null}").hasOffer);
}
void test_reply_paired() {  // fehlt das Feld oder ist es kein Wahrheitswert, bleibt der alte Stand
  SAME(1, parseReply("{\"ok\":true,\"paired\":true,\"time\":1}").paired);
  SAME(0, parseReply("{\"ok\":true,\"paired\":false}").paired);
  SAME(-1, parseReply("{\"ok\":true}").paired);
  SAME(-1, parseReply("{\"paired\":\"true\"}").paired);
}
void test_reply_broken() {
  const std::string good = "{\"time\":1797000000,\"update\":{\"version\":\"1.2.0\",\"size\":5}}";
  YES(parseReply(good).hasOffer);
  for (size_t n = 0; n < good.size(); n++) {  // an jeder Stelle abgeschnitten
    ServerReply r = parseReply(good.substr(0, n));
    YES(!r.hasOffer && r.time == 0);
  }
  for (const char* s : {"[]", "null", "{\"time\":1}x", "{\"time\":-1}", "{\"time\":4294967296}", "{\"time\":1.5}", "{\"time\":\"1\"}",
                        "{\"time\":1,\"update\":{\"size\":\"5\"}}", "{\"time\":1,\"update\":{\"version\":12}}", "{\"a\":\"\\x\"}"}) {
    ServerReply r = parseReply(s);
    YES(!r.hasOffer && r.time == 0);
  }
  EQ_(0, parseReply("{\"a\":" + std::string(5000, '[')).time);  // Tiefe begrenzt
}

void test_signed_text() {
  eq(std::string("hans-panel-fw\n1.2.0\nE1002\n1634567\n").append(SHA).c_str(), signedText(anOffer().offer));
}
void test_base64() {
  std::string out;
  YES(decodeBase64("TWFu", out)); eq("Man", out);
  YES(decodeBase64("TWE=", out)); eq("Ma", out);
  YES(decodeBase64("TQ==", out)); eq("M", out);
  YES(decodeBase64("+/+/", out));
  EQ_(0xfb, (uint8_t)out[0]);
  for (const char* s : {"", "TWF", "TW=u", "T===", "====", "TW-_", "TWF\n"}) NO(decodeBase64(s, out));
}
void test_url() {
  YES(safeUrl(anOffer().offer.url));
  for (const char* u : {"", "https://", "http://example.test/x", "HTTP://example.test", "ftp://example.test/", "//example.test/x",
                        " https://example.test", "https://example.test/a b", "https://example.test/\r\nX: y"})
    NO(safeUrl(u));
  NO(safeUrl("https://example.test/" + std::string(2000, 'a')));
}
void test_image_version() {
  uint8_t b[IMAGE_HEAD] = {0xe9};
  b[32] = 0x32; b[33] = 0x54; b[34] = 0xcd; b[35] = 0xab;
  memcpy(b + 48, "1.2.0", 5);
  eq("1.2.0", imageVersion(b, sizeof b));
  eq("", imageVersion(b, sizeof b - 1));
  memset(b + 48, '1', 32);  // ohne Null am Ende nicht weiterlesen
  EQ_(32, imageVersion(b, sizeof b).size());
  b[32] = 0;
  eq("", imageVersion(b, sizeof b));
}

void test_offer_accepted() {
  YES(isLoad(planUpdate(anOffer(), {}, aPanel(), yes)));
  Situation s = aPanel();
  s.volts = 1900 * 2.0f / 1000;  // genau 3,80 V, gerechnet wie im Gerät
  YES(isLoad(planUpdate(anOffer(), {}, s, yes)));
}
void test_offer_signature() {
  YES(isRefused(planUpdate(anOffer(), {}, aPanel(), no), OtaResult::BadSignature));
  // Unbrauchbare Felder scheitern, ohne dass überhaupt geprüft wird
  auto broken = [](void (*f)(Offer&)) {
    ServerReply r = anOffer();
    f(r.offer);
    return isRefused(planUpdate(r, {}, aPanel(), yes), OtaResult::BadSignature);
  };
  YES(broken([](Offer& o) { o.sig = "?"; }));
  YES(broken([](Offer& o) { o.sig = ""; }));
  YES(broken([](Offer& o) { o.hw = "E1002\n5"; }));
  YES(broken([](Offer& o) { o.hw = ""; }));
  YES(broken([](Offer& o) { o.sha256[0] = 'A'; }));
  YES(broken([](Offer& o) { o.sha256.pop_back(); }));
  YES(broken([](Offer& o) { o.size = 0; }));
}
void test_offer_ignored() {
  for (const char* v : {"1.1.0", "1.1", "1.0.9", "0.9", "", "1.2\n", "1.2.0-beta"}) {
    ServerReply r = anOffer();
    r.offer.version = v;
    YES(isNothing(planUpdate(r, {}, aPanel(), yes)));
  }
  ServerReply r = anOffer();
  r.offer.hw = "V3.0";
  YES(isNothing(planUpdate(r, {}, aPanel(), yes)));
  r = anOffer();
  r.time = 0;
  YES(isNothing(planUpdate(r, {}, aPanel(), yes)));
  r = anOffer();
  r.hasOffer = false;
  YES(isNothing(planUpdate(r, {}, aPanel(), yes)));
  Situation s = aPanel();
  s.buffered = 1;  // der Neustart würde sie löschen
  YES(isNothing(planUpdate(anOffer(), {}, s, yes)));
}
void test_offer_size_and_url() {
  ServerReply r = anOffer();
  r.offer.size = 0x1E0000;
  YES(isLoad(planUpdate(r, {}, aPanel(), yes)));
  r.offer.size++;
  YES(isRefused(planUpdate(r, {}, aPanel(), yes), OtaResult::DownloadFailed));
  r = anOffer();
  r.offer.url = "http://example.test/x.bin";
  YES(isRefused(planUpdate(r, {}, aPanel(), yes), OtaResult::DownloadFailed));
}
void test_offer_battery() {
  Situation s = aPanel();
  for (float v : {3.79f, 0.f, NAN}) {
    s.volts = v;
    YES(isRefused(planUpdate(anOffer(), {}, s, yes), OtaResult::LowBattery));
  }
  Situation noDivider = aPanel();
  noDivider.hasBattery = false;
  YES(isRefused(planUpdate(anOffer(), {}, noDivider, yes), OtaResult::LowBattery));

  // Nur einmal am Tag melden, aber sofort laden, sobald der Akku reicht
  OtaMemory m;
  s.volts = 3.70f;
  otaNote(m, planUpdate(anOffer(), m, s, yes), anOffer());
  eq("{\"version\":\"1.2.0\",\"result\":\"low_battery\"}", otaJson(m, false));
  YES(otaDelivered(m, false));
  ServerReply later = anOffer();
  later.time += 300;
  YES(isNothing(planUpdate(later, m, s, yes)));
  YES(isLoad(planUpdate(later, m, aPanel(), yes)));
  later.time = NOW + DAY;
  YES(isRefused(planUpdate(later, m, s, yes), OtaResult::LowBattery));
}

// Höchstens ein Versuch am Tag, auch wenn der Sparrow dabei abstürzt
void test_retry_once_a_day() {
  OtaMemory m;
  UpdatePlan p = planUpdate(anOffer(), m, aPanel(), yes);
  otaNote(m, p, anOffer());
  YES(m.stage == OtaStage::Loading);
  YES(otaAfterBoot(m, "1.1.0", false));  // mitten im Laden neu gestartet
  eq("{\"version\":\"1.2.0\",\"result\":\"download_failed\"}", otaJson(m, false));
  YES(otaDelivered(m, false));
  eq("", otaJson(m, false));
  NO(otaDelivered(m, false));
  NO(otaAfterBoot(m, "1.1.0", false));

  ServerReply r = anOffer();
  for (uint32_t t : {NOW, NOW + 300, NOW + DAY - 1, NOW - 5}) {
    r.time = t;
    YES(isNothing(planUpdate(r, m, aPanel(), yes)));
  }
  r.offer.version = "1.3.0";  // gilt für jede Version
  YES(isNothing(planUpdate(r, m, aPanel(), yes)));
  r.time = NOW + DAY;
  YES(isLoad(planUpdate(r, m, aPanel(), yes)));
  m.lastAttempt = NOW + 100 * DAY;  // einmal falsche Serverzeit darf Updates nicht für immer sperren
  YES(isLoad(planUpdate(r, m, aPanel(), yes)));
}
void test_bad_signature_once_a_day() {
  OtaMemory m;
  otaNote(m, planUpdate(anOffer(), m, aPanel(), no), anOffer());
  eq("{\"version\":\"1.2.0\",\"result\":\"bad_signature\"}", otaJson(m, false));
  YES(otaDelivered(m, false));
  YES(isNothing(planUpdate(anOffer(), m, aPanel(), yes)));
}

static OtaMemory switched() {
  OtaMemory m;
  otaNote(m, planUpdate(anOffer(), m, aPanel(), yes), anOffer());
  otaSwitching(m);
  return m;
}
void test_update_ok() {
  OtaMemory m = switched();
  NO(otaAfterBoot(m, "1.2.0", true));  // nichts speichern: "ok" gilt noch nicht
  YES(m.stage == OtaStage::Switched);
  eq("{\"version\":\"1.2.0\",\"result\":\"ok\"}", otaJson(m, true));
  YES(otaDelivered(m, true));
  eq("", otaJson(m, false));
  EQ_(0, m.lastAttempt);  // das nächste Release muss keinen Tag warten
  // Strom weg zwischen "gut markiert" und dem Löschen: nicht zweimal melden
  m = switched();
  YES(otaAfterBoot(m, "1.2.0", false));
  eq("", otaJson(m, false));
}
void test_rollback_is_reported() {
  OtaMemory m = switched();
  otaAfterBoot(m, "1.2.0", true);                    // neue Firmware startet, bekommt kein 200
  YES(otaAfterBoot(m, "1.1.0", false));  // die alte läuft wieder
  for (int i = 0; i < 2; i++) {                      // bleibt, bis der Server sie angenommen hat
    eq("{\"version\":\"1.2.0\",\"result\":\"rolled_back\"}", otaJson(m, false));
    NO(otaAfterBoot(m, "1.1.0", false));
  }
  YES(otaDelivered(m, false));
  eq("", otaJson(m, false));
  ServerReply r = anOffer();
  r.time += 600;
  YES(isNothing(planUpdate(r, m, aPanel(), yes)));
}
void test_memory_layout() {  // liest auch eine andere Firmware nach Update oder Rückfall
  EQ_(52, sizeof(OtaMemory));
  OtaMemory m;
  ServerReply r = anOffer();
  r.offer.version = "999999999.999999999.999999999.999999999";  // längste gültige Version
  otaNote(m, planUpdate(r, m, aPanel(), yes), r);
  eq(r.offer.version.c_str(), m.version);
}

void test_trial() {
  const uint32_t limit = 300000, retry = 31000;
  Trial t(0, limit, retry);
  YES(t.step(1000) == Trial::Step::Report);
  t.answered(429, 5000);  // die alte Firmware hat gerade erst gemeldet
  YES(t.step(35999) == Trial::Step::Wait);
  YES(t.step(36000) == Trial::Step::Report);
  t.answered(200, 37000);
  YES(t.step(37000) == Trial::Step::Good);

  for (int code : {-1, 0, 201, 302, 400, 401, 413, 429, 500}) {  // nur 200 zählt
    Trial f(0, limit, retry);
    uint32_t now = 0;
    int reports = 0;
    for (; f.step(now) != Trial::Step::RollBack; now += 1000) {
      YES(f.step(now) != Trial::Step::Good);
      if (f.step(now) == Trial::Step::Report) { reports++; f.answered(code, now); }
    }
    EQ_(limit, now);
    EQ_(10, reports);
  }
  Trial late(0, limit, retry);  // 200 kommt, während die Frist abläuft
  late.answered(200, limit + 5000);
  YES(late.step(limit + 5000) == Trial::Step::Good);
}


int main() {
  RUN(test_versions);
  RUN(test_reply);
  RUN(test_reply_paired);
  RUN(test_reply_broken);
  RUN(test_signed_text);
  RUN(test_base64);
  RUN(test_url);
  RUN(test_image_version);
  RUN(test_offer_accepted);
  RUN(test_offer_signature);
  RUN(test_offer_ignored);
  RUN(test_offer_size_and_url);
  RUN(test_offer_battery);
  RUN(test_retry_once_a_day);
  RUN(test_bad_signature_once_a_day);
  RUN(test_update_ok);
  RUN(test_rollback_is_reported);
  RUN(test_memory_layout);
  RUN(test_trial);
}
