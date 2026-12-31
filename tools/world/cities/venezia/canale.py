"""夕ぐれの大運河。屋根の下の暗い通りをぬけると、石の岸と、うかぶ船着き場。北はいっぱいの水で、むこう岸の宮殿とリアルト橋は遠景。"""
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
G = 'canale'
Z = P.ACQUA
V = P.VOLTA
YR = 5.0                                             # 石の岸の、北のはし
(MX0, MX1, MY) = P.MOLO
CAMS = {'g_tutto': ((78, -13, 5), (78, 8, 1.5), 60, 0)}


def acqua(M):
    """岸から沖まで続く水面。沖のはしは、遠景の球の手前まで"""
    cx, r = 76.0, 158.0
    X = np.unique(np.r_[np.linspace(cx - r, 65, 8), np.linspace(65, MX0, 5), np.linspace(MX0, MX1, 8), np.linspace(MX1, 100, 4), np.linspace(100, cx + r, 7)])
    Y = [YR, MY - .02, 7, 9, 13, 20, 32, 52, 90, r]
    clip = lambda x, y: (x, min(y, max(YR, math.sqrt(max(0, r * r - (x - cx) ** 2)))), Z)  # noqa: E731
    n = len(X)
    f = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(len(Y) - 1) for i in range(n - 1) if not (j == 0 and X[i] >= MX0 - .01 and X[i + 1] <= MX1 + .01)]
    mesh('mare', [clip(x, y) for y in Y for x in X], f, M['acqua'], G + '_water')
    E = [q for q in X if q >= MX1 - .01]
    mesh('mare2', [(x, y, Z) for y in (-24, -10, 0, YR) for x in E], [(j * len(E) + i, j * len(E) + i + 1, (j + 1) * len(E) + i + 1, (j + 1) * len(E) + i) for j in range(3) for i in range(len(E) - 1)], M['acqua'], G + '_water')


def riva(M, F, C):
    """石の岸。東の家の横顔、街灯、杭"""
    x0 = V['x1']
    E = Wall((x0, V['yn'], 0), (1, 0, 0))
    q = V['yn'] - V['ys']
    K.casa(M, G, (x0, V['yn'] - .02), (1, 0), YR - V['yn'], V['h'], [K.finestra(E, 1.15, 1.0, .72, 1.2, M, G, mat='verde', k=1), K.ogiva(E, 1.15, 3.9, .7, 1.5, M, G, k=0, lit=True)], 'rosso_v')
    T = Wall((x0, V['ys'], 0), (1, 0, 0))
    facade(T, q, V['h'], [K.ogiva(T, a, 4.55, .7, 1.45, M, G, k=k, lit=k == 1) for k, a in ((0, 1.6), (1, 3.3), (2, 5.0))], M['rosso_v'], G, base=V['z'])
    K.tetto(M, G, T, 0, q, V['h']); T.box((0, q), (V['z'], V['z'] + .22), (-.04, .06), M['istria'], G)
    W = Wall((x0 - .03, V['ys'], 0), (0, -1, 0))
    K.sponda(M, F, G, x0, 1, YR, ((6.5, 7.6, 'crema_v'), (7.0, 6.4, 'rosa_v')), seed=3)
    rome.cbox((x0 - 1, V['yn']), (x0, YR)); K.bandiere(C, E, 2.0, 5.6)
    K.riva_ew(M, G, x0, MX0, YR); rome.cbox((x0, YR - .3), (MX0, YR + .5))
    kit.chess_table(69.4, 2.4, M, G)
    K.fanale(M, G, 66.4, 4.3, 2.7, lit=True, watt=70); K.fanale(M, G, 72.5, 4.3, 2.7, lit=True, watt=70)
    K.vaso(M, F, 65.55, 3.2, 'geranium', seed=8)
    for x, b in ((67.3, 'blu'), (70.0, 'red'), (72.8, 'blu')):
        K.palo(M, x, YR + .75, 2.3, b=b)
    for i, (x, y, yaw, s) in enumerate(((68.6, YR + 2.3, .06, 'velluto'), (71.6, YR + 4.6, math.pi - .1, 'blu'))):
        n = len(bl.GROUPS[G])
        with K.put((x, y, Z + .02), yaw):
            K.gondola(M, 5.6, seat=s)
        bl.part(bl.GROUPS[G][n:], f'barca{4 + i}', (x, y, Z))
    rome.point('riva', 68.0, YR - .4)


