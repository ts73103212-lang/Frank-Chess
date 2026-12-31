"""葉のカードと布。どちらも頂点色で光を持ち、実行時は軽い材質1つで描く。"""
from __future__ import annotations
import math
import numpy as np
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import bl
import plan
from sprites import cell_uv


def leaf_light(light):
    """(日なた, 日かげ) の葉の色。街の光に合わせる"""
    a, b = plan.LIGHTS[light]['leaf']
    return np.array(a), np.array(b)


class Foliage:
    def __init__(self, light='day'):
        self.sunlit, self.shade = leaf_light(light)
        self.sun = np.array(plan.sun(light))
        self.cards = []    # dict(p, n, up, s, cell, ref, sway, tint, occ)
        self.cores = []    # 透けて見えないための暗い芯
        self.fruit = []
        self.r = np.random.default_rng(31)

    def mark(self):
        return len(self.cards), len(self.cores), len(self.fruit)

    def lift(self, m, h):
        """m より後に足した葉を、h だけ持ち上げる（bl.raised から）"""
        d = np.array([0, 0, h], float)
        for q in self.cards[m[0]:]:
            q['p'], q['ref'] = q['p'] + Vector(d), q['ref'] + Vector(d)
        self.cores[m[1]:] = [(np.array(c, float) + d, *o) for c, *o in self.cores[m[1]:]]
        self.fruit[m[2]:] = [(np.array(p, float) + d, *o) for p, *o in self.fruit[m[2]:]]

    def card(self, p, n, s, cell, ref=None, sway=0.3, tint=(1, 1, 1), up=None, occ=1.0, roll=None):
        p, n = Vector(p), Vector(n).normalized()
        base_up = cell in ('grass', 'daisy', 'lavender', 'olive_a', 'vine_b', 'grapes')
        if roll is None:
            roll = self.r.normal(0, 0.12) if base_up else self.r.uniform(0, 2 * math.pi)
        self.cards.append(dict(p=p, n=n, s=float(s), cell=cell, ref=Vector(ref) if ref is not None else p - n, sway=sway, tint=tint, roll=roll, occ=occ))

    def bush(self, c, rad, cells, n, s, core=0.62, sway=0.25, tint=(1, 1, 1), low=-0.35):
        c, rad = np.array(c, float), np.array(rad, float)
        for i in range(n):
            t = (i + .5) / n
            z = low + (1 - low) * (1 - t) ** .9
            a = i * 2.39996 + self.r.normal(0, .15)
            rr = math.sqrt(max(0, 1 - z * z))
            d = np.array([math.cos(a) * rr, math.sin(a) * rr, z])
            p = c + d * rad * self.r.uniform(.72, .96)
            nn = d + self.r.normal(0, .25, 3) + np.array([0, -.35, .15])
            self.card(p, nn, s * self.r.uniform(.85, 1.15), cells[i % len(cells)], ref=c - np.array([0, 0, rad[2] * .4]), sway=sway * (.5 + .5 * max(z, 0)), tint=tint, occ=.78 + .22 * max(0, z))
        if core:
            self.cores.append((c - np.array([0, 0, rad[2] * .05]), rad * core, tint))

    def crown(self, c, rad, cells, n, s, seed=1, core=0.62, tint=(1, 1, 1), lobes=6):
        """いくつかのこんもりした塊で樹冠をつくる。"""
        r = np.random.default_rng(seed)
        c, rad = np.array(c, float), np.array(rad, float)
        L = [(np.zeros(3), 1.0)]
        for i in range(lobes):
            a = 2 * math.pi * i / lobes + r.normal(0, .2)
            z = r.uniform(-.25, .55)
            L.append((np.array([math.cos(a) * .52, math.sin(a) * .52, z * .7]), r.uniform(.52, .66)))
        for i in range(n):
            o, k = L[i % len(L)]
            while True:
                d = r.normal(0, 1, 3)
                d /= np.linalg.norm(d)
                q = o + d * k * r.uniform(.80, 1.0)
                if d[2] > -.55 and all(np.linalg.norm(q - o2) > k2 * .72 for o2, k2 in L if o2 is not o):
                    break
            p = c + q * rad
            nn = d + r.normal(0, .28, 3) + np.array([0, -.30, .10])
            h = (q[2] + 1) / 2
            self.card(p, nn, s * r.uniform(.80, 1.15), cells[int(r.integers(len(cells)))], ref=c + o * rad * .8 - np.array([0, 0, rad[2] * .25]), sway=.35 + .3 * np.linalg.norm(q), tint=tint, occ=.62 + .38 * min(1, h * 1.25))
        for o, k in L:
            self.cores.append((c + o * rad, rad * k * core, tint))
        self.lobes = [(c + o * rad, rad * k) for o, k in L]

    def tuft(self, p, rad, h, cell, n):
        for i in range(n):
            a = i * 2.39996
            q = rad * .6 * math.sqrt(i / n)
            self.card((p[0] + math.cos(a) * q, p[1] + math.sin(a) * q, p[2] + h * .42), (math.cos(a) * .3, -1, .15), h, cell, ref=(p[0], p[1], p[2] - .3), sway=.55, roll=self.r.normal(0, .08))

    def oranges(self, n, seed=0):
        """樹冠のこぶの表面に実らせる。カメラのある南側を多めに。"""
        r = np.random.default_rng(seed)
        i = 0
        while i < n:
            c, rad = self.lobes[int(r.integers(1, len(self.lobes)))]
            d = r.normal(0, 1, 3); d /= np.linalg.norm(d)
            if d[2] > .35 or d[2] < -.75 or d[1] > .35:
                continue
            p = c + d * rad * r.uniform(1.0, 1.08)
            if any(np.linalg.norm((p - c2) / r2) < .92 for c2, r2 in self.lobes if c2 is not c) or any(np.linalg.norm(p - q) < .24 for q, _ in self.fruit):
                continue
            self.fruit.append((p, r.uniform(.088, .108)))
            i += 1

    # ---- 光
    def light(self, static, sun):
        v, f, k = [], [], 0
        for o in static:
            me = o.data
            v += [tuple(q.co) for q in me.vertices]
            f += [tuple(i + k for i in p.vertices) for p in me.polygons]
            k += len(me.vertices)
        bvh = BVHTree.FromPolygons(v, f)
        S = Vector(sun)
        cores = [(Vector(c), Vector(r)) for c, r, _ in self.cores]

        def vis(p, skip=0.0):
            if bvh.ray_cast(p + S * .06, S, 40)[0] is not None:
                return 0.0
            block = 1.0
            for c, r in cores:
                q = Vector(((p.x - c.x) / r.x, (p.y - c.y) / r.y, (p.z - c.z) / r.z))
                d = Vector((S.x / r.x, S.y / r.y, S.z / r.z))
                b, a, cc = q.dot(d), d.dot(d), q.dot(q) - 1
                disc = b * b - a * cc
                if disc > 0 and (-b + math.sqrt(disc)) > 0 and cc > 0:
                    block *= .35
            return block
        self.vis = vis
        for c in self.cards:
            nn = (c['p'] - c['ref']).normalized()
            d = nn.dot(S)
            s = np.clip((d + .35) / 1.15, 0, 1) ** 1.1
            c['sun'] = float(s * vis(c['p']))
            c['sky'] = float((.62 + .38 * max(0, nn.z)) * c['occ'])
        self.lit = True

    def color(self, c, h=0.5):
        """カード内でも上ほど明るくする。"""
        sun = c['sun'] * (.82 + .36 * h)
        return (self.shade * c['sky'] * (.80 + .40 * h) + self.sunlit * sun) * np.array(c['tint'])

    def arrays(self):
        P, UV, COL, SW, I = [], [], [], [], []
        for c in self.cards:
            n = c['n']
            up = Vector((0, 0, 1)) - n * n.z
            up = up.normalized() if up.length > 1e-3 else Vector((0, 1, 0))
            rt = up.cross(n)
            a = c['roll']
            u2 = up * math.cos(a) + rt * math.sin(a)
            r2 = rt * math.cos(a) - up * math.sin(a)
            u0, v0, u1, v1 = cell_uv(c['cell'])
            h = c['s'] / 2
            k = len(P)
            for sx, sy, u, v in ((-1, -1, u0, v1), (1, -1, u1, v1), (1, 1, u1, v0), (-1, 1, u0, v0)):
                q = c['p'] + r2 * sx * h + u2 * sy * h
                P.append(tuple(q)); UV.append((u, v))
                COL.append(self.color(c, .5 + .5 * (q.z - c['p'].z) / h))
                SW.append(c['sway'] * (.55 + .45 * sy))
            I += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
        return np.array(P), np.array(UV), np.array(COL), np.array(SW), np.array(I)

    def core_arrays(self):
        """芯と果実（不透明、頂点色）"""
        P, COL, I = [], [], []

        def ball(c, rad, seg, rings, colf):
            k = len(P)
            for i in range(rings + 1):
                th = math.pi * i / rings
                for j in range(seg):
                    a = 2 * math.pi * j / seg
                    d = np.array([math.sin(th) * math.cos(a), math.sin(th) * math.sin(a), math.cos(th)])
                    P.append(np.array(c) + d * rad); COL.append(colf(d))
            for i in range(rings):
                for j in range(seg):
                    a, b = k + i * seg + j, k + i * seg + (j + 1) % seg
                    if i > 0:
                        I.append((a, a + seg, b))
                    if i < rings - 1:
                        I.append((b, a + seg, b + seg))
        SUN, SUNLIT, SHADE = self.sun, self.sunlit, self.shade
        for c, rad, tint in self.cores:
            g = np.array(bl.lin('#2E4A1E')) * np.array(tint)
            v = self.vis(Vector(c) + Vector(SUN) * max(rad))
            ball(c, rad, 9, 6, lambda d: g * (SHADE * (.6 + .4 * d[2]) * .8 + SUNLIT * .55 * v * max(0, d.dot(SUN))))
        ncore = len(I)
        for c, rad in self.fruit:
            o = np.array(bl.lin('#F08A1C'))
            v = max(.35, self.vis(Vector(c)))
            ball(c, np.array([rad] * 3), 9, 6, lambda d: o * (SHADE * (.55 + .45 * d[2]) * .75 + np.array([.10, .04, .0]) + SUNLIT * 1.05 * v * np.clip((d.dot(SUN) + .25) / 1.25, 0, 1)))
        return np.array(P), np.array(COL), np.array(I), ncore

    # ---- 確認・焼き込み用
    def to_blender(self, atlas, name):
        P, UV, COL, SW, I = self.arrays()
        img = bpy.data.images.load(atlas)
        m = bpy.data.materials.new(name); m.use_nodes = True
        t = m.node_tree; t.nodes.clear()
        out = t.nodes.new('ShaderNodeOutputMaterial'); mix = t.nodes.new('ShaderNodeMixShader'); tr = t.nodes.new('ShaderNodeBsdfTransparent')
        em = t.nodes.new('ShaderNodeEmission'); tx = t.nodes.new('ShaderNodeTexImage'); tx.image = img
        vc = t.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'L'
        mu = t.nodes.new('ShaderNodeMix'); mu.data_type = 'RGBA'; mu.blend_type = 'MULTIPLY'; mu.inputs[0].default_value = 1
        uv = t.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'uv'
        gt = t.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = .5
        L = t.links.new
        L(uv.outputs[0], tx.inputs[0]); L(tx.outputs[0], mu.inputs[6]); L(vc.outputs[0], mu.inputs[7]); L(mu.outputs[2], em.inputs[0]); L(tx.outputs[1], gt.inputs[0])
        L(gt.outputs[0], mix.inputs[0]); L(tr.outputs[0], mix.inputs[1]); L(em.outputs[0], mix.inputs[2]); L(mix.outputs[0], out.inputs[0])
        me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in P], [], [tuple(map(int, i)) for i in I])
        ul = me.uv_layers.new(name='uv'); vi = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', vi)
        q = UV[vi].copy(); q[:, 1] = 1 - q[:, 1]
        ul.data.foreach_set('uv', q.astype(np.float32).ravel())
        ca = me.color_attributes.new('L', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.hstack([COL, np.ones((len(COL), 1))]).astype(np.float32).ravel())
        me.materials.append(m)
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        P, COL, I, _ = self.core_arrays()
        solid(name + '_core', P, COL, I)

    def occluder(self, name):
        """焼き込みの影用。カード1枚を葉ほどの不透明な小片にばらす。"""
        r = np.random.default_rng(2)
        V, Fc = [], []
        for c in self.cards:
            n = 9 if c['s'] > .7 else 6
            nrm = c['n']; up = nrm.orthogonal().normalized(); rt = nrm.cross(up)
            for _ in range(n):
                a, q = r.uniform(0, 6.28), c['s'] * .42 * math.sqrt(r.uniform())
                p = c['p'] + up * math.cos(a) * q + rt * math.sin(a) * q
                l = c['s'] * r.uniform(.10, .15)
                d = (up * r.normal() + rt * r.normal() + nrm * r.normal() * .6).normalized()
                e = (nrm.cross(d) + up * r.normal() * .3).normalized()
                k = len(V)
                V += [p - d * l, p + e * l * .55, p + d * l, p - e * l * .55]
                Fc.append((k, k + 1, k + 2, k + 3))
        me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], Fc)
        m = bl.material('occ_leaf', '#5F7F3A', stain=0, grain=0)
        me.materials.append(m)
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        P, COL, I, _ = self.core_arrays()
        me = bpy.data.meshes.new(name + 'c'); me.from_pydata([tuple(v) for v in P], [], [tuple(map(int, i)) for i in I]); me.materials.append(m)
        o = bpy.data.objects.new(name + 'c', me); bpy.context.scene.collection.objects.link(o)


