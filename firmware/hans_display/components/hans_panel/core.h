// Alle Entscheidungen des Panels ohne Hardware, deshalb am Mac testbar (test/test.sh).
// Teile stammen aus firmware/sparrow/lib/core/core.h, damit beide Geräte gleich sprechen.
#pragma once
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <string>

namespace core {

// ── Identität ──────────────────────────────────────────────────────────────
std::string toHex(const uint8_t* bytes, size_t n);
// "Panel A3F2" aus den letzten zwei Bytes der MAC
std::string shortName(const uint8_t (&mac)[6]);

// ── Messungen und Puffer ───────────────────────────────────────────────────
struct __attribute__((packed)) Reading {
  uint32_t at;        // Sekunden auf der Uhr des Geräts
  int16_t temp;       // 0,01 °C
  uint16_t humidity;  // 0,01 %
};
constexpr int16_t NO_TEMP = INT16_MIN;
constexpr uint16_t NO_VALUE = UINT16_MAX;

// Werte außerhalb der Grenzen der Schnittstelle (auch NaN) gelten als fehlend
Reading makeReading(uint32_t at, float temp, float humidity);
bool hasValues(const Reading& r);

// Ringpuffer ohne Konstruktor: liegt im RTC-Speicher und überlebt den Tiefschlaf.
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

// ota: fertiges JSON für das gleichnamige Feld oder leer
template <size_t N>
std::string buildReport(const Status& s, const ReadingBuffer<N>& buf, uint32_t now, const std::string& ota = "") {
  static_assert(N <= 300, "der Server nimmt höchstens 300 Messungen je Meldung");
  std::string out = "{\"status\":" + statusJson(s);
  if (!ota.empty()) out += ",\"ota\":" + ota;
  out += ",\"measurements\":[";
  for (size_t i = 0; i < buf.count; i++) {
    if (i) out += ',';
    appendReading(out, buf.at(i), now);
  }
  return out + "]}";
}

// Was mit dem Puffer geschieht. code <= 0: keine Antwort.
enum class After { DropSent, DiscardAll, Keep };
After afterResponse(int code);

// Adresse des Bildes. Enthält den Schlüssel: nie ins Log.
std::string imageUrl(const std::string& base, const std::string& secret, int batteryPct);

// Prüfsumme eines Bildes: Gleiches Bild heißt nicht neu zeichnen
uint32_t fingerprint(const uint8_t* data, size_t n);

// ── Akku ───────────────────────────────────────────────────────────────────
int batteryPercent(float volts);
bool batteryPlausible(float volts);
bool batteryTooLow(float volts, bool wasLow);

// ── Start ──────────────────────────────────────────────────────────────────
enum class Reset { Timer, Key, PowerOn, Software, Crash };
enum class Start { Run, Setup, SleepShort, SleepForever };
// ready: WLAN-Daten sind gespeichert. trial: neue Firmware auf Bewährung, sie meldet als Erstes.
Start decideStart(Reset reset, bool ready, bool setupRequested, bool trial);

// ── Tasten ─────────────────────────────────────────────────────────────────
// Kurzer Druck auf eine beliebige Taste: neu laden. Grüne Taste gehalten: Einrichtung.
class Keys {
 public:
  enum class Event { None, Short, GreenHeld };
  explicit Keys(uint32_t holdMs) : hold_(holdMs) {}
  // Das Panel ist von einer Taste aufgewacht: Der Druck läuft schon, sein kurzes Ende zählt nicht
  // noch einmal, denn geladen wird ohnehin
  void wokenByGreen() { greenDown_ = true; greenSince_ = 0; quiet_ = true; }
  Event update(uint32_t nowMs, bool green, bool white);

