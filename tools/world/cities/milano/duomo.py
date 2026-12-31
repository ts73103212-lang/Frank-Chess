"""決勝の夜の広場。白い大聖堂の正面と、とがった塔の林。大きなスクリーンと、息をのむ人波。"""
import math
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade

K = plan.load('comune')
P = plan.load('plan')
G = 'duomo'
CX, FY, FW = P.CX, P.FACCIATA, P.FW
SX0, SX1, SY0, SY1, SH = P.SAGR
CAMS = {'d_wide': ((80, -15, 5), (80, 10, 6.0), 62, 0), 'd_su': ((82, -9.5, 3.6), (82, 10, 6.2), 62, 1)}
# 正面の、柱から柱まで。(左, 右, 左の壁の高さ, 右の壁の高さ)。まん中が高く、左右へ段々に低い
CAMPATE = [(-12.5, -7.6, 7.2, 8.5), (-7.6, -2.9, 9.9, 11.3), (-2.9, 2.9, 12.6, 12.6), (2.9, 7.6, 11.3, 9.9), (7.6, 12.5, 8.5, 7.2)]
PILE = [(-12.5, 8.6, 3.2), (-7.6, 11.0, 3.6), (-2.9, 13.6, 4.2), (2.9, 13.6, 4.2), (7.6, 11.0, 3.6), (12.5, 8.6, 3.2)]


