"""暗い通りと、ガラス屋根の喫茶店通り。コーヒーの店、細長いパンの窓、チョコレートの店。上の階には、鉄の手すりの回廊。"""
import math
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade

K = plan.load('comune')
P = plan.load('plan')
G = 'galleria'
V, A = P.PASSAGGIO, P.GALLERIA
CAMS = {'g_wide': ((35, -13, 4.5), (35, 6, 3.0), 60, 0)}


def volta(M, F, C):
    """建物の下の、暗い通り。朝から昼へ"""
    x0, x1, ys, yn, zt, h = V['x0'], V['x1'], V['ys'], V['yn'], V['z'], V['h']
    L = x1 - x0; g = K.Lump()
    N = Wall((x0, yn, 0), (0, -1, 0))
    d = K.porta(N, L / 2, 1.3, 2.4, M, G, 'verde', arch=.5)
    facade(N, L, zt, [d], M['calce3'], G, base=.6); facade(N, L, .6, [d], M['zoc'], G, plain=True)
    n = 3
    for i in range(n + 1):                         # アーチの骨
        x = x0 + .22 + (L - .44) * i / n
        box((x - .20, yn - .20, 0), (x + .20, yn, zt - 1.0), M['chianca'], G)
        Q = [(yn - .10 - (yn - .10 - ys) * t, zt - 1.0 + .90 * math.sin(math.pi * min(1, t * 1.7) / 2)) for t in np.linspace(0, 1, 9)]
        v, f = [], []
        for y, z in Q:
            v += [(x - .19, y, z), (x + .19, y, z), (x + .19, y, zt), (x - .19, y, zt)]
        for k in range(8):
            a, b = k * 4, k * 4 + 4
            f += [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1), (a + 3, a, b, b + 3)]
        mesh('costola', v, f, M['chianca'], G)
    mesh('soffitto', [(x0, ys, zt), (x1, ys, zt), (x1, yn, zt), (x0, yn, zt)], [(3, 2, 1, 0)], M['calce3'], G)
    S = Wall((x0, ys, 0), (0, -1, 0))
    K.muro(M, G, S, L, h, [K.vetro(S, g, M, G, u, 4.7, .85, 1.1, i) for i, u in enumerate((1.6, 4.8, 8.0))], 'calce', zoc=0, base=zt)
    S.box((0, L), (zt - .02, zt + .24), (-.02, .07), M['chianca'], G)
    K.tetto(M, G, S, 0, L, h)
    # 昼の側の口と、その北の壁
    E = Wall((x1, ys, 0), (1, 0, 0)); q = yn - ys
    K.muro(M, G, E, q, h, [K.vetro(E, g, M, G, u, 4.7, .85, 1.1, i) for i, u in enumerate((1.8, 4.5))], 'calce3', zoc=0, base=zt)
    E.box((0, q), (zt - .02, zt + .24), (-.04, .07), M['chianca'], G)
    D = Wall((x1, yn, 0), (1, 0, 0)); K.muro(M, G, D, A['yn'] - yn, h, [], 'calce3')
    g.done('volta')
    for u in (1.4, L - 1.4):
        rome.lantern(N, u, 2.6, M, G)
        lathe([(.040, -.12), (.070, .04)], N.p(u, 2.50, .34), M['glow'], G, 6, smooth=False)
        kit.lamp_light((x0 + u, yn - .55, 2.4), 26)
    W = N
    for u in (2.55, L - 2.55):
        rome.picture(W, u, .95, .72, .99, K.dipinto('manifesto'), G, .03, frame=M['noce'])
    K.vaso(M, F, x1 + .55, 3.6, ('bush_a',), .30, .46, 16, .42, .34, mat='chianca', collide=False)
    rome.cbox((x0, yn), (x1, yn + 6)); rome.cbox((x1, yn - .05), (x1 + 1.1, 7))


