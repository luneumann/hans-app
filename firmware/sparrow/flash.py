"""Baut und flasht den angesteckten Sparrow. Aufruf über flash.sh."""
import re
import subprocess
import sys
import time

import serial
from serial.tools import list_ports

# USB-Kennungen des XIAO ESP32-C3. Andere ESP32 (z. B. im E-Paper-Panel) tragen teils dieselbe:
# esptool bricht dann ab, weil es kein ESP32-C3 ist.
USB_IDS = {(0x303A, 0x1001), (0x2886, 0x0046)}
WAIT_S = 120


def fail(text):
    print(f"\n{text}", file=sys.stderr)
    sys.exit(1)


def short_name(mac):
    a = mac.upper().split(":")
    return f"Sparrow {a[4]}{a[5]}"


def mac_from(upload_output):
    m = re.search(r"^\s*(?:BASE )?MAC:\s*((?:[0-9a-f]{2}:){5}[0-9a-f]{2})\s*$", upload_output, re.I | re.M)
    return m.group(1) if m else None


def find_ports():
    return [p.device for p in list_ports.comports() if (p.vid, p.pid) in USB_IDS]


def wait_for_port():
    ports = find_ports()
    if not ports:
        print("Warte auf den Sparrow: per USB anstecken und einmal kurz RESET drücken.")
        print("Hilft das nicht: BOOT halten, RESET drücken, BOOT loslassen.")
        end = time.time() + WAIT_S
        while not ports and time.time() < end:
            time.sleep(0.2)
            ports = find_ports()
    if not ports:
        fail("Kein Sparrow gefunden.")
    if len(ports) > 1:
        fail("Mehrere Geräte angesteckt, bitte nur einen Sparrow:\n  " + "\n  ".join(ports))
    return ports[0]


def says_hello(port, name, seconds=25):
    """Wartet, bis die neue Firmware ihren Namen meldet."""
    end = time.time() + seconds
    while time.time() < end:
        try:
            with serial.Serial(port, 115200, timeout=1) as s:
                while time.time() < end:
                    if f"HANS {name}" in s.readline().decode("utf-8", "replace"):
                        return True
        except (OSError, serial.SerialException):
            time.sleep(0.3)  # der Port verschwindet beim Neustart kurz
    return False


def main():
    print("Baue ...", flush=True)
    build = subprocess.run(["pio", "run"], capture_output=True, text=True)
    if build.returncode:
        fail(build.stdout + build.stderr + "\nBauen fehlgeschlagen.")

    port = wait_for_port()
    print(f"Flashe {port} ...", flush=True)
    up = subprocess.run(["pio", "run", "-t", "nobuild", "-t", "upload", "--upload-port", port],
                        capture_output=True, text=True)
    if up.returncode:
        fail(up.stdout + up.stderr + "\nFlashen fehlgeschlagen.")

    mac = mac_from(up.stdout)
    if not mac:
        fail(up.stdout + "\nGeflasht, aber die Kennung war nicht zu lesen. Bitte noch einmal starten.")
    name = short_name(mac)
    ok = says_hello(port, name)
    print(f"\n  ┌{'─' * (len(name) + 4)}┐\n  │  {name}  │\n  └{'─' * (len(name) + 4)}┘\n")
    if not ok:
        fail("Geflasht, aber der Sparrow hat sich nicht gemeldet. Einmal RESET drücken und noch einmal starten.")
    print("Fertig. Diesen Namen auf die Quick-Start-Karte für die Box schreiben.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
