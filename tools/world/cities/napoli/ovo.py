"""夕日の海。城の門の下の暗い通り、火山をのぞむ見晴らし台、そして橋の先の卵城。"""
import math
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade
from mathutils import Matrix, Vector

K = plan.load('comune')
P = plan.load('plan')
G = 'ovo'
SEA = P.SEA
A = P.ARCO
Y = 36.0                                           # 見晴らし台の北のはし
BX = (32.7, 39.3)                                   # 橋
YC = 49.0                                          # 城の正面
CAMS = {'o_wide': ((31, 18, 6.0), (32, 40, 2.5), 60, 0)}


def arco(M, F, C):
    """城の門の下の通り。南はあいていて、北は窓のない石の壁"""
    x0, x1, zt, h, ys, yn = A['x0'] + .03, A['x1'], A['z'], A['h'], A['ys'], A['yn']
    L = x1 - x0
    N = Wall((x0, yn, 0), (0, -1, 0))
    N.quad((0, L), (0, zt), 0, M['tufo_d'], G)
    N.box((0, L), (0, .5), (0, .05), M['zoc'], G)
    n = 4
    for i in range(n + 1):
        x = x0 + .22 + (L - .44) * i / n
        box((x - .2, yn - .26, 0), (x + .2, yn, zt - 1.12), M['piperno'], G, bevel=.02)
        Q = [(yn - .13 - (yn - .13 - ys) * t, zt - 1.12 + 1.0 * math.sin(math.pi * min(1, t * 1.6) / 2)) for t in np.linspace(0, 1, 9)]
        v, f = [], []
        for y, z in Q:
            v += [(x - .2, y, z), (x + .2, y, z), (x + .2, y, zt), (x - .2, y, zt)]
        for k in range(8):
            a, b = k * 4, k * 4 + 4
            f += [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1), (a + 3, a, b, b + 3)]
        mesh('costola', v, f, M['piperno'], G)
    mesh('soffitto', [(x0, ys, zt), (x1, ys, zt), (x1, yn, zt), (x0, yn, zt)], [(3, 2, 1, 0)], M['tufo_d'], G)
    S = Wall((x0, ys, 0), (0, -1, 0))
    S.quad((0, L), (zt - .12, zt + .16), .04, M['piperno'], G)
    wins = [K.finestra(S, u, 4.6, .8, 1.15, M, G, k=i, mat='verde') for i, u in enumerate((1.6, 4.7, 7.8))]
    facade(S, L, h, wins, M['giallo_n'], G, base=zt)
    K.wslab(S, (-.04, L + .04), (h - .02, h + .16), (-.3, .12), M['chianca'], .03, under=True)
    q = yn - ys
    E = Wall((x1, ys, 0), (1, 0, 0))
    K.casa(M, G, (x1, yn), (1, 0), Y + .9 - yn, h, [], 'tufo', zoc=0)
    K.portico(M, G, E, 0, q, zt, h, [K.finestra(E, u, 4.6, .8, 1.1, M, G, k=k, mat='verde') for k, u in ((0, 1.75), (2, 4.75))], jamb=q, mat='giallo_n')
    # 北へつづく家。東の海べから、広場の教会のうら側が見えないように
    Z = Wall((20.0, Y + .9, 0), (1, 0, 0))
    K.casa(M, G, (20.0, Y + .9), (1, 0), 7.4, 9.4, K.piani(Z, (1.6, 4.0, 6.2), (2.2, 5.0, 7.4), M, G, hs=(1.4, 1.2, 1.0)), 'rosa_n', zoc=0)
    box((13.6, Y + .5, h), (20.0, Y + .9, 9.4), M['rosa_n'], G, skip='-z +x')
    mesh('sotto', [(4, 13, -.03), (A['x0'], 13, -.03), (A['x0'], ys + .2, -.03), (4, ys + .2, -.03)], [(0, 1, 2, 3)], M['piperno'], G)      # 下町の床が消えているときの、すき間うめ
    for u in (1.36, 5.93, 8.21):
        rome.lantern(N, u, 2.45, M, G)
        lathe([(.040, -.12), (.070, .04)], N.p(u, 2.35, .34), M['glow'], G, 6, smooth=False)
        kit.lamp_light((x0 + u, yn - .55, 2.25), 28)
    rome.cbox((x0, yn), (x1, yn + 3))
    K.slab((x0, ys, -.03), (x0 + .36, yn, .012), M['piperno'], .01)            # 昼と夕方の境目の、しきい石
    K.botte(M, G, 15.6, yn - .36); K.botte(M, G, 16.3, yn - .34, h=.62, r=.26)
    # 壁のくぼみに、海の聖人のかわりの、小さなねこの像
    N.box((3.2, 4.1), (1.15, 2.35), (0, .10), M['piperno'], G, bevel=.03)
    N.quad((3.3, 4.0), (1.25, 2.25), .11, M['azzurro'], G)
    kit.piece('n', N.p(3.65, 1.25, .16), .72, M, G, 'marble', tris=300)


