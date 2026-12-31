"""夕方の広場。二本の塔、ネプチューンの噴水、一段高い台の上の、大きな食卓。西は、屋根の下の通り。"""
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
G = 'torri'
V = P.VOLTA
X0, X1 = V['x0'], V['x1']
HP = P.PEDANA
CAMS = {'t_wide': ((53.5, -14, 5.0), (53.5, 8, 4.2), 60, 0)}
GX, AX, TY = 47.5, 51.9, 9.2                         # かたむいた塔・高い塔のまん中、南の面
FX, FY = 44.75, 6.3                                  # 噴水
YB = 12.4                                            # 奥の家
XE = 65.4


def volta(M, F, C):
    """屋根の下の通り。昼から夕方へ"""
    zt, h, ys, yn = V['z'], V['h'], V['ys'], V['yn']
    L = X1 - X0
    N = Wall((X0, yn, 0), (0, -1, 0))
    bot = dict(u0=L / 2 - .65, u1=L / 2 + .65, v0=0, v1=2.3, arch=.5, depth=.3, sill=False)
    d = K.porta(N, L / 2, 1.3, 2.3, M, G, 'bruno', arch=.5)
    facade(N, L, zt, [d], M['ocra'], G, base=.6); facade(N, L, .6, [d], M['zoc'], G, plain=True)
    n = 3
    for i in range(n + 1):                             # 天井のはりと、ななめの支え
        x = X0 + .2 + (L - .4) * i / n
        box((x - .15, ys, zt - .36), (x + .15, yn, zt), M['trave'], G, skip='+z')
        mesh('saetta', [(x + a, y, z) for a in (-.10, .10) for y, z in ((yn, zt - 1.45), (yn, zt - 1.12), (yn - 1.0, zt - .36), (yn - .68, zt - .36))], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 4, 7, 3)], M['trave'], G)
    K.soffitto(M, G, X0, X1, ys, yn, zt, passo=.93, d=.14)
    S = Wall((X0, ys, 0), (0, -1, 0))
    facade(S, L, h, [K.finestra(S, u, 4.7, .8, 1.15, M, G, k=i) for i, u in enumerate((1.6, 4.2, 6.8))], M['mattone'], G, base=zt)
    S.box((0, L), (zt - .02, zt + .26), (-.02, .06), M['chianca'], G)
    K.tetto(M, G, S, 0, L, h)
    q = yn - ys
    E = Wall((X1, ys, 0), (1, 0, 0)); D = Wall((X1, yn, 0), (1, 0, 0))
    K.casa(M, G, (X1, yn), (1, 0), YB - yn, h, [K.finestra(D, 7.4, 4.3, .8, 1.3, M, G, k=1), K.finestra(D, 1.6, 4.3, .8, 1.3, M, G, k=2), K.finestra(D, 1.6, 1.1, .8, 1.2, M, G, k=0)], 'mattone')
    K.portico(M, G, E, 0, q, zt, h, [K.finestra(E, u, 4.7, .8, 1.15, M, G, k=k) for k, u in ((0, 1.75), (2, 4.75))], jamb=q, mat='mattone')
    for u in (2.0, L - 2.0):
        rome.lantern(N, u, 2.5, M, G)
        lathe([(.040, -.12), (.070, .04)], N.p(u, 2.40, .34), M['glow'], G, 6, smooth=False)
        kit.lamp_light((X0 + u, yn - .55, 2.3), 26)
    K.botte(M, G, X0 + 1.0, yn - .36); K.botte(M, G, X1 - .75, yn - .36)
    rome.cbox((X0, yn), (X1, yn + 6))


