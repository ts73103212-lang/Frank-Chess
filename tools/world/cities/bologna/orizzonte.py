"""ボローニャの遠景3枚。昼の街（丘の窓と市場の屋根ごしに、二本の塔と、丘の上の聖堂）、夕方の広場の空、塔のてっぺんからの夕方の街。"""
import math
import numpy as np
import bl
import plan
from bl import box, lathe, mesh
from mathutils import Vector

r = np.random.default_rng(41)
ROSSI = ('#D9774F', '#E8A565', '#C9603F', '#EBC083', '#DE8F68', '#E3B276')


def colori(pan, M):
    """家の壁を、赤とオレンジに"""
    img = pan.winimg()
    for i, c in enumerate(ROSSI):
        M[f'w{i}'] = pan.hazy(pan.wallmat(f'bw{i}', c, img), 2100)
    M['roof0'] = pan.hazy(bl.material('br0', '#CB6A44', '#B05536', .5, stain=.4, stain_scale=.1, grain=.12), 2100)
    M['roof1'] = pan.hazy(bl.material('br1', '#B95A3A', '#9E4A30', .5, stain=.4, stain_scale=.1, grain=.12), 2100)
    M['torre'] = pan.hazy(bl.material('btw', '#C4704A', '#A85A3B', .25, stain=.4, stain_scale=.06, grain=.10), 2300)
    M['santo'] = pan.hazy(bl.material('bsl', '#E0906A', '#CF7C58', .10, stain=.3, stain_scale=.05, grain=0), 3200)
    M['cupola'] = pan.hazy(bl.material('bcu', '#8FA9A0', '#7C978F', .10, stain=.3, stain_scale=.05, grain=0), 3200)


