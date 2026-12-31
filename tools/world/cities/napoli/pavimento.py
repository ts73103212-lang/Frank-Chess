"""ナポリの石だたみ（バゾリ）。ヴェスヴィオの溶岩を切った、大きな灰色の板石。ななめにしかれ、すりへって光る。1枚=3.2m。
    CITY=napoli python cities/napoli/pavimento.py"""
import os
import sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
from paint import TEX, fbm, hexc, mix, save  # noqa: E402

size, m = 1024, 3.2
Y, X = np.meshgrid((np.arange(size) + .5) / size, (np.arange(size) + .5) / size, indexing='ij')
# 45度の向き。(x+y) と (x-y) は、どちらも1周すると整数だけずれるので、つぎ目が出ない
A, B = (X + Y) * 4, (X - Y) * 2.0
row = np.floor(A).astype(int)
fb = B * 1.5 + (row % 2) * .5 + np.array([0, .13, -.08, .05])[row % 4]
col = np.floor(fb).astype(int)
idx = ((row % 4) * 7 + (col % 3) * 3 + (row % 8 // 4) * 11 * 0) % 28
u, v = fb - col, A - row
ex = np.minimum(u, 1 - u) * m / (3.0 * np.sqrt(2)); ey = np.minimum(v, 1 - v) * m / (4 * np.sqrt(2))
r = np.random.default_rng(7)
h1, h2 = r.uniform(0, 1, 28)[idx], r.uniform(0, 1, 28)[idx]
n1, n2, n3 = fbm(size, size, 1.6, 51, 3), fbm(size, size, 1.1, 52, 14), fbm(size, size, .7, 53, 70)
c = mix(hexc('#9C948E'), hexc('#867F7C'), h1[..., None])
c = mix(c, hexc('#A89C8C'), ((h2 > .72) * .55)[..., None])
c = mix(c, hexc('#7C7A80'), ((h2 < .22) * .5)[..., None])
c = c * (.90 + .20 * n1)[..., None] * (.93 + .14 * n2)[..., None] * (.95 + .10 * n3)[..., None]
e = np.minimum(ex, ey) + (n2 - .5) * .018
c = c * (1 + .08 * np.clip((e - .08) / .14, 0, 1))[..., None]
c = c * (1 - .16 * np.clip((.05 - e) / .05, 0, 1) ** 2)[..., None]
c = mix(c, hexc('#5A5250') * (.85 + .3 * n2)[..., None], (np.clip((.013 - e) / .008, 0, 1) * .85)[..., None])
p = save(c, os.path.join(TEX, 'napoli_basolo.jpg'), 80)
print(p, os.path.getsize(p))
