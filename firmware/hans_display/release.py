"""Baut, signiert und veröffentlicht die Panel-Firmware. Aufruf über release.sh, Format:
docs/UPDATES.md. Übernommen von firmware/sparrow/release.py, Fehler bitte an beiden Stellen beheben."""
import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
CONFIG = HERE / "hans-display.yaml"
IMAGE = HERE / ".esphome" / "build" / "hans-panel" / "build" / "firmware.ota.bin"
SERVER_KEYS = HERE.parent.parent / "supabase" / "functions" / "release" / "keys.ts"
MAX_SIZE = 0x400000  # ein App-Slot, partitions.csv
ESP32_S3 = 9  # Chip-Kennung im Kopf des Images
PEM = re.compile(r"-----BEGIN PUBLIC KEY-----\n[^-]+\n-----END PUBLIC KEY-----")
SIGNING = Path(os.environ.get("LUKI_SIGNING_HOME", Path.home() / ".config" / "luki-signing"))
FIRST_LINE = "hans-panel-fw"
KIND = "display"

REASONS = {  # Feld "error" bei 422
    "size_mismatch": "Die Größe stimmt nicht, das Image kam unvollständig an. Noch einmal starten.",
    "sha256_mismatch": "Die Prüfsumme stimmt nicht, das Image kam verändert an. Noch einmal starten.",
    "version_mismatch": "Die Version im Image passt nicht zur angegebenen.",
    "bad_signature": "Der Server erkennt die Signatur nicht an. Stehen dort dieselben Schlüssel (release/keys.ts)?",
}


def fail(text):
    print(f"\n{text}", file=sys.stderr)
    sys.exit(1)


def build():
    tool = shutil.which("esphome") or Path.home() / ".esphome-venv" / "bin" / "esphome"
    if not Path(tool).is_file():
        fail("ESPHome fehlt. Installieren: README.md, „Bauen“.")
    print("Baue ... (beim ersten Mal rund 10 Minuten)", flush=True)
    done = subprocess.run([tool, "compile", CONFIG.name], cwd=HERE, capture_output=True, text=True)
    if done.returncode:
        fail((done.stdout + done.stderr)[-6000:] + "\nBauen fehlgeschlagen.")


def source(pattern, name):
    m = re.search(pattern, CONFIG.read_text(), re.M)
    return m.group(1) if m else fail(f"{name} fehlt in {CONFIG.name}.")


def version_and_hw():
    return (source(r'^    version: "([^"]+)"', "Die Version"), source(r"^  hardware: (\S+)$", "Die Hardware-Revision"))


def app_version(image):
    """Version aus esp_app_desc_t, wie Server und Panel sie lesen. None: kein Image für den ESP32-S3."""
    if len(image) < 80 or image[0] != 0xE9 or image[12] != ESP32_S3 or image[32:36] != bytes.fromhex("3254cdab"):
        return None
    return image[48:80].split(b"\0")[0].decode("ascii", "replace")


def public_keys():
    """Die zwei echten Schlüssel: wie auf dem Server und, falls vorhanden, wie auf diesem Mac."""
    keys = PEM.findall(SERVER_KEYS.read_text())
    if len(keys) != 2 or keys[0] == keys[1]:
        fail(f"In {SERVER_KEYS} stehen nicht genau zwei Schlüssel.")
    for name, key in zip(("haupt.pem", "ersatz.pem"), keys):  # beide öffentlich
        local = SIGNING / name
        if local.is_file() and local.read_text().strip() != key:
            fail(f"{name} auf diesem Mac ist ein anderer Schlüssel als in supabase/functions/release/keys.ts.\n"
                 "Nichts signiert.")
    return keys


def checked_image(version):
    """Liest das gebaute Image und lehnt es ab, wenn es nicht auf ein Panel gehört."""
    image = IMAGE.read_bytes()
    if len(image) > MAX_SIZE:
        fail(f"Das Image ist zu groß: {len(image)} von höchstens {MAX_SIZE} Bytes.")
    if app_version(image) != version:
        fail(f"Im Image steht Version {app_version(image)}, erwartet ist {version}.")
    for name, key in zip(("Hauptschlüssel", "Ersatzschlüssel"), public_keys()):
        if key.encode() not in image:
            fail(f"Im Image fehlt der echte {name} (components/hans_panel/keys.h). Ein Panel damit bekäme nie ein Update.")
    return image


