#!/bin/sh
# Einen Sparrow flashen: anstecken, ./flash.sh, fertig. Für jeden Sparrow gleich.
# ./flash.sh --neu-einrichten flasht nicht, sondern löscht nur das WLAN: Die Einrichtung öffnet sich wieder.
cd "$(dirname "$0")" || exit 1
command -v pio >/dev/null || { echo "PlatformIO fehlt: brew install platformio"; exit 1; }
# Das Python von PlatformIO bringt pyserial mit
PY=$(pio system info --json-output | sed -nE 's/.*"python_exe": *\{[^}]*"value": *"([^"]+)".*/\1/p')
exec "${PY:-python3}" flash.py "$@"
