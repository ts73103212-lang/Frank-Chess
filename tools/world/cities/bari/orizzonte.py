"""バーリの遠景2枚。昼の海（白い旧市街の岬と灯台）と、夕方の海（城の影と、日の道）。
海の色は、ゲームの水面（src/world/shaders.ts の waterMaterial）と同じ式で出し、つぎ目が見えないようにする。
"""
import math
import numpy as np
import bpy
import bl
import plan
import rome
from bl import box, lathe, mesh, tube
from mathutils import Vector

P = plan.load('plan')
r = np.random.default_rng(31)


def srgb(x):
    return np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)


def ungrade(o):
    """rome.grade の逆。画面の色（リニア）→ 描く前の明るさ"""
    t = np.linspace(0, 6, 6000)
    y = np.clip(t * .92 * (1 + t * .92 / 6) / (1 + t * .92) * 1.62, 0, 1)
    l = (o * np.array([.2126, .7152, .0722])).sum(-1, keepdims=True)
    return np.interp(np.clip(l + (o - l) / 1.16, 0, .995), y, t)


def mare(pan, colors, glitter=None):
    """水平線から下の海。空をうつした色の膜を、いちばん遠くに張る"""
    w, h = 1024, 52 * 12
    sky = srgb(rome.grade(pan.sky(w, h)))              # 上34度〜下18度
    j0 = 34 * 12
    n = 18 * 12
    a = np.radians((np.arange(n) + .5) / 12)[:, None, None]
    from scipy.ndimage import gaussian_filter
    ref = gaussian_filter(sky[:j0][::-1][:n], (5, 10, 0))   # 波でぼけた、さかさの空
    f = .10 + .90 * (1 - np.sin(a)) ** 4
    d, c = (np.array(bl.lin(q)) for q in colors)
    from paint import fbm
    k = np.clip((fbm(n, w, .9, 5, 30) - .45) * 2.2, 0, 1)[..., None]
    o = (d + (c - d) * k) * (1 - f) + ref * np.array([.94, .98, .92]) * f
    if glitter:
        lon = np.linspace(-84, 84, w)[None, :, None]; la = np.degrees(a)
        g = np.exp(-((lon - glitter[0]) / (3.0 + la * .75)) ** 2) * np.clip(1.25 - la / 16, 0, 1)
        o = o + np.array(glitter[1]) * g * (.35 + .9 * np.clip((fbm(n, w, .35, 9, 60)[..., None] - .42) * 3, 0, 1))
    E = ungrade(np.clip(o, 0, .99))
    im = bpy.data.images.new('mare', w, n, alpha=True, float_buffer=True); im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(np.concatenate([E, np.ones((n, w, 1))], -1)[::-1].astype(np.float32).ravel()); im.update(); im.pack()
    m = bpy.data.materials.new('mare'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N = bl.Nodes(t)
    tx = N.new('ShaderNodeTexImage', image=im, extension='EXTEND'); uv = N.new('ShaderNodeUVMap', uv_map='src'); e, out = N.new('ShaderNodeEmission'), N.new('ShaderNodeOutputMaterial')
    N.link(uv.outputs[0], tx.inputs[0]); N.link(tx.outputs[0], e.inputs[0]); N.link(e.outputs[0], out.inputs[0])
    v, fc, q = [], [], []
    nx, ny, R = 84, 18, 15000.
    for j in range(ny + 1):
        for i in range(nx + 1):
            lo, la = math.radians(-84.5 + 169 * i / nx), math.radians(-18.3 * (1 - j / ny))
            v.append((R * math.sin(lo) * math.cos(la), R * math.cos(lo) * math.cos(la), R * math.sin(la))); q.append(((i / nx * 169 - .5) / 168, 1 - (1 - j / ny) * 18.3 / 18))
    fc = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]
    mesh('mare', v, fc, m, 'far', uvs=q)


def cubo(c, w, d, h, rz, wm, rm):
    """平らな屋根の白い家。屋上に小部屋"""
    cr, sr = math.cos(rz), math.sin(rz)
    Q = lambda x, y, z: (c[0] + x * cr - y * sr, c[1] + x * sr + y * cr, c[2] + z)  # noqa: E731
    v, f, uv = [], [], []
    for (x0, y0, x1, y1, L) in ((-w, -d, w, -d, 2 * w), (w, -d, w, d, 2 * d), (-w, d, -w, -d, 2 * d)):
        k = len(v)
        v += [Q(x0, y0, -6), Q(x1, y1, -6), Q(x1, y1, h), Q(x0, y0, h)]
        n, m = max(1, round(L / 3.4)), h / 3.6
        uv += [(0, -6 / 3.6), (n, -6 / 3.6), (n, m), (0, m)]
        f.append((k, k + 1, k + 2, k + 3))
    mesh('h', v, f, wm, 'far', uvs=uv)
    mesh('t', [Q(-w, -d, h), Q(w, -d, h), Q(w, d, h), Q(-w, d, h)], [(0, 1, 2, 3)], rm, 'far')


