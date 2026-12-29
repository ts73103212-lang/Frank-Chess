"""遠景。円筒状の1枚絵（空・街・丘）と、手前の木立（透過）を Cycles で描く。
使い方: python panorama.py garden|piazza far|near [幅] [spp]
"""
import math
import os
import sys
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy  # noqa: E402
from mathutils import Vector, noise  # noqa: E402
import bl  # noqa: E402
from bl import Wall, mesh, lathe, sphere, tube, facade, lin  # noqa: E402
import rome  # noqa: E402

TEX = os.path.abspath(os.path.join(HERE, '../../public/assets/textures'))
LON, LAT = 84, (-18, 34)   # 北を中心に ±84度、上下の範囲
HAZE, HAZE_HILL = (0.93, 0.80, 0.74), (0.74, 0.76, 0.90)
rng = np.random.default_rng(9)


def hazy(mat, D, col=HAZE):
    """遠いほど空気の色に溶ける。"""
    if mat.get('hz'):
        return mat
    mat['hz'] = 1
    t = mat.node_tree
    out = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL')
    src = out.inputs[0].links[0].from_socket
    cam = t.nodes.new('ShaderNodeCameraData')
    m1 = t.nodes.new('ShaderNodeMath'); m1.operation = 'DIVIDE'; m1.inputs[1].default_value = -D
    m2 = t.nodes.new('ShaderNodeMath'); m2.operation = 'EXPONENT'
    m3 = t.nodes.new('ShaderNodeMath'); m3.operation = 'SUBTRACT'; m3.inputs[0].default_value = 1.0
    em = t.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (*col, 1)
    mx = t.nodes.new('ShaderNodeMixShader')
    L = t.links.new
    L(cam.outputs['View Distance'], m1.inputs[0]); L(m1.outputs[0], m2.inputs[0]); L(m2.outputs[0], m3.inputs[1]); L(m3.outputs[0], mx.inputs[0])
    L(src, mx.inputs[1]); L(em.outputs[0], mx.inputs[2]); L(mx.outputs[0], out.inputs[0])
    return mat


def pol(az, d, z=0.0):
    a = math.radians(az)
    return Vector((math.sin(a) * d, math.cos(a) * d, z))


def winimg():
    """遠い家の壁: 窓とよろい戸の並び"""
    p = os.path.join(HERE, '.cache/paint/win.png')
    im = np.ones((96, 64, 3), np.float32)
    im[30:66, 22:42] = (.33, .33, .38); im[30:66, 14:21] = (.42, .52, .44); im[30:66, 43:50] = (.42, .52, .44); im[26:30, 14:50] = (1.1, 1.08, 1.0); im[66:70, 18:46] = (1.1, 1.08, 1.0)
    im[92:96] = .90
    Image.fromarray((np.clip(im * .9, 0, 1) * 255).astype(np.uint8)).save(p)
    return bpy.data.images.load(p)


def wallmat(name, col, img):
    m = bl.material(name, col, stain=.35, stain_scale=.06, scale=.05, grain=0)
    t = m.node_tree
    bs = next(n for n in t.nodes if n.type == 'BSDF_DIFFUSE')
    src = bs.inputs[0].links[0].from_socket
    tx = t.nodes.new('ShaderNodeTexImage'); tx.image = img
    uv = t.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'src'
    mu = t.nodes.new('ShaderNodeMix'); mu.data_type = 'RGBA'; mu.blend_type = 'MULTIPLY'; mu.inputs[0].default_value = 1
    t.links.new(uv.outputs[0], tx.inputs[0]); t.links.new(src, mu.inputs[6]); t.links.new(tx.outputs[0], mu.inputs[7]); t.links.new(mu.outputs[2], bs.inputs[0])
    return m


