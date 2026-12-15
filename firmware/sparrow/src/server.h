#pragma once
#include <functional>
#include <string>

#include "store.h"

// HTTP-Status oder -1 ohne Antwort. reply: Text der Antwort, leer wenn sie zu lang ist.
int postReport(const Identity& id, const std::string& body, std::string& reply);

// Lädt genau size Bytes, stückweise an sink. Ohne Geräteschlüssel: Die Adresse kommt vom Server.
// false bei jedem Fehler, sink == false oder wenn millis() die Frist erreicht.
bool download(const std::string& url, uint32_t size, uint32_t deadlineMs,
              const std::function<bool(const uint8_t*, size_t)>& sink);

// Erreichbarkeit für die Einrichtung, ohne Meldung
enum class Reach { Online, NoInternet, ServerUnreachable };
Reach checkServer();
