"""make_assets.py: bikin semua aset Kernel Chaos.
Jalankan:  pip install pillow  &&  python make_assets.py
Taruh skrip ini di folder yang sama dengan index.html (folder assets/ dibuat otomatis).
"""
import math
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H, S = 750, 1050, 2          # ukuran kartu (5:7), S = supersampling biar halus
OUT = Path("assets")
(OUT / "cards").mkdir(parents=True, exist_ok=True)
(OUT / "ui").mkdir(parents=True, exist_ok=True)

ERASE = (0, 0, 0, 0)            # "warna" transparan, dipakai buat lubang di ikon

SANS = ["DejaVuSans-Bold.ttf", "arialbd.ttf", "Arial Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf", "LiberationSans-Bold.ttf"]
MONO = ["DejaVuSansMono-Bold.ttf", "consolab.ttf", "Courier New Bold.ttf",
        "/System/Library/Fonts/Menlo.ttc", "LiberationMono-Bold.ttf"]
_fonts = {}


def font(size, mono=False):
    key = (size, mono)
    if key in _fonts:
        return _fonts[key]
    f = None
    for name in (MONO if mono else SANS):
        try:
            f = ImageFont.truetype(name, size * S)
            break
        except OSError:
            continue
    if f is None:
        try:
            f = ImageFont.load_default(size * S)
        except TypeError:
            f = ImageFont.load_default()
    _fonts[key] = f
    return f


def fit_font(s, size, maxw, mono=False):
    while size > 12:
        f = font(size, mono)
        if f.getlength(s) / S <= maxw:
            return f
        size -= 2
    return font(12, mono)


def wrap(s, f, maxw):
    lines, cur = [], ""
    for word in s.split():
        t = (cur + " " + word).strip()
        if f.getlength(t) / S <= maxw:
            cur = t
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def mix(a, b, t):
    return tuple(int(x + (y - x) * t) for x, y in zip(a, b))