def house(c, w, d, h, rz, wm, rm, roof=.32):
    cr, sr = math.cos(rz), math.sin(rz)
    P = lambda x, y, z: (c[0] + x * cr - y * sr, c[1] + x * sr + y * cr, c[2] + z)  # noqa: E731
    v, f, uv = [], [], []
    for (x0, y0, x1, y1, L) in ((-w, -d, w, -d, 2 * w), (w, -d, w, d, 2 * d), (w, d, -w, d, 2 * w), (-w, d, -w, -d, 2 * d)):
        k = len(v)
        v += [P(x0, y0, -30), P(x1, y1, -30), P(x1, y1, h), P(x0, y0, h)]
        n, m = max(1, round(L / 3.4)), h / 3.6
        uv += [(0, -30 / 3.6), (n, -30 / 3.6), (n, m), (0, m)]
        f.append((k, k + 1, k + 2, k + 3))
    mesh('h', v, f, wm, 'far', uvs=uv)
    e = 0.6
    a, b = w + e, d + e
    rh = min(a, b) * roof * 1.4
    if w > d:
        r0, r1 = P(-(a - b * .9), 0, h + rh), P(a - b * .9, 0, h + rh)
        v = [P(-a, -b, h), P(a, -b, h), P(a, b, h), P(-a, b, h), r0, r1]
        f = [(0, 1, 5, 4), (1, 2, 5), (2, 3, 4, 5), (3, 0, 4)]
    else:
        r0, r1 = P(0, -(b - a * .9), h + rh), P(0, b - a * .9, h + rh)
        v = [P(-a, -b, h), P(a, -b, h), P(a, b, h), P(-a, b, h), r0, r1]
        f = [(0, 1, 4), (1, 2, 5, 4), (2, 3, 5), (3, 0, 4, 5)]
    mesh('r', v, f, rm, 'far')


def blob(c, r, mat, amp=.22, sub=3, sq=(1, 1, 1), freq=1.6):
    """でこぼこの葉のかたまり"""
    import bmesh
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    o = Vector(rng.uniform(-50, 50, 3))
    for v in bm.verts:
        n = noise.noise(v.co * freq + o) * amp + noise.noise(v.co * freq * 3.1 + o) * amp * .55 + noise.noise(v.co * freq * 7 + o) * amp * .30
        q = v.co * (1 + n)
        v.co = Vector((c[0] + q.x * r * sq[0], c[1] + q.y * r * sq[1], c[2] + q.z * r * sq[2]))
    me = bpy.data.meshes.new('blob'); bm.to_mesh(me); bm.free()
    bl._finish(me, 'blob', mat, 'far', True)


def pine(p, h, r, M, n=13):
    """かさ松: 平たい傘と細い幹"""
    tube([p + Vector((0, 0, -6)), p + Vector((r * .06, 0, h * .4)), p + Vector((-r * .03, 0, h * .86))], r * .062, M['trunk'], 'far', 7, taper=(1.2, .8))
    for i in range(5):
        a = i * 1.26 + rng.uniform(0, .5)
        tube([p + Vector((0, 0, h * .70)), p + Vector((math.cos(a) * r * .5, math.sin(a) * r * .5, h * .90))], r * .030, M['trunk'], 'far', 5)
    for i in range(n):
        t = (i + .5) / n
        a, q = i * 2.4, r * .74 * math.sqrt(t)
        blob(p + Vector((math.cos(a) * q, math.sin(a) * q, h * (1.0 - .07 * t))), r * rng.uniform(.34, .46), M['pine'], .30, 4 if h > 20 else 3, (1, 1, .50), 2.2)


def cypress(p, h, r, M):
    prof = [(.0, 0), (.62, .04), (.92, .16), (1.0, .32), (.90, .52), (.66, .72), (.36, .88), (0, 1.0)]
    seg, v, f = 16, [], []
    o = Vector(rng.uniform(-50, 50, 3))
    R = 30
    for i in range(R + 1):
        t = i / R
        rr = np.interp(t, [q[1] for q in prof], [q[0] for q in prof])
        for k in range(seg):
            a = 2 * math.pi * k / seg
            d = Vector((math.cos(a), math.sin(a), t * 5))
            n = 1 + .42 * noise.noise(Vector((d.x * 2.2, d.y * 2.2, t * 15)) + o) + .22 * noise.noise(Vector((d.x * 6, d.y * 6, t * 40)) + o)
            v.append((p[0] + d.x * r * rr * n, p[1] + d.y * r * rr * n, p[2] + h * t))
    for i in range(R):
        for k in range(seg):
            a, b = i * seg + k, i * seg + (k + 1) % seg
            f.append((a, b, b + seg, a + seg))
    mesh('cy', v, f, M['cyp'], 'far', smooth=True)


