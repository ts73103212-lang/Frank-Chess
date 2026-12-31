"""水べの本屋。本をつんだゴンドラ、本の階段、水の上の読書台。水のむこうに、ゴンドラの工房（スクエーロ）。"""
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
G = 'libreria'
Z, H = P.ACQUA, P.H
X0, X1 = 35.2, P.VOLTA['x0']
YB = 5.9                                             # 店の壁
(AX0, AX1), AY, (SX0, SX1), S0, S1 = P.AX, P.AY, P.SX, P.S0, P.S1
YR = 19.0                                            # むこう岸
CAMS = {'l_tutto': ((45.8, -9, 5), (45.8, 8, 1.8), 58, 0), 'squero': ((45.8, 4.0, 4.6), (45.8, 18, 1.4), 52, 0)}
EYES = [(x, 4.4, z) for x in (43, 45.8, 49) for z in (3.4, 4.9)]


def scaffale(M, L, x0, x1, y, zs, r, h=(.20, .30), d=.18, n=(0, -1)):
    """本棚の段。zs は棚板の高さ"""
    for z in zs:
        K.fila(M, L, Matrix.Translation((x0, y - d, z)), x1 - x0, r, h, d)
        L.box((x0 - .02, y - d - .04, z - .035), (x1 + .02, y, z), M['legno'])


def negozio(M, F, C):
    """店。大きなアーチの口に、天井までの本棚"""
    r = np.random.default_rng(21)
    W = Wall((X0, YB, 0), (0, -1, 0)); w = AX0 - X0
    ar = [dict(u0=a, u1=a + 2.3, v0=0, v1=2.75, arch=.75, depth=.55, sill=False) for a in (.55, 3.35)]
    L = K.Lump()
    for a in ar:
        U, V = np.linspace(a['u0'], a['u1'], 7), [0, *[q for z in (.12, .52, .92, 1.32, 1.72, 2.12) for q in (z, z + .27)], a['v1']]
        for v0, v1 in zip(V[:-1], V[1:]):               # 奥の板。1枚だと、本にかくれて「見えない面」にされ、向こうの家が見える
            for u0, u1 in zip(U[:-1], U[1:]):
                W.quad((u0, u1), (v0, v1), -.54, M['bruno'], G)
        scaffale(M, L, X0 + a['u0'] + .08, X0 + a['u1'] - .08, YB + .50, (.12, .52, .92, 1.32, 1.72), r, d=.16)
        scaffale(M, L, X0 + a['u0'] + .30, X0 + a['u1'] - .30, YB + .50, (2.12,), r, d=.16)
    L.done('libri')
    up = [K.finestra(W, 1.1, 3.7, .8, 1.25, M, G, mat='azzurro', k=0), *K.polifora(W, 3.9, 3.75, 3, .60, 1.45, M, G, F, k=1, seed=4), K.finestra(W, 6.4, 3.7, .72, 1.25, M, G, mat='azzurro', k=2)]
    K.casa(M, G, (X0, YB), (0, -1), w, 6.7, [*ar, *up], 'ocra_v')
    for a in ar:                                       # アーチのふちどり
        pi, po = bl.arch_pts(a['u0'], a['u1'], 2.0, .75, 12), bl.arch_pts(a['u0'] - .16, a['u1'] + .16, 2.0, .91, 12)
        v = [q for s, t in zip(pi, po) for q in (W.p(*s, .04), W.p(*t, .04))]
        mesh('ghiera', v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(12)], M['istria'], G)
        for u in (a['u0'] - .16, a['u1']):
            W.box((u, u + .16), (0, 2.0), (0, .04), M['istria'], G)
    rome.picture(W, 3.1, 3.02, 2.9, .46, K.insegna('LIBRERIA', '#1F6B66', '#F7E7B8', 420, 68), G, .05, frame=M['oro'])
    K.scrostato(W, 3.1, 1.1, .20, M, G, 3); K.scrostato(W, 6.4, 2.72, .28, M, G, 5)
    rome.cbox((X0, YB), (AX0, YB + 3)); K.camino(M, G, X0 + 1.8, YB + 1.6, 7.1, 1.7, mat='ocra_v')
    E = Wall((AX0, YB, 0), (1, 0, 0))                    # 読書台のわきの壁
    K.casa(M, G, (AX0, YB), (1, 0), AY - YB + 1.6, 6.7, [K.finestra(E, 3.4, 2.4, .8, 1.3, M, G, mat='azzurro', k=1), K.finestra(E, 5.6, 2.4, .8, 1.3, M, G, mat='azzurro', k=2)], 'ocra_v', base=Z, corner=False)
    rome.point('scaffale', X0 + 1.7, YB - .5)


