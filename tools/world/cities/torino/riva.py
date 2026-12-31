"""ポー川の岸。石の手すり、向こう岸の家なみ、川べりの小さな食堂、路面電車の停留所。東に、丘のふもと。"""
import math
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade

K = plan.load('comune')
P = plan.load('plan')
G = 'riva'
A = P.GALLERIA
CAMS = {'r_wide': ((52, -14, 5.0), (52, 8, 1.6), 60, 0)}
X0, X1 = A['x1'], P.OVEST


def sponda(M, F, C):
    """岸の手すり。石の台と、鉄の手すり"""
    y = 4.55
    K.lungo(lambda a, b: K.slab((a, y - .16, 0), (b, y + .20, .22), M['chianca'], .03), X0, X1, 6.0)
    W = Wall((X0, y, 0), (0, -1, 0))
    K.ringhiera(M, G, W, 0, X1 - X0, .20, .62, 0, .22, 'ferro')
    for x in np.arange(X0 + .3, X1 + .1, 3.05):
        box((x - .17, y - .17, 0), (x + .17, y + .17, .92), M['calce2'], G); K.slab((x - .22, y - .22, .92), (x + .22, y + .22, 1.02), M['chianca'], .03, under=True)
    rome.cbox((X0, y - .22), (X1 + .3, y + 1))


def fiume(M, F, C):
    """水面と、向こう岸"""
    z = P.FIUME; x0, x1 = 22.0, X1; y0, y1 = P.RIVA_N, 24.0
    xs, ys = np.linspace(x0, x1, 15), [y0, y0 + 1.2, y0 + 3.5, y0 + 7, y0 + 11, y0 + 15, y1]
    n = len(xs)
    mesh('po', [(x, y, z) for y in ys for x in xs], [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(len(ys) - 1) for i in range(n - 1)], M['acqua'], G + '_water')
    B = Wall((x0, y1, 0), (0, -1, 0)); w = x1 - x0
    K.lungo(lambda a, b: B.quad((a, b), (z - .3, .5), 0, M['forte'], G), 0, w, 6.0)
    K.lungo(lambda a, b: B.box((a, b), (.5, .64), (-.4, .08), M['chianca'], G), 0, w, 6.0)
    K.lungo(lambda a, b: mesh('strada', [B.p(a, .5, -.3), B.p(b, .5, -.3), B.p(b, .5, -1.6), B.p(a, .5, -1.6)], [(0, 1, 2, 3)], M['zoc'], G), 0, w, 6.0)
    r = np.random.default_rng(12); x = x0; i = 0
    while x < x1 - 1.0:
        ww = min(float(r.uniform(4.2, 6.6)), x1 - x)
        if x1 - x - ww < 2.5:
            ww = x1 - x
        h = float(r.uniform(6.9, 8.0)); K.lontano(M, G, x, x + ww, y1 + 1.6, .5, h, ('calce', 'calce3', 'calce2', 'grigio')[i % 4], seed=i)
        x += ww; i += 1
    for k, bx in enumerate(np.arange(x0 + 2, x1 - 1, 4.4)):          # 向こう岸の並木
        F.crown((bx, y1 + .4, 2.9), (1.25, 1.1, 1.15), ['bush_a', 'bush_b'], 24, .95, seed=k, core=.72, tint=(.95, 1, .92), lobes=5)
        tube([(bx, y1 + .4, .5), (bx, y1 + .4, 2.6)], .10, M['trunk'], G, 5)
    # つながれた小舟
    n = len(bl.GROUPS[G])
    K.B.rowboat(M, 'toret', 'white'); kit.place(bl.GROUPS[G][n:], (50.2, 7.6, z + .02), .25)
    n = len(bl.GROUPS[G])
    K.B.rowboat(M, 'velluto', 'white', oars=False); kit.place(bl.GROUPS[G][n:], (54.6, 8.4, z + .02), -.2)


def palazzina(M, F, C):
    """喫茶店通りの建物の、川がわの面"""
    L = K.Lump(); h = 7.6
    E = Wall((X0, A['yn'], 0), (1, 0, 0)); w = 7.0
    ho = [K.vetro(E, L, M, G, u, v, .85, 1.5, i, cappello=1) for i, (u, v) in enumerate(((1.6, .9), (3.8, .9), (6.0, .9), (1.6, 4.3), (3.8, 4.3), (6.0, 4.3)))]
    K.muro(M, G, E, w, h, ho, 'calce3', zoc=0, base=-.2); K.fascia(M, G, E, 0, w, 3.4, .16, .10)
    E.quad((0, w), (P.FIUME - .2, -.2), .0, M['forte'], G)
    # 切妻の屋根と、喫茶店通りの上に出る南の面
    q, z, r = 4.6, h + .14, 1.25; S = Wall((X0 - q, A['yn'] + .3, 0), (0, -1, 0))
    S.quad((0, q), (A['z'] + .4, h), 0, M['calce3'], G); S.box((-.1, q + .1), (h - .1, z), (-.2, .14), M['chianca'], G)
    mesh('timpano', [S.p(0, z), S.p(q, z), S.p(q / 2, z + r)], [(0, 1, 2)], M['calce3'], G)
    for a, b in ((-.25, q / 2), (q + .25, q / 2)):
        p = [S.p(a, z - .02, .2), S.p(b, z + r, .2), S.p(b, z + r, -w), S.p(a, z - .02, -w)]
        mesh('tetto', p if a > 0 else p[::-1], [(0, 1, 2, 3)], M['ardesia'], G)
    L.done('palazzina')


