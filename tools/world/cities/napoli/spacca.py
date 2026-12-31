"""駅前の小さな広場と、北へまっすぐのびる下町の一本道（スパッカナポリ）。道の先に、馬の広場の丸屋根が見える。"""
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
G = 'spacca'
Y = P.FACC
X, Y0, Y1 = P.VIA['x'], P.VIA['y0'], P.VIA['y1']
CAMS = {'s_wide': ((0, -12, 5.5), (0, 9, 3.2), 56, 0)}


def stazione(M, F, C):
    x0, x1, h = -17.2, -10.2, 5.4
    W = Wall((x0, Y, 0), (0, -1, 0))
    arc = dict(u0=1.0, u1=2.9, v0=0, v1=2.9, arch=.95, depth=.5, sill=False)
    W.quad((1.0, 2.9), (0, 2.9), -.49, M['buio'], G)
    d = K.porta(W, 5.5, 1.3, 2.3, M, G, 'verde', arch=.5)
    K.casa(M, G, (x0, Y), (0, -1), x1 - x0, h, [arc, d, *K.piani(W, (2.0, 5.5), (3.55,), M, G, hs=(1.0,))], 'crema_n')
    rome.picture(W, 3.95, 2.62, 2.3, .54, M['i_stazione'], G, .05, frame=M['verde'])
    rome.cbox((x0, Y), (x1, Y + 3))
    rome.point('stazione', x0 + 5.5, Y - .7)
    K.vaso(M, F, x0 + 6.6, Y - .4, 'olive_a', r=.26, h=.42, n=11, s=.5, up=.26, seed=3)
    K.bench(M, -13.9, Y - .55)


