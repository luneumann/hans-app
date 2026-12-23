"""App-Icon „Hans Hauswart“ aus dem Original-Maskottchen.

Kein Nachzeichnen, keine Filter: die Vorlage wird nur skaliert (Lanczos, mit
vormultipliziertem Alpha, damit keine hellen Säume entstehen) und mittig
gesetzt. Ist die Vorlage nicht freigestellt, wird ein einfarbiger Hintergrund
aus den Ecken entfernt.

Aufruf (aus dem Repo-Wurzelverzeichnis):
    python3 -m venv /tmp/hans-icon && /tmp/hans-icon/bin/pip install pillow numpy
    /tmp/hans-icon/bin/python docs/design/app-icon/original/icon_aus_vorlage.py \
        mobile/assets/hans/good.png [zielordner]

Findet sich das große Original, nur den Pfad tauschen.

Varianten:
  a  Topf steht auf der unteren Kante, der Anschnitt der Vorlage fällt mit der
     Kante zusammen (iOS: Bildkante; Android: Unterkante der sichtbaren Maske).
  b  Freistehend. Ist der Topf unten angeschnitten, wird der Boden ergänzt:
     je Spalte werden die untersten Pixel der Vorlage nach unten gespiegelt
     (mit ±1 px Zufallsversatz), etwa 3 % der Bildhöhe lang, zu den Ecken hin kürzer, mit unregelmäßiger Kante.
     Es kommen also nur Pixel aus dem Original dazu, keine neuen Farben.
"""

from __future__ import annotations

import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT = 1024
SICHTBAR = OUT * 72 / 108          # Android zeigt die mittleren 72 von 108 dp
SICHT_RAND = (OUT - SICHTBAR) / 2  # ≈ 171 px
SICHERHEIT = 680                   # Durchmesser der Sicherheitszone (Vorgabe)

HINTERGRUENDE = {
    "weiss": "#FFFFFF",
    "creme": "#F4EFE4",
    "lila": "#A98BEF",   # Gegenfarbe zum gelben Topf, eigener Farbton neben Grün und Blau, hell genug für Schwarz
}


def hex_rgb(h: str):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


# ---------------------------------------------------------------- Vorlage

def laden(pfad: str) -> Image.Image:
    im = Image.open(pfad).convert("RGBA")
    a = np.array(im)
    if a[..., 3].min() == 255:
        a = freistellen(a)
    im = Image.fromarray(a, "RGBA")
    return im.crop(im.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox())


def freistellen(a: np.ndarray, toleranz=28) -> np.ndarray:
    """Einfarbigen Hintergrund (Farbe der Ecken) transparent machen."""
    ecken = np.array([a[0, 0, :3], a[0, -1, :3], a[-1, 0, :3], a[-1, -1, :3]], float)
    bg = np.median(ecken, axis=0)
    d = np.sqrt(((a[..., :3].astype(float) - bg) ** 2).sum(-1))
    alpha = np.clip((d - toleranz) / toleranz, 0, 1)
    a = a.copy()
    a[..., 3] = (alpha * 255).astype(np.uint8)
    return a


def angeschnitten(im: Image.Image) -> bool:
    """Liegt unten eine breite deckende Zeile, ist der Topf abgeschnitten."""
    a = np.array(im.getchannel("A"))
    return (a[-1] > 128).sum() > im.width * 0.08


def boden_ergaenzen(im: Image.Image, seed=3) -> Image.Image:
    """Variante b: Boden aus gespiegelten Original-Pixeln, wenige Pixel lang."""
    a = np.array(im)
    h, w = a.shape[:2]
    deck = a[-1, :, 3] > 128
    xs = np.nonzero(deck)[0]
    x0, x1 = xs.min(), xs.max()
    breite = x1 - x0
    tief = max(4, round(h * 0.03))        # ≈ 3 % der Höhe
    rng = np.random.default_rng(seed)
    neu = np.zeros((tief + 2, w, 4), np.uint8)
    for x in range(x0, x1 + 1):
        if a[-1, x, 3] < 40:
            continue
        # zu den Ecken hin kürzer: abgerundeter Boden
        u = (x - x0) / breite * 2 - 1
        laenge = tief * np.sqrt(max(0.0, 1 - u ** 8)) + rng.normal(0, 0.7)
        laenge = int(round(np.clip(laenge, 0, tief + 1)))
        for j in range(laenge):
            # spiegeln, mit ±1 px Versatz, damit keine senkrechten Streifen entstehen
            sy = h - 1 - min(j + int(rng.integers(0, 2)), h - 1)
            sx = int(np.clip(x + rng.integers(-1, 2), x0, x1))
            neu[j, x] = a[sy, sx]
        # ausgefranste Kante: letzte Zeile teils transparent wie in der Vorlage
        if laenge > 0 and rng.random() < 0.35:
            neu[laenge - 1, x, 3] = neu[laenge - 1, x, 3] // 3
    return Image.fromarray(np.concatenate([a, neu], axis=0), "RGBA").crop(
        (0, 0, w, h + tief + 2))


