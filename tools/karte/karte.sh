#!/bin/sh
# Quick-Start-Karte für einen Sparrow als A6-PDF. Beispiel: tools/karte/karte.sh "Sparrow A3F2"
exec uv run --quiet --script "$(dirname "$0")/karte.py" "$@"
