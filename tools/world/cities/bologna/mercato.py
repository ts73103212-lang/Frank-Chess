"""運河の橋と、食べ物の市場。橋の北の壁に、運河をのぞく小窓。市場の北に、ハム・チーズ・パスタ・ラグーの店がならぶ。"""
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
G = 'mercato'
CAMS = {'m_wide': ((23.5, -14, 5.4), (23.5, 8, 2.6), 52, 0), 'canale': ((8.5, -1.6, 2.6), (8.5, 12, .4), 52, 0)}
EYES = [(8.5, 2.2, z) for z in (1.9, 3.0)]
XA, XB = P.PONTE[0], P.PONTE[1]
YN, YS = 3.72, -4.2                                  # 橋の、北の壁と南のふち
Z = P.ACQUA
Y0, X1 = 7.6, P.VOLTA['x0']                          # 店の壁、市場の東のはし
FX, FY = 8.5, YN                                     # 小窓


def alto(x):
    return K.quota(x, 0)


def ponte(M, F, C):
    """橋。南は低い手すりと水、北は家の壁と、小さな窓"""
    xs = np.linspace(XA, XB, 13)
    a0, a1 = 5.5, 11.5                                # 橋の下の口
    giu = lambda x: Z + (min(1.0, -Z + alto((a0 + a1) / 2) - .42)) * math.sqrt(max(0, 1 - ((x - (a0 + a1) / 2) / ((a1 - a0) / 2)) ** 2)) if a0 < x < a1 else Z - .1  # noqa: E731
    v, f = [], []
    for x in xs:
        v += [(x, YS, giu(x)), (x, YS, alto(x) + .02), (x, YS + .28, alto(x) + .42), (x, YS - .04, alto(x) + .42), (x, YS + .28, alto(x) - .02), (x, YS - .04, alto(x) - .10)]
    mesh('fianco', v, [(6 * i, 6 * i + 6, 6 * i + 7, 6 * i + 1) for i in range(12)], M['mattone'], G)
    f = []
    for i in range(12):
        a, b = 6 * i, 6 * i + 6
        f += [(a + 3, b + 3, b + 2, a + 2), (a + 5, b + 5, b + 3, a + 3), (a + 2, b + 2, b + 4, a + 4)]
    mesh('parapetto', v, f, M['chianca'], G)
    for x, xx in ((XA - .22, XA), (XB, XB + .22)):     # 手すりのはしの柱
        K.slab((x, YS - .10, -.05), (xx, YS + .34, .58), M['chianca'], .03)
    # 橋の道に、石のすじ。まるい山だと、足もとで分かる
    for i in range(1, 10):
        x = XA + (XB - XA) * i / 10
        t = (alto(x + .07) - alto(x - .07)) / .14
        v = [(x + s * .08, y, alto(x) + s * .08 * t + .022) for y in (YS + .28, YN) for s in (-1, 1)]
        mesh('costola', v, [(0, 1, 3, 2)], M['chianca'], G)
        mesh('costola', [(p[0], p[1], p[2] - e) for p in ((v[0], v[2]) if x < (XA + XB) / 2 else (v[3], v[1])) for e in (.05, 0)], [(0, 1, 3, 2)], M['chianca'], G)
    # 運河。橋の下を南北に
    for y0, y1 in ((-14, YS), (YS, 4.0), (4.0, 12), (12, 27)):
        mesh('acqua', [(XA, y0, Z), (XB, y0, Z), (XB, y1, Z), (XA, y1, Z)], [(0, 1, 2, 3)], M['acqua'], G + '_water')
    for x, n in ((XA, 1), (XB, -1)):                   # 南の岸の石垣
        W = Wall((x, -14 if n > 0 else YS + .2, 0), (n, 0, 0))
        W.quad((0, 9.9), (Z - .1, 0), 0, M['mattone_d'], G)
        K.slab((x - (.30 if n > 0 else 0), -14, -.03), (x + (0 if n > 0 else .30), YS - .1, .14), M['chianca'], .03)
        rome.cbox((x - .3, -14), (x + .3, YS))
    rome.cbox((XA, -14), (XB, YS + .3))
    # 北の壁と小窓
    N = Wall((XA, YN, 0), (0, -1, 0))
    zc, L = alto(FX), XB - XA
    u = FX - XA
    win = dict(u0=u - .56, u1=u + .56, v0=zc + .82, v1=zc + 1.92, depth=.24, sill=True)
    o = [win] + [K.finestra(N, a, 4.25, .85, 1.45, M, G, k=i) for i, a in enumerate((1.5, L / 2, L - 1.5))]
    o += [K.finestra(N, a, 1.45, .72, 1.05, M, G, k=i, mat='bruno') for i, a in enumerate((1.35, L - 1.35))]
    facade(N, L, 7.0, o, M['arancio'], G)
    K.tetto(M, G, N, 0, L, 7.0)
    K.balcone(N, L / 2, 4.22, 1.7, M, G, F, seed=5)
    for a, b, c, d in ((u - .70, u - .56, zc + .82, zc + 1.92), (u + .56, u + .70, zc + .82, zc + 1.92), (u - .70, u + .70, zc + 1.92, zc + 2.06), (u - .76, u + .76, zc + .72, zc + .82)):
        N.box((a, b), (c, d), (-.02, .06), M['chianca'], G)
    n = len(bl.GROUPS[G])                              # 小窓の戸。ゲームの中で開く（左のはしが軸）
    N.box((u - .55, u + .55), (zc + .83, zc + 1.91), (-.10, -.05), M['bordo'], G)
    for q in (.96, 1.34, 1.72):
        N.box((u - .50, u + .50), (zc + q, zc + q + .07), (-.05, -.025), M['bordo'], G)
    sphere(tuple(N.p(u + .42, zc + 1.42, -.01)), .035, M['brass'], G, 8, 6)
    bl.part(bl.GROUPS[G][n:], 'finestrella', (FX - .55, YN + .10, zc + .83))
    rome.cbox((XA - .2, YN), (XB + .2, YN + 4)); rome.point('finestrella', FX, YN - .2)
    for i in range(3):
        F.card((FX - .38 + i * .38, YN - .14, zc + .90), Vector((0, -1, .5)), .30, 'geranium', ref=(FX, YN + .3, zc + .6), sway=.2)
    r, k = np.random.default_rng(7), 0                 # 壁をのぼるつた。右はしの下から、上ほど細く
    while k < 52:
        t, h = r.uniform(), r.uniform()
        if r.uniform() > (1.15 - h) * (1 - t * (.35 + h)):
            continue
        q = N.p(L - .12 - 1.35 * t, .15 + 4.3 * h, .06 + .06 * r.uniform())
        F.card(q, Vector((r.normal(0, .25), -1, .3)), .46 * r.uniform(.8, 1.2), ('vine_a', 'vine_b', 'vine_a')[k % 3], ref=(q[0], q[1] + .5, q[2] - .3), sway=.15)
        k += 1
    canale(M, F, C)
    rome.lantern(N, L - 2.55, 2.75, M, G)