def borgo(pan, M, az0, az1, d0, d1, base, n, walls, top, hmax=(6, 13), rise=.02):
    """白い家のかたまり。奥ほど高い"""
    Q = np.zeros((0, 3)); k = 0
    for _ in range(n * 14):
        if k >= n:
            break
        az, d = r.uniform(az0, az1), r.uniform(d0, d1)
        p = pan.pol(az, d); w, dp, h = r.uniform(3.5, 8), r.uniform(3.5, 6.5), r.uniform(*hmax)
        s = (w + dp) * .44
        if len(Q) and (np.hypot(Q[:, 0] - p.x, Q[:, 1] - p.y) < Q[:, 2] + s).any():
            continue
        Q = np.vstack([Q, [p.x, p.y, s]]); k += 1
        cubo((p.x, p.y, base + (d - d0) * rise), w, dp, h, math.radians(-az) + r.normal(0, .15), walls[int(r.integers(len(walls)))], top)


def riva(pan, M, az0, az1, d, base, h, mat):
    """海ぞいの石垣"""
    v, f = [], []
    n = 40
    for i in range(n + 1):
        a = az0 + (az1 - az0) * i / n
        q = d * (1 + .05 * math.sin(i * .7))
        v += [tuple(pan.pol(a, q, base - .2)), tuple(pan.pol(a, q, base + h)), tuple(pan.pol(a, q + 700, base + h))]
    for i in range(n):
        k = i * 3
        f += [(k, k + 3, k + 4, k + 1), (k + 1, k + 4, k + 5, k + 2)]
    mesh('riva', v, f, mat, 'far')


def faro(pan, M, az, d, h, base, mat, lamp=None):
    q = pan.pol(az, d, base)
    lathe([(h * .16, -6), (h * .16, h * .10), (h * .085, h * .12), (h * .060, h * .86), (h * .10, h * .87), (h * .10, h * .90), (h * .05, h * .90)], q, mat, 'far', 16)
    lathe([(h * .05, h * .90), (h * .05, h * .97)], q, lamp or M['dark'], 'far', 12)
    lathe([(h * .065, h * .97), (0, h * 1.03)], q, M['roof1'], 'far', 12)


def castello(pan, M, az, d, s, base, wall, dark):
    """スヴェヴォ城。低いななめの土台と、四すみの太い塔"""
    c = pan.pol(az, d, base); a = math.radians(-az)
    X, Yv = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    Q = lambda x, y, z: tuple(c + X * x * s + Yv * y * s + Vector((0, 0, z * s)))  # noqa: E731

    def blocco(x0, x1, y0, y1, z0, z1, talus=0.0, m=wall):
        t = talus
        v = [Q(x0 - t, y0 - t, z0), Q(x1 + t, y0 - t, z0), Q(x1 + t, y1, z0), Q(x0 - t, y1, z0), Q(x0, y0, z1), Q(x1, y0, z1), Q(x1, y1, z1), Q(x0, y1, z1)]
        mesh('cas', v, [(0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7), (4, 5, 6, 7)], m, 'far')

    def merli(x0, x1, y0, y1, z, step=.13):
        for p0, p1 in (((x0, y0), (x1, y0)), ((x0, y0), (x0, y1)), ((x1, y0), (x1, y1))):
            L = math.hypot(p1[0] - p0[0], p1[1] - p0[1]); n = max(2, round(L / step))
            for i in range(n):
                t = (i + .5) / n; x, y = p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t
                blocco(x - .035, x + .035, y - .02, y + .03, z, z + .085)
    blocco(-2.3, 2.3, -.5, 2.6, -.5, .55, .22); merli(-2.3, 2.3, -.5, 2.6, .55)             # 外の低い城壁
    for x in (-2.3, 2.3):
        blocco(x - .32, x + .32, -.85, -.2, -.5, .72, .16); merli(x - .32, x + .32, -.85, -.2, .72)
    blocco(-1.45, 1.45, .3, 2.3, 0, 1.15); merli(-1.45, 1.45, .3, 2.3, 1.15)                # 内の館
    for x, y, h in ((-1.35, .2, 1.85), (1.35, .2, 1.70), (-1.1, 2.1, 1.95), (.75, 2.2, 1.6)):
        blocco(x - .34, x + .34, y - .3, y + .4, 0, h); merli(x - .34, x + .34, y - .3, y + .4, h)
        for z in (h - .55, h - 1.0):
            v = [Q(x - .045, y - .31, z), Q(x + .045, y - .31, z), Q(x + .045, y - .31, z + .20), Q(x - .045, y - .31, z + .20)]
            mesh('w', v, [(0, 1, 2, 3)], dark, 'far')
    for i in range(6):
        x = -.80 + i * .32
        mesh('w', [Q(x - .045, .29, .62), Q(x + .045, .29, .62), Q(x + .045, .29, .86), Q(x - .045, .29, .86)], [(0, 1, 2, 3)], dark, 'far')


