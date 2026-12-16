"""Baut und flasht den angesteckten Sparrow. Aufruf über flash.sh."""
import re
import subprocess
import sys
import time

import serial
from serial.tools import list_ports

from image import build, checked_image, fail

# USB-Kennungen des XIAO ESP32-C3. Andere ESP32 (z. B. im E-Paper-Panel) tragen teils dieselbe:
# esptool bricht dann ab, weil es kein ESP32-C3 ist.
USB_IDS = {(0x303A, 0x1001), (0x2886, 0x0046)}
WAIT_S = 120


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


def started(port, name, seconds=45):
    """Liest mit, bis der Sparrow bereit ist. Ergebnis: Fehlertext oder None, wenn alles läuft."""
    end, seen = time.time() + seconds, False
    while time.time() < end:
        try:
            with serial.Serial(port, 115200, timeout=1) as s:
                while time.time() < end:
                    line = s.readline().decode("utf-8", "replace").strip()
                    seen = seen or f"HANS {name}" in line
                    # Einrichtung offen, oder schon eingerichtet und misst
                    if seen and ("einrichtungsbereit" in line or "Bluetooth offen" in line or "[BME280]" in line):
                        return None
                    if "nicht lesbar" in line or "startet nicht" in line:
                        return f"Geflasht, aber der Sparrow meldet einen Fehler:\n  {line}"
        except (OSError, serial.SerialException):
            time.sleep(0.3)  # der Port verschwindet beim Neustart kurz
    return ("Geflasht, aber der Sparrow wurde nicht bereit." if seen else
            "Geflasht, aber der Sparrow hat sich nicht gemeldet.") + " Einmal neu einstecken und noch einmal starten."

def main():
    build()
    checked_image()  # ohne die echten Schlüssel bekäme dieser Sparrow nie ein Update

    port = wait_for_port()
    print(f"Flashe {port} ...", flush=True)
    # Nicht mit "-t nobuild": Dann schreibt PlatformIO nur das Programm. Ein fabrikneues Board behält
    # seine Partitionen und hat keinen Platz für die Geräte-ID.
    up = subprocess.run(["pio", "run", "-t", "upload", "--upload-port", port], capture_output=True, text=True)
    if up.returncode:
        fail(up.stdout + up.stderr + "\nFlashen fehlgeschlagen.")
    missing = [a for a in ("0x00000000", "0x00008000", "0x0000e000", "0x00010000") if f"at {a} in" not in up.stdout]
    if missing:
        fail(up.stdout + f"\nUnvollständig geflasht, es fehlt: {', '.join(missing)}")

    mac = mac_from(up.stdout)
    if not mac:
        fail(up.stdout + "\nGeflasht, aber die Kennung war nicht zu lesen. Bitte noch einmal starten.")
    name = short_name(mac)
    problem = started(port, name)
    print(f"\n  ┌{'─' * (len(name) + 4)}┐\n  │  {name}  │\n  └{'─' * (len(name) + 4)}┘\n")
    if problem:
        fail(problem)
    print("Fertig. Quick-Start-Karte für die Box erzeugen, der Befehl gilt ab der Repo-Wurzel:\n")
    print(f'tools/karte/karte.sh "{name}"')


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