def belvedere(M, F, C):
    """手すり、望遠鏡、タラッリの屋台"""
    K.balaustra(M, G, A['x1'] + .15, BX[0] - .35, Y - .02)
    K.balaustra(M, G, BX[1] + .35, 58, Y - .02)
    for a, b in ((A['x1'], BX[0]), (BX[1], 58)):
        K.lungo(lambda p, q: box((p, Y + .15, SEA - .4), (q, Y + .20, 0), M['tufo_d'], G, skip='-y -z'), a, b)
    # 望遠鏡（3本足、しんちゅうの筒。湾のほうへ向く）
    x, y = 29.6, 35.05
    for a in (.5, 2.6, 4.7):
        tube([(x, y, 1.05), (x + math.cos(a) * .30, y + math.sin(a) * .30, .02)], .022, M['wood_d'], G, 5)
    lathe([(.06, 1.0), (.07, 1.10), (.03, 1.20)], (x, y, 0), M['iron'], G, 8)
    tube([(x + .10, y - .42, 1.18), (x + .04, y - .14, 1.24)], .042, M['black'], G, 10)
    tube([(x + .04, y - .16, 1.235), (x - .10, y + .44, 1.36)], .066, M['brass'], G, 12, taper=(.85, 1.2))
    rome.ccyl((x, y), .34); rome.point('cannocchiale', x, y - .2)
    for x in (24.6, 31.6, 40.6, 46.4):
        K.lampione(M, G, x, Y - .62, h=3.2, lit=True); kit.lamp_light((x, Y - .95, 2.95), 48)
    kit.bunting(C, (24.6, Y - .62, 2.95), (31.6, Y - .62, 2.95), sag=.42, n=17)
    kit.bunting(C, (40.6, Y - .62, 2.95), (46.4, Y - .62, 2.95), sag=.4, n=14, start=1)
    K.bench(M, 25.7, 35.0); rome.cbox((24.9, 34.75), (26.5, 35.4))
    K.vaso(M, F, 27.7, 35.2, ('boug_a', 'boug_b'), r=.27, h=.44, n=13, s=.5, up=.28, seed=2)
    taralli(M, F, C)


def taralli(M, F, C):
    x0, x1, y0, y1 = 41.5, 43.6, 34.15, 34.95
    L = K.Lump()
    L.box((x0, y0, .55), (x1, y1, .85), M['rosso']); L.box((x0 - .05, y0 - .06, .85), (x1 + .05, y1 + .04, .91), M['plank'])
    for x in (x0 + .05, x1 - .05):
        for y in (y0 + .04, y1 - .04):
            L.box((x - .03, y - .03, 0), (x + .03, y + .03, 2.3), M['wood_d'])
    L.done('banco')
    K.tenda(M, G, x0 - .2, x1 + .2, y0 - .5, y1 + .1, 2.2, 2.55, b='rosso', n=8)
    r = np.random.default_rng(6)
    for cx in (x0 + .5, x0 + 1.5):
        lathe([(.24, 0), (.33, .16), (.35, .16), (.27, 0)], (cx, (y0 + y1) / 2, .91), M['straw'], G, 12)
        for i in range(9):                                # ねじった輪のタラッリ
            a, d = i * .78, (.17 if i < 7 else .04)
            c = (cx + math.cos(a) * d, (y0 + y1) / 2 + math.sin(a) * d, .98 + (.09 if i >= 7 else .03) + r.uniform(0, .03))
            tube([(c[0] + math.cos(t) * .062, c[1] + math.sin(t) * .062, c[2] + .014 * math.sin(t * 5)) for t in np.linspace(0, 2 * math.pi, 8)[:-1]], .026, M['sfoglia'], G, 5, closed=True)
    rome.cbox((x0 - .1, y0 - .1), (x1 + .1, y1 + .1)); rome.point('taralli', (x0 + x1) / 2, y0 - .15)
    rome.picture(Wall((x0, y0, 0), (0, -1, 0)), 1.05, .70, 1.7, .24, K.insegna('TARALLI', '#FBF3DF', '#A3301F', 300, 44), G, .02)


