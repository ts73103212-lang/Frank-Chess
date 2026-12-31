"""トリノの遠景2枚。昼: 丘から見る、川・橋・赤い屋根の街・塔（モーレ・アントネッリアーナ）・雪のアルプス。朝: もやの中の丸い屋根と鐘楼。
塔は、石段のまっすぐ先（方位 0度）。てっぺんは 11度あまり、山は 7度まで。川べりからは、向こう岸の家にかくれて、塔の先だけが見える。
"""
import math
import numpy as np
import bpy
import bl
import plan
from bl import lathe, mesh
from mathutils import Vector, noise

r = np.random.default_rng(23)
BASE = -46.0


def assi(pan, az, d, s, base):
    """方位 az・距離 d に、こちらを向けて置くための座標"""
    c = pan.pol(az, d, base); a = math.radians(-az)
    X, Y = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    return lambda x, y, z: tuple(c + X * x * s + Y * y * s + Vector((0, 0, z * s)))


def blocco(Q, x0, x1, y0, y1, z0, z1, m):
    v = [Q(x0, y0, z0), Q(x1, y0, z0), Q(x1, y1, z0), Q(x0, y1, z0), Q(x0, y0, z1), Q(x1, y0, z1), Q(x1, y1, z1), Q(x0, y1, z1)]
    mesh('b', v, [(0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7), (4, 5, 6, 7)], m, 'far')


def foro(Q, x, z, w, h, m, y=-.01, arco=True):
    n = 8
    p = [Q(x - w, y, z), Q(x + w, y, z)] + ([Q(x + w * math.cos(math.pi * i / n), y, z + h - w + w * math.sin(math.pi * i / n)) for i in range(n + 1)] if arco else [Q(x + w, y, z + h), Q(x - w, y, z + h)])
    mesh('w', p, [tuple(range(len(p)))], m, 'far')


def case(pan, az0, az1, d0, d1, base, n, walls, roof, hmax=(8, 15), evita=lambda az, d: False, sz=(4, 9)):
    """家なみ"""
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
        pan.house((p.x, p.y, base), w, dp, h, r.normal(.12, .10), walls[int(r.integers(len(walls)))], roof[int(r.integers(len(roof)))])


def colline(pan, M, mat, d, e, base, a0, a1, alberi=0, seed=0):
    """丘。e(方位) は高さ"""
    n, v = 120, []; q = np.random.default_rng(seed)
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        for t, k in ((0, 0), (.30, .55), (.65, .92), (.9, 1)):
            v.append(tuple(pan.pol(a, d * (1 + t * .5), base + e(a) * k)))
    mesh('colle', v, [(i * 4 + j, i * 4 + 4 + j, i * 4 + 5 + j, i * 4 + 1 + j) for i in range(n) for j in range(3)], mat, 'far', smooth=True)
    for i in range(alberi):
        a, t = q.uniform(a0 + 1, a1 - 1), q.uniform(.05, .9)
        p = pan.pol(a, d * (1 + t * .5), base + e(a) * float(np.interp(t, [0, .30, .65, .9], [0, .55, .92, 1])) - 1)
        pan.blob(p, q.uniform(9, 16) * d / 1500, M['tree'], .28, 2, (1.4, 1, .7))


