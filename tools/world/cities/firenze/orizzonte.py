"""フィレンツェの遠景2枚。昼の川べり（方位 +4度に大聖堂）と、丘の上から見る夕焼けの街。
川の色は、ゲームの水面と同じ式で出す（cities/bari/orizzonte.py の mare を借りる）。
"""
import math
import numpy as np
import bpy
import bl
import plan
from bl import lathe, mesh
from cities.bari import orizzonte as O
from mathutils import Vector

P = plan.load('plan')
r = np.random.default_rng(57)


def assi(pan, az, d, s, base):
    """方位 az・距離 d に、こちらを向けて置くための座標"""
    c = pan.pol(az, d, base); a = math.radians(-az)
    X, Y = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    return lambda x, y, z: tuple(c + X * x * s + Y * y * s + Vector((0, 0, z * s)))


def blocco(Q, x0, x1, y0, y1, z0, z1, m, tetto=None, alto=0.0):
    v = [Q(x0, y0, z0), Q(x1, y0, z0), Q(x1, y1, z0), Q(x0, y1, z0), Q(x0, y0, z1), Q(x1, y0, z1), Q(x1, y1, z1), Q(x0, y1, z1)]
    mesh('b', v, [(0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7), (4, 5, 6, 7)], m, 'far')
    if tetto:                                      # 東西にのびる切妻
        e, ym = .04, (y0 + y1) / 2
        mesh('t', [Q(x0 - e, y0 - e, z1), Q(x1 + e, y0 - e, z1), Q(x1 + e, ym, z1 + alto), Q(x0 - e, ym, z1 + alto), Q(x0 - e, y1 + e, z1), Q(x1 + e, y1 + e, z1)], [(0, 1, 2, 3), (3, 2, 5, 4), (0, 3, 4), (1, 5, 2)], tetto, 'far')


def foro(Q, x, z, w, h, m, y=-.01, arco=True):
    n = 8
    p = [Q(x - w, y, z), Q(x + w, y, z)] + ([Q(x + w * math.cos(math.pi * i / n), y, z + h - w + w * math.sin(math.pi * i / n)) for i in range(n + 1)] if arco else [Q(x + w, y, z + h), Q(x - w, y, z + h)])
    mesh('w', p, [tuple(range(len(p)))], m, 'far')