class Pen:
    """Pembungkus ImageDraw: semua koordinat dalam ukuran logis, otomatis dikali S."""
    def __init__(self, d):
        self.d = d

    def _p(self, pts):
        return [(x * S, y * S) for x, y in pts]

    def poly(self, pts, fill=None, outline=None, w=0):
        sp = self._p(pts)
        if fill is not None:
            self.d.polygon(sp, fill=fill)
        if outline is not None:
            self.d.line(sp + [sp[0]], fill=outline, width=int(w * S), joint="curve")

    def ell(self, cx, cy, rx, ry, fill=None, outline=None, w=0):
        self.d.ellipse([(cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S],
                       fill=fill, outline=outline, width=int(w * S))

    def rrect(self, x0, y0, x1, y1, r, fill=None, outline=None, w=0):
        self.d.rounded_rectangle([x0 * S, y0 * S, x1 * S, y1 * S], radius=r * S,
                                 fill=fill, outline=outline, width=int(w * S))

    def line(self, pts, fill, w):
        self.d.line(self._p(pts), fill=fill, width=int(w * S), joint="curve")
        for x, y in (pts[0], pts[-1]):          # ujung bulat
            self.ell(x, y, w / 2, w / 2, fill=fill)

    def arc(self, cx, cy, r, start, end, fill, w):
        self.d.arc([(cx - r) * S, (cy - r) * S, (cx + r) * S, (cy + r) * S],
                   start, end, fill=fill, width=int(w * S))

    def text(self, x, y, s, f, fill, anchor="mm"):
        self.d.text((x * S, y * S), s, font=f, fill=fill, anchor=anchor)


# ---------------------------------------------------------------- IKON
def burst(cx, cy, ro, ri, n, seed=1, jitter=.07):
    rnd = random.Random(seed)
    pts = []
    for i in range(n * 2):
        a = math.pi * i / n
        r = (ro if i % 2 == 0 else ri) * (1 + rnd.uniform(-jitter, jitter))
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def gear(cx, cy, ro, ri, teeth):
    pts, step = [], 2 * math.pi / teeth
    for i in range(teeth):
        for k, r in ((-.36, ri), (-.2, ro), (.2, ro), (.36, ri)):
            a = (i + k) * step
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def arrow(p, a, b, col, w=28, head=70):
    ang = math.atan2(b[1] - a[1], b[0] - a[0])
    ux, uy = math.cos(ang), math.sin(ang)
    base = (b[0] - head * ux, b[1] - head * uy)
    p.line([a, base], col, w)
    s = head * .7
    p.poly([b, (base[0] - uy * s, base[1] + ux * s), (base[0] + uy * s, base[1] - ux * s)], fill=col)


def envelope(p, cx, cy, w, h, fill, line):
    p.rrect(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, 16, fill=fill, outline=line, w=7)
    p.line([(cx - w / 2 + 10, cy - h / 2 + 12), (cx, cy + h * .12), (cx + w / 2 - 10, cy - h / 2 + 12)], line, 7)


def icon_panic(p, cx, cy, ac, bg):
    dark = (70, 12, 24)
    p.poly(burst(cx, cy, 225, 130, 14, 7), fill=(249, 115, 22), outline=ac, w=8)
    p.poly(burst(cx, cy, 160, 92, 14, 11), fill=(253, 224, 71))
    p.rrect(cx - 20, cy - 90, cx + 20, cy + 25, 16, fill=dark)
    p.ell(cx, cy + 72, 23, 23, fill=dark)


def icon_defuse(p, cx, cy, ac, bg):
    edge = mix(ac, (255, 255, 255), .5)
    p.poly(gear(cx, cy, 200, 160, 10), fill=ac, outline=edge, w=6)
    p.ell(cx, cy, 95, 95, fill=bg, outline=edge, w=6)
    p.line([(cx - 48, cy + 4), (cx - 12, cy + 42), (cx + 52, cy - 38)], (240, 253, 244), 26)


def icon_skip(p, cx, cy, ac, bg):
    x = cx - 20
    p.poly([(x - 170, cy - 120), (x - 170, cy + 120), (x - 10, cy)], fill=ac)
    p.poly([(x - 10, cy - 120), (x - 10, cy + 120), (x + 150, cy)], fill=ac)
    p.rrect(x + 165, cy - 120, x + 205, cy + 120, 12, fill=ac)


def icon_attack(p, cx, cy, ac, bg):
    p.ell(cx, cy, 215, 215, outline=mix(ac, bg, .55), w=5)
    bolt = [(30, -225), (-115, 40), (-10, 40), (-45, 225), (115, -65), (10, -65), (75, -225)]
    p.poly([(cx + x, cy + y) for x, y in bolt], fill=ac, outline=(255, 247, 214), w=6)


def icon_peek(p, cx, cy, ac, bg):
    top = [(cx + x, cy - 30 - 115 * (1 - (x / 210) ** 2)) for x in range(-210, 211, 10)]
    bot = [(cx + x, cy - 30 + 115 * (1 - (x / 210) ** 2)) for x in range(210, -211, -10)]
    p.poly(top + bot, fill=(238, 242, 255), outline=ac, w=10)
    p.ell(cx, cy - 30, 82, 82, fill=ac)
    p.ell(cx, cy - 30, 38, 38, fill=(15, 10, 40))
    p.ell(cx - 24, cy - 54, 14, 14, fill=(255, 255, 255))
    for i, (l, r) in enumerate(((-130, 130), (-130, 70), (-130, 100))):   # baris "log"
        col = mix(ac, (255, 255, 255), .2) if i == 0 else mix(ac, (0, 0, 0), .35)
        p.line([(cx + l, cy + 150 + i * 38), (cx + r, cy + 150 + i * 38)], col, 12)


def icon_shuffle(p, cx, cy, ac, bg):
    arrow(p, (cx - 170, cy - 95), (cx + 175, cy + 95), ac)
    arrow(p, (cx - 170, cy + 95), (cx + 175, cy - 95), mix(ac, (255, 255, 255), .55))


def icon_favor(p, cx, cy, ac, bg):
    light = mix(ac, (255, 255, 255), .5)
    p.line([(cx - 110, cy - 110), (cx - 110, cy + 110)], ac, 16)
    p.line([(cx + 110, cy + 110), (cx + 110, cy - 150), (cx + 10, cy - 150)], light, 16)
    p.poly([(cx - 60, cy - 150), (cx + 10, cy - 195), (cx + 10, cy - 105)], fill=light)
    p.ell(cx - 110, cy - 150, 40, 40, fill=bg, outline=ac, w=16)
    p.ell(cx - 110, cy + 150, 40, 40, fill=bg, outline=ac, w=16)
    p.ell(cx + 110, cy + 150, 40, 40, fill=bg, outline=light, w=16)


def icon_nope(p, cx, cy, ac, bg):
    sh = [(-165, -170), (0, -225), (165, -170), (165, 20), (105, 125), (0, 215), (-105, 125), (-165, 20)]
    p.poly([(cx + x, cy + y) for x, y in sh], fill=mix(ac, bg, .65), outline=ac, w=12)
    white = (240, 253, 255)
    p.line([(cx - 65, cy - 60), (cx + 65, cy + 75)], white, 34)
    p.line([(cx + 65, cy - 60), (cx - 65, cy + 75)], white, 34)


def icon_bug(p, cx, cy, ac, bg):
    dark = mix(ac, (0, 0, 0), .65)
    legs = [((85, 10), (175, -25)), ((90, 70), (185, 80)), ((78, 130), (165, 180))]
    for s in (1, -1):
        for (x1, y1), (x2, y2) in legs:
            p.line([(cx + s * x1, cy + y1), (cx + s * x2, cy + y2)], ac, 16)
        p.line([(cx + s * 22, cy - 112), (cx + s * 62, cy - 185)], ac, 12)
    p.ell(cx, cy + 70, 95, 125, fill=ac, outline=dark, w=8)
    p.ell(cx, cy - 65, 58, 52, fill=ac, outline=dark, w=8)
    p.line([(cx, cy - 5), (cx, cy + 190)], dark, 8)
    for x, y, r in ((-45, 45, 17), (45, 45, 17), (-48, 115, 20), (48, 115, 20), (-22, 160, 12), (22, 160, 12)):
        p.ell(cx + x, cy + y, r, r, fill=dark)
    p.ell(cx - 20, cy - 72, 9, 9, fill=(255, 255, 255))
    p.ell(cx + 20, cy - 72, 9, 9, fill=(255, 255, 255))


def icon_cookie(p, cx, cy, ac, bg):
    p.ell(cx, cy, 190, 190, fill=(217, 152, 72), outline=(146, 92, 38), w=10)
    for x, y, rx, ry in ((-80, -80, 26, 20), (30, -110, 22, 26), (-110, 10, 24, 28), (10, -10, 28, 22),
                         (-30, 95, 26, 22), (85, 70, 24, 28), (-95, 100, 18, 16), (70, -30, 18, 16)):
        p.ell(cx + x, cy + y, rx, ry, fill=(84, 50, 24))
    p.ell(cx + 135, cy - 125, 95, 95, fill=bg)          # bekas gigitan (transparan)


def icon_phishing(p, cx, cy, ac, bg):
    light = mix(ac, (255, 255, 255), .55)
    p.line([(cx + 30, cy - 235), (cx + 30, cy + 30)], light, 12)
    p.arc(cx - 60, cy + 30, 90, 0, 200, light, 12)
    p.poly([(cx - 146, cy + 6), (cx - 160, cy - 48), (cx - 118, cy - 12)], fill=light)
    envelope(p, cx + 100, cy + 150, 170, 120, mix(ac, (0, 0, 0), .5), ac)


def icon_spam(p, cx, cy, ac, bg):
    for i, (dx, dy) in enumerate(((-45, -75), (0, 0), (45, 75))):
        envelope(p, cx + dx, cy + dy, 300, 200, mix(ac, (0, 0, 0), .6 - .15 * i), ac)
    p.ell(cx + 195, cy - 25, 52, 52, fill=(239, 68, 68), outline=(255, 255, 255), w=6)
    p.text(cx + 195, cy - 25, "99+", font(44, True), (255, 255, 255))


def icon_win(p, cx, cy, ac, bg):
    gold, dk = (251, 191, 36), (180, 83, 9)
    p.arc(cx + 125, cy - 70, 62, -90, 90, gold, 20)
    p.arc(cx - 125, cy - 70, 62, 90, 270, gold, 20)
    cup = [(-115, -140), (115, -140), (98, 0), (55, 60), (-55, 60), (-98, 0)]
    p.poly([(cx + x, cy + y) for x, y in cup], fill=gold, outline=dk, w=8)
    p.rrect(cx - 22, cy + 60, cx + 22, cy + 125, 4, fill=gold)
    p.rrect(cx - 95, cy + 125, cx + 95, cy + 170, 14, fill=gold, outline=dk, w=8)
    star = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        r = 45 if i % 2 == 0 else 19
        star.append((cx + r * math.cos(a), cy - 45 + r * math.sin(a)))
    p.poly(star, fill=(255, 247, 214))


# ---------------------------------------------------------------- KARTU
def gradient(c1, c2):
    img = Image.new("RGB", (W * S, H * S))
    d = ImageDraw.Draw(img)
    for y in range(H * S):
        t = y / (H * S - 1)
        d.line([(0, y), (W * S, y)], fill=mix(c1, c2, t))
    return img


def finish(img, name):
    img = img.convert("RGBA")
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, W * S - 1, H * S - 1], radius=48 * S, fill=255)
    img.putalpha(mask)
    img.resize((W, H), Image.LANCZOS).save(OUT / "cards" / f"{name}.png")


