"""橋の迷路。駅前の広場、太鼓橋が2つ、井戸の小広場、レモの盤のある中庭。北には、水路が3本。2つめの橋の奥に、ため息橋。"""
import math
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade
from mathutils import Matrix, Vector

K = plan.load('comune')
P = K.P
G = 'calli'
Z, Y0, YN = P.ACQUA, P.Y0, P.YN
A, B_ = P.PONTE1, P.PONTE2
CAMS = {'c_tutto': ((-6, -16, 7), (-2, 8, 1.5), 60, 0), 'rio2': ((21.1, -7.5, 4.6), (21.1, 10, 2.2), 52, 0)}


def stazione(M, F, C):
    """西のはしの駅。白い石の、横に長い建物"""
    x0, x1 = -20.4, P.RIO0[0]
    w, h = x1 - x0, 5.2
    W = Wall((x0, Y0, 0), (0, -1, 0))
    d = K.portale(W, 6.35, 1.25, 2.15, M, G, 'verde', arch=.45)
    W.quad((.9, 2.7), (0, 2.35), -.34, M['buio'], G); W.quad((3.2, 5.0), (0, 2.35), -.34, M['buio'], G)
    big = [dict(u0=a, u1=a + 1.8, v0=0, v1=2.35, arch=.7, depth=.35, sill=False) for a in (.9, 3.2)]
    top = [K.ogiva(W, u, 3.05, .62, 1.25, M, G, k=i) for i, u in enumerate((1.8, 4.1, 7.75))]
    W = K.casa(M, G, (x0, Y0), (0, -1), w, h, [d, *big, *top], 'crema_v')
    rome.picture(W, 5.95, 2.72, 2.3, .54, M['i_stazione'], G, .05, frame=M['verde'])
    o = lathe([(.32, 0), (.32, .08), (.27, .10), (0, .09)], (0, 0, 0), M['iron'], G, 16); f = lathe([(.27, .101), (0, .102)], (0, 0, 0), M['white'], G, 16)
    for q in (o, f):
        q.matrix_world = Matrix.Translation(W.p(5.95, 3.85, 0)) @ Vector((0, -1, 0)).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    W.box((5.935, 5.965), (3.85, 4.04), (.105, .12), M['black'], G); W.box((5.95, 6.10), (3.835, 3.865), (.105, .12), M['black'], G)
    rome.cbox((x0, Y0), (x1, Y0 + 3)); rome.point('stazione', x0 + 6.35, Y0 - .5)
    K.vaso(M, F, x0 + 5.35, Y0 - .30, 'geranium', seed=1); K.vaso(M, F, x1 - .35, Y0 - .32, ('boug_a', 'boug_b'), r=.24, h=.40, n=11, s=.48, up=.26)
    K.bandiere(C, W, 8.2, 4.3)
    K.sponda(M, F, G, x1, 1, Y0, ((7.0, 5.2, 'crema_v'), (6.6, 6.8, 'rosa_v'), (7.6, 5.9, 'ocra_v')), seed=1)


def rio0(M, F, C):
    """駅前の、行き止まりの水路。ゴンドラの渡し場"""
    x0, x1 = P.RIO0
    K.rio(M, G, x0, x1, Y0, 26)
    K.riva_ew(M, G, x0, x1, Y0 + .02)
    rome.cbox((x0, Y0 - .28), (x1, Y0 + 3))
    K.palo(M, x0 + .55, Y0 + .85, 2.5, b='blu'); K.palo(M, x1 - .60, Y0 + 1.0, 2.7, b='red'); K.palo(M, x1 - .5, Y0 + 4.6, 2.4, b='blu', lean=(-.12, 0))
    n = len(bl.GROUPS[G])
    with K.put((-9.75, Y0 + 3.6, Z + .02), -math.pi / 2 + .10):
        K.gondola(M, 5.4)
    bl.part(bl.GROUPS[G][n:], 'barca0', (-9.75, Y0 + 3.6, Z))
    with K.put((-8.5, Y0 + 9.5, Z + .02), math.pi / 2):
        K.gondola(M, 5.0, cover=True, sedili=False, forcola=False)
    rome.point('traghetto', -9.6, Y0 - .1)
    # 渡し場の看板
    tube([(-8.05, Y0 - .24, 0), (-8.05, Y0 - .24, 1.62)], .035, M['verde'], G, 6); rome.ccyl((-8.05, Y0 - .24), .12)
    W = Wall((-8.75, Y0 - .28, 0), (0, -1, 0))
    rome.picture(W, .70, 1.28, 1.15, .32, K.insegna('TRAGHETTO', '#1F6B66', '#FBF6EA'), G, .03, frame=M['verde'])
    # おくの橋と家、教会の鐘楼
    K.ponticello(M, G, x0, x1, 21.0)
    E = Wall((x0, 25.9, 0), (0, -1, 0)); L = x1 - x0
    K.casa(M, G, (x0, 25.9), (0, -1), L, 5.4, [K.lontana(E, a, z, .75, 1.2, M, G, k=int(a)) for a in (1.2, 3.2) for z in (.7, 3.2)], 'rosso_v', base=Z, corner=False)
    campanile(M, -8.6, 30.5, 13.5)