def canale(M, F, C):
    """小窓のむこう。色のちがう家のあいだを、水がのびていく"""
    E = Wall((XA + 1.2, YN + .3, 0), (1, 0, 0)); O = Wall((XB - 1.2, 27, 0), (-1, 0, 0))
    y = 0.0
    for i, (w, h, m) in enumerate(((7.0, 7.2, 'rosso'), (7.4, 6.2, 'ocra'), (8.4, 7.6, 'rosa'))):
        A = Wall(E.p(y, 0), E.n)
        facade(A, w, h, [K.finestra(A, a, z, .8, 1.25, M, G, k=i + int(a), open_=None if a > 4 else (4, 10)) for a in (1.8, 5.0) for z in (.5, 3.4)], M[m], G, base=Z - .1)
        K.tetto(M, G, A, 0, w, h)
        y += w
    y = 0.0
    for i, (w, h, m) in enumerate(((8.4, 6.6, 'arancio'), (7.4, 7.6, 'rosa'), (7.2, 6.4, 'rosso'))):
        A = Wall(O.p(y, 0), O.n)
        facade(A, w, h, [K.finestra(A, a, z, .8, 1.25, M, G, k=i + int(a), open_=None if a < 3 else (4, 10)) for a in (1.8, 5.0) for z in (.5, 3.4)], M[m], G, base=Z - .1)
        K.tetto(M, G, A, 0, w, h)
        y += w
    # おくの橋と家
    B = Wall((XA + 1.2, 23.0, 0), (0, -1, 0)); w = XB - XA - 2.4
    facade(B, w, .95, [dict(u0=.5, u1=w - .5, v0=Z, v1=.45, arch=1.55, depth=2.0, sill=False)], M['mattone'], G, base=Z - .1)
    B.box((-.05, w + .05), (.95, 1.08), (-.3, .06), M['chianca'], G)
    H = Wall((XA + 1.2, 26.9, 0), (0, -1, 0)); facade(H, w, 6.0, [K.finestra(H, a, 2.6, .9, 1.4, M, G, k=k) for k, a in enumerate((1.7, w - 1.7))], M['crema'], G, base=Z); K.tetto(M, G, H, 0, w, 6.0)
    K.stesa(C, (XA + 1.3, 11.5, 3.0), (XB - 1.3, 11.5, 3.1), seed=3)
    for i in range(9):
        a, x, n = (6.2 + i * 1.7, XA + 1.3, 1) if i % 2 else (6.8 + i * 1.6, XB - 1.3, -1)
        F.card((x + n * .12, a, .45 + .1 * math.sin(i)), Vector((n, -.6, .4)), .50, ('geranium', 'boug_a')[i % 2], ref=(x, a, 0), sway=.3)
    with K.put((9.6, 9.2, Z + .02), 1.35, .95):
        K.rowboat(M, 'verde' if 'verde' in M else 'red', 'white', 3.0, .60)


