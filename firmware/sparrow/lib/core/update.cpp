#include "update.h"

#include <cstring>

namespace core {

// ── Versionen ──────────────────────────────────────────────────────────────
namespace {
bool parseVersion(const std::string& v, uint32_t (&parts)[4]) {
  for (uint32_t& p : parts) p = 0;
  int part = 0, digits = 0;
  for (char c : v) {
    if (c >= '0' && c <= '9') {
      if (++digits > 9) return false;
      parts[part] = parts[part] * 10 + (c - '0');
    } else if (c == '.' && digits && part < 3) {
      part++;
      digits = 0;
    } else {
      return false;
    }
  }
  return digits > 0;
}
}  // namespace

bool validVersion(const std::string& v) {
  uint32_t p[4];
  return parseVersion(v, p);
}

int compareVersions(const std::string& a, const std::string& b) {
  uint32_t x[4], y[4];
  parseVersion(a, x);
  parseVersion(b, y);
  for (int i = 0; i < 4; i++)
    if (x[i] != y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

// ── Antwort lesen ──────────────────────────────────────────────────────────
namespace {
// Kleiner, strenger JSON-Leser: nur, was die Antwort von device braucht, alles andere überspringt er
class JsonReader {
 public:
  explicit JsonReader(const std::string& s) : p_(s.data()), end_(s.data() + s.size()) {}

  bool atEnd() { space(); return p_ == end_; }
  bool isObject() { space(); return p_ < end_ && *p_ == '{'; }

  // Ruft field(Name) für jedes Feld auf. field liest den Wert oder gibt false zurück.
  template <typename F>
  bool object(F field) {
    if (!take('{')) return false;
    if (take('}')) return true;
    do {
      std::string name;
      if (!string(name) || !take(':') || !field(name)) return false;
    } while (take(','));
    return take('}');
  }

  bool string(std::string& out) {
    out.clear();
    if (!take('"')) return false;
    while (p_ < end_) {
      unsigned char c = *p_++;
      if (c == '"') return true;
      if (c < 0x20) return false;
      if (c != '\\') { out += (char)c; continue; }
      if (p_ == end_) return false;
      c = *p_++;
      switch (c) {
        case '"': case '\\': case '/': out += (char)c; break;
        case 'b': out += '\b'; break;
        case 'f': out += '\f'; break;
        case 'n': out += '\n'; break;
        case 'r': out += '\r'; break;
        case 't': out += '\t'; break;
        case 'u': {
          unsigned code = 0;
          for (int i = 0; i < 4; i++) {
            if (p_ == end_) return false;
            char h = *p_++;
            int d = h >= '0' && h <= '9' ? h - '0' : h >= 'a' && h <= 'f' ? h - 'a' + 10 : h >= 'A' && h <= 'F' ? h - 'A' + 10 : -1;
            if (d < 0) return false;
            code = code * 16 + d;
          }
          out += code < 0x80 ? (char)code : '\x7f';  // kein gültiges Feld enthält Umlaute, 0x7f fällt überall durch
          break;
        }
        default: return false;
      }
    }
    return false;
  }

  // Ganze Zahl ohne Vorzeichen bis 32 Bit
  bool integer(uint32_t& out) {
    space();
    uint64_t v = 0;
    const char* from = p_;
    while (p_ < end_ && *p_ >= '0' && *p_ <= '9') {
      v = v * 10 + (*p_++ - '0');
      if (v > UINT32_MAX) return false;
    }
    if (p_ == from || (p_ < end_ && (*p_ == '.' || *p_ == 'e' || *p_ == 'E'))) return false;
    out = (uint32_t)v;
    return true;
  }

  bool skip(int depth = 0) {
    space();
    if (p_ == end_ || depth > 8) return false;
    std::string ignored;
    switch (*p_) {
      case '"': return string(ignored);
      case '{': return object([&](const std::string&) { return skip(depth + 1); });
      case '[':
        p_++;
        if (take(']')) return true;
        do {
          if (!skip(depth + 1)) return false;
        } while (take(','));
        return take(']');
      default: {
        const char* from = p_;
        while (p_ < end_ && (isWord(*p_) || *p_ == '+' || *p_ == '-' || *p_ == '.')) p_++;
        return p_ > from;
      }
    }
  }

 private:
  static bool isWord(char c) { return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'); }
  void space() { while (p_ < end_ && (*p_ == ' ' || *p_ == '\n' || *p_ == '\r' || *p_ == '\t')) p_++; }
  bool take(char c) {
    space();
    if (p_ == end_ || *p_ != c) return false;
    p_++;
    return true;
  }
  const char *p_, *end_;
};

bool validHw(const std::string& s) {
  if (s.empty() || s.size() > 20) return false;
  for (char c : s)
    if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '.' || c == '_' || c == '-'))
      return false;
  return true;
}

bool validSha256(const std::string& s) {
  if (s.size() != 64) return false;
  for (char c : s)
    if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
  return true;
}
}  // namespace

ServerReply parseReply(const std::string& body) {
  ServerReply r;
  JsonReader j(body);
  bool ok = j.object([&](const std::string& name) {
    if (name == "time") return j.integer(r.time);
    if (name != "update" || !j.isObject()) return j.skip();
    r.hasOffer = true;
    r.offer = Offer{};
    return j.object([&](const std::string& field) {
      Offer& o = r.offer;
      if (field == "version") return j.string(o.version);
      if (field == "hw") return j.string(o.hw);
      if (field == "url") return j.string(o.url);
      if (field == "sha256") return j.string(o.sha256);
      if (field == "sig") return j.string(o.sig);
      if (field == "size") return j.integer(o.size);
      return j.skip();
    });
  });
  return ok && j.atEnd() ? r : ServerReply{};
}

std::string signedText(const Offer& o) {
  return "hans-sparrow-fw\n" + o.version + "\n" + o.hw + "\n" + std::to_string(o.size) + "\n" + o.sha256;
}

bool decodeBase64(const std::string& in, std::string& out) {
  out.clear();
  if (in.empty() || in.size() % 4) return false;
  size_t pad = in[in.size() - 1] != '=' ? 0 : in[in.size() - 2] != '=' ? 1 : 2;
  uint32_t bits = 0;
  for (size_t i = 0; i < in.size(); i++) {
    char c = in[i];
    int v = c >= 'A' && c <= 'Z' ? c - 'A' : c >= 'a' && c <= 'z' ? c - 'a' + 26 : c >= '0' && c <= '9' ? c - '0' + 52
          : c == '+' ? 62 : c == '/' ? 63 : c == '=' && i >= in.size() - pad ? 0 : -1;
    if (v < 0) return false;
    bits = bits << 6 | v;
    if (i % 4 == 3) {
      out += (char)(bits >> 16);
      out += (char)(bits >> 8);
      out += (char)bits;
      bits = 0;
    }
  }
  out.resize(out.size() - pad);
  return true;
}

bool safeUrl(const std::string& url) {
  if (url.size() < 12 || url.size() > 2000 || url.compare(0, 8, "https://") != 0) return false;
  for (unsigned char c : url)
    if (c <= 0x20 || c >= 0x7f || c == '"' || c == '\\' || c == '<' || c == '>') return false;
  return true;
}

std::string imageVersion(const uint8_t* b, size_t n) {
  // 24 Byte Image-Kopf, 8 Byte Segment-Kopf, dann esp_app_desc_t: Kennung, 12 Byte, Version (32)
  static const uint8_t magic[4] = {0x32, 0x54, 0xcd, 0xab};
  if (n < IMAGE_HEAD || b[0] != 0xe9 || memcmp(b + 32, magic, 4) != 0) return "";
  const char* v = (const char*)b + 48;
  return std::string(v, strnlen(v, 32));
}

// ── Gedächtnis ─────────────────────────────────────────────────────────────
const char* otaResultName(OtaResult r) {
  switch (r) {
    case OtaResult::Ok: return "ok";
    case OtaResult::RolledBack: return "rolled_back";
    case OtaResult::DownloadFailed: return "download_failed";
    case OtaResult::BadSignature: return "bad_signature";
    case OtaResult::LowBattery: return "low_battery";
    case OtaResult::None: break;
  }
  return "";
}

bool otaAfterBoot(OtaMemory& m, const std::string& running, bool trial) {
  if (m.stage == OtaStage::Loading) {
    otaFailed(m);
    return true;
  }
  if (m.stage != OtaStage::Switched) return false;
  m.version[sizeof m.version - 1] = 0;
  if (validVersion(m.version) && compareVersions(m.version, running) == 0) {
    if (trial) return false;  // "ok" zählt erst, wenn der Server es hat
    m = OtaMemory{};          // schon gut markiert, also ist auch die Meldung angekommen
  } else {
    m.stage = OtaStage::Report;
    m.result = OtaResult::RolledBack;
  }
  return true;
}

std::string otaJson(const OtaMemory& m, bool trial) {
  OtaResult r = m.stage == OtaStage::Report ? m.result
              : m.stage == OtaStage::Switched && trial ? OtaResult::Ok : OtaResult::None;
  if (r == OtaResult::None || !validVersion(m.version)) return "";
  return std::string("{\"version\":\"") + m.version + "\",\"result\":\"" + otaResultName(r) + "\"}";
}

void otaCrashed(OtaMemory& m, const std::string& running, uint32_t serverTime) {
  m.stage = OtaStage::Report;
  m.result = OtaResult::RolledBack;
  m.lastAttempt = serverTime;
  memset(m.version, 0, sizeof m.version);
  memcpy(m.version, running.data(), running.size() < sizeof m.version ? running.size() : sizeof m.version - 1);
}

bool otaDelivered(OtaMemory& m, bool wasTrial) {
  if (wasTrial && m.stage == OtaStage::Switched) {
    m = OtaMemory{};
    return true;
  }
  if (m.stage != OtaStage::Report) return false;
  m.stage = OtaStage::Idle;  // die Tagesfrist bleibt stehen
  m.result = OtaResult::None;
  return true;
}

// ── Annahme ────────────────────────────────────────────────────────────────
namespace {
// Nach Serverzeit, weil die eigene Uhr einen Neustart nicht sicher übersteht. Liegt der letzte
// Zeitpunkt weit in der Zukunft, war die Serverzeit damals falsch: dann gilt er nicht.
bool withinDay(uint32_t last, uint32_t now) {
  if (!last) return false;
  return (now >= last ? now - last : last - now) < UPDATE_RETRY_S;
}
}  // namespace

UpdatePlan planUpdate(const ServerReply& r, const OtaMemory& m, const Situation& s, const Verify& verify) {
  auto nothing = [](const char* why) { return UpdatePlan{UpdateStep::Nothing, OtaResult::None, why}; };
  auto refuse = [](OtaResult res, const char* why) { return UpdatePlan{UpdateStep::Refuse, res, why}; };
  const Offer& o = r.offer;

  if (!r.hasOffer) return nothing("kein Angebot");
  if (!r.time) return nothing("Antwort ohne Uhrzeit");  // sonst gäbe es keine Tagesfrist
  if (!validVersion(o.version)) return nothing("Version unlesbar");
  if (withinDay(m.lastAttempt, r.time)) return nothing("letzter Versuch keinen Tag her");
  if (s.buffered) return nothing("erst die gepufferten Messungen melden");

  std::string der;
  // Die Felder vor dem Zusammensetzen prüfen: Ein Zeilenumbruch darin würde die Zeilen verschieben
  if (!validHw(o.hw) || !validSha256(o.sha256) || !o.size || !decodeBase64(o.sig, der) || !verify(signedText(o), der))
    return refuse(OtaResult::BadSignature, "Signatur ungültig");
  if (o.hw != s.hw) return nothing("andere Hardware-Revision");
  if (compareVersions(o.version, s.running) <= 0) return nothing("nicht neuer");
  // Ohne Messwert trotzdem laden: Eine schlechte Lötstelle am Teiler darf Updates nicht für immer
  // sperren. Geht dabei der Strom aus, startet weiter die alte Firmware, und die Tagesfrist läuft.
  if (s.hasBattery && !(s.volts >= UPDATE_MIN_VOLTS)) {
    if (withinDay(m.lastLow, r.time)) return nothing("Akku zu leer, schon gemeldet");
    return refuse(OtaResult::LowBattery, "Akku zu leer");
  }
  if (o.size > s.slotSize) return refuse(OtaResult::DownloadFailed, "zu groß");
  if (!safeUrl(o.url)) return refuse(OtaResult::DownloadFailed, "Adresse nicht erlaubt");
  return {UpdateStep::Load, OtaResult::None, "laden"};
}

void otaNote(OtaMemory& m, const UpdatePlan& plan, const ServerReply& r) {
  if (plan.step == UpdateStep::Nothing) return;
  // Zu wenig Akku ist kein Versuch: Sobald geladen ist, darf es sofort losgehen
  (plan.result == OtaResult::LowBattery ? m.lastLow : m.lastAttempt) = r.time;
  m.stage = plan.step == UpdateStep::Load ? OtaStage::Loading : OtaStage::Report;
  m.result = plan.result;
  memset(m.version, 0, sizeof m.version);
  memcpy(m.version, r.offer.version.data(), r.offer.version.size());  // gültig heißt höchstens 39 Zeichen
}

void otaSwitching(OtaMemory& m) { m.stage = OtaStage::Switched; }

void otaFailed(OtaMemory& m) {
  m.stage = OtaStage::Report;
  m.result = OtaResult::DownloadFailed;
}

// ── Bewährung ──────────────────────────────────────────────────────────────
Trial::Step Trial::step(uint32_t now) const {
  if (good_) return Step::Good;
  if (now - start_ >= limit_) return Step::RollBack;
  if (tried_ && now - last_ < retry_) return Step::Wait;
  return Step::Report;
}

void Trial::answered(int code, uint32_t now) {
  good_ = good_ || code == 200;
  tried_ = true;
  last_ = now;
}

}  // namespace core
