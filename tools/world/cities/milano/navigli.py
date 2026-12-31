"""路面電車の通りと、運河。黄色い電車、まるい石の橋、灯りのともった食堂。どの窓からも、ラジオの声。"""
import math
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade

K = plan.load('comune')
P = plan.load('plan')
G = 'navigli'
A, B_, H = P.PONTE
Z = P.ACQUA
YB = 9.4                                              # 家なみの壁
YE = 7.4                                              # 岸の食堂の壁
CAMS = {'n_wide': ((35, -14, 5), (35, 6, 2.2), 60, 0), 'n_canal': ((35.2, -8, 4.6), (35.2, 10, 1.8), 54, 1)}
EYES = [(35.2, -4, 4.6), (33, 0, 4.2)]


def casa(M, F, C, x0, x1, y, h, mat, seed, ringh=True, accese=.6, porta_=None, insegna=None, base=0.0):
    """ミラノの家。階ごとに、鉄の手すりの長いろうか"""
    r = np.random.default_rng(seed)
    W = Wall((x0, y, 0), (0, -1, 0)); w = x1 - x0; L = K.Lump(); ho = []
    n = max(2, round(w / 1.75)); piani = [(3.35, 1.45), (5.75, 1.35)] if h > 7.5 else [(3.35, 1.45)]
    for z, hh in piani:
        for i in range(n):
            u = w * (i + .5) / n
            on = r.random() < accese
            f = K.accesa if on else K.vetro
            ho.append(f(W, L, M, G, u, z, .82, hh, i, stipite=.09, col=('lume' if r.random() < .8 else 'lume_b')) if on else f(W, L, M, G, u, z, .82, hh, i, stipite=.09))
            if not ringh or r.random() < .3:
                K.B.imposta(W, u - .95, u - .54, z, z + hh, M, G, 'verde', a=6, hinge='r'); K.B.imposta(W, u + .54, u + .95, z, z + hh, M, G, 'verde', a=9, hinge='l')
        if ringh:
            K.fascia(M, G, W, .1, w - .1, z - .30, .14, .62); K.ringhiera(M, G, W, .1, w - .1, z - .16, .62, .58, .24, oro=False)
    for i in range(n):                                # 1階
        u = w * (i + .5) / n
        if porta_ and any(abs(u - p) < .9 for p in porta_):
            continue
        ho.append(K.accesa(W, L, M, G, u, .95, .95, 1.35, i, tondo=.32, stipite=.10) if r.random() < accese else K.vetro(W, L, M, G, u, .95, .95, 1.35, i, tondo=.32, stipite=.10))
    for p in porta_ or ():
        ho.append(K.porta(W, p, 1.05, 2.25, M, G, 'verde' if seed % 2 else 'noce', arch=.45))
    if insegna:
        u, nome, iw = insegna; K.insegna(M, G, W, u, 2.52, iw, .44, nome, .08)
    L.done('casa')
    K.muro(M, G, W, w, h, ho, mat, base=base)
    K.tetto(M, G, W, -.1, w + .1, h, 1.5, 2.6)
    return W


