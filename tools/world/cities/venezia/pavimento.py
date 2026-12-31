"""ヴェネツィアの床2枚。マゼーニ（灰色の粗面岩の板石。長さの向きは東西）と、船着き場・読書台の板。
    CITY=venezia python cities/venezia/pavimento.py"""
import os
import sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
from paint import TEX, fbm, hexc, mix, save  # noqa: E402

size = 1024
Y, X = np.meshgrid((np.arange(size) + .5) / size, (np.arange(size) + .5) / size, indexing='ij')
r = np.random.default_rng(11)


def masegni():
    m, rows = 3.2, 8
    A = Y * rows; row = np.floor(A).astype(int); v = A - row
    cut = [np.sort((np.arange(4) + r.uniform(-.16, .16, 4)) / 4 + (.125 if k % 2 else 0)) for k in range(rows)]
    ex, idx = np.zeros((size, size)), np.zeros((size, size), int)
    for k in range(rows):
        c = np.r_[cut[k] - 1, cut[k], cut[k] + 1]; x = X[row == k]
        i = np.searchsorted(c, x) - 1
        ex[row == k] = np.minimum(x - c[i], c[i + 1] - x) * m; idx[row == k] = k * 4 + i % 4
    ey = np.minimum(v, 1 - v) * m / rows
    h1, h2 = r.uniform(0, 1, 32)[idx], r.uniform(0, 1, 32)[idx]
    n1, n2, n3 = fbm(size, size, 1.6, 61, 3), fbm(size, size, 1.1, 62, 14), fbm(size, size, .7, 63, 70)
    c = mix(hexc('#B3AFAA'), hexc('#989693'), h1[..., None])
    c = mix(c, hexc('#BFB2A0'), ((h2 > .70) * .6)[..., None])
    c = mix(c, hexc('#8D9499'), ((h2 < .24) * .5)[..., None])
    c = c * (.90 + .20 * n1)[..., None] * (.92 + .16 * n2)[..., None] * (.94 + .12 * n3)[..., None]
    e = np.minimum(ex, ey) + (n2 - .5) * .020
    c = c * (1 + .07 * np.clip((e - .07) / .12, 0, 1))[..., None] * (1 - .15 * np.clip((.05 - e) / .05, 0, 1) ** 2)[..., None]
    return mix(c, hexc('#625C58') * (.85 + .3 * n2)[..., None], (np.clip((.012 - e) / .008, 0, 1) * .85)[..., None])


def assi():
    m, rows = 2.4, 12
    A = Y * rows; row = np.floor(A).astype(int); v = A - row
    off = r.uniform(0, 1, rows)[row]; f = (X + off) * 2 % 2; i = np.floor(f).astype(int); u = f - i
    idx = row * 2 + i
    g = fbm(size, size, 1.0, 71, 6)
    grain = np.sin((v * 9 + g * 5 + r.uniform(0, 6, 24)[idx]) * 2.2) * .5 + .5
    n2, n3 = fbm(size, size, 1.1, 72, 18), fbm(size, size, .7, 73, 80)
    h1, h2 = r.uniform(0, 1, 24)[idx], r.uniform(0, 1, 24)[idx]
    c = mix(hexc('#B8946A'), hexc('#987350'), h1[..., None])
    c = mix(c, hexc('#A79A88'), ((h2 > .66) * .5)[..., None])
    c = c * (.88 + .16 * grain)[..., None] * (.92 + .16 * n2)[..., None] * (.94 + .12 * n3)[..., None]
    ex, ey = np.minimum(u, 1 - u) * m / 2, np.minimum(v, 1 - v) * m / rows
    c = mix(c, hexc('#4B372A')[None, None], (np.clip((.009 - np.minimum(ey, ex + .003)) / .006, 0, 1) * .85)[..., None])
    for s in (0, 1):                                   # くぎ
        for t in (.25, .75):
            d = np.hypot((u - (.035 if s == 0 else .965)) * m / 2, (v - t) * m / rows)
            c = mix(c, hexc('#55483F')[None, None], (np.clip((.010 - d) / .004, 0, 1) * .8)[..., None])
    return c


for n, f, q in (('venezia_masegni', masegni, 78), ('venezia_assi', assi, 72)):
    p = save(f(), os.path.join(TEX, n + '.jpg'), q)
    print(p, os.path.getsize(p))
