"""丘。坂と広い石段を登ると、塔のとがった先、塔、雪のアルプスの順に見えてくる。てっぺんに、床の大きな盤と、丸い屋根の教会。"""
import math
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade
from mathutils import Vector

K = plan.load('comune')
P = plan.load('plan')
G = 'monte'
CAMS = {'m_wide': ((65, -16, 7), (65, 14, 4), 56, 0), 'm_top': ((65, 10, 11), (65, 30, 5), 60, 0)}
NORD = 33.6                                        # 丘の上の、北の手すり
z_ = plan.ground


def ciglio(M, x, a, b, h=.5, t=.34, passo=1.6):
    """坂や石段にそって登る、石の手すり壁"""
    n = max(1, round((b - a) / passo))
    for i in range(n):
        p, q = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
        zp, zq = z_(65, p + 1e-4), z_(65, q - 1e-4)
        v = [(x + s * t / 2, y, z + e) for y, z in ((p, zp), (q, zq)) for s, e in ((-1, -.5), (-1, h), (1, h), (1, -.5))]
        mesh('ciglio', v, [(0, 4, 5, 1), (2, 6, 7, 3), (3, 2, 1, 0) if i == 0 else (4, 7, 6, 5)][:3 if i in (0, n - 1) else 2], M['calce2'], G)
        c = t / 2 + .07
        v = [(x + s * c, y, z + e) for y, z in ((p, zp), (q, zq)) for s, e in ((-1, h), (-1, h + .12), (1, h + .12), (1, h))]
        mesh('copertina', v, [(0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 2, 1, 0), (4, 5, 6, 7)][:3 + (i == 0)] + ([(4, 5, 6, 7)] if i == n - 1 else []), M['chianca'], G)


def pilastro(M, x, y, h=1.0, w=.34, palla=True, z=None):
    z = z_(65, y) if z is None else z
    K.slab((x - w, y - w, z - .3), (x + w, y + w, z + .16), M['chianca'], .03)
    box((x - w * .82, y - w * .82, z + .16), (x + w * .82, y + w * .82, z + h), M['calce2'], G)
    K.slab((x - w * 1.1, y - w * 1.1, z + h), (x + w * 1.1, y + w * 1.1, z + h + .14), M['chianca'], .03, under=True)
    if palla:
        sphere((x, y, z + h + .36), .23, M['chianca'], G, 11, 7)


def salita(M, F, C):
    for x in (61.55, 68.45):
        ciglio(M, x, P.Y0 + .30, P.Y1, .34)
        pilastro(M, x, P.Y1 + .15, .50, palla=False)
    rome.cbox((60.0, 3.3), (61.75, 9.4)); rome.cbox((68.25, 3.3), (70.0, 9.4))
    # 踊り場。長いす、トレット、みきの低い手すり
    K.toret_z(M, 60.75, 11.65, G, P.SOSTA); rome.point('toret3', 60.75, 11.2)
    with K.bl.raised(P.SOSTA, F, C):
        K.bench(M, 69.2, 11.75); rome.cbox((68.4, 11.45), (70.0, 12.4))
    for x0, x1 in ((57.0, 61.9), (68.1, 84)):
        pass
    # 踊り場の北の、草の斜面をささえる低い石垣
    for a, b in ((59.4, 61.75), (68.25, 70.6)):
        box((a, P.Y2 - .02, P.SOSTA - .1), (b, P.Y2 + .30, P.SOSTA + .46), M['forte'], G, skip='-z +z'); K.slab((a - .04, P.Y2 - .08, P.SOSTA + .46), (b + .04, P.Y2 + .36, P.SOSTA + .58), M['chianca'], .03, under=True)
    rome.cbox((58, P.Y2 - .1), (61.9, 13.4)); rome.cbox((68.1, P.Y2 - .1), (72, 13.4))
    for x in (59.5, 70.5):
        K.B  # 西と東のはしの手すり
        box((x - .15, P.Y1, P.SOSTA - .1), (x + .15, P.Y2, P.SOSTA + .46), M['calce2'], G, skip='-z +z'); K.slab((x - .22, P.Y1 - .05, P.SOSTA + .46), (x + .22, P.Y2 - .1, P.SOSTA + .58), M['chianca'], .03, under=True)
    rome.cbox((59.2, 9.0), (59.8, 12.4)); rome.cbox((70.2, 9.0), (70.8, 12.4))


