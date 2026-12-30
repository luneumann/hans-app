"""PlatformIO-Vorstufe: legt die Server-Adresse der Firmware als Header im Build-Ordner ab.

Das ist die feste Geräteadresse von Hans (docs/UMZUG-HORST.md), nicht die von Supabase.
Zum Ausprobieren ersetzt die Umgebungsvariable HANS_DEVICE_URL den Wert.
"""
import os
import re
from pathlib import Path

Import("env")  # noqa: F821

url = (os.environ.get("HANS_DEVICE_URL") or "https://hans-sparrows.liminalbloomlabs.com").rstrip("/")
if not re.fullmatch(r"https://[A-Za-z0-9.-]+", url):
    print("\nFEHLER: HANS_DEVICE_URL ist keine https-Adresse ohne Pfad.\n")
    env.Exit(1)  # noqa: F821

out = Path(env.subst("$BUILD_DIR")) / "generated"  # noqa: F821
out.mkdir(parents=True, exist_ok=True)
header = out / "server_url.h"
text = f'#pragma once\n#define SERVER_URL "{url}"\n'
if not header.exists() or header.read_text() != text:
    header.write_text(text)
env.Append(CPPPATH=[str(out)])  # noqa: F821