def make_card(idx, name, title, tag, desc, c1, c2, ac, icon):
    img = gradient(c1, c2)
    p = Pen(ImageDraw.Draw(img))
    dots = mix(c2, ac, .14)
    for x in range(60, W, 45):
        for y in range(60, H, 45):
            p.ell(x, y, 2, 2, fill=dots)

    cx, cy = W / 2, 370
    panel = mix(c2, (0, 0, 0), .35)
    p.rrect(70, 100, 680, 640, 30, fill=panel, outline=mix(ac, c2, .45), w=3)

    img = img.convert("RGBA")
    glow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([(cx - 150) * S, (cy - 150) * S, (cx + 150) * S, (cy + 150) * S], fill=ac + (90,))
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(50 * S)))

    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    icon(Pen(ImageDraw.Draw(layer)), cx, cy, ac, ERASE)
    img.alpha_composite(layer)

    p = Pen(ImageDraw.Draw(img))
    p.rrect(14, 14, W - 14, H - 14, 44, outline=ac, w=8)
    p.rrect(32, 32, W - 32, H - 32, 32, outline=mix(ac, c2, .55), w=2)
    tagcol = mix(ac, (255, 255, 255), .2)
    p.text(64, 68, tag, font(24, True), tagcol, "lm")
    p.text(W - 64, 68, f"0x{idx + 1:02X}", font(24, True), tagcol, "rm")

    p.text(W / 2, 715, title, fit_font(title, 66, 580), (248, 250, 252))
    p.line([(W / 2 - 90, 768), (W / 2 + 90, 768)], ac, 6)
    f2 = font(34)
    for i, line in enumerate(wrap(desc, f2, 560)):
        p.text(W / 2, 825 + i * 46, line, f2, (203, 213, 225))
    p.text(W / 2, 985, "kernel_chaos", font(22, True), mix(c2, ac, .5))
    finish(img, name)