# ================================================================ 塔
def torre(M, cx, y, w, h, rast=.94, lean=0.0, base='selenite', zb=2.2, top=True, name='torre'):
    """四角いれんがの塔。上ほど少し細く、lean（度）だけ西へかたむく"""
    n = 5
    t = math.tan(math.radians(lean))
    ring = lambda z: [(cx - t * z + sx * w / 2 * (1 - (1 - rast) * z / h), y + w / 2 + sy * w / 2 * (1 - (1 - rast) * z / h), z) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]  # noqa: E731
    zs = [0, zb] + list(np.linspace(zb, h, n + 1)[1:])
    for (a, b), m in zip(zip(zs[:-1], zs[1:]), [base] + ['mattone'] * n):
        A, B = ring(a), ring(b)
        mesh(name, A + B, [(0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7)], M[m], G)
    if top:
        mesh('tetto', ring(h), [(0, 1, 2, 3)], M['mattone_d'], G)
    L = K.Lump()
    for z in np.arange(3.4, h - .8, 1.55):             # 足場の穴と、小さな窓
        A = ring(z)
        x0, yy = A[0][0], A[0][1]; ww = A[1][0] - x0
        for u in (.22, .78):
            L.box((x0 + ww * u - .05, yy - .004, z), (x0 + ww * u + .05, yy + .05, z + .12), M['buio'], skip='+y')
    for z in (h * .38, h * .62, h * .83):
        A = ring(z); x0, yy = A[0][0], A[0][1]; ww = A[1][0] - x0
        L.box((x0 + ww * .5 - .13, yy - .006, z), (x0 + ww * .5 + .13, yy + .05, z + .62), M['buio'], skip='+y')
        L.box((x0 + ww * .5 - .19, yy - .05, z - .07), (x0 + ww * .5 + .19, yy + .05, z), M['chianca'], skip='+y')
    L.done('buche')
    return ring


def torri(M, F, C):
    # 高い塔。足もとに、ギザギザのかべのついた低い建物
    w = 2.7
    R = torre(M, AX, TY + .75, w, 21.5, .86, 0, 'selenite', 3.0)
    top = R(21.5)
    c = ((top[0][0] + top[1][0]) / 2, (top[0][1] + top[2][1]) / 2, 21.5); q = top[1][0] - top[0][0]
    L = K.Lump()
    L.box((c[0] - q / 2 - .20, c[1] - q / 2 - .20, 21.2), (c[0] + q / 2 + .20, c[1] + q / 2 + .20, 21.7), M['chianca'])
    for i in range(5):
        a = c[0] - q / 2 - .10 + i * (q + .20) / 4
        L.box((a - .16, c[1] - q / 2 - .18, 21.7), (a + .16, c[1] - q / 2 + .05, 22.35), M['mattone'], skip='-z')
    L.box((c[0] - .75, c[1] - .75, 21.7), (c[0] + .75, c[1] + .75, 23.6), M['mattone'], skip='-z')
    L.box((c[0] - .25, c[1] - .76, 22.3), (c[0] + .25, c[1] - .70, 23.2), M['buio'])
    L.done('cima')
    lathe([(.95, 23.6), (.75, 24.1), (.30, 24.5), (0, 24.6)], (c[0], c[1], 0), M['roof'], G, 8, smooth=False)
    bw, x0 = 4.0, AX - 2.0
    W = Wall((x0, TY, 0), (0, -1, 0))
    dd = K.porta(W, bw / 2, 1.25, 2.25, M, G, 'bordo', arch=.55, steps=1)
    facade(W, bw, 3.5, [dd], M['mattone'], G, base=.5); facade(W, bw, .5, [dd], M['selenite'], G, plain=True)
    for o, n in (((x0, TY + 1.5, 0), (-1, 0, 0)), ((x0 + bw, TY, 0), (1, 0, 0))):
        Wall(o, n).quad((0, 1.5), (0, 3.5), 0, M['mattone'], G)
    L = K.Lump()
    L.box((x0 - .08, TY - .10, 3.42), (x0 + bw + .08, TY + 1.5, 3.56), M['chianca'])
    for i in range(6):
        a = x0 + .22 + i * (bw - .44) / 5
        L.box((a - .20, TY - .08, 3.56), (a + .20, TY + .18, 4.05), M['mattone'], skip='-z'); L.box((a - .23, TY - .11, 4.05), (a + .23, TY + .21, 4.12), M['chianca'])
    L.done('merli')
    for i in range(3):                                 # 入口の石段
        K.slab((AX - 1.25 + .16 * i, TY - .95 + .30 * i, 0), (AX + 1.25 - .16 * i, TY, .11 * (i + 1)), M['chianca'], .02)
    rome.point('porta_torre', AX, TY - .9)
    rome.lantern(W, .55, 2.45, M, G); rome.lantern(W, bw - .55, 2.45, M, G)
    kit.lamp_light((AX, TY - .8, 2.5), 40)
    # かたむいた塔
    torre(M, GX + .25, TY + .35, 2.75, 11.6, .97, 4.6, 'selenite', 2.4)
    rome.cbox((GX - 1.6, TY - .9), (AX + 2.1, YB)); rome.point('garisenda', GX, TY - .7)
    # 足もとのくさり
    for x in np.linspace(GX - 1.5, GX + 1.9, 4):
        lathe([(.10, 0), (.10, .05), (.05, .09), (.045, .50), (.075, .55), (0, .62)], (x, TY - .55, 0), M['chianca'], G, 7)
    for a, b in zip(np.linspace(GX - 1.5, GX + 1.9, 4)[:-1], np.linspace(GX - 1.5, GX + 1.9, 4)[1:]):
        tube([(a, TY - .55, .50), ((a + b) / 2, TY - .55, .36), (b, TY - .55, .50)], .016, M['iron'], G, 4)