def bottega(M, W, L, u0, u1, h, mat, nome, porta_u, colonne, base='noce'):
    """木の店がまえ1つぶん。看板、わく、下の羽目板、ガラス"""
    m = M[mat]
    # 店の奥の暗がり。1枚の面だと、すき間からしか見えないので、焼くときに捨てられる。細く分けて、見える所だけ残す
    n, zs = round((u1 - u0) / .12), (0, .75, 1.5, 2.25, h - .55)
    for i in range(n):
        for z0, z1 in zip(zs, zs[1:]):
            W.quad((u0 + (u1 - u0) * i / n, u0 + (u1 - u0) * (i + 1) / n), (z0, z1), -.55, M['buio'], G)
    s0, s1 = (u0 + u1) / 2 - min(3.6, u1 - u0 - .5) / 2 + .06, (u0 + u1) / 2 + min(3.6, u1 - u0 - .5) / 2 - .06
    for a, b, z0, z1 in ((u0, s0, h - .62, h), (s1, u1, h - .62, h), (s0, s1, h - .62, h - .50), (s0, s1, h - .12, h)):
        L.box(W.p(a, z0, -.30), W.p(b, z1, .16), m)   # 看板のうしろの板。1枚だと看板にかくれて捨てられるので、見える所で分ける
    L.box(W.p(u0 - .06, h, -.30), W.p(u1 + .06, h + .09, .26), M['oro'])
    for a, b in colonne:                           # 柱のあいだが、窓か戸口
        L.box(W.p(a, 0, -.30), W.p(b, h - .62, .12), m); L.box(W.p(a - .02, 0, -.3), W.p(b + .02, .18, .16), M[base]); L.box(W.p(a - .02, h - .74, -.3), W.p(b + .02, h - .62, .17), M['oro'])
    K.insegna(M, G, W, (u0 + u1) / 2, h - .55, min(3.6, u1 - u0 - .5), .48, nome, .19)


def vetrina(M, W, L, a, b, h, mat, k=0, pannello=.62):
    """かざり窓。下に羽目板、中に明るい台とうしろの壁"""
    m = M[mat]
    L.box(W.p(a, 0, -.20), W.p(b, pannello, .06), m)
    L.box(W.p(a + .10, .10, .06), W.p(b - .10, pannello - .10, .085), M['noce_c'])
    L.box(W.p(a, pannello, -.52), W.p(b, pannello + .05, .10), M['oro'])
    W.quad((a - .14, b + .14), (pannello, h + .16), -.50, M['crema'], G)
    L.box(W.p(a, h - .06, -.1), W.p(b, h, .06), M['oro'])


def torta(M, p, r, h, mat, n=10):
    lathe([(0, 0), (r * 1.25, 0), (r * 1.3, .015), (0, .015)], p, M['white'], G, n)
    lathe([(r, .015), (r, h), (r * .9, h + .015), (0, h + .02)], p, M[mat], G, n)


def negozi(M, F, C):
    """北の壁。1階は3つの店、2階は回廊の手すりと窓"""
    y, x0, x1, zt = A['yn'], A['x0'], A['x1'], A['z']
    W = Wall((x0, y, 0), (0, -1, 0)); w = x1 - x0; L = K.Lump(); h1 = 3.10
    q = lambda x: x - x0  # noqa: E731
    # 店と店のあいだの、石の柱
    for a, b in ((25.2, 26.5), (33.0, 33.5), (37.0, 37.5), (43.0, 44.6)):
        L.box(W.p(q(a), 0, -.30), W.p(q(b), h1 + .1, .05), M['calce3']); L.box(W.p(q(a), 0, -.3), W.p(q(b), .55, .10), M['zoc'])
    # コーヒーの店（26.5〜33.0）
    c = [(q(26.5), q(26.75)), (q(28.55), q(28.75)), (q(29.95), q(30.15)), (q(31.55), q(31.7)), (q(32.75), q(33.0))]
    bottega(M, W, L, q(26.5), q(33.0), h1, 'noce', 'caffe', q(29.3), c)
    vetrina(M, W, L, c[0][1], c[1][0], h1 - .74, 'noce'); vetrina(M, W, L, c[2][1], c[3][0], h1 - .74, 'noce'); vetrina(M, W, L, c[3][1], c[4][0], h1 - .74, 'noce')
    d = K.porta(Wall(W.p(0, 0, -.12), tuple(W.n)), q(29.35), 1.10, 2.30, M, G, 'noce_c', arch=0)
    for i in range(3):                             # 窓の中の、3つの色の飲み物とケーキ
        X = 27.05 + i * .56
        bicchiere(M, L, (X, y + .28, .67), .085, .20)
    torta(M, (30.55, y + .28, .67), .15, .12, 'cioc'); torta(M, (31.10, y + .28, .67), .14, .10, 'crema')
    torta(M, (32.2, y + .28, .67), .19, .14, 'cioc')
    # パンの窓（33.5〜37.0）
    c = [(q(33.5), q(33.7)), (q(35.4), q(35.55)), (q(36.8), q(37.0))]
    bottega(M, W, L, q(33.5), q(37.0), h1, 'verde', 'grissini', 0, c, 'ferro')
    vetrina(M, W, L, c[0][1], c[1][0], h1 - .74, 'verde')
    K.porta(Wall(W.p(0, 0, -.12), tuple(W.n)), q(36.17), 1.05, 2.30, M, G, 'verde', arch=0)
    r = np.random.default_rng(4)
    for i in range(4):                             # つぼに立てた、細長いパン
        X = 33.98 + i * .40
        lathe([(.0, 0), (.085, 0), (.10, .10), (.085, .26), (.095, .28)], (X, y + .26, .67), M['terra_l' if i % 2 else 'white'], G, 9)
        for k in range(9):
            a, s = r.uniform(0, 6.28), r.uniform(.02, .06)
            p = Vector_(X + math.cos(a) * s, y + .26 + math.sin(a) * s * .6, .80); t = r.uniform(.55, .82)
            tube([p, p + Vector_(math.cos(a) * s * 1.6, math.sin(a) * s, t)], .013, M['pane'], G, 4)
    # チョコレートの店（37.5〜43.0）
    c = [(q(37.5), q(37.7)), (q(39.4), q(39.55)), (q(40.75), q(40.9)), (q(42.8), q(43.0))]
    bottega(M, W, L, q(37.5), q(43.0), h1, 'velluto', 'cioccolato', 0, c)
    vetrina(M, W, L, c[0][1], c[1][0], h1 - .74, 'velluto'); vetrina(M, W, L, c[2][1], c[3][0], h1 - .74, 'velluto')
    K.porta(Wall(W.p(0, 0, -.12), tuple(W.n)), q(40.15), 1.05, 2.30, M, G, 'velluto', arch=0)
    piramide(M, L, 41.85, y + .27, .67, .85); piramide(M, L, 38.55, y + .27, .67, .70)
    # 2階。回廊の床と手すり、窓
    K.fascia(M, G, W, 0, w, h1 + .09, .18, .55)
    K.ringhiera(M, G, W, 0, w, h1 + .27, .74, .50, .20, 'ferro_v')
    ho = [K.vetro(W, L, M, G, .95 + i * 1.94, h1 + .35, .95, 1.55, i, tondo=.42, stipite=.10, largo=.14) for i in range(10)]
    L.done('negozi')
    K.muro(M, G, W, w, zt + .5, ho, 'calce3', zoc=0, base=h1 + .09, cima=False)
    K.fascia(M, G, W, 0, w, zt - .02, .20, .26)
    for u in (q(26.0), q(33.25), q(37.25), q(43.6)):
        n = len(bl.GROUPS[G])
        rome.lantern(W, u, 2.45, M, G, .42)
    rome.cbox((x0, y - .22), (x1, y + 3))