# ================================================================ 塔
def mole(pan, az, d, s, base, W):
    """モーレ・アントネッリアーナ。四角い土台と柱の列、4つの面が高くそり上がる大きな丸屋根、小さな神殿、細い塔。s は全体の高さ"""
    Q = assi(pan, az, d, s, base); b, g, o, t = W['pietra'], W['tetto_m'], W['ombra'], W['bianco']
    blocco(Q, -.155, .155, 0, .31, -.05, .20, b); blocco(Q, -.165, .165, -.01, .32, .195, .21, t)
    blocco(Q, -.075, .075, -.035, 0, -.05, .215, b)
    mesh('ped', [Q(-.080, -.037, .215), Q(.080, -.037, .215), Q(0, -.037, .243)], [(0, 1, 2)], t, 'far')
    for x in np.linspace(-.065, .065, 6):
        blocco(Q, x - .005, x + .005, -.044, -.034, .05, .212, t)
    for x in (-.135, -.112, -.09, .09, .112, .135):
        foro(Q, x, .06, .0062, .055, o, -.002); foro(Q, x, .14, .0062, .042, o, -.002)
    blocco(Q, -.128, .128, .027, .283, .20, .30, b); blocco(Q, -.136, .136, .019, .291, .295, .308, t)      # 2段目
    for x in np.linspace(-.115, .115, 11):
        blocco(Q, x - .0038, x + .0038, .020, .028, .212, .297, t)
    for x in np.linspace(-.1035, .1035, 10):
        foro(Q, x, .222, .0060, .062, o, .0262)
    # 大きな四角い丸屋根
    n = 16; H = .295; R0 = .122; R1 = .030; z0 = .308
    pr = []
    for i in range(n + 1):
        u = i / n; k = 1 - (1 - math.cos(u * math.pi / 2)) ** .92
        pr.append((R1 + (R0 - R1) * k, z0 + H * u))
    v = []
    for q, z in pr:
        v += [Q(-q, .155 - q, z), Q(q, .155 - q, z), Q(q, .155 + q, z), Q(-q, .155 + q, z)]
    mesh('cupola', v, [(j * 4 + i, j * 4 + (i + 1) % 4, j * 4 + 4 + (i + 1) % 4, j * 4 + 4 + i) for j in range(n) for i in range(4)], g, 'far', smooth=False)
    for f in (-1, -.60, -.20, .20, .60, 1):        # 白い骨
        for (q, z), (q1, z1) in zip(pr[:-1], pr[1:]):
            e, e1 = .0032 + .0010 * (abs(f) == 1), .0030
            mesh('osso', [Q(f * q - e, .155 - q - .002, z), Q(f * q + e, .155 - q - .002, z), Q(f * q1 + e1, .155 - q1 - .002, z1), Q(f * q1 - e1, .155 - q1 - .002, z1)], [(0, 1, 2, 3)], t, 'far')
    for j in range(2, n - 2, 3):                   # 丸屋根の、小さな丸窓
        q, z = pr[j]
        for f in (-.4, 0, .4):
            mesh('oblo', [Q(f * q + .0045 * math.cos(a), .155 - q - .004, z + .0065 * math.sin(a)) for a in np.linspace(0, 6.283, 9)[:-1]], [tuple(range(8))], o, 'far')
    # 神殿（2段）
    z = z0 + H
    for w, h in ((.040, .058), (.030, .045)):
        blocco(Q, -w, w, .155 - w, .155 + w, z, z + .008, t); blocco(Q, -w * .62, w * .62, .155 - w * .62, .155 + w * .62, z, z + h, o)
        for f in (-.88, -.52, -.17, .17, .52, .88):
            blocco(Q, f * w - .0026, f * w + .0026, .155 - w * .92, .155 - w * .80, z, z + h, t)
        blocco(Q, -w * 1.06, w * 1.06, .155 - w * 1.06, .155 + w * 1.06, z + h, z + h + .008, t); z += h + .008
    # 細い塔。段々に細くなる
    c = Vector(Q(0, .155, 0))
    prof = [(.021, z)]
    for i, (a, h) in enumerate(((.018, .034), (.0155, .034), (.013, .032), (.0105, .030), (.0080, .028))):
        prof += [(a, z), (a * .92, z + h), (a * 1.35, z + h + .001), (a * 1.35, z + h + .005)]; z += h + .005
    prof += [(.0062, z), (.0012, 1.0 - .012), (0, 1.0)]
    lathe([(q * s, y * s) for q, y in prof], c, t, 'far', 12)
    lathe([(0, 0), (.006 * s, .006 * s), (0, .012 * s)], c + Vector((0, 0, .982 * s)), W['oro'], 'far', 10)


