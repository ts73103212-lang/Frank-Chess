"""白い迷路（バーリ旧市街）。西の細い路地から、白い広場へ。北にパスタの家、聖ニコラ教会、市場がならぶ。"""
import math
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade
from mathutils import Matrix, Vector

K = plan.load('comune')
G = 'vecchia'
CAMS = {'v_wide': ((30.5, -14, 6.0), (30.5, 8, 3.2), 52, 0)}
CX, CY = 30.5, 11.7                                # 教会の正面のまん中


def vicolo(M, F, C):
    """せまい路地。パン屋の窓、トンネルの口、揚げ物の大なべ"""
    y, h = plan.load('plan').VICOLO, 6.3
    x0, x1, x2 = 12.6, 16.3, 20.0
    W = Wall((x0, y, 0), (0, -1, 0))
    arco = dict(u0=2.35, u1=3.45, v0=0, v1=2.35, arch=.55, depth=.7, sill=False)
    W.quad((2.35, 3.45), (0, 2.35), -.69, M['buio'], G)
    forno = dict(u0=.75, u1=1.95, v0=.92, v1=1.92, depth=.30)      # パン屋の、あいた窓
    W.quad((.75, 1.95), (.92, 1.92), -.29, M['door2'], G)
    K.casa(M, G, (x0, y), (0, -1), x1 - x0, h, [arco, forno, K.finestra(W, .95, 3.35, .72, 1.15, M, G, k=0), K.finestra(W, 2.85, 3.15, .78, 1.5, M, G, k=1, mat='verde')], 'calce')
    K.balcone(W, 2.85, 3.13, 1.7, M, G, F, seed=4)
    L = K.Lump()                                       # 窓の台と、フォカッチャ
    L.box(W.p(.62, .84, -.25), W.p(2.08, .92, .34), M['wood'])
    for i in range(3):
        c = W.p(.98 + i * .38, .925, .10)
        T = Matrix.Translation(c)
        L.box((-.17, -.17, 0), (.17, .17, .012), M['iron'], T=T)
    L.done('banco')
    r = np.random.default_rng(5)
    for i in range(3):
        c = W.p(.98 + i * .38, .938, .10)
        lathe([(.155, 0), (.160, .022), (.145, .040), (0, .036)], c, M['fritto'], G, 12)
        for k in range(6):
            a = k * 1.05 + i; q = .085 if k else 0
            sphere((c.x + math.cos(a) * q, c.y + math.sin(a) * q, c.z + .040), .026, M['pomo'], G, 6, 3, (1, 1, .6))
    K.tenda(M, G, x0 + .5, x0 + 2.2, y - .70, y - .01, 2.10, 2.42, b='rosso', n=7, drop=.14)
    rome.point('forno', x0 + 1.35, y - .35)
    # 2けんめ
    W2 = Wall((x1, y, 0), (0, -1, 0))
    d = K.porta(W2, .95, .95, 1.95, M, G, 'verde')
    K.casa(M, G, (x1, y), (0, -1), x2 - x1, h - .7, [d, K.finestra(W2, 2.6, 1.0, .75, 1.1, M, G, k=2, mat='verde'), K.finestra(W2, .95, 3.2, .7, 1.1, M, G, k=1), K.finestra(W2, 2.7, 3.2, .7, 1.1, M, G, k=0)], 'calce3')
    # 揚げ物の大なべ（スガリオッツェ）
    px, py = 18.7, y - .53
    lathe([(.30, 0), (.27, .05), (.24, .34), (.33, .44), (.33, .50), (.24, .50)], (px, py, 0), M['iron'], G, 14)
    lathe([(.26, .44), (.40, .56), (.43, .70), (.40, .70), (.37, .62), (0, .62)], (px, py, 0), M['black'], G, 16)
    lathe([(.375, .645), (0, .645)], (px, py, 0), M['brass'], G, 16)
    L = K.Lump()
    for i in range(9):
        a, q = i * 2.4, .29 * math.sqrt((i + .3) / 9)
        L.box((-.065, -.045, 0), (.065, .045, .035), M['fritto'], T=Matrix.Translation((px + math.cos(a) * q, py + math.sin(a) * q, .645)) @ Matrix.Rotation(a * 2, 4, 'Z') @ Matrix.Rotation(.2, 4, 'X'))
    L.box((px + .55, py - .22, .50), (px + 1.15, py + .24, .56), M['wood'])      # となりの台と、紙につつんだ分
    for sx in (.60, 1.10):
        L.box((px + sx - .03, py - .18, 0), (px + sx + .03, py + .20, .50), M['wood_d'])
    for i in range(8):
        L.box((-.065, -.045, 0), (.065, .045, .035), M['fritto'], T=Matrix.Translation((px + .72 + (i % 4) * .09, py - .06 + (i // 4) * .12, .56 + .012 * (i % 3))) @ Matrix.Rotation(i * .8, 4, 'Z'))
    L.done('fritti')
    rome.ccyl((px, py), .46); rome.cbox((px + .5, py - .2), (px + 1.2, py + .5))
    rome.point('sgagliozze', px, py - .3)
    rome.cbox((x0, y), (x2, y + 6))
    # 家の東がわ（広場へ向く面）と、西がわ（海へ向く面）
    E = Wall((x2, y, 0), (1, 0, 0))
    K.casa(M, G, (x2, y), (1, 0), 8.65 - y, h - .7, [K.finestra(E, 1.6, 1.0, .75, 1.1, M, G, k=1), K.finestra(E, 1.6, 3.2, .7, 1.1, M, G, k=2), K.finestra(E, 4.0, 3.2, .7, 1.1, M, G, k=0)], 'calce3')
    O = Wall((x0, 13.0, 0), (-1, 0, 0))
    K.casa(M, G, (x0, 13.0), (-1, 0), 13.0 - y, h, [K.finestra(O, u, v, .72, 1.1, M, G, k=i) for i, (u, v) in enumerate(((8.7, 1.0), (8.7, 3.5), (6.6, 3.5), (4.4, 1.0), (4.4, 3.5)))], 'calce')
    K.vaso(M, F, x1 + .15, y - .30, ('boug_a', 'boug_b'), r=.24, h=.40, n=14, s=.52, up=.34, seed=2)
    K.vaso(M, F, x1 + 1.85, y - .26, 'geranium', seed=3)
    K.stesa(C, (x0 + .5, y - .75, 4.95), (x1 - .2, y - .75, 5.05), seed=1)
    K.stesa(C, (x1 + .3, y - .70, 4.72), (x2 - .3, y - .70, 4.80), seed=2)
    for u in (.5, x1 - x0 - .2):
        box((x0 + u - .02, y - .78, 4.96), (x0 + u + .02, y, 5.0), M['iron'], G)
    # むこうの家なみ（路地の上に重なる）
    for a, b, yy, hh, m in ((13.2, 17.0, 6.2, 8.2, 'calce2'), (17.0, 20.6, 7.4, 7.5, 'calce')):
        Wb = Wall((a, yy, 0), (0, -1, 0))
        K.casa(M, G, (a, yy), (0, -1), b - a, hh, [K.finestra(Wb, (b - a) * .35, hh - 1.75, .62, .95, M, G, k=1, open_=None, sill=False)], m, zoc=.0)


def casa_pasta(M, F, C):
    """広場の北西。おばあちゃんのパスタの家"""
    x0, x1, y, h = 20.0, 25.3, 8.65, 6.0
    W = Wall((x0, y, 0), (0, -1, 0))
    d = K.porta(W, 1.1, 1.0, 2.0, M, G, 'azzurro', arch=.36)
    K.casa(M, G, (x0, y), (0, -1), x1 - x0, h, [d, K.finestra(W, 3.6, 1.05, .85, 1.15, M, G, k=1), K.finestra(W, 1.2, 3.4, .75, 1.15, M, G, k=0), K.finestra(W, 3.9, 3.25, .8, 1.55, M, G, k=2)], 'calce')
    K.balcone(W, 3.9, 3.23, 1.8, M, G, F, cell='boug_a', seed=8)
    E = Wall((x1, y, 0), (1, 0, 0))
    K.casa(M, G, (x1, y), (1, 0), CY - y + .6, h, [K.finestra(E, 1.6, 3.3, .7, 1.1, M, G, k=1)], 'calce')
    rome.cbox((x0, y), (x1, y + 3))
    rome.picture(W, 2.42, 1.75, .62, .40, M['ba_orecchiette'], G, .03, frame=M['azzurro'])
    # 仕事の台（ここでパスタをはじく）
    tx, ty = 21.75, 7.45
    L = K.Lump()
    L.box((tx - .75, ty - .42, .56), (tx + .75, ty + .42, .63), M['wood'])
    for a in (-.66, .66):
        for b in (-.34, .34):
            L.box((tx + a - .035, ty + b - .035, 0), (tx + a + .035, ty + b + .035, .56), M['wood_d'], skip='-z +z')
    L.box((tx - .70, ty - .38, .631), (tx + .70, ty + .38, .634), M['ivory'], skip='-z')
    L.done('spianatoia')
    r = np.random.default_rng(6)
    tube([(tx - .55, ty - .18, .655), (tx - .10, ty - .20, .655), (tx + .20, ty - .16, .655)], .022, M['pasta'], G, 6)   # のばした生地のひも
    lathe([(.17, 0), (.15, .06), (.09, .10), (0, .11)], (tx - .42, ty + .16, .634), M['pasta'], G, 12)
    box((tx + .30, ty - .30, .634), (tx + .56, ty - .24, .650), M['iron'], G)
    orecchie(M, [(tx + r.uniform(.0, .62), ty + r.uniform(-.10, .32), .636) for _ in range(26)], r)
    rome.cbox((tx - .8, ty - .45), (tx + .8, y))
    rome.point('spianatoia', tx, ty - .45)
    # 木のわくに広げて干したパスタ
    sx, sy = 24.45, 7.35
    L = K.Lump()
    P = []
    for i, (dy, z) in enumerate(((-.30, .52), (.42, .74))):
        L.box((sx - .82, sy + dy - .34, z), (sx + .82, sy + dy + .34, z + .02), M['straw'])
        for a, b, c, e in ((-.85, -.37, .85, -.33), (-.85, .33, .85, .37), (-.85, -.37, -.81, .37), (.81, -.37, .85, .37)):
            L.box((sx + a, sy + dy + b, z - .02), (sx + c, sy + dy + e, z + .06), M['wood'])
        for s in (-1, 1):
            L.box((sx + s * .74 - .03, sy + dy - .28, 0), (sx + s * .74 + .03, sy + dy - .22, z), M['wood_d'], skip='-z +z'); L.box((sx + s * .74 - .03, sy + dy + .22, 0), (sx + s * .74 + .03, sy + dy + .28, z), M['wood_d'], skip='-z +z')
        P += [(sx + r.uniform(-.74, .74), sy + dy + r.uniform(-.28, .28), z + .022) for _ in range(72)]
    L.done('telaio_pasta')
    orecchie(M, P, r)
    rome.cbox((sx - .88, sy - .70), (sx + .88, y))
    rome.point('orecchiette', sx, sy - .6)
    K.stesa(C, (x0 + .3, y - .65, 5.15), (x1 - .2, y - .65, 5.2), seed=5)
    K.vaso(M, F, 20.45, 8.2, 'white_a', seed=9)


def orecchie(M, P, r):
    """耳の形のパスタ。くぼんだ小さなおわん"""
    v, f = [], []
    for x, y, z in P:
        k, a0, s = len(v), r.uniform(0, 6.28), r.uniform(.030, .038)
        n = 6
        v += [(x + math.cos(a0 + i * 2 * math.pi / n) * s, y + math.sin(a0 + i * 2 * math.pi / n) * s * .82, z + .024) for i in range(n)] + [(x, y, z + .004)]
        v += [(x + math.cos(a0 + i * 2 * math.pi / n) * s * 1.12, y + math.sin(a0 + i * 2 * math.pi / n) * s * .92, z) for i in range(n)]
        f += [(k + i, k + (i + 1) % n, k + n) for i in range(n)] + [(k + n + 1 + i, k + n + 1 + (i + 1) % n, k + (i + 1) % n, k + i) for i in range(n)]
    mesh('orecchie', v, f, M['pasta'], G)


# ================================================================ 聖ニコラ教会
def bifora(W, u, v, w, h, L, M):
    """まん中に細い柱のある、2つならびのアーチの窓"""
    W.quad((u - w / 2, u + w / 2), (v, v + h), -.28, M['buio'], G)
    c = (w - .10) / 4
    lathe([(.06, 0), (.045, .06), (.040, h - c - .22), (.075, h - c - .08), (.075, h - c)], W.p(u, v, -.10), M['trav'], G, 8)
    return [dict(u0=u - w / 2, u1=u - .05, v0=v, v1=v + h, arch=c, depth=.28), dict(u0=u + .05, u1=u + w / 2, v0=v, v1=v + h, arch=c, depth=.28)]


def archetti(W, P, M, s=.34, d=.10):
    """軒の下にならぶ、小さなつりアーチ。P は軒の線 [(u, v), …]"""
    L = K.Lump()
    for (u0, v0), (u1, v1) in zip(P[:-1], P[1:]):
        n = max(1, round(math.hypot(u1 - u0, v1 - v0) / s))
        for i in range(n):
            a, b = i / n, (i + 1) / n
            q = lambda t, dv, dd: W.p(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t + dv, dd)  # noqa: E731
            m = (b - a) * .22
            L.add([q(a, -.02, d), q(b, -.02, d), q(b, -.14, d), q(a, -.14, d)], [(3, 2, 1, 0)], M['pietra'])
            L.add([q(a, -.14, d), q(a + m, -.14, d), q(a + m, -.32, d), q(a, -.32, d)], [(3, 2, 1, 0)], M['pietra'])
            L.add([q(a, -.32, d), q(a + m, -.32, d), q(a + m, -.32, 0), q(a, -.32, 0)], [(3, 2, 1, 0)], M['zoc'])
            L.add([q(a + m, -.14, d), q(b, -.14, d), q(b, -.14, 0), q(a + m, -.14, 0)], [(3, 2, 1, 0)], M['zoc'])
            L.add([q(a + m, -.32, d), q(a + m, -.14, d), q(a + m, -.14, 0), q(a + m, -.32, 0)], [(3, 2, 1, 0)], M['zoc'])
        e = .14
        q = lambda u, v, dd: W.p(u, v, dd)  # noqa: E731
        L.add([q(u0, v0, 0), q(u1, v1, 0), q(u1, v1 + .16, 0), q(u0, v0 + .16, 0), q(u0, v0, .2), q(u1, v1, .2), q(u1, v1 + .16, .2), q(u0, v0 + .16, .2)], [(4, 5, 6, 7), (0, 1, 5, 4), (3, 7, 6, 2), (0, 4, 7, 3), (1, 2, 6, 5)], M['trav'])
    L.done('archetti')


def chiesa(M, F, C):
    nw, sw, tw = 4.3, 2.05, 1.55                       # まん中・わき・塔の幅
    X = CX - nw / 2
    m = 'pietra'
    # まん中。高い三角の正面
    W = Wall((X, CY, 0), (0, -1, 0))
    h0, h1 = 8.3, 9.9
    op = [dict(u0=nw / 2 - .72, u1=nw / 2 + .72, v0=0, v1=2.75, arch=.72, depth=.45, sill=False)]
    L = K.Lump()
    for u in (.95, nw - .95):
        op += bifora(W, u, 4.15, .74, 1.35, L, M)
    op += bifora(W, nw / 2, 5.85, .84, 1.40, L, M)
    ob = facade(W, nw, h0, op, M[m], G)
    mesh('timpano', [W.p(0, h0), W.p(nw, h0), W.p(nw / 2, h1)], [(0, 1, 2)], M[m], G)
    o = lathe([(.36, 0), (.36, .10), (.27, .12), (.25, .02), (0, .02)], (0, 0, 0), M['trav'], G, 18)      # 丸窓
    o.matrix_world = Matrix.Translation(W.p(nw / 2, 8.15, 0)) @ Vector((0, -1, 0)).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    o = lathe([(.25, .025), (0, .026)], (0, 0, 0), M['buio'], G, 18)
    o.matrix_world = Matrix.Translation(W.p(nw / 2, 8.15, 0)) @ Vector((0, -1, 0)).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    archetti(W, [(0, h0), (nw / 2, h1), (nw, h0)], M)
    for u in (0, nw):                                  # まん中とわきを分ける、細い柱の形
        W.box((u - .17, u + .17), (0, h0 + .1), (-.1, .20), M[m], G, bevel=.02)
    # 正面のとびら。柱をせおった2ひきの像と、小さな屋根
    dw = Wall((CX - .72, CY + .44, 0), (0, -1, 0))
    dw.quad((0, 1.44), (0, 2.75), 0, M['door2'], G)
    for a in (.05, .74):
        for v0, v1 in ((.12, .82), (.94, 1.86)):
            dw.box((a + .06, a + .58), (v0, v1), (0, .05), M['door2'], G, bevel=.02)
    for s in (-1, 1):
        x = CX + s * 1.02
        box((x - .22, CY - .74, 0), (x + .22, CY - .02, .42), M['trav'], G, bevel=.03)
        toro(M, x, CY - .42, .42)
        lathe([(.12, .92), (.085, 1.0), (.080, 2.05), (.13, 2.18), (.14, 2.30)], (x, CY - .38, 0), M['trav'], G, 10)
        box((x - .16, CY - .60, 2.30), (x + .16, CY, 2.44), M['trav'], G, bevel=.02)
    pi, po = bl.arch_pts(CX - .86, CX + .86, 2.44, .86, 14), bl.arch_pts(CX - 1.18, CX + 1.18, 2.44, 1.18, 14)
    v, f = [], []
    for a, b in zip(pi, po):
        v += [(a[0], CY - .60, a[1]), (b[0], CY - .60, b[1]), (b[0], CY, b[1]), (a[0], CY, a[1])]
    for i in range(14):
        a, b = i * 4, i * 4 + 4
        f += [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1), (a + 3, a, b, b + 3)]
    mesh('protiro', v, f, M['trav'], G)
    mesh('protiro_t', [(CX - 1.42, CY - .66, 3.30), (CX + 1.42, CY - .66, 3.30), (CX, CY - .66, 4.02), (CX - 1.42, CY, 3.30), (CX + 1.42, CY, 3.30), (CX, CY, 4.02)], [(0, 1, 2), (0, 2, 5, 3), (1, 4, 5, 2)], M['trav'], G)
    # わき
    for s in (-1, 1):
        x = CX + s * nw / 2 - (sw if s < 0 else 0)
        Ws = Wall((x, CY, 0), (0, -1, 0))
        lo, hi = 5.35, 6.35
        a, b = (lo, hi) if s < 0 else (hi, lo)
        op = [dict(u0=sw / 2 - .42, u1=sw / 2 + .42, v0=0, v1=1.95, arch=.42, depth=.35, sill=False)] + bifora(Ws, sw / 2, 3.35, .66, 1.15, L, M)
        facade(Ws, sw, lo, op, M[m], G)
        mesh('spiovente', [Ws.p(0, lo), Ws.p(sw, lo), Ws.p(sw, b) if s < 0 else Ws.p(0, a)], [(0, 1, 2)], M[m], G)
        archetti(Ws, [(0, a), (sw, b)], M)
        d = Wall((x + sw / 2 - .42, CY + .34, 0), (0, -1, 0)); d.quad((0, .84), (0, 1.95), 0, M['door2'], G)
        for q in (.02, .43):
            d.box((q + .04, q + .37), (.14, 1.40), (0, .04), M['door2'], G, bevel=.015)
        pi, po = bl.arch_pts(x + sw / 2 - .42, x + sw / 2 + .42, 1.53, .42, 10), bl.arch_pts(x + sw / 2 - .58, x + sw / 2 + .58, 1.53, .58, 10)
        v, f = [], []
        for p, q in zip(pi, po):
            v += [(p[0], CY - .06, p[1]), (q[0], CY - .06, q[1]), (q[0], CY, q[1]), (p[0], CY, p[1])]
        for i in range(10):
            p, q = i * 4, i * 4 + 4
            f += [(p, p + 1, q + 1, q), (p + 1, p + 2, q + 2, q + 1), (p + 3, p, q, q + 3)]
        mesh('arco_l', v, f, M['trav'], G)
        # 塔。左は高く、右は低いまま（本物も、2つの塔の形がちがう）
        th = 8.6 if s < 0 else 7.0
        tx = x - tw if s < 0 else x + sw
        ty = CY - .42
        T = Wall((tx, ty, 0), (0, -1, 0))
        op = [dict(u0=tw / 2 - .20, u1=tw / 2 + .20, v0=q, v1=q + .85, arch=.20, depth=.3) for q in ((2.3, 4.6, 6.6) if s < 0 else (2.3, 4.6))]
        for q in op:
            T.quad((q['u0'], q['u1']), (q['v0'], q['v1']), -.29, M['buio'], G)
        facade(T, tw, th, op, M[m], G)
        for q, n in ((Wall((tx + tw, ty, 0), (1, 0, 0)), 1), (Wall((tx, ty + 1.2, 0), (-1, 0, 0)), 0)):
            q.quad((0, 1.2), (0, th), 0, M[m], G)
        for q in (3.9, 6.15) if s < 0 else (3.9,):
            T.box((-.05, tw + .05), (q, q + .12), (-.1, .08), M['trav'], G)
        T.box((-.08, tw + .08), (th - .05, th + .14), (-1.2, .10), M['trav'], G, bevel=.02)
    # わきの上に立つ、まん中の部分の側面
    for q in (Wall((X, CY + 1.2, 0), (-1, 0, 0)), Wall((X + nw, CY, 0), (1, 0, 0))):
        q.quad((0, 1.2), (5.0, h0), 0, M[m], G)
    for i in range(2):                                 # 段
        K.slab((CX - 4.1 + .3 * i, CY - 1.55 + .42 * i, 0), (CX + 4.1 - .3 * i, CY, .09 * (i + 1)), M['chianca'], .02)
    rome.cbox((CX - 5.8, CY - 1.0), (CX + 5.8, CY + 3))
    rome.point('chiesa', CX, 8.0)
    kit.bunting(C, (25.4, 8.75, 5.4), (CX - 3.0, CY - .55, 5.6), sag=.35, n=10)
    kit.bunting(C, (CX + 3.0, CY - .55, 5.6), (36.3, 8.75, 5.3), sag=.35, n=10, start=1)


def toro(M, x, y, z):
    """柱をせおう、石の牛"""
    m = M['trav']
    sphere((x, y, z + .30), .20, m, G, 10, 6, (.80, 1.45, .85))
    sphere((x, y - .33, z + .40), .115, m, G, 8, 6, (.95, 1.15, 1.0))
    sphere((x, y - .43, z + .36), .075, m, G, 6, 5)
    for s in (-1, 1):
        tube([(x + s * .06, y - .33, z + .48), (x + s * .13, y - .35, z + .54), (x + s * .13, y - .38, z + .61)], .022, m, G, 4, taper=(1, .3))
        for q in (-.18, .18):
            box((x + s * .09 - .045, y + q - .045, z), (x + s * .09 + .045, y + q + .045, z + .24), m, G)


# ================================================================ 市場
def mercato(M, F, C):
    """とりかえっこ市場。広場の北東"""
    x0, x1, y, h = 35.9, 40.4, 8.9, 6.4
    W = Wall((x0, y, 0), (0, -1, 0))
    K.casa(M, G, (x0, y), (0, -1), x1 - x0, h, [K.finestra(W, 1.2, 3.5, .75, 1.15, M, G, k=1, mat='verde'), K.finestra(W, 3.2, 3.35, .8, 1.5, M, G, k=0, mat='verde')], 'calce2')
    K.balcone(W, 3.2, 3.33, 1.7, M, G, F, seed=11)
    O = Wall((x0, CY + .6, 0), (-1, 0, 0))
    K.casa(M, G, (x0, CY + .6), (-1, 0), CY + .6 - y, h, [], 'calce2')
    rome.cbox((x0, y), (x1, y + 4))
    # 魚の台: 貝（ポーン）、魚（ナイトとビショップ）、カゴ（ルーク）、大きなタコ（クイーン）
    sx, sy = 36.9, 7.55
    L = K.Lump()
    L.box((sx - 1.25, sy - .45, .46), (sx + 1.25, sy + .45, .54), M['wood'])
    L.box((sx - 1.27, sy - .48, .18), (sx + 1.27, sy - .45, .66), M['azzurro'])
    for a in (-1.18, 1.18):
        L.box((sx + a - .04, sy + .30, 0), (sx + a + .04, sy + .38, 2.35), M['wood_d'], skip='-z'); L.box((sx + a - .04, sy - .50, 0), (sx + a + .04, sy - .42, 2.02), M['wood_d'], skip='-z')
    L.box((sx - 1.2, sy - .44, .54), (sx + 1.2, sy + .44, .62), M['ghiaccio'])
    I = Matrix.Identity(4)
    r = np.random.default_rng(12)
    for i in range(7):
        K.pesce(M, L, I, sx - .42 + (i % 4) * .20, sy - .22 + (i // 4) * .30, .625, .15, 1.45 + r.normal(0, .12), 'argento' if i % 3 else 'blue')
    L.done('banco_pesce')
    for i in range(12):                                # 貝
        a = i * 2.4; q = .19 * math.sqrt(i / 12)
        sphere((sx - .90 + math.cos(a) * q, sy - .08 + math.sin(a) * q * 1.3, .645), .055, M['ivory' if i % 3 else 'terra_l'], G, 7, 4, (1.1, .85, .6))
    K.polpo(M, G, sx + .82, sy - .04, .625, .20)
    K.tenda(M, G, sx - 1.45, sx + 1.45, sy - .85, sy + .42, 1.98, 2.42, b='azzurro', n=11)
    rome.cbox((sx - 1.3, sy - .5), (sx + 1.3, y))
    rome.point('mercato', sx, sy - .5)
    # つんだカゴ
    for i, (a, b, z) in enumerate(((35.35, 7.25, 0), (35.25, 7.75, 0), (35.32, 7.42, .30))):
        cesta(M, a, b, z)
    rome.ccyl((35.3, 7.5), .5)
    # 揚げパン（パンツェロッティ）の屋台
    px, py = 39.55, 7.75
    L = K.Lump()
    L.box((px - .62, py - .36, .50), (px + .62, py + .36, .56), M['wood']); L.box((px - .62, py - .38, 0), (px + .62, py - .34, .56), M['rosso'])
    L.box((px - .52, py - .28, .56), (px + .52, py + .20, .575), M['white'])
    for a in (-.58, .58):
        L.box((px + a - .03, py + .28, 0), (px + a + .03, py + .34, 2.15), M['wood_d'], skip='-z')
    L.done('banco_fritti')
    for i in range(8):
        panzerotto(M, px - .38 + (i % 4) * .25, py - .17 + (i // 4) * .24, .575 + .0, .5 * (i % 3) - .4)
    K.tenda(M, G, px - .75, px + .75, py - .60, py + .32, 1.86, 2.20, b='rosso', n=7, drop=.14)
    rome.cbox((px - .68, py - .4), (px + .85, y))
    rome.point('panzerotti', px, py - .45)
    K.vaso(M, F, 40.0, 6.75, 'olive_a', r=.22, h=.36, seed=4)
    K.stesa(C, (x0 + .3, y - .7, 5.4), (x1 - .2, y - .7, 5.45), seed=7)


def cesta(M, x, y, z=0.0, r=.24, h=.27):
    """あんだカゴ"""
    lathe([(r * .76, 0), (r * .90, h * .35), (r * .94, h * .42), (r, h * .95), (r * 1.06, h), (r * .92, h), (r * .88, h * .55), (0, h * .50)], (x, y, z), M['straw'], G, 12)
    tube([(x - r, y, z + h * .95), (x - r * .75, y, z + h * 1.55), (x, y, z + h * 1.85), (x + r * .75, y, z + h * 1.55), (x + r, y, z + h * .95)], .016, M['wood'], G, 4)


def panzerotto(M, x, y, z, a):
    """半月の揚げパン"""
    n, v = 8, [(0, 0, .0), (0, .012, .060)]
    for i in range(n + 1):
        q = math.pi * i / n
        v += [(math.cos(q) * .115, math.sin(q) * .105 - .02, .012), (math.cos(q) * .080, math.sin(q) * .072, .058)]
    f = []
    for i in range(n):
        k = 2 + i * 2
        f += [(k, k + 2, k + 3, k + 1), (k + 1, k + 3, 1)]
    f.append((0, 2, 3, 1)); f.append((1, 2 + 2 * n + 1, 2 + 2 * n, 0))
    c, s = math.cos(a + math.pi), math.sin(a + math.pi)
    mesh('panz', [(x + p[0] * c - p[1] * s, y + p[0] * s + p[1] * c, z + p[2]) for p in v], f, M['fritto'], G, smooth=True)


def est(M, F, C):
    """広場の東のはし。屋根つきの通りの口（西へ向く面だけ。中は港の持ち物）"""
    A = plan.load('plan').ARCO
    x, h = 40.4, A['h']
    O = Wall((x, 8.9, 0), (-1, 0, 0))                  # u=0 が北、右（u が増える方）が南
    L, q = 8.9 - A['ys'], 8.9 - A['yn'] + .05                        # q より南が、通りの口
    K.casa(M, G, (x, 8.9), (-1, 0), q, h, [K.finestra(O, 4.2, 3.6, .75, 1.15, M, G, k=2), K.finestra(O, 3.6, 1.0, .75, 1.1, M, G, k=0)], 'calce')
    B = Wall((x, A['yn'] - .05, 0), (-1, 0, 0))
    K.portico(M, G, O, q, L, A['z'], h, [K.finestra(B, u, 4.45, .75, 1.05, M, G, k=k) for k, u in ((1, 1.7), (2, 4.7))], jamb=q)
    K.vaso(M, F, 40.05, 3.25, ('boug_a', 'boug_b'), r=.24, h=.40, n=14, s=.52, up=.34, seed=6)


def build(M, F, C):
    K.begin(M, G)
    insegna(M)
    vicolo(M, F, C)
    casa_pasta(M, F, C)
    chiesa(M, F, C)
    mercato(M, F, C)
    est(M, F, C)


def insegna(M):
    """パスタの家の看板。耳の形と、おばあちゃんねこの手"""
    import bpy
    from PIL import Image, ImageDraw, ImageFilter
    im = Image.new('RGB', (744, 480), '#FBF3DF')
    d = ImageDraw.Draw(im)
    d.rectangle([18, 18, 725, 461], outline='#3E87B4', width=12)
    for x, y, a in ((200, 210, 0), (372, 175, 1), (545, 215, 2), (285, 320, 3), (460, 325, 4)):
        d.ellipse([x - 78, y - 62, x + 78, y + 62], fill='#D9B46C'); d.ellipse([x - 70, y - 58, x + 70, y + 50], fill='#F5DFA6'); d.ellipse([x - 44, y - 34, x + 40, y + 30], fill='#E3C07C')
    im = im.filter(ImageFilter.GaussianBlur(2)).resize((248, 160), Image.LANCZOS)
    a = np.asarray(im, np.float32) / 255
    B = bpy.data.images.new('ba_orecchiette', 248, 160)
    B.pixels.foreach_set(np.concatenate([a[::-1], np.ones((160, 248, 1), np.float32)], 2).ravel()); B.pack()
    M['ba_orecchiette'] = bl.material('ba_orecchiette_m', '#ffffff', image=B, stain=.1, grain=.03)