def campanile(M, x, y, h, w=1.5):
    """少しかたむいた、れんがの鐘楼"""
    n = len(bl.GROUPS[G])
    for a, b, m in ((0, h, 'mattone'),):
        box((x - w, y - w, a), (x + w, y + w, b), M[m], G, skip='-z +z')
    K.slab((x - w - .2, y - w - .2, h), (x + w + .2, y + w + .2, h + .35), M['istria'], .05)
    W = Wall((x - w, y - w, 0), (0, -1, 0))
    W.quad((.45, 2 * w - .45), (h + .35, h + 2.4), -.5, M['buio'], G)
    facade(Wall((x - w, y - w, 0), (0, -1, 0)), 2 * w, h + 3.1, [dict(u0=a, u1=a + .85, v0=h + .55, v1=h + 2.4, arch=.42, depth=.45) for a in (.45, 1.70)], M['istria'], G, base=h + .35)
    facade(Wall((x + w, y - w, 0), (1, 0, 0)), 2 * w, h + 3.1, [], M['istria'], G, base=h + .35); facade(Wall((x - w, y + w, 0), (-1, 0, 0)), 2 * w, h + 3.1, [], M['istria'], G, base=h + .35)
    lathe([(w * 1.5, h + 3.1), (w * 1.5, h + 3.3), (0, h + 6.4)], (x, y, 0), M['roof'], G, 4, smooth=False)
    for o in bl.GROUPS[G][n:]:
        o.matrix_world = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(3.2), 4, 'Y') @ Matrix.Translation((-x, -y, 0)) @ o.matrix_world


def angolo(M, F, x0, x1, h, mat, k, shut='verde'):
    """橋のたもとの、南へせり出した家"""
    W = Wall((x0, YN, 0), (0, -1, 0)); w = x1 - x0
    zc = K.quota(x0 + w / 2, 0)
    a = [K.finestra(W, w / 2, 3.35 + .15 * (k % 2), .82, 1.35, M, G, mat=shut, k=k)]
    K.casa(M, G, (x0, YN), (0, -1), w, h, a, mat)
    L = K.Lump()                                       # 広場の側の、横の壁（うすい板。水路の側は rio_ が持つ）
    x, k = (x1, -1) if x0 in (A['e'], B_['e']) else (x0, 1)
    for z0, z1, m in ((0, .62, 'zoc'), (.62, h, mat)):
        L.box((min(x, x + .05 * k), YN + .012, z0), (max(x, x + .05 * k), Y0 + .10, z1), M[m])
    L.done('fianco_casa')
    rome.cbox((x0, YN), (x1, YN + 4))
    return W


def bacaro(M, F, C, x0, x1, nome, lato):
    """立ち食いの酒場の窓。台に、ひと口のおつまみ"""
    W = Wall((x0, Y0, 0), (0, -1, 0)); w = x1 - x0; c = w / 2
    W.quad((c - .80, c + .80), (.72, 2.15), -.42, M['buio'], G)
    ho = [dict(u0=c - .80, u1=c + .80, v0=.72, v1=2.15, arch=0, depth=.42)]
    K.wslab(W, (c - .95, c + .95), (.62, .72), (-.30, .34), M['istria'], .02, under=True)
    L = K.Lump()                                       # おくの棚のびん
    for i in range(9):
        a = c - .66 + i * .165
        L.box(W.p(a - .035, 1.52, -.40), W.p(a + .035, 1.52 + .20 + .05 * (i % 3), -.33), M[('lib_v', 'bruno', 'velluto')[i % 3]])
    L.box(W.p(c - .78, 1.48, -.42), W.p(c + .78, 1.52, -.28), M['legno']); L.done('bottiglie')
    K.tenda(M, G, x0 + c - 1.0, x0 + c + 1.0, Y0 - .62, Y0 - .02, 2.18, 2.58, b=lato, n=9)
    rome.picture(W, c, 2.74, 1.5, .34, K.insegna(nome), G, .05, frame=M['bruno'])
    rome.cbox((x0 + c - 1, Y0 - .36), (x0 + c + 1, Y0))
    return W, c, ho


