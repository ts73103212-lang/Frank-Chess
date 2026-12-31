"""大聖堂の奥の壁の絵。長い食卓に、犬とねこが13びき。このゲームだけの絵（本物からは、並び方だけを借りる）。
会話の顔の絵を、毛の色を替えて、古い壁画の筆あとと色にしている。まん中の白い犬は、だれでもない。
    CITY=milano python cities/milano/cena.py  →  public/assets/textures/milano_cena.webp（2048×1024、350 KB まで）"""
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
from paint import TEX, fbm, hexc  # noqa: E402

W, H = 2048, 1024
FACE = os.path.join(TEX, '../portraits')
TAV = 742                                                               # 食卓の、奥のふち
CX = W // 2
CIGLIA = [(171, 135, 44, 14), (236, 78, 25, 17), (174, 166, 33, 19), (251, 135, 22, 24), (270, 243, 30, 12)]


def pezzo(nome, faccia, col, forza=.8, luce=1.0):
    """顔の絵を、別の毛の色に。目と口はもとのまま近く"""
    a = np.asarray(Image.open(f'{FACE}/{nome}_{faccia}.webp').convert('RGBA'), np.float32) / 255
    c, al = a[..., :3], a[..., 3]; g = c @ np.array([.3, .59, .11], np.float32)
    lo, hi = np.percentile(g[al > .5], [4, 90]); t = np.clip((g - lo) / (hi - lo), 0, 1.15)[..., None]
    k = hexc(col); scuro = k * .16; tinta = np.where(t < .55, scuro + (k * .82 - scuro) * (t / .55), k * .82 + (np.minimum(k * 1.25 + .12, 1) - k * .82) * ((t - .55) / .6))
    y, x = np.mgrid[0:384, 0:384]
    out = np.clip((c * (1 - forza) + tinta * forza) * luce, 0, 1)
    al = np.clip((al - .45) / .4, 0, 1)                                 # ふちの光を、けずる
    al = nd.minimum_filter(al, 3)
    return Image.fromarray((np.dstack([out, al]) * 255).astype(np.uint8), 'RGBA')


def onde(h, w, seed, s):
    """なめらかな、ゆれ。-1..1"""
    r = np.random.default_rng(seed); g = nd.gaussian_filter(r.normal(size=(h, w)).astype(np.float32), s, mode='reflect')
    return g / (np.abs(g).max() + 1e-6)


def pieghe(mask, col, seed, dirz=0.0, passo=26):
    """布のひだ。たてに流れる、するどい谷と、まるい山"""
    h, w = mask.shape; y, x = np.mgrid[0:h, 0:w].astype(np.float32); g = min(38, max(8, min(h, w) / 5))
    u = (x + dirz * y) / passo + onde(h, w, seed, (g * 2.2, g)) * 1.7 + (y / h) * .5 * np.sin(x / passo * .37 + seed)
    f = np.abs(np.sin(u * 1.35)) ** .75; f2 = np.abs(np.sin(u * 2.9 + 1.1 + onde(h, w, seed + 9, g) * 2)) ** .9
    k = hexc(col); lum = .46 + .46 * f + .18 * f2 + .16 * onde(h, w, seed + 50, g * .8)
    return np.clip(k[None, None] * lum[..., None] + np.clip(lum - .92, 0, 1)[..., None] * .45, 0, 1)