def fontana(M, F, C):
    """ネプチューンの噴水。海の神のかっこうをした、犬の像。まわりの犬は、口から水を出す"""
    x, y = FX, FY
    for i, (r, z) in enumerate(((1.72, .10), (1.52, .20))):
        lathe([(r, z - .12), (r, z), (r - .35, z)], (x, y, 0), M['chianca'], G, 8, smooth=False)
    lathe([(1.30, .18), (1.34, .28), (1.22, .36), (1.24, .62), (1.36, .68), (1.36, .76), (1.14, .76), (1.12, .52), (0, .52)], (x, y, 0), M['marble'], G, 16)
    lathe([(1.13, .64), (0, .645)], (x, y, 0), M['acqua_f'], G, 16)
    lathe([(.52, .5), (.48, .9), (.40, .98), (.42, 1.30), (.56, 1.38), (.56, 1.48), (.34, 1.52), (.30, 2.00), (.40, 2.08), (.40, 2.18), (0, 2.18)], (x, y, 0), M['marble'], G, 12)
    kit.dog_statue((x, y, 2.18), .12, 1.30, M, G, 'bronzo', 'frank', wings=False, tris=1100)
    tube([(x - .42, y - .10, 2.20), (x - .42, y - .10, 3.72)], .026, M['bronzo'], G, 6)      # 三つまたのやり
    for s in (-.13, 0, .13):
        tube([(x - .42, y - .10, 3.50), (x - .42 + s, y - .10, 3.58), (x - .42 + s, y - .10, 3.90)], .018, M['bronzo'], G, 4)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        q = (x + math.cos(a) * .50, y + math.sin(a) * .50, 1.48)
        sphere((q[0], q[1], q[2] + .10), .13, M['bronzo'], G, 8, 6); sphere((q[0] + math.cos(a) * .12, q[1] + math.sin(a) * .12, q[2] + .07), .065, M['bronzo'], G, 6, 5)
        for s in (-1, 1):
            sphere((q[0] - math.sin(a) * .11 * s, q[1] + math.cos(a) * .11 * s, q[2] + .15), .05, M['bronzo'], G, 5, 4, (.6, .6, 1.3))
        tube([(q[0] + math.cos(a) * d, q[1] + math.sin(a) * d, q[2] + .06 + .30 * d - 3.6 * d * d) for d in (.18, .28, .38, .48)], .020, M['ghiaccio'], G, 5, taper=(1, .7))
    rome.ccyl((x, y), 1.62); rome.point('nettuno', x, y - 1.6)


