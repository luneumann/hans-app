#!/bin/sh
# Einen Sparrow flashen: anstecken, ./flash.sh, fertig. Für jeden Sparrow gleich.
cd "$(dirname "$0")" || exit 1
command -v pio >/dev/null || { echo "PlatformIO fehlt: brew install platformio"; exit 1; }
# Das Python von PlatformIO bringt pyserial mit
PY=$(pio system info --json-output | sed -nE 's/.*"python_exe": *\{[^}]*"value": *"([^"]+)".*/\1/p')
exec "${PY:-python3}" flash.py
