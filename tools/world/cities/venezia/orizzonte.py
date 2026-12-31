"""ヴェネツィアの遠景2枚。昼の屋根の海（鐘楼とドームとえんとつ）と、夕ぐれの大運河（灯りのついた館、リアルト橋、サン・マルコの鐘楼、サルーテのドーム）。
細部は実物を写さず、形だけで分かるようにする。
"""
import importlib.util
import math
import os
import numpy as np
import bpy
import bl
import plan
from bl import lathe, mesh, tube
from mathutils import Vector

_s = importlib.util.spec_from_file_location('ve_orizzonte_bari', os.path.join(plan.HERE, 'cities', 'bari', 'orizzonte.py'))
B = importlib.util.module_from_spec(_s); _s.loader.exec_module(B)
P = plan.load('plan')
r = np.random.default_rng(77)


def telaio(pan, az, d, base, s):
    """遠くの1点に、こちらを向いた座標を作る。Q(右, 奥, 上)"""
    c = pan.pol(az, d, base); a = math.radians(-az)
    X, Y = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    return lambda x, y, z: tuple(c + X * x * s + Y * y * s + Vector((0, 0, z * s)))


def scatola(Q, x0, x1, y0, y1, z0, z1, m, n='sc'):
    mesh(n, [Q(x0, y0, z0), Q(x1, y0, z0), Q(x1, y1, z0), Q(x0, y1, z0), Q(x0, y0, z1), Q(x1, y0, z1), Q(x1, y1, z1), Q(x0, y1, z1)], [(0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7), (4, 5, 6, 7)], m, 'far')


def ogive(x, z, w, h, n=5, punta=1.0):
    """とがった窓の形。punta 0 で半円"""
    k = w * (.5 + .45 * punta)
    out = [(x - w / 2, z), (x + w / 2, z), (x + w / 2, z + h - k)]
    for i in range(1, 2 * n):
        t = i / n - 1; s = abs(t)
        out.append((x - w / 2 * math.copysign(s ** (.8 if punta else 1), t) if t else x, z + h - k + k * (math.sqrt(max(0, 1 - s * s)) * (1 - .22 * punta) + .22 * punta * (1 - s) ** 1.5)))
    out.append((x - w / 2, z + h - k))
    return out


def buchi(Q, L, m, y=-.02):
    """平らな形を、まとめて1枚に"""
    v, f = [], []
    for p in L:
        k = len(v); v += [Q(a, y, b) for a, b in p]; f.append(tuple(range(k, k + len(p))))
    if f:
        mesh('b', v, f, m, 'far')


def campanile(pan, M, az, d, s, base, mat, bianco, tetto, oro, dk, largo=1.0, alto=8.2, quadro=True):
    """サン・マルコの形の鐘楼。れんがの胴、白い鐘の部屋、緑の四角い屋根、金の天使"""
    Q = telaio(pan, az, d, base, s); w = .5 * largo
    scatola(Q, -w, w, 0, 2 * w, 0, alto * .62, mat)
    buchi(Q, [[(x - .045, .4), (x + .045, .4), (x + .045, alto * .59), (x - .045, alto * .59)] for x in (-.28 * largo, 0, .28 * largo)], dk)
    scatola(Q, -w * 1.12, w * 1.12, -.06, 2 * w + .06, alto * .62, alto * .645, bianco)
    scatola(Q, -w * .98, w * .98, .01, 2 * w, alto * .645, alto * .755, bianco)
    buchi(Q, [ogive(x * largo, alto * .66, .15 * largo, alto * .075, punta=0) for x in (-.33, -.11, .11, .33)], dk, -.005)
    scatola(Q, -w * 1.12, w * 1.12, -.06, 2 * w + .06, alto * .755, alto * .775, bianco)
    if quadro:
        scatola(Q, -w * .92, w * .92, .04, 2 * w - .04, alto * .775, alto * .84, mat)
        z = alto * .84
    else:
        z = alto * .775
    a = w * 1.0
    mesh('punta', [Q(-a, 0, z), Q(a, 0, z), Q(a, 2 * w, z), Q(-a, 2 * w, z), Q(0, w, alto * .985)], [(0, 1, 4), (1, 2, 4), (3, 0, 4)], tetto, 'far')
    bl.sphere(Q(0, w, alto * 1.0), .07 * s, oro, 'far', 8, 6)