def duomo(pan, az, d, s, base, W):
    """花の聖母大聖堂。八角の丸屋根と、左に長い身廊、左手前に四角い鐘楼"""
    Q = assi(pan, az, d, s, base)
    bianco, verde, tegola, tegola2, buio, oro = (W[k] for k in ('bianco', 'marmo', 'tegola', 'tegola2', 'buio', 'oro'))

    def ott(z0, r0, z1, r1, m, cy=1.0, cx=0.0):
        a = [math.pi / 8 + math.pi / 4 * i for i in range(8)]
        v = [Q(cx + math.cos(t) * q, cy + math.sin(t) * q, z) for z, q in ((z0, r0), (z1, r1)) for t in a]
        mesh('o', v, [(i, (i + 1) % 8, 8 + (i + 1) % 8, 8 + i) for i in range(8)], m, 'far')
    # 身廊と、まわりの低い礼拝堂
    blocco(Q, -3.3, -.6, .45, 1.55, -1, 1.02, bianco, tegola, .30)
    blocco(Q, -3.3, -.6, .02, 1.95, -1, .62, bianco); mesh('t', [Q(-3.34, -.04, .62), Q(-.6, -.04, .62), Q(-.6, .45, .78), Q(-3.34, .45, .78)], [(0, 1, 2, 3)], tegola, 'far')
    for x in (-3.0, -2.35, -1.7, -1.05):
        foro(Q, x, .02, .075, .42, buio, .01); foro(Q, x, .84, .055, .11, buio, .44, False)
    for z in (.50, -.05):
        blocco(Q, -3.32, -.6, .0, .1, z, z + .035, verde)
    for cx, cy, q in ((0, .16, .62), (.92, 1.0, .62), (-.55, .10, .30), (.62, .18, .30)):          # 八角の半円の間
        ott(-1, q, .80, q, bianco, cy, cx); ott(.80, q * 1.03, 1.12, .06, tegola, cy, cx)
        ott(.70, q * 1.02, .745, q * 1.02, verde, cy, cx)
    # 太鼓（丸い窓のある胴）
    R = .98
    ott(.6, R, 1.62, R, bianco); ott(1.56, R * 1.05, 1.66, R * 1.05, verde); ott(1.02, R * 1.015, 1.07, R * 1.015, verde)
    for k in (-1, 0, 1):
        t = -math.pi / 2 + k * math.pi / 4
        c, q = Vector((math.cos(t), math.sin(t), 0)), R * math.cos(math.pi / 8) + .012
        o = Vector((-math.sin(t), math.cos(t), 0))
        mesh('occhio', [Q(c.x * q + o.x * .13 * math.cos(b), 1 + c.y * q + o.y * .13 * math.cos(b), 1.32 + .13 * math.sin(b)) for b in np.linspace(0, 2 * math.pi, 13)[:-1]], [tuple(range(12))], buio, 'far')
    # 丸屋根。とがった曲線の八角。白い骨が8本
    n = 14
    pr = []
    for i in range(n + 1):
        t = i / n
        z = 1.66 + 1.50 * math.sin(t * math.radians(78)) / math.sin(math.radians(78))
        pr.append((R * 1.0 * (1.25 * math.cos(t * math.radians(78)) - .25 + .10 * t), z))
    a = [math.pi / 8 + math.pi / 4 * i for i in range(8)]
    v = [Q(math.cos(t) * q, 1 + math.sin(t) * q, z) for q, z in pr for t in a]
    mesh('cupola', v, [(j * 8 + i, j * 8 + (i + 1) % 8, (j + 1) * 8 + (i + 1) % 8, (j + 1) * 8 + i) for j in range(n) for i in range(8)], [tegola, tegola2], 'far', mat_ids=[(i % 2) for j in range(n) for i in range(8)])
    for t in a:
        vv, w = [], .034
        o = (-math.sin(t) * w, math.cos(t) * w)
        for q, z in pr:
            for k, e in ((-1, 0), (-1, .035), (1, .035), (1, 0)):
                vv.append(Q(math.cos(t) * (q + e) + o[0] * k, 1 + math.sin(t) * (q + e) + o[1] * k, z + e * .5))
        mesh('costola', vv, [(j * 4 + i, j * 4 + i + 1, j * 4 + 5 + i, j * 4 + 4 + i) for j in range(n) for i in range(3)], bianco, 'far')
    z = pr[-1][1]                                  # 頂塔と金の玉
    ott(z - .03, .25, z + .05, .25, bianco); ott(z + .05, .14, z + .36, .13, bianco); ott(z + .36, .19, z + .40, .19, bianco); ott(z + .40, .15, z + .62, .012, bianco)
    bl.sphere(Q(0, 1, z + .66), .055 * s, oro, 'far', 10, 6)
    # 鐘楼
    x0, x1 = -3.95, -3.45
    blocco(Q, x0, x1, -.25, .25, -1, 2.60, bianco); blocco(Q, x0 - .05, x1 + .05, -.30, .30, 2.52, 2.66, verde)
    for z in (.55, 1.12, 1.72):
        blocco(Q, x0 - .015, x1 + .015, -.265, .26, z, z + .045, verde)
    for x in (x0 + .03, x1 - .03):
        blocco(Q, x - .03, x + .03, -.268, -.2, -1, 2.5, W['rosa'])
    for z, w, h in ((.70, .045, .30), (1.26, .045, .34)):
        for k in (-.11, .11):
            foro(Q, -3.70 + k, z, w, h, buio, -.262)
    foro(Q, -3.70, 1.84, .11, .56, buio, -.262)


