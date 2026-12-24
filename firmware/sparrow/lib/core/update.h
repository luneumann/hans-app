// Entscheidungen zu Firmware-Updates ohne Hardware. Verbindliches Format: docs/UPDATES.md.
#pragma once
#include <cstddef>
#include <cstdint>
#include <functional>
#include <string>

namespace core {

// ── Versionen ──────────────────────────────────────────────────────────────
// Ein bis vier Zahlen mit Punkten, wie hans.version_key auf dem Server
bool validVersion(const std::string& v);
// <0, 0 oder >0, Teil für Teil als Zahl: 1.10.0 > 1.9.0, 1.1 = 1.1.0. Beide müssen gültig sein.
int compareVersions(const std::string& a, const std::string& b);

// ── Angebot ────────────────────────────────────────────────────────────────
struct Offer {
  std::string version, hw, url, sha256, sig;
  uint32_t size = 0;
};
struct ServerReply {
  uint32_t time = 0;  // Uhr des Servers (Unix), 0 = fehlt
  bool hasOffer = false;
  Offer offer;
};
// Liest die Antwort von device. Unlesbares ergibt eine leere Antwort, nie ein halbes Angebot.
ServerReply parseReply(const std::string& body);

// Die fünf signierten Zeilen, kein Zeilenende am Schluss
std::string signedText(const Offer& o);
bool decodeBase64(const std::string& in, std::string& out);
bool safeUrl(const std::string& url);  // nur https, ohne Leer- und Steuerzeichen

// Version aus esp_app_desc_t am Anfang eines Images, leer wenn es keins ist
constexpr size_t IMAGE_HEAD = 80;
std::string imageVersion(const uint8_t* head, size_t n);

// ── Gedächtnis ─────────────────────────────────────────────────────────────
enum class OtaResult : uint8_t { None, Ok, RolledBack, DownloadFailed, BadSignature, LowBattery };
const char* otaResultName(OtaResult r);

// Loading und Switched werden vor dem jeweiligen Schritt gespeichert. Bricht er ab (Absturz, Strom
// weg, Notbremse), steht nach dem Neustart fest, woran es lag, und die Tagesfrist läuft schon.
enum class OtaStage : uint8_t { Idle, Loading, Switched, Report };

// Liegt als Block im Flash und wird auch von anderen Firmwareständen gelesen: nur mit neuer Nummer
// in `format` ändern.
struct OtaMemory {
  uint8_t format = 1;
  OtaStage stage = OtaStage::Idle;
  OtaResult result = OtaResult::None;
  uint8_t reserved = 0;
  uint32_t lastAttempt = 0;  // Serverzeit des letzten Versuchs
  uint32_t lastLow = 0;      // Serverzeit der letzten Meldung low_battery
  char version[40] = {};     // um diese Version geht es
};

// Nach jedem Start: Was ist aus dem letzten Versuch geworden? trial: Das laufende Image ist noch
// nicht als gut markiert. true: geändert, speichern.
bool otaAfterBoot(OtaMemory& m, const std::string& running, bool trial);
// Feld "ota" für die nächste Meldung, leer wenn es nichts zu melden gibt
std::string otaJson(const OtaMemory& m, bool trial);
// Die laufende, schon bestätigte Firmware stürzt immer wieder ab: vor dem Rückfall merken, damit die
// alte ihn meldet. serverTime: letzte bekannte Serverzeit, ab da läuft die Tagesfrist.
void otaCrashed(OtaMemory& m, const std::string& running, uint32_t serverTime);
// Der Server hat die Meldung angenommen. true: geändert, speichern.
bool otaDelivered(OtaMemory& m, bool wasTrial);

// ── Annahme ────────────────────────────────────────────────────────────────
constexpr float UPDATE_MIN_VOLTS = 3.80f;
constexpr uint32_t UPDATE_RETRY_S = 24 * 3600;

struct Situation {
  std::string running, hw;
  bool hasBattery = false;  // false: kein Teiler erkannt. Geladen wird trotzdem, siehe planUpdate
  float volts = 0;
  size_t buffered = 0;      // noch nicht gemeldete Messungen: Der Neustart würde sie löschen
  uint32_t slotSize = 0;
};
enum class UpdateStep { Nothing, Refuse, Load };
struct UpdatePlan {
  UpdateStep step;
  OtaResult result;  // nur bei Refuse
  const char* why;
};
// verify(Text, DER-Signatur) gegen Haupt- und Ersatzschlüssel
using Verify = std::function<bool(const std::string& text, const std::string& der)>;
UpdatePlan planUpdate(const ServerReply& r, const OtaMemory& m, const Situation& s, const Verify& verify);

// Einträge ins Gedächtnis, danach jeweils speichern
void otaNote(OtaMemory& m, const UpdatePlan& plan, const ServerReply& r);  // vor dem Laden bzw. beim Ablehnen
void otaSwitching(OtaMemory& m);                                           // direkt vor dem Umschalten
void otaFailed(OtaMemory& m);                                              // Laden oder Prüfen misslungen

// ── Bewährung ──────────────────────────────────────────────────────────────
// Ein neues Image bleibt wach, bis eine Meldung HTTP 200 bekommt. Klappt das nicht in der Frist,
// fällt es auf das alte zurück.
class Trial {
 public:
  enum class Step { Report, Wait, Good, RollBack };
  Trial(uint32_t startMs, uint32_t limitMs, uint32_t retryMs) : start_(startMs), limit_(limitMs), retry_(retryMs) {}
  Step step(uint32_t nowMs) const;
  void answered(int code, uint32_t nowMs);

 private:
  uint32_t start_, limit_, retry_, last_ = 0;
  bool tried_ = false, good_ = false;
};

}  // namespace core