def salute(pan, M, az, d, s, base, bianco, cupola, dk):
    """水ぎわに立つ、白い大ドーム2つ"""
    Q = telaio(pan, az, d, base, s)
    c = Vector(Q(0, 1.6, 0))
    lathe([(1.55 * s, -.3 * s), (1.55 * s, 1.15 * s), (1.62 * s, 1.18 * s), (1.62 * s, 1.26 * s), (1.0 * s, 1.30 * s), (1.0 * s, 1.95 * s), (1.08 * s, 1.98 * s), (1.08 * s, 2.05 * s)], c, bianco, 'far', 8, smooth=False)
    lathe([(1.02 * math.cos(t) * s, (2.05 + 1.05 * math.sin(t)) * s) for t in np.linspace(0, 1.32, 14)], c, cupola, 'far', 40)
    lathe([(.24 * s, 3.05 * s), (.24 * s, 3.10 * s), (.16 * s, 3.12 * s), (.16 * s, 3.42 * s), (.21 * s, 3.45 * s), (.13 * s, 3.60 * s), (.02 * s, 3.92 * s), (0, 3.95 * s)], c, bianco, 'far', 14)
    for k in range(8):                                 # うずまきの控え壁
        a = math.pi / 8 + k * math.pi / 4
        o = c + Vector((math.cos(a), math.sin(a), 0)) * 1.28 * s
        lathe([(.0, 1.26 * s), (.24 * s, 1.30 * s), (.27 * s, 1.48 * s), (.17 * s, 1.70 * s), (0, 1.76 * s)], o, bianco, 'far', 10)
    e = Vector(Q(1.9, 2.3, 0))
    lathe([(.62 * s, -.3 * s), (.62 * s, 1.55 * s), (.68 * s, 1.58 * s)] + [(.62 * math.cos(t) * s, (1.62 + .62 * math.sin(t)) * s) for t in np.linspace(0, 1.36, 9)] + [(.10 * s, 2.5 * s), (0, 2.6 * s)], e, cupola, 'far', 24)
    scatola(Q, -.52, .52, -.12, .6, -.3, 1.18, bianco)
    mesh('fr', [Q(-.60, -.14, 1.18), Q(.60, -.14, 1.18), Q(0, -.14, 1.52)], [(0, 1, 2)], bianco, 'far')
    buchi(Q, [ogive(0, .05, .34, .85, punta=0)], dk, -.15); buchi(Q, [ogive(x, 1.42, .16, .40, punta=0) for x in (-.62, -.22, .22, .62)], dk, .60)