# ================================================================ 食べ物
def prosciutto(M, x, y, z, s=1.0, mat='prosc', yaw=0.0):
    """つるした生ハム"""
    o = lathe([(0, -.62), (.10, -.58), (.155, -.42), (.150, -.28), (.085, -.12), (.045, -.03), (.05, 0), (0, .01)], (0, 0, 0), M[mat], G, 9, sx=1.0, sy=.62)
    o.matrix_world = Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Scale(s, 4)
    tube([(x, y, z), (x, y, z + .10)], .008, M['straw'], G, 3)


def salame(M, x, y, z, h=.42, r=.045, mat='ragu'):
    lathe([(0, -h), (r * .8, -h + .03), (r, -h * .6), (r, -h * .3), (r * .7, -.03), (0, 0)], (x, y, z), M[mat], G, 7)


def mortadella(M, x, y, z, r=.19, L=.62, yaw=0.0):
    """横にねかせた大きなモルタデッラ。切り口に、脂のかけら"""
    T = Matrix.Translation((x, y, z + r)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X')
    o = lathe([(0, -L / 2), (r * .7, -L / 2 + .02), (r * .97, -L / 2 + .10), (r, 0), (r, L / 2), (0, L / 2)], (0, 0, 0), M['morta'], G, 16); bl.sharp(o, 40); o.matrix_world = T
    o = lathe([(r + .004, -L / 2 + .12), (r + .004, L / 2 - .02), (r - .008, L / 2 + .003), (r - .02, L / 2 + .003)], (0, 0, 0), M['prosc'], G, 16); o.matrix_world = T
    Lp = K.Lump(); rr = np.random.default_rng(int(x * 10))
    for i in range(11):
        a, q, e = i * 2.4, r * .80 * math.sqrt((i + .4) / 11), .016 + .006 * rr.uniform()
        Lp.box((math.cos(a) * q - e, math.sin(a) * q - e, L / 2), (math.cos(a) * q + e, math.sin(a) * q + e, L / 2 + .004), M['lardo'], T=T, skip='-z')
    Lp.done('lardelli')


def forma(M, x, y, z, r=.25, h=.17, mat='cacio', cut=False, seg=16):
    """大きなチーズ。cut=True は、くさびを切りとった形"""
    if not cut:
        lathe([(0, 0), (r * .96, 0), (r * 1.02, h * .3), (r * 1.02, h * .7), (r * .96, h), (0, h)], (x, y, z), M[mat], G, seg)
        return
    a0, a1, n = -math.pi * .5 + .45, math.pi * 1.5 - .45, 14
    v = [(x, y, z), (x, y, z + h)]
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        v += [(x + math.cos(a) * r, y + math.sin(a) * r, z), (x + math.cos(a) * r, y + math.sin(a) * r, z + h)]
    mesh('forma', v, [(2 + 2 * i, 4 + 2 * i, 5 + 2 * i, 3 + 2 * i) for i in range(n)] + [(1, 3 + 2 * i, 5 + 2 * i) for i in range(n)], M[mat], G)
    k = 2 + 2 * n
    mesh('taglio', [v[0], v[1], v[2], v[3], v[k], v[k + 1]], [(0, 2, 3, 1), (4, 0, 1, 5)], M['cacio_c'], G)


def banco(M, x0, x1, y0, y1, h=.56, mat='bordo', pali=2.25):
    """店先の台。木の天板と、色板の前かけ、日よけの柱"""
    L = K.Lump()
    L.box((x0, y0, h - .07), (x1, y1, h), M['wood'])
    L.box((x0 + .04, y0 + .01, 0), (x1 - .04, y0 + .05, h - .07), M[mat]); L.box((x0 + .04, y0 + .05, 0), (x0 + .08, y1, h - .07), M[mat]); L.box((x1 - .08, y0 + .05, 0), (x1 - .04, y1, h - .07), M[mat])
    if pali:
        for a in (x0 + .04, x1 - .04):
            L.box((a - .03, y0 - .32, 0), (a + .03, y0 - .26, pali), M['wood_d'], skip='-z')
    L.done('banco')
    rome.cbox((x0 - .05, y0 - .1), (x1 + .05, Y0))


def salumeria(M, F, C):
    """ハムの店"""
    x0, x1, y = 13.9, 17.1, 6.35
    banco(M, x0, x1, y, y + .85)
    K.tenda(M, G, x0 - .15, x1 + .15, y - .45, Y0 - .05, 2.28, 2.95, a='white', b='bordo', n=13)
    mortadella(M, 14.75, y + .42, .56, .23, .74, .12); mortadella(M, 15.45, y + .45, .56, .17, .62, -.08)
    box((15.95, y + .12, .56), (16.85, y + .62, .585), M['wood'], G)
    L = K.Lump()                                       # うすく切ってたたんだモルタデッラ
    for i in range(10):
        T = Matrix.Translation((16.10 + (i % 5) * .15, y + .25 + (i // 5) * .20, .588)) @ Matrix.Rotation(i * 1.3, 4, 'Z') @ Matrix.Rotation(.25, 4, 'X')
        L.box((-.075, -.06, 0), (.075, .06, .014), M['morta'], T=T); L.box((-.03, -.02, .014), (-.008, .002, .017), M['lardo'], T=T); L.box((.02, .01, .014), (.042, .032, .017), M['lardo'], T=T)
    L.done('fette')
    tube([(x0 + .1, y + .30, 2.18), (x1 - .1, y + .30, 2.18)], .022, M['iron'], G, 5)
    for i, a in enumerate(np.linspace(x0 + .32, x1 - .32, 8)):
        if i % 3 == 2:
            salame(M, a, y + .30, 2.16)
        else:
            prosciutto(M, a, y + .30, 2.08, .92, yaw=.3 * (i % 2))
    rome.point('mortadella', 15.1, y - .1)


def formaggi(M, F, C):
    """チーズの店。まるい大きなチーズの山"""
    x0, x1, y = 20.0, 23.0, 6.35
    banco(M, x0, x1, y, y + .85, mat='verde')
    K.tenda(M, G, x0 - .15, x1 + .15, y - .45, Y0 - .05, 2.28, 2.95, a='white', b='verde', n=11)
    for a, b, k in ((20.42, .56, 3), (20.98, .60, 2)):
        for i in range(k):
            forma(M, a + .02 * (i % 2), y + b, .56 + i * .185, .26)
    forma(M, 21.68, y + .40, .56, .27, .19, cut=True)
    for i, (a, b) in enumerate(((22.25, .25), (22.55, .25), (22.40, .52), (22.74, .52))):
        forma(M, a, y + b, .56, .115, .09, 'cacio_c' if i % 2 else 'ivory', seg=10)
    L = K.Lump()                                       # 切り分けたひとかけ
    L.add([(21.42, y + .06, .56), (21.72, y + .02, .56), (21.60, y + .16, .56), (21.42, y + .06, .66), (21.72, y + .02, .66), (21.60, y + .16, .66)], [(3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4)], M['cacio_c'])
    L.done('spicchio')
    rome.point('formaggi', 21.5, y - .1)
    for i, (a, z) in enumerate(((23.55, 0), (23.52, .19), (23.57, .38))):   # 台の横に積んだ、大きなチーズ
        forma(M, a, 6.75, z, .33, .185)
    rome.ccyl((23.55, 6.75), .4)


def nido(M, x, y, z, mat='pasta'):
    """タリアテッレの巣"""
    for k, (r, h) in enumerate(((.105, .0), (.080, .035), (.050, .055))):
        lathe([(r, h), (r * 1.08, h + .022), (r * .86, h + .042), (r * .55, h + .030)], (x, y, z), M[mat], G, 9)


def tortellino(L, M, x, y, z, a):
    """指輪の形の、小さなパスタ"""
    T = Matrix.Translation((x, y, z)) @ Matrix.Rotation(a, 4, 'Z')
    n, v = 7, []
    for i in range(n):
        q = 2 * math.pi * i / n; w = .021 if i else .034
        for k in range(4):
            e = math.pi / 2 * k + .8
            r = .032 + math.cos(e) * w * .62
            v.append(T @ Vector((math.sin(q) * r, -math.cos(q) * r, .018 + math.sin(e) * w * .75)))
    L.add(v, [(i * 4 + k, ((i + 1) % n) * 4 + k, ((i + 1) % n) * 4 + (k + 1) % 4, i * 4 + (k + 1) % 4) for i in range(n) for k in range(4)], M['pasta'])


def pastaia(M, F, C):
    """パスタの店。粉をふった台に、トルテッリーニと、巣の形のタリアテッレ"""
    x0, x1, y = 25.3, 28.1, 6.35
    banco(M, x0, x1, y, y + .85, mat='ocra')
    K.tenda(M, G, x0 - .15, x1 + .15, y - .45, Y0 - .05, 2.28, 2.95, a='white', b='arancio', n=11)
    box((x0 + .08, y + .06, .56), (x1 - .08, y + .78, .572), M['straw'], G)
    r = np.random.default_rng(4); L = K.Lump()
    for i in range(34):
        tortellino(L, M, x0 + .22 + (i % 9) * .125 + r.normal(0, .012), y + .16 + (i // 9) * .15 + r.normal(0, .012), .573, r.uniform(-.6, .6))
    L.done('tortellini')
    for i in range(8):
        nido(M, x0 + 1.60 + (i % 4) * .29, y + .24 + (i // 4) * .30, .572, 'pastav' if i in (2, 5) else 'pasta')
    # うしろの棒に干した、長いパスタ
    tube([(x0 + .3, Y0 - .30, 1.98), (x1 - .3, Y0 - .30, 1.98)], .02, M['wood'], G, 5)
    L = K.Lump()
    for i in range(20):
        a = x0 + .42 + i * .102
        L.box((a, Y0 - .325, 1.36 + .05 * math.sin(i * 1.7)), (a + .055, Y0 - .275, 2.0), M['pasta'])
    L.done('tagliatelle')
    rome.point('tortellini', 26.0, y - .1)


def nonna(M, F, C, W, u):
    """ラグーのなべの窓。台に、緑のラザニア"""
    x = W.o.x + u if hasattr(W, 'o') else W.p(u, 0).x
    L = K.Lump()
    L.box((x - .95, Y0 - .42, .86), (x + .95, Y0 + .24, .94), M['wood'])
    for s in (-.80, .80):
        L.box((x + s - .05, Y0 - .36, .60), (x + s + .05, Y0, .86), M['wood_d'])
    L.done('davanzale')
    lathe([(0, .94), (.24, .94), (.27, 1.0), (.27, 1.24), (.29, 1.26), (.25, 1.26), (.245, 1.17), (0, 1.17)], (x - .45, Y0 - .14, 0), M['brass'], G, 16)
    lathe([(.243, 1.19), (0, 1.195)], (x - .45, Y0 - .14, 0), M['ragu'], G, 14)
    for s in (-1, 1):
        tube([(x - .45 + s * .27, Y0 - .20, 1.18), (x - .45 + s * .34, Y0 - .14, 1.20), (x - .45 + s * .27, Y0 - .08, 1.18)], .014, M['brass'], G, 4)
    tube([(x - .40, Y0 - .10, 1.18), (x - .28, Y0 - .02, 1.50)], .016, M['wood'], G, 5)
    # ラザニア。緑の生地とラグーの、何枚もの重なり
    L = K.Lump()
    a0, a1, b0, b1 = x + .12, x + .72, Y0 - .34, Y0 + .02
    L.box((a0 - .05, b0 - .02, .94), (a1 + .05, b1 + .04, .965), M['white'])
    for i in range(6):
        z = .965 + i * .030
        L.box((a0, b0, z), (a1, b1, z + .018), M['pastav']); L.box((a0 + .006, b0 + .006, z + .018), (a1 - .006, b1 - .006, z + .030), M['ragu' if i % 2 else 'lardo'])
    L.box((a0 - .004, b0 - .004, 1.145), (a1 + .004, b1 + .004, 1.160), M['pane'])
    L.done('lasagne')
    rome.point('ragu', x - .3, Y0 - .45); rome.point('lasagne', x + .55, Y0 - .45)
    rome.cbox((x - 1, Y0 - .45), (x + 1, Y0))


def botteghe(M, F, C):
    """市場の北の家なみ"""
    H = ((XB, 18.6, 6.9, 'rosso'), (18.6, 24.2, 7.7, 'ocra'), (24.2, 29.0, 6.7, 'arancio'), (29.0, X1, 7.4, 'rosa'))
    for i, (a, b, h, m) in enumerate(H):
        W = Wall((a, Y0, 0), (0, -1, 0)); w = b - a
        if i == 3:
            u = 1.95
            W.quad((u - .72, u + .72), (.94, 2.25), -.38, M['buio'], G)
            holes = [dict(u0=u - .72, u1=u + .72, v0=.94, v1=2.25, arch=.35, depth=.38), K.porta(W, 4.35, 1.05, 2.1, M, G, 'verde', arch=.3)]
            nonna(M, F, C, W, u)
        else:
            c = (2.6, 2.9, 2.5)[i]
            W.quad((c - 1.35, c + 1.35), (0, 2.75), -.38, M['buio'], G)
            holes = [dict(u0=c - 1.35, u1=c + 1.35, v0=0, v1=2.75, arch=.6, depth=.38, sill=False)]
        holes += [K.finestra(W, w * t, 4.1, .82, 1.35, M, G, k=i + k, mat=('verde', 'bruno')[i % 2]) for k, t in enumerate((.27, .73))]
        K.casa(M, G, (a, Y0), (0, -1), w, h, holes, m)
        if i in (1, 3):
            K.balcone(W, w * .27, 4.07, 1.6, M, G, F, seed=i)
    for x, h0, h1, m in ((18.6, 6.9, 7.7, 'ocra'), (24.2, 7.7, 6.7, 'ocra'), (29.0, 6.7, 7.4, 'rosa')):     # となりの家との高さの差
        s = h1 > h0
        Q = Wall((x, Y0 + 2.2, 0), (-1, 0, 0)) if s else Wall((x, Y0, 0), (1, 0, 0))
        Q.quad((0, 2.2), (min(h0, h1), max(h0, h1) + .2), 0, M[m], G)
    rome.cbox((XB, Y0), (X1, Y0 + 3))
    O = Wall((XB, YN, 0), (1, 0, 0))                   # 橋の家の、市場へ向く面
    K.casa(M, G, (XB, YN), (1, 0), Y0 - YN, 7.0, [K.finestra(O, 2.0, 4.2, .8, 1.35, M, G, k=2)], 'arancio')
    # 東のはし。夕方の通りの口
    V = P.VOLTA
    E = Wall((X1, Y0, 0), (-1, 0, 0))
    L, q = Y0 - V['ys'], Y0 - V['yn'] + .05
    K.casa(M, G, (X1, Y0), (-1, 0), q, V['h'], [K.finestra(E, 2.6, 4.3, .8, 1.3, M, G, k=1), K.finestra(E, 2.6, 1.15, .8, 1.15, M, G, k=0)], 'mattone')
    B = Wall((X1, V['yn'] - .05, 0), (-1, 0, 0))
    K.portico(M, G, E, q, L, V['z'], V['h'], [K.finestra(B, u, 4.7, .8, 1.15, M, G, k=k) for k, u in ((1, 1.7), (2, 4.7))], jamb=q, mat='mattone')


def piazza(M, F, C):
    kit.chess_table(18.4, 3.3, M, G, legs='iron')
    kit.chess_table(28.6, 3.4, M, G, legs='iron', seats=('stool', None))
    for a, b in (((14, 6.7, 4.6), (20.5, 6.7, 5.0)), ((21.6, 6.7, 5.0), (28.4, 6.7, 4.6))):
        kit.bunting(C, a, b, sag=.4, n=15)
    # 荷。たる、箱、いもと、玉ねぎ
    K.botte(M, G, 24.65, 7.0); K.botte(M, G, 33.75, 6.9); K.botte(M, G, 33.7, 6.15)
    L = K.Lump(); r = np.random.default_rng(2)
    for x, y, z, yaw, m in ((18.05, 6.55, 0, .05, 'pomo'), (18.08, 7.15, 0, -.04, 'foglia'), (18.85, 6.6, 0, -.08, 'ragu'), (18.85, 7.15, 0, .1, 'pomo')):
        T = K.cassa(M, L, x, y, z=z, yaw=yaw, h=.34)
        for i in range(12):
            p = T @ Vector((-.22 + (i % 4) * .145, -.13 + (i // 4) * .13, .30 + r.uniform(0, .02)))
            sphere(tuple(p), .062, M[m], G, 6, 4, (1, 1, .85))
    L.done('casse'); rome.cbox((17.7, 6.3), (19.2, Y0))
    K.vaso(M, F, 13.25, 4.4, 'olive_a', r=.24, h=.40, seed=4)
    K.vaso(M, F, 34.0, 3.35, 'geranium', seed=6)
    K.stesa(C, (24.6, Y0 - .5, 5.75), (28.6, Y0 - .5, 5.8), seed=9)


def build(M, F, C):
    K.begin(M, G)
    ponte(M, F, C)
    botteghe(M, F, C)
    salumeria(M, F, C)
    formaggi(M, F, C)
    pastaia(M, F, C)
    piazza(M, F, C)
