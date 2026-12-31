"""古い市門から、夕日の丘へ。暗い門をぬけると夕方で、糸杉の坂、広い石段、街を見わたす広場。"""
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
G = 'colle'
A = P.PORTA
CAMS = {'c_wide': ((58, -14, 7.0), (60, 8, 2.4), 56, 0), 'c_top': ((60, -2, 9.0), (60, 16, 3), 56, 0)}


def porta(M, F, C):
    """屋根のある市門。南はあいていて、カメラが横から見る。北は窓のない壁"""
    x0, x1, ys, yn, zt, h = A['x0'], A['x1'], A['ys'], A['yn'], A['z'], A['h']
    L = x1 - x0
    N = Wall((x0, yn, 0), (0, -1, 0))
    N.quad((0, L), (0, zt), 0, M['bugna'], G)
    n = 3
    for i in range(n + 1):                         # アーチの骨
        x = x0 + .26 + (L - .52) * i / n
        box((x - (.26 if i == 0 else .24), yn - .28, 0), (x + (.26 if i == n else .24), yn, zt - 1.12), M['forte'], G)
        Q = [(yn - .14 - (yn - .14 - ys) * t, zt - 1.12 + 1.0 * math.sin(math.pi * min(1, t * 1.6) / 2)) for t in np.linspace(0, 1, 9)]
        v, f = [], []
        for y, z in Q:
            v += [(x - .24, y, z), (x + .24, y, z), (x + .24, y, zt), (x - .24, y, zt)]
        for k in range(8):
            a, b = k * 4, k * 4 + 4
            f += [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1), (a + 3, a, b, b + 3)]
        mesh('costola', v, f, M['forte'], G)
    mesh('soffitto', [(x0, ys, zt), (x1, ys, zt), (x1, yn, zt), (x0, yn, zt)], [(3, 2, 1, 0)], M['bugna'], G)
    S = Wall((x0, ys, 0), (0, -1, 0))              # 門の上の塔。南の面
    S.quad((0, L), (zt - .12, zt + .16), .04, M['chianca'], G)
    wins = [dict(u0=u - .4, u1=u + .4, v0=5.2, v1=6.6, arch=.4, depth=.5) for u in (1.7, L / 2, L - 1.7)]
    facade(S, L, h, wins, M['forte'], G, base=zt)
    for q in wins:
        S.quad((q['u0'], q['u1']), (q['v0'], q['v1']), -.48, M['buio'], G)
    for x, sg in ((x0, -1), (x1, 1)):              # 東西の口
        E = Wall((x, ys if sg > 0 else yn, 0), (sg, 0, 0))
        q = yn - ys
        facade(E, q, h, [dict(u0=.0, u1=q - .02 if sg > 0 else q, v0=0, v1=zt, sill=False, depth=.3)] if False else [], M['forte'], G, base=zt)
        E.box((0, q), (zt, zt + .22), (-.04, .06), M['chianca'], G)
        D = Wall((x, yn if sg > 0 else 7.2, 0), (sg, 0, 0))
        facade(D, 7.2 - yn, h, [], M['forte'], G)
        for a, b in ((ys, 7.2),):                  # 塔の上の歯
            for y in np.arange(a + .4, b, 1.15):
                box((x - .30, y - .32, h), (x + .30, y + .32, h + .75), M['forte'], G, skip='-z')
    for x in np.arange(x0 + 1.1, x1 - .6, 1.15):
        box((x - .32, ys, h), (x + .32, ys + .5, h + .75), M['forte'], G, skip='-z')
    for u in (1.9, L - 1.9):
        rome.lantern(N, u, 2.45, M, G)
        lathe([(.040, -.12), (.070, .04)], N.p(u, 2.35, .34), M['glow'], G, 6, smooth=False)
        kit.lamp_light((x0 + u, yn - .55, 2.25), 28)
    rome.cbox((x0, yn), (x1, yn + 6))


def muro(M, x0, x1, y, giu, su_, mat='forte', cap=True):
    """段々の庭の石垣。giu(x) から上は su_ まで"""
    def pezzo(a, b):
        mesh('muro', [(a, y, giu(a) - .05), (b, y, giu(b) - .05), (b, y, su_), (a, y, su_)], [(0, 1, 2, 3)], M[mat], G)
        if cap:
            K.slab((a, y - .10, su_), (b, y + .3, su_ + .14), M['chianca'], .03, under=True)
    K.lungo(pezzo, x0, x1, 3.0)