def facciata(M):
    """大聖堂の正面。床は、段の上の高さから"""
    W = Wall((CX - FW / 2, FY, SH), (0, -1, 0)); q = lambda x: x + FW / 2  # noqa: E731
    L = K.Lump(); m = M['candoglia']
    for i, (a, b, ha, hb) in enumerate(CAMPATE):
        mid = i == 2; c = (a + b) / 2; w = b - a
        top = max(ha, hb)
        pw, ph = (2.3, 4.3) if mid else (1.55, 3.0)                     # 戸口
        o = dict(u0=q(c) - pw / 2, u1=q(c) + pw / 2, v0=0, v1=ph, arch=pw * .5, depth=.55)
        # 壁。上のはしは、ななめ
        B = Wall(W.p(q(a), 0), tuple(W.n))
        hb0 = min(ha, hb)
        facade(B, w, hb0, [dict(o, u0=o['u0'] - q(a), u1=o['u1'] - q(a))], m, G)
        if abs(ha - hb) > .01 or mid:
            t = [(0, hb0), (w, hb0)] + ([(w, hb), (0, ha)] if not mid else [(w / 2, hb0 + 2.1)])
            t = [p for j, p in enumerate(t) if j < 2 or p[1] > hb0 + 1e-3]
            L.add([B.p(*p) for p in t], [tuple(range(len(t)))], m)
        # 戸口の奥
        K.R.G = G
        W.quad((o['u0'], o['u1']), (0, ph), -.53, M['noce'], G)
        for s in (-1, 1):
            for j in range(3 if not mid else 4):
                L.box(W.p(q(c) + s * pw * .25 - pw * .19, .25 + j * .85, -.53), W.p(q(c) + s * pw * .25 + pw * .19, .95 + j * .85, -.46), M['bronzo'])
        for e in (.12, .30):                                           # 戸口の、いく重もの石
            o_ = bl.arch_pts(o['u0'] - e, o['u1'] + e, ph - pw * .5, pw * .5 + e, 10)
            pts = [W.p(o['u0'] - e, 0, .10 + e * .5)] + [W.p(*p, .10 + e * .5) for p in o_] + [W.p(o['u1'] + e, 0, .10 + e * .5)]
            tube(pts, .075, M['candoglia_o'] if e < .2 else m, G, 5)
        K.ghimberga(M, L, W, q(c) - pw / 2 - .42, q(c) + pw / 2 + .42, ph + .10, 1.75 if mid else 1.35, .22)
        # 窓
        if mid:
            K.finestrone(M, L, W, q(c), 6.6, 2.3, 4.7, luci=3, fondo='vetri', d=.04, stipite=.20)
            K.ghimberga(M, L, W, q(c) - 1.55, q(c) + 1.55, 10.2, 2.1, .14)
        else:
            hw = 2.6 if abs(c) < 6 else 1.8
            K.finestrone(M, L, W, q(c), ph + 1.75, 1.25, hw, luci=2, fondo='vetri', d=.04)
        # 壁じゅうの、細いたての筋。上のはしで、小さなとがった弓が、筋と筋をつなぐ
        lib = [(q(c) - 1.75, q(c) + 1.75, 3.9, 12.6), (q(c) - 1.60, q(c) + 1.60, 0, 6.2)] if mid else [(q(c) - 1.0, q(c) + 1.0, 0, ph + 2.0 + hw + .5)]
        nr = max(4, round((w - 1.1) / .46)); us = [q(a) + .55 + (w - 1.1) * k / nr for k in range(nr + 1)]
        su = lambda u: hb0 - .22 if mid else ha + (hb - ha) * (u - q(a)) / w - .30  # noqa: E731
        for k, u in enumerate(us):
            zs = [2.75, su(u)]
            for u0, u1, v0, v1 in lib:
                if u0 < u < u1:
                    zs = sorted([z for z in zs if not v0 <= z < v1] + ([v1] if v1 < zs[-1] else []) + ([v0] if zs[0] < v0 < zs[-1] else []))
            for z0, z1 in zip(zs[::2], zs[1::2]):
                if z1 - z0 > .5:
                    L.box(W.p(u - .045, z0, 0), W.p(u + .045, z1 - .30, .11), m)
                    if k < nr and not any(u0 < us[k + 1] < u1 and v0 < z1 - .4 < v1 for u0, u1, v0, v1 in lib):
                        h_ = su(us[k + 1]) - z1 if z1 == su(u) else 0
                        tube([W.p(u, z1 - .32, .06), W.p((u + us[k + 1]) / 2, z1 + .02 + h_ / 2, .06), W.p(us[k + 1], z1 + h_ - .32, .06)], .05, m, G, 4)
        for z in (4.9, 7.0) if not mid else (6.05,):                   # 横の帯
            for u0, u1 in ((q(a), q(c) - (1.7 if mid else 1.05)), (q(c) + (1.7 if mid else 1.05), q(b))):
                if z < min(su(u0), su(u1)) - .5:
                    L.box(W.p(u0, z, 0), W.p(u1, z + .13, .12), M['candoglia_o'])
        # 上のはしの、すかしの手すりと小さな塔
        n = max(3, round(w / .62))
        for j in range(n):
            u = a + w * (j + .5) / n
            z = (hb0 + 2.1 * (1 - abs(u - c) / (w / 2))) if mid else ha + (hb - ha) * (u - a) / w
            K.guglia(M, L, CX + u, FY - .05, SH + z - .15, 1.45, .24, ricca=0)
        # すその帯
        for a_, b_ in ((q(a), o['u0'] - .35), (o['u1'] + .35, q(b))):
            L.box(W.p(a_, 0, 0), W.p(b_, .55, .16), M['candoglia_o']); L.box(W.p(a_, 2.55, 0), W.p(b_, 2.75, .14), m)
            k = max(1, round((b_ - a_) / .55))
            for j in range(k):                                         # 浮き彫りのならび
                u = a_ + (b_ - a_) * (j + .5) / k
                L.box(W.p(u - .20, .75, 0), W.p(u + .20, 2.35, .05), M['candoglia_o'])
    for x, h, s in PILE:                                               # 大きな柱。だんだん細くなり、先が塔に
        X = CX + x
        for z0, z1, r in ((0, .7, .66), (.7, h * .52, .52), (h * .52, h, .42)):
            L.box((X - r, FY - r * 1.7, SH + z0), (X + r, FY + .1, SH + z1), m, skip='-z')
            L.box((X - r - .06, FY - r * 1.7 - .06, SH + z1 - .10), (X + r + .06, FY, SH + z1 + .03), M['candoglia_o'], skip='-z')
        for z, hh in ((1.2, h * .32), (h * .56, h * .32)):
            r = .52 if z < h * .5 else .42
            L.box((X - r * .55, FY - r * 1.7 - .03, SH + z), (X + r * .55, FY - r * 1.7, SH + z + hh), M['candoglia_o'])
        K.guglia(M, L, X, FY - .42, SH + h, s, .74, ricca=2)
        for k in (-1, 1):
            K.guglia(M, L, X + k * .36, FY - .74, SH + h - .2, 1.3, .22, ricca=0)
    L.done('facciata')
    for x, z in ((-7.6, 3.4), (-2.9, 3.6), (2.9, 3.6), (7.6, 3.4)):    # 柱の、犬の像
        kit.dog_statue((CX + x, FY - 1.12, SH + z), 0, 1.0, M, G, 'candoglia', who=('luca', 'marco', 'gianluigi', 'ale')[int((x + 7.6) / 5) % 4], clip='idle', tris=900, wings=False)
        K.slab((CX + x - .34, FY - 1.46, SH + z - .30), (CX + x + .34, FY - .8, SH + z), m, .04, under=True)