def tree(p, r, M, n=7, mat='tree'):
    for i in range(n):
        a = i * 2.4
        q = r * .55 * math.sqrt(i / n)
        blob(p + Vector((math.cos(a) * q, math.sin(a) * q, r * (.8 - .5 * i / n))), r * rng.uniform(.45, .65), M[mat], .28, 3, (1, 1, .9), 2.0)


def basilica(p, s, M):
    """大きなドーム。実在の細部は写さず、街の象徴としての形だけを作る。"""
    B = lambda *q: Vector((p[0] + q[0] * s, p[1] + q[1] * s, p[2] + q[2] * s))  # noqa: E731
    def bx(a, b, m='travert'):
        bl.box(B(*a), B(*b), M[m], 'far')
    bx((-2.6, -.4, -1.2), (2.6, 1.6, .95)); bx((-2.7, -.5, .92), (2.7, 1.7, 1.02))
    bx((-.95, -.6, -1.2), (.95, .2, 1.10))
    mesh('ped', [B(-.95, -.62, 1.10), B(.95, -.62, 1.10), B(0, -.62, 1.46)], [(0, 1, 2)], M['travert'], 'far')
    for x in np.linspace(-2.4, 2.4, 13):
        lathe([(.075 * s, 0), (.065 * s, 1.95 * s)], B(x, -.50 if abs(x) > 1 else -.70, -1.05), M['travert'], 'far', 8)
        if abs(x) > 1.05:
            mesh('w', [B(x + .10, -.41, .25), B(x + .30, -.41, .25), B(x + .30, -.41, .66), B(x + .10, -.41, .66)], [(0, 1, 2, 3)], M['dark'], 'far')
    c = B(0, .6, 0)
    lathe([(1.18 * s, 1.0 * s), (1.18 * s, 1.18 * s), (1.02 * s, 1.20 * s), (1.02 * s, 1.92 * s), (1.16 * s, 1.95 * s), (1.16 * s, 2.06 * s), (1.04 * s, 2.08 * s), (1.04 * s, 2.24 * s)], c, M['travert'], 'far', 32)
    for k in range(16):
        a = 2 * math.pi * k / 16
        q = c + Vector((math.cos(a) * 1.11 * s, math.sin(a) * 1.11 * s, 1.2 * s))
        lathe([(.052 * s, 0), (.046 * s, .74 * s)], q, M['travert'], 'far', 8)
        b = a + math.pi / 16
        t = Vector((-math.sin(b), math.cos(b), 0)); o = c + Vector((math.cos(b), math.sin(b), 0)) * 1.035 * s
        mesh('w', [o - t * .085 * s + Vector((0, 0, 1.32 * s)), o + t * .085 * s + Vector((0, 0, 1.32 * s)), o + t * .085 * s + Vector((0, 0, 1.76 * s)), o - t * .085 * s + Vector((0, 0, 1.76 * s))], [(0, 1, 2, 3)], M['dark'], 'far')
    dome = [(1.02 * math.cos(t) ** .92 * s, (2.24 + 1.22 * math.sin(t)) * s) for t in np.linspace(0, 1.36, 18)]
    lathe(dome, c, M['lead'], 'far', 48)
    for k in range(16):
        a = 2 * math.pi * k / 16
        tube([c + Vector((math.cos(a) * r * 1.012, math.sin(a) * r * 1.012, z)) for r, z in dome], .026 * s, M['travert'], 'far', 5)
    lathe([(.24 * s, 3.40 * s), (.24 * s, 3.46 * s), (.15 * s, 3.48 * s), (.15 * s, 3.82 * s), (.20 * s, 3.85 * s), (.17 * s, 3.92 * s), (.03 * s, 4.14 * s), (.035 * s, 4.20 * s), (0, 4.24 * s)], c, M['travert'], 'far', 16)
    for x in (-1.75, 1.75):
        cc = B(x, .5, 0)
        lathe([(.42 * s, 1.0 * s), (.42 * s, 1.44 * s), (.48 * s, 1.47 * s), (.42 * s, 1.50 * s)] + [(.42 * math.cos(t) * s, (1.50 + .46 * math.sin(t)) * s) for t in np.linspace(.05, 1.4, 8)] + [(.07 * s, 2.1 * s), (0, 2.2 * s)], cc, M['lead'], 'far', 24)