# ================================================================ 台と食卓
def tavolata(M, F, C):
    """一段高い台の上の、長い食卓。まん中に盤"""
    x0, x1 = 54.0, XE
    for i in range(4 if K.HIGH else 0):
        z1 = HP * (i + 1) / 4; y = 2.6 + 1.2 * i / 4
        K.lungo(lambda a, b: K.slab((a, y, z1 - .17), (b, y + .05, z1 - .002), M['chianca'], .01), x0, x1)
    if K.HIGH:
        Wall((x0, 12.0, 0), (-1, 0, 0)).quad((0, 8.2), (0, HP), 0, M['mattone'], G)
        K.slab((x0 - .06, 3.8, HP - .10), (x0 + .22, 12.0, HP + .02), M['chianca'], .02)
        mesh('fianco', [(x0, 2.6, 0), (x0, 3.8, HP), (x0, 3.8, 0)], [(0, 1, 2)], M['mattone'], G)
    with K.su(HP, F, C):
        cx, cy = 59.4, 5.4
        kit.chess_table(cx, cy, M, G, top='stone')
        for s, (a, b) in enumerate(((55.5, 58.55), (60.25, 63.3))):
            box((a, cy - .46, .55), (b, cy + .46, .60), M['white'], G, bevel=.01)
            v = []                                     # たれた布
            n = 10
            for i in range(n + 1):
                t = a + (b - a) * i / n
                v += [(t, cy - .47, .59), (t, cy - .49 - .03 * (i % 2), .26)]
            mesh('tovaglia', v, [(2 * i + 1, 2 * i + 3, 2 * i + 2, 2 * i) for i in range(n)], M['white'], G, smooth=True)
            L = K.Lump()
            for i in range(n):
                t = a + (b - a) * i / n
                L.box((t + .02, cy - .10, .60), (t + (b - a) / n * .5, cy + .10, .603), M['bordo'], skip='-z')
            for xx in (a + .25, b - .25):
                L.box((xx - .04, cy - .3, 0), (xx + .04, cy + .3, .55), M['wood_d'], skip='-z +z')
            L.done('runner')
            for xx in np.linspace(a + .45, b - .45, 3):
                for sy in (-1, 1):
                    q = (xx, cy + sy * .98, 0)
                    lathe([(0, 0), (.16, 0), (.12, .10), (.12, .24), (.21, .30), (.21, .35), (0, .37)], q, M['wood'], G, 9)
            rome.cbox((a - .05, cy - 1.2), (b + .05, cy + 1.2))
        portate(M)
        loggia(M, F, C)
        # 台の両わきの柱と、つるした灯り
        for x in (55.2, 63.7):
            tube([(x, 7.55, 0), (x, 7.55, 3.7)], .05, M['iron'], G, 6)
        for k, (a, b) in enumerate((((55.2, 7.55, 3.6), (59.45, 8.9, 3.5)), ((59.45, 8.9, 3.5), (63.7, 7.55, 3.6)))):
            A, B = np.array(a), np.array(b)
            at = lambda t: A + (B - A) * t + np.array([0, 0, -1.6 * t * (1 - t)])  # noqa: E731
            tube([tuple(at(t)) for t in np.linspace(0, 1, 9)], .010, M['iron'], G, 3)
            for i in range(6):
                p = at((i + .5) / 6)
                lathe([(.0, -.17), (.045, -.13), (.055, -.08), (.025, -.03), (.02, 0)], tuple(p), M['glow'], G, 6)
                if i % 2:
                    kit.lamp_light((p[0], p[1] - .1, p[2] - .35), 26)
        rome.point('tavolata', 59.4, 4.0)


