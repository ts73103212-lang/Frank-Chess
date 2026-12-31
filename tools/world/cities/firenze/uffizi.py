"""絵の回廊。灰色の石の柱と、黄土色のしっくい。壁に、入れる絵が3枚。東のはしは、絵の具屋の仕事場。"""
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
G = 'uffizi'
X0, X1 = 17.4, 35.2                                # 回廊
YB, YC = 7.0, 5.35                                 # 奥の壁、柱の列
ZT = 4.5                                           # 天井
H = 9.6
QUADRI = [P.VENUES[f'quadro{i}']['at'][0] for i in (1, 2, 3)]
COL = [17.8, 24.1, 29.5, 34.9]
CAMS = {'u_wide': ((28, -13, 5.0), (28, 6, 2.6), 56, 0)}


def galleria(M, F, C):
    N = Wall((X0, YB, 0), (0, -1, 0))
    L = X1 - X0
    K.lungo(lambda a, b: (N.quad((a, b), (.9, ZT), 0, M['velluto2'], G), N.box((a, b), (0, .9), (-.02, .05), M['chianca'], G)), 0, L, L + 1)      # 赤い壁は1枚で。分けると、つぎ目が細く光る
    N.box((0, L), (ZT - .3, ZT), (0, .10), M['calce2'], G)
    mesh('soffitto', [(X0, YC - .3, ZT), (X1, YC - .3, ZT), (X1, YB, ZT), (X0, YB, ZT)], [(3, 2, 1, 0)], M['calce2'], G)
    for i, x in enumerate(QUADRI):
        K.quadro(M, G, N, x - X0, 1.15, 2.6, 1.95, 'oro', K.dipinto(f'quadro{i + 1}'))
        K.lathe([(.10, 0), (.10, .03), (0, .03)], (x, YB - .3, 0), M['oro'], G, 8)
        rome.point(f'quadro{i + 1}', x, YB - .6, 2.1)
        kit.lamp_light((x, YB - 1.1, 3.9), 34, color=(1.0, .82, .60))
    for x in COL:
        kit.column(x, YC, 3.5, M, G, r=.24, mat='chianca', seg=14)
    S = Wall((X0, YC - .30, 0), (0, -1, 0))        # 柱の上の階
    S.box((0, L), (ZT - .42, ZT), (-.55, .06), M['chianca'], G)
    us = [x - X0 for x in (19.6, 22.4, 25.4, 28.2, 31.0, 33.6)]
    wins = [K.finestra(S, u, 5.55, .95, 1.75, M, G, k=i, open_=None) for i, u in enumerate(us)]
    K.lungo(lambda a, b: facade(Wall((X0 + a, YC - .30, 0), (0, -1, 0)), b - a, H, [dict(q, u0=q['u0'] - a, u1=q['u1'] - a) for q in wins if a <= q['u0'] < b], M['calce2'], G, base=ZT), 0, L, L / 3)
    for i, u in enumerate(us):                     # 三角と丸の、かわるがわるの破風
        for v, d in ((7.44, .20),):
            K.wslab(S, (u - .72, u + .72), (v, v + .10), (-.02, d), M['chianca'], .02, under=True)
        pts = [(u - .70, 7.54), (u + .70, 7.54), (u, 7.94)] if i % 2 else [(u + .70 * math.cos(math.pi * k / 8), 7.54 + .36 * math.sin(math.pi * k / 8)) for k in range(9)]
        v = [S.p(*q, .12) for q in pts]
        if i % 2 == 0:
            v = [S.p(u - .70, 7.54, .12)] + v[:-1]
        mesh('timpano', v, [tuple(range(len(v)))], M['chianca'], G)
    K.lungo(lambda a, b: (S.box((a, b), (4.98, 5.10), (0, .07), M['chianca'], G), K.tegole(S, a, b, H, 'tetto', M, G)), 0, L, L / 3)
    W = Wall((X0, 34.0, 0), (-1, 0, 0))            # 川の側（西）の面
    holes = [K.finestra(W, u, v, 1.0, 1.6, M, G, k=int(u)) for v in (1.2, 5.4) for u in (24.4, 21.0, 17.6, 14.2, 10.8, 7.4, 4.0)]
    K.lungo(lambda a, b: facade(Wall((X0, 34.0 - a, 0), (-1, 0, 0)), b - a, H, [dict(q, u0=q['u0'] - a, u1=q['u1'] - a) for q in holes if a <= q['u0'] < b], M['calce2'], G, base=.4), 0, 34 - YB, (34 - YB) / 4)
    facade(Wall((X0, YB, 0), (-1, 0, 0)), YB - YC + .30, H, [dict(u0=.25, u1=1.55, v0=0, v1=ZT - .5, arch=.6, depth=.4, sill=False)], M['calce2'], G)
    rome.cbox((X0, YB - .1), (X1, YB + 3))