def ponte(M, F, C):
    """卵城へわたる、低い石の橋"""
    for s, x in ((-1, BX[0]), (1, BX[1])):
        n = 5
        for i in range(n):
            a, b = Y + .1 + (YC - Y - .2) * i / n, Y + .1 + (YC - Y - .2) * (i + 1) / n
            box((x - .16, a, SEA - .4), (x + .16, b, .55), M['tufo'], G, skip='-z -y +y')
            K.slab((x - .24, a, .55), (x + .24, b, .68), M['chianca'], .035, under=True)
        for i in range(4):
            y = Y + .1 + (YC - Y - 1.0) * i / 3
            K.slab((x - .27, y - .25, 0), (x + .27, y + .25, .86), M['chianca'], .05)
        rome.cbox((x - .3, Y - .3), (x + .3, YC))
        for y in (40.2, 46.6):
            kit.street_lamp(x + s * .0, y, M, G, h=3.0, lit=True, collide=False); kit.lamp_light((x - s * .4, y, 2.8), 42)
    kit.chess_table(36.0, 44.9, M, G, top='chianca')
    kit.bunting(C, (BX[0], 46.6, 2.85), (BX[1], 46.6, 2.85), sag=.45, n=16)
    kit.bunting(C, (BX[0], 40.2, 2.9), (30.9, 49, 5.2), sag=.6, n=15, start=1)
    kit.bunting(C, (BX[1], 40.2, 2.9), (41.6, 49, 5.2), sag=.6, n=15, start=2)


