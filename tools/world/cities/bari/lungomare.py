"""白い海岸通り。北いっぱいに昼の海。西に小さな駅、まん中で手すりが切れて、石の段が海へおりる（ここでリフティング）。"""
import math
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, mesh, coppi
from mathutils import Matrix, Vector

K = plan.load('comune')
G = 'lungomare'
SEA = plan.load('plan').SEA
Y = 6.0                                            # 岸のふち
GAP = (-1.0, 5.0)                                  # 手すりの切れ目。石の段が海へおりる
CAMS = {'l_wide': ((0, -13, 5.0), (0, 8, 1.4), 52, 0)}


def stazione(M, F, C):
    """西のはしの、小さな海べの駅"""
    x0, x1, y = -20.4, -13.6, 3.7
    w, h = x1 - x0, 4.7
    W = Wall((x0, y, 0), (0, -1, 0))
    d = K.porta(W, 5.35, 1.15, 2.05, M, G, 'azzurro', arch=.42)
    win = [K.finestra(W, u, .95, .72, 1.15, M, G, k=i) for i, u in enumerate((3.6,))]
    big = [dict(u0=.7, u1=2.4, v0=0, v1=2.3, arch=.6, depth=.35)]
    W.quad((.7, 2.4), (0, 2.3), -.34, M['buio'], G)
    top = [K.finestra(W, u, 3.0, .62, .95, M, G, k=i + 1, open_=None) for i, u in enumerate((1.55, 5.35))]
    K.casa(M, G, (x0, y), (0, -1), w, h, [d, *win, *big, *top], 'calce2')
    rome.picture(W, 3.55, 2.78, 2.2, .52, M['i_stazione'], G, .05, frame=M['azzurro'])
    # 時計
    o = lathe([(.30, 0), (.30, .08), (.25, .10), (0, .09)], (0, 0, 0), M['iron'], G, 16)
    f = lathe([(.25, .101), (0, .102)], (0, 0, 0), M['white'], G, 16)
    for q in (o, f):
        q.matrix_world = Matrix.Translation(W.p(3.55, 3.78, 0)) @ Vector((0, -1, 0)).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    W.box((3.535, 3.565), (3.78, 3.96), (.105, .12), M['black'], G); W.box((3.55, 3.68), (3.765, 3.795), (.105, .12), M['black'], G)
    E = Wall((x1, y, 0), (1, 0, 0))                    # 海へ向く東の面
    K.casa(M, G, (x1, y), (1, 0), 2.6, h, [K.finestra(E, 1.3, 1.0, .8, 1.2, M, G, k=2), K.finestra(E, 1.3, 3.0, .7, .95, M, G, k=0)], 'calce2')
    K.tenda(M, G, x0 + 4.4, x0 + 6.6, y - .95, y - .02, 2.45, 2.80, b='azzurro', n=8)
    rome.cbox((x0, y), (x1, y + 2.6))
    K.vaso(M, F, x1 - .75, y - .30, 'geranium', seed=1)
    K.vaso(M, F, x1 + .30, y - .05, ('boug_a', 'boug_b'), r=.26, h=.42, n=12, s=.50, up=.28)
    K.bench(M, -17.0, 3.0)
    rome.point('stazione', x0 + 5.35, y - .6)


def riva(M, F, C):
    """手すり、街灯、海へおりる段"""
    K.balaustra(M, G, x1=GAP[0] - .1, x0=-13.55, y=Y - .16)
    K.balaustra(M, G, x0=GAP[1] + .1, x1=12.6, y=Y - .16)
    for i in range(3):                                 # 段。いちばん下は、水の中
        K.slab((GAP[0] - .1, Y + i * .55 - .02, -.9), (GAP[1] + .1, Y + (i + 1) * .55, -.012 - .15 * i), M['chianca'], .03)
    for s, x in ((-1, GAP[0] - .1), (1, GAP[1] + .1)):  # 段の両わきの石
        K.slab((x - .30 if s < 0 else x, Y - .1, -.9), (x if s < 0 else x + .30, Y + 2.0, .16), M['chianca'], .05)
    box((-36, Y - .02, -.9), (GAP[0] - .1, Y + .02, -.01), M['zoc'], G, skip='-y -z')
    box((GAP[1] + .1, Y - .02, -.9), (12.6, Y + .02, -.01), M['zoc'], G, skip='-y -z')
    for x in (-11.0, -6.2, -1.75, 5.75, 10.3):
        K.lampione(M, G, x, Y - .62)
    r = np.random.default_rng(3)
    L = K.Lump()
    for x0, x1 in ((-13, -1.6), (5.6, 12.2)):           # 岸をまもる、白い大きな石
        x = x0
        while x < x1:
            s = r.uniform(.45, .8)
            T = Matrix.Translation((x + s, Y + .75 + r.uniform(0, .5), SEA + r.uniform(-.12, .10))) @ Matrix.Rotation(r.uniform(0, 3), 4, 'Z') @ Matrix.Rotation(r.uniform(-.35, .35), 4, 'X') @ Matrix.Rotation(r.uniform(-.3, .3), 4, 'Y')
            L.box((-s, -s * .7, -s * .5), (s, s * .7, s * .45), M['chianca'] if r.uniform() < .6 else M['calce'], T=T, skip='-z')
            x += s * 1.9
    L.done('scogli')
    kit.bunting(C, (-11.0, Y - .62, 3.1), (-6.2, Y - .62, 3.1), sag=.30, n=12)
    kit.bunting(C, (-6.2, Y - .62, 3.1), (-1.75, Y - .62, 3.1), sag=.30, n=11, start=1)
    kit.bunting(C, (5.75, Y - .62, 3.1), (10.3, Y - .62, 3.1), sag=.30, n=11, start=2)
    K.bench(M, -8.6, 4.75, 0.0); rome.cbox((-9.4, 4.5), (-7.8, 5.1))
    K.bench(M, 8.1, 4.75, 0.0); rome.cbox((7.3, 4.5), (8.9, 5.1))
    for x, c in ((-4.0, 'lavender'), (7.0 - .1, 'geranium'), (-12.4, 'olive_a')):
        K.vaso(M, F, x, Y - .75, c, r=.27, h=.44, n=11, s=.50, up=.24)
    rome.point('ringhiera', -4.9, Y - .5)
    rome.point('cala', 2.0, 1.2)


def barche(M):
    """つり人の小舟（ルカのチームの赤もまじる）"""
    for x, y, yaw, a, b, s in ((-6.4, 10.2, .25, 'blu', 'white', 3.1), (8.6, 11.8, 2.75, 'white', 'azzurro', 3.3), (-13.5, 15.5, -.3, 'rosso', 'white', 3.1), (17.5, 21, .2, 'azzurro', 'white', 3.2), (-1.0, 24, .15, 'white', 'rosso', 3.2)):
        with K.put((x, y, SEA), yaw):
            K.rowboat(M, a, b, s)


def build(M, F, C):
    K.begin(M, G)
    stazione(M, F, C)
    riva(M, F, C)
    barche(M)
    K.sea(M, G, -36, 12.6, Y + .02, SEA, 0, xmax=22)


def far(pan, M, layer):
    plan.load('orizzonte').giorno(pan, M)
