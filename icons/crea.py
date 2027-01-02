"""Icona di Postilla: un foglio bianco su blu con un passaggio evidenziato in giallo.
Rigenera icon.ico, le icone web e le immagini del pacchetto per lo Store: python3 icons/crea.py"""
from pathlib import Path
from PIL import Image, ImageDraw
QUI = Path(__file__).parent
BLU, GIALLO, BIANCO = (33, 64, 255, 255), (255, 229, 0, 255), (255, 255, 255, 255)
K = 8  # si disegna grande e si riduce, per bordi puliti

def foglio(d, x, y, l, piccola):
    """Il foglio in un quadrato di lato l con origine x, y (unità: 1/256 del lato)."""
    u = l / 256
    def r(a, b, c, e, raggio, colore): d.rounded_rectangle([x + a*u, y + b*u, x + c*u - 1, y + e*u - 1], raggio*u, fill=colore)
    if piccola:  # a 16-32 pixel restano solo i segni che si leggono
        r(48, 24, 208, 232, 10, BIANCO); r(72, 56, 184, 80, 0, BLU); r(60, 104, 196, 160, 0, GIALLO); r(72, 184, 144, 208, 0, BLU)
    else:
        r(62, 42, 194, 214, 10, BIANCO); r(84, 68, 172, 84, 3, BLU); r(76, 104, 180, 140, 5, GIALLO); r(84, 164, 146, 180, 3, BLU)

def icona(n, fondo="tondo"):
    g = Image.new("RGBA", (n*K, n*K), BLU if fondo == "pieno" else (0, 0, 0, 0)); d = ImageDraw.Draw(g)
    if fondo == "tondo": d.rounded_rectangle([0, 0, n*K - 1, n*K - 1], n*K*.2, fill=BLU)
    foglio(d, 0, 0, n*K, n <= 32)
    return g.resize((n, n), Image.LANCZOS)

def riquadro(w, h, lato):
    g = Image.new("RGBA", (w*4, h*4), BLU); l = lato*4
    foglio(ImageDraw.Draw(g), (w*4 - l)/2, (h*4 - l)/2, l, lato <= 32)
    return g.resize((w, h), Image.LANCZOS)

if __name__ == "__main__":
    mis = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    icona(256).save(QUI / "icon.ico", sizes=[(m, m) for m in mis], append_images=[icona(m) for m in mis[:-1]])
    icona(1024, "pieno").save(QUI / "icon.png", optimize=True)  # iPhone, iPad
    icona(1024).save(QUI / "icon.icns")  # Mac
    web = QUI.parent / "web/icone"
    for n in (180, 192, 512): icona(n, "pieno").convert("RGB").save(web / f"{n}.png", optimize=True)
    imm = QUI.parent / "negozio/immagini"; imm.mkdir(parents=True, exist_ok=True)
    for s in (100, 125, 150, 200, 400):
        f = lambda v: int(v*s/100 + .5)
        riquadro(f(150), f(150), f(110)).save(imm / f"Square150x150Logo.scale-{s}.png", optimize=True)
        riquadro(f(310), f(150), f(120)).save(imm / f"Wide310x150Logo.scale-{s}.png", optimize=True)
        icona(f(44)).save(imm / f"Square44x44Logo.scale-{s}.png", optimize=True)
        icona(f(50)).save(imm / f"StoreLogo.scale-{s}.png", optimize=True)
    for t in (16, 24, 32, 48, 256):
        for q in ("", "_altform-unplated", "_altform-lightunplated"):
            icona(t).save(imm / f"Square44x44Logo.targetsize-{t}{q}.png", optimize=True)
