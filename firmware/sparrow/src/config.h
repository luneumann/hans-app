// Alle einstellbaren Werte. Gelten für jedes Gerät, nichts davon ist gerätespezifisch.
#pragma once
#include <driver/adc.h>
#include <driver/gpio.h>

#include "version.h"

constexpr uint32_t INTERVAL_S = 5 * 60;             // Messintervall
constexpr uint32_t LOW_BATTERY_SLEEP_S = 6 * 3600;  // Akku leer: so lange schlafen, ohne zu funken
constexpr uint32_t SETUP_WINDOW_S = 10 * 60;        // so lange ist die Einrichtung offen
constexpr uint32_t SETUP_CONNECT_S = 45;            // so lange darf der WLAN-Versuch dabei dauern
constexpr uint32_t HELLO_EVERY_MS = 500;            // nach Strom an oder RESET: Abstand der Zeilen für flash.sh
constexpr uint32_t HELLO_LINES = 6;                 // so viele, vor der Einrichtung
constexpr uint32_t CABLE_STABLE_MS = 50;            // Ladekabel: so lange unverändert, dann gilt der Pegel
constexpr uint32_t CABLE_LIMIT_MS = 1000;           // länger wird nicht entprellt
constexpr uint32_t SETUP_EXTRA_S = 5 * 60;          // einmalige Verlängerung, sobald WLAN-Daten ankommen
constexpr uint32_t SETUP_BRAKE_S = SETUP_WINDOW_S + SETUP_EXTRA_S + 2 * 60;  // Notbremse der Einrichtung
constexpr uint32_t SENSOR_LIMIT_MS = 5 * 1000;      // antwortet der Sensor so lange nicht: ohne ihn melden
constexpr uint16_t SENSOR_PAUSE = 11;               // danach so viele Aufwachen ohne Sensor, rund eine Stunde
constexpr uint32_t MAX_AWAKE_S = 100;               // Notbremse im Messbetrieb, WLAN-Suche kann 47 s dauern
constexpr uint32_t UPDATE_AWAKE_S = 180;            // Notbremse beim Laden eines Updates, ab Start
constexpr uint32_t TRIAL_S = 5 * 60;                // neue Firmware: so lange bis zur ersten angenommenen Meldung
constexpr uint32_t TRIAL_RETRY_S = 31;              // Abstand dabei, der Server nimmt höchstens alle 30 s eine an
constexpr size_t BUFFER_SIZE = 500;                 // Messungen ohne WLAN, bei 5 min rund 41 Stunden

// Akkumessung an D1 (GPIO3): A0 (GPIO2) ist ein Strapping-Pin, der Teiler könnte dort das
// Starten stören. A2 und A3 (GPIO4/5) sind frei, hängen aber an JTAG. GPIO3 hat keine Nebenrolle.
constexpr gpio_num_t BATTERY_PIN = GPIO_NUM_3;
constexpr adc1_channel_t BATTERY_CHANNEL = ADC1_CHANNEL_3;  // gehört zu BATTERY_PIN
constexpr float BATTERY_DIVIDER = 2.0f;                     // 2 × 220 kΩ

// Kabelerkennung an D2 (GPIO4): 5V → 5,1 kΩ → D2 → 10 kΩ → GND. GPIO0 bis 5 können aus dem
// Tiefschlaf wecken.
constexpr gpio_num_t CABLE_PIN = GPIO_NUM_4;
