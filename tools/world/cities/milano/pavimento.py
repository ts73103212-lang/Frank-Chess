"""ミラノの床6枚。どれも継ぎ目なし。
  milano_marmo   … アーケードの、色石をはめた床。1枚=4m
  milano_mosaico … 十字路のまん中。星座の輪と、牛。1枚=8m（絵のまん中が y=2 に来るように、ずらしてある）
  milano_pietra  … 運河ぞいの、灰色の長い敷石。1枚=3m
  milano_piazza  … 広場。白と灰の石の、大きなもよう。1枚=4m
  milano_lastra  … 屋上の、白い石の板。1枚=3m
  milano_navata  … 大聖堂の中。赤・黒・白の大理石の花もよう。1枚=4m
    CITY=milano python cities/milano/pavimento.py"""
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
from paint import TEX, fbm, hexc, mix, save  # noqa: E402

N = 1024


def grid(m, size=N):
    q = (np.arange(size) + .5) / size * m
    return np.meshgrid(q, q)


def noise(k=0, size=N):
    return fbm(size, size, 1.6, 171 + k, 3), fbm(size, size, 1.1, 172 + k, 12), fbm(size, size, .7, 173 + k, 60)


def vene(n1, n2, w=.016):
    return np.clip(1 - np.abs(n1 - .5 + (n2 - .5) * .35) / w, 0, 1)


def out(c, name, q=78):
    p = save(c, os.path.join(TEX, f'milano_{name}.jpg'), q)
    print(p, os.path.getsize(p))


def finish(c, e, n, joint='#7A7068', w=.010, k=.75):
    """石のさかい目 e(m) と、つや・しみ"""
    n1, n2, n3 = n
    c = c * (.95 + .09 * n1)[..., None] * (.96 + .08 * n3)[..., None]
    c = c * (1 - .10 * np.clip((.05 - e) / .05, 0, 1) ** 2)[..., None]
    return mix(c, hexc(joint), (np.clip((w - e) / .007, 0, 1) * k)[..., None])


def marmo(m=4.0):
    X, Y = grid(m); n = noise(0); n1, n2, _ = n
    s = 2.0; x, y = X % s - s / 2, Y % s - s / 2
    base, giallo, rosso, grigio = (mix(hexc(a), hexc(b), n1[..., None]) for a, b in (('#F0E8DA', '#E0D4C2'), ('#E2BE86', '#CFA468'), ('#B9705A', '#9C5847'), ('#8E9097', '#70747E')))
    d1, dinf, r = np.abs(x) + np.abs(y), np.maximum(np.abs(x), np.abs(y)), np.hypot(x, y)
    c = base.copy()
    c = np.where((dinf > .80)[..., None], giallo, c); c = np.where((dinf > .92)[..., None], base, c)
    c = np.where((d1 < .74)[..., None], grigio, c); c = np.where((d1 < .62)[..., None], base, c)
    a = np.arctan2(y, x); star = .30 + .13 * np.cos(4 * a)
    c = np.where((r < star)[..., None], rosso, c); c = np.where((r < .10)[..., None], giallo, c)
    e = np.minimum.reduce([np.abs(dinf - .80), np.abs(dinf - .92), np.abs(d1 - .74) * .7, np.abs(d1 - .62) * .7, 1 - dinf + .0])
    c = mix(c, hexc('#B7AA9A'), (vene(n1, n2) * .30)[..., None])
    out(finish(c, e, n, w=.006, k=.55), 'marmo')


def _star(D, x, y, r, col, k=5, a0=-math.pi / 2, q=.42):
    D.polygon([(x + math.cos(a0 + math.pi * i / k) * r * (1 if i % 2 == 0 else q), y + math.sin(a0 + math.pi * i / k) * r * (1 if i % 2 == 0 else q)) for i in range(2 * k)], fill=col)