def rialto(pan, M, az, d, s, base, bianco, dk, lit, tetto):
    """白い石の一つアーチの橋。両がわから登る段にそって、小さなアーチの店がならび、まん中に大きな門"""
    Q = telaio(pan, az, d, base, s)
    top = lambda x: .62 + .95 * max(0, 1 - abs(x) / 2.6)  # noqa: E731    橋の道の高さ
    n = 40; v = []
    for i in range(n + 1):
        x = -3.0 + 6.0 * i / n
        y = 1.02 * math.sqrt(max(0, 1 - (x / 1.72) ** 2)) if abs(x) < 1.72 else -1
        v += [Q(x, 0, y), Q(x, 0, top(x) + .16), Q(x, 1.6, y), Q(x, 1.6, top(x) + .16)]
    mesh('ponte', v, [(4 * i, 4 * i + 4, 4 * i + 5, 4 * i + 1) for i in range(n)] + [(4 * i + 1, 4 * i + 5, 4 * i + 7, 4 * i + 3) for i in range(n)] + [(4 * i + 2, 4 * i + 6, 4 * i + 4, 4 * i) for i in range(n)], bianco, 'far')
    k = [(x, y) for x, y in ((1.72 * math.cos(t), 1.02 * math.sin(t)) for t in np.linspace(math.pi, 0, 25))]
    tube([Vector(Q(x, -.02, y + .03)) for x, y in k], .035 * s, bianco, 'far', 6)
    tube([Vector(Q(x, -.03, top(x) + .15)) for x in np.linspace(-3, 3, 31)], .035 * s, bianco, 'far', 6)
    # 店の列。段々に高くなる6つずつのアーチ
    w = .345
    luci, bui = [], []
    for sgn in (-1, 1):
        for i in range(6):
            x = sgn * (.52 + w * (i + .5)); z = top(x) + .05
            scatola(Q, x - w / 2, x + w / 2, .35, 1.25, z - .3, z + .66, bianco)
            (luci if (i + (sgn > 0)) % 3 else bui).append(ogive(x, z + .12, w * .66, .44, punta=0))
        x0, x1 = sgn * .50, sgn * (.52 + w * 6)
        mesh('falda', [Q(x0, .28, top(x0) + .74), Q(x1, .28, top(x1) + .72), Q(x1, .8, top(x1) + .92), Q(x0, .8, top(x0) + .96)], [(0, 1, 2, 3) if sgn > 0 else (3, 2, 1, 0)], tetto, 'far')
    scatola(Q, -.46, .46, .28, 1.3, 1.3, 2.52, bianco)
    mesh('fr', [Q(-.54, .26, 2.52), Q(.54, .26, 2.52), Q(0, .26, 2.86)], [(0, 1, 2)], bianco, 'far')
    buchi(Q, [ogive(0, 1.68, .50, .72, punta=0)], M['cielo'], .27)
    buchi(Q, luci, lit, .33); buchi(Q, bui, dk, .33)


def palazzo(pan, az, d, w, h, base, mat, bianco, tetto, dk, lit, tipo, ab, k):
    """水から立つ館。まん中に、とがった窓がならぶ大広間。いくつかの窓に灯り"""
    Q = telaio(pan, az, d, base, 1.0); u = h / 3.4
    scatola(Q, -w / 2, w / 2, 0, 14, 0, h, mat)
    scatola(Q, -w / 2 - .5, w / 2 + .5, -.9, 14, h, h + .7, bianco)
    mesh('tetto', [Q(-w / 2 - .5, -.9, h + .7), Q(w / 2 + .5, -.9, h + .7), Q(w / 2 - 3, 7, h + 5.2), Q(-w / 2 + 3, 7, h + 5.2), Q(w / 2 + .5, 14, h + .7), Q(-w / 2 - .5, 14, h + .7)], [(0, 1, 2, 3), (1, 4, 2), (5, 0, 3)], tetto, 'far')
    L, D, C = [], [], []
    pt = 1.0 if tipo == 0 else 0
    n = 5 if w > 24 else 3
    q = w * (.44 if n == 5 else .36) / n
    for f in (1, 2):
        z = u * (f + .10) + .4; hh = u * .72
        on = r.uniform() < (.80 if f == 1 else .45)
        for i in range(n):
            x = (i - (n - 1) / 2) * q
            (L if on else D).append(ogive(x, z, q * .66, hh, punta=pt)); C.append(ogive(x, z - .5, q * 1.0, hh + 1.6, punta=pt))
        scale = [w * .33, w * .43] if w > 24 else [w * .36]
        for x in scale:
            for s in (-1, 1):
                C.append(ogive(s * x, z - .4, w * .075 + .9, hh * .86 + 1.2, punta=pt))
                (L if r.uniform() < .42 else D).append(ogive(s * x, z, w * .075, hh * .86, punta=pt))
        scatola(Q, -q * n / 2 - .5, q * n / 2 + .5, -1.3, 0, z - 1.0, z + .3, bianco)
    D.append(ogive(0, -.6, w * .13, u * .86, punta=pt)); C.append(ogive(0, -.6, w * .13 + 1.6, u * .86 + 1.0, punta=pt))
    for s in (-1, 1):
        for x in (.24, .38):
            D.append(ogive(s * w * x, u * .32, w * .06, u * .42, punta=0))
    buchi(Q, C, bianco, -.10); buchi(Q, D, dk, -.20); buchi(Q, L, lit[k % 2], -.20)
    for x in ((-.3, .26) if w > 24 else (.22,)):         # えんとつ
        c = Q(x * w, 4, h + 2)
        lathe([(.8, 0), (.8, 4.4), (1.9, 7.2), (1.9, 7.8), (1.2, 7.8)], c, mat, 'far', 8, smooth=False)
    if ab:                                             # 水ぎわの、しま模様の杭
        for i in range(4):
            x = -w * .3 + i * w * .2
            for j in range(6):
                lathe([(.36, -.4 + j * 1.15), (.36, .75 + j * 1.15)], Q(x, -4, 0), ab if j % 2 else bianco, 'far', 6)


