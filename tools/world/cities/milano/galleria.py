"""ガラス天井のアーケード。十字路の床に、星座と牛のモザイク。店は、みんな早じまい。人影がない。"""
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
X0, X1, YN = P.GX0, P.GX1, P.GYN
BX0, BX1, BY = P.BRACCIO
Z1, Z2 = 3.15, 6.3                                    # 1階の店の上、2階の上
ZT = 8.2                                              # ガラス屋根の根もと
CAMS = {'g_wide': ((-12, -13, 4.5), (-12, 6, 4.0), 60, 0), 'g_lift': ((-12, -6.2, 2.4), (-12, 3, 1.4), 54, 1)}


def tratto(M, F, C, W, w, botteghe, seed=0, ultimo=True):
    """店のならぶ壁の1面。botteghe = [(左, 右, 看板, 戸の位置, 窓の中身)]"""
    L = K.Lump()
    pil = [0.0] + [b for _, b, *_ in botteghe]
    for i, u in enumerate(pil):                       # 付け柱。1階は石、2階の上まで通る
        a, b = max(0, u - .30), min(w, u + .30)
        L.box(W.p(a, 0, -.30), W.p(b, Z1, .14), M['calce2']); L.box(W.p(a - .04, 0, -.3), W.p(b + .04, .50, .20), M['zoc'])
        L.box(W.p(a + .06, Z1 + .30, -.1), W.p(b - .06, ZT - .55, .16), M['calce2'])
        L.box(W.p(a - .02, ZT - .85, -.1), W.p(b + .02, ZT - .55, .24), M['chianca'])
    ho = []
    for j, (a, b, nome, pu, merce) in enumerate(botteghe):
        s, t = a + .30, b - .30; c = (s + t) / 2; ww = t - s
        n = max(4, round(ww / .30))                   # 店の奥。すき間からしか見えないので、細く分ける
        for i in range(n):
            for z0, z1 in ((0, .8), (.8, 1.6), (1.6, Z1 - .5)):
                W.quad((s + ww * i / n, s + ww * (i + 1) / n), (z0, z1), -.55, M['buio'], G)
        L.box(W.p(s, Z1 - .62, -.30), W.p(t, Z1, .02), M['nero'])
        if nome:
            K.insegna(M, G, W, c, Z1 - .56, min(3.4, ww - .3), .46, nome, .05)
        for q in (s, t - .12):
            L.box(W.p(q, 0, -.30), W.p(q + .12, Z1 - .62, .06), M['nero'])
        d0, d1 = pu - .55, pu + .55                   # 戸のわき
        for q in (d0 - .10, d1):
            if s + .2 < q < t - .2:
                L.box(W.p(q, 0, -.30), W.p(q + .10, Z1 - .62, .04), M['nero'])
        K.porta(Wall(W.p(0, 0, -.14), tuple(W.n)), pu, 1.04, 2.30, M, G, 'noce', arch=0)
        for p, q in ((s + .12, d0 - .10), (d1 + .10, t - .12)):                    # かざり窓
            if q - p < .5:
                continue
            L.box(W.p(p, 0, -.20), W.p(q, .55, .04), M['nero']); L.box(W.p(p + .10, .10, .04), W.p(q - .10, .45, .06), M['oro'])
            L.box(W.p(p, .55, -.5), W.p(q, .60, .08), M['oro']); W.quad((p - .1, q + .1), (.60, Z1 - .5), -.48, M['crema' if merce == 'dolci' else 'velluto'], G)
            mostra(M, L, W, p, q, merce, seed + j)
        rome.picture(W, pu, 1.25, .46, .32, K.dipinto('chiuso'), G, -.05, frame=M['oro'])
        m = max(1, round(ww / 1.9))                   # 2階と3階の窓
        for i in range(m):
            u = s + ww * (i + .5) / m
            ho.append(K.vetro(W, L, M, G, u, Z1 + .62, .92, 1.75, i, tondo=.40, stipite=.10, largo=.12))
            if ultimo:
                ho.append(K.vetro(W, L, M, G, u, Z2 + .42, .92, .86, i + 1, stipite=.08, largo=.12))
    K.fascia(M, G, W, 0, w, Z1, .24, .30); K.ringhiera(M, G, W, 0, w, Z1 + .24, .52, .26, .22, 'ferro_v')
    K.fascia(M, G, W, 0, w, Z2 - .02, .16, .18)
    L.done('negozi')
    K.muro(M, G, W, w, ZT + .1, ho, 'calce2', zoc=0, base=Z1 + .2, cima=False)
    K.fascia(M, G, W, 0, w, ZT - .52, .30, .30); K.fascia(M, G, W, 0, w, ZT - .06, .16, .40)


