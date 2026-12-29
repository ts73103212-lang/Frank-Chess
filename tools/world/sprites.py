"""葉と花の「房」を Cycles で描いて、1枚の下敷き画像(アトラス)にまとめる。
使い方: python sprites.py            # .cache/sprites/*.png → public/assets/textures/foliage.webp
"""
import math
import os
import sys
import multiprocessing as mp
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
CACHE = os.path.join(HERE, '.cache/sprites')
OUT = os.path.abspath(os.path.join(HERE, 'src', 'foliage.png'))   # 焼き込み用の原寸
WEB = os.path.abspath(os.path.join(HERE, '../../public/assets/textures/foliage.webp'))
RES, CELL, GRID = 512, 256, 4

# 名前 → アトラスの升。rome.py からも使う
CELLS = {n: i for i, n in enumerate([
    'orange_a', 'orange_b', 'bush_a', 'bush_b',
    'boug_a', 'boug_b', 'white_a', 'white_b',
    'vine_a', 'vine_b', 'olive_a', 'geranium',
    'grass', 'grapes', 'lavender', 'daisy'])}


def cell_uv(name, inset=0.012):
    i = CELLS[name]
    x, y = i % GRID, i // GRID
    s = 1 / GRID
    return (x + inset) * s, (y + inset) * s, (x + 1 - inset) * s, (y + 1 - inset) * s


