// Alle Entscheidungen des Sparrows ohne Hardware, deshalb am Mac testbar (pio test -e native).
#pragma once
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace core {

// ── Identität ──────────────────────────────────────────────────────────────
std::string toHex(const uint8_t* bytes, size_t n);
// UUID Version 4 aus 16 Zufallsbytes, klein geschrieben
std::string uuidFromRandom(const uint8_t (&rnd)[16]);
// "Sparrow A3F2" aus den letzten zwei Bytes der MAC
std::string shortName(const uint8_t (&mac)[6]);

// ── Messungen und Puffer ───────────────────────────────────────────────────
// 10 Byte je Messung, weil der RTC-Speicher insgesamt nur 8 KB hat
struct __attribute__((packed)) Reading {
  uint32_t at;        // Sekunden auf der Uhr des Geräts
  int16_t temp;       // 0,01 °C
  uint16_t humidity;  // 0,01 %
  uint16_t pressure;  // 0,1 hPa
};
constexpr int16_t NO_TEMP = INT16_MIN;
constexpr uint16_t NO_VALUE = UINT16_MAX;

// Werte außerhalb der Grenzen der Schnittstelle (auch NaN) gelten als fehlend
Reading makeReading(uint32_t at, float temp, float humidity, float pressure);
bool hasValues(const Reading& r);

// Ringpuffer ohne Konstruktor: liegt im RTC-Speicher und überlebt den Tiefschlaf.
// Voll heißt: Die älteste Messung fällt heraus.
template <size_t N>
struct ReadingBuffer {
  uint16_t head;
  uint16_t count;
  Reading items[N];

  void push(const Reading& r) {
    items[(head + count) % N] = r;
    if (count < N) count++;
    else head = (head + 1) % N;
  }
  const Reading& at(size_t i) const { return items[(head + i) % N]; }
  void dropOldest(size_t n) {
    if (n > count) n = count;
    head = (head + n) % N;
    count -= n;
  }
  void clear() { head = count = 0; }
};

// ── Meldung ────────────────────────────────────────────────────────────────
constexpr uint32_t MAX_AGE_S = 7 * 24 * 3600;
constexpr size_t MAX_PER_REPORT = 300;

struct Status {
  bool hasBattery = false;
  float batteryV = 0;
  int batteryPct = 0;
  int rssi = 0;
  const char* firmware = "";
  const char* hw = "";
};

std::string statusJson(const Status& s);
void appendReading(std::string& out, const Reading& r, uint32_t now);
uint32_t ageOf(const Reading& r, uint32_t now);

// Meldung mit den ältesten höchstens 300 Messungen; included = wie viele.
// ota: fertiges JSON für das gleichnamige Feld oder leer
template <size_t N>
std::string buildReport(const Status& s, const ReadingBuffer<N>& buf, uint32_t now, size_t& included,
                        const std::string& ota = "") {
  included = buf.count < MAX_PER_REPORT ? buf.count : MAX_PER_REPORT;
  std::string out;
  out.reserve(260 + included * 80);
  out += "{\"status\":" + statusJson(s);
  if (!ota.empty()) out += ",\"ota\":" + ota;
  out += ",\"measurements\":[";
  for (size_t i = 0; i < included; i++) {
    if (i) out += ',';
    appendReading(out, buf.at(i), now);
  }
  out += "]}";
  return out;
}

// Was mit dem Puffer geschieht. code <= 0: keine Antwort.
enum class After { DropSent, DiscardAll, Keep };
After afterResponse(int code);

// ── WLAN ───────────────────────────────────────────────────────────────────
// failures: Fehlversuche in Folge, ob ohne WLAN oder ohne Antwort vom Server.
// Bei längerem Ausfall nur noch jedes sechste Aufwachen, sonst leert die Suche den Akku
bool shouldTryWifi(uint16_t failures);
// So lange auf die Verbindung warten. Die ersten Wiederholungen und Router, die zuletzt langsam
// waren, bekommen fast so viel Zeit wie in der Einrichtung.
uint32_t wifiWaitMs(uint16_t failures, bool slowRouter);
constexpr uint32_t WIFI_WAIT_MS = 12 * 1000, WIFI_WAIT_LONG_MS = 40 * 1000;

// Ein Zugangspunkt aus der Suche. Derselbe WLAN-Name kommt oft mehrfach vor (Repeater, Mesh).
struct Ap {
  uint8_t bssid[6];
  int32_t channel;
  int32_t rssi;
};
// Der stärkste, aber nicht avoid (6 Byte oder nullptr): Über den kam zuletzt nichts durch. Gibt es
// nur den, dann doch. -1: keiner gefunden.
int pickAp(const std::vector<Ap>& found, const uint8_t* avoid);

// ── Rückfall nach Abstürzen ────────────────────────────────────────────────
// Die Bewährung endet mit der ersten angenommenen Meldung. Stürzt die neue Firmware erst danach
// immer wieder ab oder hängt, käme sonst nie wieder ein Update an. Liegt in Speicher, den weder
// Absturz noch Tiefschlaf löscht, nach Strom an steht dort Zufall.
struct CrashGuard {
  uint32_t magic;
  uint32_t firmware;    // versionId der Firmware, für die gezählt wird
  uint32_t serverTime;  // Serverzeit der letzten angenommenen Meldung, 0 = unbekannt
  uint16_t failures;    // Abstürze und Notbremsen seit dem letzten guten Durchgang
  uint16_t inverse;     // ~failures, erkennt Zufall
};
constexpr uint16_t MAX_FAILURES = 5;
uint32_t versionId(const std::string& version);
void guardStart(CrashGuard& g, uint32_t firmware, bool crashed);  // einmal je Start
void guardFailed(CrashGuard& g);
void guardGood(CrashGuard& g);  // angenommene Meldung und danach bis zum Schlafen gekommen
bool guardExhausted(const CrashGuard& g);

// ── Akku ───────────────────────────────────────────────────────────────────
int batteryPercent(float volts);
// Pin-Spannung ohne und mit internem Pulldown: Ein offener Pin fällt mit Pulldown auf 0
bool dividerPresent(int plainMv, int pulledMv);
bool batteryTooLow(float volts, bool wasLow);

// ── Start ──────────────────────────────────────────────────────────────────
enum class Reset { Sleep, Button, Software, Crash };
enum class Start { Measure, Setup, SleepShort, SleepForever };
// ready: WLAN-Daten und Identität sind gespeichert
// cablePlugged: das Ladekabel wurde neu eingesteckt, siehe cableBoot
// trial: neue Firmware auf Bewährung. Sie meldet als Erstes, eine Einrichtung endete im Rückfall.
Start decideStart(Reset reset, bool ready, bool cablePlugged, bool setupRequested, bool trial = false);

// ── Ladekabel ──────────────────────────────────────────────────────────────
// Kontakte prellen beim Stecken: Ein Pegel gilt erst, wenn er so lange unverändert war.
class Debounce {
 public:
  Debounce(uint32_t startMs, bool level, uint32_t stableMs) : since_(startMs), stable_(stableMs), level_(level) {}
  // true: seit stableMs unverändert
  bool update(uint32_t nowMs, bool level) {
    if (level != level_) {
      level_ = level;
      since_ = nowMs;
    }
    return nowMs - since_ >= stable_;
  }

 private:
  uint32_t since_, stable_;
  bool level_;
};

// Nur das Einstecken zählt, nicht das steckende Kabel. Liegt in Speicher, den Neustart, Absturz und
// Tiefschlaf nicht löschen, nach Strom an steht dort Zufall.
struct CableMemory {
  uint32_t magic;
  uint8_t armed;      // 1: seit dem letzten Einstecken war das Kabel weg
  uint8_t idleWakes;  // Wecken über D2 in Folge, ohne dass sich etwas geändert hat
};
constexpr uint8_t MAX_IDLE_WAKES = 3;
// Einmal je Start mit dem entprellten Pegel. true: neu eingesteckt, gilt damit als erledigt.
// pinWake: D2 hat aus dem Tiefschlaf geweckt
bool cableBoot(CableMemory& m, bool present, bool pinWake);
// Vor jedem Tiefschlaf: Worauf soll D2 wecken? Ohne Kabel auf HIGH (Einstecken), mit erledigtem
// Kabel auf LOW (Abziehen, sonst wachte er sofort wieder auf). Wurde es im Wachen eingesteckt,
// auf HIGH: Er wacht gleich auf und öffnet die Einrichtung. Off: D2 meldet Unsinn.
enum class CableWake { Off, High, Low };
CableWake cableSleep(CableMemory& m, bool present);
// Schlafdauer in Sekunden, 0 = ohne Wecker. Mit Kabel oder ohne Wecken über D2 zur Sicherheit
// trotzdem mit Wecker, sonst bliebe ein verpasstes Abziehen für immer unbemerkt.
uint32_t sleepSeconds(uint32_t wanted, bool present, CableWake wake, uint32_t fallback);

// ── Einrichtung ────────────────────────────────────────────────────────────
// Zustände für hans-status, Namen wie im Protokoll (docs/SPARROW-EINRICHTUNG.md)
enum class Phase { Waiting, Connecting, WrongPassword, NetworkNotFound, WifiFailed, Checking, Online, NoInternet, ServerUnreachable };
const char* phaseName(Phase p);

// Internetprüfung ohne TLS: Der Server leitet http:// auf dieselbe Adresse mit https:// um. Eine
// Anmeldeseite (Hotel, Gast-WLAN) antwortet selbst oder leitet woandershin. base: "https://…" ohne Pfad
bool redirectsToServer(int code, const std::string& location, const std::string& base);

// Ein WLAN-Versuch während der Einrichtung. Entscheidet, welche Meldung von Espressifs
// Provisioning-Manager noch zählt: Nach Ablauf der Frist ist wifi_failed endgültig, spätere
// Erfolgs- oder Fehlermeldungen desselben Versuchs ändern nichts mehr. Erst neue WLAN-Daten
// beginnen einen neuen Versuch. Nicht threadsicher, der Aufrufer sperrt.
class SetupAttempt {
 public:
  explicit SetupAttempt(uint32_t connectLimitMs) : limit_(connectLimitMs) {}
  Phase phase() const { return phase_; }

  // Neue WLAN-Daten: neuer Versuch, gleich aus welchem Zustand
  void credentials(uint32_t now);
  // WLAN steht. true: zählt, jetzt speichern und das Internet prüfen (Zustand checking)
  bool connected(uint32_t now);
  // Verbindung abgelehnt. true: zählt, der Manager darf für einen neuen Versuch zurückgesetzt werden
  bool rejected(bool wrongPassword, uint32_t now);
  // true genau einmal, wenn die Frist abgelaufen ist: Verbindungsversuch jetzt abbrechen
  bool expired(uint32_t now);
  // Speichern nach connected() ist fehlgeschlagen
  void saveFailed(uint32_t now);
  // Ergebnis der Internetprüfung, zählt nur nach einem gezählten connected()
  bool checked(Phase result, uint32_t now);

 private:
  void set(Phase p, uint32_t now) { phase_ = p; since_ = now; }
  uint32_t limit_;
  Phase phase_ = Phase::Waiting;
  uint32_t since_ = 0;
};

}  // namespace core