def tram(M, L, x0, y, l=7.6):
    """黄色い古い路面電車。南の面が見せ場。x0 は西のはし、y は南の面"""
    w = 1.75; x1 = x0 + l; g, c, f = M['tram_g'], M['tram_c'], M['ferro']
    L.box((x0 + .35, y + .12, .16), (x1 - .35, y + w - .12, .42), f)                                   # 台車
    for x in (x0 + 1.35, x0 + 2.25, x1 - 2.25, x1 - 1.35):
        o = lathe([(0, 0), (.27, 0), (.27, .07), (.20, .09), (0, .09)], (0, 0, 0), f, G, 14)
        o.matrix_world = K.Matrix.Translation((x, y + .16, .28)) @ K.Matrix.Rotation(math.pi / 2, 4, 'X')
    n = 8; z0, z1, z2, z3 = .42, 1.18, 2.12, 2.42
    # 胴は、両はしが丸い
    def giro(e=0.0):
        r = .55; q = []
        for cx, cy, a0 in ((x1 - r, y + r, -90), (x1 - r, y + w - r, 0), (x0 + r, y + w - r, 90), (x0 + r, y + r, 180)):
            q += [(cx + math.cos(math.radians(a0 + 30 * i)) * (r + e), cy + math.sin(math.radians(a0 + 30 * i)) * (r + e)) for i in range(4)]
        return q
    def anello(za, zb, e0, e1, m):
        a, b = giro(e0), giro(e1); k = len(a)
        L.add([(*p, za) for p in a] + [(*p, zb) for p in b], [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)], m)
    anello(z0, z1, 0, 0, g); anello(z1, z1 + .07, .02, .02, M['noce']); anello(z1 + .07, z2, -.03, -.03, M['lume']); anello(z2, z3, 0, 0, c); anello(z3, z3 + .16, .05, -.30, c)
    a = giro(-.30); L.add([(*p, z3 + .16) for p in a], [tuple(range(len(a)))], c)
    nw = 9; u0, u1 = x0 + .62, x1 - .62                                                               # 窓の柱
    for i in range(nw + 1):
        x = u0 + (u1 - u0) * i / nw; L.box((x - .045, y - .012, z1 + .07), (x + .045, y + .05, z2), c)
    L.box((u0, y - .012, z2 - .20), (u1, y + .05, z2 - .15), c)
    for x in (x0 + 1.0, x1 - 1.0):                                                                    # 乗り口
        L.box((x - .36, y - .02, .30), (x + .36, y + .02, z2), M['noce_c']); L.box((x - .28, y - .035, 1.15), (x + .28, y - .015, z2 - .12), M['lume']); L.box((x - .40, y - .30, .18), (x + .40, y, .25), f)
    L.box((x0 + 2.4, y - .02, z2 + .03), (x1 - 2.4, y, z3 - .03), M['nero'])
    rome.picture(Wall((x0, y, 0), (0, -1, 0)), l / 2, z2 + .06, 1.5, .20, K.dipinto('destino'), G, .025)
    for x in (x0 + .22, x1 - .22):
        sphere((x, y + .10, .82), .10, M['faro'], G, 8, 6)
    xm = (x0 + x1) / 2                                                                                # 屋根の上の、ひし形の腕
    for p, q in (((-.7, z3 + .2), (-.15, z3 + .75)), ((-.15, z3 + .75), (-.5, z3 + 1.25)), ((.7, z3 + .2), (.15, z3 + .75)), ((.15, z3 + .75), (.5, z3 + 1.25))):
        for d in (.5, w - .5):
            tube([(xm + p[0], y + d, p[1]), (xm + q[0], y + d, q[1])], .022, f, G, 4)
    L.box((xm - .6, y + .35, z3 + 1.24), (xm + .6, y + w - .35, z3 + 1.29), f)
    rome.cbox((x0, y - .05), (x1, y + w))


def strada(M, F, C):
    """電車の通り（橋の西）"""
    casa(M, F, C, 16.0, 22.4, YB, 8.3, 'calce', 3, porta_=(1.2,), insegna=None)
    casa(M, F, C, 22.4, 27.0, YB, 7.0, 'calce2', 4, ringh=False, porta_=(2.3,), insegna=(2.3, 'teatro', 2.2))
    W = casa(M, F, C, 27.0, A - .2, YB, 8.8, 'calce3', 7, porta_=(2.0,))
    Wall((A - .2, YB, 0), (1, 0, 0)).quad((0, 6), (Z, 8.8), 0, M['calce3'], G)
    L = K.Lump(); tram(M, L, 18.4, 5.3); L.done('tram')
    K.binari(M, G, 16.0, A - .2, 6.2)
    for x in (17.0, 23.9, 30.0):                      # 架線の柱
        tube([(x, 8.6, 0), (x, 8.6, 5.0), (x, 6.2, 5.1)], .045, M['ferro'], G, 6)
    tube([(16, 6.2, 5.0), (A, 6.2, 5.0)], .012, M['ferro'], G, 3)
    K.fermata_m(M, G, 28.4, 5.0)
    for x in (17.3, 27.2):
        K.lampione(M, G, x, 4.9, lit=True); kit.lamp_light((x, 4.4, 2.8), 55)
    kit.lamp_light((22.2, 4.7, 1.9), 40, (1.0, .70, .36))
    rome.cbox((16, 7.0), (A + .2, 12)); rome.point('scala_teatro', 24.7, YB - .1); rome.point('tram', 22.2, 5.2); rome.point('radio1', 17.2, YB)


