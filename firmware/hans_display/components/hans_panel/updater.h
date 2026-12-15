// Neue Firmware laden, prüfen, umschalten, bestätigen. Entschieden wird in update.h.
#pragma once
#include <esp_partition.h>

#include "update.h"

namespace hans {

// Läuft ein neues Image, das noch nicht als gut markiert ist?
bool onTrial();
bool markGood();
// Zurück auf das alte Image, startet neu. Kehrt nur zurück, wenn es keines gibt.
void rollBack();
// Größe des freien Slots, 0 wenn es keinen gibt
uint32_t freeSlotSize();
// Lädt in den freien Slot und prüft Größe, sha256, Image und Version. nullptr bei jedem Fehler.
// Umgeschaltet ist danach noch nicht.
const esp_partition_t* fetchFirmware(const core::Offer& o, uint32_t deadlineMs);
bool activate(const esp_partition_t* slot);

}  // namespace hans