def amphitheatre(p, s, M):
    """大きな円形闘技場の遺跡。左は外壁が残り、右は崩れて内側が見える。"""
    N, a, b = 56, 1.0 * s, .82 * s
    th = .25 * s
    P = lambda k, r: Vector((p[0] + math.cos(2 * math.pi * k / N) * a * r, p[1] + math.sin(2 * math.pi * k / N) * b * r, p[2]))  # noqa: E731
    for ring, (rr, tiers) in enumerate(((1.0, 4), (.83, 2.45))):
        for k in range(N):
            q0, q1 = P(k + 1, rr), P(k, rr)   # 外向き
            ang = (k + .5) / N * 360  # 0=東, 270=南
            if ring == 0:
                t = 4 if 150 < ang < 268 else (3 - (ang - 268) / 9 if 268 <= ang < 286 else (4 if ang <= 150 and ang > 60 else 0))
            else:
                t = 2.45 + .18 * math.sin(k * 2.3) + .12 * math.sin(k * 5.1)
            if t <= .3:
                continue
            d = (q1 - q0); L = d.length
            n = Vector((d.y, -d.x, 0)).normalized()
            c = Vector((p[0], p[1], p[2]))
            if n.dot((q0 + q1) / 2 - c) < 0:
                q0, q1 = q1, q0; n = -n
            W = Wall(q0, n)
            if (W.p(1, 0) - q0).dot(q1 - q0) < 0:
                W = Wall(q1, n)
            op = []
            H = t * th
            for i in range(int(t)):
                if i < 3 and (i + .82) * th < H:
                    op.append(dict(u0=L * .24, u1=L * .76, v0=i * th + .04 * th, v1=i * th + .80 * th, arch=L * .25, depth=.09 * s))
                elif i == 3 and k % 2 == 0:
                    op.append(dict(u0=L * .40, u1=L * .60, v0=3 * th + .42 * th, v1=3 * th + .70 * th, depth=.05 * s))
            facade(W, L, H, op, M['ruin'], 'far', base=-.6 * th)
            for i in range(int(t) + 1):  # 帯
                if i * th < H + 1e-3 and i > 0:
                    z = i * th
                    v = [W.p(-.01 * L, z - .06 * th, 0), W.p(1.01 * L, z - .06 * th, 0), W.p(1.01 * L, z - .04 * th, .022 * s), W.p(-.01 * L, z - .04 * th, .022 * s), W.p(1.01 * L, z + .04 * th, .022 * s), W.p(-.01 * L, z + .04 * th, .022 * s), W.p(1.01 * L, z + .05 * th, 0), W.p(-.01 * L, z + .05 * th, 0)]
                    mesh('band', v, [(0, 1, 2, 3), (3, 2, 4, 5), (5, 4, 6, 7)], M['ruin'], 'far')
            if ring == 0 and t > 1:  # 付け柱
                for i in range(int(min(t, 4))):
                    u = 0
                    v = [W.p(u - .05 * L, i * th, 0), W.p(u - .05 * L, i * th, .016 * s), W.p(u + .05 * L, i * th, .016 * s), W.p(u + .05 * L, i * th, 0)]
                    v += [q + Vector((0, 0, .93 * th)) for q in v]
                    mesh('col', v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], M['ruin'], 'far')
            # 裏側（向こうの壁の内面）と上面
            mesh('back', [W.p(0, -.6 * th, -.10 * s), W.p(L, -.6 * th, -.10 * s), W.p(L, H, -.10 * s), W.p(0, H, -.10 * s), W.p(L, H, 0), W.p(0, H, 0)], [(1, 0, 3, 2), (3, 5, 4, 2)], M['ruin_d'], 'far')
    lathe([(.60 * s, .2 * th), (.80 * s, 1.9 * th)], p, M['ruin_d'], 'far', 48, sy=.82)