def gondola_libri(M, F):
    """本をつんだゴンドラ。店の前の台木に、ふねごと乗せてある"""
    cx, cy, z = 38.7, 5.0, .16
    n = len(bl.GROUPS[G])
    with K.put((cx, cy, z), .0):
        K.gondola(M, 5.4, .50, sedili=False, forcola=False)
        r = np.random.default_rng(8); L = K.Lump()
        for i, x in enumerate(np.linspace(-1.75, 1.75, 11)):
            t = x / 5.4 + .5; q = .05 * math.sin(math.pi * t)
            d = .8 * .5 * math.sin(math.pi * (t * .94 + .03)) ** .62 - .08      # 舟の内がわの、半分の幅。本の角を外へ出さない
            for s in ((-1, 1) if abs(x) < 1.5 else (0,)):
                k = int(3 + 2.6 * (1 - (x / 2.3) ** 2) + r.integers(0, 2) + (1 if s > 0 else 0))
                K.pila(M, L, x, s * d / 2 + q, .13, k, r, w=.30, d=min(.33, d - .02) if s else 2 * d - .08, hs=(.07, .13), yaw=float(np.clip(r.normal(0, .04), -.07, .07)))
        L.done('carico')
    L = K.Lump()
    for x in (-1.3, 1.3):                              # 台木
        L.box((cx + x - .12, cy - .50, 0), (cx + x + .12, cy + .50, .12), M['legno'])
    L.done('ceppi')
    rome.cbox((cx - 2.6, cy - .62), (cx + 2.7, YB)); rome.point('gondola', cx - .9, cy - .7)


def scalone(M, F):
    """本の階段。段の立ち上がりは、背をそろえた本。両わきは、段といっしょに高くなる本の山"""
    r = np.random.default_rng(5); q = plan.GROUND[2]
    L = K.Lump()
    for a, b, z in plan._treads(q):
        h = H / 11
        x = SX0
        while x < SX1 - .02:                           # 段の前の面。横にねかせた本の背
            w = min(r.uniform(.22, .42), SX1 - x)
            c = K.DORSI[int(r.integers(6))]
            L.box((x + .004, a - .028, z - h + .01), (x + w - .004, a + .05, z - .012), M[c], skip='+y -z')
            if r.uniform() < .6:
                L.box((x + w * .3, a - .031, z - h * .62), (x + w * .7, a - .026, z - h * .42), M['oro'], skip='+y -z +z -x +x')
            x += w
    L.done('gradini')
    for s, x in ((-1, SX0 - .26), (1, SX1 + .26)):
        L = K.Lump()
        for i in range(9):
            y = S0 + .18 + i * (S1 - S0) / 9
            top = plan.ground(SX0 + 1, y) + (.42 if i % 2 else .30) + r.uniform(0, .10)
            z = 0.0
            while z < top:
                z = K.pila(M, L, x, y, z, 1, r, w=.40, d=.32, hs=(.10, .17), yaw=math.pi / 2 * (i % 2))
        L.done('sponda_libri')
        rome.cbox((x - .24, S0 - .05), (x + .24, S1 + .2))
    for s, x in ((-1, SX0 - .28), (1, SX1 + .28)):      # 登り口の、2本の灯り
        K.slab((x - .24, S0 - .52, 0), (x + .24, S0 - .06, .58), M['istria'], .03)
        L = K.Lump(); t = K.pila(M, L, x, S0 - .29, .58, 4, r, w=.32, d=.28); L.done('pila')
        K.lanterna(M, G, x, S0 - .29, t + .21, s=1.2)
        rome.cbox((x - .26, S0 - .54), (x + .26, S0))


