#!/usr/bin/env python3
"""Schreibt den Akkustand der Sparrows in docs/AKKU-LAUFZEIT.md fort. Liest nur.

Aufruf aus dem Repo-Ordner:  python3 -I tools/akku-laufzeit.py
Braucht SUPABASE_URL und SUPABASE_SERVICE_KEY aus .env. Gibt nie einen Schlüssel aus.
Zeilen, die mit AUFFÄLLIG beginnen, sind Meldungen für den Projektleiter.
"""
import json, os, pathlib, re, urllib.request
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

ROOT = pathlib.Path(__file__).resolve().parent.parent
DOC = ROOT / "docs" / "AKKU-LAUFZEIT.md"
BOARDS = ["F67C", "41A0", "1924", "5E14"]  # Reihenfolge der Spalten
WARN_V, OFF_V = 3.60, 3.30
STALE_MIN = 15  # länger ohne Meldung = Ausfall (Takt 5 Minuten)
DROP_V_DAY = 0.05  # mehr Verlust je Tag als die anderen = fällt ab


def env():
    vals = {}
    for line in (ROOT / ".env").read_text().splitlines():
        m = re.match(r"\s*([A-Z_]+)\s*=\s*(.*)\s*$", line)
        if m:
            vals[m[1]] = m[2].strip().strip('"').strip("'")
    return vals["SUPABASE_URL"], vals["SUPABASE_SERVICE_KEY"]


def fetch():
    url, key = env()
    req = urllib.request.Request(
        f"{url}/rest/v1/household_devices?select=label,battery_v,battery_pct,last_seen_at&kind=eq.sparrow&label=like.Sparrow*",
        headers={"apikey": key, "Authorization": f"Bearer {key}", "Accept-Profile": "hans"})
    return {d["label"].removeprefix("Sparrow "): d for d in json.load(urllib.request.urlopen(req, timeout=30))}


def previous_row(text):
    rows = [l for l in text.splitlines() if re.match(r"\| 20\d\d-", l)]
    if not rows:
        return None
    cells = [c.strip() for c in rows[-1].strip("|").split("|")]
    when = datetime.fromisoformat(cells[0].replace(" ", "T")).replace(tzinfo=ZoneInfo("Europe/Berlin"))
    volts = {}
    for b, c in zip(BOARDS, cells[1:]):
        m = re.match(r"([\d,]+) V", c)
        if m:
            volts[b] = float(m[1].replace(",", "."))
    return when, volts


def main():
    now = datetime.now(timezone.utc)
    local = now.astimezone(ZoneInfo("Europe/Berlin"))
    devs = fetch()
    text = DOC.read_text()
    prev = previous_row(text)
    cells, notes = [], []
    for b in BOARDS:
        d = devs.get(b)
        if not d or d["battery_v"] is None:
            cells.append("–")
            notes.append(f"AUFFÄLLIG: {b} hat keinen Akkuwert in der Datenbank")
            continue
        v, pct = d["battery_v"], d["battery_pct"]
        seen = datetime.fromisoformat(d["last_seen_at"])
        age = (now - seen).total_seconds() / 60
        cell = f"{v:.2f} V / {pct} %".replace(".", ",")
        if age > STALE_MIN:
            cell += f" (still seit {seen.astimezone(ZoneInfo('Europe/Berlin')):%d.%m. %H:%M})"
            notes.append(f"AUFFÄLLIG: {b} meldet seit {age / 60:.1f} h nicht"
                         + (f", zuletzt {v:.2f} V: vermutlich abgeschaltet" if v < OFF_V + 0.1 else ""))
        if v < OFF_V:
            notes.append(f"AUFFÄLLIG: {b} unter {OFF_V} V ({v:.2f} V), Abschaltung")
        elif v < WARN_V:
            notes.append(f"AUFFÄLLIG: {b} unter {WARN_V} V ({v:.2f} V)")
        cells.append(cell)
    if prev:
        days = (local - prev[0]).total_seconds() / 86400
        if days > 0.5:
            drops = {b: (prev[1][b] - devs[b]["battery_v"]) / days for b in BOARDS
                     if b in prev[1] and devs.get(b) and devs[b]["battery_v"] is not None}
            if len(drops) >= 2:
                for b, dv in drops.items():
                    others = [x for k, x in drops.items() if k != b]
                    if dv - sum(others) / len(others) > DROP_V_DAY:
                        notes.append(f"AUFFÄLLIG: {b} verliert {dv:.3f} V/Tag, die anderen im Schnitt {sum(others) / len(others):.3f}")
    row = f"| {local:%Y-%m-%d %H:%M} | " + " | ".join(cells) + " |"
    DOC.write_text(text.rstrip("\n") + "\n" + row + "\n")
    print(row)
    for n in notes:
        print(n)


if __name__ == "__main__":
    main()