def mats():
    bl.reset()
    M = {}
    img = winimg()
    for i, c in enumerate(('#E3B083', '#E9CB9C', '#D99A7E', '#EBDCBD', '#D8A468', '#E2BBA0')):
        M[f'w{i}'] = hazy(wallmat(f'pw{i}', c, img), 2100)
    M['roof0'] = hazy(bl.material('pr0', '#C47A55', '#A85F42', .5, stain=.4, stain_scale=.1, grain=.12), 2100)
    M['roof1'] = hazy(bl.material('pr1', '#B56B4B', '#9A573D', .5, stain=.4, stain_scale=.1, grain=.12), 2100)
    M['travert'] = hazy(bl.material('ptr', '#F0E2C8', '#DDCBAA', .10, stain=.3, stain_scale=.05, grain=0), 2300)
    M['lead'] = hazy(bl.material('ple', '#A9B7BC', '#93A4AC', .10, stain=.3, stain_scale=.05, grain=0), 2300)
    M['dark'] = hazy(bl.material('pdk', '#6B655F', '#5C5650', 1, stain=0, grain=0), 2300)
    M['pine'] = hazy(bl.material('ppi', '#4F7038', '#39562C', .55, stain=.25, stain_scale=.2, grain=.35), 1700)
    M['cyp'] = hazy(bl.material('pcy', '#3F5F37', '#2E4A2C', .8, stain=.25, stain_scale=.3, grain=.35), 1700)
    M['tree'] = hazy(bl.material('ptt', '#6F8E45', '#517034', .4, stain=.25, stain_scale=.2, grain=.35), 1700)
    M['trunk'] = hazy(bl.material('ptk', '#8A6248', '#6B4A36', 1, stain=.2, grain=.1), 1700)
    M['grass'] = hazy(bl.material('pgr', '#93A85A', '#7B9248', .05, stain=.4, stain_scale=.02, grain=.2), 1700)
    M['street'] = hazy(bl.material('pst', '#C2A888', '#8FA05E', .035, stain=.4, stain_scale=.02, grain=.15), 2100)
    M['hill'] = hazy(bl.material('phi', '#7E9468', '#6B8258', .004, stain=.3, stain_scale=.002, grain=0), 2900, HAZE_HILL)
    M['ruin'] = hazy(bl.material('prn', '#E4C9A2', '#C7A67C', .10, stain=.55, stain_scale=.07, grain=.10), 1500)
    M['ruin_d'] = hazy(bl.material('prd', '#C9AB84', '#A98A66', .10, stain=.55, stain_scale=.07, grain=.10), 1500)
    return M


def hills(M, base, amps, az0=-90, az1=90):
    for d, h, se in amps:
        n = 140
        v, f = [], []
        for i in range(n + 1):
            az = az0 + (az1 - az0) * i / n
            e = h * (.55 + .30 * math.sin(az * .061 + se) + .22 * math.sin(az * .137 + se * 2.1) + .08 * math.sin(az * .41 + se))
            v += [tuple(pol(az, d, base - 200)), tuple(pol(az, d, base + max(e, 5)))]
        for i in range(n):
            f.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
        mesh('hill', v, f, M['hill'], 'far', smooth=True)


def city(M, dmin, dmax, n, base, gap=(), trees=0):
    """家並み。近いほどすきまを詰め、屋根が重なって見える密度にする。"""
    Q = np.zeros((0, 3))
    k = 0
    for i in range(n * 9):
        if k >= n:
            break
        az = rng.uniform(-88, 88); d = dmin + (dmax - dmin) * rng.uniform() ** .95
        if any(abs(az - g) < w and d > dn for g, w, dn in gap):
            continue
        p = pol(az, d)
        w, dp, h = rng.uniform(5, 12), rng.uniform(4.5, 8.5), rng.uniform(8, 18)
        if i > n * 6:  # 余ったすきまは木で埋める
            break
        s = (w + dp) * .52
        if len(Q) and (np.hypot(Q[:, 0] - p.x, Q[:, 1] - p.y) < (Q[:, 2] + s)).any():
            continue
        Q = np.vstack([Q, [p.x, p.y, s]])
        k += 1
        house((p.x, p.y, base + d * .014), w, dp, h, math.radians(-az) + rng.choice([0, math.pi / 2]) + rng.normal(0, .14), M[f'w{rng.integers(6)}'], M[f'roof{rng.integers(2)}'])
    for i in range(trees):
        az = rng.uniform(-88, 88); d = dmin * .8 + (dmax * .8 - dmin * .8) * rng.uniform() ** 1.2
        if any(abs(az - g) < w and d > dn for g, w, dn in gap):
            continue
        blob(pol(az, d, base + d * .014 + rng.uniform(3, 9)), rng.uniform(4, 8), M[['tree', 'pine'][i % 2]], .30, 2, (1.2, 1.2, .9), 2)
    print('houses', k)