def altana(M, F, C):
    """水の上の読書台。前の面は本棚、北は細い木の手すり"""
    r = np.random.default_rng(9)
    for a, b in ((AX0, SX0), (SX1, AX1)):
        box((a, S1 - .02, 0), (b, S1 + .02, H - .02), M['bruno'], G, skip='-z +z')
        L = K.Lump(); K.slab((a, S1 - .24, H - .09), (b, S1 + .10, H + .03), M['legno'], .02)
        if b - a > 1.5:
            scaffale(M, L, a + .55, b - .1, S1, (.06, .42, .78, 1.10), r, d=.19)
        L.done('libreria_bassa')
    rome.cbox((AX0 - .1, YB), (SX0, S1 + .06)); rome.cbox((SX1, YB + .3), (AX1 + .1, S1 + .06))
    with bl.raised(H, F, C):
        L = K.Lump()
        n = 14
        for i in range(n + 1):
            x = AX0 + .1 + (AX1 - AX0 - .2) * i / n
            L.box((x - .03, AY - .16, 0), (x + .03, AY - .10, .62), M['white'], skip='-z +z')
        L.box((AX0, AY - .20, .62), (AX1, AY - .06, .70), M['white']); L.box((AX0, AY - .15, .16), (AX1, AY - .11, .20), M['white'])
        L.done('ringhiera')
        kit.chess_table(49.6, 9.4, M, G, top='plank', legs='iron')
        K.vaso(M, F, AX0 + .45, AY - .55, ('boug_a', 'boug_b'), r=.24, h=.40, n=12, s=.48, up=.26, seed=2); K.vaso(M, F, AX1 - .4, AY - .5, 'geranium', r=.22, h=.36, n=10, seed=3)
        L = K.Lump(); K.pila(M, L, 47.6, AY - .55, 0, 6, r); K.pila(M, L, 48.0, AY - .5, 0, 3, r); K.pila(M, L, 43.5, 7.6, 0, 5, r); K.pila(M, L, 51.0, 7.7, 0, 7, r); L.done('pile')
    rome.cbox((AX0, AY - .25), (AX1, AY + .3)); rome.point('altana', 45.8, AY - .7)
    K.stesa(C, (AX0 + .05, 12.4, 4.6), (AX1 - .05, 12.6, 4.5), seed=12, h=(.45, .7))
    rome.ccyl((47.8, AY - .5), .3)


def caffe(M, F, C):
    """本屋のカフェ。窓の台に、ティラミス"""
    W = Wall((AX1, YB, 0), (0, -1, 0)); w = X1 - AX1; c = 2.0
    W.quad((c - .85, c + .85), (.66, 2.15), -.42, M['buio'], G)
    ho = [dict(u0=c - .85, u1=c + .85, v0=.66, v1=2.15, arch=0, depth=.42), K.portale(W, 3.9, 1.05, 2.1, M, G, 'azzurro', arch=.38)]
    ho += [K.ogiva(W, u, 3.4, .70, 1.5, M, G, k=i) for i, u in enumerate((1.2, 2.6, 4.0))]
    K.casa(M, G, (AX1, YB), (0, -1), w, 6.4, ho, 'rosa_v')
    K.wslab(W, (c - 1.0, c + 1.0), (.56, .66), (-.30, .36), M['istria'], .02, under=True)
    rome.picture(W, c, 2.66, 1.5, .34, K.insegna('CAFFÈ'), G, .05, frame=M['azzurro'])
    K.tenda(M, G, AX1 + c - 1.05, AX1 + c + 1.05, YB - .66, YB - .02, 2.16, 2.52, b='azzurro', n=9)
    # ティラミス。四角い型と、切り分けたひとつ。断面は、白とコーヒー色の層
    L = K.Lump(); p = W.p(c - .38, .66, .02)
    x, y, z = p
    L.box((x - .34, y - .22, z), (x + .34, y + .22, z + .02), M['white'])

    def strati(a0, a1, b0, b1, z0):
        for k, (m, h) in enumerate((('pane', .035), ('bacca', .045), ('pane', .035), ('bacca', .045), ('cacao', .012))):
            L.box((a0, b0, z0), (a1, b1, z0 + h), M[m], skip='-z'); z0 += h
    strati(x - .30, x + .30, y - .17, y + .18, z + .02)
    q = W.p(c + .42, .66, .06)
    strati(q.x - .12, q.x + .12, q.y - .09, q.y + .09, q.z + .03); L.done('tiramisu')
    lathe([(0, 0), (.12, 0), (.20, .02), (.21, .03), (0, .03)], q, M['ivory'], G, 14)
    for a in (c + .74,):                               # 小さなコーヒー
        t = W.p(a, .66, .10); lathe([(0, 0), (.10, .005), (.10, .02), (.03, .02), (.05, .10), (.044, .10), (0, .085)], t, M['white'], G, 10)
    rome.point('tiramisu', AX1 + c, YB - .36); rome.cbox((AX1, YB - .38), (AX1 + c + 1, YB)); rome.cbox((AX1, YB), (X1, YB + 3))
    O = Wall((AX1, AY + 1.6, 0), (-1, 0, 0))
    K.casa(M, G, (AX1, AY + 1.6), (-1, 0), AY - YB + 1.6, 6.4, [K.finestra(O, 1.6, 2.5, .8, 1.3, M, G, mat='verde', k=1), K.finestra(O, 3.8, 2.5, .8, 1.3, M, G, mat='verde', k=2)], 'rosa_v', base=Z, corner=False)
    K.camino(M, G, AX1 + 2.6, YB + 1.6, 6.8, 1.7, mat='rosa_v')
    # 昼の通りの、東のはし。夕ぐれの通りの口
    V = P.VOLTA
    E = Wall((X1, YB, 0), (-1, 0, 0)); q = YB - V['yn'] + .05; L_ = YB - V['ys']
    K.casa(M, G, (X1, YB), (-1, 0), q, V['h'], [K.finestra(E, 1.7, 3.6, .8, 1.25, M, G, mat='verde', k=0)], 'crema_v')
    T = Wall((X1, V['yn'] - .05, 0), (-1, 0, 0)); u = V['yn'] - .05 - V['ys']
    facade(T, u, V['h'], [K.finestra(T, a, 4.7, .8, 1.15, M, G, mat='verde', k=k) for k, a in ((1, 1.7), (2, 4.7))], M['crema_v'], G, base=V['z'])
    K.tetto(M, G, T, 0, u, V['h']); T.box((0, u), (V['z'], V['z'] + .22), (-.04, .06), M['istria'], G)
    E.box((q - .02, q + .02), (0, V['z']), (-.34, 0), M['istria'], G)
    rome.picture(E, 1.55, 2.62, 1.9, .34, K.insegna('AL CANAL GRANDE  >', '#F2C230', '#26252B', 420, 72), G, .03, frame=M['nero'])
    kit.bunting(C, (AX1 + .2, YB - .4, 5.6), (X1 - .2, 4.5, 5.6), n=12)