def basamento(M):
    """段の外がわの、正面のすそ"""
    x0, x1 = CX - FW / 2 - .7, CX + FW / 2 + .7
    for a, b in ((x0, SX0), (SX1, x1)):
        K.slab((a, FY - 1.5, -.02), (b, FY + .3, SH), M['candoglia_o'], .05); K.slab((a, FY - 1.9, -.02), (b, FY - 1.4, SH * .5), M['candoglia'], .05)
        rome.cbox((a, FY - 2.0), (b, FY + 1))


def dietro(M):
    """正面のうしろに立つ、塔の林。いちばん高い塔の先に、金のクイーン"""
    L = K.Lump(); r = np.random.default_rng(5)
    for y, n, h0, s in ((22.5, 9, 9.5, 3.6), (27, 9, 11.5, 4.4), (32, 7, 13.0, 5.0)):
        for i in range(n):
            x = (i - (n - 1) / 2) * 24 / n; z = h0 - abs(x) * .30
            L.box((CX + x - .3, y - .3, 5), (CX + x + .3, y + .3, z), M['candoglia'], skip='-z +z')
            K.guglia(M, L, CX + x, y, z, s * r.uniform(.9, 1.1), .66, ricca=1)
    X, Y = CX, 36.0
    L.box((X - 1.8, Y - 1.8, 8), (X + 1.8, Y + 1.8, 15.5), M['candoglia'], skip='-z')
    for sx in (-1, 1):
        for sy in (-1, 1):
            K.guglia(M, L, X + sx * 1.8, Y + sy * 1.8, 14.6, 4.6, .8, ricca=1)
    K.guglia(M, L, X, Y, 15.5, 9.0, 2.0, ricca=2, cima='')
    L.done('guglie')
    kit.piece('q', (X, Y, 24.2), 2.1, M, G, 'oro', tris=500)
    # 横の壁と屋根（正面のすきまから、空がぬけないように）
    mesh('tetto', [(CX - 11, FY + .4, 6.5), (CX + 11, FY + .4, 6.5), (CX + 11, 40, 6.5), (CX - 11, 40, 6.5)], [(0, 1, 2, 3)], M['candoglia_o'], G)


def sagrato(M):
    kit.steps(M, G, mat='candoglia', which=[1])
    for s in (0, 1):                                                   # 段の横
        x = (SX0, SX1)[s]
        n = 6; L = K.Lump()
        for i in range(n):
            y0 = SY0 + (SY1 - SY0) * i / n
            L.box((x - .02, y0, -.05), (x + .02, SY1, SH * (i + 1) / n + .01), M['candoglia_o'], skip='-z')
        L.done('fianco')
        a, b = (x - .02, FY) if s else (x + .02, SY1)
        Wall((x, SY1 if s else FY, 0), (1 if s else -1, 0, 0)).quad((0, FY - SY1), (-.05, SH + .01), .02, M['candoglia_o'], G)
        rome.cbox((x - .15, SY0 + .3), (x + .15, FY))
    for x in (SX0 - .9, SX1 + .9):
        K.slab((x - .55, SY1 - .55, 0), (x + .55, SY1 + .55, .55), M['candoglia'], .05)
        K.lampione(M, G, x, SY1, 3.4, lit=True)