def Vector_(*a):
    from mathutils import Vector
    return Vector(a)


def bicchiere(M, L, p, r, h):
    """ビチェリン。小さなグラスに、コーヒー・チョコレート・白いクリームの3つの層"""
    x, y, z = p
    lathe([(0, 0), (r * .75, 0), (r * .25, .02), (r * .22, .05), (r * .72, .065)], p, M['glass_v'], G, 9)
    lathe([(r * .72, .065), (r * .86, h * .50)], p, M['cioc'], G, 9); lathe([(r * .86, h * .50), (r * .92, h * .68)], p, M['pane'], G, 9)
    lathe([(r * .92, h * .68), (r, h), (r * .6, h + .02), (0, h + .035)], p, M['crema'], G, 9)


def piramide(M, L, x, y, z, w):
    """金の紙で包んだ、舟の形のチョコレートの山"""
    for j in range(4):
        n = 5 - j
        for i in range(n):
            a = x + (i - (n - 1) / 2) * w / 5; b = z + j * .095; s, t = w / 11, .045
            L.add([(a - s, y - t, b), (a + s, y - t, b), (a + s, y + t, b), (a - s, y + t, b), (a - s * .7, y, b + .095), (a + s * .7, y, b + .095)],
                  [(0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5), (3, 0, 4)], M['oro'])


