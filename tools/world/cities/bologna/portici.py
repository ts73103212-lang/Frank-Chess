"""柱の回廊。西の駅から、木の天井の長い回廊、空のあいた中庭、北へ登る石段、丘の上のささやきの丸天井。"""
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
G = 'portici'
CAMS = {'p_wide': ((-12, -14, 4.6), (-12, 6, 2.2), 52, 0), 's_wide': ((-.5, -9, 4.6), (-.5, 9, 3.2), 52, 0)}
X0, X1 = -21.0, -4.6                                 # 屋根のある回廊の、西と東
YS, YC, YB = -3.8, 4.6, 7.5                          # 南のふち、柱の列、店の壁
N, PASSO = 5, 3.28
ZT, SPRING, HH = P.SOTTO, 2.65, 8.4
VX0, VX1, VY0, VY1 = -5.6, 4.6, 11.9, 17.9           # 丸天井の部屋


def loggia(M, F, C):
    """屋根のある回廊"""
    W = Wall((X0, YC, 0), (0, -1, 0))
    K.arcata(M, G, W, 0, N, PASSO, SPRING, ZT, 'rosso')
    B = Wall((X1, YC + .5, 0), (0, 1, 0))             # アーチの壁の、うしろの面は見えないので作らない
    for i in range(N + 1):
        K.colonna(M, G, X0 + i * PASSO + (0 if 0 < i < N else (.26 if i == 0 else -.26)), YC + .25, SPRING)
    for i in range(N):
        K.crociera(M, G, X0 + i * PASSO, X0 + (i + 1) * PASSO, YC + .5, YB, 2.75, 1.25, 'crema', 6)
    K.soffitto(M, G, X0, X1, YS, YC, ZT, passo=1.09)
    for i in range(1, N):                             # 柱の列からのびる、太いはりと、ななめの支え
        x = X0 + i * PASSO
        box((x - .16, YS, ZT - .42), (x + .16, YC, ZT - .01), M['trave'], G, skip='+z')
        mesh('saetta', [(x + a, y, z) for a in (-.11, .11) for y, z in ((YC, 3.25), (YC, 3.60), (YC - .95, ZT - .42), (YC - .60, ZT - .42))], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 4, 7, 3)], M['trave'], G)
    # 店の壁
    S = Wall((X0, YB, 0), (0, -1, 0))
    u = lambda i: (i + .5) * PASSO  # noqa: E731
    holes = [K.porta(S, u(0) + .3, 1.2, 2.2, M, G, 'verde', arch=.3), K.finestra(S, u(1), .9, 1.7, 1.5, M, G, k=1, open_=None), K.porta(S, u(2), 1.15, 2.15, M, G, 'bruno', arch=.3),
             K.finestra(S, u(3), .9, 1.7, 1.5, M, G, k=2, open_=None), K.finestra(S, u(4), .9, 1.7, 1.5, M, G, k=0, open_=None)]
    facade(S, X1 - X0, 3.95, holes, M['ocra'], G, base=.7)
    facade(S, X1 - X0, .7, [h for h in holes if h['v0'] < .5], M['zoc'], G, plain=True)
    # 南の面（回廊の上の家）
    A = Wall((X0, YS, 0), (0, -1, 0))
    wins = [K.finestra(A, (i + .5) * (X1 - X0) / 6, 5.7, .85, 1.45, M, G, k=i) for i in range(6)]
    facade(A, X1 - X0, HH, wins, M['arancio'], G, base=ZT)
    A.box((0, X1 - X0), (ZT - .02, ZT + .32), (-.02, .07), M['chianca'], G)
    K.tetto(M, G, A, 0, X1 - X0, HH)
    # 東のはし（中庭へ向く面）
    E = Wall((X1, YS, 0), (1, 0, 0))
    L = VY0 - YS
    ew = [K.finestra(E, a, 5.6, .85, 1.45, M, G, k=k) for k, a in enumerate((2.2, 5.6))]
    facade(E, YC - YS, HH, ew, M['arancio'], G, base=ZT)
    E.box((0, YC - YS), (ZT - .02, ZT + .32), (-.02, .07), M['chianca'], G)
    E2 = Wall((X1, YC, 0), (1, 0, 0))
    facade(E2, VY0 - YC, HH, [K.finestra(E2, a, 5.7, .8, 1.35, M, G, k=k) for k, a in enumerate((2.2, 5.0))], M['arancio'], G)
    K.tetto(M, G, E, 0, L, HH)
    # 西のはし。駅の入口
    O = Wall((X0, YB, 0), (1, 0, 0))
    O = Wall((X0, YS, 0), (1, 0, 0))
    d = K.porta(O, 4.1, 1.7, 2.4, M, G, 'verde', arch=.5)
    facade(O, YB - YS, ZT, [d], M['rosso'], G, base=.7)
    facade(O, YB - YS, .7, [d], M['zoc'], G, plain=True)
    rome.picture(O, 4.1, 2.95, 1.7, .55, M['i_stazione'], G, .04, frame=M['bruno'])
    rome.point('stazione', X0 + .6, YS + 4.1)
    rome.cbox((X0 - 1, YS), (X0 + .15, YB)); rome.cbox((X0, YC + .1), (X1, YB + 2))
    for i in (0, 2, 4):
        K.lampada(M, G, X0 + u(i), 1.0, ZT - .02)
    forno(M, X0 + u(3) + .1, YC - .42)
    # 回廊の話の板
    q = X0 + 3 * PASSO
    L_ = K.Lump()
    L_.box((q - .5, YC - .16, 1.0), (q + .5, YC - .10, 1.75), M['bruno']); L_.box((q - .45, YC - .17, 1.05), (q + .45, YC - .16, 1.70), M['ivory'])
    L_.box((q - .04, YC - .14, 0), (q + .04, YC - .10, 1.0), M['iron'])
    for k in range(6):
        a = q - .36 + k * .145
        L_.box((a - .012, YC - .172, 1.14), (a + .012, YC - .170, 1.40), M['bordo']); L_.box((a - .012, YC - .172, 1.40), (a + .157 if k < 5 else a + .012, YC - .170, 1.44), M['bordo'])
    L_.done('cartello')
    rome.point('cartello', q, YC - .3)


