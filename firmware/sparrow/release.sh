#!/bin/sh
# Ein Firmware-Release hochladen oder freigeben. Ablauf: README.md, Format: docs/UPDATES.md
#   ./release.sh --trocken       bauen und prüfen, nichts signieren, nichts hochladen
#   ./release.sh                 bauen, mit Touch ID signieren, hochladen: gilt für Lukis Geräte
#   ./release.sh stable 1.1.0    diese Version für alle freigeben (auch mit --trocken)
cd "$(dirname "$0")" || exit 1
command -v pio >/dev/null || { echo "PlatformIO fehlt: brew install platformio"; exit 1; }
exec python3 release.py "$@"