def render(name):
    import bpy
    from mathutils import Vector, Matrix
    import bl
    bl.reset()
    rng = np.random.default_rng(sum(map(ord, name)))
    sc = bpy.context.scene
    V, Fc, C = [], [], []

    def leaf(p, d, n, L, W, c0, c1, fold=0.25, curl=0.3, tip=1.6, rib=0.18, seg=6, base=0.35):
        """p 根元, d 伸びる向き, n 表の向き。c0→c1 は根元→先の色。"""
        d = np.array(d, float); d /= np.linalg.norm(d)
        n = np.array(n, float); n -= d * n.dot(d); n /= np.linalg.norm(n)
        s = np.cross(d, n)
        c0, c1 = np.array(bl.lin(c0)), np.array(bl.lin(c1))
        k = len(V)
        for i in range(seg + 1):
            t = i / seg
            w = W * (math.sin(math.pi * t ** (1 / tip)) ** 0.9 if 0 < t < 1 else 0) + W * 0.02
            q = np.array(p) + d * L * t - n * curl * L * t * t
            col = c0 + (c1 - c0) * t
            for side, e in ((-1, 1.0), (0, 0.0), (1, 1.0)):
                V.append(q + s * side * w + n * e * w * fold)
                C.append(col * (1 + (rib if side == 0 else -0.05)))
        for i in range(seg):
            a = k + i * 3
            Fc.append((a, a + 1, a + 4, a + 3)); Fc.append((a + 1, a + 2, a + 5, a + 4))

    def ball(p, r, c, seg=12):
        c = np.array(bl.lin(c))
        k = len(V)
        R = seg // 2
        for i in range(R + 1):
            th = math.pi * i / R
            for j in range(seg):
                a = 2 * math.pi * j / seg
                V.append(np.array(p) + r * np.array([math.sin(th) * math.cos(a), math.sin(th) * math.sin(a), math.cos(th)]))
                C.append(c)
        for i in range(R):
            for j in range(seg):
                a, b = k + i * seg + j, k + i * seg + (j + 1) % seg
                Fc.append((a, a + seg, b + seg, b))

    def spray(n, L, W, cols, spread=0.62, depth=0.35, up=0.15, **kw):
        """円の中へ、外向きに葉を散らす。奥ほど暗い色から先に置く。"""
        for i in range(n):
            t = (i + 0.5) / n
            r = spread * math.sqrt(t)
            a = i * 2.39996 + rng.normal(0, 0.25)
            c = cols[rng.integers(len(cols))]
            p = np.array([math.cos(a) * r, math.sin(a) * r, depth * (1 - t) * rng.uniform(0.5, 1.0)])
            out = np.array([math.cos(a), math.sin(a), 0])
            d = out * 0.9 + np.array([0, up, 0]) + rng.normal(0, 0.35, 3)
            nn = np.array([0, 0.35, 1.0]) + rng.normal(0, 0.38, 3)
            s = rng.uniform(0.75, 1.15)
            leaf(p, d, nn, L * s, W * s, *c, **kw)

    def flower(p, r, petals, c0, c1, heart, tilt=0.5, w=0.52, cup=-0.25):
        nn = np.array([0, 0, 1]) + rng.normal(0, tilt, 3) * np.array([1, 1, 0.2])
        nn /= np.linalg.norm(nn)
        t1 = np.cross(nn, [0, 1, 0.1]); t1 /= np.linalg.norm(t1)
        t2 = np.cross(nn, t1)
        a0 = rng.uniform(0, 6)
        for i in range(petals):
            a = a0 + 2 * math.pi * i / petals
            d = t1 * math.cos(a) + t2 * math.sin(a) + nn * 0.35
            leaf(np.array(p) + d * r * 0.08, d, nn, r, r * w, c0, c1, fold=0.10, curl=cup + 0.55, tip=0.62, rib=0.03, seg=5)
        ball(np.array(p) + nn * r * 0.12, r * 0.15, heart, 8)

    G_ORANGE = [('#3E6A22', '#5E8E2C'), ('#4A7A26', '#79A63A'), ('#355E22', '#4F7F2A'), ('#5C8C2E', '#93BB48')]
    G_BUSH = [('#3C6428', '#5C8A34'), ('#4A7630', '#7FA848'), ('#34582A', '#4C7830')]
    G_VINE = [('#4B7A2A', '#7FAE3E'), ('#3C6A26', '#5F9032'), ('#5D8E34', '#9CC452')]
    G_OLIVE = [('#5F7F4A', '#8FA872'), ('#4E6E3E', '#7A9860'), ('#6E8E58', '#A9BC8C')]
    base = name.split('_')[0]
    if base == 'orange':
        spray(78 if name[-1] == 'a' else 66, 0.44, 0.125, G_ORANGE, 0.66, 0.50, fold=0.32, curl=0.22)
    elif base == 'bush':
        spray(170 if name[-1] == 'a' else 140, 0.26, 0.082, G_BUSH, 0.76, 0.50, fold=0.25, curl=0.15, tip=1.1)
    elif base == 'boug':
        spray(20, 0.30, 0.10, G_ORANGE[1:], 0.66, 0.10, tip=1.1)
        pal = [('#C9377F', '#E85C9E'), ('#B92A72', '#DB4C90'), ('#DE6AA8', '#F596C2')] if name[-1] == 'a' else [('#D4488C', '#F07FB2'), ('#E57BB0', '#F9A9CC')]
        for i in range(46):
            t = (i + 0.5) / 46
            a, r = i * 2.39996, 0.70 * math.sqrt(t)
            c = pal[rng.integers(len(pal))]
            q = np.array([math.cos(a) * r, math.sin(a) * r, 0.30 + 0.30 * (1 - t) + rng.uniform(0, 0.1)])
            flower(q, rng.uniform(0.115, 0.155), 3, c[0], c[1], '#FFF3D0', 0.55, 0.62, -0.35)
    elif base == 'white':
        spray(96, 0.27, 0.085, G_BUSH, 0.72, 0.25, tip=1.1)
        k = 24 if name[-1] == 'a' else 15
        for i in range(k):
            t = (i + 0.5) / k
            a, r = i * 2.39996 + 0.5, 0.66 * math.sqrt(t)
            q = np.array([math.cos(a) * r, math.sin(a) * r, 0.36 + 0.20 * (1 - t)])
            flower(q, rng.uniform(0.105, 0.135), 5, '#F3EFD9', '#FFFFFB', '#F2C94A', 0.40, 0.50)
    elif base == 'vine':
        for i in range(38):  # 五つに裂けた葉
            t = (i + 0.5) / 38
            a, r = i * 2.39996 + rng.normal(0, 0.2), 0.62 * math.sqrt(t)
            if name[-1] == 'b':
                p = np.array([rng.normal(0, 0.22), 0.80 - 1.6 * t, rng.uniform(0, 0.25)])
            else:
                p = np.array([math.cos(a) * r, math.sin(a) * r, 0.35 * (1 - t) + rng.uniform(0, 0.1)])
            nn = np.array([0, 0.25, 1.0]) + rng.normal(0, 0.33, 3)
            rot = rng.normal(-math.pi / 2, 0.7)
            c = G_VINE[rng.integers(3)]
            s = rng.uniform(0.17, 0.25)
            for ang, l in ((0, 1.0), (0.85, 0.86), (-0.85, 0.86), (1.75, 0.62), (-1.75, 0.62)):
                leaf(p, [math.cos(rot + ang), math.sin(rot + ang), 0], nn, s * l, s * 0.36 * l, *c, fold=0.14, curl=0.10, tip=1.0)
    elif base == 'olive':
        for b in range(9):
            a = math.pi / 2 + (b - 4) * 0.30 + rng.normal(0, 0.05)
            for i in range(13):
                t = i / 12
                q = np.array([math.cos(a) * t * 0.9, -0.85 + math.sin(a) * t * 1.55, 0.12 * math.sin(b * 2) + 0.1])
                sd = 1 if i % 2 else -1
                d = np.array([math.cos(a + sd * 0.75), math.sin(a + sd * 0.75), rng.normal(0, 0.3)])
                leaf(q, d, np.array([0, 0.2, 1]) + rng.normal(0, 0.4, 3), 0.25, 0.034, *G_OLIVE[rng.integers(3)], tip=1.0, curl=0.1)
    elif base == 'geranium':
        spray(40, 0.25, 0.11, [('#4F7E34', '#76A244'), ('#416C2E', '#639038')], 0.70, 0.25, tip=0.75, up=-0.1)
        for i in range(9):
            a, r = i * 2.39996, 0.58 * math.sqrt((i + 0.4) / 9)
            c = np.array([math.cos(a) * r, math.sin(a) * r + 0.08, 0.5])
            for j in range(9):
                o = rng.normal(0, 0.075, 3) * np.array([1, 1, 0.5])
                flower(c + o, 0.075, 5, '#D9382C', '#F2604A', '#FFD9A0', 0.45, 0.55)
    elif base == 'grass':
        for i in range(60):
            x = rng.uniform(-0.8, 0.8)
            c = [('#4F7A2C', '#97B94C'), ('#3F6926', '#7FA840'), ('#5E8834', '#B5CC62')][rng.integers(3)]
            leaf([x, -0.96, rng.uniform(-0.2, 0.2)], [x * 0.5 + rng.normal(0, 0.25), 1, 0], [rng.normal(0, 0.5), 0, 1], rng.uniform(0.7, 1.75) * (1 - 0.35 * abs(x)), 0.030, *c, tip=2.2, curl=0.12)
    elif base == 'grapes':
        for i in range(60):
            t = i / 60
            w = 0.36 * (1 - t) ** 0.7 + 0.03
            a = i * 2.39996
            ball([math.cos(a) * w * 0.8, 0.55 - 1.3 * t, math.sin(a) * w * 0.6 + 0.2], 0.098, ['#8DAE4A', '#A5C35C', '#7A9A3E'][i % 3])
        for ang in (0.2, 1.1, 2.0, 2.9):
            leaf([0, 0.66, 0.35], [math.cos(ang), math.sin(ang), 0], [0, 0.3, 1], 0.42, 0.15, *G_VINE[1], tip=1.0)
    elif base == 'lavender':
        for i in range(26):
            x = rng.uniform(-0.55, 0.55)
            h = rng.uniform(1.1, 1.75) * (1 - 0.35 * abs(x))
            lean = x * 0.55 + rng.normal(0, 0.08)
            top = np.array([x * 0.6 + lean * h * 0.6, -0.95 + h, rng.uniform(-0.2, 0.3)])
            leaf([x * 0.6, -0.95, 0], top - np.array([x * 0.6, -0.95, 0]), [0, 0, 1], h, 0.014, '#5E7F46', '#7E9A62', tip=1.0, curl=0)
            for j in range(12):
                ball(top + np.array([rng.normal(0, 0.030), -j * 0.040, rng.normal(0, 0.03)]), 0.030, ['#8E7CC8', '#A694DA', '#7766B4'][j % 3], 6)
        for i in range(40):
            x = rng.uniform(-0.6, 0.6)
            leaf([x * 0.6, -0.95, 0.1], [x * 1.1, 1, 0], [0, 0, 1], rng.uniform(0.35, 0.75), 0.022, '#5F7F4C', '#93A980')
    else:  # daisy
        for i in range(46):
            x = rng.uniform(-0.8, 0.8)
            leaf([x, -0.95, 0], [x * 0.4 + rng.normal(0, 0.3), 1, 0], [0, 0, 1], rng.uniform(0.35, 0.9), 0.05, '#4F7A2E', '#8CB04A', tip=1.6)
        for i in range(12):
            x = rng.uniform(-0.7, 0.7)
            y = rng.uniform(-0.25, 0.65)
            leaf([x * 0.8, -0.95, 0], [x * 0.2, y + 0.95, 0], [0, 0, 1], y + 0.95, 0.014, '#5C8436', '#7CA04A', tip=1.0, curl=0)
            flower([x, y, 0.3], 0.13, 11, '#FFFDF4', '#FFFFFF', '#F4BE2E', 0.35, 0.20)

    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in V], [], Fc)
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.hstack([np.array(C), np.ones((len(C), 1))]).astype(np.float32).ravel())
    for p in me.polygons:
        p.use_smooth = True
    m = bpy.data.materials.new('leaf'); m.use_nodes = True
    t = m.node_tree
    b = t.nodes['Principled BSDF']
    ca = t.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
    t.links.new(ca.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.42
    b.inputs['Specular IOR Level'].default_value = 0.35
    b.inputs['Transmission Weight'].default_value = 0.0
    me.materials.append(m)
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 2.0
    co = bpy.data.objects.new('c', cam); co.location = (0, 0, 6); sc.collection.objects.link(co); sc.camera = co
    su = bpy.data.lights.new('s', 'SUN'); su.energy = 2.6; su.angle = 0.25; su.color = (1, 0.97, 0.90)
    so = bpy.data.objects.new('s', su); so.rotation_euler = (math.radians(-46), math.radians(24), 0); sc.collection.objects.link(so)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.80, 0.88, 1.0, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.62
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 96; sc.cycles.use_denoising = False
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x = sc.render.resolution_y = RES
    sc.render.threads_mode = 'FIXED'; sc.render.threads = 1
    sc.render.filepath = os.path.join(CACHE, name + '.png')
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    bpy.ops.render.render(write_still=True)
    return name


def bleed(rgba, it=24):
    """透明部分へ縁の色をのばし、縮小時の黒ずみを防ぐ。"""
    a = rgba[..., 3:4]
    c = rgba[..., :3] * a
    w = a.copy()
    col = np.where(a > 0.02, c / np.maximum(a, 1e-4), 0)
    known = (a > 0.02).astype(np.float32)
    col = col * known
    for _ in range(it):
        s = sum(np.roll(col * known, sh, ax) for sh, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)))
        k = sum(np.roll(known, sh, ax) for sh, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)))
        new = (known < 0.5) & (k > 0)
        col = np.where(new, s / np.maximum(k, 1), col)
        known = np.where(new, 1.0, known)
    mean = (c.sum((0, 1)) / np.maximum(w.sum(), 1e-4))
    col = np.where(known > 0.5, col, mean)
    return np.concatenate([col, a], -1)