def tettoia(M, F, C):
    """ガラス屋根の、鉄の骨。影が床に落ちる。ガラスは置かない（空がそのまま見える）"""
    x0, x1, yn, z0 = A['x0'], A['x1'], A['yn'] - .02, A['z'] + .18
    ys = -9.2; cy, R, H = (yn + ys) / 2, (yn - ys) / 2, 2.9
    q = lambda t: (cy + R * math.cos(t), z0 + H * math.sin(t))  # noqa: E731
    T = np.linspace(0, math.pi, 15)
    n = 8
    for i in range(n + 1):                         # 大きなアーチ
        x = x0 + .12 + (x1 - x0 - .24) * i / n
        L = K.Lump(); e = .055
        for a, b in zip(T[:-1], T[1:]):
            (ya, za), (yb, zb) = q(a), q(b)
            L.add([(x - e, ya, za), (x + e, ya, za), (x + e, yb, zb), (x - e, yb, zb), (x - e, ya, za + .16), (x + e, ya, za + .16), (x + e, yb, zb + .16), (x - e, yb, zb + .16)],
                  [(3, 2, 1, 0), (0, 1, 5, 4) if False else (4, 5, 6, 7), (1, 2, 6, 5), (0, 4, 7, 3)], M['ferro_v'])
        L.done('arco')
    L = K.Lump()
    for a in T[1:-1]:                              # 横のわたり
        y, z = q(a)
        for i in range(n):
            u0, u1 = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
            L.box((u0, y - .022, z + .04), (u1, y + .022, z + .10), M['ferro_v'])
    L.done('correnti')
    # 東のはしの、おうぎ形の窓わく（下 4.2 m は、通り抜け）
    for x in (x1 - .02,):
        L = K.Lump()
        L.box((x - .12, ys, 4.20), (x + .12, yn, 4.46), M['ferro_v'])
        for t in np.linspace(0, math.pi, 13)[1:-1]:
            y, z = q(t)
            L.box((x - .025, y - .025, 4.46), (x + .025, y + .025, z), M['ferro_v'], skip='-z +z')
        for z in (5.8, 7.0):
            s = math.sqrt(max(0, 1 - max(0, (z - z0) / H) ** 2))
            L.box((x - .02, cy - R * s, z), (x + .02, cy + R * s, z + .05), M['ferro_v'])
        L.done('lunetta')
    # 川がわの柱（北だけ）
    box((x1 - .62, 5.2, 0), (x1, A['yn'], 5.7), M['calce3'], G); K.slab((x1 - .72, 5.1, 0), (x1 + .10, A['yn'], .55), M['zoc'], .04)
    K.slab((x1 - .70, 5.12, 3.95), (x1 + .08, A['yn'], 4.20), M['chianca'], .04, under=True)
    rome.cbox((x1 - .75, 5.05), (x1 + .12, 7))
    for x in (30.0, 35.0, 40.0):                   # つり下げた灯り
        tube([(x, 1.2, 7.9), (x, 1.2, 5.3)], .012, M['ferro'], G, 4)
        for k in range(5):
            a = 2 * math.pi * k / 5
            tube([(x, 1.2, 5.35), (x + math.cos(a) * .3, 1.2 + math.sin(a) * .3, 5.18), (x + math.cos(a) * .46, 1.2 + math.sin(a) * .46, 5.30)], .012, M['oro'], G, 4)
            sphere((x + math.cos(a) * .46, 1.2 + math.sin(a) * .46, 5.40), .085, M['ivory'], G, 8, 6)


def tavoli(M, F, C):
    for v in ('caffe', 'vetrina'):
        kit.chess_table(*P.VENUES[v]['at'], M, G, top='marble', legs='iron')
    K.tavolino(M, G, 27.3, 4.6, sedie=(160,), sedia='velluto'); K.tavolino(M, G, 32.6, 5.0, sedie=(20,), sedia='velluto')
    bicchiere(M, None, (32.5, 4.93, .60), .075, .19); bicchiere(M, None, (32.72, 5.05, .60), .075, .19)
    bicchiere(M, None, (27.3, 4.6, .60), .075, .19)
    rome.point('bicerin', 32.6, 4.9); rome.point('grissini', 34.6, 6.2); rome.point('gianduiotto', 41.85, 6.2)
    # 入口わきの、パンのかご
    L = K.Lump(); K.cassa(M, L, 35.45, 5.95, .7, .4, .34, fill='pane', mat='noce_c'); L.done('cesto')
    r = np.random.default_rng(8)
    for i in range(12):
        x, y = 35.45 + r.uniform(-.27, .27), 5.95 + r.uniform(-.12, .12)
        tube([(x, y, .2), (x + r.uniform(-.1, .1), y + .05, .72 + r.uniform(-.06, .1))], .014, M['pane'], G, 4)
    for x, y in ((33.25, 6.05), (37.25, 6.05), (43.4, 5.7)):
        K.vaso(M, F, x, y, ('bush_a',), .24, .40, 14, .40, .36, seed=int(x), mat='chianca')
    K.vaso(M, F, 26.75, 6.05, ('olive_a',), .24, .40, 14, .42, .36, mat='chianca')
    for i, (a, b) in enumerate((((26.3, 6.3, 5.0), (34.9, 1.2, 5.1)), ((35.1, 1.2, 5.1), (43.9, 6.3, 5.0)))):
        kit.bunting(C, a, b, sag=.45, n=17, start=i)


def build(M, F, C):
    K.begin(M, G)
    M['glass_v'] = bl.material('to_vetro', '#DCEBEA', '#C4DAD9', 4, stain=0, grain=.02)
    volta(M, F, C); negozi(M, F, C); tettoia(M, F, C); tavoli(M, F, C)


def far(pan, M, layer):
    plan.load('orizzonte').giorno(pan, M)