def mostra(M, L, W, a, b, merce, seed):
    r = np.random.default_rng(seed); n = max(1, int((b - a) / .42))
    for i in range(n):
        u = a + (b - a) * (i + .5) / n; p = W.p(u, .60, -.24)
        if merce == 'dolci':                          # パネットーネ: 背の高い、まるいふたのパン
            s = r.uniform(.8, 1.1)
            lathe([(.13 * s, 0), (.135 * s, .15 * s), (.13 * s, .17 * s)], p, M['crema'], G, 10); lathe([(.13 * s, .17 * s), (.165 * s, .22 * s), (.15 * s, .30 * s), (.08 * s, .355 * s), (0, .365 * s)], p, M['pane'], G, 10)
        elif merce == 'libri':
            for k in range(4):
                h = r.uniform(.22, .34); q = u - .14 + k * .07
                L.box(W.p(q, .60, -.34), W.p(q + .055, .60 + h, -.14), M[('velluto', 'verde', 'blu', 'noce_c')[int(r.integers(4))]])
        else:                                         # ぼうし
            lathe([(.03, 0), (.03, .20), (.20, .21), (.20, .225), (.12, .24), (.11, .36), (0, .37)], p, M[('nero', 'noce_c', 'verde')[i % 3]], G, 10)


def tettoia(M):
    """ガラス屋根の、鉄の骨。ガラスは置かない（空がそのまま見える）。十字路は、大きな丸屋根"""
    ys = -9.6
    cy, R, H = (YN + ys) / 2, (YN - ys) / 2, 3.1
    T = np.linspace(0, math.pi, 13)
    q = lambda t: (cy + R * math.cos(t), ZT + H * math.sin(t))  # noqa: E731
    ox, oy, _ = P.OTT

    def arco(L, x, e=.06, s=.17):
        for a, b in zip(T[:-1], T[1:]):
            (ya, za), (yb, zb) = q(a), q(b)
            L.add([(x - e, ya, za), (x + e, ya, za), (x + e, yb, zb), (x - e, yb, zb), (x - e, ya, za + s), (x + e, ya, za + s), (x + e, yb, zb + s), (x - e, yb, zb + s)],
                  [(3, 2, 1, 0), (4, 5, 6, 7), (1, 2, 6, 5), (0, 4, 7, 3)], M['ferro_v'])
    for a, b, n in ((X0, BX0 - .3, 3), (BX1 + .3, X1, 6)):
        L = K.Lump()
        for i in range(n + 1):
            arco(L, a + (b - a) * i / n, .09 if i in (0, n) else .05, .26 if i in (0, n) else .16)
        for t in T[1:-1]:
            y, z = q(t)
            for i in range(n):
                L.box((a + (b - a) * i / n, y - .02, z + .05), (a + (b - a) * (i + 1) / n, y + .02, z + .10), M['ferro_v'])
        L.done('arco')
    # 北の腕
    c, r = (BX0 + BX1) / 2, (BX1 - BX0) / 2
    L = K.Lump(); n = 6; q2 = lambda t: (c + r * math.cos(t), ZT + 2.6 * math.sin(t))  # noqa: E731
    for i in range(n + 1):
        y = YN + .2 + (BY - YN - .2) * i / n; e, s = (.09, .26) if i in (0, n) else (.05, .15)
        for a, b in zip(T[:-1], T[1:]):
            (xa, za), (xb, zb) = q2(a), q2(b)
            L.add([(xa, y - e, za), (xa, y + e, za), (xb, y + e, zb), (xb, y - e, zb), (xa, y - e, za + s), (xa, y + e, za + s), (xb, y + e, zb + s), (xb, y - e, zb + s)],
                  [(0, 1, 2, 3), (7, 6, 5, 4), (0, 3, 7, 4), (1, 5, 6, 2)], M['ferro_v'])
        if i < n:
            y1 = YN + .2 + (BY - YN - .2) * (i + 1) / n
            for t in T[1:-1]:
                x, z = q2(t); L.box((x - .02, y, z + .05), (x + .02, y1, z + .10), M['ferro_v'])
    # 突き当たりの、おうぎ形の窓わくと、大きな門
    for t in np.linspace(0, math.pi, 11)[1:-1]:
        x, z = q2(t); L.box((x - .025, BY - .03, ZT - .3), (x + .025, BY + .03, z), M['ferro_v'], skip='-z +z')
    for z in (ZT - .3, ZT + 1.1):
        s = math.sqrt(max(0, 1 - max(0, (z - ZT) / 2.6) ** 2)) * r
        L.box((c - s, BY - .03, z), (c + s, BY + .03, z + .07), M['ferro_v'])
    # 丸屋根。8本の骨と、2つの輪
    Rc, Hc, zc = 5.2, 4.2, ZT + 1.4
    for i in range(16):
        a = 2 * math.pi * (i + .5) / 16; ca, sa = math.cos(a), math.sin(a)
        for t0, t1 in zip(np.linspace(0, 1.30, 7)[:-1], np.linspace(0, 1.30, 7)[1:]):
            p = lambda t, w, s: (ox + ca * Rc * math.cos(t) - sa * w, oy + sa * Rc * math.cos(t) + ca * w, zc + Hc * math.sin(t) + s)  # noqa: E731
            L.add([p(t0, -.05, 0), p(t0, .05, 0), p(t1, .05, 0), p(t1, -.05, 0), p(t0, -.05, .14), p(t0, .05, .14), p(t1, .05, .14), p(t1, -.05, .14)], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 3, 7, 4), (1, 5, 6, 2)], M['ferro_v'])
    L.done('ossa')
    for t, w in ((0, .20), (.55, .06), (.95, .05), (1.30, .12)):
        rr, z = Rc * math.cos(t), zc + Hc * math.sin(t)
        tube([(ox + math.cos(a) * rr, oy + math.sin(a) * rr, z) for a in np.linspace(0, 2 * math.pi, 25)[:-1]], w * .6, M['ferro_v' if t else 'chianca'], G, 5, closed=True)