def gradini(M, F, C):
    kit.steps(M, G, 'chianca', which=[2])
    for x in (P.SCALA[0] - .02, P.SCALA[1] + .02):
        ciglio(M, x, P.Y2 + .35, P.Y3, .42)
        pilastro(M, x, P.Y2 + .15, .95); pilastro(M, x, P.Y3 + .15, .95)
    rome.cbox((60.0, 13), (62.3, 22.5)); rome.cbox((67.7, 13), (70, 22.5))


def bosco(M, F, C):
    """斜面の木。登り口では、この木が塔のまわりの景色をかくす。てっぺんは 6.3 m まで（丘の上に立つカメラをふさがない）"""
    r = np.random.default_rng(6)
    for i, (x, y, top, q) in enumerate(((60.7, 18.4, 6.2, 1.25), (58.7, 17.2, 6.1, 1.35), (60.2, 15.0, 4.6, 1.0), (69.3, 18.4, 6.2, 1.25), (71.4, 17.3, 6.3, 1.4), (69.9, 15.0, 4.6, 1.0), (73.8, 18.6, 7.6, 1.6), (76.6, 16.0, 7.2, 1.7), (80.5, 18.0, 8.0, 1.9))):
        z = z_(x, y); h = top - z
        kit.round_tree(F, x, y, M, G, h=h, r=q, z=z, seed=i + 1, cards=int(23 * q * q + 14), tint=((1, 1, 1), (.90, 1, .88), (1.06, 1, .84))[i % 3], collide=False)
    for i, (x, y, h) in enumerate(((57.7, 24.6, 5.2), (57.9, 28.4, 6.0), (57.7, 32.0, 5.4))):          # 西のはしの糸杉。川向こうの近い屋根をかくす
        kit.cypress(F, x, y, M, G, h=h, r=.72, z=P.CIMA, seed=i + 4, cards=54, collide=False)
    rome.cbox((56, 22.4), (58.5, 34))
    for i, (x, y) in enumerate(((60.4, 5.2), (60.0, 7.6), (69.7, 5.0), (70.2, 7.4), (72.6, 6.4), (58.4, 8.0), (75.6, 5.4), (78.8, 8.6), (74.5, 10.4))):
        K.cespuglio(F, x, y, z_(x, y), .72, .95, 13, s=.62, tint=(.95, 1, .9))
    for x0, x1, y0, y1, n in ((57.3, 61.1, 3.4, 9, 12), (68.9, 76, 3.4, 9, 18), (57.3, 61.6, 12.8, 21, 14), (68.4, 76, 12.8, 21, 16)):
        for _ in range(n):
            x, y, s = r.uniform(x0, x1), r.uniform(y0, y1), r.uniform(.22, .36)
            F.card((x, y, z_(x, y) + s * .44), (r.normal(0, .3), -1, .2), s, ('grass', 'daisy', 'grass', 'lavender')[int(r.integers(4))], ref=(x, y, z_(x, y) - .3), sway=.4)


def argine(M, F, C):
    """丘の西のふち。川まで落ちる石垣"""
    W = Wall((P.OVEST, 42.0, 0), (-1, 0, 0))
    ys = np.linspace(42.0, P.Y0, 16)
    for a, b in zip(ys[:-1], ys[1:]):
        za, zb = z_(60, a), z_(60, b)
        mesh('argine', [(P.OVEST, a, P.FIUME - .2), (P.OVEST, b, P.FIUME - .2), (P.OVEST, b, zb + .3), (P.OVEST, a, za + .3)], [(0, 1, 2, 3)], M['forte'], G)
        v = [(P.OVEST + e, y, z + k) for y, z in ((a, za), (b, zb)) for e, k in ((-.08, .3), (-.08, .44), (.32, .44), (.32, .0))]
        mesh('cop', v, [(4, 5, 1, 0), (5, 6, 2, 1), (6, 7, 3, 2)][::1], M['chianca'], G)


