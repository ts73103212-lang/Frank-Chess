"""橋の西の岸と、店のならぶアーチの橋（ポンテ・ヴェッキオをもとにした橋）。北に川、そのむこうに大聖堂の丸屋根。

橋の北がわは、両はしが店、まん中が3つのアーチの窓。上を、屋根のある長い通路がつないでいる。
岸から見ても、橋の上から見ても、丸屋根（方位 +4度）が見えるように、岸の家は x=-12 で切り、まん中のアーチは大きく高くする。
"""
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
G = 'ponte'
XA, XD = P.PONTE['a'], P.PONTE['d']                # 橋の両はし
YN = 5.2                                           # 橋の北の面
YF = 3.95                                          # 店の正面
XO = -12.0                                         # 西の岸の、川へ落ちる面（橋の北がわ）
CORR = (7.75, 9.75)                                # 上の通路の、下と上
ARCHI = ((.9, 3.8), (4.2, 7.8), (8.2, 11.1))       # まん中の3つの窓
CAMS = {'p_wide': ((6, -14, 6.0), (6, 6, 3.0), 60, 0), 'p_side': ((-10, 30, 1.5), (6, 5, 1), 60, 0)}


def fiume(M, F, C):
    """川と両岸。むこうの橋までは形で作り、その先は遠景"""
    x0, x1, z = XO, XD, P.FIUME
    xs, ys = np.linspace(x0, x1, 14), (YN - .4, 8, 12, 18, 26, 36, 48, 62, 80)
    n = len(xs)
    mesh('acqua', [(x, y, z) for y in ys for x in xs], [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(len(ys) - 1) for i in range(n - 1)], M['acqua'], G + '_water')
    O, E = Wall((x0, 6.4, 0), (1, 0, 0)), Wall((x1, 78, 0), (-1, 0, 0))
    K.lungo(lambda a, b: O.quad((a, b), (z - .3, .5), 0, M['forte'], G), 0, 72, 8)
    K.lungo(lambda a, b: E.quad((a, b), (z - .3, .5), 0, M['forte'], G), 0, 72.8, 8)
    for x, a, b, h, v, m, s in ((-13.6, 9.5, 17, 8.4, 1, 'calce3', 1), (-13.6, 17, 25, 10.6, 1, 'calce', 2), (-13.8, 25, 35, 9.0, 1, 'calce2', 3), (-13.6, 35, 47, 11.4, 1, 'ocra', 4), (-13.8, 47, 60, 9.6, 1, 'calce', 5), (-13.6, 60, 74, 10.8, 1, 'calce3', 6),
                                (18.4, 34, 44, 9.6, -1, 'calce', 7), (18.6, 44, 56, 11.2, -1, 'calce2', 8), (18.4, 56, 74, 9.2, -1, 'ocra', 9)):
        K.lontano(M, G, x, a, b, h, v, m, .4, s)
    for x, v in ((-13.6, 1), (18.4, -1)):          # 岸の道と、低い壁
        a, b = sorted((x, x0 if v > 0 else x1))
        mesh('riva', [(a, 6.4, .46), (b, 6.4, .46), (b, 78, .46), (a, 78, .46)], [(0, 1, 2, 3)], M['zoc'], G)
    ponte2(M, 74.0)


def ponte2(M, y):
    """北の、もう1つの橋。3つの平たいアーチ"""
    x0, x1, zt = XO, XD, 2.6
    n = 48
    xs = np.linspace(x0, x1, n + 1)
    pil = [x0 + (x1 - x0) * k / 3 for k in range(4)]
    v, f = [], []
    for x in xs:
        k = min(2, int((x - x0) / (x1 - x0) * 3 - 1e-9))
        a, b = pil[k] + .9, pil[k + 1] - .9
        t = np.clip((x - a) / (b - a), 0, 1)
        lo = P.FIUME - .2 if t in (0, 1) else -1.1 + 2.5 * math.sqrt(max(0, 1 - (2 * t - 1) ** 2)) ** .8
        top = zt + .9 * math.sin(math.pi * (x - x0) / (x1 - x0))
        v += [(x, y, lo), (x, y, top)]
    f = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)]
    mesh('ponte2', v, f, M['calce2'], G)
    mesh('cappello', [q for i in range(n + 1) for q in ((v[2 * i + 1][0], y - .15, v[2 * i + 1][2] + .0), (v[2 * i + 1][0], y - .15, v[2 * i + 1][2] + .30), (v[2 * i + 1][0], y + 3, v[2 * i + 1][2] + .30))],
         [q for i in range(n) for q in ((3 * i, 3 * i + 3, 3 * i + 4, 3 * i + 1), (3 * i + 1, 3 * i + 4, 3 * i + 5, 3 * i + 2))], M['zoc'], G)