class Tela:
    def __init__(s):
        s.a = np.zeros((H, W, 3), np.float32)

    def forma(s, pts, col, seed=0, dirz=0., passo=26, molle=1.2, ombra=.35, liscio=False):
        im = Image.new('L', (W, H)); ImageDraw.Draw(im).polygon([tuple(p) for p in pts], fill=255)
        s.maschera(im, col, seed, dirz, passo, molle, ombra, liscio)

    def maschera(s, im, col, seed=0, dirz=0., passo=26, molle=1.2, ombra=.35, liscio=False):
        if not im.getbbox():
            return
        x0, y0, x1, y1 = im.getbbox(); p = 24; x0, y0, x1, y1 = max(0, x0 - p), max(0, y0 - p), min(W, x1 + p), min(H, y1 + p)
        m = np.asarray(im.filter(ImageFilter.GaussianBlur(molle)), np.float32)[y0:y1, x0:x1] / 255
        v = s.a[y0:y1, x0:x1]
        o = nd.gaussian_filter(m, 9)                                    # まわりに落ちる影
        v *= (1 - ombra * o * (1 - m))[..., None]
        c = np.broadcast_to(hexc(col), v.shape) * (.9 + .2 * fbm(*m.shape, 1.8, seed, 4))[..., None] if liscio else pieghe(m, col, seed, dirz, passo)
        d = nd.gaussian_filter(m, 14)                                   # ふちを暗くして、まるみを出す
        c = c * (.52 + .55 * np.clip(d * 1.25, 0, 1))[..., None]
        v[:] = v * (1 - m[..., None]) + c * m[..., None]

    def braccio(s, pts, r0, r1, col, pelo, seed):
        """そで。さきに、前足"""
        im = Image.new('L', (W, H)); d = ImageDraw.Draw(im); q = []
        (ax, ay), (bx, by), (cx, cy) = pts
        for i in range(25):
            t = i / 24; q.append(((1 - t) ** 2 * ax + 2 * t * (1 - t) * bx + t * t * cx, (1 - t) ** 2 * ay + 2 * t * (1 - t) * by + t * t * cy, r0 + (r1 - r0) * t))
        for x, y, r in q:
            d.ellipse([x - r, y - r, x + r, y + r], fill=255)
        dx, dy = q[-1][0] - q[-4][0], q[-1][1] - q[-4][1]; n = math.hypot(dx, dy) or 1; dx, dy = dx / n, dy / n
        pw = Image.new('L', (W, H)); e = ImageDraw.Draw(pw); r = r1 * .86
        for k in range(9):
            t = k / 8 * r * 1.9; e.ellipse([cx + dx * t - r, cy + dy * t - r, cx + dx * t + r, cy + dy * t + r], fill=255)
        s.maschera(pw, pelo, seed + 3, liscio=True)
        for o in (-.45, .0, .45):                                       # ゆび
            x, y = cx + dx * r * 2.4 - dy * o * r * 1.2, cy + dy * r * 2.4 + dx * o * r * 1.2
            f = Image.new('L', (W, H)); ImageDraw.Draw(f).ellipse([x - r * .36, y - r * .36, x + r * .36, y + r * .36], fill=255); s.maschera(f, pelo, seed + 4, liscio=True, ombra=.5)
        s.maschera(im, col, seed, .3, 17)

    def testa(s, im, x, y, w, rot=0):
        im = im.rotate(rot, Image.BICUBIC, expand=True); k = w / 384; im = im.resize((int(im.width * k), int(im.height * k)), Image.LANCZOS)
        b = np.asarray(im, np.float32) / 255; h_, w_ = b.shape[:2]; x0, y0 = int(x - w_ / 2), int(y - h_ / 2)
        v = s.a[y0:y0 + h_, x0:x0 + w_]; al = b[..., 3:]
        v *= 1 - .45 * nd.gaussian_filter(al[..., 0], 8)[..., None] * (1 - al)
        v[:] = v * (1 - al) + b[..., :3] * al


def stanza(t):
    """奥へせばまる広間。3つの窓のむこうに、夕ぐれの丘"""
    a = t.a; y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    a[:] = hexc('#8d7457') * (.62 + .5 * np.exp(-((x - CX) / 760) ** 2 - ((y - 380) / 420) ** 2))[..., None]
    vx, vy = CX, 452                                                    # 消える点は、まん中の犬のひたい
    X0, X1, Y0 = CX - 430, CX + 430, 170                                # 奥の壁
    p = lambda u, v, k: (vx + (u - vx) * k, vy + (v - vy) * k)  # noqa: E731
    for i in range(9):                                                  # 天井の格子
        for j in range(5):
            k0, k1 = 1 + j * .42 + .04, 1 + (j + 1) * .42 - .05; u0, u1 = X0 + 860 / 9 * i + 7, X0 + 860 / 9 * (i + 1) - 7
            t.forma([p(u0, Y0, k0), p(u1, Y0, k0), p(u1, Y0, k1), p(u0, Y0, k1)], ('#5d4630', '#6a5036')[(i + j) % 2], i, liscio=True, ombra=.1)
    for s in (-1, 1):                                                   # 横の壁の、かけ布
        for j in range(4):
            k0, k1 = 1.10 + j * .36, 1.10 + j * .36 + .24; u = X1 if s > 0 else X0
            t.forma([p(u, 250, k0), p(u, 250, k1), p(u, 700, k1), p(u, 700, k0)], ('#5f6b4a', '#7a4434')[j % 2], 20 + j, passo=15)
    for c, w, h, top in ((CX - 262, 74, 300, 262), (CX, 128, 372, 206), (CX + 262, 74, 300, 262)):
        im = Image.new('L', (W, H)); d = ImageDraw.Draw(im); d.rectangle([c - w, top + (40 if w > 100 else 0), c + w, top + h], fill=255)
        if w > 100:
            d.pieslice([c - w, top - 46, c + w, top + 130], 180, 360, fill=255)
        big = im.filter(ImageFilter.MaxFilter(25)); t.maschera(big, '#a08a66', 3, liscio=True)
        m = np.asarray(im.filter(ImageFilter.GaussianBlur(1)), np.float32)[..., None] / 255
        g = np.clip((y - top) / h, 0, 1)[..., None]; sky = hexc('#86a3b8') * (1 - g) + hexc('#f0d9a4') * g
        n = fbm(H, W, 2.2, 31, 4); hill = (y > 452 + 40 * np.sin(x / 95) + (n - .5) * 60)[..., None]; hill2 = (y > 500 + 26 * np.sin(x / 60 + 2) + (n - .5) * 50)[..., None]
        sky = np.where(hill, hexc('#7f9399'), sky); sky = np.where(hill2, hexc('#6c7a58'), sky)
        a[:] = a * (1 - m) + sky * m