def palazzo_vecchio(pan, az, d, s, base, W):
    """市庁舎。歯のある四角い館と、細い塔"""
    Q = assi(pan, az, d, s, base)
    p, buio, teg = W['pietra'], W['buio'], W['tegola']

    def merli(x0, x1, y, z, n, h=.09):
        for i in range(n):
            x = x0 + (x1 - x0) * (i + .5) / n; w = (x1 - x0) / n * .28
            blocco(Q, x - w, x + w, y, y + .06, z, z + h, p)
    blocco(Q, -.9, .9, 0, 1.2, -1, 1.35, p); blocco(Q, -.98, .98, -.08, 1.2, 1.35, 1.72, p); merli(-.98, .98, -.08, 1.72, 11)
    for j, z in enumerate((.15, .72)):
        for x in (-.68, -.34, 0, .34, .68):
            foro(Q, x, z, .065, .30, buio, -.01)
    for i in range(12):
        foro(Q, -.90 + i * 1.8 / 11, 1.34, .05, .13, buio, -.085)
    blocco(Q, -.40, -.04, .0, .34, 1.7, 3.0, p); blocco(Q, -.48, .04, -.08, .42, 3.0, 3.24, p); merli(-.48, .04, -.08, 3.24, 4)
    for x in (-.40, -.04):
        blocco(Q, x - .04, x + .04, .0, .1, 3.24, 3.66, p)
    blocco(Q, -.44, 0, -.04, .40, 3.62, 3.74, p); merli(-.44, 0, -.04, 3.74, 3, .07)
    mesh('t', [Q(-.40, 0, 3.74), Q(-.04, 0, 3.74), Q(-.04, .36, 3.74), Q(-.40, .36, 3.74), Q(-.22, .18, 4.12)], [(0, 1, 4), (1, 2, 4), (3, 0, 4)], teg, 'far')
    mesh('or', [Q(-.22 + .13 * math.cos(b), -.02, 2.72 + .13 * math.sin(b)) for b in np.linspace(0, 2 * math.pi, 15)[:-1]], [tuple(range(14))], W['bianco'], 'far')


def campanile(pan, az, d, s, base, W, h=2.2):
    """小さな教会と、とがった鐘楼"""
    Q = assi(pan, az, d, s, base)
    blocco(Q, .3, 1.7, 0, .8, -1, .7, W['muro'], W['tegola'], .25)
    blocco(Q, -.18, .18, 0, .36, -1, h, W['pietra'])
    foro(Q, 0, h - .42, .09, .32, W['buio'])
    mesh('t', [Q(-.22, -.04, h), Q(.22, -.04, h), Q(.22, .40, h), Q(-.22, .40, h), Q(0, .18, h + .8)], [(0, 1, 4), (1, 2, 4), (3, 0, 4)], W['tegola'], 'far')


def case(pan, az0, az1, d0, d1, base, n, walls, roof, hmax=(8, 15), rise=0.0, evita=lambda az, d: False, sz=(4, 9)):
    """赤い瓦の家なみ"""
    q = np.zeros((0, 3)); k = 0
    for _ in range(n * 14):
        if k >= n:
            break
        az, d = r.uniform(az0, az1), math.sqrt(r.uniform(d0 ** 2, d1 ** 2))
        if evita(az, d):
            continue
        p = pan.pol(az, d); w, dp, h = r.uniform(*sz), r.uniform(sz[0], sz[1] * .8), r.uniform(*hmax)
        s = (w + dp) * .46
        if len(q) and (np.hypot(q[:, 0] - p.x, q[:, 1] - p.y) < q[:, 2] + s).any():
            continue
        q = np.vstack([q, [p.x, p.y, s]]); k += 1
        pan.house((p.x, p.y, base + (d - d0) * rise), w, dp, h, math.radians(-az) + r.normal(0, .25), walls[int(r.integers(len(walls)))], roof[int(r.integers(len(roof)))])


