"""望遠鏡から見る湾の絵（2048×512）。左にヴェスヴィオ山とポンペイの町のあと、右にカプリ島と青の洞窟。
python golfo.py → public/assets/textures/napoli_golfo.webp"""
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, map_coordinates

W, H, S = 2048, 512, 2
w, h = W * S, H * S
r = np.random.default_rng(4)
SEA = .60                                                  # 水平線


def ramp(cols, t):
    k = np.linspace(0, 1, len(cols)); c = np.array([[int(q[i:i + 2], 16) for i in (1, 3, 5)] for q in cols], float)
    return np.stack([np.interp(t, k, c[:, i]) for i in range(3)], -1)


def noise(n, k, seed):
    q = np.random.default_rng(seed).normal(size=k + 3); x = np.linspace(0, k, n); i = x.astype(int); f = x - i; f = f * f * (3 - 2 * f)
    return q[i] * (1 - f) + q[i + 1] * f


Y, X = np.mgrid[0:h, 0:w].astype(np.float32); y, x = Y / h, X / w
im = ramp(['#6a5fa8', '#c77fa6', '#f7ab7e', '#ffdca0'], np.clip(y / SEA, 0, 1))
for i in range(9):                                           # うすい雲
    cy, cx, sx = r.uniform(.06, .36), r.uniform(0, 1), r.uniform(.06, .16)
    a = np.exp(-((x - cx) / sx) ** 2 - ((y - cy - .012 * np.sin(x * 60 + i)) / .022) ** 2)[..., None] * .5
    im = im * (1 - a) + np.array([255, 214, 190]) * a
im = Image.fromarray(im.astype(np.uint8))


def ridge(top, bottom, cols, light=0.0):
    """稜線 top(x)（0〜1 の高さ）から下を、上から下への色でぬる。light は、右からの光の強さ"""
    global im
    t = np.asarray(top)[None, :]; m = np.clip((y - t) * h, 0, 1) * (y < bottom)
    k = np.clip((y - t) / max(1e-3, bottom - np.min(top)), 0, 1)
    c = ramp(cols, k)
    if light:
        g = gaussian_filter(np.gradient(gaussian_filter(np.asarray(top), 26)), 26) * w
        c = c * (1 + light * (np.clip(g * .16, -.42, .42)[None, :] + ROCK * .5))[..., None]
    a = np.array(im, float); im = Image.fromarray(np.clip(a * (1 - m[..., None]) + c * m[..., None], 0, 255).astype(np.uint8))