def luce(name, col, k):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N = bl.Nodes(t)
    e, o = N.new('ShaderNodeEmission'), N.new('ShaderNodeOutputMaterial'); e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = k
    N.link(e.outputs[0], o.inputs[0]); return m


def giorno(pan, M):
    """屋根の海。近い家から遠い家へ、低くなだらかに。鐘楼が何本も、少しかたむいて立つ"""
    img = pan.winimg(); D = 1500
    H = lambda n, a, b: pan.hazy(bl.material(n, a, b, .10, stain=.3, stain_scale=.05, grain=0), D)  # noqa: E731
    W = [pan.hazy(pan.wallmat(f'vw{i}', c, img), D) for i, c in enumerate(('#D98A70', '#E9BE80', '#E8AE98', '#F0E0C2', '#CE7460', '#E3CBA4'))]
    tt = [H('vt0', '#C9704C', '#B05C3E'), H('vt1', '#BC6345', '#A35338')]
    bi, mt, vr, oro, dk, pb = H('vb', '#F6EEDF', '#E6DAC4'), H('vm', '#C2694A', '#AC583D'), H('vv', '#6FA491', '#5B8F7E'), H('vo', '#F0C24E', '#D9A636'), H('vd', '#5F5A5E', '#514C50'), H('vp', '#B9C6CC', '#A2B2BA')
    base = -3.0
    mesh('ground', [tuple(pan.pol(a, 3000, base)) for a in range(-95, 96, 10)] + [(60, -10, base), (-60, -10, base)], [tuple(range(22))], tt[1], 'far')
    Q = np.zeros((0, 3)); k = 0
    for _ in range(12000):
        if k > 900:
            break
        az, d = r.uniform(-88, 88), 50 + 640 * r.uniform() ** 1.6
        p = pan.pol(az, d); w, dp, h = r.uniform(4, 8.5), r.uniform(4, 6.5), r.uniform(8, 13)
        s = (w + dp) * .48
        if len(Q) and (np.hypot(Q[:, 0] - p.x, Q[:, 1] - p.y) < (Q[:, 2] + s)).any():
            continue
        Q = np.vstack([Q, [p.x, p.y, s]]); k += 1
        z = base - 2 + d * .006
        pan.house((p.x, p.y, z), w, dp, h, math.radians(-az) + r.choice([0, math.pi / 2]) + r.normal(0, .12), W[int(r.integers(6))], tt[int(r.integers(2))], .30)
        if d < 360 and r.uniform() < .8:                 # じょうごのえんとつ
            lathe([(.45, h - 1), (.45, h + 2.6), (1.15, h + 4.4), (1.2, h + 4.8), (.8, h + 4.8)], (p.x + r.uniform(-2, 2), p.y - 2, z), W[int(r.integers(6))], 'far', 8, smooth=False)
        if d < 260 and r.uniform() < .22:                # 屋根の上の、木の物見台
            for a, b in ((-1.6, -1.4), (1.6, -1.4)):
                tube([(p.x + a, p.y + b, z + h), (p.x + a, p.y + b, z + h + 4.2)], .14, dk, 'far', 4)
            tube([(p.x - 1.8, p.y - 1.4, z + h + 4.1), (p.x + 1.8, p.y - 1.4, z + h + 4.1)], .14, dk, 'far', 4)
    for az, d, s, a in ((-4.5, 235, 10.2, 8.4), (-31, 260, 7.6, 7.6), (31, 330, 9.2, 7.4), (47, 210, 6.4, 8.0), (66, 280, 7.0, 7.4), (-62, 230, 6.4, 7.4)):
        campanile(pan, M, az, d, s, base, mt, bi, vr if s > 10 else tt[0], oro, dk, .95, a, s > 10)
    salute(pan, M, 14, 300, 22, base + 9, bi, pb, dk)
    for i in range(26):
        pan.tree(pan.pol(r.uniform(-86, 86), r.uniform(70, 190), base + 8), r.uniform(3.4, 5), M, 6)