def pontile(M, F, C):
    """うかぶ船着き場。板の床、低いふち、かどの杭とランタン"""
    L = K.Lump()
    n = 5
    for i in range(n):                                 # 北のふち
        a, b = MX0 + (MX1 - MX0) * i / n, MX0 + (MX1 - MX0) * (i + 1) / n
        L.box((a, MY - .16, -.10), (b, MY + .04, .10), M['istria' if False else 'bruno'])
    for i in range(4):
        a, b = MX1, -12.0 + 4.35 * i
        L.box((a - .16, b, -.10), (a + .04, b + 4.35, .10), M['bruno'])
    L.box((MX0 - .10, -12, .0), (MX0 + .10, MY, .025), M['iron'])
    L.done('bordo')
    rome.cbox((MX0, MY - .3), (MX1, MY + .3)); rome.cbox((MX1 - .3, -12), (MX1 + .3, MY))
    for i, (x, y, b) in enumerate(((74.3, MY + .32, 'verde'), (78.0, MY + .32, 'verde'), (84.2, MY + .32, 'verde'), (89.0, MY + .32, 'verde'))):
        K.palo(M, x, y, 2.35, b=b, r=.09)
    # ランタンをつるした、2本の柱（奥の両かど）
    for x, s in ((76.1, 1), (86.1, -1)):
        K.fanale(M, G, x, MY - .55, 2.8, lit=True, watt=95)
    for i, x in enumerate((77.2, 79.1, 81.0, 82.9, 84.8)):  # 灯りのひも
        k = len(bl.GROUPS[G])
        z = 2.62 - .30 * math.sin(math.pi * (x - 76.1) / 10.0) + .06
        K.lanterna(M, G, x, MY - .55, z, s=.95, watt=16)
        bl.part(bl.GROUPS[G][k:], f'lume{i}', (x, MY - .55, z + .16))
    C.string([(76.1 + 10 * t, MY - .55, 2.62 + .22 - .30 * math.sin(math.pi * t)) for t in np.linspace(0, 1, 13)], w=.014)
    # 岸につないだ舟
    for i, (x, y, yaw, s) in enumerate(((80.2, MY + 1.5, .03, 'velluto'), (86.4, MY + 2.6, math.pi - .06, 'blu'))):
        n = len(bl.GROUPS[G])
        with K.put((x, y, Z + .02), yaw):
            K.gondola(M, 5.8, seat=s)
        bl.part(bl.GROUPS[G][n:], f'barca{6 + i}', (x, y, Z))
    for x, y in ((92.5, 9.5), (74.8, 14.0), (95.0, 17.0)):
        K.bricola(M, x, y, 1.3)
    # 船着き場の名札
    tube([(87.6, MY - .5, 0), (87.6, MY - .5, 1.75)], .035, M['verde'], G, 6); tube([(88.9, MY - .5, 0), (88.9, MY - .5, 1.75)], .035, M['verde'], G, 6)
    rome.picture(Wall((87.4, MY - .53, 0), (0, -1, 0)), .85, 1.28, 1.5, .40, K.insegna('CANAL GRANDE', '#F2C230', '#26252B'), G, .03, frame=M['nero'])
    rome.cbox((87.4, MY - .7), (89.1, MY - .3))
    L = K.Lump()                                       # まるめた綱と、箱
    K.cassa(M, L, 75.0, 4.55, h=.34); L.done('cassa'); rome.cbox((74.6, 4.3), (75.4, 4.9))
    for i in range(3):
        K.R.ring((87.0, 4.45, .05 + i * .07), .24 - i * .02, .035, 12, M['straw'], 'z')
    rome.point('pontile', 81.0, MY - .8)


def build(M, F, C):
    K.begin(M, G)
    M['acqua'] = bl.material('ve_acqua_s', '#4B5C8C', '#33426B', .25, stretch=(1, 2.2, 1), stain=.2, stain_scale=.1, grain=.03)
    K.volta(M, G, V['x0'] + .03, V['x1'], V['ys'], V['yn'], V['z'], V['h'], 'rosso_v')
    S = Wall((V['x0'] + .03, V['ys'], 0), (0, -1, 0)); w = V['x1'] - V['x0'] - .03
    facade(S, w, V['h'], [K.finestra(S, a, 4.7, .8, 1.15, M, G, mat='verde', k=i) for i, a in enumerate((1.6, 4.2, 6.8))], M['rosso_v'], G, base=V['z'])
    acqua(M); riva(M, F, C); pontile(M, F, C)


def far(pan, M, layer):
    plan.load('orizzonte').sera(pan, M)
