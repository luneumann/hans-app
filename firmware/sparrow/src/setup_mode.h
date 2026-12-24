#pragma once
// Einrichtung über Bluetooth, Protokoll in docs/SPARROW-EINRICHTUNG.md. Kehrt nie zurück:
// endet mit Neustart (WLAN gespeichert) oder Tiefschlaf bis zum nächsten Einstecken.
[[noreturn]] void runSetup();
// Hat der Neustart eben eine neue Einrichtung verlangt? Löscht den Wunsch.
bool takeSetupRequest();