def solid(name, P, COL, I):
    m = bpy.data.materials.new(name); m.use_nodes = True
    t = m.node_tree; t.nodes.clear()
    out = t.nodes.new('ShaderNodeOutputMaterial'); em = t.nodes.new('ShaderNodeEmission'); vc = t.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'L'
    t.links.new(vc.outputs[0], em.inputs[0]); t.links.new(em.outputs[0], out.inputs[0])
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in P], [], [tuple(map(int, i)) for i in I])
    ca = me.color_attributes.new('L', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.hstack([COL, np.ones((len(COL), 1))]).astype(np.float32).ravel())
    me.materials.append(m)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o


class Cloth:
    """旗・洗濯物・ロープ。頂点色＋ゆれの重み。"""

    def __init__(self, light='day'):
        self.sunlit, self.shadow = leaf_light(light)
        self.P, self.C, self.S, self.I = [], [], [], []

    def mark(self):
        return len(self.P)

    def lift(self, m, h):
        self.P[m:] = [(x, y, z + h) for x, y, z in self.P[m:]]

    def _add(self, v, c, s, f):
        k = len(self.P)
        self.P += [tuple(map(float, q)) for q in v]; self.C += [tuple(q) for q in c]; self.S += list(s); self.I += [tuple(k + i for i in t) for t in f]

    def shade(self, col, lit=1.0):
        return np.array(bl.lin(col)) * (self.shadow * .75 + self.sunlit * .62 * lit)

    def string(self, P, w=.010):
        c = np.array(bl.lin('#6B5138')) * .8
        for a, b in zip(P[:-1], P[1:]):
            a, b = np.array(a, float), np.array(b, float)
            self._add([a - [0, 0, w], b - [0, 0, w], b + [0, 0, w], a + [0, 0, w]], [c] * 4, [0.05] * 4, [(0, 1, 2), (0, 2, 3)])

    def pennant(self, a, b, h, col):
        a, b = np.array(a, float), np.array(b, float)
        m = (a + b) / 2
        a, b = m + (a - m) * .86, m + (b - m) * .86
        c = self.shade(col, .75)
        mid = (a + b) / 2 - [0, 0, h * .5]
        self._add([a, b, a * .75 + b * .25 - [0, 0, h * .5], a * .25 + b * .75 - [0, 0, h * .5], (a + b) / 2 - [0, 0, h]], [c, c, c * .94, c * .94, c * .88], [0, 0, .5, .5, 1],
                  [(0, 2, 3), (0, 3, 1), (2, 4, 3)])

    def sheet(self, a, b, h, col, nx=4, ny=4):
        a, b = np.array(a, float), np.array(b, float)
        v, c, s, f = [], [], [], []
        d = (b - a); n = np.array([d[1], -d[0], 0]); n /= np.linalg.norm(n)
        for j in range(ny + 1):
            for i in range(nx + 1):
                u, t = i / nx, j / ny
                fold = math.sin(u * 9) * .025 * (t + .25)
                v.append(a + d * u - np.array([0, 0, h * t]) + n * fold)
                c.append(self.shade(col, .7 + 6 * fold) * (1 - .06 * t)); s.append(t)
        for j in range(ny):
            for i in range(nx):
                q = j * (nx + 1) + i
                f += [(q, q + nx + 1, q + nx + 2), (q, q + nx + 2, q + 1)]
        self._add(v, c, s, f)

    def flag(self, p0, p1, h, cols, drop=True, ny=5):
        """竿 p0→p1 から垂れる縦じまの旗。"""
        p0, p1 = np.array(p0, float), np.array(p1, float)
        d = p1 - p0
        v, c, s, f = [], [], [], []
        n = np.cross(d, [0, 0, 1]); n /= np.linalg.norm(n)
        for k, col in enumerate(cols):
            b = len(v)
            for j in range(ny + 1):
                for i in range(3):
                    u, t = (k + i / 2) / len(cols), j / ny
                    fold = math.sin(u * 8 + 1) * .05 * t
                    v.append(p0 + d * u - np.array([0, 0, h * t]) + n * fold); c.append(self.shade(col, .75 + 4 * fold)); s.append(t)
            for j in range(ny):
                for i in range(2):
                    q = b + j * 3 + i
                    f += [(q, q + 3, q + 4), (q, q + 4, q + 1)]
        self._add(v, c, s, f)

    def arrays(self):
        return np.array(self.P), np.array(self.C), np.array(self.S), np.array(self.I)

    def to_blender(self, name):
        P, C, S, I = self.arrays()
        return solid(name, P, C, I)