def nicola(pan, M, az, d, s, base, wall, dark):
    """遠くに見える、聖ニコラ教会の三角の正面と塔、そのとなりの高い鐘楼"""
    c = pan.pol(az, d, base); a = math.radians(-az)
    X, Yv = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    Q = lambda x, y, z: tuple(c + X * x * s + Yv * y * s + Vector((0, 0, z * s)))  # noqa: E731

    def corpo(x0, x1, y0, y1, z, gable=0.0):
        m = (x0 + x1) / 2
        v = [Q(x0, y0, -1), Q(x1, y0, -1), Q(x1, y0, z), Q(m, y0, z + gable), Q(x0, y0, z), Q(x0, y1, -1), Q(x1, y1, -1), Q(x1, y1, z), Q(m, y1, z + gable), Q(x0, y1, z)]
        mesh('ch', v, [(0, 1, 2, 3, 4), (1, 6, 7, 2), (5, 0, 4, 9), (2, 7, 8, 3), (4, 3, 8, 9)], wall, 'far')
    corpo(-.42, .42, 0, 2.4, 1.75, .32); corpo(-.85, -.42, .02, 2.4, 1.12); corpo(.42, .85, .02, 2.4, 1.12)
    corpo(-1.15, -.85, -.05, .5, 1.75); corpo(.85, 1.15, -.05, .5, 1.45)
    corpo(1.75, 2.10, .8, 1.15, 3.3, .22)                          # 大聖堂の鐘楼
    for x, y, z, w, h in ((0, -.01, .0, .14, .5), (-.2, -.01, .95, .08, .28), (.2, -.01, .95, .08, .28), (0, -.01, 1.38, .09, .28), (1.925, .79, 2.7, .09, .34), (1.925, .79, 2.0, .09, .34), (1.925, .79, 1.3, .09, .34)):
        mesh('w', [Q(x - w, y, z), Q(x + w, y, z), Q(x + w, y, z + h), Q(x - w, y, z + h)], [(0, 1, 2, 3)], dark, 'far')


def vela(pan, az, d, s, base, mat, hull):
    """沖の、太めの帆かけ舟"""
    c = pan.pol(az, d, base); a = math.radians(-az); X = Vector((math.cos(a), math.sin(a), 0))
    Q = lambda x, z: tuple(c + X * x * s + Vector((0, 0, z * s)))  # noqa: E731
    mesh('v', [Q(-.6, .30), Q(.75, .30), Q(.10, 2.3)], [(0, 1, 2)], mat, 'far')
    mesh('s', [Q(-.9, .28), Q(-.65, 0), Q(.8, 0), Q(1.1, .30)], [(0, 1, 2, 3)], hull, 'far')


def giorno(pan, M):
    img = pan.winimg()
    H = lambda n, a, b, D=2300: pan.hazy(bl.material(n, a, b, .10, stain=.3, stain_scale=.05, grain=0), D)  # noqa: E731
    W = [pan.hazy(pan.wallmat(f'bw{i}', c, img), 2300) for i, c in enumerate(('#F8F1E2', '#F1E4CA', '#F6EFE6', '#EFD9BC', '#E9E6E0'))]
    top, st, dk = H('bt', '#E9DDC6', '#D8C9AC'), H('bs', '#E8D6B4', '#D2BC94'), H('bd', '#6F6A68', '#5E5A5A')
    base = -3.0
    mare(pan, P.MARE)
    # 海ぞいの低い陸地（プーリアは平ら）
    for a0, a1, d, h in ((-90, -46, 2600, 26), (34, 90, 3000, 24)):
        n, v = 50, []
        for i in range(n + 1):
            t = i / n; e = h * (.55 + .25 * math.sin(i * .5) + .12 * math.sin(i * 1.3)) * min(1, 5 * (1 - t if a0 < 0 else t))
            v += [tuple(pan.pol(a0 + (a1 - a0) * t, d, base - .2)), tuple(pan.pol(a0 + (a1 - a0) * t, d, base + e))]
        mesh('costa', v, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)], M['hill'], 'far', smooth=True)
    # 白い旧市街の岬。右前に、着いた所から見える
    riva(pan, M, 3, 40, 205, base, 5.5, st)
    borgo(pan, M, 5, 40, 222, 420, base + 5, 170, W, top, (6, 12), .035)
    nicola(pan, M, 15.5, 262, 13.5, base + 5, st, dk)
    castello(pan, M, 5.6, 250, 8.5, base + 3, H('bc', '#DDBE8E', '#C4A272'), dk)
    for i in range(20):
        pan.pine(pan.pol(r.uniform(7, 39), r.uniform(216, 300), base + 5), r.uniform(9, 13), r.uniform(4, 6), M, 6)
    # 海岸通りのつづき。西の大きな建物
    riva(pan, M, -90, -44, 240, base, 4.0, st)
    borgo(pan, M, -90, -47, 262, 460, base + 4, 90, W + [W[3]], top, (11, 20), .02)
    for i in range(16):
        pan.tree(pan.pol(-88 + i * 2.6, 250, base + 6), 4.2, M, 5)
    faro(pan, M, -24, 640, 46, base, H('bf', '#FBF6EC', '#EDE4D2'))
    riva(pan, M, -31, -21.5, 636, base, 5, st)
    for az, d, s in ((-9, 760, 13), (-15, 1050, 14), (-37, 900, 13)):
        vela(pan, az, d, s, base, H('bv', '#FFFDF6', '#F4EEE2'), M['roof1'])