def scene(place, layer):
    M = mats()
    if place == 'garden':
        eye = Vector((0, 0, 0)); base = -34
        if layer == 'far':
            hills(M, -30, ((6500, 420, .4), (4200, 230, 2.0), (2600, 96, 4.1)))
            mesh('ground', [tuple(pol(a, 3000, base)) for a in range(-95, 96, 10)] + [(60, -10, base), (-60, -10, base)], [tuple(range(22))], M['street'], 'far')
            city(M, 80, 1000, 1500, base, gap=((-9, 12, 370), (-9, 5.5, 250)), trees=260)
            basilica(pol(-9, 470, base + 33), 27.0, M)
            for az, d, s in ((24, 520, 8.5), (-38, 620, 9.0), (47, 760, 11)):
                q = pol(az, d, base + 14)
                bl.box((q.x - 1.3 * s, q.y - s, q.z - 30), (q.x + 1.3 * s, q.y + s, q.z + 1.1 * s), M['w3'], 'far')
                lathe([(.8 * s, 1.0 * s), (.8 * s, 1.75 * s), (.88 * s, 1.8 * s)] + [(.8 * math.cos(t) * s, (1.8 + .85 * math.sin(t)) * s) for t in np.linspace(0, 1.4, 9)] + [(.12 * s, 2.95 * s), (0, 3.15 * s)], q, M['lead'], 'far', 24)
            for az, d, s in ((12, 300, 2.7), (-27, 360, 3.0), (60, 330, 2.8), (-60, 300, 3.0)):  # 鐘楼
                q = pol(az, d, base)
                bl.box((q.x - s, q.y - s, q.z - 10), (q.x + s, q.y + s, q.z + 38), M['w2'], 'far')
                for k in range(3):
                    z = q.z + 20 + k * 6
                    for u in (-.45, .45):
                        mesh('bw', [(q.x + (u - .22) * s, q.y - s - .05, z), (q.x + (u + .22) * s, q.y - s - .05, z), (q.x + (u + .22) * s, q.y - s - .05, z + 3.6), (q.x + (u - .22) * s, q.y - s - .05, z + 3.6)], [(0, 1, 2, 3)], M['dark'], 'far')
                mesh('sp', [(q.x - s * 1.1, q.y - s * 1.1, q.z + 38), (q.x + s * 1.1, q.y - s * 1.1, q.z + 38), (q.x + s * 1.1, q.y + s * 1.1, q.z + 38), (q.x - s * 1.1, q.y + s * 1.1, q.z + 38), (q.x, q.y, q.z + 44)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], M['roof0'], 'far')
            for i in range(64):
                az = rng.uniform(-86, 86); d = rng.uniform(150, 900)
                if abs(az + 9) < 8 and d < 480:
                    d = 340 + rng.uniform(0, 90); az = -9 + (8 + rng.uniform(0, 4)) * rng.choice([-1, 1])
                q = pol(az, d, base + d * .014)
                (pine(q, rng.uniform(19, 27), rng.uniform(7, 11), M, 8) if i % 3 == 0 else (cypress(q, rng.uniform(18, 27), rng.uniform(2.2, 3.2), M) if i % 3 == 1 else tree(q + Vector((0, 0, 4)), rng.uniform(6, 10), M)))
        else:
            for az, d, h, r in ((-33, 62, 40, 13), (-46, 78, 42, 15), (22, 66, 36.5, 11.5), (55, 60, 41, 14), (69, 80, 43, 16), (-70, 70, 41, 15)):
                pine(pol(az, d, base), h, r, M, 15)
            for az, d, h in ((-24.5, 58, 37), (-22.3, 64, 35), (-20.7, 60, 31), (9.5, 70, 35), (12.0, 66, 31.5), (34, 58, 38), (36.5, 62, 35.5), (40, 60, 33), (-56, 58, 38), (-59, 62, 35), (80, 60, 38), (-81, 60, 37)):
                cypress(pol(az, d, base), h, 3.1, M)
            for i in range(34):
                az = -84 + 168 * (i + rng.uniform(0, .8)) / 34
                tree(pol(az, rng.uniform(42, 56), base + 10.5 + rng.uniform(-3, 3)), rng.uniform(6.5, 9.5), M, 7, ['tree', 'pine'][i % 2])
    else:
        eye = Vector((0, 0, 0)); base = -9
        if layer == 'far':
            hills(M, -12, ((6500, 330, 1.4), (4200, 190, 3.0), (2400, 70, 5.1)))
            mesh('ground', [tuple(pol(a, 3000, base)) for a in range(-95, 96, 10)] + [(60, -10, base), (-60, -10, base)], [tuple(range(22))], M['grass'], 'far')
            amphitheatre(pol(3, 285, base), 57, M)
            city(M, 330, 1000, 620, base, gap=((3, 16, 0),), trees=160)
            for i in range(30):  # 折れた円柱の並び
                q = pol(-34 + i * 1.15 if i < 14 else 28 + (i - 14) * 1.25, 96 + 10 * math.sin(i), base)
                h = rng.uniform(3, 10)
                lathe([(1.0, 0), (1.0, .6), (.72, .8), (.64, h), (.95, h + .3), (.95, h + .8), (0, h + .8)], q, M['ruin'], 'far', 10)
            for i in range(46):
                az = rng.uniform(-86, 86); d = rng.uniform(125, 420)
                if abs(az - 3) < 15:
                    d = 380 + rng.uniform(0, 80) if rng.uniform() < .4 else 150; az = az if d > 200 else (3 + rng.choice([-1, 1]) * rng.uniform(13, 22))
                q = pol(az, d, base)
                (pine(q, rng.uniform(17, 25), rng.uniform(7, 11), M, 9) if i % 2 == 0 else (cypress(q, rng.uniform(15, 24), rng.uniform(2.0, 3.0), M) if i % 4 == 1 else tree(q, rng.uniform(5, 8), M)))
        else:
            for az, d, h, r in ((-36, 58, 24, 12), (-50, 70, 25, 14), (38, 54, 23, 11), (62, 60, 25, 14), (-72, 60, 24, 13)):
                pine(pol(az, d, base), h, r, M, 15)
            for az, d, h in ((-25, 52, 19), (-23, 55, 17), (27.5, 50, 19.5), (30, 54, 17), (48, 50, 19), (76, 55, 20), (-62, 50, 19)):
                cypress(pol(az, d, base), h, 2.0, M)
            for i in range(30):
                az = -84 + 168 * (i + rng.uniform(0, .8)) / 30
                tree(pol(az, rng.uniform(34, 44), base + .2 + rng.uniform(-1, .6)), rng.uniform(2.6, 4.4), M, 6, ['tree', 'pine'][i % 2])
    return eye