def colline(pan, M, mat, d, h, seed, base, a0=-90, a1=90, alberi=0, ville=None):
    """街をかこむ丘"""
    q = np.random.default_rng(seed); f = q.uniform(0, 6.3, 4)
    e = lambda a: h * (.62 + .22 * math.sin(a * .045 + f[0]) + .13 * math.sin(a * .11 + f[1]) + .06 * math.sin(a * .27 + f[2]))  # noqa: E731
    n, v = 120, []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        for t, k in ((0, 0), (.35, .55), (.75, .92), (1, 1)):
            v.append(tuple(pan.pol(a, d * (1 + t * .5), base + e(a) * k)))
    mesh('colle', v, [(i * 4 + j, i * 4 + 4 + j, i * 4 + 5 + j, i * 4 + 1 + j) for i in range(n) for j in range(3)], mat, 'far', smooth=True)
    for i in range(alberi):
        a, t = q.uniform(a0 + 2, a1 - 2), q.uniform(.05, .95)
        p = pan.pol(a, d * (1 + t * .5), base + e(a) * float(np.interp(t, [0, .35, .75, 1], [0, .55, .92, 1])) - 1)
        if i % 3 == 0:
            pan.cypress(p, q.uniform(12, 20) * d / 1500, q.uniform(1.8, 2.6) * d / 1500, M)
        elif ville and i % 7 == 1:
            pan.house((p.x, p.y, p.z), 10, 7, 9, math.radians(-a), ville[0], ville[1])
        else:
            pan.blob(p, q.uniform(9, 16) * d / 1500, M['tree'], .28, 2, (1.4, 1, .7))


def tinte(pan, pre, D, col=None, k=1.0):
    H = lambda n, a, b: pan.hazy(bl.material(pre + n, a, b, .10, stain=.3, stain_scale=.05, grain=0), D, col)  # noqa: E731
    return dict(bianco=H('bi', '#F6EEDF', '#E7DBC5'), marmo=H('ma', '#7E9A88', '#6B8877'), rosa=H('ro', '#E3B3A2', '#D59F8D'), tegola=H('te', '#C8643C', '#B4552F'), tegola2=H('t2', '#BC5A35', '#A94E2B'),
                buio=H('bu', '#6A6260', '#574F50'), oro=H('or', '#F6CF5A', '#E0AE3A'), pietra=H('pi', '#D3B283', '#BD9A6B'), muro=H('mu', '#F0D9AE', '#E3C590'), prato=H('pr', '#A7AE7C', '#8E9A68'))


