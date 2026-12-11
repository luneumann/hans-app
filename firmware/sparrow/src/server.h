#pragma once
#include <string>

#include "store.h"

// HTTP-Status oder -1 ohne Antwort
int postReport(const Identity& id, const std::string& body);

// Erreichbarkeit für die Einrichtung, ohne Meldung
enum class Reach { Online, NoInternet, ServerUnreachable };
Reach checkServer();