def salita(M, F, C):
    """糸杉とばらの坂。北は、丘をささえる石垣"""
    top = P.COLLE if K.SU else 1.6
    muro(M, 46.2, 57.4, 8.58, lambda x: K.alto(x), top + .16)
    muro(M, 62.6, 74.0, 8.58, lambda x: K.alto(65), top + .16)
    # 道の北の、低い石垣と、その上の庭
    def basso(a, b):
        mesh('ciglio', [(a, 3.0, K.alto(a) - .05), (b, 3.0, K.alto(b) - .05), (b, 3.0, K.alto(b) + .42), (a, 3.0, K.alto(a) + .42)], [(0, 1, 2, 3)], M['forte'], G)
        mesh('ciglio', [(a, 3.0, K.alto(a) + .42), (b, 3.0, K.alto(b) + .42), (b, 3.3, K.alto(b) + .42), (a, 3.3, K.alto(a) + .42)], [(0, 1, 2, 3)], M['chianca'], G)
    K.lungo(basso, 46.8, 57.0, 1.7)
    K.lungo(basso, 63.0, 72.0, 3.0)
    rome.cbox((46.4, 2.9), (57.2, 8.8)); rome.cbox((62.8, 2.9), (74, 8.8))
    # 広場の南のはしに立つと、カメラはこの庭の上（高さ 6.3 m）まで下がる。そこ（x 51.5〜69）の木は、低く
    for i, (x, y, h, r) in enumerate(((48.2, 5.6, 6.4, .66), (50.3, 5.2, 7.0, .66), (52.9, 5.8, 2.7, .52), (55.3, 5.4, 2.9, .52), (65.2, 5.4, 2.7, .52), (67.8, 5.8, 2.6, .52), (71.4, 5.4, 7.0, .66), (73.4, 5.9, 6.2, .66))):
        with K.su(K.alto(x, y), F, C):
            kit.cypress(F, x, y, M, G, h=h, r=r, seed=i + 3, cards=56 if h > 4 else 34, collide=False)


def gradini(M, F, C):
    """広い石段の、両わきの石の手すり"""
    if K.SU:
        kit.steps(M, G, 'marble')
        box((57.4, 8.52, P.COLLE - .30), (62.6, 8.66, P.COLLE + .012), M['marble'], G, skip='-z')     # いちばん上の段
    n = 5
    for x in (57.2, 62.8):
        for i in range(n):
            a, b = 2.8 + 5.8 * i / n, 2.8 + 5.8 * (i + 1) / n
            z = K.alto(60, (a + b) / 2)
            box((x - .2, a, z - 1.6), (x + .2, b, z + .55), M['forte'], G, skip='-z +z')
            K.slab((x - .27, a, z + .55), (x + .27, b, z + .68), M['chianca'], .03, under=True)
        with K.su(K.alto(60, 2.8), F, C):
            box((x - .36, 2.3, 0), (x + .36, 3.0, 1.05), M['forte'], G); K.slab((x - .44, 2.22, 1.05), (x + .44, 3.08, 1.20), M['chianca'], .04, under=True)
            K.vaso(M, F, x, 2.65, z=1.20, seed=int(x), collide=False)
        rome.cbox((x - .3, 2.3), (x + .3, 8.8))


def piazzale(M, F, C):
    """丘の上。犬の「ダビデ」、長い石の手すり、街灯"""
    x0, x1, y = 47.0, 74.0, 19.4
    K.lungo(lambda a, b: kit_balaustra(M, a, b, y), x0, x1, 4.5)
    rome.cbox((x0, y - .3), (x1, y + 2))
    for bx in (48.4, 71.6):                         # 東西のはし
        for i in range(3):
            a, b = 9.2 + 3.4 * i, 9.2 + 3.4 * (i + 1)
            bl.balustrade((bx, a), (bx, b), 0, M['calce2'], G, 9, h=.5, seg=6)
            box((bx - .24, a - .2, 0), (bx + .24, a + .2, .88), M['calce2'], G, bevel=.03)
    x, y = 63.6, 17.4
    K.R.slab((x - 1.05, y - 1.05, 0), (x + 1.05, y + 1.05, .22), M['chianca'], .04)
    box((x - .62, y - .62, .22), (x + .62, y + .62, 1.75), M['marble'], G, bevel=.03)
    K.R.slab((x - .74, y - .74, 1.75), (x + .74, y + .74, 1.93), M['marble'], .04, under=True)
    kit.dog_statue((x, y, 1.93), 0, 2.7, M, G, 'bronzo', who='frank', clip='idle', tris=2200, wings=False)
    rome.cbox((x - 1.05, y - 1.05), (x + 1.05, y + 1.05))
    rome.point('david', x, y - 1.0)
    rome.point('veduta', 56.2, 18.2)
    for lx in (53.6, 68.4):
        K.lampione(M, G, lx, 18.6, lit=True); kit.lamp_light((lx, 18.2, 2.7), 50)


def kit_balaustra(M, a, b, y):
    bl.balustrade((a, y), (b, y), 0, M['calce2'], G, 11, h=.5, seg=6)
    box((a - .2, y - .24, 0), (a + .2, y + .24, .88), M['calce2'], G, bevel=.03)


def build(M, F, C):
    K.begin(M, G)
    porta(M, F, C)
    salita(M, F, C)
    gradini(M, F, C)
    with K.su(P.COLLE, F, C):
        piazzale(M, F, C)


def far(pan, M, layer):
    plan.load('orizzonte').tramonto(pan, M)