def pizzeria(M, F, C):
    """火のもえる窯の口と、焼きたてをならべた窓"""
    x0, x1, h = -10.2, -X, 11.4
    L = x1 - x0
    W = Wall((x0, Y, 0), (0, -1, 0))
    door = K.porta(W, 2.85, 1.05, 2.2, M, G, 'door2', arch=0)
    ban = dict(u0=3.95, u1=5.75, v0=.95, v1=2.15, depth=.5)                 # ピザをならべた窓
    W.quad((3.95, 5.75), (.95, 2.15), -.49, M['door2'], G)
    K.casa(M, G, (x0, Y), (0, -1), L, h, [door, ban, *K.piani(W, (1.45, 4.6), (3.75, 6.5, 8.55), M, G, F, balc=((0, 0), (0, 1), (1, 1)), seed=3, hs=(1.5, 1.2, .95))], 'rosso_n')
    # 窯。白いタイルのまるい山が、壁からつき出している
    ox, oy = x0 + 1.15, Y - .05
    box((ox - .92, oy - .72, 0), (ox + .92, oy + .06, .80), M['piperno'], G, bevel=.03, skip='-z')
    v, f = [], []
    n, m = 14, 6
    for j in range(m + 1):
        t = j / m * math.pi / 2
        for i in range(n + 1):
            a = math.pi + math.pi * i / n
            r = .88 * math.cos(t) ** .7
            v.append((ox + math.cos(a) * r, oy + math.sin(a) * r * .80, .80 + 1.12 * math.sin(t) ** .9))
    f = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(m) for i in range(n)]
    mesh('cupola_forno', v, f, M['maiolica'], G, smooth=True)
    D = Wall((ox - .60, oy - .74, 0), (0, -1, 0))                             # 窯の口
    facade(D, 1.2, .98, [dict(u0=.24, u1=.96, v0=.10, v1=.72, arch=.34, depth=.36)], M['brick'], G, base=.0)
    for o in bl.GROUPS[G][-1:]:
        o.matrix_world = Matrix.Translation((0, 0, .80)) @ o.matrix_world
    box((ox - .60, oy - .73, 1.76), (ox + .60, oy - .30, 1.80), M['brick'], G)
    for s in (-.60, .58):
        box((ox + s, oy - .73, .80), (ox + s + .02, oy - .2, 1.78), M['brick'], G)
    box((ox - .36, oy - .39, .90), (ox + .36, oy - .37, 1.52), M['flame'], G)
    box((ox - .5, oy - 1.0, .82), (ox + .5, oy - .70, .88), M['piperno'], G, bevel=.02)
    kit.lamp_light((ox, oy - .95, 1.25), 26, size=.2)
    K.pizza(M, G, ox - .08, oy - .90, .885, .15, 5)
    rome.cbox((ox - .95, oy - .85), (ox + .95, Y))
    rome.point('fuoco', ox, oy - .60, .40)
    # えんとつの筒
    lathe([(.16, 1.8), (.16, 3.4), (.22, 3.42), (.22, 3.52), (0, 3.6)], (ox, Y - .28, 0), M['iron'], G, 10)
    # 台
    L_ = K.Lump()
    L_.box((x0 + 3.85, Y - .42, .84), (x0 + 5.85, Y + .3, .92), M['chianca'])
    L_.done('banco')
    for i in range(4):
        K.pizza(M, G, x0 + 4.18 + i * .45, Y - .20, .925, .185, i)
    K.tenda(M, G, x0 + 3.75, x0 + 5.95, Y - .95, Y - .02, 2.32, 2.72, b='verde', a='white', n=9)
    rome.picture(W, 2.9, 2.62, 1.9, .46, K.insegna('PIZZERIA', '#B8321F', '#FFF3D8', 300, 72), G, .05, frame=M['oro'])
    rome.point('margherita', x0 + 4.85, Y - .5)
    # まきの山
    r = np.random.default_rng(2)
    for i in range(9):
        q = lathe([(0, 0), (.075, 0), (.075, .62), (0, .62)], (0, 0, 0), M['wood' if i % 3 else 'wood_d'], G, 7)
        q.matrix_world = Matrix.Translation((x0 + .02 + (i % 3) * .155 + (i // 3 % 2) * .07, Y - .12 - .02, .08 + (i // 3) * .135)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    rome.cbox((x0, Y), (x1, Y + 1))


def cortile(M, F, C):
    """大きな門の奥に、階段の見える中庭"""
    x0, x1, h = X, 11.2, 10.6
    W = Wall((x0, Y, 0), (0, -1, 0))
    L, a, b = x1 - x0, 1.3, 6.1
    arc = dict(u0=a, u1=b, v0=0, v1=4.7, arch=1.9, depth=.55, sill=False)
    K.casa(M, G, (x0, Y), (0, -1), L, h, [arc, *K.piani(W, (1.5, 3.7, 5.9), (5.55, 7.75), M, G, F, balc=((0, 1),), seed=9, hs=(1.3, 1.0))], 'giallo_n')
    # 門のふち石
    pi, po = bl.arch_pts(a, b, 2.8, 1.9, 14), bl.arch_pts(a - .34, b + .34, 2.8, 2.24, 14)
    v, f = [], []
    for q, r in zip(pi, po):
        v += [W.p(*q, .12), W.p(*r, .12), W.p(*r, 0), W.p(*q, -.02)]
    for i in range(14):
        c, d = i * 4, i * 4 + 4
        f += [(c, c + 1, d + 1, d), (c + 1, c + 2, d + 2, d + 1), (c + 3, c, d, d + 3)]
    mesh('arco', v, f, M['piperno'], G)
    for u in (a - .34, b):
        for i in range(5):                                # 大きな石をつんだ柱
            W.box((u - (.06 if i % 2 else 0), u + .34 + (.06 if i % 2 else 0)), (i * .56, i * .56 + .52), (-.02, .13), M['piperno'], G, bevel=.03)
    W.box(((a + b) / 2 - .2, (a + b) / 2 + .2), (4.6, 5.15), (0, .22), M['piperno'], G, bevel=.03)
    # 中庭
    y2 = 15.2
    O, E = Wall((x0 + .35, Y + .55, 0), (1, 0, 0)), Wall((x1 - .35, y2, 0), (-1, 0, 0))
    d = y2 - Y - .55
    for Q in (O, E):
        facade(Q, d, 9.5, [K.finestra(Q, d * .55, 3.3, .8, 1.3, M, G, k=1, mat='verde'), K.finestra(Q, d * .55, .95, .8, 1.2, M, G, k=2, mat='verde')], M['crema_n'], G)
    # 奥は、アーチごしに階段が左右へのぼる（ナポリの昔の家の、羽を広げた階段）
    xa, w = x0 + .35, L - .70
    S = Wall((xa, y2, 0), (0, -1, 0))
    cw = w / 3
    op = []
    for j, (v0, vh) in enumerate(((0, 2.35), (2.85, 2.15), (5.5, 2.0))):
        for i in range(3):
            op.append(dict(u0=i * cw + .22, u1=(i + 1) * cw - .22, v0=v0, v1=v0 + vh, arch=(cw - .44) / 2 * .8, depth=.45, sill=False))
    facade(S, w, 8.6, op, M['crema_n'], G)
    for v0 in (2.55, 5.2, 8.2):
        S.box((0, w), (v0, v0 + .16), (0, .12), M['piperno'], G, bevel=.02)
    T = Wall((xa, y2 + 2.0, 0), (0, -1, 0)); T.quad((0, w), (0, 8.6), 0, M['rosa_n'], G)
    L_ = K.Lump()
    for j in range(3):                                      # ななめの階段
        for s in (-1, 1):
            for i in range(9):
                t = i / 9
                u = w / 2 + s * (cw * .5 + t * cw * .95)
                z = j * 2.75 + t * 2.4
                L_.box((xa + min(u, u + s * cw * .115), y2 + .75, z), (xa + max(u, u + s * cw * .115), y2 + 1.7, z + .27), M['piperno'])
    L_.done('scala')
    K.stesa(C, (x0 + .5, 12.6, 5.9), (x1 - .5, 12.6, 6.0), seed=21)
    K.stesa(C, (x0 + .5, 11.0, 7.2), (x1 - .5, 11.0, 7.3), seed=22)
    for x, c, q in ((x0 + 1.15, ('orange_a', 'orange_b'), 1), (x1 - 1.05, ('orange_a', 'orange_b'), 2)):
        K.vaso(M, F, x, Y + 1.4, c, r=.34, h=.55, n=20, s=.62, up=.75, seed=q)
        tube([(x, Y + 1.4, .5), (x, Y + 1.4, 1.3)], .05, M['trunk'], G, 6)
    # 井戸
    lathe([(.62, 0), (.62, .10), (.52, .14), (.50, .70), (.60, .76), (.60, .88), (.42, .88), (.42, .30), (0, .30)], (7.4, 12.4, 0), M['piperno'], G, 14)
    rome.cbox((x0, Y), (x0 + a, Y + 1)); rome.cbox((x0 + b, Y), (x1, Y + 1)); rome.cbox((x0 + a, Y), (x0 + b, Y + 1))
    # うたの譜面台がわりの、古い木箱とマンドリン
    mandolino(M, 9.55, Y - .32, .0)
    W.box((6.13, 6.17), (1.62, 1.66), (.12, .20), M['iron'], G)
    K.corno(M, G, (x0 + 6.15, Y - .19, 1.63), .30, math.pi)                 # かくれた赤い角。門の柱のかげ
    rome.point('corno', x0 + 6.15, Y - .3)


def mandolino(M, x, y, z):
    o = lathe([(0, 0), (.13, .02), (.17, .10), (.15, .22), (.07, .32), (.035, .36), (0, .36)], (0, 0, 0), M['wood'], G, 12, sy=.62)
    n = box((-.022, -.02, .34), (.022, .02, .72), M['wood_d'], G); t = box((-.045, -.02, .72), (.045, .02, .86), M['wood_d'], G)
    d = lathe([(.045, 0), (0, .004)], (0, 0, 0), M['black'], G, 10)
    d.matrix_world = Matrix.Translation((0, -.108, .17)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    kit.place([o, n, t, d], (x, y, z + .02), .1)


def pasticceria(M, F, C):
    """貝の形のパイを焼く店"""
    x0, x1, h = 11.2, 18.6, 8.2
    W = Wall((x0, Y, 0), (0, -1, 0))
    vet = dict(u0=.45, u1=2.35, v0=.85, v1=2.25, depth=.6)
    W.quad((.45, 2.35), (.85, 2.25), -.59, M['glow'], G)
    door = K.porta(W, 3.35, 1.05, 2.25, M, G, 'azzurro', arch=0)
    K.casa(M, G, (x0, Y), (0, -1), x1 - x0, h, [vet, door, *K.piani(W, (1.4, 3.8, 6.0), (3.7, 6.2), M, G, F, balc=((0, 0), (0, 1)), seed=15, hs=(1.4, 1.1))], 'rosa_n')
    L_ = K.Lump()
    L_.box((x0 + .35, Y - .30, .76), (x0 + 2.45, Y + .55, .85), M['chianca'])
    for i, z in enumerate((.98, 1.36)):
        L_.box((x0 + .5, Y - .08 + i * .22, z - .03), (x0 + 2.3, Y + .20 + i * .22, z), M['white'])
        L_.box((x0 + .5, Y - .10 + i * .22, z - .06), (x0 + 2.3, Y - .08 + i * .22, z + .02), M['oro'])
    L_.done('vetrina')
    for i in range(5):
        sfogliatella(M, x0 + .72 + i * .34, Y + .05, .985)
        sfogliatella(M, x0 + .72 + i * .34, Y + .28, 1.365)
    K.tenda(M, G, x0 + .25, x0 + 2.6, Y - .9, Y - .02, 2.40, 2.76, b='azzurro', n=9)
    rome.picture(W, 1.9, 2.82, 2.6, .46, K.insegna('SFOGLIATELLE', '#FBF3DF', '#8A3B22', 380, 68), G, .05, frame=M['azzurro'])
    rome.point('sfoglia', x0 + 1.4, Y - .5)
    rome.cbox((x0, Y), (x1, Y + 1))
    K.vaso(M, F, x0 + 4.35, Y - .35, ('boug_a', 'boug_b'), r=.26, h=.42, n=13, s=.5, up=.30, seed=5)


def sfogliatella(M, x, y, z, s=.115):
    """何重にも重なった、貝の形"""
    v, f = [], []
    n = 7
    for j in range(5):
        k = 1 - j * .19
        b = len(v)
        for i in range(n):
            a = math.pi * i / (n - 1)
            v.append((x + math.cos(a) * s * k, y - math.sin(a) * s * .95 * k + s * .3, z + .012 + j * .017))
            v.append((x + math.cos(a) * s * k * .84, y - math.sin(a) * s * .78 * k + s * .3, z + .030 + j * .017))
        f += [(b + 2 * i, b + 2 * i + 1, b + 2 * i + 3, b + 2 * i + 2) for i in range(n - 1)]
        f.append(tuple(b + 2 * i + 1 for i in range(n)))
    mesh('sfogl', v, f, M['sfoglia'], G)


def via(M, F, C):
    """一本道の両がわ。西は東向き、東は西向きの壁"""
    ym = 14.6
    # 西
    W1 = Wall((-X, Y0, 0), (1, 0, 0)); L1 = ym - Y0
    K.casa(M, G, (-X, Y0), (1, 0), L1, 11.4, [K.porta(W1, 4.35, 1.1, 2.3, M, G, 'verde', arch=.5), K.finestra(W1, 1.4, 1.05, .85, 1.25, M, G, k=1, mat='verde'), *K.piani(W1, (1.4, 4.2), (3.95, 6.6, 8.6), M, G, F, balc=((0, 0), (0, 1), (1, 0)), seed=31, hs=(1.5, 1.2, .95))], 'rosso_n')
    W2 = Wall((-X, ym, 0), (1, 0, 0)); L2 = Y1 - ym
    K.casa(M, G, (-X, ym), (1, 0), L2, 11.0, [K.finestra(W2, 3.9, 1.05, .85, 1.25, M, G, k=2, mat='azzurro'), *K.piani(W2, (1.4, 3.9), (3.95, 6.55, 8.9), M, G, F, balc=((0, 1), (1, 0)), seed=41, mat='azzurro', hs=(1.5, 1.2, 1.1))], 'crema_n')
    # 東
    E1 = Wall((X, ym - .8, 0), (-1, 0, 0)); L3 = ym - .8 - Y0
    K.casa(M, G, (X, ym - .8), (-1, 0), L3, 10.6, [K.finestra(E1, 3.4, 1.05, .85, 1.25, M, G, k=0, mat='verde'), *K.piani(E1, (1.2, 3.5), (3.95, 6.6, 8.35), M, G, F, balc=((0, 0), (1, 1)), seed=51, hs=(1.5, 1.2, .8))], 'giallo_n')
    E2 = Wall((X, Y1, 0), (-1, 0, 0)); L4 = Y1 - ym + .8
    K.casa(M, G, (X, Y1), (-1, 0), L4, 11.8, [K.porta(E2, 1.5, 1.1, 2.3, M, G, 'door2', arch=.5), *K.piani(E2, (1.4, 4.6), (3.95, 6.6, 8.8), M, G, F, balc=((0, 1), (1, 0), (0, 0)), seed=61, hs=(1.5, 1.2, 1.0))], 'rosa_n')
    rome.cbox((-X - 1, Y0), (-X, Y1)); rome.cbox((X, Y0), (X + 1, Y1))
    # 頭の上の洗たく物と旗。奥の丸屋根が見えるように、奥ほど高くする
    for y, z, s in ((10.4, 8.8, 1), (13.0, 9.6, 3), (16.2, 10.1, 4), (18.6, 10.7, 6)):
        K.stesa(C, (-X + .05, y, z), (X - .05, y + .25, z + .1), seed=s, sag=.24)
    kit.bunting(C, (-X + .05, 14.4, 10.0), (X - .05, 14.5, 9.9), sag=.30, n=17, start=1)
    for W, u, v in ((W1, 2.8, 6.3), (E2, 3.0, 6.4)):
        K.bandiere(C, W, u, v)
    # 壁のほこらと花（道の角ごとにある、小さな祭だん）
    q = 5.05
    W1.box((q - .36, q + .02), (1.35, 2.30), (0, .16), M['piperno'], G, bevel=.03)
    cornetti(M, F, C)
    # バルコニーから下りたカゴ
    c = K.paniere(M, C, G, E2, 4.6, 1.15, 4.6, .70)
    K.corno(M, G, (c.x - .02, c.y - .20, c.z + .20), .22, math.pi)
    sphere((c.x, c.y, c.z + .24), .10, M['pomo'], G, 8, 5)
    rome.point('paniere', c.x + .1, c.y)
    kit.lamp_light((X - .35, 16.9, 2.9), 8)
    for W, u in ((W2, 2.6), (E1, 2.4)):
        rome.lantern(W, u, 2.75, M, G)


def cornetti(M, F, C):
    """赤い角のお守りの屋台。西の壁ぎわ"""
    x0, x1, y0, y1 = -X, -X + .66, 14.9, 16.7   # せまく。ひさしが出すぎると、歩くカメラの手前をふさぐ
    L = K.Lump()
    L.box((x0, y0, .52), (x1, y1, .60), M['wood'])
    L.box((x1 - .03, y0, .05), (x1, y1, .56), M['rosso']); L.box((x0, y0, .05), (x1, y0 + .03, .56), M['rosso'])
    for y in (y0 + .04, y1 - .04):
        L.box((x1 - .07, y - .03, 0), (x1, y + .03, 2.12), M['wood_d'], skip='-z')
    L.box((x1 - .06, y0, 2.0), (x1 - .01, y1, 2.05), M['wood_d']); L.box((x0, y0 + .02, 2.0), (x1, y0 + .06, 2.05), M['wood_d'])
    L.done('banco_corni')
    for i in range(6):
        K.corno(M, G, (x1 - .035, y0 + .16 + i * .29, 1.98), .26 + .10 * (i % 2), i)
    for i in range(3):
        K.corno(M, G, (x0 + .14 + i * .18, y0 + .04, 1.98), .26 + .08 * (i % 2), i + 1)
    r = np.random.default_rng(4)
    for i in range(14):
        a, b = r.uniform(x0 + .12, x1 - .12), r.uniform(y0 + .12, y1 - .12)
        o = tube([(-.09, 0, .02), (-.03, .015, .03), (.04, 0, .025), (.10, -.03, .02)], .022, M['corno'], G, 5, taper=(1.1, .15)); kit.place(o, (a, b, .60), r.uniform(0, 6.28))
    v = [(x0, y0 - .12, 2.55), (x0, y1 + .12, 2.55), (x1 + .02, y1 + .12, 2.22), (x1 + .02, y0 - .12, 2.22)]
    mesh('telo', v, [(0, 3, 2, 1)], M['rosso'], G); mesh('telo_s', [(p[0], p[1], p[2] - .012) for p in v], [(0, 1, 2, 3)], M['white'], G)
    rome.cbox((x0, y0), (x1, y1))
    rome.point('cornetti', x1 + .02, (y0 + y1) / 2)


def aiuole(M, F, C):
    """道の終わりから広場までの、低い花壇とつなぎ石"""
    for s, e in ((-1, 3), (1, 7)):
        for k, (a, b) in enumerate(((4.3, 8.0), (8.7, 12.4))):
            x0, x1 = sorted((s * a, s * b))
            K.aiuola(M, F, G, x0, x1, 21.2, 27.6, seed=e + k, n=52)
        rome.cbox((s * 3.9, Y1), (s * 13.3, 28.2))
        for y in (20.8, 23.4, 26.0, 28.1):
            lathe([(.13, 0), (.13, .05), (.085, .10), (.075, .38), (.12, .44), (.10, .52), (0, .56)], (s * 3.55, y, 0), M['iron'], G, 9)


def davanti(M, F, C):
    """駅前の広場の、机と小物"""
    kit.chess_table(-6.3, 4.5, M, G, top='plank', legs='iron')
    kit.chess_table(7.4, 4.7, M, G, top='chianca')
    for x, y, a in ((-9.0, 5.2, .4), (-9.9, 4.7, 3.4)):
        rome.chair((x, y), a, M, G); rome.ccyl((x, y), .2)
    lathe([(0, 0), (.24, 0), (.24, .03), (.04, .06), (.035, .55), (.38, .56), (.38, .60), (0, .60)], (-9.45, 5.0, 0), M['iron'], G, 14)
    lathe([(.39, .60), (.39, .612), (0, .612)], (-9.45, 5.0, 0), M['cloth_w'], G, 14)
    K.pizza(M, G, -9.45, 5.0, .614, .19, 8); rome.ccyl((-9.45, 5.0), .42)
    kit.street_lamp(-3.95, 7.9, M, G, h=3.0); kit.street_lamp(3.95, 7.9, M, G, h=3.0)
    K.vaso(M, F, -3.55 - .9, 8.55, 'geranium', r=.24, h=.38, n=10, s=.46, up=.2, seed=1)
    kit.bunting(C, (-10.2, Y - .1, 4.9), (-3.95, 7.9, 3.1), sag=.35, n=16)
    kit.bunting(C, (3.95, 7.9, 3.1), (11.2, Y - .1, 4.9), sag=.35, n=16, start=1)
    rome.point('radio', 1.4, 12.0)


def fianchi(M, F, C):
    """広場の両はしの、つづきの家"""
    for x0, x1, h, mat, sh in ((-26.0, -17.2, 8.6, 'rosa_n', 'verde'), (18.6, 26.0, 9.8, 'crema_n', 'verde')):
        W = Wall((x0, Y, 0), (0, -1, 0)); L = x1 - x0
        us = [L * (i + .5) / 3 for i in range(3)]
        K.casa(M, G, (x0, Y), (0, -1), L, h, [K.porta(W, us[1], 1.1, 2.3, M, G, 'door2', arch=.5), *K.piani(W, us, (3.7, 6.3), M, G, mat=sh, hs=(1.4, 1.1))], mat)


def build(M, F, C):
    K.begin(M, G)
    fianchi(M, F, C)
    stazione(M, F, C); pizzeria(M, F, C); cortile(M, F, C); pasticceria(M, F, C)
    via(M, F, C); aiuole(M, F, C); davanti(M, F, C)


def far(pan, M, layer):
    plan.load('orizzonte').giorno(pan, M)
