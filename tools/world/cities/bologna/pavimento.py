"""ボローニャの石だたみ。赤れんが色と灰色の、小さな石を少しずらして並べる。1枚=2.8m。
    CITY=bologna python cities/bologna/pavimento.py"""
import os
import sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
from paint import TEX, fbm, hexc, mix, save  # noqa: E402

size, m = 1024, 2.8
Y, X = np.meshgrid((np.arange(size) + .5) / size * m, (np.arange(size) + .5) / size * m, indexing='ij')
NR, NC = 14, 8                                        # 1段 .20 m、1枚 .35 m
r = np.random.default_rng(21)
n1, n2, n3 = fbm(size, size, 1.6, 51, 3), fbm(size, size, 1.1, 52, 12), fbm(size, size, .7, 53, 60)
h, w = m / NR, m / NC
j = np.floor(Y / h).astype(int) % NR
q = (X - (j % 2) * w / 2) % m
i = np.floor(q / w).astype(int) % NC
ex, ey = np.minimum(q % w, w - q % w), np.minimum(Y % h, h - Y % h)
a, b = r.uniform(0, 1, (NR, NC))[j, i], r.uniform(0, 1, (NR, NC))[j, i]
c = mix(hexc('#C98B6B'), hexc('#B4715A'), a[..., None])
c = mix(c, hexc('#AFA096'), ((b > .66) * .75)[..., None])     # 灰色の石
c = mix(c, hexc('#D9AE84'), ((b < .16) * .6)[..., None])
c = c * (.92 + .16 * n1)[..., None] * (.94 + .12 * n2)[..., None] * (.95 + .10 * n3)[..., None]
e = np.minimum(ex, ey) + (n2 - .5) * .012
c = c * (1 + .06 * np.clip((e - .03) / .05, 0, 1))[..., None]
c = mix(c, hexc('#7E5D4C') * (.85 + .3 * n2)[..., None], (np.clip((.011 - e) / .007, 0, 1) * .8)[..., None])
p = save(c, os.path.join(TEX, 'bologna_selciato.jpg'), 78)
print(p, os.path.getsize(p))