def make_back():
    c1, c2, ac = (12, 20, 40), (6, 10, 22), (34, 211, 238)
    img = gradient(c1, c2)
    p = Pen(ImageDraw.Draw(img))
    grid = mix(c2, ac, .16)
    for x in range(60, W, 60):
        p.line([(x, 60), (x, H - 60)], grid, 2)
    for y in range(60, H, 60):
        p.line([(60, y), (W - 60, y)], grid, 2)
    p.rrect(14, 14, W - 14, H - 14, 44, outline=ac, w=8)
    p.rrect(32, 32, W - 32, H - 32, 32, outline=mix(ac, c2, .55), w=2)
    p.rrect(215, 365, 535, 685, 50, fill=(8, 14, 30), outline=ac, w=8)
    p.text(375, 525, ">_", font(150, True), ac)
    p.text(W / 2, 150, "KERNEL", font(54), (226, 232, 240))
    p.text(W / 2, 222, "CHAOS", font(54), (244, 63, 94))
    p.text(W / 2, 900, "kernel.panic == False", font(30, True), mix(c2, ac, .6))
    finish(img, "back")


# ---------------------------------------------------------------- BACKGROUND & UI
def make_ui(name, icon, ac):
    w, h = 520, 520
    img = Image.new("RGBA", (w * S, h * S), (0, 0, 0, 0))
    icon(Pen(ImageDraw.Draw(img)), w / 2, h / 2, ac, ERASE)
    img.resize((w, h), Image.LANCZOS).save(OUT / "ui" / f"{name}.png")