ROBE = ['#8c3b2e', '#3f5f7e', '#b98a3a', '#5e6f45', '#a4604a', '#4a6a72', '#c0a068', '#6d4a63']
# 顔・表情・毛の色・頭の x, y, 大きさ, かたむき・衣・上着・腕（ひじ, さき。頭からのずれ）
CHI = [
    ('gianluigi', 'in-check', '#7a5a3c', -905, 560, 176, 4, 1, 2, [((60, 200), (150, 150))]),
    ('tito', 'thinking', '#b9a184', -790, 600, 158, -6, 3, 4, []),
    ('marco', 'in-check', '#96643a', -690, 540, 178, -4, 0, 5, [((90, 170), (150, 200))]),
    ('rino', 'check', '#8d7a66', -545, 600, 172, -10, 6, 1, [((90, 190), (190, 178))]),
    ('fabio', 'thinking', '#5b4338', -432, 660, 168, 8, 4, 3, [((40, 110), (120, 96))]),
    ('ale', 'thinking', '#cdbb9c', -318, 560, 176, 14, 5, 0, [((-40, 190), (40, 196))]),
    ('tito', 'in-check', '#8f8c92', 262, 560, 176, 10, 3, 6, [((-90, 150), (-70, 40))]),
    ('gianluigi', 'check', '#a98a5e', 375, 500, 168, -2, 4, 1, [((50, 200), (110, 226))]),
    ('luca', 'in-check', '#a4602f', 470, 602, 180, -8, 2, 0, [((-80, 150), (-150, 110)), ((90, 160), (150, 120))]),
    ('ale', 'in-check', '#7d6a58', 640, 552, 174, 10, 1, 7, [((90, 160), (190, 130))]),
    ('tito', 'win', '#8a4f2a', 752, 612, 158, -8, 6, 3, []),
    ('marco', 'thinking', '#6b5848', 872, 552, 182, -6, 0, 2, [((-60, 190), (-140, 196))]),
]


def figura(t, i, c):
    nome, fac, pelo, dx, y, w, rot, r1, r2, br = c; x = CX + dx; r = np.random.default_rng(100 + i); k = w / 176; b = TAV + 50
    nk = y + 52 * k
    t.forma([(x - 34 * k, nk), (x - 78 * k, nk + 44), (x - 98 * k, b), (x + 98 * k, b), (x + 80 * k, nk + 44), (x + 34 * k, nk)], ROBE[r1], 200 + i, .1)
    s = 1 if r.random() < .5 else -1                                     # 肩からななめの上着
    t.forma([(x - s * 40 * k, nk + 6), (x - s * 88 * k, nk + 52), (x - s * 104 * k, b), (x + s * 30 * k, b), (x + s * 2 * k, nk + 90)], ROBE[r2], 300 + i, .5 * s, 20)
    t.testa(pezzo(nome, fac, pelo), x, y, w, rot)
    return