def sky(w, h):
    """空と雲（リニア色）。実行時の空のグラデーションと同じ式。"""
    from paint import fbm
    lat = np.linspace(LAT[1], LAT[0], h)[:, None]
    t = np.clip(lat / 34, 0, 1)
    top, mid, hor = np.array([.150, .345, .800]), np.array([.40, .60, .92]), np.array([1.02, .83, .66])
    t = t[..., None]
    a = np.clip(t / .30, 0, 1); a = a * a * (3 - 2 * a)
    c = hor + (mid - hor) * a
    b = np.clip((t - .20) / .80, 0, 1); b = b * b * (3 - 2 * b)
    c = c + (top - c) * b
    c = np.broadcast_to(c, (h, w, 3)).copy()
    # 積雲
    n = fbm(1024, 2048, 2.1, 77, 5)
    d = fbm(1024, 2048, 1.7, 78, 14)
    yy = np.linspace(LAT[1], LAT[0], h); xx = np.linspace(0, 1, w)
    persp = 1.0 / np.maximum(np.sin(np.radians(np.maximum(yy, 1.5))) + .10, .05)
    v = (persp * 62).astype(int) % 1024
    u = ((xx[None] - .5) * (persp[:, None] * .17) * 2048 + 700).astype(int) % 2048
    cl = n[v[:, None], u] * .72 + d[v[:, None], u] * .28
    cov = np.clip((cl - .56) / .17, 0, 1) ** 1.2 * np.clip((yy - 3) / 5, 0, 1)[:, None] * np.clip((33 - yy) / 9, 0, 1)[:, None]
    lit = np.clip((cl - .55) / .22, 0, 1)
    cc = np.array([.80, .74, .78]) + (np.array([1.35, 1.20, 1.04]) - np.array([.80, .74, .78])) * (1 - .55 * lit)[..., None]
    return c * (1 - cov[..., None] * .80) + cc * cov[..., None] * .80