def pack():
    at = np.zeros((GRID * CELL, GRID * CELL, 4), np.float32)
    for n, i in CELLS.items():
        im = Image.open(os.path.join(CACHE, n + '.png')).convert('RGBA')
        x = np.asarray(im, np.float32) / 255
        x = bleed(x)
        rgb = Image.fromarray((x[..., :3] * 255).astype(np.uint8)).resize((CELL, CELL), Image.LANCZOS)
        al = Image.fromarray((x[..., 3] * 255).astype(np.uint8)).resize((CELL, CELL), Image.LANCZOS)
        r, c = i // GRID, i % GRID
        at[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL, :3] = np.asarray(rgb, np.float32) / 255
        at[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL, 3] = np.asarray(al, np.float32) / 255
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    img = Image.fromarray((at * 255 + 0.5).astype(np.uint8), 'RGBA')
    img.save(OUT)
    img.save(WEB, quality=88, method=6, exact=True)
    print('atlas', os.path.getsize(OUT) // 1024, 'KB png /', os.path.getsize(WEB) // 1024, 'KB webp')


if __name__ == '__main__':
    os.makedirs(CACHE, exist_ok=True)
    todo = [a for a in sys.argv[1:] if a in CELLS] or list(CELLS)
    with mp.get_context('spawn').Pool(3, maxtasksperchild=4) as p:
        for n in p.imap_unordered(render, todo):
            print('ok', n, flush=True)
    pack()