def spalla(M, F, C):
    """西の岸。家、欄干、ねこの机"""
    W = K.palazzo(M, G, (-24.0, 6.2), (0, -1), 12.0, 9.2, [
        K.finestra(Wall((-24.0, 6.2, 0), (0, -1, 0)), u, 4.6, .95, 1.5, M, G, k=i) for i, u in enumerate((1.6, 4.6, 7.6, 10.4))] + [
        K.porta(Wall((-24.0, 6.2, 0), (0, -1, 0)), 7.6, 1.2, 2.5, M, G, 'legno', arch=.5), K.finestra(Wall((-24.0, 6.2, 0), (0, -1, 0)), 4.6, 1.2, .95, 1.5, M, G, k=1)], 'calce')
    E = Wall((XO, 6.2, 0), (1, 0, 0))
    for a, b in ((0, 3.3),):
        E.quad((a, b), (-2, 9.2), 0, M['calce'], G)
    rome.cbox((-24, 6.1), (XO, 7))
    muretto(M, XO, XA + .1, 6.05, .62)
    rome.point('lampredotto', -13.0, 4.3)
    rome.point('porcellino', -8.6, 5.0)


def muretto(M, a, b, y, h, z=0.0):
    """川ぞいの石の手すり"""
    K.lungo(lambda p, q: (box((p, y - .16, P.FIUME - .3), (q, y + .16, z + h), M['forte'], G, skip='-z +z'), K.slab((p, y - .24, z + h), (q, y + .24, z + h + .13), M['chianca'], .03, under=True)), a, b, 3.5)
    rome.cbox((a, y - .24), (b, y + 1))


def sagoma(M):
    """橋の横顔。北の面の石積みと、下の3つの口。南は画面に出ない"""
    n = 66
    xs = np.linspace(XA, XD, n + 1)
    pil = (XA, XA + 6.9, XA + 15.1, XD)
    v = []
    for x in xs:
        k = 0 if x < pil[1] else 1 if x < pil[2] else 2
        a, b = pil[k] + (.2 if k == 0 else .9), pil[k + 1] - (.2 if k == 2 else .9)
        t = np.clip((x - a) / (b - a), 0, 1)
        lo = P.FIUME - .2 if t in (0, 1) else -1.4 + (1.6 if k == 1 else .9) * math.sqrt(max(0, 1 - (2 * t - 1) ** 2))
        v += [(x, YN, lo), (x, YN, max(lo + .1, K.alto(x) + .02))]
    mesh('fianco', v, [(2 * i + 2, 2 * i, 2 * i + 1, 2 * i + 3) for i in range(n)], M['forte'], G)


def bottega(M, F, C, x0, x1, h0, mat, k, tenda=('white', 'velluto')):
    """橋の上の、小さな店。木の戸板の窓と、日よけ"""
    w = x1 - x0
    W = Wall((x0, YF, 0), (0, -1, 0))
    lo = min(K.alto(x0), K.alto(x1)) - .1
    hs = [dict(u0=.28, u1=w - .28, v0=h0 + .72, v1=h0 + 2.35, depth=.55), K.finestra(W, w * .30, h0 + 3.35, .72, 1.1, M, G, k=k), K.finestra(W, w * .70, h0 + 3.35, .72, 1.1, M, G, k=k + 1)]
    facade(W, w, CORR[0] - .02, hs, M[mat], G, base=lo)
    W.quad((.28, w - .28), (h0 + .72, h0 + 2.35), -.55, M['legno'], G)
    K.wslab(W, (.12, w - .12), (h0 + .60, h0 + .72), (-.05, .30), M['legno'], .02, under=True)
    K.tenda(M, G, x0 + .15, x1 - .15, YF - .85, YF, h0 + 2.30, h0 + 2.72, *tenda, n=7)
    gioielli(M, x0 + .4, x1 - .4, YF - .12, h0 + .73, k)
    return W


def gioielli(M, a, b, y, z, k):
    """金の細工。首かざりの台と、輪と、皿"""
    n = 4
    for i in range(n):
        x = a + (b - a) * (i + .5) / n
        if (i + k) % 2:
            lathe([(.12, 0), (.13, .04), (.05, .06), (.06, .18), (.11, .26), (.09, .34), (0, .36)], (x, y, z), M['velluto'], G, 8)
            K.R.ring(Vector((x, y - .085, z + .22)), .075, .016, 12, M['oro'], 'y')
        else:
            lathe([(.16, 0), (.17, .03), (.05, .04), (0, .04)], (x, y, z), M['velluto'], G, 10)
            for j in range(3):
                sphere((x - .07 + .07 * j, y - .02, z + .07), .034, M['oro'], G, 6, 4)