def build(M, F, C):
    K.begin(M, G)
    # 東西の通りの、北の壁（十字路をはさんで2つ）
    W = Wall((X0, YN, 0), (0, -1, 0)); tratto(M, F, C, W, BX0 - X0, [(0, 4.4, 'libri', 3.2, 'libri'), (4.4, BX0 - X0, 'cappelli', 5.2 + .4, 'cappelli')], 1)
    W = Wall((BX1, YN, 0), (0, -1, 0)); w = X1 - BX1
    tratto(M, F, C, W, w, [(0, 5.0, 'pasticceria', 4.0, 'dolci'), (5.0, 10.4, 'regina', 7.7, 'cappelli'), (10.4, w, '', 12.2, 'libri')], 5)
    # 北の腕の、左右の壁
    n = BY - YN
    tratto(M, F, C, Wall((BX0, YN, 0), (1, 0, 0)), n, [(0, 4.1, '', 2.0, 'libri'), (4.1, 8.2, '', 6.1, 'cappelli'), (8.2, n, '', 10.3, 'libri')], 9, False)
    tratto(M, F, C, Wall((BX1, BY, 0), (-1, 0, 0)), n, [(0, 4.2, '', 2.0, 'libri'), (4.2, 8.3, '', 6.2, 'cappelli'), (8.3, n, '', 10.3, 'dolci')], 13, False)
    # 突き当たりの門
    N = Wall((BX0, BY, 0), (0, -1, 0)); w = BX1 - BX0
    facade(N, w, ZT - .2, [dict(u0=w / 2 - 1.9, u1=w / 2 + 1.9, v0=0, v1=6.2, arch=1.9, depth=.6, sill=False)], M['calce2'], G)
    K.fascia(M, G, N, 0, w, ZT - .5, .30, .3)
    # 西のはし
    E = Wall((X0, -9.6, 0), (1, 0, 0)); facade(E, 16.2, ZT, [dict(u0=4.2, u1=13.4, v0=0, v1=6.6, arch=3.0, depth=.6, sill=False)], M['calce2'], G)
    K.fascia(M, G, E, 0, 16.2, ZT - .5, .30, .3)
    # 東のはし。北の壁と、うす暗い通りの口のあいだ
    O = Wall((P.PORTICO['x0'], YN, 0), (-1, 0, 0)); a = YN - P.PORTICO['yn']
    facade(O, a, ZT - .2, [], M['calce2'], G, base=.7); facade(O, a, .7, [], M['zoc'], G, plain=True); K.fascia(M, G, O, 0, a, ZT - .5, .30, .3); K.fascia(M, G, O, 0, a, 4.2, .24, .2)
    # 十字路の、4つの角の大きな付け柱と、上の壁の絵のわく
    for x in (BX0 - .35, BX1 + .35):
        box((x - .55, YN - .42, 0), (x + .55, YN, ZT + 1.2), M['calce2'], G); K.slab((x - .65, YN - .52, 0), (x + .65, YN, .70), M['zoc'], .04)
        K.slab((x - .68, YN - .56, ZT + .5), (x + .68, YN, ZT + .85), M['chianca'], .04, under=True)
    tettoia(M)
    kit.chess_table(*P.VENUES['stella']['at'], M, G, top='marble', legs='iron')
    for x, y in ((1.9, 5.6), (-4.6, 5.7)):
        K.tavolino(M, G, x, y, sedie=(20,), sedia='velluto')
    for x, y in ((-16.9, 5.6), (-7.0, 5.6), (4.2, 5.6)):
        K.vaso(M, F, x, y, ('olive_a',), .26, .44, 16, .44, .42, mat='chianca')
    n0 = 0
    for x, y, z in ((-5.2, 1.6, 6.0), (.6, 1.6, 6.0), (-12, 11.5, 6.2), (-12, 15.5, 6.2)):        # つり下げた灯り
        tube([(x, y, z + 3.2), (x, y, z)], .014, M['ferro'], G, 4)
        for k in range(5):
            a = 2 * math.pi * k / 5
            tube([(x, y, z + .05), (x + math.cos(a) * .46, y + math.sin(a) * .46, z - .10)], .014, M['oro'], G, 4)
            sphere((x + math.cos(a) * .46, y + math.sin(a) * .46, z), .10, M['ivory'], G, 7, 5)
    rome.point('panettone', -6.6, YN - .1); rome.point('toro', *P.OTT[:2]); rome.point('galleria', -12, 11.6); rome.point('chiuso', -20.6, YN - .1)
    rome.cbox((X0, YN - .2), (BX0 + .2, YN + 3)); rome.cbox((BX1 - .2, YN - .2), (X1, YN + 3))


def far(pan, M, layer):
    plan.load('orizzonte').galleria(pan, M)
