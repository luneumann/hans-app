#!/bin/bash
# Tests der Panel-Logik am Mac. Braucht nur Xcodes Compiler und openssl; für die Signatur
# zusätzlich ESP-IDF, das ESPHome beim ersten Bauen selbst lädt.
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
C=../components/hans_panel
CXX="c++ -std=gnu++20 -Wall -Wextra -Werror -fsanitize=address,undefined -g"

$CXX test_core.cpp $C/core.cpp -o "$tmp/core" && "$tmp/core"
$CXX test_update.cpp $C/update.cpp -o "$tmp/update" && "$tmp/update"

idf=$(ls -d ~/Library/Caches/esphome/idf/frameworks/*/components/mbedtls/mbedtls 2>/dev/null | tail -1 || true)
if [ -z "$idf" ]; then
  echo "FEHLT: ESP-IDF. Erst einmal bauen (README), dann läuft auch der Signatur-Test." >&2
  exit 1
fi
openssl ecparam -name prime256v1 -genkey -noout -out "$tmp/key.pem"  # Wegwerfschlüssel
openssl ec -in "$tmp/key.pem" -pubout -out "$tmp/pub.pem" 2>/dev/null
sha=$(openssl rand -hex 32)
printf 'hans-panel-fw\n2.1.0\nE1002\n1234567\n%s' "$sha" > "$tmp/text"
sig=$(openssl dgst -sha256 -sign "$tmp/key.pem" "$tmp/text" | openssl base64 -A)
printf '{"ok":true,"paired":true,"time":1797000000,"update":{"version":"2.1.0","hw":"E1002","url":"https://a.test/b","size":1234567,"sha256":"%s","sig":"%s"}}' "$sha" "$sig" > "$tmp/reply.json"
mkdir "$tmp/o"
(cd "$tmp/o" && ls "$idf"/library/*.c | xargs -P 8 -n 12 cc -O1 -w -I"$idf/include" -c)
$CXX -I"$idf/include" test_signature.cpp $C/signature.cpp $C/update.cpp "$tmp"/o/*.o -o "$tmp/signature"
"$tmp/signature" "$tmp" ../../../supabase/functions/release/keys.ts
echo "Alle Tests grün"