def castello(M, F, C):
    """卵城。黄色い石積みの大きなかたまり。正面に、深い門"""
    x0, x1 = 29.6, 47.5
    h = 8.2
    W = Wall((x0, YC, 0), (0, -1, 0))
    u = 36.0 - x0
    gate = dict(u0=u - 1.45, u1=u + 1.45, v0=0, v1=3.7, arch=1.45, depth=.9, sill=False)
    W.quad((gate['u0'], gate['u1']), (0, 3.7), -.88, M['buio'], G)
    slit = [dict(u0=q - .2, u1=q + .2, v0=v, v1=v + 1.0, depth=.35, sill=False) for q, v in ((1.6, 4.6), (3.2, 2.0), (9.7, 2.2), (10.0, 5.2), (3.9, 5.6))]
    for q in slit:
        W.quad((q['u0'], q['u1']), (q['v0'], q['v1']), -.34, M['buio'], G)
    facade(W, 11.6, h, [gate, *slit], M['tufo'], G)
    box((x0, YC, SEA - .5), (x0 + 11.6, YC + .01, 0), M['tufo'], G, skip='-z +y')
    pi, po = bl.arch_pts(gate['u0'], gate['u1'], 2.25, 1.45, 14), bl.arch_pts(gate['u0'] - .42, gate['u1'] + .42, 2.25, 1.87, 14)
    v, f = [], []
    for a, b in zip(pi, po):
        v += [W.p(*a, .14), W.p(*b, .14), W.p(*b, 0), W.p(*a, -.02)]
    for i in range(14):
        c, d = i * 4, i * 4 + 4
        f += [(c, c + 1, d + 1, d), (c + 1, c + 2, d + 2, d + 1), (c + 3, c, d, d + 3)]
    mesh('arco', v, f, M['piperno'], G)
    for a in (gate['u0'] - .42, gate['u1']):
        for i in range(4):
            e = .07 if i % 2 else 0
            W.box((a - e, a + .42 + e), (i * .56, i * .56 + .53), (-.02, .16), M['piperno'], G, bevel=.03)
    for a in np.linspace(gate['u0'] + .2, gate['u1'] - .2, 7):            # 上げ戸のさき
        W.box((a - .035, a + .035), (2.35, 3.7), (-.5, -.44), M['iron'], G)
    W.box((gate['u0'], gate['u1']), (2.9, 2.97), (-.5, -.43), M['iron'], G)
    # 門の上に、卵のかざり
    W.box((u - .62, u + .62), (4.55, 6.15), (0, .16), M['piperno'], G, bevel=.04)
    c = W.p(u, 5.32, .20); sphere(tuple(c), .40, M['marble'], G, 14, 10, (1, .55, 1.36))
    for k in (-1, 1):
        W.box((u + k * .54 - .05, u + k * .54 + .05), (4.65, 6.05), (.1, .22), M['oro'], G)

    def merli(a, b, y, z, n, d=.55):
        for i in range(n):
            x = a + (b - a) * (i + .5) / n
            box((x - (b - a) / n * .30, y, z), (x + (b - a) / n * .30, y + d, z + .85), M['tufo'], G, bevel=.03, skip='-z')
    K.wslab(W, (-.05, 11.65), (h - .5, h - .2), (-.05, .22), M['tufo'], .05, under=True)
    merli(x0, x0 + 11.6, YC, h, 9)
    box((x0, YC, h - .02), (x0 + 11.6, YC + 8, h), M['tufo_d'], G, skip='-z')
    WL = Wall((x0, YC + 9, 0), (-1, 0, 0)); facade(WL, 9, h, [dict(u0=3, u1=3.5, v0=4, v1=5.2, depth=.3, sill=False)], M['tufo'], G, base=SEA - .5)
    # 右の、まるみのある大きな塔と、奥の高い館
    E = Wall((x0 + 11.6, YC + .0 - 1.2, 0), (0, -1, 0)); w2 = x1 - x0 - 11.6; h2 = 11.4
    holes = [dict(u0=q - .55, u1=q + .55, v0=8.0, v1=10.0, arch=.55, depth=.6, sill=False) for q in (1.3, 3.15, 5.0)] + [dict(u0=3.0, u1=3.4, v0=3.4, v1=4.6, depth=.35, sill=False)]
    facade(E, w2, h2, holes, M['tufo'], G, base=SEA - .5)
    for q in holes:
        E.quad((q['u0'], q['u1']), (q['v0'], q['v1']), -q['depth'] + .01, M['buio'], G)
    OV = Wall((x0 + 11.6, YC + 6, 0), (-1, 0, 0)); facade(OV, 7.2, h2, [], M['tufo'], G, base=SEA - .5)
    merli(x0 + 11.6, x1, YC - 1.2, h2, 5)
    K.wslab(E, (-.05, w2 + .05), (h2 - .5, h2 - .2), (-.05, .24), M['tufo'], .05, under=True)
    H = Wall((33.4, YC + 6.5, 0), (0, -1, 0))                                               # 奥の館
    hh = [dict(u0=q - .5, u1=q + .5, v0=10.4, v1=12.2, arch=.5, depth=.5, sill=False) for q in (1.2, 3.2, 5.2, 7.2)]
    facade(H, 8.4, 13.4, hh, M['tufo'], G, base=h - .3)
    for q in hh:
        H.quad((q['u0'], q['u1']), (q['v0'], q['v1']), -.49, M['buio' if q['u0'] > 3 and q['u0'] < 6 else 'glow'], G)
    merli(33.4, 41.8, YC + 6.5, 13.4, 7)
    HL = Wall((33.4, YC + 12, 0), (-1, 0, 0)); HL.quad((0, 5.5), (h - .3, 13.4), 0, M['tufo'], G)
    K.bandiere(C, W, 3.0, 7.2, 1.2, 1.7, d=.2); K.bandiere(C, W, 9.0, 7.2, 1.2, 1.7, d=.2)
    for a in (u - 2.35, u + 2.35):
        rome.lantern(W, a, 2.6, M, G); kit.lamp_light(tuple(W.p(a, 2.4, .6)), 46)
    rome.point('porta', 36.0, YC - .3)
    rome.cbox((x0, YC), (x1, YC + 6))
    # 足もとの岩
    r = np.random.default_rng(3); L = K.Lump()
    for a, b, y in ((29.0, 32.3, YC - .3), (39.8, 48.2, YC - 1.7)):
        x = a
        while x < b:
            s = r.uniform(.55, 1.0)
            T = Matrix.Translation((x + s * .6, y - r.uniform(0, .6), SEA + r.uniform(-.05, .2))) @ Matrix.Rotation(r.uniform(0, 3), 4, 'Z') @ Matrix.Rotation(r.uniform(-.35, .35), 4, 'X') @ Matrix.Rotation(r.uniform(-.3, .3), 4, 'Y')
            L.box((-s, -s * .7, -s * .6), (s, s * .7, s * .5), M['tufo_d'], T=T, skip='-z')
            x += s * 1.3
    L.done('scogli')


def barche(M):
    for x, y, yaw, a, b, s in ((29.6, 39.2, .3, 'azzurro', 'white', 3.4), (26.2, 42.5, -.2, 'rosso', 'white', 3.2), (42.6, 39.6, 2.9, 'white', 'azzurro', 3.4), (46.6, 42.0, .2, 'blu', 'white', 3.2), (23.5, 50, .1, 'white', 'rosso', 3.2)):
        with K.put((x, y, SEA + .02), yaw, 1.1):
            K.rowboat(M, a, b, s, .66)


def build(M, F, C):
    K.begin(M, G)
    arco(M, F, C); belvedere(M, F, C); ponte(M, F, C); castello(M, F, C); barche(M)
    K.sea(M, G, 23, 58, Y + .2, SEA, 32)


def far(pan, M, layer):
    plan.load('orizzonte').tramonto(pan, M)