def squero(M, F, C):
    """水のむこうの、ゴンドラの工房。木の小屋と、水へ下る船台、ひっくり返した黒い舟"""
    K.rio(M, G, 30, 64, AY + .02, YR + 1.5)
    x0, x1, y = 41.6, 47.2, YR + 3.0
    W = Wall((x0, y, 0), (0, -1, 0)); w = x1 - x0
    h = [dict(u0=.6, u1=2.6, v0=0, v1=2.2, arch=0, depth=.4, sill=False), K.lontana(W, 4.0, .8, .9, 1.1, M, G, k=1), K.lontana(W, 1.5, 3.0, .8, 1.1, M, G, k=0, shut='bruno'), K.lontana(W, 4.0, 3.0, .8, 1.1, M, G, k=2, shut='bruno')]
    W.quad((.6, 2.6), (0, 2.2), -.4, M['buio'], G)
    facade(W, w, 4.6, h, M['legno'], G, base=.05)
    mesh('frontone', [W.p(-.5, 4.5, .02), W.p(w + .5, 4.5, .02), W.p(w / 2, 6.6, .02)], [(0, 1, 2)], M['legno'], G)
    for s in (-1, 1):
        a = W.p(w / 2, 6.8, .75); b = W.p(w / 2 + s * (w / 2 + .7), 4.45, .75); c, d = b + Vector((0, 3, 0)), a + Vector((0, 3, 0))
        mesh('falda', [a, b, c, d], [(0, 1, 2, 3) if s > 0 else (3, 2, 1, 0)], M['roof'], G); mesh('falda2', [a, b, b - Vector((0, 0, .16)), a - Vector((0, 0, .16))], [(0, 1, 2, 3)[::-1] if s > 0 else (0, 1, 2, 3)], M['bruno'], G)
    L = K.Lump()                                       # 木のバルコニーと、花
    L.box(W.p(.2, 2.62, 0), W.p(w - .2, 2.72, .8), M['bruno']); L.box(W.p(.2, 3.28, .74), W.p(w - .2, 3.36, .80), M['bruno'])
    for i in range(20):
        a = .25 + (w - .5) * i / 19; L.box(W.p(a - .025, 2.72, .75), W.p(a + .025, 3.28, .79), M['bruno'], skip='-z +z')
    L.done('ballatoio')
    for i in range(11):
        F.card(W.p(.5 + i * .46, 3.42, .82), Vector((0, -1, .45)), .50, 'geranium', ref=W.p(.5 + i * .46, 3.0, 0), sway=.25)
    # 船台。水へ下る、板の坂
    mesh('scivolo', [(x0 - 1.5, YR - .8, Z - .2), (52.0, YR - .8, Z - .2), (52.0, y, .06), (x0 - 1.5, y, .06)], [(0, 1, 2, 3)], M['legno'], G)
    mesh('spiazzo', [(47.2, y, .06), (52.0, y, .06), (52.0, y + 5, .06), (47.2, y + 5, .06)], [(0, 1, 2, 3)], M['zoc'], G)
    for p, yaw, roll in (((43.6, YR + 1.0, .02), 1.45, 0), ((46.4, YR + 1.2, .05), 1.62, 0), ((49.6, YR + 2.4, .82), 1.50, math.pi)):
        n = len(bl.GROUPS[G])
        K.gondola(M, 5.0, sedili=False, forcola=False)
        for o in bl.GROUPS[G][n:]:
            o.matrix_world = Matrix.Translation(p) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(-.12 if not roll else 0, 4, 'Y') @ Matrix.Rotation(roll, 4, 'X') @ o.matrix_world
    for a in (48.6, 50.6):
        box((a - .1, YR + 1.2, Z), (a + .1, YR + 1.4, .55), M['legno'], G); box((a - .1, YR + 3.6, 0), (a + .1, YR + 3.8, .55), M['legno'], G)
    # 両どなりの家
    for a, w2, h2, m, k in ((30.4, 5.2, 6.4, 'rosso_v', 0), (35.6, 4.6, 5.6, 'crema_v', 1), (52.0, 4.6, 6.6, 'rosa_v', 2), (56.6, 5.4, 5.8, 'ocra_v', 3)):
        V = Wall((a, YR, 0), (0, -1, 0)); us = (w2 * .28, w2 * .72)
        K.casa(M, G, (a, YR), (0, -1), w2, h2, [*[K.lontana(V, u, .6, .8, 1.2, M, G, k=k) for u in us], *[K.lontana(V, u, 3.2, .8, 1.4, M, G, k=k + 1, arch=.38, shut=None) for u in us]], m, base=Z - .1, corner=False, fine=False)
        K.camino(M, G, a + w2 * .5, YR + 1.4, h2 + .4, 1.6, mat=m)
    Q = Wall((52.0, YR + 6, 0), (-1, 0, 0)); Q.quad((0, 6), (0, 6.6), 0, M['rosa_v'], G); Q = Wall((40.2, YR, 0), (1, 0, 0)); Q.quad((0, 6), (0, 5.6), 0, M['crema_v'], G)
    mesh('dietro', [(47.2, y + 5, 0), (52, y + 5, 0), (52, y + 5, 3.4), (47.2, y + 5, 3.4)], [(0, 1, 2, 3)], M['mattone'], G)
    kit.round_tree(F, 49.6, y + 4.0, M, G, h=6.4, r=1.9, seed=4, cards=70, collide=False)
    n = len(bl.GROUPS[G])
    with K.put((46.8, 15.0, Z + .02), .12):
        K.gondola(M, 5.4)
    bl.part(bl.GROUPS[G][n:], 'barca3', (46.8, 15.0, Z))
    for x, y_, b in ((42.9, 13.3, 'blu'), (51.2, 13.4, 'red'), (50.3, YR - 1.2, 'blu'), (42.2, YR - 1.1, 'red')):
        K.palo(M, x, y_, 1.7, b=b)


def piazza(M, F, C):
    kit.chess_table(39.4, 2.3, M, G, legs='iron', seats=('stool', None))
    r = np.random.default_rng(4); L = K.Lump()          # 道ばたの木箱と本
    for x, y, yaw in ((36.0, 4.0, .1), (42.55, 5.2, -.15), (49.4, 5.75, .05), (50.5, 5.8, -.06)):
        T = K.cassa(M, L, x, y, h=.34, yaw=yaw)
        K.fila(M, L, T @ Matrix.Translation((-.27, -.12, .08)), .54, r, (.30, .42), .22)
        rome.cbox((x - .36, y - .26), (x + .36, y + .26))
    L.done('casse')
    K.vaso(M, F, 55.9, 5.3, 'geranium', seed=5)


def build(M, F, C):
    K.begin(M, G)
    negozio(M, F, C); gondola_libri(M, F); scalone(M, F); altana(M, F, C); caffe(M, F, C); squero(M, F, C); piazza(M, F, C)


def far(pan, M, layer):
    plan.load('orizzonte').giorno(pan, M)
