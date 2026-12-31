"""ナポリの遠景2枚。昼（丘の上の星形の城と、色とりどりの町）と、夕方（ヴェスヴィオ山、カプリ島、湾の灯り）。
海の色・家のかたまり・帆かけ舟は、バーリの遠景（cities/bari/orizzonte.py）の描き方を借りる。
"""
import importlib.util
import math
import os
import numpy as np
import bpy
import bl
import plan
from bl import box, lathe, mesh

_s = importlib.util.spec_from_file_location('napoli_da_bari_o', os.path.join(plan.HERE, 'cities', 'bari', 'orizzonte.py'))
B = importlib.util.module_from_spec(_s); _s.loader.exec_module(B)
P = plan.load('plan')
r = np.random.default_rng(17)


def rilievo(pan, az, d, base, w, dp, f, mat, nx=110, ny=34):
    """高さの式 f(x, y)（x,y は -1〜1）から、山や島の形を作る"""
    c = pan.pol(az, d); a = math.radians(-az); X, Yv = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
    v = []
    for j in range(ny + 1):
        for i in range(nx + 1):
            x, y = -1 + 2 * i / nx, -1 + 2 * j / ny
            v.append((c.x + X[0] * x * w + Yv[0] * y * dp, c.y + X[1] * x * w + Yv[1] * y * dp, base + f(x, y)))
    mesh('rilievo', v, [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)], mat, 'far', smooth=True)


def giorno(pan, M):
    base = -6
    pan.hills(M, -30, ((5200, 300, 1.4), (2900, 150, 3.0)))
    mesh('ground', [tuple(pan.pol(a, 3000, base)) for a in range(-95, 96, 10)] + [(60, -10, base), (-60, -10, base)], [tuple(range(22))], M['street'], 'far')
    img = pan.winimg()
    for i, c in enumerate(('#D98168', '#EBC98A', '#E3A894', '#F0E0BE', '#D8A05E', '#E7C7B0')):
        M[f'w{i}'] = pan.hazy(pan.wallmat(f'nw{i}', c, img), 2100)
    pan.city(M, 95, 760, 900, base, trees=120)
    # 左の丘。上に、星の形の城（サンテルモ城）と、白い修道院
    H = lambda n, a, b, D=2300: pan.hazy(bl.material(n, a, b, .10, stain=.3, stain_scale=.05, grain=0), D)  # noqa: E731
    verde = H('nc', '#7F9455', '#66803F', 1900)
    rilievo(pan, -27, 520, base, 330, 190, lambda x, y: 118 * max(0, 1 - (x * x + y * y)) ** .8 * (1 + .06 * math.sin(x * 9)), verde)
    tufo = H('nt', '#DDBB84', '#C39E68')
    q = pan.pol(-27, 500, base + 104)
    for dx, w, h in ((-34, 26, 30), (0, 34, 36), (34, 26, 30)):
        a = math.radians(27); c = (q.x + dx * math.cos(a), q.y + dx * math.sin(a))
        n = 5; v = [(c[0] + math.cos(t) * w, c[1] + math.sin(t) * w, z) for z in (q.z - 14, q.z + h) for t in np.linspace(0, 2 * math.pi, n + 1)[:-1]]
        mesh('forte', v, [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)] + [tuple(range(n, 2 * n))], tufo, 'far')
    B.borgo(pan, M, -41, -13, 385, 470, base + 38, 70, [M['w3'], M['w1'], M['w2'], M['w0']], H('ntp', '#E0D0B4', '#CDB997'), (8, 15), .32)
    for i in range(34):
        pan.pine(pan.pol(r.uniform(-40, -14), r.uniform(350, 400), base + 34), r.uniform(10, 16), r.uniform(5, 8), M, 6)


