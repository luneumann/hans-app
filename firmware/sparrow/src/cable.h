#pragma once
// Ladekabel an D2 und der einzige Weg in den Tiefschlaf. Entscheidungen in core (cableBoot).
#include <cstdint>

// Einmal je Start, vor cablePresent und deepSleep. true: neu eingesteckt
bool cableStart(bool pinWake);
// Entprellt. Ohne die zwei Widerstände immer false.
bool cablePresent();
// Am Ende der Einrichtung: Ein währenddessen eingestecktes Kabel öffnet sie nicht gleich wieder
void cableSeen();
// Schläft seconds, 0 = bis das Kabel eingesteckt wird
[[noreturn]] void deepSleep(uint32_t seconds);