def placeholder(image):
    """Mit den Adressen aus secrets.yaml.example gebaut? Ein Panel damit erreichte nie wieder einen Server."""
    return re.search(rb"https://[a-zA-Z0-9.-]*\.(example|test)\b", image) is not None


def explain(status, error, version):
    return {
        400: "Der Server versteht die Anfrage nicht. Passen release.py und docs/UPDATES.md noch zusammen?",
        401: "Der Release-Token stimmt nicht. Neu anlegen: docs/UPDATES.md, „Release-Token“.",
        404: f"Version {version} gibt es auf dem Server nicht. Erst ./release.sh, dann freigeben."
             if error == "not_found" else "Die Function „release“ ist auf dem Server nicht ausgerollt.",
        409: f"Version {version} gibt es schon. In hans-display.yaml eine höhere eintragen.",
        413: "Das Image ist dem Server zu groß.",
        422: REASONS.get(error, "Der Server lehnt das Image ab."),
        503: "Auf dem Server ist noch kein Release-Token eingerichtet: docs/UPDATES.md, „Release-Token“.",
    }.get(status, "Unerwartete Antwort, später noch einmal versuchen.") + f" (HTTP {status}{', ' + error if error else ''})"


def signed_text(version, hw, size, sha256):
    return "\n".join([FIRST_LINE, version, hw, str(size), sha256]).encode()


def verified(text, signature, keys):
    """Prüft wie Server und Panel: gültig gegen einen der zwei Schlüssel."""
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        (d / "text").write_bytes(text)
        (d / "sig").write_bytes(signature)
        for key in keys:
            (d / "key.pem").write_text(key + "\n")
            if subprocess.run(["openssl", "dgst", "-sha256", "-verify", d / "key.pem", "-signature", d / "sig", d / "text"],
                              capture_output=True).returncode == 0:
                return True
    return False


def touch_id_sign(text, reason):
    """Signiert in der Secure Enclave. Den Finger legt Luki auf, nie Claude."""
    tool, key = SIGNING / "vh-sign", SIGNING / "signing-key.se"
    if not tool.is_file() or not key.is_file():
        fail("Signierwerkzeug oder Schlüssel fehlt. Das Werkzeug baut tools/signer/bauen.sh im Projekt Vogelhaus.")
    with tempfile.TemporaryDirectory() as d:
        msg, sig = Path(d) / "text", Path(d) / "sig"
        msg.write_bytes(text)
        if subprocess.run([tool, "signieren", key, msg, sig, reason]).returncode or not sig.is_file():
            fail("Nicht signiert. Es wurde nichts hochgeladen.")
        return sig.read_bytes()


def release_token():
    """Nur im Speicher: nie ausgeben, nie als Argument an ein anderes Programm."""
    done = subprocess.run(["security", "find-generic-password", "-s", "hans-release-token", "-w"],
                          capture_output=True, text=True)
    token = done.stdout.strip()
    if done.returncode or not token:
        fail("Der Release-Token fehlt im Schlüsselbund. Anlegen: docs/UPDATES.md, „Release-Token“.")
    return token


def server_url():
    """Dorthin geht der Upload: hans_supabase_url, ohne den Eintrag die Adresse, an die das Panel meldet."""
    secrets = HERE / "secrets.yaml"
    text = secrets.read_text() if secrets.is_file() else ""
    for key in ("hans_supabase_url", "hans_device_url"):
        m = re.search(rf'^{key}:\s*"?(https://[A-Za-z0-9.:-]+)"?\s*$', text, re.M)
        if m:
            return m.group(1)
    return fail("hans_device_url fehlt in secrets.yaml, siehe secrets.yaml.example.")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None  # der Token geht nur an diese Adresse


