"""Baut und flasht den angesteckten Sparrow. Aufruf über flash.sh."""
import os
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
ESPTOOL = os.path.expanduser("~/.platformio/packages/tool-esptoolpy/esptool.py")
NVS = ("0x9000", "0x5000")  # WLAN und Update-Stand, siehe partitions.csv. Die Geräte-ID liegt in "ident".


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
        print("Warte auf den Sparrow. Ein schlafender Sparrow ist am USB unsichtbar.")
        print("Mit Akku: Akku abziehen, bis fünf zählen, anstecken, dann das USB-Kabel einstecken. Klappt es nicht, noch einmal.")
        print("Ohne Akku genügt Einstecken des USB-Kabels.")
        print("Nur für Entwickler, wenn die Tasten erreichbar sind: BOOT halten, RESET drücken, BOOT loslassen.", flush=True)
        end = time.time() + WAIT_S
        while not ports and time.time() < end:
            time.sleep(0.2)
            ports = find_ports()
    if not ports:
        fail("Kein Sparrow gefunden.")
    if len(ports) > 1:
        fail("Mehrere Geräte angesteckt, bitte nur einen Sparrow:\n  " + "\n  ".join(ports))
    return ports[0]


def stop_if_monitor_runs():
    """Ein offener Monitor verbindet sich von selbst neu und liest die Antworten des Sparrows weg."""
    if subprocess.run(["pgrep", "-f", "pio(run)? device monitor"], capture_output=True).returncode == 0:
        fail("In einem anderen Terminal läuft noch „pio device monitor“.\nDort mit Ctrl+C beenden, dann noch einmal starten.")


def started(port, name, seconds=45, setup_only=False):
    """Liest mit, bis der Sparrow bereit ist. Ergebnis: Fehlertext oder None, wenn alles läuft."""
    ready = ["einrichtungsbereit", "Bluetooth offen"]
    if not setup_only:
        ready.append("[BME280]")  # misst schon, etwa mit der alten Firmware auf Bewährung
    end, seen = time.time() + seconds, False
    while time.time() < end:
        try:
            with serial.Serial(port, 115200, timeout=1) as s:
                while time.time() < end:
                    line = s.readline().decode("utf-8", "replace").strip()
                    seen = seen or f"HANS {name}" in line
                    if seen and any(r in line for r in ready):
                        return None
                    if "nicht lesbar" in line or "startet nicht" in line:
                        return f"Der Sparrow meldet einen Fehler:\n  {line}"
        except (OSError, serial.SerialException):
            time.sleep(0.3)  # der Port verschwindet beim Neustart kurz
    return ("Der Sparrow wurde nicht bereit." if seen else
            "Der Sparrow hat sich nicht gemeldet.") + " Einmal neu einstecken und noch einmal starten."


def forget_wifi():
    """Löscht nur das WLAN. Programm und Geräte-ID bleiben, die Einrichtung öffnet sich ohne Tasten."""
    port = wait_for_port()
    print(f"Lösche das WLAN auf {port} ...", flush=True)
    r = subprocess.run([sys.executable, ESPTOOL, "--chip", "esp32c3", "--port", port, "--before", "default_reset",
                        "--after", "hard_reset", "erase_region", *NVS], capture_output=True, text=True)
    mac = mac_from(r.stdout)
    if r.returncode or not mac:
        fail(r.stdout + r.stderr + "\nLöschen fehlgeschlagen. Neu einstecken und noch einmal starten.")
    name = short_name(mac)
    problem = started(port, name, setup_only=True)
    if problem:
        fail(problem)
    print(f"\nFertig. {name} ist 10 Minuten lang in Hans unter „Sparrow hinzufügen“ zu finden.")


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
    print("Frisch geflasht ist die Einrichtung 10 Minuten lang offen, danach misst er mit dem gespeicherten WLAN.")
    print("Fertig. Quick-Start-Karte für die Box erzeugen, der Befehl gilt ab der Repo-Wurzel:\n")
    print(f'tools/karte/karte.sh "{name}"')


if __name__ == "__main__":
    if sys.argv[1:] not in ([], ["--neu-einrichten"]):
        fail("Aufruf: ./flash.sh oder ./flash.sh --neu-einrichten")
    stop_if_monitor_runs()
    try:
        forget_wifi() if sys.argv[1:] else main()
    except KeyboardInterrupt:
        sys.exit(130)