def sera(pan, M):
    """夕ぐれの大運河。むこう岸に館がならび、灯りがともる。北のすこし東で運河が奥へ曲がり、そこにリアルト橋"""
    q = plan.LIGHTS['crepuscolo']
    viola = (.50, .25, .40); D = 1200
    H = lambda n, a, b, c=viola, D=D: pan.hazy(bl.material(n, a, b, .10, stain=.3, stain_scale=.05, grain=0), D, c)  # noqa: E731
    W = [H(f'ew{i}', a, b) for i, (a, b) in enumerate((('#DE7F62', '#C96A50'), ('#EFC07C', '#DCA862'), ('#EBA48E', '#D78E78'), ('#F2DFBE', '#E0C89F'), ('#C8604C', '#B14F3E'), ('#E8CDB8', '#D6B6A0')))]
    tt = [H('et0', '#B8634A', '#9E523C'), H('et1', '#A85A48', '#914A3A')]
    bi, mt, vr, dk, pb = H('eb', '#FBF1E2', '#EDDFC9'), H('em', '#C4684C', '#AC563E'), H('ev', '#6E9E94', '#5A897F'), H('ed', '#3E3348', '#33293C'), H('ep', '#A9AFC6', '#939AB4')
    blu, ros = H('ebl', '#3C62A8', '#31538F'), H('ers', '#C23A34', '#A62E2A')
    lit = [luce('l0', (1.0, .56, .19), 1.75), luce('l1', (1.0, .46, .15), 1.45)]
    M['cielo'] = luce('ci', (1.0, .50, .36), .9)
    oro = luce('or', (1.0, .62, .22), 1.3)
    base = -2.8 + P.ACQUA
    B.mare(pan, P.SERA, (q['az'] - 360, (.95, .42, .18)))
    # むこう岸の館
    az, i = -88.0, 0
    alt = 0
    while az < 88:
        gola = -1.5 <= az < 13.5                            # 運河が奥へ曲がる所
        if gola:
            az = 13.5; continue
        w = r.uniform(21, 33); h = r.uniform(27, 38); d = 178 + r.uniform(-2, 4)
        a = math.degrees(w / d)
        if az < -1.5 < az + a:
            w = math.radians(-1.5 - az) * d; a = -1.5 - az
            if w < 12:
                az = -1.5; continue
        c = int(r.integers(6)); c = (c + 1) % 6 if c == alt else c; alt = c
        palazzo(pan, az + a / 2, d, w - .6, h, base, W[c], bi, tt[i % 2], dk, lit, int(r.uniform() < .35), (blu, ros, None)[i % 3], i)
        az += a; i += 1
    # 奥へつづく岸
    for s, a0, dn in ((-1, -2.0, (196, 210, 224)), (1, 14.0, (196, 210, 224))):
        for j, d in enumerate(dn):
            palazzo(pan, a0 - s * (1.0 + j * .5), d, 9, 29 - j * 2, base, W[(j * 2 + (s > 0)) % 6], bi, tt[j % 2], dk, lit, j % 2, None, j)
    rialto(pan, M, 6.0, 236, 12.6, base, bi, dk, lit[0], tt[0])
    for j in range(9):
        palazzo(pan, -1.0 + j * 1.75, 350 + (j % 3) * 14, 13, 24 + (j * 7) % 9, base, W[(j * 5 + 1) % 6], bi, tt[j % 2], dk, lit, j % 2, None, j)
    campanile(pan, M, -12.5, 300, 13.2, base, mt, bi, vr, oro, dk, .95, 8.4)
    campanile(pan, M, 25, 270, 8.5, base, mt, bi, tt[0], oro, dk, .9, 8.2, False)
    campanile(pan, M, -52, 280, 8.6, base, mt, bi, tt[1], oro, dk, .9, 8.0, False)
    salute(pan, M, -27, 285, 27, base + 8, bi, pb, dk)
