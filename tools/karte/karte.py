# /// script
# requires-python = ">=3.10"
# dependencies = ["segno==1.6.6"]
# ///
"""Quick-Start-Karte für einen Sparrow, als druckfertiges PDF in A6 (Vorder- und Rückseite).

    tools/karte/karte.sh "Sparrow A3F2"
    tools/karte/karte.sh "Sparrow A3F2" --link https://…   # sobald es die Store-Links gibt

Ohne --link steht statt des QR-Codes ein Platzhalter, damit nie ein falscher Code gedruckt wird.
Das PDF landet in tools/karte/out/ (nicht im Git). Gedruckt wird ohne Skalierung („Tatsächliche Größe“).
"""

from __future__ import annotations

import argparse
import base64
import html
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import segno

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
FONTS = HERE / "fonts"
HANS = ROOT / "public" / "hans" / "good.png"
OUT = HERE / "out"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

# So meldet sich der Sparrow beim Funk: letzte zwei MAC-Bytes, nur 0–9 und A–F. Die vier Zeichen stehen in
# Geist Mono, damit 0/D und 8/B klar verschieden sind.
NAME = re.compile(r"^Sparrow [0-9A-F]{4}$")

# Farben wie in der App (mobile/src/lib/theme.ts)
BG, INK, MUTED, LINE, ACCENT = "#f2f0eb", "#22242c", "#62646d", "#ddd9d0", "#002b8f"


def data_uri(path: Path, mime: str) -> str:
    return f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode()}"


def qr_block(link: str | None) -> str:
    if not link:
        return '<div class="qr placeholder">QR-Code folgt<br>mit den Store-Links</div>'
    svg = segno.make(link, error="m").svg_inline(scale=4, border=0, dark=INK)
    return f'<div class="qr">{svg}</div>'