def schermo(M, F, C):
    """大きなスクリーン。絵はゲームの側で動かす。ここでは暗い青い面だけ"""
    x0, x1, y = P.SCHERMO; z0, z1 = 2.5, 6.9
    L = K.Lump()
    for x in (x0 + .3, x1 - .3):
        for dy in (0, .7):
            L.box((x - .07, y + dy + .15, 0), (x + .07, y + dy + .29, z1 + .3), M['ferro'], skip='-z')
        for i in range(7):
            z = i * 1.0
            L.add([(x, y + .2, z), (x, y + .9, z + 1), (x, y + .9, z + 1.06), (x, y + .2, z + .06)], [(0, 1, 2, 3)], M['ferro'])
    L.box((x0 - .14, y + .02, z0 - .14), (x1 + .14, y + .28, z1 + .14), M['nero'])
    L.done('telaio')
    W = Wall((x0, y, 0), (0, -1, 0))
    for i in range(4):
        W.quad(((x1 - x0) * i / 4, (x1 - x0) * (i + 1) / 4), (z0, z1), 0, M['schermo'], G)
    rome.point('schermo', (x0 + x1) / 2, y, (z0 + z1) / 2)
    kit.lamp_light(((x0 + x1) / 2, y - 2.0, 4.4), 260, (.30, .48, 1.0), 1.4)
    r = np.random.default_rng(3); q = []
    for j in range(3):
        for i in range(8):
            q.append((62.7 + i * 1.06 + (j % 2) * .5 + r.uniform(-.12, .12), 9.95 + j * .92 + r.uniform(-.08, .08)))
    K.folla(M, G, q, seed=2, guarda=(67, 16))
    rome.cbox((62, 9.55), (71.6, 13.8))
    q = [(89.4 + i * .95 + r.uniform(-.1, .1), 11.2 + j * .9) for j in range(2) for i in range(5)]
    K.folla(M, G, q, seed=5, guarda=(67, 16)); rome.cbox((88.9, 10.6), (94.2, 13))


def fianchi(M, F, C):
    """広場の東。屋上への階段の口のある、横の塔"""
    x, y = P.SCALA
    X0, X1, Y0, H = 94.2, 98.4, 9.8, 9.5
    W = Wall((X0, Y0, 0), (0, -1, 0)); L = K.Lump(); w = X1 - X0
    d = K.porta(W, x - X0, 1.1, 2.3, M, G, 'noce', arch=.55, steps=1)
    facade(W, w, H, [d], M['candoglia'], G); Wall((X0, 20, 0), (-1, 0, 0)).quad((0, 20 - Y0), (0, H), 0, M['candoglia'], G)
    K.ghimberga(M, L, W, x - X0 - .85, x - X0 + .85, 2.5, 1.2, .18); K.finestrone(M, L, W, x - X0, 4.6, 1.0, 2.6, luci=2, fondo='vetri')
    K.finestrone(M, L, W, x - X0 + 2.0, 4.6, .9, 2.6, luci=2, fondo='vetri')
    K.traforo(M, L, W, 0, w, H, .6)
    for u in (0.0, 2.05, w):
        K.guglia(M, L, X0 + u, Y0, H * .72 if u else H * .8, 5.2, .62, ricca=2)
        L.box((X0 + u - .30, Y0 - .30, 0), (X0 + u + .30, Y0 + .30, H * .82), M['candoglia'], skip='-z')
    L.done('torre')
    rome.cbox((X0 - .2, Y0 - .25), (X1 + 2, 20)); rome.point('scala', x, Y0 - .1)
    rome.lantern(W, x - X0 + .95, 2.3, M, G); lathe([(.040, -.12), (.070, .04)], W.p(x - X0 + .95, 2.2, .34), M['glow'], G, 6, smooth=False)
    kit.lamp_light((x, Y0 - 1.0, 2.6), 40)
    # 西の家なみ
    W = Wall((62.0, 15.5, 0), (0, -1, 0)); L = K.Lump(); w = 7.6
    ho = [(K.accesa if (i + j) % 3 else K.vetro)(W, L, M, G, .95 + i * 1.6, 3.4 + j * 2.4, .85, 1.45, i, stipite=.09) for i in range(4) for j in range(2)]
    L.done('casa'); K.muro(M, G, W, w, 9.2, ho, 'calce'); K.tetto(M, G, W, 0, w, 9.2)
    # 屋台（オッソブーコ）
    X, Y = 77.2, 7.4
    L = K.Lump()
    L.box((X - .9, Y, 0), (X + .9, Y + .75, .82), M['velluto']); L.box((X - 1.0, Y - .1, .82), (X + 1.0, Y + .85, .90), M['noce_c'])
    for s in (-.92, .92):
        L.box((X + s - .03, Y - .02, 0), (X + s + .03, Y + .04, 2.2), M['noce']); L.box((X + s - .03, Y + .72, 0), (X + s + .03, Y + .78, 2.4), M['noce'])
    for i in range(6):
        a = X - 1.08 + i * .36
        L.add([(a, Y - .45, 2.02), (a + .36, Y - .45, 2.02), (a + .36, Y + .85, 2.50), (a, Y + .85, 2.50)], [(0, 1, 2, 3)], M['velluto' if i % 2 else 'crema'])
        L.add([(a, Y - .45, 1.86), (a + .36, Y - .45, 1.86), (a + .36, Y - .45, 2.02), (a, Y - .45, 2.02)], [(0, 1, 2, 3)], M['velluto' if i % 2 else 'crema'])
    L.done('banco')
    lathe([(0, 0), (.24, 0), (.27, .05), (.27, .20), (.29, .21), (.25, .22), (0, .20)], (X - .35, Y + .3, .90), M['bronzo'], G, 14)
    for a in (0, 2.1, 4.2):
        lathe([(0, .20), (.075, .20), (.075, .26), (.03, .275), (.03, .24), (0, .24)], (X - .35 + math.cos(a) * .11, Y + .3 + math.sin(a) * .11, .90), M['carne'], G, 9)
    lathe([(0, 0), (.13, 0), (.17, .03), (0, .02)], (X + .45, Y + .25, .90), M['white'], G, 12); lathe([(.12, .025), (.06, .06), (0, .065)], (X + .45, Y + .25, .90), M['riso'], G, 10)
    sphere((X, Y + .2, 1.85), .10, M['glow'], G, 8, 6); kit.lamp_light((X, Y - .2, 1.7), 26)
    rome.cbox((X - 1.0, Y - .1), (X + 1.0, Y + .85)); rome.point('ossobuco', X, Y)