def portate(M):
    """食卓の料理"""
    mr = plan.load('mercato'); mr.G = G
    z, cy = .60, 5.4
    pt = lambda x, y, r=.17, m='white': lathe([(0, 0), (r * .6, 0), (r, .025), (r * .9, .028), (r * .55, .012), (0, .012)], (x, y, z), M[m], G, 12)  # noqa: E731
    r = np.random.default_rng(7)
    for i, x in enumerate((55.95, 56.75, 57.6, 60.75, 61.6, 62.75)):   # タリアテッレのラグー
        pt(x, cy - .24); mr.nido(M, x, cy - .24, z + .012)
        sphere((x, cy - .24, z + .085), .065, M['ragu'], G, 7, 4, (1, 1, .5))
    lathe([(0, 0), (.16, 0), (.27, .16), (.28, .19), (.25, .18), (.15, .05), (0, .04)], (56.4, cy + .20, z), M['ivory'], G, 14)      # トルテッリーニのはち
    lathe([(.245, .15), (0, .155)], (56.4, cy + .20, z), M['cacio'], G, 12)
    L = K.Lump()
    for i in range(14):
        a, q = i * 2.4, .20 * math.sqrt((i + .3) / 14)
        mr.tortellino(L, M, 56.4 + math.cos(a) * q, cy + .20 + math.sin(a) * q, z + .152, a)
    # ラザニアの皿
    for k in range(5):
        w = .030
        L.box((57.35, cy + .06, z + .02 + k * w), (57.95, cy + .40, z + .02 + k * w + .018), M['pastav']); L.box((57.356, cy + .066, z + .038 + k * w), (57.944, cy + .394, z + .05 + k * w), M['ragu' if k % 2 else 'lardo'])
    L.box((57.30, cy + .02, z), (58.0, cy + .44, z + .02), M['white']); L.box((57.35, cy + .06, z + .17), (57.95, cy + .40, z + .185), M['pane'])
    for i in range(5):                                 # パン
        L.box((60.55 + i * .13, cy + .08, z), (60.65 + i * .13, cy + .36, z + .09), M['pane'])
    L.done('piatti')
    mr.mortadella(M, 61.75, cy + .20, z, .17, .50, .2); mr.forma(M, 62.6, cy + .20, z, .20, .14, cut=True)
    for x in (55.72, 58.25, 60.42, 63.05):             # 水さしとコップ
        lathe([(0, 0), (.06, 0), (.075, .06), (.05, .16), (.06, .22), (.05, .22), (.04, .16), (0, .15)], (x, cy + .22, z), M['terra_l' if 'terra_l' in M else 'terra'], G, 9)


def loggia(M, F, C):
    """食卓のうしろの、とがったアーチの建物"""
    x0, w, y = 55.4, 8.4, 9.7
    W = Wall((x0, y, 0), (0, -1, 0))
    ops = []
    for u in (2.35, 6.05):
        ops.append(dict(u0=u - 1.45, u1=u + 1.45, v0=0, v1=3.35, arch=1.55, depth=.7, sill=False))
    b = W.p(w / 2, 4.35)
    fin = [K.finestra(W, u, 4.55, .8, 1.35, M, G, k=i, open_=None, arch=.4) for i, u in enumerate((1.3, 3.1, 5.3, 7.1))]
    facade(W, w, 6.9, ops + fin, M['mattone'], G)
    for o in ops:
        pi, po = bl.arch_pts(o['u0'], o['u1'], 1.80, 1.55, 12), bl.arch_pts(o['u0'] - .24, o['u1'] + .24, 1.80, 1.79, 12)
        v = []
        for a, q in zip(pi, po):
            v += [W.p(*a, .05), W.p(*q, .05)]
        mesh('ghiera', v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(12)], M['chianca'], G)
        for u in (o['u0'] - .28, o['u1'] + .02):
            W.box((u, u + .26), (1.62, 1.80), (-.65, .08), M['chianca'], G)
    W.box((-.05, w + .05), (3.85, 4.02), (-.1, .10), M['chianca'], G)
    L = K.Lump()
    for i in range(12):                                # 上のギザギザ
        a = .35 + i * (w - .7) / 11
        q0, q1 = W.p(a - .22, 6.9, -.3), W.p(a + .22, 7.5, .02)
        L.box((min(q0.x, q1.x), min(q0.y, q1.y), 6.9), (max(q0.x, q1.x), max(q0.y, q1.y), 7.5), M['mattone'], skip='-z')
    L.done('merli')
    W.box((-.08, w + .08), (6.76, 6.92), (-.35, .12), M['chianca'], G)
    D = Wall((x0, y + 2.2, 0), (0, -1, 0))              # アーチの奥
    ds = [K.porta(D, 2.35, 1.2, 2.2, M, G, 'verde', arch=.4), K.finestra(D, 6.05, 1.0, 1.4, 1.5, M, G, k=1, open_=None)]
    facade(D, w, 4.0, ds, M['ocra'], G)
    mesh('volta', [(x0, y, 3.75), (x0 + w, y, 3.75), (x0 + w, y + 2.2, 3.75), (x0, y + 2.2, 3.75)], [(3, 2, 1, 0)], M['crema'], G)
    for o, n in (((x0, y + 2.2, 0), (-1, 0, 0)), ((x0 + w, y, 0), (1, 0, 0))):
        Wall(o, n).quad((0, 2.2), (0, 6.9), 0, M['mattone'], G)
    for u in (2.35, 6.05):
        K.lampada(M, G, x0 + u, y + 1.1, 3.74, watt=34, lit=True)
    rome.cbox((x0 - .1, y - .1), (x0 + w + .1, y + 3))


