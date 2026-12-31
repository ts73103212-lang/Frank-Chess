"""大聖堂の中。高い柱の林、色ガラスの窓、奥の壁いっぱいの絵と、同じ長さの食卓。"""
import math
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade

K = plan.load('comune')
P = plan.load('plan')
G = 'navata'
X, NS, NN = P.NX, P.NS, P.NN
A, B = P.NAVE, P.FIANCO
TX, TY = P.TAVOLA
CAMPATE = [NS - 6.5 + 4.6 * i for i in range(5)] + [NS + 14.6]          # 柱の y。絵の前には立てない
HC, HV = 6.6, 10.4                                                       # 柱の上、天井のてっぺん
QUADRO = (X - 5.6, X + 5.6, 1.15, 7.45)                                  # 絵: 西・東・下・上
CAMS = {'nv_wide': ((X, NS - 4, 3.2), (X, NN, 3.4), 60, 0), 'cena': ((X, TY - 11.5, 3.0), (X, NN, 2.9), 50, 0), 'cena_p': ((X, TY - 15.0, 3.1), (X, NN, 3.0), 50, 1)}
EYES = [(X, TY - 15, 3.1), (X - 1.5, TY - 6, 2.2), (X + 1.5, TY - 6, 2.2), (X, TY - 4, 1.6), (X - 3, TY - 3, 1.5), (X + 3, TY - 3, 1.5)]


def pilone(M, L, x, y):
    """たばねた柱。上のほうに、像のならぶ輪"""
    f = lambda a, z: .16 * abs(math.cos(4 * a)) if .55 < z < HC - 1.3 else .04 * abs(math.cos(4 * a))  # noqa: E731
    lathe([(.86, 0), (.86, .30), (.78, .36), (.78, .55), (.56, .62), (.54, HC - 1.35), (.66, HC - 1.30), (.70, HC - 1.18), (.70, HC - .30), (.84, HC - .20), (.84, HC)], (x, y, 0), M['pilastro'], G, 24, bump=f)
    for i in range(8):                                                   # 像のくぼみと、小さなとがり屋根
        a = math.pi * (i + .5) / 4; c, s = math.cos(a), math.sin(a)
        if y > NS and s > .8:
            continue
        px, py = x + c * .70, y + s * .70; tx, ty = -s, c
        L.add([(px + tx * .16 + c * .01, py + ty * .16 + s * .01, HC - 1.12), (px - tx * .16 + c * .01, py - ty * .16 + s * .01, HC - 1.12), (px - tx * .16 + c * .01, py - ty * .16 + s * .01, HC - .52), (px + tx * .16 + c * .01, py + ty * .16 + s * .01, HC - .52)], [(3, 2, 1, 0)], M['buio'])
        lathe([(0, 0), (.07, 0), (.10, .14), (.06, .30), (.075, .40), (.05, .48), (0, .50)], (px + c * .04, py + s * .04, HC - 1.10), M['candoglia'], G, 6)
        K.piramide(L, px + c * .05, py + s * .05, HC - .50, .13, .42, M['pilastro'], 4, a)
    rome.ccyl((x, y), .86)


def costola(L, p0, p1, z0, z1, w, m, n=8, k=.55):
    """とがったアーチの骨。p0 から p1 へ"""
    p0, p1 = np.array(p0, float), np.array(p1, float); d = p1 - p0; ln = np.linalg.norm(d); d /= ln; o = np.array([-d[1], d[0]])
    q = []
    for i in range(2 * n + 1):
        t = i / (2 * n); s = 1 - abs(2 * t - 1)
        q.append((p0 + d * ln * t, z0 + (z1 - z0) * (1 - (1 - s) ** 2) ** k))
    for (a, za), (b, zb) in zip(q[:-1], q[1:]):
        L.add([(*(a - o * w), za), (*(a + o * w), za), (*(b + o * w), zb), (*(b - o * w), zb), (*(a - o * w), za + .30), (*(a + o * w), za + .30), (*(b + o * w), zb + .30), (*(b - o * w), zb + .30)],
              [(0, 1, 2, 3), (4, 0, 3, 7), (1, 5, 6, 2)], m)


def volte(M):
    L = K.Lump(); Y = CAMPATE + [NN]
    for y in CAMPATE:
        costola(L, (X - A, y), (X + A, y), HC, HV, .17, M['pilastro'])
        for s in (-1, 1):
            costola(L, (X + s * A, y), (X + s * B, y), HC - .4, HC + 1.6, .14, M['pilastro'], 5)
    for y0, y1 in zip(Y[:-1], Y[1:]):
        for s in (-1, 1):
            if y1 < NN:
                costola(L, (X + s * A, y0), (X + s * A, y1), HC, HV - 1.0, .16, M['pilastro'], 5)
        if y1 < NN:
            costola(L, (X - A, y0), (X + A, y1), HC, HV + .05, .10, M['pilastro']); costola(L, (X + A, y0), (X - A, y1), HC, HV + .05, .10, M['pilastro'])
        n = 8                                                            # 天井の面
        for i in range(2 * n):
            f = lambda j: (X - A + 2 * A * j / (2 * n), HC + .25 + (HV - HC) * (1 - (1 - (1 - abs(j / n - 1))) ** 2) ** .55)  # noqa: E731
            (xa, za), (xb, zb) = f(i), f(i + 1)
            L.add([(xa, y0, za), (xb, y0, zb), (xb, y1, zb), (xa, y1, za)], [(3, 2, 1, 0)], M['volta_i'])
        for s in (-1, 1):
            a, b = X + s * A, X + s * B
            L.add([(a, y0, HC + 1.5), (b, y0, HC + 1.5), (b, y1, HC + 1.5), (a, y1, HC + 1.5)], [(3, 2, 1, 0) if s > 0 else (0, 1, 2, 3)], M['volta_i'])
    L.done('volte')