def luci(M):
    """大聖堂を、下から照らすあかり"""
    for x in (-10.0, -5.2, 0.0, 5.2, 10.0):
        kit.lamp_light((CX + x, FY - 4.2, 3.2), 62 if x else 92, (1.0, .82, .62), .5)
    kit.lamp_light((CX, 24.0, 11.0), 420, (1.0, .84, .66), .8); kit.lamp_light((CX - 8, 25, 9), 210, (1.0, .84, .66), .6); kit.lamp_light((CX + 8, 25, 9), 210, (1.0, .84, .66), .6)
    kit.lamp_light((CX, 32.0, 20.0), 330, (1.0, .84, .60), .5)


def build(M, F, C):
    K.begin(M, G)
    K.passaggio(M, F, C, G, P.VOLTA, 15.5, facciata='calce3')
    facciata(M); basamento(M); dietro(M); sagrato(M); schermo(M, F, C); fianchi(M, F, C); luci(M)
    for v in ('schermo1', 'schermo2', 'schermo3'):
        kit.chess_table(*P.VENUES[v]['at'], M, G, top='marble', legs='iron')
    rome.point('portale', CX, FY - 1.4)
    for i, (a, b) in enumerate((((62.4, 9.0, 5.6), (69.8, 15.0, 7.6)), ((89.0, 15.6, 7.0), (94.4, 9.4, 5.4)))):
        a, b, n = np.array(a, float), np.array(b, float), 16              # 色とりどりの三角の旗
        Q = [a + (b - a) * t + np.array([0, 0, -2.8 * t * (1 - t)]) for t in np.linspace(0, 1, n * 2 + 1)]
        C.string(Q)
        for k in range(n):
            C.pennant(Q[2 * k], Q[2 * k + 2], .33, ['#E8C04A', '#4E7FC4', '#FBF6EA', '#D3553B', '#5C9E6A'][(k + i) % 5])


def far(pan, M, layer):
    plan.load('orizzonte').notte(pan, M)