def canale(M, F, C):
    """運河。北へまっすぐのびる水と、両わきの家と、遠くの小さな橋"""
    a, b, yn = A + .5, B_ - .5, 46.0
    mesh('acqua', [(a - .4, y, Z) if i % 2 == 0 else (b + .4, y, Z) for y in (-13.5, -4, 0, 4, 10, 18, 28, yn) for i in range(2)], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(7)], M['mare'], G + '_water')
    for x, nx, x_ in ((a, 1, A), (b, -1, B_)):        # 岸の石垣
        for y0 in np.arange(-13.5, yn, 6.0):
            y1 = min(yn, y0 + 6)
            Wall((x, y0 if nx > 0 else y1, 0), (nx, 0, 0)).quad((0, y1 - y0), (Z - .4, .0), 0, M['forte'], G)
            box((min(x, x_) - .02, y0, -.12), (max(x, x_) + .02, y1, .10), M['chianca'], G, skip='-z')
    # 橋の横顔（北と南）
    n = 16
    for y, s in ((3.9, 1), (-4.0, -1)):
        v, f = [], []
        for i in range(n + 1):
            x = A + (B_ - A) * i / n; t = (x - a) / (b - a)
            lo = Z - .2 if t <= 0 or t >= 1 else Z - .2 + (H + .15 - Z) * math.sin(math.pi * t) ** .62
            v += [(x, y, min(lo, K.alto(x, 0) - .30)), (x, y, K.alto(x, 0) + .02)]
        for i in range(n):
            q = (2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1); f.append(q[::-1] if s > 0 else q)
        mesh('fianco', v, f, M['forte'], G)
    kit.rail((A - .3, 3.75), (B_ + .3, 3.75), M, G, h=.60, t=.26, mat='chianca')
    for x in (A - .1, B_ + .1):
        K.lampione(M, G, x, 4.35, lit=True); kit.lamp_light((x, 4.2, 2.9), 60)
    # 水ぎわの家（運河にそって北へ）
    for x, nx, seed in ((A - .2, 1, 21), (B_ + .2, -1, 31)):
        y = YB + (6 if nx > 0 else 4)
        for j, (l, h, mat) in enumerate(((7, 7.6, 'calce'), (6, 9.0, 'calce2'), (8, 7.0, 'calce3'), (8, 8.4, 'calce'))):
            W = Wall((x, y if nx > 0 else y + l, 0), (nx, 0, 0)); L = K.Lump(); r = np.random.default_rng(seed + j); ho = []
            for z in (1.0, 3.3, 5.5)[:3 if h > 7.5 else 2]:
                for i in range(3):
                    u = l * (i + .5) / 3
                    ho.append(K.accesa(W, L, M, G, u, z, .85, 1.3, i, stipite=.08) if r.random() < .62 else K.vetro(W, L, M, G, u, z, .85, 1.3, i, stipite=.08))
            L.done('riva'); K.muro(M, G, W, l, h, ho, mat, zoc=0, base=Z); K.tetto(M, G, W, 0, l, h)
            y += l
    L = K.Lump()                                      # 遠くの鉄の橋
    for i in range(9):
        t = i / 8; x = a + (b - a) * t; z = .5 + 1.1 * math.sin(math.pi * t)
        L.box((x - .03, 25.0, z), (x + .03, 25.06, z + .9), M['ferro'])
        if i < 8:
            x2 = a + (b - a) * (i + 1) / 8; z2 = .5 + 1.1 * math.sin(math.pi * (i + 1) / 8)
            L.add([(x, 25, z), (x2, 25, z2), (x2, 25, z2 + .16), (x, 25, z + .16)], [(0, 1, 2, 3)], M['ferro']); L.add([(x, 25, z + .85), (x2, 25, z2 + .85), (x2, 25, z2 + .93), (x, 25, z + .93)], [(0, 1, 2, 3)], M['ferro'])
    L.done('ponticello')
    for x in (a + .2, b - .2):                        # 水べの灯り
        for y in (13.0, 19.5):
            sphere((x, y, 1.9), .16, M['glow'], G, 8, 6); tube([(x, y, 0), (x, y, 1.8)], .03, M['ferro'], G, 5)
    kit.lamp_light((a + .6, 13, 1.6), 50); kit.lamp_light((b - .6, 19.5, 1.6), 50)
    rome.cbox((A - .4, 3.9), (B_ + .4, 12)); rome.point('canale', (A + B_) / 2, 3.6)