def post(path, body, content_type, token, version):
    req = urllib.request.Request(server_url() + path, data=body, method="POST",
                                 headers={"Content-Type": content_type, "x-release-token": token})
    try:
        with urllib.request.build_opener(NoRedirect).open(req, timeout=120) as res:
            return json.loads(res.read())
    except urllib.error.HTTPError as e:
        try:
            error = json.loads(e.read()).get("error", "")
        except (ValueError, AttributeError):
            error = ""
        fail(explain(e.code, str(error), version))
    except (OSError, ValueError) as e:
        fail(f"Keine brauchbare Antwort vom Server: {e}\nOb es ankam, zeigt ein zweiter Versuch: Dann meldet er 409.")


def multipart(fields, image):
    boundary = uuid.uuid4().hex
    parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in fields.items()]
    parts += [f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="firmware.bin"\r\n'
              "Content-Type: application/octet-stream\r\n\r\n".encode(), image, f"\r\n--{boundary}--\r\n".encode()]
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def uncommitted():
    done = subprocess.run(["git", "status", "--porcelain", "--", "."], cwd=HERE, capture_output=True, text=True)
    return done.returncode != 0 or bool(done.stdout.strip())


def release(dry):
    dirty = uncommitted()
    if dirty and not dry:
        fail("In firmware/hans_display liegen Änderungen, die nicht committet sind. Ein Release muss sich nachbauen lassen.")
    build()
    version, hw = version_and_hw()
    image = checked_image(version)
    if placeholder(image) and not dry:
        fail("Gebaut mit Beispiel-Adressen. Erst die echten in secrets.yaml eintragen.")
    sha256 = hashlib.sha256(image).hexdigest()
    text = signed_text(version, hw, len(image), sha256)
    print(f"\nPanel {version} für {hw}: {len(image)} Bytes, passt in den Slot. Das wird signiert:\n")
    print("  " + text.decode().replace("\n", "\n  ") + "\n")
    if dry:
        print("Trockenlauf: nichts signiert, nichts hochgeladen.")
        if placeholder(image):
            print("Achtung: Gebaut mit Beispiel-Adressen aus secrets.yaml.example.")
        if dirty:
            print("Vor dem echten Lauf noch committen, sonst bricht er ab.")
        return
    token = release_token()  # vor Touch ID, damit der Finger nicht umsonst war
    signature = touch_id_sign(text, f"Hans: Panel-Firmware {version} für {hw}")
    if not verified(text, signature, public_keys()):
        fail("Die Signatur passt zu keinem der zwei Schlüssel. Es wurde nichts hochgeladen.")
    fields = {"kind": KIND, "version": version, "hw": hw, "size": len(image), "sha256": sha256,
              "sig": base64.b64encode(signature).decode()}
    print("Lade hoch ...", flush=True)
    post("/functions/v1/release", *multipart(fields, image), token, version)
    print(f"Hochgeladen. {version} bekommen jetzt nur Lukis Geräte.\n"
          f"Laufen sie gut, für alle freigeben: ./release.sh stable {version}")


def stable(version, dry):
    _, hw = version_and_hw()
    if not re.fullmatch(r"[0-9]{1,9}(\.[0-9]{1,9}){0,3}", version):
        fail(f"Keine gültige Version: {version}")
    if dry:
        print(f"Trockenlauf: {version} für {hw} würde für alle Geräte freigegeben. Nichts gesendet.")
        return
    body = json.dumps({"kind": KIND, "version": version, "hw": hw}).encode()
    res = post("/functions/v1/release/stable", body, "application/json", release_token(), version)
    print(f"{version} für {hw} {'war schon' if res.get('already') else 'ist jetzt'} für alle Geräte freigegeben.")


def main():
    p = argparse.ArgumentParser(prog="release.sh", description="Firmware für die Panels veröffentlichen.")
    p.add_argument("--trocken", action="store_true", help="nur bauen und prüfen, nichts signieren oder senden")
    p.add_argument("befehl", nargs="?", choices=["stable"], help="stable: eine hochgeladene Version für alle freigeben")
    p.add_argument("version", nargs="?", help="z. B. 2.1.0, nur mit stable")
    args = p.parse_args()
    if args.befehl and not args.version:
        p.error("Welche Version? Zum Beispiel: ./release.sh stable 2.1.0")
    if args.befehl:
        stable(args.version, args.trocken)
    else:
        release(args.trocken)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        raise SystemExit(130)