def bottega(M, F, C):
    """絵の具屋の仕事場。戸口、画架、つぼ"""
    x0, x1, y = X1, P.PORTA['x0'], 5.05
    W = K.palazzo(M, G, (x0, y), (0, -1), x1 - x0, 8.0, [
        K.porta(Wall((x0, y, 0), (0, -1, 0)), 1.0, 1.15, 2.4, M, G, 'verde', arch=.45), dict(u0=2.0, u1=3.8, v0=.85, v1=2.35, depth=.5), K.finestra(Wall((x0, y, 0), (0, -1, 0)), 2.1, 4.5, .95, 1.45, M, G, k=2)], 'ocra')
    W.quad((2.0, 3.8), (.85, 2.35), -.5, M['legno'], G)
    K.wslab(W, (1.9, 3.9), (.75, .85), (-.05, .24), M['legno'], .02, under=True)
    for i, c in enumerate(('blue', 'red', 'oro', 'verde', 'white')):
        lathe([(.10, 0), (.12, .08), (.10, .20), (.07, .24), (0, .22)], (x0 + 2.2 + i * .35, y + .12, .86), M['terra_l'], G, 8)
        lathe([(.072, .235), (0, .27)], (x0 + 2.2 + i * .35, y + .12, .86), M[c], G, 8)
    rome.cbox((x0, y - .1), (x1, y + 3))


def forno(M, F, x, y):
    """平たいパンの、小さな売り場。しまの日よけ"""
    L = K.Lump()
    L.box((x - .85, y - .30, 0), (x + .85, y + .30, .80), M['legno']); L.box((x - .92, y - .38, .80), (x + .92, y + .34, .87), M['plank'])
    L.box((x - .72, y - .31, .14), (x + .72, y - .305, .66), M['verde'])
    for s in (-1, 1):
        L.box((x + s * .86 - .03, y + .24, .87), (x + s * .86 + .03, y + .30, 2.05), M['legno'])
    L.done('forno')
    K.tenda(M, G, x - 1.0, x + 1.0, y - .50, y + .30, 1.86, 2.10, 'white', 'velluto', n=8)
    for i, (dx, m) in enumerate(((-.56, 'fritto'), (0, 'fritto'), (.56, 'fritto'))):
        K.slab((x + dx - .24, y - .30, .87), (x + dx + .24, y + .20, .93), M[m], .03)
        if i:
            K.slab((x + dx - .22, y - .29, .93), (x + dx + .22, y + .18, .95), M['polpo' if i == 1 else 'verde'], .01); K.slab((x + dx - .24, y - .30, .95), (x + dx + .24, y + .20, 1.01), M[m], .03)
        else:
            for k in range(6):
                sphere((x + dx - .15 + .15 * (k % 3), y - .15 + .2 * (k // 3), .935), .03, M['pasta'], G, 6, 3, (1, 1, .4))
    rome.cbox((x - .95, y - .4), (x + .95, y + .4))
    rome.point('schiacciata', x, y)


def build(M, F, C):
    K.begin(M, G)
    M['velluto2'] = bl.material('fi_parete', '#A85A4C', '#94493E', 1.2, stain=.3, grain=.05)
    galleria(M, F, C)
    forno(M, F, 18.75, 4.55)
    rome.point('colonne', 29.5, 5.0)
    bottega(M, F, C)
    for i in (1, 2, 3):
        kit.chess_table(*P.VENUES[f'quadro{i}']['at'], M, G, seats=('stool', None))
    kit.chess_table(*P.VENUES['bottega']['at'], M, G, top='plank', legs='iron', seats=('stool', 'drum'))


def far(pan, M, layer):
    plan.load('orizzonte').giorno(pan, M)