def sponda(M, F, C):
    """運河の岸の、食堂"""
    x0, x1 = B_ + .2, P.VOLTA['x0']
    casa(M, F, C, x0 + .4, 46.2, YE, 7.4, 'calce2', 12, porta_=(3.0,), insegna=(3.0, 'trattoria', 2.7), accese=.95)
    casa(M, F, C, 46.2, x1, YE, 8.6, 'calce3', 15, porta_=(2.9,), insegna=(2.9, 'osteria', 2.4), accese=.9)
    Wall((x0 + .4, 14, 0), (-1, 0, 0)).quad((0, 14 - YE), (0, 7.4), 0, M['calce2'], G)
    for v in ('canale1', 'canale2'):
        kit.chess_table(*P.VENUES[v]['at'], M, G, top='wood', legs='iron')
    K.tavolino(M, G, 45.5, 5.6, sedie=(20, 160), sedia='velluto'); K.tavolino(M, G, 50.6, 5.6, sedie=(160,), sedia='verde')
    for x, y in ((45.5, 5.6), (50.6, 5.6)):           # 皿のリゾット
        lathe([(0, .60), (.13, .60), (.17, .63), (.165, .635), (.12, .615), (0, .615)], (x, y, 0), M['white'], G, 14); lathe([(.125, .618), (.08, .645), (0, .655)], (x, y, 0), M['riso'], G, 12)
    L = K.Lump()                                      # 黒板
    K.R.G = G
    W = Wall((44.4, 6.0, 0), (0, -1, 0)); rome.picture(W, 0, .12, .66, .90, K.dipinto('menu'), G, .02, frame=M['noce']); rome.ccyl((44.4, 6.0), .4)
    L.box((44.05, 6.0, 0), (44.12, 6.4, 1.0), M['noce']); L.box((44.68, 6.0, 0), (44.75, 6.4, 1.0), M['noce'])
    # ランタンのひも
    for a, b, n in (((40.2, 6.6, 3.9), (46.4, 6.6, 3.7), 7), ((46.4, 6.6, 3.7), (51.6, 6.6, 3.9), 6)):
        q = lambda t: tuple(np.array(a) + (np.array(b) - np.array(a)) * t + np.array([0, 0, -4 * .35 * t * (1 - t)]))  # noqa: E731
        tube([q(t) for t in np.linspace(0, 1, 9)], .012, M['ferro'], G, 3)
        for i in range(n):
            x, y, z = q((i + .5) / n)
            sphere((x, y, z - .20), .17, M['glow'], G, 9, 6, (1, 1, 1.1)); L.box((x - .06, y - .06, z - .05), (x + .06, y + .06, z), M['ferro'])
    L.done('cose')
    for x in (42.0, 45.4, 49.0):
        kit.lamp_light((x, 6.0, 3.0), 60, (1.0, .60, .28))
    for i, x in enumerate((40.7, 46.2, 51.3)):
        K.vaso(M, F, x, 6.8, ('bush_a', 'geranium'), .22, .36, 14, .40, .30, seed=i, mat='terra')
    rome.point('risotto', 45.5, 5.6); rome.point('cotoletta', 44.4, 6.0); rome.point('radio2', 47.8, YE)
    rome.cbox((x0, YE - .2), (x1, 12))


def fondo(M):
    """東のはし。家なみと、つぎの通りの口のあいだの壁"""
    V = P.VOLTA; W = Wall((V['x0'], 6.6, 0), (-1, 0, 0)); L = K.Lump()
    K.muro(M, G, W, 6.6 - V['yn'], V['h'], [K.accesa(W, L, M, G, 2.0, 4.75, .85, 1.1, 1)], 'calce3'); L.done('fondo')


def build(M, F, C):
    K.begin(M, G)
    fondo(M)
    K.passaggio(M, F, C, G, P.PORTICO, YB, manifesti=('manifesto', 'tram'))
    strada(M, F, C); canale(M, F, C); sponda(M, F, C)
    kit.chess_table(*P.VENUES['tram']['at'], M, G, top='wood', legs='iron', seats=('stool', None))


def far(pan, M, layer):
    plan.load('orizzonte').navigli(pan, M)