def braccia(t, i, c):
    nome, fac, pelo, dx, y, w, rot, r1, r2, br = c; x = CX + dx; k = w / 176; nk = y + 52 * k
    for q, ((ex, ey), (hx, hy)) in enumerate(br):
        sx = x + (62 if hx > 0 else -62) * k
        t.braccio([(sx, nk + 62), (x + ex, y + ey), (x + hx, y + hy)], 31 * k, 19 * k, ROBE[r1], pelo, 400 + i * 7 + q)


def sereno():
    """白い犬の顔。まゆの線をならして、しずかな目に"""
    im = pezzo('luca', 'thinking', '#f0e6d2', .93, 1.04); a = np.asarray(im, np.float32) / 255; a = a.copy()
    y, x = np.mgrid[0:384, 0:384]
    for cx, cy, rx, ry in CIGLIA:
        m = nd.gaussian_filter((((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1).astype(np.float32), 5)[..., None]
        a[..., :3] = a[..., :3] * (1 - m) + (hexc('#e6dcc6') * (.94 + .06 * np.sin(x / 7 + y / 11))[..., None]) * m
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), 'RGBA'); d = ImageDraw.Draw(im); c = '#2e2018'
    d.arc([144, 146, 204, 180], 12, 168, fill=c, width=11); d.arc([231, 114, 271, 152], 0, 150, fill=c, width=10)   # ふせた目
    d.arc([236, 212, 292, 250], 25, 140, fill='#6a5342', width=8)
    return im


def centro(t):
    """まん中の、白い大きな犬。だれでもない"""
    x, y = CX, 470; b = TAV + 50
    t.forma([(x - 46, y + 70), (x - 128, y + 128), (x - 190, b), (x + 190, b), (x + 128, y + 128), (x + 46, y + 70)], '#a5432f', 501, .0, 30)
    t.forma([(x + 30, y + 76), (x + 132, y + 130), (x + 196, b), (x + 10, b), (x - 20, y + 190)], '#38587c', 502, -.4, 24)
    for s in (-1, 1):
        t.braccio([(x + s * 112, y + 168), (x + s * 196, y + 262), (x + s * 232, y + 292)], 44, 24, '#a5432f' if s < 0 else '#38587c', '#e9dfc9', 510 + s)
    t.testa(sereno(), x + 4, y - 8, 262, 6)


def pedone(d, x, y, s, col, tipo='p'):
    """駒の影絵"""
    q = [(-.34, 0), (-.34, -.10), (-.16, -.22), (-.10, -.62), (.10, -.62), (.16, -.22), (.34, -.10), (.34, 0)]
    d.polygon([(x + a * s, y + b * s) for a, b in q], fill=col)
    if tipo == 'p':
        d.ellipse([x - .2 * s, y - .98 * s, x + .2 * s, y - .58 * s], fill=col)
    elif tipo == 'q':
        d.polygon([(x + a * s, y + b * s) for a, b in ((-.16, -.6), (-.28, -1.1), (-.1, -.9), (0, -1.2), (.1, -.9), (.28, -1.1), (.16, -.6))], fill=col)
    else:
        d.rectangle([x - .24 * s, y - 1.0 * s, x + .24 * s, y - .6 * s], fill=col)