def page_html(name: str, link: str | None) -> str:
    n = html.escape(name)
    font = lambda f: data_uri(FONTS / f, "font/ttf")
    return f"""<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><title>{n}</title>
<style>
@font-face {{ font-family: Geist; font-weight: 400; src: url({font("Geist_400Regular.ttf")}); }}
@font-face {{ font-family: Geist; font-weight: 600; src: url({font("Geist_600SemiBold.ttf")}); }}
@font-face {{ font-family: GeistMono; font-weight: 500; src: url({font("GeistMono_500Medium.ttf")}); }}
@page {{ size: 105mm 148mm; margin: 0; }}
* {{ box-sizing: border-box; margin: 0; padding: 0; }}
html, body {{ -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
body {{ font-family: Geist, sans-serif; color: {INK}; }}
.page {{ width: 105mm; height: 148mm; padding: 11mm 10mm; background: {BG};
        display: flex; flex-direction: column; page-break-after: always; overflow: hidden; }}
.label {{ font-family: GeistMono, monospace; font-size: 7pt; letter-spacing: .12em;
         text-transform: uppercase; color: {MUTED}; }}

.front .hans {{ width: 26mm; height: 26mm; object-fit: contain; }}
.front .name {{ font-weight: 600; font-size: 25pt; line-height: 1.05; margin-top: 2mm; letter-spacing: -.01em; }}
.front .name span {{ color: {ACCENT}; font-family: GeistMono, monospace; font-weight: 500; letter-spacing: .04em; }}
.front .hint {{ font-size: 9pt; line-height: 1.4; color: {MUTED}; margin-top: 3mm; max-width: 70mm; }}
.front .app {{ margin-top: auto; display: flex; align-items: center; gap: 5mm; }}
.qr {{ width: 30mm; height: 30mm; flex: none; background: #fff; border-radius: 4mm; padding: 3mm;
      display: flex; align-items: center; justify-content: center; }}
.qr svg {{ width: 100%; height: 100%; }}
.qr.placeholder {{ border: .3mm dashed {MUTED}; background: transparent; font-size: 7pt;
                  color: {MUTED}; text-align: center; line-height: 1.4; }}
.front .app b {{ display: block; font-weight: 600; font-size: 12pt; }}
.front .app p {{ font-size: 8.5pt; line-height: 1.4; color: {MUTED}; margin-top: 1mm; }}

.back h1 {{ font-weight: 600; font-size: 17pt; margin-top: 2mm; }}
.steps {{ list-style: none; margin-top: 6mm; display: flex; flex-direction: column; gap: 5.5mm; }}
.steps li {{ display: flex; gap: 4mm; }}
.steps .n {{ flex: none; width: 8mm; height: 8mm; border-radius: 50%; background: {ACCENT}; color: #fff;
            font-weight: 600; font-size: 10pt; display: flex; align-items: center; justify-content: center; }}
.steps b {{ display: block; font-weight: 600; font-size: 11pt; margin-top: .6mm; }}
.code {{ font-family: GeistMono, monospace; font-weight: 500; }}
.steps p {{ font-size: 9pt; line-height: 1.4; color: {MUTED}; margin-top: .8mm; }}
.notes {{ margin-top: auto; border-top: .3mm solid {LINE}; padding-top: 4mm;
         font-size: 7.5pt; line-height: 1.45; color: {MUTED}; display: flex; flex-direction: column; gap: 1.5mm; }}
.notes .care, .notes b {{ color: {INK}; }}
.notes b {{ font-weight: 600; }}
</style></head><body>

<section class="page front">
  <img class="hans" src="{data_uri(HANS, "image/png")}" alt="">
  <div class="label" style="margin-top:5mm">Dein Sparrow heißt</div>
  <div class="name">{n.replace(" ", " <span>", 1)}</span></div>
  <p class="hint">Diesen Namen wählst du gleich in der App.</p>
  <div class="app">
    {qr_block(link)}
    <div><b>App laden</b><p>Für iPhone und Android.<br>Scann den Code mit der Kamera.</p></div>
  </div>
</section>

<section class="page back">
  <div class="label">Quick Start</div>
  <h1>In drei Schritten</h1>
  <ol class="steps">
    <li><span class="n">1</span><div><b>App laden und anmelden</b>
      <p>Scann den Code auf der Vorderseite. Du meldest dich mit deiner E-Mail an und bekommst einen Code.</p></div></li>
    <li><span class="n">2</span><div><b>Sparrow wecken</b>
      <p>Steck ihn per USB-C ein und drück kurz RESET.</p></div></li>
    <li><span class="n">3</span><div><b>Hinzufügen</b>
      <p>Tipp in der App auf „Sparrow hinzufügen“ und wähl „{n.replace(" ", " <span class=\"code\">", 1)}</span>“.</p></div></li>
  </ol>
  <div class="notes">
    <p>Halte dein WLAN-Passwort bereit. Der Sparrow kann nur 2,4 GHz.</p>
    <p>Ist der Akku leer, macht das nichts: Am Kabel startet die Einrichtung trotzdem. Nach RESET findet Hans ihn zehn Minuten lang.</p>
    <p class="care"><b>Nur für drinnen.</b> Lade den Sparrow nie bei Frost, halte ihn trocken und öffne ihn nicht.</p>
  </div>
</section>
</body></html>"""


def main() -> int:
    ap = argparse.ArgumentParser(description="Quick-Start-Karte als A6-PDF")
    ap.add_argument("name", help='Name des Sparrows, z. B. "Sparrow A3F2"')
    ap.add_argument("--link", help="Link zur App (QR-Code). Ohne: Platzhalter.")
    ap.add_argument("--out", type=Path, help="Zieldatei, Standard tools/karte/out/<Name>.pdf")
    a = ap.parse_args()

    name = " ".join(a.name.split())
    if not NAME.match(name):
        print(f'„{name}“ sieht nicht aus wie ein Sparrow-Name (z. B. „Sparrow A3F2“).', file=sys.stderr)
        return 2
    if a.link and not a.link.startswith("https://"):
        print("Der Link muss mit https:// beginnen.", file=sys.stderr)
        return 2

    out = (a.out or OUT / f"{name.replace(' ', '-')}.pdf").resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        page = Path(tmp) / "karte.html"
        page.write_text(page_html(name, a.link), encoding="utf-8")
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                        f"--print-to-pdf={out}", page.as_uri()],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print(out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
