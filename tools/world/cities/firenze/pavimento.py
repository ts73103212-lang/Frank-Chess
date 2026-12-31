"""フィレンツェの石だたみ（ピエトラ・フォルテの、灰色がかった茶の長い敷石）。のみの細いすじが、ななめに入る。1枚=3.2m。
    CITY=firenze python cities/firenze/pavimento.py"""
import os
import sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
from paint import TEX, fbm, hexc, mix, save  # noqa: E402

size, m = 1024, 3.2
Y, X = np.meshgrid((np.arange(size) + .5) / size * m, (np.arange(size) + .5) / size * m, indexing='ij')
rows = [(.60, .10, (1.10, .84, 1.26)), (.44, .52, (.92, 1.32, .96)), (.62, .28, (1.30, .78, 1.12)), (.48, .86, (.82, 1.20, 1.18)), (.58, .40, (1.24, 1.02, .94)), (.48, .05, (.98, .90, 1.32))]
r = np.random.default_rng(23)
ex, ey, idx, k, y = np.zeros_like(X), np.zeros_like(X), np.zeros(X.shape, int), 0, 0.0
for h, off, ws in rows:
    on_r = (Y >= y) & (Y < y + h); q = (X - off) % m; a = 0.0
    for w in ws:
        on = on_r & (q >= a) & (q < a + w)
        ex[on] = np.minimum(q - a, a + w - q)[on]; ey[on] = np.minimum(Y - y, y + h - Y)[on]; idx[on] = k
        a += w; k += 1
    y += h
h1, h2 = r.uniform(0, 1, k)[idx], r.uniform(0, 1, k)[idx]
n1, n2, n3 = fbm(size, size, 1.6, 41, 3), fbm(size, size, 1.1, 42, 12), fbm(size, size, .7, 43, 60)
c = mix(hexc('#C3B6A2'), hexc('#A99D8B'), h1[..., None])
c = mix(c, hexc('#B99F80'), ((h2 > .72) * .55)[..., None])
c = mix(c, hexc('#9FA09B'), ((h2 < .24) * .55)[..., None])
c = c * (.91 + .18 * n1)[..., None] * (.93 + .14 * n2)[..., None] * (.95 + .10 * n3)[..., None]
sgn = np.where(h1 > .5, 1, -1)
riga = np.sin((X + sgn * Y) * 2 * np.pi / m * 40 + (n2 - .5) * 5)                       # のみのすじ
e = np.minimum(ex, ey) + (n2 - .5) * .014
c = c * (1 - .045 * np.clip(riga, 0, 1) * np.clip((e - .04) / .05, 0, 1) * (.4 + n1))[..., None]
c = c * (1 + .05 * np.clip((e - .10) / .15, 0, 1))[..., None]
c = c * (1 - .16 * np.clip((.055 - e) / .055, 0, 1) ** 2)[..., None]
c = mix(c, hexc('#6E6254') * (.85 + .3 * n2)[..., None], (np.clip((.013 - e) / .008, 0, 1) * .85)[..., None])
p = save(c, os.path.join(TEX, 'firenze_lastra.jpg'), 78)
print(p, os.path.getsize(p))