q_ = np.random.default_rng(12)
ROCK = np.zeros((h // 2, w // 2), np.float32)                # 岩はだ。たてに長い、しわ
for sy, sx, k in ((60, 26, 1), (26, 11, .7), (10, 5, .45)):
    n_ = gaussian_filter(q_.normal(size=ROCK.shape).astype(np.float32), (sy, sx)); ROCK += k * n_ / n_.std()
jj, ii = np.mgrid[0:h, 0:w].astype(np.float32)
ROCK = np.clip(map_coordinates(ROCK, [jj / 2, (ii + 60 * np.sin(jj / 90 + ii / 300)) / 2], order=1, mode='wrap') / 2.2, -1, 1)
xs = np.linspace(0, 1, w)
far = SEA - .045 - .035 * np.exp(-((xs - .58) / .16) ** 2) - .008 * noise(w, 60, 2)
ridge(far, SEA, ['#a582a8', '#c79aa6'])                      # ソレント半島
cone = .43 * np.exp(-np.abs(xs - .135) * 13.5); cone = np.minimum(cone, .352 + .006 * noise(w, 200, 31))
somma = .37 * np.exp(-np.abs(xs - .045) * 14); somma = np.minimum(somma, .270 + .010 * noise(w, 110, 32) + .004 * noise(w, 300, 33))
ves = SEA - np.maximum(np.maximum(cone, somma), .012) - .004 * noise(w, 160, 3)
ves = np.where(xs < .42, ves, SEA + .1)
ridge(ves, SEA, ['#7d5670', '#94606c', '#a8776e', '#8f8a62'], .55)
im = im.convert('RGB'); d = ImageDraw.Draw(im)
# 山すその町と、ポンペイの柱
for i in range(420):
    a = r.uniform(.0, .36); b = r.uniform(.006, .016) * h; q = SEA * h - r.uniform(0, .030) * h * (1 - a * 1.6)
    c = ['#f3d9b8', '#e6b896', '#f7e6cc', '#d99c80'][int(r.integers(4))]; e = r.uniform(.004, .009) * h * 1.6
    d.rectangle([a * w, q - b, a * w + e, q], fill=c)
    if r.uniform() < .35:
        d.rectangle([a * w + e * .3, q - b * .7, a * w + e * .6, q - b * .35], fill='#ffcf6a')
gx, gy = .092 * w, (SEA + .030) * h                         # ポンペイ。前の低い丘に、くずれた柱と門
d.ellipse([gx - 900, gy - 46, gx + 330, gy + 96], fill='#8d8a55'); d.ellipse([gx - 900, gy - 50, gx + 270, gy + 52], fill='#a39a62')
for i, t in enumerate((78, 92, 60, 96, 96, 40, 88, 70, 30)):
    q = gx - 190 + i * 40
    d.rectangle([q, gy - 20 - t, q + 15, gy - 12], fill='#f0dcb6'); d.rectangle([q + 9, gy - 20 - t, q + 15, gy - 12], fill='#c79f7c')
    if t > 65:
        d.rectangle([q - 4, gy - 27 - t, q + 19, gy - 19 - t], fill='#f7e8c8')
d.rectangle([gx - 74, gy - 131, gx + 6, gy - 119], fill='#f2dfba'); d.polygon([(gx - 78, gy - 131), (gx + 10, gy - 131), (gx - 34, gy - 156)], fill='#e6cda2')
for i in range(5):
    q = gx + 176 + i * 9
    d.rectangle([q, gy - 30 - 7 * (5 - i), q + 9, gy - 14], fill='#d9bd92')
# 海
a = np.array(im, float); m = np.clip((y - SEA) * h, 0, 1)
hill = ((X - gx + 285) / 615) ** 2 + ((Y - gy - 25) / 71) ** 2 < 1
sea = ramp(['#f2b98a', '#a97fa0', '#54609c', '#2c4a86'], np.clip((y - SEA) / (1 - SEA), 0, 1) ** .7)
wv = np.sin(y ** 2 * 900 + noise(w, 90, 8)[None, :] * 3) * np.sin(x * 420 + y * 300)
sea += np.clip(wv, 0, 1)[..., None] * np.array([46, 34, 22]) * (.35 + y)[..., None]
m = (m * ~hill)[..., None]; im = Image.fromarray(np.clip(a * (1 - m) + sea * m, 0, 255).astype(np.uint8))
# カプリ島（大きく）
cap = .40 * np.exp(-((xs - .805) / .050) ** 2) + .47 * np.exp(-((xs - .925) / .062) ** 2) + .16 * np.clip(1 - ((xs - .87) / .15) ** 2, 0, 1) ** .4
cap = np.where(np.abs(xs - .87) < .15, cap, -.2)
top = .74 - cap - .010 * noise(w, 220, 11) - .006 * noise(w, 700, 12)
ridge(top, .745, ['#8f7a78', '#a58a78', '#c2a184', '#a8896f'], .75)
a = np.array(im, float)                                    # 山の緑
g_ = np.clip(ROCK * .9 + .1, 0, 1) * np.clip((y - top[None, :]) * 12, 0, 1) * (y > top[None, :]) * np.clip((.70 - y) * 9, 0, 1)
a = a * (1 - g_[..., None] * .55) + np.array([92, 112, 74]) * g_[..., None] * .55
im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im)
for i in range(26):                                         # 山の上の白い町
    c = .868 + r.normal(0, .014); q = np.interp(c, xs, top) * h + r.uniform(4, 34); e = r.uniform(9, 17)
    d.rectangle([c * w, q - e * .8, c * w + e, q], fill=['#fff1d8', '#ffe2c0'][i % 2])
for cx, s in ((.752, 1.0), (.738, .7), (.727, .45)):        # とがった岩（ファラリオーニ）
    q = .748 * h; d.polygon([(cx * w - 30 * s, q), (cx * w - 14 * s, q - 100 * s), (cx * w + 6 * s, q - 122 * s), (cx * w + 34 * s, q)], fill='#8a6d68'); d.polygon([(cx * w + 6 * s, q - 122 * s), (cx * w + 34 * s, q), (cx * w + 4 * s, q)], fill='#c09a80')
# 青の洞窟。岩の足もとの低い口から、青い光がもれる
cx, cy = .882 * w, .742 * h
L = Image.new('RGB', im.size); e = ImageDraw.Draw(L)
e.ellipse([cx - 250, cy - 90, cx + 250, cy + 130], fill='#0a6fd0'); e.ellipse([cx - 120, cy - 60, cx + 120, cy + 70], fill='#1fa6ff')
L = L.filter(ImageFilter.GaussianBlur(46)); im = Image.fromarray(np.clip((lambda A, B: A * (1 - B.max(-1, keepdims=True) / 255 * .85) + B * .95)(np.array(im, float), np.array(L, float)), 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im)
d.polygon([(cx - 124, cy + 4), (cx - 104, cy - 54), (cx - 40, cy - 92), (cx + 44, cy - 88), (cx + 100, cy - 48), (cx + 122, cy + 4)], fill='#4c4152')
d.chord([cx - 82, cy - 66, cx + 82, cy + 74], 180, 360, fill='#0b63c8'); d.chord([cx - 62, cy - 48, cx + 62, cy + 56], 180, 360, fill='#1c9cf5'); d.chord([cx - 38, cy - 28, cx + 38, cy + 36], 180, 360, fill='#9be9ff')
for i in range(9):                                          # 水にうつる青い光
    t = i / 9; ww = 96 * (1 - t * .55); q = cy + 9 + i * 15
    d.rounded_rectangle([cx - ww + r.uniform(-14, 14), q, cx + ww + r.uniform(-14, 14), q + 6], 3, fill=['#8fe6ff', '#49bfff', '#2a93ea'][min(2, i // 3)])
bx, by = cx - 190, cy + 46                                  # 小舟が1そう
d.polygon([(bx - 52, by - 12), (bx + 52, by - 14), (bx + 36, by + 12), (bx - 38, by + 12)], fill='#f7efe0'); d.polygon([(bx - 52, by - 12), (bx + 52, by - 14), (bx + 49, by - 6), (bx - 49, by - 4)], fill='#c8402f')
for bx, by, s in ((.36, .72, 1.5), (.53, .67, 1.0), (.64, .80, 1.9)):
    q, z = bx * w, by * h
    d.polygon([(q - 30 * s, z), (q + 34 * s, z), (q + 24 * s, z + 11 * s), (q - 22 * s, z + 11 * s)], fill='#7a4a38'); d.polygon([(q, z - 4), (q, z - 82 * s), (q + 32 * s, z - 6 * s)], fill='#fff0d6'); d.polygon([(q - 5, z - 4), (q - 5, z - 66 * s), (q - 24 * s, z - 6 * s)], fill='#f3cfae')
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../../public/assets/textures/napoli_golfo.webp')
im.resize((W, H), Image.LANCZOS).save(out, quality=82, method=6)
print(os.path.getsize(out))