 private:
  static constexpr uint32_t DEBOUNCE_MS = 30;
  uint32_t hold_;
  bool greenDown_ = false, whiteDown_ = false, held_ = false, quiet_ = false;
  uint32_t greenSince_ = 0, whiteSince_ = 0;
};

// ── Sitzung: wie lange wach bleiben und wann das Bild neu holen ────────────
constexpr uint32_t POLL_MS = 15 * 1000;            // Nachfragen, solange kein Haushalt da ist
constexpr uint32_t ATTEND_MS = 15 * 60 * 1000;     // so lange nach Einrichtung oder Tastendruck
constexpr uint32_t FOLLOW_1_MS = 2 * 60 * 1000;    // nach der Zuordnung noch zweimal, damit Layout
constexpr uint32_t FOLLOW_2_MS = 5 * 60 * 1000;    // und Räume aus der App ankommen

class Session {
 public:
  enum class Step { Fetch, Wait, Sleep };
  // attended: Jemand steht davor (Einrichtung eben fertig, Strom an oder Taste)
  // wasPaired: Stand der letzten Antwort des Servers, vor dem ersten Kontakt false
  Session(uint32_t nowMs, bool attended, bool wasPaired) : start_(nowMs), attended_(attended), paired_(wasPaired) {}
  Step step(uint32_t nowMs) const;
  void fetched(uint32_t nowMs);
  // Antwort des Servers: gehört das Panel zu einem Haushalt?
  void paired(bool yes, uint32_t nowMs);
  // Taste gedrückt, während das Panel wach ist
  void pressed(uint32_t nowMs);
  bool waitingForHousehold() const { return !paired_; }

 private:
  uint32_t start_;
  bool attended_;
  bool paired_, fetched_ = false, joined_ = false;
  uint32_t last_ = 0, joinedAt_ = 0;
  int follows_ = 0;
};

// ── Ohne Server ────────────────────────────────────────────────────────────
constexpr uint16_t FAILURES_UNTIL_NOTICE = 4;
bool showNoConnection(uint16_t failures);
// Wunsch des Servers aus der Kopfzeile x-hans-sleep. Nur ganze Zahlen von 15 Minuten bis
// 2 Stunden gelten, sonst (auch ohne Kopfzeile) 15 Minuten.
constexpr uint32_t SLEEP_MIN_S = 900, SLEEP_MAX_S = 7200;
uint32_t parseSleep(const char* value);
// Nach Fehlern zählt der Server nicht. sinceS: Zeit seit dem Bild, nachts soll der Schlaf zu der
// vom Server gemeinten Uhrzeit enden und nicht um Zeichnen und Nachfragen später.
uint32_t sleepSeconds(uint16_t failures, uint32_t serverS, uint32_t sinceS);

// ── Einrichtung ────────────────────────────────────────────────────────────
// Zustände für hans-status, Namen wie im Protokoll (docs/PANEL-EINRICHTUNG.md)
enum class Phase { Waiting, Connecting, WrongPassword, NetworkNotFound, WifiFailed, Checking, Online, NoInternet, ServerUnreachable };
const char* phaseName(Phase p);

// Ein WLAN-Versuch während der Einrichtung, wie beim Sparrow: Nach Ablauf der Frist ist
// wifi_failed endgültig, spätere Meldungen desselben Versuchs ändern nichts mehr. Erst neue
// WLAN-Daten beginnen einen neuen Versuch. Nicht threadsicher, der Aufrufer sperrt.
class SetupAttempt {
 public:
  explicit SetupAttempt(uint32_t connectLimitMs) : limit_(connectLimitMs) {}
  Phase phase() const { return phase_; }
  void credentials(uint32_t now);
  // WLAN steht. true: zählt, jetzt speichern und das Internet prüfen (Zustand checking)
  bool connected(uint32_t now);
  // Verbindung abgelehnt. true: zählt, der Manager darf für einen neuen Versuch zurückgesetzt werden
  bool rejected(bool wrongPassword, uint32_t now);
  // true genau einmal, wenn die Frist abgelaufen ist: Verbindungsversuch jetzt abbrechen
  bool expired(uint32_t now);
  void saveFailed(uint32_t now);
  bool checked(Phase result, uint32_t now);

 private:
  void set(Phase p, uint32_t now) { phase_ = p; since_ = now; }
  uint32_t limit_;
  Phase phase_ = Phase::Waiting;
  uint32_t since_ = 0;
};

std::string infoJson(const std::string& name, const char* firmware, const char* hw, bool paired);

}  // namespace core
