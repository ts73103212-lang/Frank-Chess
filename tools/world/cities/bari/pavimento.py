"""バーリの石だたみ（キアンケ）。大きさのちがう四角い白い石が、すりへって光っている。1枚=3.0m。
    CITY=bari python cities/bari/pavimento.py"""
import os
import sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
from paint import TEX, fbm, hexc, mix, save  # noqa: E402

size, m = 1024, 3.0
Y, X = np.meshgrid((np.arange(size) + .5) / size * m, (np.arange(size) + .5) / size * m, indexing='ij')
rows = [(.46, 0.0, (.62, .88, .52, .98)), (.62, .30, (.94, .60, .78, .68)), (.40, .12, (.72, .50, 1.04, .74)), (.56, .55, (.86, .92, .54, .68)), (.44, .22, (.56, .80, .66, .98)), (.52, .70, (1.02, .62, .82, .54))]
r = np.random.default_rng(14)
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
c = mix(hexc('#DDD2BE'), hexc('#CBBEA6'), h1[..., None])
c = mix(c, hexc('#D6C3A6'), ((h2 > .74) * .6)[..., None])
c = mix(c, hexc('#C2BDB4'), ((h2 < .20) * .6)[..., None])
c = c * (.92 + .16 * n1)[..., None] * (.94 + .12 * n2)[..., None] * (.96 + .08 * n3)[..., None]
e = np.minimum(ex, ey) + (n2 - .5) * .016
c = c * (1 + .05 * np.clip((e - .10) / .15, 0, 1))[..., None]            # まん中ほど、すりへって明るい
c = c * (1 - .15 * np.clip((.06 - e) / .06, 0, 1) ** 2)[..., None]
c = mix(c, hexc('#8B7B63') * (.85 + .3 * n2)[..., None], (np.clip((.014 - e) / .008, 0, 1) * .85)[..., None])
p = save(c, os.path.join(TEX, 'bari_chianca.jpg'), 80)
print(p, os.path.getsize(p))