def corridoio(M, F, C):
    """店の上をわたる、屋根のある通路"""
    L = XD - XA
    W = Wall((XA, YF - .12, 0), (0, -1, 0))
    wins = [dict(u0=u - .28, u1=u + .28, v0=CORR[0] + .75, v1=CORR[0] + 1.35, depth=.2, sill=False) for u in np.linspace(1.4, L - 1.4, 9)]
    K.lungo(lambda a, b: facade(Wall((XA + a, YF - .12, 0), (0, -1, 0)), b - a, CORR[1], [dict(q, u0=q['u0'] - a, u1=q['u1'] - a) for q in wins if a <= q['u0'] < b], M['calce2'], G, base=CORR[0]), 0, L, L / 3)
    for q in wins:
        W.quad((q['u0'], q['u1']), (q['v0'], q['v1']), -.19, M['buio'], G)
        K.wslab(W, (q['u0'] - .07, q['u1'] + .07), (q['v0'] - .07, q['v0']), (-.02, .06), M['chianca'], .01)
    K.lungo(lambda a, b: (W.quad((a, b), (CORR[0], CORR[0] + .16), .03, M['chianca'], G), K.tegole(W, a, b, CORR[1], 'tetto', M, G)), 0, L, L / 3)
    mesh('sotto', [(XA, YF - .12, CORR[0]), (XD, YF - .12, CORR[0]), (XD, YN, CORR[0]), (XA, YN, CORR[0])], [(3, 2, 1, 0)], M['calce2'], G)
    O = Wall((XA, YN, 0), (-1, 0, 0)); O.quad((0, YN - YF + .12), (-1, CORR[1] + .2), 0, M['calce3'], G)


def finestrone(M, F, C):
    """まん中の3つのアーチ。丸屋根と川を切りとる、絵の額ぶち"""
    a, b, z = ARCHI[0][0] - .4, ARCHI[2][1] + .4, P.ALTO if K.SU else 0
    W = Wall((a, YN - .75, 0), (0, -1, 0))
    hs = [dict(u0=p - a, u1=q - a, v0=z + .1, v1=z + 5.9, arch=(q - p) / 2, depth=.55, sill=False) for p, q in ARCHI]
    facade(W, b - a, CORR[0] - .02, hs, M['forte'], G, base=z - .3)
    for p, q in ARCHI:                             # 灰色の石の、輪のふち
        pi, po = bl.arch_pts(p - a, q - a, z + 5.9 - (q - p) / 2, (q - p) / 2, 12), bl.arch_pts(p - a - .2, q - a + .2, z + 5.9 - (q - p) / 2, (q - p) / 2 + .2, 12)
        v = [W.p(*c, .04) for d in zip(pi, po) for c in d]
        mesh('ghiera', v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(12)], M['chianca'], G)
        # 手すり。低い石の笠
        box((p, YN - .62, z - .1), (q, YN - .34, z + .58), M['forte'], G, skip='-z +z')
        K.slab((p, YN - .72, z + .58), (q, YN - .24, z + .70), M['chianca'], .03, under=True)
    for x in (a + .2, ARCHI[0][1] + .2, ARCHI[1][1] + .2, b - .2):
        box((x - .27, YN - .95, z - .1), (x + .27, YN - .74, z + .55), M['chianca'], G, bevel=.02)
    rome.cbox((a, YN - .95), (b, YN + 1))


def ponte(M, F, C):
    sagoma(M)
    corridoio(M, F, C)
    A, B, C_, D = XA + .15, -1.95, 11.5, 14.2
    bottega(M, F, C, A, B, K.alto(-3.0), 'calce3', 0, ('white', 'velluto'))
    bottega(M, F, C, B, .5, K.alto(-.8), 'ocra', 1, ('white', 'verde'))
    bottega(M, F, C, C_, D, K.alto(12.8), 'calce', 0, ('white', 'verde'))
    bottega(M, F, C, D, XD - .15, K.alto(15.4), 'calce3', 1, ('white', 'velluto'))
    rome.cbox((XA, YF - .35), (.5, YN + 1)); rome.cbox((11.5, YF - .35), (XD, YN + 1))
    finestrone(M, F, C)


def build(M, F, C):
    K.begin(M, G)
    fiume(M, F, C)
    spalla(M, F, C)
    ponte(M, F, C)
    kit.chess_table(*P.VENUES['negozio']['at'], M, G, top='plank', legs='iron', seats=('stool', None))
    with K.su(P.ALTO, F, C):
        kit.chess_table(*P.VENUES['ponte']['at'], M, G)
        K.cavalletto(M, G, 3.9, 3.1, -.35, K.dipinto('tela'))
    rome.point('ponte', 9.0, 3.4)


def far(pan, M, layer):
    plan.load('orizzonte').giorno(pan, M)
