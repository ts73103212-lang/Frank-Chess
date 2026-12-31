"""トリノの床3枚。どれも継ぎ目なし。
  torino_lastra … 広場と川べりの、灰色の大きな石（ルゼルナの石の感じ）。1枚=3.2m
  torino_passi  … 王宮前の8つの敷石。白と青みの灰色が、かわるがわる。1枚=2.9m（敷石2つ分）。横は、絵の左右のはしが敷石のまん中
  torino_marmo  … ガラス屋根の通りの、色石をはめた床。1枚=3.6m
    CITY=torino python cities/torino/pavimento.py"""
import os
import sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
from paint import TEX, fbm, hexc, mix, save  # noqa: E402


def grid(size, m):
    return np.meshgrid((np.arange(size) + .5) / size * m, (np.arange(size) + .5) / size * m)


def noise(size, k=0):
    return fbm(size, size, 1.6, 71 + k, 3), fbm(size, size, 1.1, 72 + k, 12), fbm(size, size, .7, 73 + k, 60)


def out(c, name, q):
    p = save(c, os.path.join(TEX, f'torino_{name}.jpg'), q)
    print(p, os.path.getsize(p))


def lastra(size=1024, m=3.2):
    X, Y = grid(size, m)
    r = np.random.default_rng(8)
    rows = [(.80, .0, (1.30, .90, 1.00)), (.80, .55, (1.02, 1.24, .94)), (.80, .25, (.92, 1.06, 1.22)), (.80, .8, (1.16, .88, 1.16))]
    ex, ey, idx, k, y = np.zeros_like(X), np.zeros_like(X), np.zeros(X.shape, int), 0, 0.0
    for h, off, ws in rows:
        on_r = (Y >= y) & (Y < y + h); q = (X - off) % m; a = 0.0
        for w in ws:
            on = on_r & (q >= a) & (q < a + w)
            ex[on] = np.minimum(q - a, a + w - q)[on]; ey[on] = np.minimum(Y - y, y + h - Y)[on]; idx[on] = k
            a += w; k += 1
        y += h
    h1, h2 = r.uniform(0, 1, k)[idx], r.uniform(0, 1, k)[idx]
    n1, n2, n3 = noise(size)
    c = mix(hexc('#C1BFB9'), hexc('#A9A8A4'), h1[..., None])
    c = mix(c, hexc('#B7AC9C'), ((h2 > .74) * .55)[..., None])
    c = mix(c, hexc('#9BA2A8'), ((h2 < .22) * .55)[..., None])
    c = c * (.92 + .16 * n1)[..., None] * (.93 + .14 * n2)[..., None] * (.94 + .12 * n3)[..., None]
    e = np.minimum(ex, ey) + (n2 - .5) * .010
    c = c * (1 + .05 * np.clip((e - .10) / .15, 0, 1))[..., None]
    c = c * (1 - .15 * np.clip((.05 - e) / .05, 0, 1) ** 2)[..., None]
    c = mix(c, hexc('#6C6A66') * (.85 + .3 * n2)[..., None], (np.clip((.012 - e) / .008, 0, 1) * .8)[..., None])
    out(c, 'lastra', 76)


def passi(size=1024, m=2.9):
    s = m / 2
    X, Y = grid(size, m)
    x = (X + s / 2) % s - s / 2                    # 敷石のまん中が 0
    col = np.floor((X + s / 2) / s).astype(int) % 2
    v = m - Y                                      # 絵の下が 0
    row = np.floor(v / s).astype(int); y = v - (row + .5) * s
    white = (row + col) % 2 == 0
    n1, n2, n3 = noise(size, 10)
    c = np.where(white[..., None], mix(hexc('#F2EDE1'), hexc('#DED6C6'), n1[..., None]), mix(hexc('#8891A0'), hexc('#6D7686'), n1[..., None]))
    vena = np.clip(1 - np.abs(n1 - .5 + (n2 - .5) * .35) / .018, 0, 1)
    c = mix(c, np.where(white[..., None], hexc('#B9B2A6'), hexc('#B4BCC8')), (vena * .35)[..., None])
    d = np.maximum(np.abs(x), np.abs(y))
    rim = (d > .575) & (d < .615)                  # 細い金色のふち
    c = mix(c, hexc('#C99F4C'), (rim * .8)[..., None])
    c = c * (.95 + .10 * n3)[..., None]
    e = s / 2 - d + (n2 - .5) * .008
    c = c * (1 - .20 * np.clip((.05 - e) / .05, 0, 1) ** 2)[..., None]
    c = mix(c, hexc('#57544F'), (np.clip((.014 - e) / .008, 0, 1) * .85)[..., None])
    out(c, 'passi', 78)


def marmo(size=1024, m=3.6):
    X, Y = grid(size, m)
    n1, n2, n3 = noise(size, 20)
    s = m / 2
    x, y = (X % s) - s / 2, (Y % s) - s / 2
    k = (np.floor(X / s) + np.floor(Y / s)).astype(int) % 2
    crema, rosso, grigio, nero = (hexc(q) for q in ('#EFE6D4', '#B4705A', '#A9A79F', '#5B5A5E'))
    c = np.broadcast_to(crema, (*X.shape, 3)).copy() * (.95 + .10 * n1)[..., None]
    a, b = np.abs(x), np.abs(y)
    rombo = a + b
    c = np.where((rombo < .72)[..., None], np.where(k[..., None] == 0, rosso, grigio), c)
    c = np.where((rombo < .40)[..., None], crema * .98, c)
    c = np.where((np.hypot(x, y) < .15)[..., None], nero, c)
    d = np.maximum(a, b)
    c = np.where((d > s / 2 - .13)[..., None], grigio * .95, c)
    c = np.where(((a > s / 2 - .13) & (b > s / 2 - .13))[..., None], rosso, c)
    vena = np.clip(1 - np.abs(n1 - .5 + (n2 - .5) * .4) / .02, 0, 1)
    c = mix(c, c * .82, (vena * .5)[..., None])
    c = c * (.94 + .12 * n2)[..., None] * (.97 + .06 * n3)[..., None]
    for e in (np.abs(rombo - .72) / 1.414, np.abs(rombo - .40) / 1.414, np.abs(d - (s / 2 - .13)), s / 2 - d):
        c = c * (1 - .38 * np.clip((.009 - e) / .006, 0, 1))[..., None]
    out(c, 'marmo', 76)


lastra(); passi(); marmo()