# nama_file, judul, label, deskripsi, warna atas, warna bawah, warna aksen, fungsi ikon
SPECS = [
    ("kernel_panic", "KERNEL PANIC", "DANGER", "Tarik kartu ini tanpa Patch dan kamu langsung tereliminasi.",
     (75, 10, 28), (24, 8, 18), (244, 63, 94), icon_panic),
    ("defuse", "DEBUG / PATCH", "DEFUSE", "Gagalkan Kernel Panic, lalu selipkan kembali ke dek.",
     (6, 70, 50), (8, 24, 22), (52, 211, 153), icon_defuse),
    ("skip", "SKIP / CONTINUE", "ACTION", "Akhiri giliran tanpa menarik kartu.",
     (12, 60, 100), (10, 20, 40), (56, 189, 248), icon_skip),
    ("attack", "DDOS / ATTACK", "ACTION", "Akhiri giliran. Lawan wajib main 2 giliran.",
     (100, 60, 6), (34, 20, 8), (251, 191, 36), icon_attack),
    ("peek", "GIT LOG / PEEK", "ACTION", "Intip 3 kartu teratas dek.",
     (60, 30, 110), (20, 12, 40), (167, 139, 250), icon_peek),
    ("shuffle", "SHUFFLE / REHASH", "ACTION", "Kocok ulang seluruh isi dek.",
     (40, 40, 110), (14, 14, 42), (129, 140, 248), icon_shuffle),
    ("favor", "PULL REQUEST", "ACTION", "Minta 1 kartu acak dari lawan pilihanmu.",
     (10, 80, 80), (8, 28, 34), (45, 212, 191), icon_favor),
    ("nope", "NOPE / FIREWALL", "REACTION", "Batalkan kartu aksi lawan.",
     (8, 70, 95), (8, 22, 36), (34, 211, 238), icon_nope),
    ("bug", "BUG", "COMBO", "Dua kartu sama: curi 1 kartu acak dari lawan.",
     (40, 60, 20), (14, 22, 12), (163, 230, 53), icon_bug),
    ("cookie", "COOKIE", "COMBO", "Dua kartu sama: curi 1 kartu acak dari lawan.",
     (90, 55, 25), (30, 20, 12), (251, 146, 60), icon_cookie),
    ("phishing", "PHISHING", "COMBO", "Dua kartu sama: curi 1 kartu acak dari lawan.",
     (100, 30, 70), (36, 12, 30), (244, 114, 182), icon_phishing),
    ("spam", "SPAM", "COMBO", "Dua kartu sama: curi 1 kartu acak dari lawan.",
     (90, 30, 100), (30, 12, 38), (232, 121, 249), icon_spam),
]

if __name__ == "__main__":
    make_back()
    for i, spec in enumerate(SPECS):
        make_card(i, *spec)
    make_ui("win", icon_win, (251, 191, 36))
    make_ui("lose", icon_panic, (244, 63, 94))
    print("Selesai. Semua aset ada di folder assets/")
