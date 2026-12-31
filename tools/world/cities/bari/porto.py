"""夕方の古い港と、そこへぬける屋根の下の通り。北は、日のしずむ海。舟、網、たる。"""
import math
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade
from mathutils import Matrix, Vector

K = plan.load('comune')
G = 'porto'
SEA = plan.load('plan').SEA
Y = 7.0
X0, X1 = 40.4, 48.8                                # 屋根の下の通り
CAMS = {'p_wide': ((58, -13, 5.0), (58, 8, 1.4), 52, 0)}


def arco(M, F, C):
    """屋根の下の通り。南はあいていて、カメラが横から見る。北は窓のない壁"""
    A = plan.load('plan').ARCO
    zt, h, ys, yn = A['z'], A['h'], A['ys'], A['yn']
    N = Wall((X0, yn, 0), (0, -1, 0))
    L = X1 - X0
    N.quad((0, L), (0, zt), 0, M['calce2'], G)
    N.box((0, L), (0, .5), (0, .05), M['zoc'], G)
    n = 4
    for i in range(n + 1):                             # 天井をささえるアーチの骨。北の壁の付け柱から、南のはりへ
        x = X0 + .22 + (L - .44) * i / n
        box((x - .2, yn - .26, 0), (x + .2, yn, zt - 1.12), M['pietra'], G, bevel=.02)
        P = [(x, yn - .13 - (yn - .13 - ys) * t, zt - 1.12 + 1.0 * math.sin(math.pi * min(1, t * 1.6) / 2)) for t in np.linspace(0, 1, 9)]
        v, f = [], []
        for _, y, z in P:
            v += [(x - .2, y, z), (x + .2, y, z), (x + .2, y, zt), (x - .2, y, zt)]
        for k in range(8):
            a, b = k * 4, k * 4 + 4
            f += [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1), (a + 3, a, b, b + 3)]
        mesh('costola', v, f, M['pietra'], G)
    mesh('soffitto', [(X0, ys, zt), (X1, ys, zt), (X1, yn, zt), (X0, yn, zt)], [(3, 2, 1, 0)], M['calce2'], G)
    S = Wall((X0, ys, 0), (0, -1, 0))                  # 通りの上の家。南の面
    S.quad((0, L), (zt - .12, zt + .16), .04, M['pietra'], G)
    wins = [K.finestra(S, u, 4.5, .75, 1.15, M, G, k=i, mat='verde') for i, u in enumerate((1.6, 4.2, 6.8))]
    facade(S, L, h, wins, M['calce'], G, base=zt)
    K.wslab(S, (-.04, L + .04), (h - .02, h + .14), (-.3, .09), M['chianca'], .03, under=True)
    E = Wall((X1, ys, 0), (1, 0, 0))                   # 港へ向く東の面。u は北へ
    q = yn - ys                                           # q より南が、通りの口
    D = Wall((X1, ys + q, 0), (1, 0, 0))
    K.casa(M, G, (X1, ys + q), (1, 0), 7.2 - yn, h, [K.finestra(D, 1.75, 1.1, .75, 1.1, M, G, k=1), K.finestra(D, 1.75, 3.55, .75, 1.15, M, G, k=2)], 'calce')
    K.portico(M, G, E, 0, q, zt, h, [K.finestra(E, u, 4.45, .75, 1.05, M, G, k=k) for k, u in ((0, 1.75), (2, 4.75))], jamb=q)
    rome.lantern(N, 2.1, 2.45, M, G); rome.lantern(N, 6.3, 2.45, M, G)
    for u in (2.1, 6.3):
        lathe([(.040, -.12), (.070, .04)], N.p(u, 2.35, .34), M['glow'], G, 6, smooth=False)
        kit.lamp_light((X0 + u, yn - .55, 2.25), 26)
    rome.cbox((X0, yn), (X1, yn + 6))
    L_ = K.Lump()
    K.cassa(M, L_, 42.0, yn - .33, yaw=.1); K.cassa(M, L_, 42.05, yn - .31, z=.27, yaw=-.12)
    L_.done('casse'); rome.cbox((41.6, yn - .55), (42.4, yn))
    K.botte(M, G, 46.9, yn - .35)