def render(place, layer, W=3072, spp=40):
    H = int(W * (LAT[1] - LAT[0]) / (2 * LON))
    eye = scene(place, layer)
    sc = bpy.context.scene
    rome.world_light(sc)
    lk = bpy.data.objects.get('leak')
    if lk:
        bpy.data.objects.remove(lk)
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = spp; sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 3; sc.cycles.diffuse_bounces = 1
    sc.render.film_transparent = True
    cd = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cd); sc.collection.objects.link(co); sc.camera = co
    co.location = eye; co.rotation_euler = (math.radians(90), 0, 0)
    cd.type = 'PANO'; cd.clip_end = 20000; cd.clip_start = 1
    tgt = cd if hasattr(cd, 'panorama_type') else cd.cycles
    tgt.panorama_type = 'EQUIRECTANGULAR'
    tgt.latitude_min, tgt.latitude_max = math.radians(LAT[0]), math.radians(LAT[1])
    tgt.longitude_min, tgt.longitude_max = math.radians(-LON), math.radians(LON)
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.view_settings.view_transform = 'Raw'
    sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '32'
    out = os.path.join(HERE, '.cache', f'pano_{place}_{layer}')
    sc.render.filepath = out + '.exr'
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(out + '.exr'); im.colorspace_settings.name = 'Non-Color'
    a = np.empty(len(im.pixels), np.float32); im.pixels.foreach_get(a)
    a = a.reshape(im.size[1], im.size[0], 4)[::-1]
    np.save(out + '.npy', a.astype(np.float16)); os.remove(out + '.exr')
    compose(place, layer)


def denoise(a, it=1):
    """平らな所のざらつきだけを取る（輪郭は残す）。"""
    from scipy.ndimage import median_filter, gaussian_filter
    m = np.stack([median_filter(a[..., i], 3) for i in range(3)], -1)
    g = np.stack([gaussian_filter(m[..., i], 1.0) for i in range(3)], -1)
    e = np.abs(m - g).max(-1, keepdims=True)
    return m + (g - m) * np.clip(1 - e / .06, 0, 1)


def compose(place, layer):
    a = np.load(os.path.join(HERE, '.cache', f'pano_{place}_{layer}.npy')).astype(np.float32)
    h, w = a.shape[:2]
    al = np.clip(a[..., 3:4], 0, 1)
    if layer == 'far':
        rgb = a[..., :3] + sky(w, h) * (1 - al)
        rgb = denoise(rgb)
        o = np.clip(rome.grade(rgb), 0, 1)
        im = Image.fromarray((o * 255 + .5).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.7))
        im.save(os.path.join(TEX, f'pano_{place}_far.jpg'), quality=84, subsampling=1, progressive=True)
    else:
        from sprites import bleed
        rgb = np.where(al > .01, a[..., :3] / np.maximum(al, .01), 0)
        rgb = denoise(rgb)
        o = np.clip(rome.grade(rgb), 0, 1)
        b = bleed(np.concatenate([o, al], -1), 12)
        # 空しか写らない上側を切り、実行時の重ね塗りを減らす
        im = Image.fromarray((np.clip(b, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
        im.save(os.path.join(TEX, f'pano_{place}_near.webp'), quality=82, method=6)
    print('pano', place, layer, im.size, flush=True)


if __name__ == '__main__':
    place, layer = sys.argv[1], sys.argv[2]
    if len(sys.argv) > 3 and sys.argv[3] == 'compose':
        compose(place, layer)
    else:
        render(place, layer, *(int(v) for v in sys.argv[3:5]))