def montagne(pan, d, tops, nome, seed, D, roccia, neve, linea, base=-300, k=1.0):
    """とがった雪の山なみ。tops = [(方位, 仰角の度, すそのひろがり)]。linea は雪の始まる高さ（てっぺんの高さに対する割合）"""
    q = np.random.default_rng(seed); o = Vector(q.uniform(-40, 40, 3))
    na, nt = 520, 26
    A = np.linspace(-88, 88, na)
    top = np.full(na, .0)
    for a, e, w in tops:
        x = np.abs(A - a) / w
        top = np.maximum(top, e * (1 - .62 * np.minimum(x, 1.6) ** .85))
    v = []
    for j in range(nt + 1):
        t = j / nt                                  # 0 = 手前のすそ, 1 = 尾根
        for i, a in enumerate(A):
            nz = noise.fractal(Vector((a * .16, t * 2.4, 0)) + o, .9, 2.1, 5); rid = 1 - abs(noise.noise(Vector((a * .42, t * 1.1, 3)) + o)) * 2
            H = math.tan(math.radians(max(.3, top[i] * (1 + .10 * nz * (1 - .3 * t)) + .35 * rid * t))) * d
            z = base + (H - base) * (t ** 1.15) * (1 + .13 * nz * math.sin(math.pi * t)) + (.055 * H * rid * math.sin(math.pi * min(1, t * 1.05)))
            v.append(tuple(pan.pol(a, d * (.72 + .28 * t) * (1 + .02 * nz), z)))
    f = [(j * na + i, j * na + i + 1, (j + 1) * na + i + 1, (j + 1) * na + i) for j in range(nt) for i in range(na - 1)]
    m = bpy.data.materials.new(nome); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N = bl.Nodes(t)
    out, bs = N.new('ShaderNodeOutputMaterial'), N.new('ShaderNodeBsdfDiffuse'); N.link(bs.outputs[0], out.inputs[0])
    g = N.new('ShaderNodeNewGeometry'); sp = N.new('ShaderNodeSeparateXYZ'); N.link(g.outputs['Position'], sp.inputs[0])
    nn = N.new('ShaderNodeSeparateXYZ'); N.link(g.outputs['Normal'], nn.inputs[0])
    mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, .35); N.link(g.outputs['Position'], mp.inputs[0])
    ns = N.new('ShaderNodeTexNoise', i_Scale=.0042, i_Detail=7.0, i_Roughness=.66); N.link(mp.outputs[0], ns.inputs[0])
    hi = math.tan(math.radians(max(e for _, e, _ in tops))) * d
    a = N.new('ShaderNodeMath', operation='MULTIPLY_ADD'); N.link(sp.outputs[2], a.inputs[0]); a.inputs[1].default_value = 1 / hi; a.inputs[2].default_value = -linea
    b = N.new('ShaderNodeMath', operation='MULTIPLY_ADD'); N.link(ns.outputs[0], b.inputs[0]); b.inputs[1].default_value = 1.25; b.inputs[2].default_value = -.625
    c = N.new('ShaderNodeMath', operation='ADD'); N.link(a.outputs[0], c.inputs[0]); N.link(b.outputs[0], c.inputs[1])
    e = N.new('ShaderNodeMath', operation='MULTIPLY_ADD'); N.link(nn.outputs[2], e.inputs[0]); e.inputs[1].default_value = .35; e.inputs[2].default_value = -.12
    h = N.new('ShaderNodeMath', operation='ADD'); N.link(c.outputs[0], h.inputs[0]); N.link(e.outputs[0], h.inputs[1])
    mr = N.new('ShaderNodeMapRange'); mr.inputs[1].default_value, mr.inputs[2].default_value = -.03, .07; N.link(h.outputs[0], mr.inputs[0])
    N.link(bl._mix(N, mr.outputs[0], bl.lin(roccia), bl.lin(neve)), bs.inputs[0])
    mesh(nome, v, f, pan.hazy(m, D), 'far', smooth=False)


