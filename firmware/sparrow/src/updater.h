// Neue Firmware laden, prüfen, umschalten, bestätigen. Entschieden wird in core (update.h).
#pragma once
#include <esp_partition.h>

#include "update.h"

// Läuft ein neues Image, das noch nicht als gut markiert ist?
bool onTrial();
bool markGood();
// Zurück auf das alte Image, startet neu. Kehrt nur zurück, wenn es keines gibt.
void rollBack(const char* why);

// Gibt es ein älteres, startfähiges Image? Prüft es ganz, dauert also etwas.
bool canRollBack();

// Größe des freien Slots, 0 wenn es keinen gibt
uint32_t freeSlotSize();
// ECDSA P-256 über SHA-256 des Textes, gegen Haupt- und Ersatzschlüssel
bool verifySignature(const std::string& text, const std::string& der);
// Lädt in den freien Slot und prüft Größe, sha256, Image und Version. nullptr bei jedem Fehler.
// Umgeschaltet ist danach noch nicht.
const esp_partition_t* fetchImage(const core::Offer& o, uint32_t deadlineMs);
bool activate(const esp_partition_t* slot);