def giorno(pan, M):
    img = pan.winimg()
    W = tinte(pan, 'fg', 2600)
    muri = [pan.hazy(pan.wallmat(f'fw{i}', c, img), 2600) for i, c in enumerate(('#F0D6A0', '#F5E7CB', '#E8BE98', '#E3B670', '#F3E0BC'))]
    tetti = [W['tegola'], W['tegola2'], pan.hazy(bl.material('fgt3', '#D07A50', '#BE6A42', .1, stain=.3, stain_scale=.05, grain=0), 2600)]
    base = -5.7                                    # 目の高さが 0
    O.mare(pan, P.ARNO)
    mesh('terra', [tuple(pan.pol(a, d, base + 2.2)) for a in np.linspace(-90, 90, 41) for d in (120, 3000)], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(40)], W['prato'], 'far')
    mesh('sponda', [q for a in np.linspace(-90, 90, 41) for q in (tuple(pan.pol(a, 120, base)), tuple(pan.pol(a, 120, base + 2.2)))], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(40)], W['pietra'], 'far')
    H = lambda n, a, b, D: pan.hazy(bl.material(n, a, b, .02, stain=.4, stain_scale=.02, grain=0), D)  # noqa: E731
    colline(pan, M, H('fgh1', '#7E9AA8', '#6E8C9C', 7000), 4200, 900, 4, base)
    colline(pan, M, H('fgh2', '#7F9A62', '#6A8850', 4200), 2100, 330, 9, base, alberi=170, ville=(muri[1], tetti[0]))
    duomo(pan, 3.6, 400, 22, base + 3, W)
    palazzo_vecchio(pan, 21.0, 330, 16, base + 3, W)
    campanile(pan, -16.5, 420, 14, base + 4, W, 2.4); campanile(pan, -38, 380, 13, base + 4, W); campanile(pan, 44, 360, 13, base + 4, W, 2.6)
    vicino = lambda az, d: abs(az - .7) < 9.5 and d > 300 or abs(az - 21) < 4.5 and d > 285  # noqa: E731
    case(pan, -89, 89, 182, 330, base + 3, 210, muri, tetti, (7, 13), .02, vicino)
    case(pan, -89, 89, 350, 760, base + 5, 260, muri, tetti, (9, 15), .03, lambda az, d: abs(az - .7) < 11 and d < 520 or abs(az - 21) < 5 and d < 400, (6, 12))
    for i in range(16):
        pan.cypress(pan.pol(r.uniform(-60, 60), r.uniform(240, 420), base + 4), r.uniform(12, 18), r.uniform(1.6, 2.2), M)


