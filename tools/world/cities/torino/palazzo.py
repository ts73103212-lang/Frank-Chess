"""王宮前の広場。朝もやの中に、白い王宮、金の穂先の鉄さく、8枚の敷石。東のはしは、昼の街へぬける暗い通り（通りの形は galleria.py）。"""
import math
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh

K = plan.load('comune')
P = plan.load('plan')
G = 'palazzo'
V = P.PASSAGGIO
CAMS = {'p_wide': ((-2, -16, 6.0), (0, 10, 3.6), 56, 0)}
XO, XE = -15.8, 15.6                              # 王宮の西と東のはし


def reggia(M, F, C):
    """王宮。3段のならんだ窓、まん中に門とバルコニー、屋上の手すりとつぼ"""
    y, h = P.FACCIATA, 10.4
    W = Wall((XO, y, 0), (0, -1, 0)); w = XE - XO
    L = K.Lump(); holes = []
    n = 15; c = w / 2; step = 2.02
    for i in range(n):
        u = c + (i - n // 2) * step
        k = i - n // 2
        if k == 0:
            holes.append(K.porta(W, u, 1.7, 2.75, M, G, 'verde', arch=.75, steps=1, depth=.3))
            holes.append(K.vetro(W, L, M, G, u, 4.15, 1.15, 2.1, 1, cappello=2, stipite=.16))
        else:
            holes.append(K.vetro(W, L, M, G, u, .95, .82, 1.65, i, stipite=.11))
            holes.append(K.vetro(W, L, M, G, u, 4.15, .92, 1.95, i + 1, cappello=2 if i % 2 else 1, stipite=.11))
        holes.append(K.vetro(W, L, M, G, u, 7.75, .82, 1.15, i + 2, stipite=.11))
    K.muro(M, G, W, w, h, holes, 'calce2', zoc=.70)
    K.fascia(M, G, W, 0, w, 3.36, .20, .12); K.fascia(M, G, W, 0, w, 7.02, .14, .08)
    for k in (-1.5, 1.5, -7.45, 7.45):             # つけ柱（まん中と両はしを、はっきりさせる）
        u = c + k * step
        for a, b in ((.7, 3.36), (3.56, 7.02), (7.16, h - .24)):
            L.box(W.p(u - .17, a, -.02), W.p(u + .17, b, .09), M['chianca'])
    # まん中のバルコニー
    L.box(W.p(c - 1.5, 3.50, 0), W.p(c + 1.5, 3.66, .85), M['chianca'])
    for s in (-1, 1):
        L.box(W.p(c + s * 1.15 - .12, 2.95, 0), W.p(c + s * 1.15 + .12, 3.50, .60), M['chianca'])
    K.ringhiera(M, G, W, c - 1.45, c + 1.45, 3.66, .72, .80, .15)
    # 屋上の手すり
    for a in np.arange(0, w - .1, step * 2):
        b = min(w, a + step * 2)
        L.box(W.p(a, h + .14, -.25), W.p(b, h + .24, .05), M['calce2']); L.box(W.p(a, h + .72, -.27), W.p(b, h + .84, .07), M['chianca'])
        m = 9
        for i in range(m):
            q = a + (b - a) * (i + .5) / m
            L.box(W.p(q - .07, h + .24, -.17), W.p(q + .07, h + .72, -.03), M['calce2'], skip='-z +z')
        L.box(W.p(a - .19, h + .14, -.32), W.p(a + .19, h + .92, .12), M['calce2'])
    L.done('reggia')
    for a in np.arange(step * 2, w - 1, step * 4):
        lathe([(0, 0), (.13, 0), (.07, .10), (.17, .28), (.20, .40), (.12, .52), (.15, .58), (0, .66)], W.p(a, h + .92, -.10), M['chianca'], G, 9)
    kit.dog_statue(tuple(W.p(c, h + .92, -.12)), 0, 1.75, M, G, 'marble', tris=700, wings=False)
    K.bandiere(M, G, C, W, [c + k * step for k in (-6, -4, -2, 2, 4, 6)], 3.76)
    # 奥の屋根
    mesh('tetto', [W.p(0, h + .3, -.6), W.p(w, h + .3, -.6), W.p(w - 1.5, h + 2.2, -4), W.p(1.5, h + 2.2, -4)], [(0, 1, 2, 3)], M['ardesia'], G)


def cancellata(M, F, C):
    """金の穂先の鉄さく。まん中に、犬の像がのった門柱"""
    y = P.CANCELLO
    def tratto(x0, x1):
        n = max(1, round((x1 - x0) / 3.3))
        for i in range(n):
            a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
            L = K.Lump()
            L.box((a, y - .16, 0), (b, y + .16, .42), M['zoc'], skip='-z'); L.box((a, y - .20, .42), (b, y + .20, .50), M['chianca'])
            for z in (.62, 1.98):
                L.box((a, y - .022, z), (b, y + .022, z + .05), M['ferro'])
            m = round((b - a) / .30)
            for k in range(m):
                x = a + (b - a) * (k + .5) / m
                L.box((x - .015, y - .015, .50), (x + .015, y + .015, 2.30), M['ferro'], skip='-z +z')
                L.add([(x - .04, y - .02, 2.30), (x + .04, y - .02, 2.30), (x, y - .02, 2.52), (x, y + .02, 2.34)], [(0, 1, 2), (1, 3, 2), (3, 0, 2)], M['oro'])
            L.box((a - .11, y - .13, .50), (a + .11, y + .13, 2.42), M['ferro'])
            L.done('cancello')
            lathe([(.13, 0), (.05, .05), (.11, .14), (.11, .22), (0, .34)], (a, y, 2.42), M['oro'], G, 7)
    tratto(-13.2, -2.45); tratto(2.45, XE - .1)
    for s in (-1, 1):
        x = s * 2.15
        K.slab((x - .44, y - .44, 0), (x + .44, y + .44, .32), M['chianca'], .03)
        box((x - .34, y - .34, .32), (x + .34, y + .34, 2.15), M['calce2'], G)
        K.slab((x - .46, y - .46, 2.15), (x + .46, y + .46, 2.36), M['chianca'], .04, under=True)
        kit.dog_statue((x, y, 2.36), -s * .5, 1.35, M, G, 'bronzo', tris=900, wings=False)
        # 半びらきの門
        A = Wall((s * 1.80, y, 0), (-s * .82, -.57, 0) if s < 0 else (-.82, -.57, 0))
    L = K.Lump()                                   # 閉じた門扉。先は、たたかい終わるまで番犬の持ち場
    for s in (-1, 1):
        for z in (.10, .95, 2.00):
            L.box((min(0, s * 1.80), y - .02, z), (max(0, s * 1.80), y + .02, z + .06), M['ferro'])
        for i in range(8):
            x = s * (.10 + i * .23); t = 2.35 + .34 * math.cos(x / 1.8 * math.pi / 2)
            L.box((x - .016, y - .016, .10), (x + .016, y + .016, t), M['ferro'], skip='-z +z')
            L.add([(x - .045, y - .02, t), (x + .045, y - .02, t), (x, y - .02, t + .24), (x, y + .02, t + .05)], [(0, 1, 2), (1, 3, 2), (3, 0, 2)], M['oro'])
    L.done('porta')
    for s in (-1, 1):
        mesh('stemma', [(s * .9 + .30 * math.cos(a), y - .05, 1.50 + .30 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 13)[:-1]], [tuple(range(12))], M['oro'], G)
        kit.piece('k', (s * .9, y - .05, 1.28), .42, M, G, 'marble', tris=160)
    rome.cbox((-13.4, y - .35), (XE, y + 1)); rome.cbox((-2.7, y - .6), (-1.6, y)); rome.cbox((1.6, y - .6), (2.7, y))
    rome.point('cancello', 0, 9.9)


def stazione(M, F, C):
    """白い小さな停車場。ミラノへの汽車が出る"""
    x0, x1, y, h = -20.4, -13.9, 11.0, 4.3
    W = Wall((x0, y, 0), (0, -1, 0)); w = x1 - x0
    L = K.Lump()
    ho = [K.vetro(W, L, M, G, u, .85, .95, 1.65, i, tondo=.40, stipite=.10) for i, u in enumerate((1.15, 5.35))]
    ho.append(K.porta(W, w / 2, 1.35, 2.55, M, G, 'verde', arch=.6))
    K.muro(M, G, W, w, h, ho, 'calce', zoc=.55)
    L.done('st')
    K.insegna(M, G, W, w / 2, 3.06, 3.4, .62, 'stazione')
    E = Wall((x1, y, 0), (1, 0, 0)); K.muro(M, G, E, 5.0, h, [], 'calce', zoc=.55)
    K.tetto(M, G, W, -.2, w + .2, h, 1.3, 2.6)
    # とけい
    c = W.p(w / 2, h + .62, .30)
    box((c.x - .52, c.y - .02, h), (c.x + .52, c.y + .5, h + 1.25), M['calce'], G)
    for r, m, d in ((.42, 'oro', .03), (.36, 'crema', .04)):
        mesh('orologio', [(c.x + r * math.cos(a), c.y - .02 - d, c.z + r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 21)[:-1]], [tuple(range(20))], M[m], G)
    q = K.Lump()
    q.box((c.x - .02, c.y - .075, c.z), (c.x + .02, c.y - .065, c.z + .28), M['black']); q.box((c.x, c.y - .075, c.z - .02), (c.x + .20, c.y - .065, c.z + .02), M['black']); q.done('lancette')
    K.lampione(M, G, x1 - .2, y - .55, 2.7, bracci=0)
    rome.cbox((x0 - 2, y - .15), (x1 + .4, y + 3))
    rome.point('stazione', x0 + w / 2 + 2.6, y - .9)
    K.fermata(M, G, -7.5, 11.2)
    rome.point('tram_reale', -6.9, 10.4)


def ali(M, F, C):
    """西の家と、東の館（まん中に、昼の街へぬける口）"""
    W = Wall((-21.0, -12.5, 0), (1, 0, 0)); L = K.Lump(); h, w = 7.4, 24.5
    ho = []
    for i in range(10):
        u = 1.6 + i * 2.36
        ho.append(K.vetro(W, L, M, G, u, 1.0, .85, 1.55, i)); ho.append(K.vetro(W, L, M, G, u, 4.35, .85, 1.70, i + 1, cappello=1))
    K.muro(M, G, W, w, h, ho, 'calce'); K.fascia(M, G, W, 0, w, 3.4, .16, .10); K.tetto(M, G, W, 0, w, h + .14)
    rome.cbox((-23, -14), (-20.8, 14))
    # 東
    yb = P.FACCIATA; E = Wall((XE, yb, 0), (-1, 0, 0)); h = V['h']
    a, b = yb - V['yn'], yb - V['ys']                     # 口の左と右
    ho = []
    for i in range(6):
        u = 1.5 + i * 2.55
        ho.append(K.vetro(E, L, M, G, u, .95, .85, 1.65, i)); ho.append(K.vetro(E, L, M, G, u, 4.15, .85, 1.45, i + 1, cappello=1))
    K.muro(M, G, E, a, h, ho, 'calce')
    Q = Wall(E.p(a, 0), (-1, 0, 0)); q = b - a
    ho = [K.vetro(Q, L, M, G, u, 4.75, .85, 1.0, i) for i, u in enumerate((1.4, 3.3, 5.1))]
    K.muro(M, G, Q, q, h, ho, 'calce', zoc=0, base=V['z'])
    Q.box((0, q), (V['z'] - .02, V['z'] + .24), (-.04, .09), M['chianca'], G)
    E.box((a - .02, a + .02), (0, V['z']), (-.34, .0), M['forte'], G)
    L.box(E.p(a - .30, 0, -.02), E.p(a - .02, V['z'], .10), M['chianca'])
    L.done('ali')


def piazza(M, F, C):
    # ゴールの絵。石だたみに白い線、線のうしろに、白い枠とあみ
    x, y0, y1 = P.PORTA[0], P.PORTA[1], P.RETE
    L = K.Lump(); z = .006; b = .035
    r = lambda a, c, d, e: L.quad([(a, c, z), (d, c, z), (d, e, z), (a, e, z)], M['chalk'])  # noqa: E731
    r(x - 3.3, y1 - b, x + 3.3, y1 + b); r(x - 3.3, y1 - 2.4, x - 3.3 + 2 * b, y1 - b); r(x + 3.3 - 2 * b, y1 - 2.4, x + 3.3, y1 - b); r(x - 3.3, y1 - 2.4 - 2 * b, x + 3.3, y1 - 2.4)
    n = 20
    for i in range(n):                             # ペナルティのまわりの、まるい線
        t0, t1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        c = (x, y0)
        p = [(c[0] + math.cos(t) * q, c[1] + math.sin(t) * q, z) for t, q in ((t0, 1.86), (t1, 1.86), (t1, 1.93), (t0, 1.93))]
        L.quad(p[::-1] if False else [p[3], p[2], p[1], p[0]][::-1], M['chalk'])
    L.done('righe')
    gx, h = 2.2, 2.05
    for s in (-1, 1):
        lathe([(.055, 0), (.055, h)], (x + s * gx, y1 + .10, 0), M['white'], G, 8)
        tube([(x + s * gx, y1 + .10, h), (x + s * gx, y1 + .75, h - .1), (x + s * gx, y1 + 1.15, .02)], .02, M['white'], G, 5)
    tube([(x - gx, y1 + .10, h), (x + gx, y1 + .10, h)], .055, M['white'], G, 8)
    N = K.Lump(); t = .011
    for i in range(15):                            # あみ
        u = x - gx + 2 * gx * i / 14
        N.add([(u - t, y1 + .75, h - .1), (u + t, y1 + .75, h - .1), (u + t, y1 + 1.15, .02), (u - t, y1 + 1.15, .02)], [(3, 2, 1, 0)], M['white'])
    for i in range(8):
        q = i / 8; yy, zz = y1 + .75 + .40 * q, (h - .1) * (1 - q) + .02 * q
        N.add([(x - gx, yy, zz - t), (x + gx, yy, zz - t), (x + gx, yy, zz + t), (x - gx, yy, zz + t)], [(0, 1, 2, 3)], M['white'])
    N.done('rete')
    rome.cbox((x - gx - .1, y1 + .02), (x + gx + .1, y1 + 1.3))
    # 東のすみ。長いす、鉢、トレット
    K.toret(M, 12.7, 5.6, G, 0)
    rome.point('toret1', 12.7, 5.2)
    for yy in (4.0, 9.2):
        K.vaso(M, F, 14.5, yy, ('bush_a',), .36, .52, 16, .46, .34, seed=int(yy), mat='chianca', collide=False)
    K.bench(M, 13.9, 7.7, -math.pi / 2)
    rome.cbox((13.4, 2.7), (15.8, 12.2))
    for lx, ly in ((-5.6, 10.9), (9.6, 10.9), (-16.6, 4.6)):
        K.lampione(M, G, lx, ly, 3.2, lit=True)
        kit.lamp_light((lx, ly - .35, 2.9), 16)
    for lx in (3.35, -3.35):                       # 門の両わきの、まるく刈った木
        K.vaso(M, F, lx, 11.25, ('bush_a', 'bush_b'), .40, .50, 34, .44, .52, seed=3, mat='chianca')
    kit.chess_table(*P.VENUES['cancello']['at'], M, G, top='marble', legs='stone')
    # はり紙の立て札
    with K.put((3.9, 10.75, 0), 0):
        S = Wall((0, 0, 0), (0, -1, 0))
    kit.bunting(C, (-13.9, 10.8, 4.0), (-5.6, 10.9, 3.1), sag=.5, n=18); kit.bunting(C, (9.6, 10.9, 3.1), (15.5, 8.0, 5.2), sag=.5, n=14)
    K.binari(M, G, -20.6, -5.0, 9.6 + .9)


def build(M, F, C):
    K.begin(M, G)
    reggia(M, F, C); cancellata(M, F, C); stazione(M, F, C); ali(M, F, C); piazza(M, F, C)


def far(pan, M, layer):
    plan.load('orizzonte').mattino(pan, M)
