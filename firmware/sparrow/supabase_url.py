"""PlatformIO-Vorstufe: findet die Supabase-URL und legt sie als Header im Build-Ordner ab.

Reihenfolge: Umgebungsvariable HANS_SUPABASE_URL, dann firmware/sparrow_sensor/secrets.h
in diesem Arbeitsbaum, dann im Haupt-Arbeitsbaum (für Worktrees, dort fehlt die Datei).
Aus secrets.h wird nur SUPABASE_URL gelesen.
"""
import os
import re
import subprocess
from pathlib import Path

Import("env")  # noqa: F821


def candidates():
    project = Path(env.subst("$PROJECT_DIR")).resolve()  # noqa: F821
    yield project.parent / "sparrow_sensor" / "secrets.h"
    try:
        out = subprocess.run(
            ["git", "-C", str(project), "worktree", "list", "--porcelain"],
            capture_output=True, text=True, check=True).stdout
        main = re.search(r"^worktree (.+)$", out, re.M)  # der erste ist der Haupt-Arbeitsbaum
        if main:
            yield Path(main.group(1)) / "firmware" / "sparrow_sensor" / "secrets.h"
    except (OSError, subprocess.CalledProcessError):
        pass


def find_url():
    if os.environ.get("HANS_SUPABASE_URL"):
        return os.environ["HANS_SUPABASE_URL"]
    for path in candidates():
        if path.is_file():
            m = re.search(r'^\s*#define\s+SUPABASE_URL\s+"([^"]+)"', path.read_text(), re.M)
            if m:
                return m.group(1)
    return None


url = (find_url() or "").rstrip("/")
if not re.fullmatch(r"https://[A-Za-z0-9.-]+", url):
    print("\n".join([
        "",
        "FEHLER: Die Supabase-URL fehlt oder ist keine https-Adresse.",
        "Entweder firmware/sparrow_sensor/secrets.h anlegen (Vorlage: secrets.example.h)",
        "und dort SUPABASE_URL eintragen, oder einmalig so aufrufen:",
        "  HANS_SUPABASE_URL=https://<projekt>.supabase.co pio run",
        ""]))
    env.Exit(1)  # noqa: F821

out = Path(env.subst("$BUILD_DIR")) / "generated"  # noqa: F821
out.mkdir(parents=True, exist_ok=True)
header = out / "supabase_url.h"
text = f'#pragma once\n#define SUPABASE_URL "{url}"\n'
if not header.exists() or header.read_text() != text:
    header.write_text(text)
env.Append(CPPPATH=[str(out)])  # noqa: F821
