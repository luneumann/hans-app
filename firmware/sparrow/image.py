"""Gemeinsam für flash.py und release.py: Version, Schlüssel und Grenzen eines gebauten Images."""
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
BUILD = HERE / ".pio" / "build" / "sparrow"
IMAGE = BUILD / "firmware.bin"
SERVER_KEYS = HERE.parent.parent / "supabase" / "functions" / "release" / "keys.ts"
LOCAL_KEYS = Path.home() / ".config" / "luki-signing"  # nur haupt.pem und ersatz.pem, beide öffentlich
MAX_SIZE = 0x1E0000  # ein App-Slot, partitions.csv
PEM = re.compile(r"-----BEGIN PUBLIC KEY-----\n[^-]+\n-----END PUBLIC KEY-----")


def fail(text):
    print(f"\n{text}", file=sys.stderr)
    sys.exit(1)


def build():
    print("Baue ...", flush=True)
    done = subprocess.run(["pio", "run"], cwd=HERE, capture_output=True, text=True)
    if done.returncode:
        fail(done.stdout + done.stderr + "\nBauen fehlgeschlagen.")


def source(name):
    """Ein #define aus src/version.h."""
    m = re.search(rf'^#define {name} "([^"]+)"', (HERE / "src" / "version.h").read_text(), re.M)
    return m.group(1) if m else fail(f"{name} fehlt in src/version.h.")


def app_version(image):
    """Version aus esp_app_desc_t, wie Server und Sparrow sie lesen. None: kein Image."""
    if len(image) < 80 or image[0] != 0xE9 or image[32:36] != bytes.fromhex("3254cdab"):
        return None
    return image[48:80].split(b"\0")[0].decode("ascii", "replace")


def public_keys():
    """Die zwei echten Schlüssel: wie auf dem Server und, falls vorhanden, wie auf diesem Mac."""
    keys = PEM.findall(SERVER_KEYS.read_text())
    if len(keys) != 2 or keys[0] == keys[1]:
        fail(f"In {SERVER_KEYS} stehen nicht genau zwei Schlüssel.")
    for name, key in zip(("haupt.pem", "ersatz.pem"), keys):
        local = LOCAL_KEYS / name
        if local.is_file() and local.read_text().strip() != key:
            fail(f"{name} auf diesem Mac ist ein anderer Schlüssel als in supabase/functions/release/keys.ts.\n"
                 "Nichts geflasht, nichts signiert.")
    return keys


def checked_image():
    """Liest das gebaute Image und lehnt es ab, wenn es nicht auf einen Sparrow gehört."""
    image = IMAGE.read_bytes()
    version = source("FIRMWARE_VERSION")
    if len(image) > MAX_SIZE:
        fail(f"Das Image ist zu groß: {len(image)} von höchstens {MAX_SIZE} Bytes.")
    if app_version(image) != version:
        fail(f"Im Image steht Version {app_version(image)}, erwartet ist {version} (src/app_desc.c).")
    for name, key in zip(("Hauptschlüssel", "Ersatzschlüssel"), public_keys()):
        if key.encode() not in image:
            fail(f"Im Image fehlt der echte {name} (lib/core/keys.h). Ein Sparrow damit bekäme nie ein Update.")
    return image