def pareti(M):
    """横の壁と、色ガラスの窓。ガラスの絵は、ゲームの側で重ねる"""
    Y = CAMPATE
    L = K.Lump(); k = 0
    for s in (-1, 1):
        for y0, y1 in zip(Y, Y[1:] + [NN]):
            W = Wall((X + s * B, y0 if s < 0 else y1, 0), (-s, 0, 0)); w = y1 - y0
            K.muro(M, G, W, w, HC + 1.6, [], 'buia', zoc=.8, cima=False)
            K.finestrone(M, L, W, w / 2, 1.7, 2.0, 4.9, mat='pilastro', luci=1, fondo=f'vetrata{k % 4}', d=.03, stipite=.22)
            if y0 > NS - 2:
                kit.lamp_light(tuple(W.p(w / 2, 3.6, 1.3)), 34, ((1.0, .50, .34), (.40, .55, 1.0), (1.0, .76, .40), (.46, .92, .70))[k % 4], .8)
            k += 1
    L.done('vetrate')


def fondo(M):
    """奥の壁。絵のわくと、その上の高い窓"""
    W = Wall((X - B, NN, 0), (0, -1, 0)); L = K.Lump(); w = 2 * B
    for a, b in ((0, 3.8), (3.8, w / 2), (w / 2, w - 3.8), (w - 3.8, w)):
        K.muro(M, G, Wall(W.p(a, 0), tuple(W.n)), b - a, HV + .6, [], 'buia', zoc=.8, cima=False)
    q = lambda x: x - (X - B)  # noqa: E731
    x0, x1, z0, z1 = QUADRO
    for i in range(4):                                                   # 絵の下地（暗い色）
        W.quad((q(x0 + (x1 - x0) * i / 4), q(x0 + (x1 - x0) * (i + 1) / 4)), (z0, z1), .03, M['volta_i'], G)
    f = .16
    for a, b, c, d in ((x0 - f, x1 + f, z0 - f, z0), (x0 - f, x1 + f, z1, z1 + f)):
        K.lungo(lambda u, v: L.box(W.p(u, c, -.02), W.p(v, d, .12), M['oro']), q(a), q(b), 4)
    for a, b in ((x0 - f, x0), (x1, x1 + f)):
        L.box(W.p(q(a), z0, -.02), W.p(q(b), z1, .12), M['oro'])
    for s in (-1, 1):                                                    # 両わきの、とがり屋根の柱
        x = X + s * 6.4
        L.box((x - .34, NN - .55, 0), (x + .34, NN, 6.4), M['pilastro'], skip='-z'); K.guglia(M, L, x, NN - .3, 6.4, 3.0, .6, 'pilastro', 2)
    K.finestrone(M, L, W, B, 8.0, 2.6, 2.7, mat='pilastro', luci=1, fondo='vetrata1', d=.03, stipite=.18)
    L.done('cornice')
    rome.point('cena', X, NN - .1, z0)


def sedia(M, L, x, y, h=1.0, w=.44, dy=.17):
    """背の高い椅子。北がわ（絵の側）に背もたれ"""
    n, d = 'noce', .335
    if h < 1.2:
        L.box((x - w / 2, y - .19, d - .05), (x + w / 2, y + .19, d), M[n]); L.box((x - w / 2 + .03, y - .18, d), (x + w / 2 - .03, y + .16, d + .045), M['velluto'], skip='-z')
        for s in (-1, 1):
            L.box((x + s * (w / 2 - .03) - .022, y - .18, 0), (x + s * (w / 2 - .03) + .022, y - .136, d - .05), M[n], skip='-z +z')
    for s in (-1, 1):
        L.box((x + s * w / 2 - .026, y + dy, 0), (x + s * w / 2 + .026, y + dy + .05, h), M[n], skip='-z'); sphere((x + s * w / 2, y + dy + .025, h + .03), .036, M['oro'], G, 7, 5)
    L.box((x - w / 2 + .026, y + dy + .01, h - .10), (x + w / 2 - .026, y + dy + .045, h - .02), M[n]); L.box((x - w / 2 + .026, y + dy + .012, d + .10), (x + w / 2 - .026, y + dy + .040, h - .10), M['velluto'], skip='-z +z')


SEDIE = [s * x for x in (4.90, 4.12, 3.34, 2.56, 1.78, 1.00) for s in (-1, 1)]   # 絵とおなじ13の席。まん中のひとつだけに、アンドレア