def giorno(pan, M):
    img = pan.winimg()
    D = 4600
    H = lambda n, a, b, dd=D: pan.hazy(bl.material('tg' + n, a, b, .10, stain=.3, stain_scale=.05, grain=0), dd)  # noqa: E731
    W = dict(bianco=H('bi', '#FAF4E6', '#EDE3D0', 9000), pietra=H('pi', '#D9C29A', '#C8AF86', 9000), tetto_m=H('tm', '#7F868C', '#6B737B', 9000), ombra=H('om', '#5E5E6A', '#4E505C', 9000), oro=H('or', '#F6CF5A', '#E0AE3A'))
    muri = [pan.hazy(pan.wallmat(f'tgw{i}', c, img), D) for i, c in enumerate(('#EBD09A', '#F3E7CC', '#E3BF9E', '#DDC08A', '#EFE0C4'))]
    tetti = [H('t1', '#C0694A', '#AC5B3F'), H('t2', '#B4644A', '#9F553E'), H('t3', '#8E8F93', '#7B7E84')]
    # 平野。奥は空気の色へとける
    terra = pan.hazy(bl.material('tgfo', '#9DA67E', '#8B9870', .004, stain=.4, stain_scale=.004, grain=.05), 2600)
    mesh('terra', [tuple(pan.pol(a, d, BASE - (0 if d < 5000 else 20))) for a in np.linspace(-90, 90, 41) for d in (60, 1500, 9000)], [(3 * i + j, 3 * i + 3 + j, 3 * i + 4 + j, 3 * i + 1 + j) for i in range(40) for j in range(2)], terra, 'far')
    # アルプス。左のとがった山がモンヴィーゾ、右の大きな白い山がモンテ・ローザ
    montagne(pan, 15000, [(-24, 6.8, 11), (-33, 4.3, 14), (-15, 4.8, 9), (-7, 5.6, 9), (2.5, 5.2, 8), (9, 6.1, 10), (17, 5.1, 10), (27, 5.6, 13), (39, 6.5, 14), (45, 6.2, 12), (56, 4.8, 16), (-46, 4.4, 14), (-62, 3.8, 18), (72, 3.8, 18)],
             'alpi', 4, 15000, '#6C7FA0', '#FBFAF6', .50)
    montagne(pan, 9500, [(-52, 2.7, 22), (-20, 2.2, 20), (4, 1.9, 20), (24, 2.4, 20), (56, 2.8, 22)], 'prealpi', 9, 8000, '#66809A', '#7C94A8', 3.0, base=-150)
    # 東の丘と、てっぺんの大きな丸屋根の教会（スペルガ）
    e = lambda a: 40 + 150 * math.exp(-((a - 57) / 13) ** 2) + 95 * math.exp(-((a - 78) / 14) ** 2) + 14 * math.sin(a * .31)  # noqa: E731
    colline(pan, M, H('co', '#7F9A62', '#6A8850', 4200), 1500, e, BASE, 32, 90, alberi=120, seed=5)
    p = pan.pol(56, 2010, BASE + 188)
    lathe([(26, 0), (26, 22), (28, 23), (28, 26), (17, 27), (17, 48), (19, 49)], p, W['pietra'], 'far', 16); lathe([(17.5 * math.cos(t), 49 + 24 * math.sin(t)) for t in np.linspace(0, 1.42, 9)], p, W['tetto_m'], 'far', 16)
    lathe([(4, 72), (4, 82), (0, 90)], p, W['pietra'], 'far', 8)
    for k in (-1, 1):
        lathe([(5, 0), (5, 44), (6, 45), (0, 60)], p + Vector((k * 34, 0, 0)), W['pietra'], 'far', 8)
    # ポー川と橋
    fy = lambda x: 196 + .16 * x + 22 * math.sin(x * .0055 + .9)  # noqa: E731
    xs = np.linspace(-1400, 1100, 90)
    m = bpy.data.materials.new('tgpo'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N = bl.Nodes(t)
    em, out = N.new('ShaderNodeEmission'), N.new('ShaderNodeOutputMaterial'); em.inputs[0].default_value = (*bl.lin('#6FA0A6'), 1); em.inputs[1].default_value = .95; N.link(em.outputs[0], out.inputs[0])
    mesh('po', [(x, fy(x) + s * 38, BASE + 1.0) for x in xs for s in (-1, 1)], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(89)], m, 'far')
    for s in (-1, 1):
        v = [(x, fy(x) + s * 38, z) for x in xs for z in (BASE + 1, BASE + 6)]
        mesh('sponda', v, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(89)], W['pietra'], 'far')
    for x, na in ((-26, 5), (210, 4), (-330, 5)):
        y0, y1, w, n = fy(x) - 42, fy(x) + 42, 7, na * 10
        v = []
        for i in range(n + 1):
            k = (i / n * na) % 1 if i < n else 0
            lo = BASE + .5 if min(k, 1 - k) < .10 else BASE + .5 + 6.0 * math.sqrt(max(0, 1 - (2 * k - 1) ** 2))
            y = y0 + (y1 - y0) * i / n
            v += [(x - w, y, lo), (x - w, y, BASE + 9), (x + w, y, BASE + 9), (x + w, y, lo)]
        mesh('ponte', v, [(4 * i + a, 4 * i + 4 + a, 4 * i + 5 + a, 4 * i + 1 + a) for i in range(n) for a in range(3)], W['pietra'], 'far')
    fiume = lambda az, d: abs(math.cos(math.radians(az)) * d - fy(math.sin(math.radians(az)) * d)) < 54  # noqa: E731
    mole(pan, 0, 520, 153, BASE, W)
    # 小さな丸屋根と鐘楼
    for az, d, h in ((-21, 640, 46), (17.5, 700, 42), (-40, 560, 40), (33, 600, 38)):
        p = pan.pol(az, d, BASE)
        lathe([(12, 0), (12, h * .60), (13.5, h * .62), (13, h * .66)], p, W['pietra'], 'far', 12); lathe([(12.5 * math.cos(t), h * .66 + 13 * math.sin(t)) for t in np.linspace(0, 1.4, 8)], p, W['tetto_m'], 'far', 14); lathe([(2.6, h * .92), (2.6, h * 1.08), (0, h * 1.18)], p, W['bianco'], 'far', 8)
        q = p + Vector((22, 4, 0)); lathe([(4.2, 0), (4.2, h * .96), (5, h * .97), (0, h * 1.26)], q, W['pietra'], 'far', 4, smooth=False)
    grande = lambda az, d: abs(az) < 6.0 and 455 < d < 640 or abs(az) < 3.2 and 330 < d < 520  # noqa: E731
    vicino = lambda a, d: fiume(a, d) or grande(a, d) or a > 38 and d > 1300  # noqa: E731
    case(pan, -89, 89, 250, 520, BASE, 330, muri, tetti, (13, 20), vicino, (6, 12))
    case(pan, -89, 89, 500, 1000, BASE, 430, muri, tetti, (14, 22), vicino, (8, 16))
    case(pan, -89, 89, 950, 2400, BASE, 420, muri, tetti, (14, 26), vicino, (13, 30))
    case(pan, -89, 89, 100, 200, BASE, 70, muri, tetti, (8, 12), vicino, (4, 7))
    for i in range(46):                            # 川ぞいの並木
        x = -500 + i * 23; pan.blob((x, fy(x) + 48, BASE + 11), 7.5, M['tree'], .28, 2)
    for i in range(60):                            # 足もとの丘の木
        a = r.uniform(-88, 88); d = r.uniform(46, 100)
        pan.blob(pan.pol(a, d, BASE + 14 - (d - 46) * .16), r.uniform(5, 8), M['tree' if i % 3 else 'pine'], .28, 3)