def tramonto(pan, M):
    q = plan.LIGHTS['sunset']
    viola, warm = (.62, .30, .44), (.80, .42, .46)
    img = pan.winimg()
    H = lambda n, a, b, D, c=viola, s=.004: pan.hazy(bl.material(n, a, b, s, stain=.35, stain_scale=s * .6, grain=0), D, c)  # noqa: E731
    base = -3.0
    B.mare(pan, P.SERA)

    def light(name, col, k):
        m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N = bl.Nodes(t)
        e, out = N.new('ShaderNodeEmission'), N.new('ShaderNodeOutputMaterial'); e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = k
        N.link(e.outputs[0], out.inputs[0]); return m
    lit = light('lit', (1.0, .46, .14), 1.7)
    g = np.random.default_rng(5); ph = g.uniform(0, 6.28, 8)
    nz = lambda x, y: sum(math.sin(x * k * 5.1 + ph[k] + y * k * 3.3) / k for k in range(1, 7))  # noqa: E731

    def vesuvio(x, y):
        x0, y0 = x - .10, y + .05                               # 右の、火口のある山
        d = math.hypot(x0 * 1.02, y0 * .9)
        cone = 640 * math.exp(-d * 3.15) * (1 + .03 * math.sin(math.atan2(y0, x0) * 17) * min(1, d * 6))
        cone = min(cone, 508 + 22 * math.sin(x0 * 60))           # 平らにかけた、てっぺん
        e = math.hypot((x + .20) * 1.25, y * .8)                  # 左の、古い外輪山
        somma = 505 * math.exp(-e * 3.4)
        somma = min(somma, 372 + 34 * math.sin(x * 34) + 14 * math.sin(x * 71))
        edge = max(0, 1 - max(abs(x), abs(y)) ** 6)
        u = min(1, max(0, (x - .24) / .34)); edge *= 1 - u * u * (3 - 2 * u)   # 右のすそは早めに海へ。カプリ島をかくさない
        return (max(cone, somma) + 7 * nz(x * 2, y * 2)) * edge - 6
    rilievo(pan, -15, 3400, base, 1900, 1300, vesuvio, H('nv', '#8A6672', '#6B4F62', 5200, warm, .0016), 170, 60)
    # 山すその町と、灯り
    W = [pan.hazy(pan.wallmat(f'nsw{i}', c, img), 1900, viola) for i, c in enumerate(('#E9CDB4', '#DDB49A', '#E6D2BC'))]
    B.riva(pan, M, -90, -5, 1250, base, 7, H('nr', '#8C6E70', '#75595F', 1900))
    B.borgo(pan, M, -80, -6, 1265, 1500, base + 6, 330, W, H('nst', '#B99A8C', '#A5867C', 1900), (8, 18), .06)
    for i in range(150):
        bl.sphere(pan.pol(r.uniform(-80, -6), r.uniform(1240, 1262), base + r.uniform(6, 26)), r.uniform(1.6, 2.6), lit, 'far', 5, 3)
    # ソレント半島から、カプリ島（2つの山と、まん中のくぼみ）
    penis = H('np', '#7D6680', '#665270', 5200, warm, .002)
    rilievo(pan, -6.5, 5200, base, 700, 260, lambda x, y: (190 * max(0, 1 - abs(x + .25)) ** .8 + 26 * nz(x, y)) * max(0, 1 - y * y) * max(0, 1 - x ** 6) - 6, penis)
    capri = H('nk', '#6F5D80', '#5A4A6E', 5600, warm, .002)

    def isola(x, y):
        a = 300 * math.exp(-((x - .34) / .30) ** 2) + 215 * math.exp(-((x + .46) / .20) ** 2) + 78 * max(0, 1 - x * x) ** .3
        return (a + 9 * nz(x * 1.6, y)) * max(0, 1 - y * y) * max(0, 1 - abs(x) ** 9) - 6
    rilievo(pan, 6.2, 4600, base, 430, 240, isola, capri)
    B.riva(pan, M, 46, 90, 420, base, 5, H('nr2', '#A58478', '#8E6E68', 1400))
    B.borgo(pan, M, 47, 90, 430, 620, base + 5, 90, W, H('nst', '#B99A8C', '#A5867C', 1900), (9, 18), .03)
    for az, d, s in ((-4, 560, 11), (-26, 760, 13), (4, 900, 12)):
        B.vela(pan, az, d, s, base, H('sv', '#F6D8BA', '#E3BC9A', 1500, viola, .1), M['roof1'])