def cima(M, F, C):
    """丘の上。北の手すり、教会、街灯"""
    def bal(a, b):
        bl.balustrade((a, NORD), (b, NORD), 0, M['calce2'], G, 11, h=.42, seg=6)
        box((a - .2, NORD - .24, 0), (a + .2, NORD + .24, .82), M['calce2'], G, bevel=.03)
    K.lungo(bal, 57.4, 76.0, 4.65)
    rome.cbox((56, NORD - .35), (80, NORD + 2))
    # 望遠鏡
    x, y = 62.0, 32.95
    lathe([(.20, 0), (.20, .05), (.06, .10), (.045, .82), (.08, .86), (0, .90)], (x, y, 0), M['toret'], G, 9)
    tube([(x - .06, y - .30, .92), (x, y, 1.0), (x + .06, y + .36, 1.08)], .075, M['oro'], G, 9, taper=(.75, 1.15)); rome.ccyl((x, y), .3)
    rome.point('torino_mole', 62.0, 32.9); rome.point('torino_alpi', 69.6, 33.2); rome.point('torino_monte', 65, 27.4)
    for lx, ly in ((59.6, 33.0), (71.6, 33.0)):
        K.lampione(M, G, lx, ly, 3.0)
    K.bench(M, 64.4, 33.0); rome.cbox((63.6, 32.7), (65.2, 33.4))
    for i, (px, py) in enumerate(((60.2, 24.0), (71.0, 24.0))):
        K.vaso(M, F, px, py, ('geranium', 'white_a'), .34, .46, 16, .42, .2, seed=i, mat='chianca')
    kit.bunting(C, (59.6, 33.0, 2.9), (71.6, 33.0, 2.9), sag=.0, n=0) if False else None
    chiesa(M, F, C)


def chiesa(M, F, C):
    """丘の教会。白い壁、銅の丸い屋根"""
    x0, x1, y0, y1, h = 74.2, 81.4, 25.2, 32.2, 5.2
    W = Wall((x0, y1, 0), (-1, 0, 0)); w = y1 - y0; L = K.Lump()      # 西の正面
    ho = [K.porta(W, w / 2, 1.5, 2.6, M, G, 'noce', arch=.7, steps=2)] + [K.vetro(W, L, M, G, u, 2.2, .8, 1.7, i, tondo=.4) for i, u in enumerate((1.45, w - 1.45))]
    K.muro(M, G, W, w, h, ho, 'calce2', zoc=.6)
    S = Wall((x0, y0, 0), (0, -1, 0)); s = x1 - x0
    ho = [K.vetro(S, L, M, G, u, 2.0, .85, 1.9, i, tondo=.42) for i, u in enumerate((1.7, 3.6, 5.5))]
    K.muro(M, G, S, s, h, ho, 'calce2', zoc=.6)
    for u in (.25, w / 2 - 1.25, w / 2 + 1.25, w - .25):
        L.box(W.p(u - .16, .6, -.02), W.p(u + .16, h - .24, .10), M['chianca'])
    L.done('chiesa')
    a, b, c = W.p(-.1, h + .14, .12), W.p(w + .1, h + .14, .12), W.p(w / 2, h + 1.75, .12)
    mesh('timpano', [a, b, c], [(0, 1, 2)], M['calce2'], G)
    for p, q in ((a, c), (c, b)):
        tube([p, q], .10, M['chianca'], G, 5)
    mesh('tetto', [(x0, y0 - .1, h + .14), (x1, y0 - .1, h + .14), (x1, (y0 + y1) / 2, h + 1.75), (x0, (y0 + y1) / 2, h + 1.75)], [(0, 1, 2, 3)], M['ardesia'], G)
    # 八角の胴と、丸い屋根
    cx, cy = 78.4, 28.7
    lathe([(2.35, h), (2.35, h + 2.5), (2.55, h + 2.55), (2.55, h + 2.8), (2.3, h + 2.85)], (cx, cy, 0), M['calce2'], G, 8, smooth=False)
    for k in range(8):
        t = 2 * math.pi * (k + .5) / 8; n = Vector((math.cos(t), math.sin(t), 0))
        if n.y < .5 and n.x < .5:
            Q = Wall(Vector((cx, cy, 0)) + n * (2.35 * math.cos(math.pi / 8) + .02), n); m = K.Lump()
            K.vetro(Q, m, M, G, 0, h + .6, .75, 1.4, k, depth=0.0, tondo=0); m.done('fin')
    lathe([(2.4 * math.cos(t) ** .9, h + 2.85 + 2.3 * math.sin(t)) for t in np.linspace(0, 1.40, 9)], (cx, cy, 0), M['bronzo'], G, 16)
    lathe([(.42, h + 5.05), (.42, h + 5.75), (.52, h + 5.80), (.30, h + 6.1), (0, h + 6.5)], (cx, cy, 0), M['calce2'], G, 8, smooth=False)
    sphere((cx, cy, h + 6.6), .13, M['oro'], G, 8, 6)
    rome.cbox((73.0, 24.6), (82, 33)); rome.point('chiesa', 73.6, 28.7)


def build(M, F, C):
    K.begin(M, G)
    salita(M, F, C); gradini(M, F, C); bosco(M, F, C); argine(M, F, C)
    with bl.raised(P.CIMA, F, C):
        cima(M, F, C)


def far(pan, M, layer):
    plan.load('orizzonte').giorno(pan, M)