def tramonto(pan, M):
    q = plan.LIGHTS['sunset']
    img = pan.winimg()
    viola, oro = (.60, .27, .38), tuple(np.array(q['haze'][0]) * .62 + np.array(q['haze'][1]) * .3)
    W = tinte(pan, 'fs', 1500, viola)
    muri = [pan.hazy(pan.wallmat(f'sf{i}', c, img), 1500, viola) for i, c in enumerate(('#F0D6A0', '#F5E7CB', '#E8BE98', '#E3B670', '#F3E0BC'))]
    tetti = [W['tegola'], W['tegola2'], pan.hazy(bl.material('fst3', '#D07A50', '#BE6A42', .1, stain=.3, stain_scale=.05, grain=0), 1500, viola)]
    base = -46.0

    def luce(name, col, k):
        m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N = bl.Nodes(t)
        e, out = N.new('ShaderNodeEmission'), N.new('ShaderNodeOutputMaterial'); e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = k
        N.link(e.outputs[0], out.inputs[0]); return m
    lume = luce('fl', (1.0, .46, .14), 1.7)
    fondo = pan.hazy(bl.material('fsfo', '#8C6B52', '#74573F', .02, stain=.4, stain_scale=.03, grain=.1), 1500, viola)
    mesh('terra', [tuple(pan.pol(a, d, base)) for a in np.linspace(-90, 90, 41) for d in (60, 6000)], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(40)], fondo, 'far')
    # 丘。奥ほど、夕日の色にとける
    H = lambda n, a, b, D, c: pan.hazy(bl.material(n, a, b, .02, stain=.4, stain_scale=.02, grain=0), D, c)  # noqa: E731
    colline(pan, M, H('fsh1', '#6C6A8A', '#5C5A7C', 3400, oro), 5200, 760, 4, base)
    colline(pan, M, H('fsh2', '#6A6478', '#5A5468', 2600, oro), 3300, 390, 7, base)
    colline(pan, M, H('fsh3', '#5F6A52', '#4F5A46', 2400, viola), 2000, 190, 12, base, alberi=130, ville=(muri[1], tetti[0]))
    # 川。左の奥から右の手前へ、夕やけをうつして流れる
    fy = lambda x: 236 + .10 * x + 26 * math.sin(x * .006 + .6)  # noqa: E731
    xs = np.linspace(-1500, 1500, 90)
    acqua = luce('fsac', (1.05, .46, .30), .95)
    mesh('arno', [(x, fy(x) + s * 27 * (1 + .12 * math.sin(x * .02)), base + 1.0) for x in xs for s in (-1, 1)], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(89)], acqua, 'far')
    for s in (-1, 1):
        v = [(x, fy(x) + s * 27 * (1 + .12 * math.sin(x * .02)), z) for x in xs for z in (base + 1, base + 6)]
        mesh('sponda', v, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(89)], W['pietra'], 'far')
    for x, vecchio in ((-330, 0), (-205, 0), (-92, 1), (40, 0), (190, 0)):                    # 橋
        y0, y1, w = fy(x) - 32, fy(x) + 32, 7 if vecchio else 5
        n = 24
        v = []
        for i in range(n + 1):
            t = i / n; k = (t * 3) % 1 if i < n else 0
            lo = base + .5 if min(k, 1 - k) < .10 else base + .5 + 6.0 * math.sqrt(max(0, 1 - (2 * k - 1) ** 2))
            y = y0 + (y1 - y0) * t
            v += [(x - w, y, lo), (x - w, y, base + 8.5), (x + w, y, base + 8.5), (x + w, y, lo)]
        mesh('ponte', v, [(4 * i + a, 4 * i + 4 + a, 4 * i + 5 + a, 4 * i + 1 + a) for i in range(n) for a in range(3)], W['pietra'], 'far')
        if vecchio:
            for i in range(9):
                t = (i + .5) / 9
                if abs(t - .5) > .10:
                    for s in (-1, 1):
                        pan.house((x + s * w * .8, y0 + (y1 - y0) * t, base + 8), 3.0, 3.3, 7 + (i * 7 % 3), 0, muri[(i + s) % 5], tetti[i % 3])
            blk = [(x + w, y0, base + 14), (x + w, y1, base + 14), (x + w, y1, base + 18), (x + w, y0, base + 18)]
            mesh('corridoio', blk, [(0, 1, 2, 3)], muri[1], 'far')
    fiume = lambda az, d: abs(math.cos(math.radians(az)) * d - fy(math.sin(math.radians(az)) * d)) < 40  # noqa: E731
    duomo(pan, 7.5, 520, 31, base + 4, W)
    palazzo_vecchio(pan, -9.5, 400, 21, base + 3, W)
    campanile(pan, 27, 430, 19, base + 3, W, 2.6); campanile(pan, -31, 470, 18, base + 3, W, 2.3); campanile(pan, -56, 420, 18, base + 3, W, 2.5); campanile(pan, 52, 520, 18, base + 3, W)
    grandi = lambda az, d: (-7.5 < az < 14.5 and 380 < d < 600) or (abs(az + 9.5) < 4.5 and 330 < d < 440)  # noqa: E731
    case(pan, -89, 89, 95, 330, base, 330, muri, tetti, (7, 12), 0, fiume, (4, 8))
    case(pan, -89, 89, 300, 760, base, 620, muri, tetti, (9, 15), 0, lambda a, d: fiume(a, d) or grandi(a, d), (6, 12))
    case(pan, -89, 89, 760, 1700, base, 420, muri, tetti, (9, 16), .02, fiume, (10, 20))
    for i in range(130):                           # 灯りのともった窓
        a, d = r.uniform(-85, 85), r.uniform(110, 620)
        if not fiume(a, d) and not grandi(a, d):
            bl.sphere(pan.pol(a, d, base + r.uniform(9, 13)), .75 + d / 700, lume, 'far', 6, 4)
    for i in range(34):                            # 川べりの街灯
        x = -520 + i * 33
        bl.sphere((x, fy(x) - 27, base + 10), 1.0, lume, 'far', 6, 4)
    for i in range(46):                            # 足もとの丘の木
        a = r.uniform(-86, 86); d = r.uniform(48, 88)
        p = pan.pol(a, d, base + 6 - (d - 48) * .14)
        pan.cypress(p, r.uniform(15, 24), r.uniform(2.0, 2.8), M) if i % 3 == 0 else pan.tree(p, r.uniform(5, 8), M, 5)