def molo(M, F, C):
    """岸のふち。もやいの杭、舟、網とたる"""
    K.lungo(lambda a, b: (K.slab((a, Y - .55, -.02), (b, Y + .03, .10), M['chianca'], .04), box((a, Y, -1.2), (b, Y + .02, .02), M['pietra'], G, skip='-z -y')), X1, 92, 4.8)
    rome.cbox((X1, Y - .5), (92, Y + 1))
    for x in (51.4, 57.0, 62.4, 67.2):
        K.bitta(M, G, x, Y - .78)
    boats = ((53.6, 8.35, .06, 'rosso', 'white', 3.7), (58.8, 8.65, 3.05, 'blu', 'white', 3.5), (64.6, 8.45, .10, 'azzurro', 'rosso', 3.4), (68.7, 9.4, 2.9, 'white', 'blu', 3.4),
             (50.9, 10.9, .2, 'azzurro', 'white', 3.2), (56.0, 12.6, -.15, 'white', 'rosso', 3.2), (62.0, 13.5, .3, 'rosso', 'white', 3.1), (70.0, 17, .1, 'blu', 'white', 3.2), (47.5, 16.5, 0, 'white', 'azzurro', 3.2))
    for x, y, yaw, a, b, s in boats:
        with K.put((x, y, SEA + .02), yaw, 1.12):
            K.rowboat(M, a, b, s, .66)
    for (x, y), (a, b) in (((51.4, Y - .78), (52.1, 8.25)), ((57.0, Y - .78), (57.5, 8.5)), ((62.4, Y - .78), (63.1, 8.4)), ((67.2, Y - .78), (67.5, 9.3))):
        tube([(x, y, .30), ((x + a) / 2, (y + b) / 2, .06), (a, b, .12)], .022, M['straw'], G, 5)
    # 舟の上の網とタコつぼ
    K.rete(M, G, 53.3, 8.35, .42, .30, seed=2, collide=False)
    # 岸の荷
    K.rete(M, G, 50.6, 5.35, .62, .40, seed=4); K.rete(M, G, 51.6, 5.75, .50, .34, seed=5, mat='rete2')
    K.botte(M, G, 49.6, 4.7); K.botte(M, G, 49.55, 5.45); K.botte(M, G, 49.65, 5.07, z=.78, collide=False)
    L = K.Lump()
    r = np.random.default_rng(8)
    for x, y, z, yaw, fill in ((59.9, 5.72, 0, .06, 'argento'), (60.65, 5.76, 0, -.05, 'argento'), (60.25, 5.76, .27, .10, 'ghiaccio')):
        T = K.cassa(M, L, x, y, z=z, yaw=yaw, fill='ghiaccio')
        for i in range(4):
            K.pesce(M, L, T, -.20 + .13 * i, 0, .20, .13, 1.5 + r.normal(0, .15), 'argento' if i % 2 else 'blue')
    for x, y, z, yaw in ((68.9, 4.9, 0, .2), (69.6, 5.1, 0, -.1), (69.2, 5.0, .27, .05)):
        K.cassa(M, L, x, y, z=z, yaw=yaw)
    L.done('casse'); rome.cbox((59.5, 5.45), (61.1, 6.0)); rome.cbox((68.4, 4.6), (70.1, 5.5))
    for i, (x, y) in enumerate(((66.2, 5.75), (66.6, 5.9), (66.35, 5.45), (66.85, 5.5))):      # タコつぼ
        lathe([(.10, 0), (.16, .10), (.165, .22), (.11, .33), (.13, .37), (.10, .36), (.08, .30), (0, .28)], (x, y, 0), M['terra_l'], G, 10)
    rome.ccyl((66.5, 5.7), .5)
    for x in (52.6, 61.6, 66.0 + 1.6):
        K.lampione(M, G, x, 5.95, h=3.2, lit=True)
        kit.lamp_light((x, 5.6, 2.95), 55)
    kit.bunting(C, (52.6, 5.95, 2.95), (61.6, 5.95, 2.95), sag=.55, n=20)
    kit.bunting(C, (61.6, 5.95, 2.95), (67.6, 5.95, 2.95), sag=.40, n=14, start=2)
    K.tavolo_botte(M, G, 54.6, 3.4, seats=('stool', None))
    kit.chess_table(64.4, 2.6, M, G)
    rome.point('barche', 51.8, 6.0); rome.point('castello', 58.6, 6.0)


def capanno(M, F, C):
    """東のはしの、白い網小屋"""
    x, y, w, h = 70.4, 5.6, 4.6, 3.7
    O = Wall((x, y, 0), (-1, 0, 0))                    # 西の面。u は南へ
    K.casa(M, G, (x, y), (-1, 0), 5.6, h, [K.finestra(O, 1.2, 1.1, .75, 1.0, M, G, k=1), K.porta(O, 3.4, 1.2, 2.0, M, G, 'blu', arch=.3)], 'calce')
    S = Wall((x, 0.0, 0), (0, -1, 0))
    K.casa(M, G, (x, 0.0), (0, -1), w, h, [K.finestra(S, 1.4, 1.1, .8, 1.0, M, G, k=0, mat='blu')], 'calce')
    rome.cbox((x, 0), (x + w, y))
    K.rete(M, G, 69.7, .55, .45, .32, seed=9, mat='rete2')
    K.botte(M, G, 69.9, 4.0)


def build(M, F, C):
    K.begin(M, G)
    arco(M, F, C)
    molo(M, F, C)
    capanno(M, F, C)
    K.sea(M, G, X1, 92, Y + .01, SEA, 58)


def far(pan, M, layer):
    plan.load('orizzonte').tramonto(pan, M)