def mensa(t):
    r = np.random.default_rng(5); y0, y1, y2 = TAV, TAV + 62, 948
    t.forma([(70, y0), (W - 70, y0), (W - 20, y1), (20, y1)], '#e6dcc4', 600, liscio=True, ombra=.5)
    t.forma([(20, y1), (W - 20, y1), (W - 34, y2), (34, y2)], '#d2c6ab', 601, passo=70, ombra=.3)
    t.a[y1:y2, 34:W - 34] = t.a[y1:y2, 34:W - 34] * .45 + hexc('#bfb298') * .55
    for x in (260, 760, 1290, 1790):                                    # たたみじわ
        t.a[y1:y2, x - 1:x + 2] *= .84
    im = Image.fromarray((np.clip(t.a, 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(im)
    for i in range(12):
        x = 150 + i * 160 + r.integers(-24, 24); y = y0 + 20 + r.integers(0, 18)
        d.ellipse([x - 44, y - 6, x + 44, y + 17], fill='#b7ab93'); d.ellipse([x - 40, y - 8, x + 40, y + 12], fill='#d9d0ba')
        if i % 2:
            d.ellipse([x - 30, y - 22, x + 26, y + 6], fill='#a5723c'); d.ellipse([x - 22, y - 21, x + 14, y - 6], fill='#c89656')
        g = x + 72; d.polygon([(g - 11, y - 34), (g + 11, y - 34), (g + 7, y - 6), (g + 12, y + 2), (g - 12, y + 2), (g - 7, y - 6)], fill='#7a3f36')
        d.polygon([(g - 10, y - 33), (g - 4, y - 33), (g - 3, y - 6), (g - 7, y - 6)], fill='#c08a78')
    for x, y, tp, c in ((340, y0 + 48, 'p', '#5a4030'), (610, y0 + 40, 'r', '#efe4c8'), (905, y0 + 50, 'p', '#efe4c8'), (1010, y0 + 46, 'q', '#c89a3c'), (1150, y0 + 50, 'p', '#5a4030'), (1480, y0 + 44, 'r', '#5a4030'), (1745, y0 + 50, 'p', '#efe4c8')):
        d.ellipse([x - 20, y - 5, x + 26, y + 7], fill='#a89c84'); pedone(d, x, y, 44, c, tp)
    t.a[:] = np.asarray(im, np.float32) / 255
    y, x = np.mgrid[0:H, 0:W]
    t.a[y2:] = hexc('#4f3c2c') * (.8 + .3 * fbm(H - y2, W, 1.6, 8, 5))[..., None]


def pennello(a, r=4):
    """筆あと（となりの、いちばんそろった一角の色でぬる）"""
    k = 2 * r + 1; best = None; out = np.zeros_like(a)
    m = nd.uniform_filter(a, (r + 1, r + 1, 1)); q = nd.uniform_filter((a ** 2).sum(-1), r + 1) - (m ** 2).sum(-1)
    for dy, dx in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        v = np.roll(q, (dy * r // 2, dx * r // 2), (0, 1)); c = np.roll(m, (dy * r // 2, dx * r // 2), (0, 1))
        if best is None:
            best, out = v.copy(), c.copy()
        else:
            w = v < best; best[w] = v[w]; out[w] = c[w]
    return out


def affresco(a):
    """古い壁の絵に。色があせ、ひびが走り、ところどころ、はがれる"""
    a = pennello(pennello(a, 4), 3)
    g = (a @ np.array([.3, .59, .11], np.float32))[..., None]
    a = g + (a - g) * .78; a = .085 + a * .80; a *= np.array([1.05, .985, .87], np.float32)
    a *= (.80 + .36 * fbm(H, W, 1.7, 40, 3))[..., None] * (.95 + .10 * fbm(H, W, .7, 41, 1))[..., None]
    intonaco = hexc('#b9a78a') * (.8 + .35 * fbm(H, W, 1.2, 42, 6))[..., None]
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    lon = np.clip((np.hypot((x - CX) / 900, (y - 520) / 420) - .55) * 1.2, 0, .6)  # まん中と顔は、きれいにのこす
    n = fbm(H, W, 1.15, 43, 9); m = np.clip((n - (.86 - .13 * lon)) * 14, 0, 1) * np.clip(lon * 4, .0, 1); m = m[..., None]
    a = a * (1 - m * .72) + intonaco * m * .72
    f = fbm(H, W, 1.35, 44, 5); f2 = fbm(H, W, 1.2, 45, 9)                # ひび: 雲の等高線
    cr = np.exp(-(np.abs(f - .5) / .0022) ** 2) * (f2 > .50) + .6 * np.exp(-(np.abs(f2 - .47) / .0020) ** 2) * (f > .56)
    a *= (1 - .42 * np.clip(cr, 0, 1))[..., None]
    v = 1 - .42 * np.clip(np.hypot((x - CX) / (W * .56), (y - H * .5) / (H * .66)) ** 3, 0, 1)
    return np.clip(a * v[..., None], 0, 1)


def main():
    t = Tela(); stanza(t)
    for i in (1, 7, 10, 0, 2, 3, 5, 4, 6, 8, 9, 11):
        figura(t, i, CHI[i])
    centro(t); mensa(t)
    for i, c in enumerate(CHI):
        braccia(t, i, c)
    a = affresco(t.a)
    im = Image.fromarray((a * 255 + .5).astype(np.uint8)); f = f'{TEX}/milano_cena.webp'
    for q in range(88, 40, -4):
        im.save(f, quality=q, method=6)
        if os.path.getsize(f) <= 350_000:
            break
    print(f, os.path.getsize(f) // 1000, 'KB', 'q', q)


main()