def case(M, F, C):
    """広場のまわりの家"""
    for i, (a, b, y, h, m) in enumerate(((X1, 46.6, YB, 6.8, 'rosso'), (46.6, 50.6, YB + .4, 8.2, 'ocra'), (50.6, 55.6, YB + .3, 6.4, 'arancio'), (63.6, XE + .2, 10.6, 7.6, 'rosa'))):
        W = Wall((a, y, 0), (0, -1, 0)); w = b - a
        n = max(1, round(w / 2.2))
        fs = [K.finestra(W, w * (k + .5) / n, z, .8, 1.3, M, G, k=i + k, mat=('verde', 'bruno')[i % 2]) for k in range(n) for z in ((1.4, 4.3) if i in (0, 3) else (4.6,))]
        K.casa(M, G, (a, y), (0, -1), w, h, fs, m)
    rome.cbox((X1, YB - .1), (55.6, YB + 3)); rome.cbox((63.5, 10.4), (XE + 1, 13))
    E = Wall((XE, 10.6, 0), (-1, 0, 0))                # 東のはし。通りがつづいて見えるアーチ
    L = 10.6 + 5.6
    u = 9.6
    op = [dict(u0=u - 1.35, u1=u + 1.35, v0=0, v1=3.4, arch=1.35, depth=1.2, sill=False)] + [K.finestra(E, a, 4.4, .8, 1.3, M, G, k=k, mat='bruno') for k, a in enumerate((2.4, 5.6, 9.6, 13.4))] + [K.finestra(E, 5.2, 1.3 + HP, .8, 1.2, M, G, k=1, mat='bruno')]
    K.casa(M, G, (XE, 10.6), (-1, 0), L, 7.0, op, 'rosso')
    Q = Wall((XE + 1.2, 10.6, 0), (-1, 0, 0)); d = K.porta(Q, u, 1.7, 2.6, M, G, 'bordo', arch=.6); facade(Q, L, 3.6, [d], M['ocra'], G)
    rome.cbox((XE - .05, -6), (XE + 2, 11))
    for x, y in ((53.2, 6.6), (43.6, -4.0)):
        pass
    for x in (45.9, 53.35):
        lampione(M, x, 7.7)
    K.vaso(M, F, 43.3, 3.1, 'geranium', seed=1); K.vaso(M, F, 64.8, 2.0, ('boug_a', 'boug_b'), r=.26, h=.42, n=12, s=.5, up=.28, seed=2)
    kit.bunting(C, (43.0, 8.2, 5.2), (49.8, TY - .1, 4.2), sag=.45, n=15); kit.bunting(C, (54.0, TY - .1, 4.2), (56.0, 9.5, 5.6), sag=.2, n=5)


def lampione(M, x, y):
    lathe([(.15, 0), (.15, .08), (.07, .16), (.045, .5), (.04, 2.55), (.07, 2.62)], (x, y, 0), M['iron'], G, 8)
    lathe([(.05, 2.62), (.14, 2.72), (.17, 3.02), (.05, 3.14), (0, 3.22)], (x, y, 0), M['glow'], G, 6, smooth=False)
    kit.lamp_light((x, y - .3, 2.9), 50); rome.ccyl((x, y), .2)


def build(M, F, C):
    K.begin(M, G)
    M['bronzo'] = bl.material('bo_bronzo', '#7C8A66', '#5C5238', 3.0, stain=.5, stain_scale=1.2, grain=.08)
    M['ghiaccio'] = bl.material('bo_spruzzo', '#EAF6F6', '#D2E8EA', 4.0, stain=.1, grain=.03)
    M['acqua_f'] = bl.material('bo_vasca', '#8FC3C4', '#6FAAB0', 1.6, stain=.25, grain=.05)
    volta(M, F, C)
    fontana(M, F, C)
    torri(M, F, C)
    tavolata(M, F, C)
    case(M, F, C)


def far(pan, M, layer):
    plan.load('orizzonte').torri(pan, M)