def torre(pan, M, az, d, w, h, base, lean=0.0, rast=.86, merli=True):
    """遠くの塔。lean は、右へかたむく量（高さに対する割合）"""
    c = pan.pol(az, d, base); a = math.radians(-az)
    X, Y = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    Q = lambda x, y, z, k: tuple(c + X * (x * w / 2 * k + lean * z) + Y * (y * w / 2 * k) + Vector((0, 0, z)))  # noqa: E731
    v = [Q(x, y, -30, 1) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + [Q(x, y, h, rast) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    mesh('t', v, [(0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7), (4, 5, 6, 7)], M['torre'], 'far')
    for z in (h * .35, h * .55, h * .75, h * .9):
        mesh('w', [Q(-.10, -1.02, z, rast), Q(.10, -1.02, z, rast), Q(.10, -1.02, z + w * .28, rast), Q(-.10, -1.02, z + w * .28, rast)], [(0, 1, 2, 3)], M['dark'], 'far')
    if merli:
        k = rast * 1.10
        v = [Q(x, y, z, k) for z in (h - w * .10, h + w * .12) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        mesh('m', v, [(0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7), (4, 5, 6, 7)], M['torre'], 'far')
        k = rast * .55
        v = [Q(x, y, z, k) for z in (h, h + w * .75) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + [Q(0, 0, h + w * 1.15, 1)]
        mesh('l', v, [(0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7), (4, 5, 8), (5, 6, 8), (7, 4, 8)], M['torre'], 'far')


def colle(pan, M, az, d, h, w, base):
    """聖堂ののる丘"""
    n, v = 60, []
    for i in range(n + 1):
        a = az - w + 2 * w * i / n
        e = h * math.exp(-((a - az) / (w * .42)) ** 2) + 3 * math.sin(i * 1.3)
        v += [tuple(pan.pol(a, d * .72, base)), tuple(pan.pol(a, d, base + max(2, e)))]
    mesh('colle', v, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)], M['hill2'], 'far', smooth=True)


def san_luca(pan, M, az, d, s, base, h, giu=16):
    """丘の上の、まるい聖堂と、そこまで登る長い回廊"""
    M['hill2'] = pan.hazy(bl.material('bh2', '#7F9A58', '#64824A', .02, stain=.4, stain_scale=.01, grain=.1), 2600)
    colle(pan, M, az, d, h, 26, base)
    c = pan.pol(az, d * .985, base + h - s * .12)
    lathe([(1.25 * s, -s), (1.25 * s, .55 * s), (1.32 * s, .58 * s), (1.32 * s, .66 * s), (.98 * s, .72 * s), (.98 * s, 1.18 * s), (1.06 * s, 1.22 * s), (1.0 * s, 1.30 * s)], c, M['santo'], 'far', 28)
    lathe([(1.0 * math.cos(t) * s, (1.28 + .82 * math.sin(t)) * s) for t in np.linspace(0, 1.38, 12)] + [(.19 * s, 2.12 * s), (.19 * s, 2.42 * s), (.03 * s, 2.62 * s), (0, 2.70 * s)], c, M['cupola'], 'far', 28)
    lathe([(1.9 * s, -s), (1.9 * s, .16 * s), (1.98 * s, .19 * s), (1.98 * s, .25 * s), (1.2 * s, .40 * s)], c, M['santo'], 'far', 28)
    for i in range(13):                                # 回廊のアーチ
        a = math.pi + math.pi * (i + .5) / 13 + math.radians(-az)
        q = c + Vector((math.cos(a) * 1.915 * s, math.sin(a) * 1.915 * s, 0)); t = Vector((-math.sin(a), math.cos(a), 0)) * .11 * s
        mesh('w', [tuple(q - t + Vector((0, 0, -.42 * s))), tuple(q + t + Vector((0, 0, -.42 * s))), tuple(q + t + Vector((0, 0, .08 * s))), tuple(q - t + Vector((0, 0, .08 * s)))], [(0, 1, 2, 3)], M['dark'], 'far')
    n, P = 26, []                                      # 丘を登る回廊。ジグザグに
    for i in range(n + 1):
        t = i / n
        a = az - giu * (1 - t) + 1.5 * math.sin(t * 13) * (1 - t)
        e = h * math.exp(-((a - az) / (26 * .42)) ** 2) if t > .0 else 0
        f = .80 + .17 * t
        P.append(pan.pol(a, d * f, base + e * (f - .72) / .28 + 2))
    hh = s * .34
    v = []
    for p in P:
        v += [tuple(p), tuple(p + Vector((0, 0, hh))), tuple(p * 1.012 + Vector((0, 0, hh * 1.35)))]
    k = [(3 * i, 3 * i + 3, 3 * i + 4, 3 * i + 1) for i in range(n)]
    mesh('salita', v, k, M['santo'], 'far'); mesh('salita_t', v, [(3 * i + 1, 3 * i + 4, 3 * i + 5, 3 * i + 2) for i in range(n)], M['roof0'], 'far')


def san_petronio(pan, M, az, d, s, base):
    """大きな聖堂。下が石、上がれんがのままの正面"""
    c = pan.pol(az, d, base); a = math.radians(-az)
    X, Y = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    Q = lambda x, y, z: tuple(c + X * x * s + Y * y * s + Vector((0, 0, z * s)))  # noqa: E731
    f = lambda x: 1.62 - .22 * abs(x) / .40 if abs(x) <= .40 else 1.02 - .20 * (abs(x) - .40) / .60  # noqa: E731  まん中の高い段と、両わきの低い段
    xs = [-1, -.401, -.4, 0, .4, .401, 1]
    v = []
    for x in xs:
        v += [Q(x, 0, -1), Q(x, 0, .62), Q(x, 0, f(x)), Q(x, 3.2, f(x))]
    k = lambda j: [(4 * i + j, 4 * i + 4 + j, 4 * i + 5 + j, 4 * i + 1 + j) for i in range(6)]  # noqa: E731
    mesh('sp0', v, k(0), M['travert'], 'far'); mesh('sp1', v, k(1), M['torre'], 'far'); mesh('sp2', v, k(2), M['roof0'], 'far')
    for x, z, q in ((0, 1.18, .10), (-.7, .78, .075), (.7, .78, .075)):      # まるい窓
        mesh('w', [Q(x + q * math.cos(t), -.01, z + q * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 12, endpoint=False)], [tuple(range(12))], M['dark'], 'far')
    for x, w, h in ((0, .16, .52), (-.7, .11, .36), (.7, .11, .36)):
        mesh('w', [Q(x - w, -.01, -.2), Q(x + w, -.01, -.2), Q(x + w, -.01, h * .7), Q(x, -.01, h), Q(x - w, -.01, h * .7)], [(0, 1, 2, 3, 4)], M['dark'], 'far')


def terra(pan, M, b):
    mesh('ground', [tuple(pan.pol(a, 3000, b)) for a in range(-95, 96, 10)] + [(60, -10, b), (-60, -10, b)], [tuple(range(22))], M['street'], 'far')


def portici(pan, M):
    b = -17
    colori(pan, M)
    pan.hills(M, -30, ((5600, 330, .9), (3600, 150, 2.6)))
    terra(pan, M, b)
    pan.city(M, 52, 900, 1250, b, gap=((-9, 5, 620),), trees=110)
    san_luca(pan, M, -9.5, 1150, 23, b, 180)
    torre(pan, M, 5.6, 150, 10.5, 96, b)                          # アジネッリ
    torre(pan, M, 1.0, 140, 10.5, 49, b, lean=-.075, rast=.97, merli=False)      # ガリゼンダ
    for az, d, w, h in ((-22, 260, 8, 44), (24, 300, 8, 50), (-41, 240, 8, 42), (39, 230, 8, 40)):
        torre(pan, M, az, d, w, h, b)
    san_petronio(pan, M, -3.2, 330, 24, b)


def torri(pan, M):
    b = -4
    colori(pan, M)
    pan.hills(M, -10, ((5600, 420, .9), (3600, 260, 2.6)))
    terra(pan, M, b)
    pan.city(M, 55, 700, 700, b, trees=40)
    for az, d, w, h in ((-24, 170, 8, 52), (17, 190, 8, 60), (36, 150, 8, 46), (-46, 200, 8, 50)):
        torre(pan, M, az, d, w, h, b)
    san_luca(pan, M, 28, 1500, 40, b, 330)


def cima(pan, M):
    b = -44
    colori(pan, M)
    pan.hills(M, -60, ((6400, 330, .9), (4200, 190, 2.6), (2900, 90, 4.4)))
    terra(pan, M, b)
    pan.city(M, 60, 1500, 1900, b, gap=((-13, 6, 1150),), trees=220)
    san_luca(pan, M, -13, 1700, 34, b, 205, giu=17)
    torre(pan, M, -30, 62, 11, 26, b, lean=.075, rast=.97, merli=False)
    san_petronio(pan, M, 9, 300, 30, b)
    for az, d, w, h in ((-4.5, 420, 9, 52), (19, 380, 9, 58), (26, 520, 9, 60), (-24, 360, 9, 50), (-37, 300, 9, 52), (38, 330, 9, 50), (55, 300, 9, 52), (-60, 340, 9, 55)):
        torre(pan, M, az, d, w, h, b)