def skalieren(im: Image.Image, faktor: float) -> Image.Image:
    w, h = round(im.width * faktor), round(im.height * faktor)
    return im.convert("RGBa").resize((w, h), Image.LANCZOS).convert("RGBA")


# ---------------------------------------------------------------- Platzieren

def ios_a(m: Image.Image, bg) -> Image.Image:
    """Breite 860 px, Anschnitt auf der Unterkante."""
    s = skalieren(m, 860 / m.width)
    c = Image.new("RGBA", (OUT, OUT), bg + (255,))
    c.alpha_composite(s, ((OUT - s.width) // 2, OUT - s.height))
    return c.convert("RGB")


def ios_b(m: Image.Image, bg) -> Image.Image:
    """Größte Kante 830 px, mittig."""
    s = skalieren(m, 830 / max(m.size))
    c = Image.new("RGBA", (OUT, OUT), bg + (255,))
    c.alpha_composite(s, ((OUT - s.width) // 2, (OUT - s.height) // 2))
    return c.convert("RGB")


def in_kreis(m: Image.Image, mitte_y_rel: float, durchmesser: float) -> float:
    """Größter Faktor, bei dem alle deckenden Pixel im Kreis liegen."""
    a = np.array(m.getchannel("A")) > 128
    ys, xs = np.nonzero(a)
    cx = m.width / 2
    cy = m.height * mitte_y_rel
    r = np.sqrt((xs + 0.5 - cx) ** 2 + (ys + 0.5 - cy) ** 2).max()
    return durchmesser / 2 / r


def android_a(m: Image.Image) -> Image.Image:
    """Anschnitt 8 px unter der Unterkante der sichtbaren Maske, Blätter im Kreis."""
    unten = OUT - SICHT_RAND + 8
    a = np.array(m.getchannel("A")) > 128
    ys, xs = np.nonzero(a)
    # Faktor so, dass die Blätter in der 680er-Zone bleiben; der Topfboden darf
    # an der Maskenkante abgeschnitten werden, das ist ja Variante a
    best = 0.1
    for f in np.linspace(0.5, 3.5, 301):
        px = (xs + 0.5) * f + (OUT - m.width * f) / 2
        py = unten - (m.height - ys - 0.5) * f
        oben = py < unten - m.height * f * 0.22   # ohne unteren Topfteil
        r = np.sqrt((px[oben] - OUT / 2) ** 2 + (py[oben] - OUT / 2) ** 2).max()
        if r <= SICHERHEIT / 2:
            best = f
    s = skalieren(m, best)
    c = Image.new("RGBA", (OUT, OUT), (0, 0, 0, 0))
    c.alpha_composite(s, ((OUT - s.width) // 2, round(unten - s.height)))
    return c


def android_b(m: Image.Image) -> Image.Image:
    f = in_kreis(m, 0.5, SICHERHEIT)
    s = skalieren(m, f)
    c = Image.new("RGBA", (OUT, OUT), (0, 0, 0, 0))
    c.alpha_composite(s, ((OUT - s.width) // 2, (OUT - s.height) // 2))
    return c


# ---------------------------------------------------------------- Vorschauen

def _maske(n, form):
    k = 8
    m = Image.new("L", (n * k, n * k), 0)
    d = ImageDraw.Draw(m)
    if form == "ios":
        d.rounded_rectangle((0, 0, n * k - 1, n * k - 1), radius=int(n * k * 0.2237), fill=255)
    elif form == "kreis":
        d.ellipse((0, 0, n * k - 1, n * k - 1), fill=255)
    else:
        d.rounded_rectangle((0, 0, n * k - 1, n * k - 1), radius=int(n * k * 0.30), fill=255)
    return m.resize((n, n), Image.LANCZOS)


def ausgeschnitten(src: Image.Image, n: int, form: str) -> Image.Image:
    im = src.convert("RGB").resize((n, n), Image.LANCZOS).convert("RGBA")
    im.putalpha(_maske(n, form))
    return im


def android_sichtbar(fg: Image.Image, bg: Image.Image) -> Image.Image:
    voll = bg.convert("RGBA").copy()
    voll.alpha_composite(fg)
    r = round(SICHT_RAND)
    return voll.crop((r, r, OUT - r, OUT - r))


GROESSEN = (180, 120, 60, 40)


def vorschauen(ordner, ios, fg, bg):
    v = os.path.join(ordner, "vorschau")
    os.makedirs(v, exist_ok=True)
    sicht = android_sichtbar(fg, bg)
    for n in GROESSEN:
        ausgeschnitten(ios, n, "ios").save(os.path.join(v, f"ios-{n}.png"))
        ausgeschnitten(sicht, n, "kreis").save(os.path.join(v, f"android-kreis-{n}.png"))
        ausgeschnitten(sicht, n, "rund").save(os.path.join(v, f"android-rund-{n}.png"))
    sz = Image.new("RGBA", (OUT, OUT), (255, 255, 255, 255))
    d = ImageDraw.Draw(sz)
    for y in range(0, OUT, 32):
        for x in range(0, OUT, 32):
            if (x // 32 + y // 32) % 2:
                d.rectangle((x, y, x + 31, y + 31), fill=(228, 228, 228, 255))
    sz.alpha_composite(fg)
    d = ImageDraw.Draw(sz)
    r = SICHERHEIT / 2
    d.ellipse((OUT / 2 - r, OUT / 2 - r, OUT / 2 + r, OUT / 2 + r), outline=(230, 0, 90, 255), width=3)
    d.rectangle((SICHT_RAND, SICHT_RAND, OUT - SICHT_RAND, OUT - SICHT_RAND),
                outline=(120, 120, 120, 255), width=2)
    sz.save(os.path.join(v, "android-sicherheitszone.png"))


def schrift(px):
    for p in ("/System/Library/Fonts/SFNS.ttf", "/System/Library/Fonts/Helvetica.ttc",
              "/Library/Fonts/Arial.ttf"):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, px)
            except OSError:
                pass
    return ImageFont.load_default()


def uebersicht(ziel, liste):
    spalte, gross = 280, 230
    breite = spalte * len(liste) + 20
    streifen = 330
    hoehe = 70 + gross + 30 + 2 * streifen
    u = Image.new("RGBA", (breite, hoehe), (255, 255, 255, 255))
    d = ImageDraw.Draw(u)
    f, fk = schrift(20), schrift(14)
    for i, (name, ios, fg, bg) in enumerate(liste):
        x = 10 + i * spalte
        d.text((x + spalte // 2, 40), name, fill=(30, 30, 30), font=f, anchor="mm")
        # groß: iOS-Icon mit dünnem Rahmen, damit Weiß auf Weiß erkennbar bleibt
        g = ausgeschnitten(ios, gross, "ios")
        rahmen = Image.new("RGBA", (gross + 2, gross + 2), (0, 0, 0, 0))
        rahmen.putalpha(_maske(gross + 2, "ios").point(lambda v: v * 40 // 255))
        u.alpha_composite(rahmen, (x + (spalte - gross) // 2 - 1, 70 - 1))
        u.alpha_composite(g, (x + (spalte - gross) // 2, 70))
    for j, (grund, text, titel) in enumerate((((242, 242, 247), (60, 60, 67), "Homescreen hell"),
                                              ((28, 28, 30), (200, 200, 205), "Homescreen dunkel"))):
        y = 70 + gross + 30 + j * streifen
        d.rectangle((0, y, breite, y + streifen), fill=grund + (255,))
        d.text((12, y + 10), titel, fill=text, font=fk)
        for i, (name, ios, fg, bg) in enumerate(liste):
            x = 10 + i * spalte
            sicht = android_sichtbar(fg, bg)
            u.alpha_composite(ausgeschnitten(ios, 180, "ios"), (x + (spalte - 180) // 2, y + 36))
            yy = y + 36 + 180 + 22
            pos = [(ios, "ios", 60), (ios, "ios", 40), (sicht, "kreis", 60), (sicht, "kreis", 40)]
            xx = x + 20
            for img, form, n in pos:
                u.alpha_composite(ausgeschnitten(img, n, form), (xx, yy + (60 - n) // 2))
                xx += n + 14
            d.text((x + 20 + 57, yy + 74), "iOS", fill=text, font=fk, anchor="mm")
            d.text((x + 20 + 128 + 57, yy + 74), "Android", fill=text, font=fk, anchor="mm")
    u.convert("RGB").save(os.path.join(ziel, "uebersicht.png"))


# ---------------------------------------------------------------- Ablauf

def main():
    vorlage = sys.argv[1] if len(sys.argv) > 1 else "mobile/assets/hans/good.png"
    ziel = sys.argv[2] if len(sys.argv) > 2 else os.path.dirname(os.path.abspath(__file__))
    m = laden(vorlage)
    cut = angeschnitten(m)
    motiv = {"a": m, "b": boden_ergaenzen(m) if cut else m}
    print(f"Vorlage {vorlage}: {m.size}, unten angeschnitten: {cut}")
    liste = []
    for var in ("a", "b"):
        fg = android_a(motiv[var]) if var == "a" else android_b(motiv[var])
        for name, farbe in HINTERGRUENDE.items():
            bg = hex_rgb(farbe)
            ios = ios_a(motiv[var], bg) if var == "a" else ios_b(motiv[var], bg)
            ordner = os.path.join(ziel, f"{var}-{name}")
            os.makedirs(ordner, exist_ok=True)
            ios.save(os.path.join(ordner, "ios-icon.png"))
            fg.save(os.path.join(ordner, "android-vordergrund.png"))
            bgi = Image.new("RGB", (OUT, OUT), bg)
            bgi.save(os.path.join(ordner, "android-hintergrund.png"))
            vorschauen(ordner, ios, fg, bgi)
            liste.append((f"{var} · {name} {farbe}", ios, fg, bgi))
            print("fertig:", ordner)
    uebersicht(ziel, liste)
    print("Übersicht:", os.path.join(ziel, "uebersicht.png"))


if __name__ == "__main__":
    main()