def mattino(pan, M):
    """朝もや。丸い屋根と鐘楼が、うすく立つ"""
    q = plan.LIGHTS['morning']; nebbia = tuple(np.array(q['haze'][0]) * .96)
    H = lambda n, a, b, dd: pan.hazy(bl.material('tm' + n, a, b, .10, stain=.3, stain_scale=.05, grain=0), dd, nebbia)  # noqa: E731
    img = pan.winimg()
    W = dict(p=H('pi', '#D8C6AC', '#C8B498', 300), g=H('te', '#8C9298', '#7C838A', 300), o=H('om', '#7A7480', '#6A6672', 300))
    muri = [pan.hazy(pan.wallmat(f'tmw{i}', c, img), 240, nebbia) for i, c in enumerate(('#EBD09A', '#F3E7CC', '#E3BF9E', '#DDC08A'))]
    tetti = [H('t1', '#C0694A', '#AC5B3F', 240), H('t2', '#8E8F93', '#7B7E84', 240)]
    base = -2.8
    mesh('terra', [tuple(pan.pol(a, d, base)) for a in np.linspace(-90, 90, 41) for d in (30, 4000)], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(40)], H('fo', '#B9B3A6', '#A8A296', 200), 'far')
    for az, d, k in ((-37, 150, 1.0), (52, 230, 1.15)):
        p = pan.pol(az, d, base)
        lathe([(16 * k, 0), (16 * k, 26 * k), (17.5 * k, 27 * k), (17.5 * k, 29 * k), (13 * k, 30 * k), (13 * k, 44 * k), (14.4 * k, 45 * k), (14 * k, 47 * k)], p, W['p'], 'far', 8, smooth=False)
        lathe([(13.4 * k * math.cos(t) ** .9, (47 + 14 * math.sin(t)) * k) for t in np.linspace(0, 1.42, 10)], p, W['g'], 'far', 24)
        lathe([(2.6 * k, 60 * k), (2.6 * k, 67 * k), (3.2 * k, 67.5 * k), (0, 74 * k)], p, W['p'], 'far', 8)
        for i in range(8):
            a = 2 * math.pi * (i + .5) / 8; n = Vector((math.cos(a), math.sin(a), 0)); t = Vector((-n.y, n.x, 0)); c = p + n * (13 * k * math.cos(math.pi / 8) + .08)
            mesh('w', [c + t * x * k + Vector((0, 0, z * k)) for x, z in ((-1.6, 32), (1.6, 32), (1.6, 40), (0, 42), (-1.6, 40))], [(0, 1, 2, 3, 4)], W['o'], 'far')
    for az, d, h in ((-24.5, 190, 74), (38, 260, 80), (-62, 170, 58)):
        p = pan.pol(az, d, base)
        lathe([(5.2, 0), (5.2, h * .74), (6.2, h * .75), (6.2, h * .77), (4.6, h * .78), (4.4, h * .88), (5.2, h * .89), (0, h)], p, W['p'], 'far', 4, smooth=False)
    case(pan, -89, 89, 60, 220, base, 120, muri, tetti, (9, 15), lambda az, d: False, (5, 9))
    case(pan, -89, 89, 220, 700, base, 200, muri, tetti, (12, 20), lambda az, d: False, (8, 14))