def mosaico(m=8.0):
    """影をかくさないように、うすい色で"""
    S = 3; W = N * S; p = W / m
    im = Image.new('RGB', (W, W), '#EFE6D6'); D = ImageDraw.Draw(im); c = W / 2
    disc = lambda r, col, x=0, y=0: D.ellipse([c + (x - r) * p, c + (y - r) * p, c + (x + r) * p, c + (y + r) * p], fill=col)  # noqa: E731
    for r, col in ((3.92, '#D9B98A'), (3.80, '#EFE6D6'), (3.62, '#C98F78'), (3.52, '#F1E9DB'), (2.30, '#C9A25E'), (2.22, '#CBD6E0'), (1.42, '#C9A25E'), (1.34, '#F3E6CB')):
        disc(r, col)
    # 星座の輪: 12の、星と線
    rg = np.random.default_rng(12)
    for i in range(12):
        a = 2 * math.pi * (i + .5) / 12
        q = [(2.92 + rg.uniform(-.34, .34), a + (j - 1.5) * .105 + rg.uniform(-.02, .02)) for j in range(4)]
        P = [(c + math.cos(t) * r * p, c + math.sin(t) * r * p) for r, t in q]
        D.line(P, fill='#B99A6A', width=int(.022 * p))
        for (x, y), k in zip(P, (.12, .085, .10, .075)):
            _star(D, x, y, k * p, '#7F97B4', 4, q=.38)
        b = 2 * math.pi * i / 12
        D.line([(c + math.cos(b) * 2.32 * p, c + math.sin(b) * 2.32 * p), (c + math.cos(b) * 3.5 * p, c + math.sin(b) * 3.5 * p)], fill='#D8C09A', width=int(.03 * p))
    for i in range(16):                                 # 青い輪の中の、小さな星
        a = 2 * math.pi * i / 16
        _star(D, c + math.cos(a) * 1.82 * p, c + math.sin(a) * 1.82 * p, (.17 if i % 2 else .11) * p, '#F4EAD2', 5)
    # 牛（右向きに立つ）
    T = lambda L: [(c + x * p, c - y * p) for x, y in L]  # noqa: E731
    ink = '#A9705A'
    D.polygon(T([(-.78, .22), (-.62, .40), (-.20, .38), (.18, .46), (.42, .58), (.62, .66), (.74, .60), (.92, .40), (.96, .26), (.86, .18), (.70, .20), (.60, .08), (.52, -.10), (.48, -.22), (.10, -.26), (-.36, -.22), (-.62, -.24), (-.76, -.06)]), fill=ink)
    for x0, x1, k in ((-.72, -.56, -.05), (-.50, -.36, .08), (.20, .34, -.04), (.40, .54, .10)):
        D.polygon(T([(x0, -.05), (x1, -.05), (x1 + k * .6, -.42), (x1 + k, -.78), (x0 + k + .02, -.78), (x0 + k * .5, -.42)]), fill=ink)
    D.line(T([(-.76, .20), (-.92, .30), (-.98, .10), (-.94, -.18), (-.99, -.34)]), fill=ink, width=int(.05 * p), joint='curve')
    D.line(T([(.62, .62), (.60, .80), (.70, .92)]), fill='#7C4A3A', width=int(.07 * p), joint='curve'); D.line(T([(.74, .58), (.86, .74), (.98, .82)]), fill='#7C4A3A', width=int(.07 * p), joint='curve')
    D.ellipse([c + .72 * p, c - .46 * p, c + .77 * p, c - .41 * p], fill='#F6EFDF')
    a = np.asarray(im.resize((N, N), Image.LANCZOS), np.float32) / 255
    X, Y = grid(m); n = noise(5); n1, n2, _ = n
    # 小さな石の目地
    t = .10; row = np.floor(Y / t); e = np.minimum(np.minimum(Y % t, t - Y % t), np.minimum((X + (row % 2) * t / 2) % t, t - (X + (row % 2) * t / 2) % t))
    h = np.random.default_rng(3).uniform(.955, 1.03, (200, 200))[(row % 200).astype(int), (np.floor((X + (row % 2) * t / 2) / t) % 200).astype(int)]
    r = np.hypot(X - m / 2, Y - m / 2)
    a = a * np.where(r < 3.92, h, 1)[..., None]
    a = np.where((r < 3.92)[..., None], a * (1 - .10 * np.clip((.012 - e) / .012, 0, 1))[..., None], a)
    a = mix(a, hexc('#CDBFAA'), (vene(n1, n2) * .22 * (r > 3.92))[..., None])
    a = a * (.96 + .07 * n1)[..., None]
    out(np.roll(a, N // 4, axis=0), 'mosaico', 84)


def file_(X, Y, m, rows, r):
    ex, ey, idx, k, y = np.zeros_like(X), np.zeros_like(X), np.zeros(X.shape, int), 0, 0.0
    for h, off, ws in rows:
        on_r = (Y >= y) & (Y < y + h); q = (X - off) % m; a = 0.0
        for w in ws:
            on = on_r & (q >= a) & (q < a + w)
            ex[on] = np.minimum(q - a, a + w - q)[on]; ey[on] = np.minimum(Y - y, y + h - Y)[on]; idx[on] = k
            a += w; k += 1
        y += h
    return np.minimum(ex, ey), r.uniform(0, 1, k)[idx], r.uniform(0, 1, k)[idx]


def pietra(m=3.0):
    X, Y = grid(m); n = noise(10); n1, n2, _ = n; r = np.random.default_rng(4)
    rows = [(.375, float(r.uniform(0, 3)), tuple(np.array(w) * m / sum(w))) for w in r.uniform(.7, 1.3, (8, 4)).tolist()]
    e, h1, h2 = file_(X, Y, m, rows, r)
    c = mix(hexc('#9C98A0'), hexc('#7C7984'), h1[..., None]); c = mix(c, hexc('#A08B86'), ((h2 > .78) * .5)[..., None])
    out(finish(c * (.90 + .2 * n2)[..., None], e + (n2 - .5) * .010, n, '#54515A', .011, .85), 'pietra', 74)


def piazza(m=4.0):
    X, Y = grid(m); n = noise(15); n1, n2, _ = n; r = np.random.default_rng(6)
    e, h1, h2 = file_(X, Y, m, [(.5, .25 * (i % 2) * 4 / 4, (1.0,) * 4) for i in range(8)], r)
    white = mix(hexc('#DDD7D3'), hexc('#CBC4C1'), h1[..., None]); grey = mix(hexc('#8B8790'), hexc('#777480'), h2[..., None]); red = mix(hexc('#B08C84'), hexc('#9E7A73'), h1[..., None])
    x, y = X - m / 2, Y - m / 2; d1, dinf = np.abs(x) + np.abs(y), np.maximum(np.abs(x), np.abs(y))
    c = np.where((dinf > 1.80)[..., None], grey, white)
    c = np.where(((d1 < 1.55) & (d1 > 1.28))[..., None], grey, c); c = np.where((d1 < .62)[..., None], red, c)
    out(finish(c, e, n, '#6B6770', .008, .7), 'piazza', 76)


def lastra(m=3.0):
    X, Y = grid(m); n = noise(20); n1, n2, _ = n; r = np.random.default_rng(9)
    e, h1, h2 = file_(X, Y, m, [(.75, 0.0, (1.5, 1.5)), (.75, .75, (1.5, 1.5))] * 2, r)
    c = mix(hexc('#EEE8E0'), hexc('#DDD3CB'), h1[..., None]); c = mix(c, hexc('#E3C9BE'), ((h2 > .6) * .40)[..., None])
    c = mix(c, hexc('#A9A3A2'), (vene(n1, n2, .02) * .35)[..., None])
    out(finish(c, e + (n2 - .5) * .008, n, '#8C8680', .010, .8), 'lastra', 76)


def navata(m=4.0):
    X, Y = grid(m); n = noise(25); n1, n2, _ = n
    s = 2.0; x, y = X % s - s / 2, Y % s - s / 2; r = np.hypot(x, y); a = np.arctan2(y, x)
    white, black, red = (mix(hexc(p), hexc(q), n1[..., None]) for p, q in (('#DCCDBA', '#C9B9A4'), ('#7A6C6A', '#665A5A'), ('#A8705F', '#94604F')))
    c = black.copy()
    pet = .46 + .34 * np.abs(np.cos(2 * a)) ** 1.6
    c = np.where((r < pet)[..., None], white, c); c = np.where((r < pet - .13)[..., None], red, c); c = np.where((r < pet - .24)[..., None], white, c)
    c = np.where((r < .20)[..., None], black, c); c = np.where((r < .11)[..., None], white, c)
    X2, Y2 = np.abs(x) - 1, np.abs(y) - 1; rc = np.hypot(X2, Y2); ac = np.arctan2(Y2, X2)
    pc = .26 + .12 * np.cos(4 * ac)
    c = np.where((rc < pc)[..., None], white, c); c = np.where((rc < pc - .10)[..., None], red, c)
    e = np.minimum.reduce([np.abs(r - pet), np.abs(rc - pc), np.minimum(1 - np.abs(x), 1 - np.abs(y)) + .004])
    c = mix(c, hexc('#B9A999'), (vene(n1, n2) * .20)[..., None])
    out(finish(c, e, n, '#5A4C48', .006, .6), 'navata', 78)


if __name__ == '__main__':
    for f in (marmo, mosaico, pietra, piazza, lastra, navata):
        f()