def forno(M, x, y):
    """柱の間の、パン屋の台。フォカッチャと、ねじったパン"""
    L = K.Lump()
    L.box((x - .85, y - .34, .50), (x + .85, y + .34, .57), M['wood']); L.box((x - .82, y - .35, 0), (x + .82, y - .31, .50), M['bordo'])
    for a in (-.78, .78):
        L.box((x + a - .03, y + .26, 0), (x + a + .03, y + .32, 1.95), M['wood_d'], skip='-z')
    L.box((x - .74, y - .26, .57), (x - .02, y + .22, .585), M['white'])
    r = np.random.default_rng(3)
    for i in range(6):
        T = Matrix.Translation((x - .58 + (i % 3) * .21, y - .14 + (i // 3) * .23, .585)) @ Matrix.Rotation(r.normal(0, .1), 4, 'Z')
        L.box((-.09, -.09, 0), (.09, .09, .045), M['pane'], T=T)
        for k in range(3):
            L.box((-.05 + .04 * k, -.03 + .03 * (k % 2), .045), (-.025 + .04 * k, .0 + .03 * (k % 2), .055), M['lardo'], T=T)
    L.done('banco_pane')
    K.lathe([(.26, 0), (.31, .12), (.33, .16), (.29, .16), (.27, .10), (0, .09)], (x + .42, y, .57), M['straw'], G, 12)
    for i in range(5):
        a = i * 1.26
        sphere((x + .42 + math.cos(a) * .13, y + math.sin(a) * .11, .74), .09, M['pane'], G, 7, 5, (1.35, .8, .7))
    K.tenda(M, G, x - .95, x + .95, y - .62, y + .30, 1.72, 2.05, b='bordo', n=9, drop=.14)
    rome.cbox((x - .9, y - .38), (x + .9, y + .5))
    rome.point('forno', x, y - .4)


def corte(M, F, C):
    """空のあいた中庭と、登る回廊"""
    q = K.quota
    x0, x1 = P.SX
    y0, y1 = P.S0, P.S1
    # 西がわ。石段といっしょに登る、小さな回廊
    A = Wall((x0, y0, 0), (1, 0, 0))
    nb = 4
    p = (y1 - y0) / nb
    for i in range(nb + 1):
        y = y0 + i * p + (.18 if i == 0 else -.18 if i == nb else 0)
        K.colonna(M, G, x0 - .22, y, 1.95, r=.15, z=q(-.5, min(y, y1 - .01)), seg=10)
    for i in range(nb):
        z = q(-.5, y0 + (i + 1) * p - .01)
        K.arcata(M, G, A, i * p, 1, p, 1.95, 3.15, 'rosso', gap=.30, depth=.4, z=z - (.2 if K.HIGH else 0))
        zz = z + 3.15 - (.2 if K.HIGH else 0)
        a, b = y0 + i * p, y0 + (i + 1) * p
        mesh('roof', [(x0 + .28, a, zz), (x0 + .28, b, zz), (X1, b, zz + .62), (X1, a, zz + .62)], [(0, 1, 2, 3)], M['roof'], G)
        mesh('roof_s', [(x0 + .28, a, zz), (X1, a, zz + .62), (X1, a, zz - .2), (x0 + .28, a, zz - .12)], [(0, 1, 2, 3)], M['chianca'], G)
        bl.coppi(A, i * p, (i + 1) * p, zz - .06, .34, M['roof'], G, pitch=.33, rows=1)
        mesh('piano', [(X1, a, q(-.5, a)), (x0, a, q(-.5, a)), (x0, b, q(-.5, b - .01)), (X1, b, q(-.5, b - .01))], [(0, 1, 2, 3)], M['chianca'], G)
    rome.cbox((X1 - .5, y0), (x0, y1))
    # 東がわ。段々の低い壁と、木の植わった土の庭
    for i in range(nb):
        a, b = y0 + i * p, y0 + (i + 1) * p
        z = q(-.5, b - .01)
        K.slab((x1, a, -.05), (x1 + .34, b, z + .62), M['mattone'], .02)
        K.slab((x1 - .06, a - .02, z + .62), (x1 + .40, b, z + .74), M['chianca'], .03, under=True)
    rome.cbox((x1, y0), (6, y1))
    hz = lambda y: q(-.5, y) + .45  # noqa: E731
    mesh('terra', [(x1 + .3, y0, hz(y0)), (6, y0, hz(y0)), (6, y1, hz(y1 - .01)), (x1 + .3, y1, hz(y1 - .01))], [(0, 1, 2, 3)], M['earth'], G)
    S = Wall((x1 + .34, y0, 0), (0, -1, 0)); S.quad((0, 3.4), (0, hz(y0)), 0, M['mattone'], G); S.box((0, 3.4), (hz(y0), hz(y0) + .1), (-.3, .05), M['chianca'], G)
    kit.cypress(F, 3.5, 5.6, M, G, h=5.4, r=.55, z=hz(5.6), seed=2, collide=False)
    kit.cypress(F, 3.7, 8.6, M, G, h=5.0, r=.52, z=hz(8.6), seed=5, collide=False)
    for i in range(16):
        y = 3.9 + i * .47
        F.card((3.0 + .35 * math.sin(i * 2.1), y, hz(y) + .22), Vector((-.4, -1, .4)), .52, ('lavender', 'bush_a', 'white_a')[i % 3], ref=(3.1, y, hz(y) - .3), sway=.35)
    # 丘の石垣と、段のふち
    if K.HIGH:
        kit.steps(M, G, which=[0])
        for a, b in ((-7.0, x0), (x1, 6.0)):
            Wall((a, y1, 0), (0, -1, 0)).quad((0, b - a), (0, P.H), 0, M['mattone_d'], G)


def voltone(M, F, C):
    """ささやきの丸天井。四すみの太い柱、北に街を見おろす窓"""
    g = G
    w, d = VX1 - VX0, VY1 - VY0
    sp, ri, top = 2.45, 2.05, 7.2
    K.crociera(M, g, VX0 + .5, VX1 - .5, VY0 + .5, VY1, sp, ri, 'crema', 14)
    S = Wall((VX0, VY0, 0), (0, -1, 0))
    big = dict(u0=.85, u1=w - .85, v0=0, v1=sp + ri, arch=ri, depth=.6, sill=False)
    facade(S, w, top, [big] + [K.finestra(S, u, 5.35, .7, 1.05, M, g, k=i, arch=.3) for i, u in enumerate((1.6, w / 2, w - 1.6))], M['mattone'], g)
    pi, po = bl.arch_pts(.85, w - .85, sp, ri, 18), bl.arch_pts(.55, w - .55, sp, ri + .30, 18)
    v = []
    for a, b in zip(pi, po):
        v += [S.p(*a, .05), S.p(*b, .05)]
    mesh('ghiera', v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(18)], M['chianca'], g)
    for a, b in ((.55, .95), (w - .95, w - .55)):
        S.box((a, b), (sp - .22, sp), (-.65, .10), M['chianca'], g, bevel=.02)
        S.box((a - .05, b + .05), (0, .45), (-.65, .12), M['chianca'], g, bevel=.02)
    K.tetto(M, g, S, 0, w, top)
    # 北の壁。まん中に、街を見おろす口
    B = Wall((VX0, VY1, 0), (0, -1, 0))
    c = w / 2
    fin = dict(u0=c - 1.45, u1=c + 1.45, v0=.92, v1=3.25, arch=1.0, depth=.5)
    facade(B, w, sp + ri + .1, [fin], M['ocra'], g, base=.0)
    B.box((c - 1.65, c + 1.65), (.80, .92), (-.45, .14), M['chianca'], g, bevel=.02)
    v = []
    for a, b in zip(bl.arch_pts(c - 1.45, c + 1.45, 2.25, 1.0, 12), bl.arch_pts(c - 1.63, c + 1.63, 2.25, 1.18, 12)):
        v += [B.p(*a, .03), B.p(*b, .03)]
    mesh('ghiera', v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(12)], M['chianca'], g)
    for s in (0, 1):                                  # 東西の壁
        Q = Wall((VX1 - .5, VY1, 0), (-1, 0, 0)) if s else Wall((VX0 + .5, VY0, 0), (1, 0, 0))
        Q.quad((0, d), (0, sp + ri), 0, M['ocra'], g)
        Q.box((0, d), (0, .5), (0, .05), M['zoc'], g)
    B.box((.5, c - 1.7), (0, .5), (0, .05), M['zoc'], g); B.box((c + 1.7, w - .5), (0, .5), (0, .05), M['zoc'], g)
    # 四すみから天井へのぼる、骨のような太い柱。声は、ここを伝わる
    for x, y in ((VX0 + .5, VY1), (VX1 - .5, VY1)):
        sx = 1 if x < 0 else -1
        box((x, y - .34, 0), (x + sx * .34, y, sp), M['chianca'], g, bevel=.03)
        box((x, y - .42, sp - .16), (x + sx * .42, y, sp), M['chianca'], g, bevel=.02)
        orecchio(M, x + sx * .36, y - .36, 1.25, sx)
    rome.cbox((VX0 - 1, VY1), (VX1 + 1, VY1 + 1)); rome.cbox((VX0 - 1, VY0), (VX0 + .55, VY1)); rome.cbox((VX1 - .55, VY0), (VX1 + 1, VY1))
    kit.chess_table(-.5, 14.6, M, g)
    K.lampada(M, g, -.5, 14.9, sp + ri - .02)
    rome.point('angolo', VX0 + 1.05, VY1 - .75); rome.point('angolo2', VX1 - 1.05, VY1 - .75)
    rome.point('veduta', -.5, VY1 - .3)
    C_ = ((VX0 + 1.5, VY0 - .02, 4.9), (VX1 - 1.5, VY0 - .02, 4.9))
    kit.bunting(C, *[(a, b - .1, z) for a, b, z in C_], sag=.35, n=18)


def orecchio(M, x, y, z, s):
    """すみの柱に彫った、小さな耳のしるし"""
    o = lathe([(.17, 0), (.17, .03), (.13, .05), (.10, .02), (0, .02)], (0, 0, 0), M['marble'], G, 14, sx=.8)
    n = Vector((s, -1, 0)).normalized()
    o.matrix_world = Matrix.Translation(Vector((x, y, z))) @ n.to_track_quat('Z', 'Y').to_matrix().to_4x4()


def build(M, F, C):
    K.begin(M, G)
    loggia(M, F, C)
    corte(M, F, C)
    with K.su(P.H, F, C):
        voltone(M, F, C)


def far(pan, M, layer):
    plan.load('orizzonte').portici(pan, M)