def cicchetti(M, W, c):
    """ひと口のおつまみ。丸いパンの上に、いろいろ。小さなようじ"""
    L = K.Lump()
    for r in range(2):
        for i in range(6):
            a, d = c - .62 + i * .245, .20 - r * .26
            q = W.p(a, .72, d)
            lathe([(.085, 0), (.09, .02), (.08, .038), (0, .038)], q, M['pane'], G, 6)
            m = ('bacca', 'gambero', 'polenta', 'oliva', 'bacca', 'velluto')[(i + 2 * r) % 6]
            sphere((q.x, q.y, q.z + .055), .055, M[m], G, 6, 3, (1, 1, .6))
            sphere((q.x, q.y, q.z + .098), .020, M['oliva' if m != 'oliva' else 'velluto'], G, 5, 3)
            L.box((q.x - .004, q.y - .004, q.z + .09), (q.x + .004, q.y + .004, q.z + .19), M['ivory'], skip='-z')
    L.done('stecchini')


def baccala(M, W, c):
    """干しダラの白いクリーム。ポレンタの上に"""
    q = W.p(c - .42, .72, -.02)
    lathe([(0, 0), (.13, 0), (.24, .12), (.25, .14), (.21, .13), (0, .11)], q, M['white'], G, 10)
    lathe([(.21, .13), (.15, .20), (.07, .25), (0, .27)], q, M['bacca'], G, 9, bump=lambda a, z: .10 * math.sin(3 * a + z * 30))
    sphere((q.x, q.y, q.z + .275), .025, M['oliva'], G, 6, 4)
    L = K.Lump()
    p = W.p(c + .30, .72, 0)
    L.box((p.x - .34, p.y - .22, p.z), (p.x + .34, p.y + .22, p.z + .02), M['legno'])
    for i in range(6):
        a, b = p.x - .22 + (i % 3) * .22, p.y - .10 + (i // 3) * .21
        L.box((a - .075, b - .06, p.z + .02), (a + .075, b + .06, p.z + .055), M['polenta'])
    L.done('polenta')
    for i in range(6):
        a, b = p.x - .22 + (i % 3) * .22, p.y - .10 + (i // 3) * .21
        sphere((a, b, p.z + .075), .05, M['bacca'], G, 6, 3, (1.1, .9, .6))


def rio_(M, F, C, p, ovest, est, fondo, seed):
    """橋の下の水路。北へまっすぐのび、奥の小さな橋で終わる"""
    w, e = p['w'], p['e']
    K.rio(M, G, w, e, P.S - 3, fondo)
    K.ponte(M, G, p)
    K.sponda(M, F, G, w, 1, YN, ovest, seed)
    K.sponda(M, F, G, e, -1, YN, est, seed + 1)


def rio1(M, F, C):
    rio_(M, F, C, A, ((6.4, 5.6, 'rosso_v'), (7.0, 6.9, 'crema_v'), (7.0, 5.8, 'rosa_v')), ((5.6, 6.2, 'ocra_v'), (7.4, 5.5, 'rosa_v'), (7.4, 6.6, 'rosso_v')), 24.4, 2)
    K.ponticello(M, G, A['w'], A['e'], 18.6)
    E = Wall((A['w'], 24.3, 0), (0, -1, 0)); L = A['e'] - A['w']
    K.casa(M, G, (A['w'], 24.3), (0, -1), L, 5.6, [K.lontana(E, a, z, .8, 1.25, M, G, k=int(a), arch=.38 if z > 2 else 0, shut=None if z > 2 else 'verde') for a in (1.2, 3.1, 5.0) for z in (.6, 3.2)], 'ocra_v', base=Z, corner=False)
    K.stesa(C, (A['w'] + .1, 8.2, 4.3), (A['e'] - .1, 8.6, 4.2), seed=4, h=(.6, 1.0)); K.stesa(C, (A['w'] + .1, 13.4, 4.7), (A['e'] - .1, 13.0, 4.8), seed=9, h=(.6, 1.0))
    with K.put((A['w'] + 1.0, 9.4, Z + .02), math.pi / 2 - .04):
        K.rowboat(M, 'verde', 'white', 3.4, .62)
    with K.put((A['e'] - 1.05, 13.6, Z + .02), -math.pi / 2):
        K.gondola(M, 5.2, cover=True, sedili=False, forcola=False)
    for x, y, b in ((A['w'] + .35, 7.0, 'verde'), (A['e'] - .4, 10.4, 'red')):
        K.palo(M, x, y, 1.9, b=b)


def sospiri(M):
    """ため息橋。白い石の、屋根と窓のある渡り廊下"""
    x0, x1, y0, y1, z0 = B_['w'], B_['e'], 11.2, 12.9, 2.5
    W = Wall((x0, y0, 0), (0, -1, 0)); L, c = x1 - x0, (x1 - x0) / 2
    n = 16; r = L / 2
    giu = lambda u: z0 + .95 * math.sqrt(max(0, 1 - ((u - c) / r) ** 2)) - .55  # noqa: E731
    su = lambda u: 5.0 + .62 * max(0, 1 - ((u - c) / r) ** 2) ** .8  # noqa: E731
    U = [L * i / n for i in range(n + 1)]
    v = [q for u in U for q in (W.p(u, giu(u), 0), W.p(u, giu(u) + .30, 0), W.p(u, giu(u) + .30, .0), W.p(u, su(u), 0))]
    wins = [(c - .95, .72), (c + .95, .72)]
    # 窓の所をさけて、壁を張る
    us = sorted({*U, *[a + s * w / 2 for a, w in wins for s in (-1, 1)]})
    f, V = [], []
    for a, b in zip(us[:-1], us[1:]):
        m = (a + b) / 2; hole = any(abs(m - q) < w / 2 for q, w in wins)
        for lo, hi in (((giu(a), giu(b)), (3.55, 3.55)), ((3.55, 3.55), (4.55, 4.55)), ((4.55, 4.55), (su(a), su(b)))):
            if hole and lo[0] == 3.55:
                continue
            k = len(V); V += [W.p(a, lo[0]), W.p(b, lo[1]), W.p(b, hi[1]), W.p(a, hi[0])]; f.append((k, k + 1, k + 2, k + 3))
    mesh('sospiri', V, f, M['istria'], G)
    for q, w in wins:                                  # 石のこうし窓
        W.quad((q - w / 2, q + w / 2), (3.55, 4.55), -.16, M['buio'], G)
        S = K.Lump()
        for i in range(1, 5):
            S.box(W.p(q - w / 2 + w * i / 5 - .02, 3.55, -.12), W.p(q - w / 2 + w * i / 5 + .02, 4.55, -.05), M['istria_d'], skip='-z +z')
        for i in range(1, 6):
            S.box(W.p(q - w / 2, 3.55 + i / 6 - .02, -.12), W.p(q + w / 2, 3.55 + i / 6 + .02, -.05), M['istria_d'], skip='-x +x')
        S.done('grata')
        K.wslab(W, (q - w / 2 - .14, q + w / 2 + .14), (3.42, 3.55), (0, .14), M['istria'], .02, under=True)
        K.wslab(W, (q - w / 2 - .14, q + w / 2 + .14), (4.55, 4.68), (0, .14), M['istria'], .02, under=True)
    D = K.Lump()
    for u in (.06, c - .22, L - .40):                   # 付け柱
        D.box(W.p(u, 3.3, 0), W.p(u + .34 if u < c else u + .34, 4.85, .12), M['istria'])
    D.done('lesene')
    for lo, hi, dd in ((giu, .30, .10), (su, .16, .16)):  # アーチのふちと、丸い屋根のふち
        s = [q for u in U for q in (W.p(u, lo(u), dd), W.p(u, lo(u) + hi, dd), W.p(u, lo(u), 0), W.p(u, lo(u) + hi, 0))]
        mesh('cornice', s, [t for i in range(n) for t in ((4 * i, 4 * i + 4, 4 * i + 5, 4 * i + 1), (4 * i + 1, 4 * i + 5, 4 * i + 7, 4 * i + 3), (4 * i + 2, 4 * i + 6, 4 * i + 4, 4 * i))], M['istria'], G)
    s = [q for u in U for q in ((x0 + u, y0, giu(u)), (x0 + u, y1, giu(u)), (x0 + u, y0, su(u) + .16), (x0 + u, y1, su(u) + .3))]
    mesh('volta', s, [(4 * i, 4 * i + 1, 4 * i + 5, 4 * i + 4) for i in range(n)] + [(4 * i + 2, 4 * i + 6, 4 * i + 7, 4 * i + 3) for i in range(n)], M['istria_d'], G)
    for i, u in enumerate((c - 1.9, c, c + 1.9)):       # 小さな飾り
        sphere(tuple(W.p(u, su(u) + .30, .02)), .13, M['istria'], G, 8, 6)
    sphere(tuple(W.p(c, giu(c) + .12, .14)), .16, M['istria_d'], G, 8, 6)


def rio2(M, F, C):
    rio_(M, F, C, B_, ((7.4, 6.6, 'istria'), (7.4, 6.9, 'istria'), (7.0, 6.0, 'crema_v')), ((7.4, 6.4, 'istria_d'), (7.4, 6.2, 'istria_d'), (7.0, 6.6, 'rosa_v')), 26.0, 5)
    sospiri(M)
    K.ponticello(M, G, B_['w'], B_['e'], 19.6)
    E = Wall((B_['w'], 25.6, 0), (0, -1, 0)); L = B_['e'] - B_['w']
    K.casa(M, G, (B_['w'], 25.6), (0, -1), L, 5.0, [K.lontana(E, a, z, .8, 1.25, M, G, k=int(a)) for a in (1.2, 2.9, 4.6) for z in (.6, 2.9)], 'rosso_v', base=Z, corner=False)
    n = len(bl.GROUPS[G])
    with K.put((B_['w'] + 1.55, 7.6, Z + .02), math.pi / 2 + .05):
        K.gondola(M, 5.6)
    bl.part(bl.GROUPS[G][n:], 'barca2', (B_['w'] + 1.55, 7.6, Z))
    for x, y, b in ((B_['w'] + .4, 5.3, 'blu'), (B_['w'] + .45, 10.2, 'blu'), (B_['e'] - .45, 8.2, 'red')):
        K.palo(M, x, y, 2.0, b=b)
    rome.point('sospiri', 21.1, YN - .4)


def pozzo(M, F, x, y):
    """広場のまん中の井戸。白い石の、ふくらんだ箱"""
    lathe([(.95, 0), (.95, .13), (.80, .13), (.80, .24), (.62, .24)], (x, y, 0), M['istria_d'], G, 8, smooth=False)
    lathe([(.50, .24), (.55, .32), (.50, .38), (.62, .72), (.66, .82), (.60, .86), (.46, .86), (.44, .80), (0, .80)], (x, y, 0), M['istria'], G, 12)
    lathe([(.40, .87), (.40, .90), (0, .92)], (x, y, 0), M['iron'], G, 8)
    for k in range(4):
        a = -math.pi / 2 + (k - 1.5) * .7
        sphere((x + math.cos(a) * .58, y + math.sin(a) * .58, .60), .085, M['istria_d'], G, 7, 5)
    rome.ccyl((x, y), .85); rome.point('pozzo', x, y - .5)


def frittelle(M, F, C, x, y):
    """揚げ菓子の屋台"""
    L = K.Lump()
    L.box((x - .85, y - .34, .54), (x + .85, y + .40, .60), M['legno']); L.box((x - .80, y - .30, .10), (x + .80, y - .26, .54), M['velluto'])
    for s in (-1, 1):
        L.box((x + s * .80 - .025, y - .30, .10), (x + s * .80 + .025, y + .36, .54), M['velluto'])
        L.box((x + s * .82 - .025, y - .32, 0), (x + s * .82 + .025, y - .27, 2.0), M['white'], skip='-z'); L.box((x + s * .82 - .025, y + .34, 0), (x + s * .82 + .025, y + .39, 2.3), M['white'], skip='-z')
    L.done('banco')
    K.tenda(M, G, x - 1.0, x + 1.0, y - .55, y + .42, 1.98, 2.34, b='velluto', n=9)
    r = np.random.default_rng(3)
    for i, (a, b) in enumerate(((x - .42, 11), (x + .22, 8))):  # 粉砂糖をかけた、まるい揚げ菓子の山
        lathe([(0, 0), (.24, 0), (.29, .03), (.24, .025), (0, .02)], (a, y, .60), M['white'], G, 9)
        for j in range(b):
            q = j * 2.4; s, z = (.17, .0) if j < 6 else (.09, .085) if j < 10 else (0, .16)
            c = (a + math.cos(q) * s, y + math.sin(q) * s * .8, .665 + z)
            sphere(c, .070, M['fritto'], G, 6, 4, (1, 1, .85), wob=.08); sphere((c[0], c[1], c[2] + .016), .062, M['bacca'], G, 6, 3, (1, 1, .75))
    rome.cbox((x - .9, y - .36), (x + .9, y + .45)); rome.point('frittelle', x, y - .35)


def campiello(M, F, C):
    """井戸の小広場"""
    angolo(M, F, A['e'], 6.4, 6.2, 'ocra_v', 1, 'verde')
    W = Wall((6.4, Y0, 0), (0, -1, 0))
    h1 = [K.portale(W, 1.1, 1.05, 2.05, M, G, 'bruno', arch=.4), K.finestra(W, 3.0, .85, .82, 1.2, M, G, mat='verde', k=1), *K.polifora(W, 2.2, 3.35, 3, .62, 1.5, M, G, F, k=0, seed=2)]
    K.casa(M, G, (6.4, Y0), (0, -1), 4.5, 6.9, h1, 'rosa_v')
    V = Wall((10.9, Y0, 0), (0, -1, 0))
    h2 = [K.portale(V, 3.3, 1.0, 2.0, M, G, 'azzurro', arch=.35), K.finestra(V, 1.2, .85, .8, 1.2, M, G, mat='bruno', k=0), K.finestra(V, 1.2, 3.3, .8, 1.3, M, G, mat='bruno', k=2), K.finestra(V, 3.3, 3.3, .8, 1.3, M, G, mat='bruno', k=1)]
    K.casa(M, G, (10.9, Y0), (0, -1), 4.3, 5.9, h2, 'crema_v'); K.balcone(V, 3.3, 3.26, 1.5, M, G, F, seed=3)
    rome.cbox((6.4, Y0), (15.2, Y0 + 3))
    angolo(M, F, 15.2, B_['w'], 6.6, 'istria', 0, 'bruno')
    pozzo(M, F, 11.9, 2.3)
    frittelle(M, F, C, 13.8, 4.15)
    kit.chess_table(9.0, 2.2, M, G)
    kit.bunting(C, (6.6, 4.5, 5.3), (15.0, 4.5, 5.0), n=20)
    rome.picture(W, 1.1, 2.62, 1.3, .30, K.insegna('CAMPIELLO DEL POZZO', '#FBF6EA', '#26252B'), G, .03, frame=M['nero'])
    K.camino(M, G, 8.6, Y0 + 1.6, 7.3, 1.7, mat='rosa_v'); K.camino(M, G, 13.0, Y0 + 1.5, 6.4, 1.6, mat='crema_v')
    K.fanale(M, G, 6.95, 4.15, 2.6)


def campo(M, F, C):
    """駅前"""
    x1 = P.RIO0[1]
    W, c, ho = bacaro(M, F, C, x1, -5.4, 'CICCHETTI', 'velluto')
    ho += [K.ogiva(W, 1.0, 3.3, .72, 1.45, M, G, k=1)]
    K.casa(M, G, (x1, Y0), (0, -1), 2.0, 6.4, ho, 'verde_v'); cicchetti(M, W, c); rome.point('cicchetti', x1 + c, Y0 - .3)
    rome.cbox((x1, Y0), (-5.4, Y0 + 3))
    K.sponda(M, F, G, x1, -1, Y0, ((6.6, 6.4, 'verde_v'), (7.4, 5.4, 'rosso_v'), (7.0, 6.5, 'crema_v')), seed=6)
    S = Wall((-5.4, Y0, 0), (-1, 0, 0)); S.quad((0, Y0 - YN), (0, 5.6), 0, M['rosso_v'], G)
    angolo(M, F, -5.4, A['w'], 5.6, 'rosso_v', 2, 'verde')
    K.camino(M, G, -6.3, Y0 + 1.5, 6.9, 1.6, mat='verde_v'); K.camino(M, G, -4.0, YN + 1.4, 6.0, 1.6, mat='rosso_v'); K.camino(M, G, -14.0, Y0 + 1.7, 5.6, 1.6, mat='crema_v')
    K.fanale(M, G, -12.6, 4.3, 2.7)
    kit.bunting(C, (-19.5, 4.5, 4.7), (-12.0, 4.5, 4.7), n=18)


def corte(M, F, C):
    """2つめの橋の先。レモの盤と、干しダラの店"""
    angolo(M, F, B_['e'], 26.8, 6.4, 'istria_d', 2, 'verde')
    W, c, ho = bacaro(M, F, C, 26.8, 29.2, 'OSTERIA', 'verde')
    ho += [K.finestra(W, 1.2, 3.35, .8, 1.3, M, G, mat='verde', k=0)]
    K.casa(M, G, (26.8, Y0), (0, -1), 2.4, 6.0, ho, 'ocra_v'); baccala(M, W, c); rome.point('baccala', 28.0, Y0 - .3)
    V = Wall((29.2, Y0, 0), (0, -1, 0))
    h = [K.portale(V, 4.7, 1.1, 2.1, M, G, 'verde', arch=.4), K.ogiva(V, 1.0, .85, .66, 1.45, M, G, k=2), K.ogiva(V, 2.6, .85, .66, 1.45, M, G, k=1), *K.polifora(V, 3.0, 3.45, 4, .60, 1.55, M, G, F, k=1, seed=5)]
    K.casa(M, G, (29.2, Y0), (0, -1), 6.0, 7.3, h, 'rosso_v')
    E = Wall((35.2, Y0, 0), (1, 0, 0)); E.quad((0, 2.2), (0, 7.3), 0, M['rosso_v'], G)
    rome.cbox((26.8, Y0), (35.2, Y0 + 3))
    kit.chess_table(30.6, 2.2, M, G)
    # レモの荷物: 立てかけたオール、たる、もやい綱
    for i, x in enumerate((32.6, 32.85, 33.05)):
        tube([(x, Y0 - .62 + .05 * i, 0), (x + .12, Y0 - .10, 2.7 - .1 * i)], .024, M['legno'], G, 5)
        box((x - .06, Y0 - .66 + .05 * i, .0), (x + .06, Y0 - .62 + .05 * i, .62), M[('velluto', 'white', 'verde')[i]], G)
    rome.cbox((32.4, Y0 - .7), (33.3, Y0))
    K.botte(M, G, 34.6, 4.3); K.vaso(M, F, 29.35, Y0 - .28, 'geranium', seed=7)
    K.fanale(M, G, 27.2, 4.25, 2.6) if False else None
    kit.bunting(C, (27.0, 4.5, 5.2), (35.0, 4.5, 5.5), n=20, start=1)
    K.camino(M, G, 31.4, Y0 + 1.6, 7.7, 1.7, mat='rosso_v'); K.camino(M, G, 27.8, Y0 + 1.5, 6.4, 1.6, mat='ocra_v')


def segni(M):
    """はげたしっくい"""
    for o, u, v, r, k in (((-20.4, Y0), 5.2, 1.0, .30, 1), ((6.4, Y0), 2.02, 2.62, .20, 2), ((6.4, Y0), 4.1, 3.0, .42, 3), ((10.9, Y0), 2.3, 1.0, .18, 4), ((10.9, Y0), 2.3, 4.6, .34, 5),
                          ((29.2, Y0), 3.6, 1.05, .32, 6), ((29.2, Y0), 5.2, 3.2, .46, 7), ((26.8, Y0), 2.1, 3.0, .26, 8)):
        K.scrostato(Wall((*o, 0), (0, -1, 0)), u, v, r, M, G, k)
    for x0, u, v, r, k in ((-5.4, .5, 2.0, .36, 9), (A['e'], 2.2, 1.9, .42, 10)):
        K.scrostato(Wall((x0, YN, 0), (0, -1, 0)), u, v, r, M, G, k)


def build(M, F, C):
    K.begin(M, G)
    stazione(M, F, C); rio0(M, F, C); campo(M, F, C)
    rio1(M, F, C); campiello(M, F, C); rio2(M, F, C); corte(M, F, C); segni(M)


def far(pan, M, layer):
    plan.load('orizzonte').giorno(pan, M)
