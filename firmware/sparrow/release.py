"""Baut, signiert und veröffentlicht die Firmware. Aufruf über release.sh, Format: docs/UPDATES.md."""
import argparse
import base64
import hashlib
import json
import os
import re
import subprocess
import tempfile
import urllib.error
import urllib.request
import uuid
from pathlib import Path

from image import BUILD, HERE, build, checked_image, fail, public_keys, source

SIGNING = Path(os.environ.get("LUKI_SIGNING_HOME", Path.home() / ".config" / "luki-signing"))
FIRST_LINE = "hans-sparrow-fw"

REASONS = {  # Feld "error" bei 422
    "size_mismatch": "Die Größe stimmt nicht, das Image kam unvollständig an. Noch einmal starten.",
    "sha256_mismatch": "Die Prüfsumme stimmt nicht, das Image kam verändert an. Noch einmal starten.",
    "version_mismatch": "Die Version im Image passt nicht zur angegebenen.",
    "bad_signature": "Der Server erkennt die Signatur nicht an. Stehen dort dieselben Schlüssel (release/keys.ts)?",
}


def explain(status, error, version):
    return {
        400: "Der Server versteht die Anfrage nicht. Passen release.py und docs/UPDATES.md noch zusammen?",
        401: "Der Release-Token stimmt nicht. Neu anlegen: docs/UPDATES.md, „Release-Token“.",
        404: f"Version {version} gibt es auf dem Server nicht. Erst ./release.sh, dann freigeben."
             if error == "not_found" else "Die Function „release“ ist auf dem Server nicht ausgerollt.",
        409: f"Version {version} gibt es schon. In src/version.h eine höhere eintragen.",
        413: "Das Image ist dem Server zu groß.",
        422: REASONS.get(error, "Der Server lehnt das Image ab."),
        503: "Auf dem Server ist noch kein Release-Token eingerichtet: docs/UPDATES.md, „Release-Token“.",
    }.get(status, "Unerwartete Antwort, später noch einmal versuchen.") + f" (HTTP {status}{', ' + error if error else ''})"


def signed_text(version, hw, size, sha256):
    return "\n".join([FIRST_LINE, version, hw, str(size), sha256]).encode()


def verified(text, signature, keys):
    """Prüft wie Server und Sparrow: gültig gegen einen der zwei Schlüssel."""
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


def device_url():
    """Die Adresse in der Firmware, beim Bauen abgelegt von server_url.py."""
    header = BUILD / "generated" / "server_url.h"
    if not header.is_file():
        build()
    return re.search(r'SERVER_URL "(https://[^"]+)"', header.read_text()).group(1)


def supabase_url():
    """Dorthin geht der Upload, nie über die Geräteadresse. Aus HANS_SUPABASE_URL oder secrets.h."""
    url = os.environ.get("HANS_SUPABASE_URL")
    if not url:
        common = subprocess.run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
                                cwd=HERE, capture_output=True, text=True).stdout.strip()
        roots = [HERE.parent] + ([Path(common).parent / "firmware"] if common else [])
        for path in (root / "sparrow_sensor" / "secrets.h" for root in roots):
            m = re.search(r'^\s*#define\s+SUPABASE_URL\s+"([^"]+)"', path.read_text(), re.M) if path.is_file() else None
            if m:
                url = m.group(1)
                break
    url = (url or "").rstrip("/")
    if not re.fullmatch(r"https://[A-Za-z0-9.-]+", url):
        fail("Die Supabase-URL fehlt: HANS_SUPABASE_URL setzen oder firmware/sparrow_sensor/secrets.h anlegen.")
    return url


def check_device_url():
    """Ein Release mit einer toten Adresse ließe die Sparrows ins Leere melden."""
    url = device_url() + "/functions/v1/device"
    try:
        urllib.request.urlopen(url, timeout=15)
        status = 200
    except urllib.error.HTTPError as e:
        status = e.code
    except OSError as e:
        fail(f"Die Geräteadresse ist nicht erreichbar, nichts signiert: {url}\n{e}")
    if status != 405:  # so antwortet die Function „device“ auf ein GET
        fail(f"Hinter der Geräteadresse antwortet nicht die Function „device“ (HTTP {status}), nichts signiert: {url}")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None  # der Token geht nur an diese Adresse


def post(path, body, content_type, token, version):
    req = urllib.request.Request(supabase_url() + path, data=body, method="POST",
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
        fail("In firmware/sparrow liegen Änderungen, die nicht committet sind. Ein Release muss sich nachbauen lassen.")
    build()
    image = checked_image()
    version, hw = source("FIRMWARE_VERSION"), source("HARDWARE_REVISION")
    sha256 = hashlib.sha256(image).hexdigest()
    text = signed_text(version, hw, len(image), sha256)
    print(f"\nSparrow {version} für {hw}: {len(image)} Bytes, passt in den Slot. Das wird signiert:\n")
    print("  " + text.decode().replace("\n", "\n  ") + "\n")
    if dry:
        print("Trockenlauf: nichts signiert, nichts hochgeladen.")
        if dirty:
            print("Vor dem echten Lauf noch committen, sonst bricht er ab.")
        return
    check_device_url()
    token = release_token()  # vor Touch ID, damit der Finger nicht umsonst war
    signature = touch_id_sign(text, f"Hans: Sparrow-Firmware {version} für {hw}")
    if not verified(text, signature, public_keys()):
        fail("Die Signatur passt zu keinem der zwei Schlüssel. Es wurde nichts hochgeladen.")
    fields = {"version": version, "hw": hw, "size": len(image), "sha256": sha256,
              "sig": base64.b64encode(signature).decode()}
    print("Lade hoch ...", flush=True)
    post("/functions/v1/release", *multipart(fields, image), token, version)
    print(f"Hochgeladen. {version} bekommen jetzt nur Lukis Geräte.\n"
          f"Laufen sie gut, für alle freigeben: ./release.sh stable {version}")


def stable(version, dry):
    hw = source("HARDWARE_REVISION")
    if not re.fullmatch(r"[0-9]{1,9}(\.[0-9]{1,9}){0,3}", version):
        fail(f"Keine gültige Version: {version}")
    if dry:
        print(f"Trockenlauf: {version} für {hw} würde für alle Geräte freigegeben. Nichts gesendet.")
        return
    body = json.dumps({"version": version, "hw": hw}).encode()
    res = post("/functions/v1/release/stable", body, "application/json", release_token(), version)
    print(f"{version} für {hw} {'war schon' if res.get('already') else 'ist jetzt'} für alle Geräte freigegeben.")


def main():
    p = argparse.ArgumentParser(prog="release.sh", description="Firmware für die Sparrows veröffentlichen.")
    p.add_argument("--trocken", action="store_true", help="nur bauen und prüfen, nichts signieren oder senden")
    p.add_argument("befehl", nargs="?", choices=["stable"], help="stable: eine hochgeladene Version für alle freigeben")
    p.add_argument("version", nargs="?", help="z. B. 1.1.0, nur mit stable")
    args = p.parse_args()
    if args.befehl and not args.version:
        p.error("Welche Version? Zum Beispiel: ./release.sh stable 1.1.0")
    if args.befehl:
        stable(args.version, args.trocken)
    else:
        release(args.trocken)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        raise SystemExit(130)
