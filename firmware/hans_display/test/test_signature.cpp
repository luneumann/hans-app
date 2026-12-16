// Prüft signature.cpp und planUpdate mit dem mbedtls aus ESP-IDF und einer echten Signatur.
// Aufruf: test_signature <Ordner mit pub.pem und offer.txt> <keys.ts>. Den Ordner füllt test.sh.
#include <fstream>
#include <regex>
#include <sstream>
#include <vector>

#include "../components/hans_panel/keys.h"
#include "../components/hans_panel/signature.h"
#include "../components/hans_panel/update.h"
#include "check.h"

using namespace core;

static std::string readFile(const std::string& path) {
  std::ifstream f(path, std::ios::binary);
  std::stringstream s;
  s << f.rdbuf();
  return s.str();
}

static bool accepted(const ServerReply& r, const Verify& v) {
  Situation s;
  s.running = "2.0.0"; s.hw = "E1002"; s.hasBattery = true; s.volts = 4.0f; s.slotSize = 0x400000;
  return planUpdate(r, {}, s, v).step == UpdateStep::Load;
}

int main(int argc, char** argv) {
  YES(argc == 3);
  const std::string dir = argv[1], pem = readFile(dir + "/pub.pem");
  ServerReply r = parseReply(readFile(dir + "/reply.json"));
  YES(r.hasOffer);
  Verify test = [&](const std::string& t, const std::string& der) { return hans::signedBy(pem.c_str(), pem.size() + 1, t, der); };

  YES(accepted(r, test));
  printf("ok  echte Signatur angenommen\n");
  NO(accepted(r, hans::verifySignature));
  printf("ok  fremder Schlüssel abgelehnt\n");
  auto changed = [&](void (*f)(Offer&)) { ServerReply t = r; f(t.offer); return accepted(t, test); };
  NO(changed([](Offer& o) { o.version = "2.1.1"; }));
  NO(changed([](Offer& o) { o.size++; }));
  NO(changed([](Offer& o) { o.sha256[5] = o.sha256[5] == 'f' ? 'e' : 'f'; }));
  NO(changed([](Offer& o) { o.sig.clear(); }));
  std::string der, text = signedText(r.offer);
  YES(decodeBase64(r.offer.sig, der));
  YES(test(text, der));
  NO(test("hans-sparrow-fw" + text.substr(text.find('\n')), der));
  printf("ok  jede Änderung am Angebot abgelehnt\n");
  for (size_t i = 0; i < der.size(); i++) {
    std::string bad = der;
    bad[i] ^= 1;
    NO(test(text, bad));
    NO(test(text, der.substr(0, i)));
  }
  NO(test(text, ""));
  printf("ok  beschädigte Signatur abgelehnt\n");

  // Die eingebauten Schlüssel sind wörtlich die des Servers, und mbedtls kann sie lesen
  std::string ts = readFile(argv[2]);
  std::regex one("-----BEGIN PUBLIC KEY-----[^-]+-----END PUBLIC KEY-----");
  std::vector<std::string> keys(std::sregex_token_iterator(ts.begin(), ts.end(), one), {});
  SAME(size_t(2), keys.size());
  SAME(std::string(KEY_MAIN), keys[0] + "\n");
  SAME(std::string(KEY_BACKUP), keys[1] + "\n");
  for (const std::string& k : {std::string(KEY_MAIN), std::string(KEY_BACKUP)}) YES(hans::readableKey(k.c_str(), k.size() + 1));
  printf("ok  Schlüssel wie auf dem Server\n");
}