def trattoria(M, F, C):
    """川べりの小さな食堂。緑の小屋、しまの日よけ、黒板"""
    x0, x1, y0, y1, h = 45.6, 49.0, 3.05, 4.25, 2.35
    W = Wall((x0, y0, 0), (0, -1, 0)); w = x1 - x0; L = K.Lump(); v = M['verde']
    for a, b in ((0, .14), (w - .14, w)):
        L.box(W.p(a, 0, -1.2), W.p(b, h, 0), v)
    L.box(W.p(0, 0, -.12), W.p(w, .86, 0), v); L.box(W.p(-.08, .86, -.45), W.p(w + .08, .93, .16), M['noce_c'])
    for i in range(5):
        L.box(W.p(.24 + i * .62, .12, 0), W.p(.72 + i * .62, .74, .025), M['toret'])
    L.box(W.p(0, h - .30, -.12), W.p(w, h, .04), v)
    W.quad((.14, w - .14), (.86, h - .3), -1.18, M['crema'], G)
    L.quad([W.p(-.15, h, .20), W.p(w + .15, h, .20), W.p(w + .15, h + .42, -.6), W.p(-.15, h + .42, -.6)], M['ardesia']); L.quad([W.p(-.15, h + .42, -.6), W.p(w + .15, h + .42, -.6), W.p(w + .15, h, -1.4), W.p(-.15, h, -1.4)], M['ardesia'])
    for z in (1.35, 1.75):                         # 棚と、びん
        L.box(W.p(.3, z, -1.17), W.p(w - .3, z + .04, -.95), M['noce_c'])
    L.done('trattoria')
    for i in range(9):
        p = W.p(.5 + i * .30, 1.39 if i % 2 else 1.79, -1.05)
        lathe([(.045, 0), (.045, .14), (.016, .20), (.016, .27)], p, M[('verde', 'velluto', 'pane')[i % 3]], G, 6)
    K.insegna(M, G, W, w / 2, h - .05, 2.5, .50, 'trattoria', .24)
    K.tenda(M, G, x0 - .1, x1 + .1, y0 - .95, y0 + .02, 1.98, 2.24, 'crema', 'toret', 11)
    piatto(M, (46.6, y0 - .02, .93)); piatto(M, (47.5, y0 - .02, .93))
    # 黒板
    T = Wall((48.35, y0 - .42, 0), (0, -1, 0))
    rome.picture(T, 0, .12, .66, .90, K.dipinto('agnolotti'), G, .03, frame=M['noce'])
    rome.cbox((x0 - .1, y0 - .10), (x1 + .1, 5)); rome.cbox((47.95, y0 - .55), (48.75, y0))
    rome.point('agnolotti', 47.0, y0)


def piatto(M, p):
    lathe([(0, 0), (.12, 0), (.19, .03), (.185, .035), (0, .02)], p, M['white'], G, 12)
    L = K.Lump(); r = np.random.default_rng(2)
    for i in range(9):
        a = i * 2.4; q = .036 * math.sqrt(i)
        x, y, z = p[0] + math.cos(a) * q, p[1] + math.sin(a) * q, p[2] + .035 + .012 * (i % 2)
        L.box((x - .027, y - .02, z), (x + .027, y + .02, z + .022), M['pane' if i % 3 else 'crema'])
    L.done('agnolotti')


def lungo_po(M, F, C):
    kit.chess_table(*P.VENUES['fiume']['at'], M, G, top='stone', legs='stone', seats=('stool', None))
    K.toret(M, 50.35, 3.75, G); rome.point('toret2', 50.35, 3.3)
    K.fermata(M, G, 56.3, 3.75); rome.point('tram_riva', 55.7, 3.2)
    K.binari(M, G, X0, 57.0, -4.4)
    for x in (44.95 + .1, 54.6):
        pass
    K.lampione(M, G, 54.55, 4.0, 3.2)
    K.vaso(M, F, 49.35, 3.95, ('geranium',), .22, .34, 10, .38, .16, seed=2)
    kit.bunting(C, (49.0, 3.4, 2.6), (54.55, 4.0, 3.05), sag=.35, n=13)
    kit.bunting(C, (54.55, 4.0, 3.05), (57.5, 4.6, 3.3), sag=.25, n=7, start=1)


def piede(M, F, C):
    """丘のふもと。坂の両わきの門柱と、低い石垣"""
    y = P.Y0
    for a, b in ((57.0, 61.3), (68.7, 84.0)):
        K.lungo(lambda p, q: (box((p, y - .16, 0), (q, y + .16, .62), M['forte'], G, skip='-z +z'), K.slab((p, y - .22, .62), (q, y + .22, .76), M['chianca'], .03, under=True)), a, b, 4.5)
    for x in (61.35, 68.65):
        K.slab((x - .36, y - .36, 0), (x + .36, y + .36, .24), M['chianca'], .03)
        box((x - .28, y - .28, .24), (x + .28, y + .28, 1.42), M['calce2'], G); K.slab((x - .38, y - .38, 1.42), (x + .38, y + .38, 1.58), M['chianca'], .04, under=True)
        sphere((x, y, 1.84), .26, M['chianca'], G, 12, 8)
    rome.cbox((56.5, y - .30), (61.7, y + .8)); rome.cbox((68.3, y - .30), (85, y + .8))
    K.lampione(M, G, 60.5, 2.45, 3.1); K.lampione(M, G, 69.5, 2.45, 3.1)
    K.bench(M, 59.0, 2.35); rome.cbox((58.2, 2.1), (59.8, 2.7))
    K.vaso(M, F, 70.7, 2.35, ('white_a', 'white_b'), .28, .40, 14, .42, .22, seed=5)


def build(M, F, C):
    K.begin(M, G)
    sponda(M, F, C); fiume(M, F, C); palazzina(M, F, C); trattoria(M, F, C); lungo_po(M, F, C); piede(M, F, C)


def far(pan, M, layer):
    plan.load('orizzonte').giorno(pan, M)