def tramonto(pan, M):
    q = plan.LIGHTS['sunset']
    warm = tuple(np.array(q['haze'][0]) * .5 + np.array(q['haze'][1]) * .5)
    viola = (.62, .27, .40)
    img = pan.winimg()
    H = lambda n, a, b, D=1100, c=viola: pan.hazy(bl.material(n, a, b, .10, stain=.3, stain_scale=.05, grain=0), D, c)  # noqa: E731
    W = [pan.hazy(pan.wallmat(f'sw{i}', c, img), 1100, viola) for i, c in enumerate(('#EADCC6', '#DFC9A8', '#E6D6C6', '#D9BC98'))]
    top, st, dk = H('st', '#C9B49A', '#B39C80'), H('ss', '#D3B98F', '#B89A70'), H('sd', '#4A3A48', '#3C2F3E')
    base = -3.0

    def light(name, col, k):
        m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N = bl.Nodes(t)
        e, out = N.new('ShaderNodeEmission'), N.new('ShaderNodeOutputMaterial'); e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = k
        N.link(e.outputs[0], out.inputs[0]); return m
    lit = light('lit', (1.0, .42, .12), 1.6)
    mare(pan, P.SERA, (q['az'] - 360, (.95, .42, .12)))
    for a0, a1, d, h in ((-90, -34, 3000, 30), (38, 90, 2600, 30)):
        n, v = 50, []
        for i in range(n + 1):
            t = i / n; e = h * (.55 + .25 * math.sin(i * .5) + .12 * math.sin(i * 1.3)) * min(1, 5 * (1 - t if a0 < 0 else t))
            v += [tuple(pan.pol(a0 + (a1 - a0) * t, d, base - .2)), tuple(pan.pol(a0 + (a1 - a0) * t, d, base + e))]
        mesh('costa', v, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)], H('sh', '#6F6A72', '#5E5862', 2600, warm), 'far', smooth=True)
    # 城。正面のすこし右に、大きく
    riva(pan, M, -4, 90, 168, base, 4.0, st)
    castello(pan, M, 10, 205, 17, base + 3, H('sc', '#D9B27C', '#BC9260', 1300), dk)
    borgo(pan, M, 24, 88, 185, 400, base + 4, 170, W, top, (7, 13), .035)
    nicola(pan, M, 36, 235, 13.5, base + 5, st, dk)
    for i in range(14):
        pan.pine(pan.pol(r.choice([r.uniform(-3, 1), r.uniform(19, 30)]), r.uniform(176, 190), base + 4), r.uniform(9, 13), r.uniform(4, 6), M, 6)
    for i in range(60):                                # 灯りのついた窓
        c = pan.pol(r.uniform(24, 86), 183, base + r.uniform(6, 13)); bl.sphere(c, .55, lit, 'far', 6, 4)
    for i in range(16):
        bl.sphere(pan.pol(-3 + i * 5.6, 167.5, base + 6.5), .75, lit, 'far', 6, 4)
    # 防波堤と灯台
    riva(pan, M, -36, -20, 330, base, 3.2, st)
    faro(pan, M, -21.0, 332, 21, base + 2, H('sf', '#EAD8C4', '#CDB6A2'), lit)
    for az, d, s in ((-12.5, 420, 9), (-41, 620, 12)):
        vela(pan, az, d, s, base, H('sv', '#F0D2B4', '#DDB694'), dk)