def mensa(M):
    """長い食卓。盤のところだけ、まん中に。いすは南に1つ、北に13。北の12は、あいたまま"""
    l, d = P.MENSA, .60
    L = K.Lump()
    for a, b in ((TX - l, TX - .60), (TX + .60, TX + l)):                # 天板と白い布。まん中は盤の卓
        L.box((a, TY - d, .50), (b, TY + d, .575), M['noce'])
        n = 5
        for i in range(n):
            u0, u1 = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
            L.box((u0, TY - d - .012, .578), (u1, TY + d + .012, .584), M['tela'], skip='-z')
            L.box((u0, TY - d - .016, .30), (u1, TY - d - .004, .584), M['tela'], skip='-z')
        for x in (a + .5, b - .5):
            L.box((x - .07, TY - .42, 0), (x + .07, TY + .42, .50), M['noce']); L.box((x - .10, TY - .52, 0), (x + .10, TY + .52, .10), M['noce'])
    L.done('mensa')
    kit.chess_table(TX, TY, M, G, top='wood', legs='stone')
    L = K.Lump()
    for x in SEDIE:
        sedia(M, L, TX + x, TY + 1.06)
    sedia(M, L, TX, TY + 1.06, 1.34, .60, .27)                           # アンドレアのいすの、高い背もたれ
    L.done('sedie')
    for s in (-1, 1):
        rome.cbox((TX + s * 2.95 - 2.2, TY + .84), (TX + s * 2.95 + 2.2, TY + 1.30))
    r = np.random.default_rng(7)
    for i, x in enumerate((-4.5, -3.5, -2.35, 2.35, 3.5, 4.5)):          # パン・皿・さかずき
        z = .584
        lathe([(0, 0), (.14, 0), (.17, .02), (0, .015)], (TX + x, TY + .28, z), M['white'], G, 12)
        sphere((TX + x + .30, TY - .10, z + .05), .085, M['pane'], G, 8, 5, (1.25, 1, .7))
        lathe([(.045, 0), (.012, .015), (.012, .08), (.05, .11), (.055, .17), (.045, .17)], (TX + x - .28, TY + .12, z), M['oro'], G, 8)
        if i in (1, 4):
            kit.piece('nb'[i == 4], (TX + x + .02, TY - .28, z), .20, M, G, 'marble', tris=220)
    # ろうそく12本。炎はゲームの側で
    k = 0
    for x in (-4.85, -3.95, -3.05, -2.1, -1.25, -.86, .86, 1.25, 2.1, 3.05, 3.95, 4.85):
        y = TY + (-.36 if k % 2 else .02) if abs(x) > 1 else TY + .46
        z = .584
        lathe([(.065, 0), (.07, .015), (.02, .03), (.018, .09), (.045, .11), (.045, .125), (0, .125)], (TX + x, y, z), M['oro'], G, 9)
        h = .16 + .05 * (k % 3); lathe([(.020, .125), (.020, .125 + h), (0, .125 + h)], (TX + x, y, z), M['cera'], G, 7)
        k += 1; rome.point(f'candela{k}', TX + x, y, z + .125 + h + .01)
    rome.cbox((TX - l - .1, TY - d - .08), (TX + l + .1, TY + d + .08))
    for x in (-3.6, 0, 3.6):
        kit.lamp_light((TX + x, TY - .1, 1.75), 80, (1.0, .70, .38), .3)
    for x in (-3.2, 3.2):
        kit.lamp_light((X + x, NN - 2.0, 5.6), 170, (1.0, .76, .50), .5)


def candelabri(M):
    """柱のわきの、背の高い燭台"""
    i = 0
    for y in (NS + 2.3, NS + 6.9, NS + 11.5):
        for s in (-1, 1):
            x = X + s * (A - .75)
            lathe([(.26, 0), (.26, .05), (.08, .12), (.04, .30), (.035, 1.30), (.09, 1.36), (.03, 1.42)], (x, y, 0), M['oro'], G, 10)
            for k in range(3):
                q = (x + (k - 1) * .22, y, 1.42 + (.12 if k == 1 else 0))
                lathe([(.05, 0), (.055, .03), (0, .03)], q, M['oro'], G, 8); lathe([(.026, .03), (.026, .26), (0, .26)], q, M['cera'], G, 7); lathe([(.0, .27), (.022, .30), (.014, .36), (0, .40)], q, M['flame'], G, 6)
                if k != 1:
                    tube([(x, y, 1.36), ((x + q[0]) / 2, y, 1.30), (q[0], y, 1.42)], .012, M['oro'], G, 4)
            rome.ccyl((x, y), .3); i += 1
            kit.lamp_light((x, y - .1, 2.1), 60, (1.0, .62, .30), .2)


def build(M, F, C):
    K.begin(M, G)
    L = K.Lump()
    for y in CAMPATE:
        for s in (-1, 1):
            pilone(M, L, X + s * A, y)
    L.done('nicchie')
    volte(M); pareti(M); fondo(M); mensa(M); candelabri(M)
    rome.point('uscita', X - 2.2, NS + .7)


def far(pan, M, layer):
    plan.load('orizzonte').navata(pan, M)
