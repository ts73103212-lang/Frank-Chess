"""街づくりの部品箱（Blender / bpy）。座標は x=東, y=北, z=上。カメラはいつも南側から北を見る。

面はすべて「まとめ(group)」に登録し、最後に1つの焼き込みテクスチャへ畳む。
"""
from __future__ import annotations
import math
from contextlib import contextmanager
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix

GROUPS: dict[str, list] = {}
_mats: dict[str, bpy.types.Material] = {}
PARTS: dict[str, tuple] = {}  # 実行時に動かす物の名前 → 回す・動かす軸の点
RNG = np.random.default_rng(20)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import addon_utils
    for m in ('cycles', 'io_scene_gltf2'):
        addon_utils.enable(m, default_set=True)
    GROUPS.clear()
    PARTS.clear()
    _mats.clear()


@contextmanager
def raised(h, *soft):
    """この中で作った形を、ぜんぶ h だけ持ち上げる。葉と布を使うなら raised(h, F, C)。
    形は、いつもどおり高さ 0 の地面に置くつもりで書ける（高い広場の卓、街灯、木）。当たり判定と rome.point は、そのまま"""
    was = {o.name for l in GROUPS.values() for o in l} | {o.name for o in bpy.data.objects if o.type == 'LIGHT'}
    parts, marks = set(PARTS), [s.mark() for s in soft]
    yield
    up = Matrix.Translation((0, 0, h))
    for o in {o.name: o for l in GROUPS.values() for o in l}.values():
        if o.name not in was:
            o.matrix_world = up @ o.matrix_world
    for o in bpy.data.objects:
        if o.type == 'LIGHT' and o.name not in was:
            o.location.z += h
    for k in set(PARTS) - parts:
        PARTS[k] = (*PARTS[k][:2], PARTS[k][2] + h)
    for s, m in zip(soft, marks):
        s.lift(m, h)


def part(objs, name, pivot):
    """扉や舟のように、ゲームの中で動かす物。光は閉じた（止まった）姿で焼き、形だけを別の節にする。"""
    PARTS[name] = tuple(float(v) for v in pivot)
    for o in objs if isinstance(objs, (list, tuple)) else [objs]:
        o['part'] = name


def settle(group):
    """matrix_world で置いた物の頂点を、街の座標に直す。焼き込みは頂点の座標だけを見る。"""
    for o in GROUPS.get(group, []):
        m = o.matrix_world.copy()
        if m == Matrix.Identity(4):
            continue
        if o.data.users > 1:
            o.data = o.data.copy()
        o.data.transform(m)
        if m.determinant() < 0:
            o.data.flip_normals()
        o.matrix_world = Matrix.Identity(4)


def lin(h):
    """#rrggbb → リニアRGB"""
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return tuple(np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))


# ---------------------------------------------------------------- 素材
class Nodes:
    def __init__(self, tree):
        self.t = tree

    def new(self, kind, **k):
        n = self.t.nodes.new(kind)
        for a, v in k.items():
            if a.startswith('i_'):
                n.inputs[a[2:].replace('_', ' ')].default_value = v
            else:
                setattr(n, a, v)
        return n

    def link(self, a, b):
        self.t.links.new(a, b)


def _mix(N, fac, a, b, blend='MIX'):
    m = N.new('ShaderNodeMix', data_type='RGBA', blend_type=blend)
    for sock, v in ((m.inputs[0], fac), (m.inputs[6], a), (m.inputs[7], b)):
        if hasattr(v, 'links'):
            N.link(v, sock)
        elif isinstance(v, (int, float)):
            sock.default_value = v
        else:
            sock.default_value = (*v, 1)
    return m.outputs[2]


def material(name, base, var=None, scale=1.6, stretch=(1, 1, 1), stain=0.25, stain_scale=0.45, grain=0.06, bump=0.0,
             bump_scale=14.0, image=None, edge=0.0, emit=0.0, wear=None, wear_amt=0.0):
    """ムラ・しみ・粒をのせた絵画的な素材。色は拡散だけ（焼き込み前提）。"""
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    N = Nodes(t)
    out = N.new('ShaderNodeOutputMaterial')
    bsdf = N.new('ShaderNodeBsdfDiffuse')
    N.link(bsdf.outputs[0], out.inputs[0])
    pos = N.new('ShaderNodeNewGeometry')
    mp = N.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = stretch
    N.link(pos.outputs['Position'], mp.inputs[0])
    base = lin(base) if isinstance(base, str) else base
    var = base if var is None else (lin(var) if isinstance(var, str) else var)
    if image is not None:
        tex = N.new('ShaderNodeTexImage', image=image, interpolation='Linear')
        uv = N.new('ShaderNodeUVMap', uv_map='src')
        N.link(uv.outputs[0], tex.inputs[0])
        col = tex.outputs[0]
    else:
        n1 = N.new('ShaderNodeTexNoise', i_Scale=scale, i_Detail=5.0, i_Roughness=0.62)
        N.link(mp.outputs[0], n1.inputs[0])
        r1 = N.new('ShaderNodeMapRange')
        r1.inputs[1].default_value, r1.inputs[2].default_value = 0.34, 0.66
        N.link(n1.outputs[0], r1.inputs[0])
        col = _mix(N, r1.outputs[0], base, var)
    if stain:
        n2 = N.new('ShaderNodeTexNoise', i_Scale=stain_scale, i_Detail=6.0, i_Roughness=0.7)
        mp2 = N.new('ShaderNodeMapping')
        mp2.inputs['Location'].default_value = (3.1, 7.7, 1.3)
        mp2.inputs['Scale'].default_value = (1, 1, 0.42)
        N.link(pos.outputs['Position'], mp2.inputs[0])
        N.link(mp2.outputs[0], n2.inputs[0])
        r2 = N.new('ShaderNodeMapRange')
        r2.inputs[1].default_value, r2.inputs[2].default_value = 0.40, 0.72
        r2.inputs[3].default_value, r2.inputs[4].default_value = 0.0, stain
        N.link(n2.outputs[0], r2.inputs[0])
        col = _mix(N, r2.outputs[0], col, _mix(N, 1.0, col, (0.62, 0.47, 0.38), 'MULTIPLY'))
    if wear is not None:
        n4 = N.new('ShaderNodeTexNoise', i_Scale=1.1, i_Detail=8.0, i_Roughness=0.74)
        N.link(mp.outputs[0], n4.inputs[0])
        r4 = N.new('ShaderNodeMapRange')
        r4.inputs[1].default_value, r4.inputs[2].default_value = 0.60, 0.66
        r4.inputs[4].default_value = wear_amt
        N.link(n4.outputs[0], r4.inputs[0])
        col = _mix(N, r4.outputs[0], col, lin(wear))
    if grain:
        n3 = N.new('ShaderNodeTexNoise', i_Scale=26.0, i_Detail=3.0, i_Roughness=0.7)
        N.link(mp.outputs[0], n3.inputs[0])
        r3 = N.new('ShaderNodeMapRange')
        r3.inputs[1].default_value, r3.inputs[2].default_value = 0.3, 0.7
        r3.inputs[3].default_value, r3.inputs[4].default_value = 1 - grain, 1 + grain
        N.link(n3.outputs[0], r3.inputs[0])
        cmb = N.new('ShaderNodeCombineColor')
        for i in range(3):
            N.link(r3.outputs[0], cmb.inputs[i])
        col = _mix(N, 1.0, col, cmb.outputs[0], 'MULTIPLY')
    N.link(col, bsdf.inputs[0])
    if bump:
        b = N.new('ShaderNodeBump', i_Strength=bump, i_Distance=0.02)
        nb = N.new('ShaderNodeTexNoise', i_Scale=bump_scale, i_Detail=4.0)
        N.link(mp.outputs[0], nb.inputs[0])
        N.link(nb.outputs[0], b.inputs['Height'])
        N.link(b.outputs[0], bsdf.inputs['Normal'])
    m['emit'] = emit
    _mats[name] = m
    return m


# ---------------------------------------------------------------- 形
def _finish(me, name, mat, group, smooth=False, bevel=0.0, seg=2):
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if isinstance(mat, (list, tuple)):
        for m in mat:
            me.materials.append(m)
    else:
        me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = smooth
    if bevel:
        md = ob.modifiers.new('b', 'BEVEL')
        md.width, md.segments, md.limit_method = bevel, seg, 'ANGLE'
        md.angle_limit = math.radians(40)
        apply_mods(ob)
    GROUPS.setdefault(group, []).append(ob)
    return ob


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = me


def mesh(name, verts, faces, mat, group, smooth=False, bevel=0.0, mat_ids=None, uvs=None, seg=2):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    if mat_ids is not None:
        for p, i in zip(me.polygons, mat_ids):
            p.material_index = i
    if uvs is not None:
        ul = me.uv_layers.new(name='src')
        for p in me.polygons:
            for li, vi in zip(p.loop_indices, p.vertices):
                ul.data[li].uv = uvs[vi]
    me.update()
    return _finish(me, name, mat, group, smooth, bevel, seg)


def box(a, b, mat, group, bevel=0.0, rz=0.0, skip='', name='box', seg=2):
    """a..b の直方体。skip に面記号(-z など)を入れるとその面を省く。"""
    a, b = np.minimum(a, b), np.maximum(a, b)
    c = (np.array(a, float) + np.array(b, float)) / 2
    h = (np.array(b, float) - np.array(a, float)) / 2
    v = [(sx * h[0], sy * h[1], sz * h[2]) for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
    F = {'-z': (0, 2, 3, 1), '+z': (4, 5, 7, 6), '-y': (0, 1, 5, 4), '+y': (2, 6, 7, 3), '-x': (0, 4, 6, 2), '+x': (1, 3, 7, 5)}
    f = [q for k, q in F.items() if k not in skip.split()]
    cr, sr = math.cos(rz), math.sin(rz)
    v = [(c[0] + x * cr - y * sr, c[1] + x * sr + y * cr, c[2] + z) for x, y, z in v]
    return mesh(name, v, f, mat, group, bevel=bevel, seg=seg)


def lathe(profile, pos, mat, group, seg=16, smooth=True, sx=1.0, sy=1.0, name='lathe', bump=None):
    n = len(profile)
    v, f = [], []
    for i, (r, z) in enumerate(profile):
        for k in range(seg):
            a = 2 * math.pi * k / seg
            rr = r * (1 + (bump(a, z) if bump else 0))
            v.append((pos[0] + math.cos(a) * rr * sx, pos[1] + math.sin(a) * rr * sy, pos[2] + z))
    for i in range(n - 1):
        if profile[i][0] < 1e-6 and profile[i + 1][0] < 1e-6:
            continue
        for k in range(seg):
            a, b = i * seg + k, i * seg + (k + 1) % seg
            c, d = a + seg, b + seg
            if profile[i][0] < 1e-6:
                f.append((a, d, c))
            elif profile[i + 1][0] < 1e-6:
                f.append((a, b, c))
            else:
                f.append((a, b, d, c))
    ob = mesh(name, v, f, mat, group, smooth=smooth)
    if smooth:
        sharp(ob, 38)
    return ob


def sharp(ob, deg):
    """角は角として見せる（なめらかな面と硬い縁を両立）。"""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    lim = math.radians(deg)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            e.smooth = e.calc_face_angle(0) < lim
    bm.to_mesh(me)
    bm.free()


def tube(pts, r, mat, group, seg=7, closed=False, taper=None, name='tube'):
    P = [Vector(p) for p in pts]
    n = len(P)
    v, f = [], []
    prev = None
    for i in range(n):
        t = (P[(i + 1) % n] - P[i - 1]) if closed else (P[min(i + 1, n - 1)] - P[max(i - 1, 0)])
        t.normalize()
        ref = prev if prev is not None else (Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0)))
        o = (ref - t * ref.dot(t)).normalized()
        prev = o
        b = t.cross(o)
        rr = r if taper is None else r * (taper[0] + (taper[1] - taper[0]) * i / (n - 1))
        for k in range(seg):
            a = 2 * math.pi * k / seg
            v.append(P[i] + (o * math.cos(a) + b * math.sin(a)) * rr)
    for i in range(n if closed else n - 1):
        for k in range(seg):
            a, b = i * seg + k, i * seg + (k + 1) % seg
            c, d = ((i + 1) % n) * seg + k, ((i + 1) % n) * seg + (k + 1) % seg
            f.append((a, b, d, c))
    if not closed:
        f.append(tuple(reversed(range(seg))))
        f.append(tuple(range((n - 1) * seg, n * seg)))
    ob = mesh(name, v, f, mat, group, smooth=True)
    sharp(ob, 50)
    return ob


def sphere(c, r, mat, group, seg=12, rings=8, scale=(1, 1, 1), wob=0.0, name='sph'):
    v, f = [], []
    for i in range(rings + 1):
        th = math.pi * i / rings
        for k in range(seg):
            a = 2 * math.pi * k / seg
            w = 1 + wob * math.sin(3 * a + 5 * th) * math.sin(th)
            v.append((c[0] + r * w * math.sin(th) * math.cos(a) * scale[0], c[1] + r * w * math.sin(th) * math.sin(a) * scale[1],
                      c[2] + r * w * math.cos(th) * scale[2]))
    for i in range(rings):
        for k in range(seg):
            a, b = i * seg + k, i * seg + (k + 1) % seg
            c2, d = a + seg, b + seg
            if i == 0:
                f.append((a, c2, d))
            elif i == rings - 1:
                f.append((a, c2, b))
            else:
                f.append((a, c2, d, b))
    return mesh(name, v, f, mat, group, smooth=True)


# ---------------------------------------------------------------- 建物
class Wall:
    """平らな壁の座標系。u=右方向, v=上, d=手前へ出る量。U は「壁を正面から見て右」。"""

    def __init__(self, origin, normal):
        self.o = Vector(origin)
        self.n = Vector(normal).normalized()
        self.u = Vector((0, 0, 1)).cross(self.n).normalized()

    def p(self, u, v, d=0.0):
        return self.o + self.u * u + Vector((0, 0, v)) + self.n * d

    def quad(self, us, vs, d, mat, group, name='q'):
        v = [self.p(us[0], vs[0], d), self.p(us[1], vs[0], d), self.p(us[1], vs[1], d), self.p(us[0], vs[1], d)]
        return mesh(name, v, [(0, 1, 2, 3)], mat, group)

    def box(self, us, vs, ds, mat, group, bevel=0.0, name='wb'):
        a, b = self.p(us[0], vs[0], ds[0]), self.p(us[1], vs[1], ds[1])
        return box(np.minimum(a, b), np.maximum(a, b), mat, group, bevel=bevel, name=name)


def arch_pts(u0, u1, spring, rise, n=10):
    c, r = (u0 + u1) / 2, (u1 - u0) / 2
    return [(c - r * math.cos(math.pi * i / n), spring + rise * math.sin(math.pi * i / n)) for i in range(n + 1)]


def facade(W: Wall, width, height, openings, mat, group, depth=0.22, reveal=None, base=0.0, name='facade', plain=False):
    """開口つきの壁。openings: dict(u0,u1,v0,v1,arch=高さ) 。奥行き面も張る。plain=True は腰壁用で面だけ。"""
    us = sorted({0.0, width, *[o['u0'] for o in openings], *[o['u1'] for o in openings]})
    vs = sorted({base, height, *[v for o in openings for v in (o['v0'], o['v1']) if base < v < height]})
    v, f = [], []

    def add(pts):
        k = len(v)
        v.extend(pts)
        f.append(tuple(range(k, k + len(pts))))
    for i in range(len(us) - 1):
        for j in range(len(vs) - 1):
            cu, cv = (us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2
            if any(o['u0'] < cu < o['u1'] and o['v0'] < cv < o['v1'] for o in openings):
                continue
            add([W.p(us[i], vs[j]), W.p(us[i + 1], vs[j]), W.p(us[i + 1], vs[j + 1]), W.p(us[i], vs[j + 1])])
    rv, rf = [], []

    def radd(pts):
        k = len(rv)
        rv.extend(pts)
        rf.append(tuple(range(k, k + len(pts))))
    for o in [] if plain else openings:
        u0, u1, v0, v1 = o['u0'], o['u1'], o['v0'], o['v1']
        dd = o.get('depth', depth)
        ar = o.get('arch', 0)
        if ar:
            pts = arch_pts(u0, u1, v1 - ar, ar)
            m = len(pts) // 2
            add([W.p(u0, v1)] + [W.p(*q) for q in pts[:m + 1]])
            add([W.p(u1, v1)] + [W.p(*q) for q in pts[m:]])
            edge = [(u0, v0), *pts, (u1, v0)]
        else:
            edge = [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]
        for a, b in zip(edge[:-1], edge[1:]):
            radd([W.p(*a), W.p(*b), W.p(*b, -dd), W.p(*a, -dd)])
        if o.get('sill', True):  # くぐって歩く口は sill=False にして、床の材質（動く影が落ちる）をそのまま見せる
            radd([W.p(u1, v0), W.p(u0, v0), W.p(u0, v0, -dd), W.p(u1, v0, -dd)])
    ob = mesh(name, v, f, mat, group)
    if rv:
        mesh(name + '_rv', rv, rf, reveal or mat, group)
    return ob


def shutter(W, u0, u1, v0, v1, d, mat, group, angle=0.0, hinge='l', slats=9):
    """よろい戸。angle=0 は壁にぴったり開いた状態。"""
    a = math.radians(angle)
    hu = u0 if hinge == 'l' else u1
    s = 1 if hinge == 'l' else -1
    w = abs(u1 - u0)

    def P(x, v, t):  # x: 蝶番からの距離, t: 厚み
        return W.p(hu + s * x * math.cos(a), v, d + x * math.sin(a) + t * math.cos(a))
    v, f = [], []

    def bar(x0, x1, y0, y1, t0, t1, tilt=0.0):
        k = len(v)
        for t in (t0, t1):
            for y in (y0, y1):
                for x in (x0, x1):
                    v.append(P(x, y, t + (tilt if y == y1 else 0)))
        q = [(4, 5, 7, 6), (0, 2, 3, 1), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
        if s < 0:
            q = [z[::-1] for z in q]
        f.extend(tuple(k + i for i in z) for z in q)
    fr = 0.055
    bar(0, fr, v0, v1, 0, 0.04); bar(w - fr, w, v0, v1, 0, 0.04)
    bar(fr, w - fr, v0, v0 + fr, 0, 0.04); bar(fr, w - fr, v1 - fr, v1, 0, 0.04)
    mid = (v0 + v1) / 2
    bar(fr, w - fr, mid - fr / 2, mid + fr / 2, 0, 0.04)
    for seg0, seg1 in ((v0 + fr, mid - fr / 2), (mid + fr / 2, v1 - fr)):
        n = max(3, int(slats / 2))
        h = (seg1 - seg0) / n
        for i in range(n):
            bar(fr, w - fr, seg0 + i * h, seg0 + (i + 0.88) * h, 0.008, 0.020, -0.016)
    return mesh('shutter', v, f, mat, group)


def window(W, u, v, w, h, M, group, arch=0.0, shutters='open', depth=0.2, sill=True, lit=False, ang=(6, 14), frame=True):
    """窓の中身（枠・ガラス・よろい戸・まぐさ石）。壁の穴は facade 側で開ける。戻り値は開口の指定。"""
    u0, u1, v1 = u - w / 2, u + w / 2, v + h
    g = M['glass_lit'] if lit else M['glass']
    W.quad((u0, u1), (v, v1), -depth + 0.02, g, group, 'glass')
    if frame:
        t = 0.05
        for a, b in ((u0, u0 + t), (u - t / 2, u + t / 2), (u1 - t, u1)):
            W.box((a, b), (v, v1), (-depth + 0.02, -depth + 0.07), M['frame'], group)
        for y in (v, v + h * 0.52, v1 - t):
            W.box((u0, u1), (y, y + t), (-depth + 0.02, -depth + 0.065), M['frame'], group)
    if sill:
        W.box((u0 - 0.10, u1 + 0.10), (v - 0.09, v), (-0.02, 0.11), M['stone'], group, bevel=0.012)
        s = 0.11
        W.box((u0 - s, u0), (v, v1), (-0.02, 0.035), M['stone'], group)
        W.box((u1, u1 + s), (v, v1), (-0.02, 0.035), M['stone'], group)
        W.box((u0 - s, u1 + s), (v1, v1 + s), (-0.02, 0.045), M['stone'], group)
    o = w / 2
    if shutters == 'open':
        shutter(W, u0 - o - 0.02, u0 - 0.02, v, v1, 0.045, M['shutter'], group, ang[0], 'r')
        shutter(W, u1 + 0.02, u1 + o + 0.02, v, v1, 0.045, M['shutter'], group, ang[1], 'l')
    elif shutters == 'half':
        shutter(W, u0 - o - 0.02, u0 - 0.02, v, v1, 0.045, M['shutter'], group, 4, 'r')
        shutter(W, u, u1, v, v1, -0.03, M['shutter'], group, 0, 'r')
    elif shutters == 'closed':
        shutter(W, u0, u, v, v1, -0.06, M['shutter'], group, 0, 'l')
        shutter(W, u, u1, v, v1, -0.06, M['shutter'], group, 0, 'r')
    return dict(u0=u0, u1=u1, v0=v, v1=v1, arch=arch, depth=depth)


def coppi(W, u0, u1, v, d0, mat, group, pitch=0.20, length=0.62, slope=0.42, rows=2):
    """軒先の丸瓦。手前から2列だけ作れば下から見て十分。"""
    v_, f_ = [], []
    n = int(round((u1 - u0) / pitch))
    pitch = (u1 - u0) / n
    for r in range(rows):
        for i in range(n):
            c = u0 + (i + 0.5) * pitch
            up = i % 2 == 0
            y0 = v + r * length * 0.80 * slope + (0.045 if up else 0.0)
            dd = d0 - r * length * 0.80
            k = len(v_)
            for e, (dy, off) in enumerate(((0, 0), (length * slope, -length))):
                for j in range(6):
                    a = math.pi * j / 5
                    rr = pitch * 0.60 * (1 - 0.10 * e)
                    z = math.sin(a) * rr * (0.75 if up else -0.45)
                    v_.append(W.p(c - math.cos(a) * rr, y0 + dy + z, dd + off))
            for j in range(5):
                q = (k + j, k + j + 1, k + 6 + j + 1, k + 6 + j)
                f_.append(q if up else q[::-1])
            if up:
                f_.append(tuple(k + j for j in range(6)))
    return mesh('coppi', v_, f_, mat, group, smooth=False)


def cornice(W, u0, u1, v, mat, group, out=0.16, h=0.22):
    prof = [(0, 0), (0.05, 0.0), (0.06, 0.05), (out * 0.75, 0.12), (out * 0.8, 0.15), (out, 0.16), (out, h), (0, h)]
    v_, f_ = [], []
    for u in (u0, u1):
        for d, y in prof:
            v_.append(W.p(u, v + y, d))
    n = len(prof)
    for i in range(n - 1):
        f_.append((i, n + i, n + i + 1, i + 1))
    f_.append(tuple(range(n)))
    f_.append(tuple(range(2 * n - 1, n - 1, -1)))
    return mesh('cornice', v_, f_, mat, group)


# ---------------------------------------------------------------- 小物
BALUSTER = [(0.055, 0.0), (0.085, 0.0), (0.085, 0.045), (0.060, 0.060), (0.045, 0.085), (0.062, 0.110), (0.092, 0.170), (0.098, 0.215),
            (0.080, 0.290), (0.050, 0.360), (0.040, 0.405), (0.055, 0.425), (0.055, 0.440), (0.080, 0.455), (0.080, 0.500), (0.0, 0.500)]


def balustrade(p0, p1, z, mat, group, n, h=0.5, seg=9):
    p0, p1 = Vector((*p0, z)), Vector((*p1, z))
    d = (p1 - p0)
    L = d.length
    ang = math.atan2(d.y, d.x)
    c = (p0 + p1) / 2
    box((c.x - L / 2, c.y - 0.15, z), (c.x + L / 2, c.y + 0.15, z + 0.12), mat, group, bevel=0.015, rz=ang)
    for i in range(n):
        q = p0 + d * ((i + 0.5) / n)
        lathe(BALUSTER, (q.x, q.y, z + 0.12), mat, group, seg=seg)
    box((c.x - L / 2, c.y - 0.17, z + 0.12 + h), (c.x + L / 2, c.y + 0.17, z + 0.12 + h + 0.13), mat, group, bevel=0.02, rz=ang)


def pedestal(x, y, z, mat, group, w=0.26, h=0.80):
    box((x - w, y - w, z), (x + w, y + w, z + 0.14), mat, group, bevel=0.015)
    box((x - w * 0.84, y - w * 0.84, z + 0.14), (x + w * 0.84, y + w * 0.84, z + h - 0.10), mat, group, bevel=0.012)
    box((x - w * 1.02, y - w * 1.02, z + h - 0.10), (x + w * 1.02, y + w * 1.02, z + h), mat, group, bevel=0.02)


def pot(x, y, z, r, h, mat, soil, group, seg=18, rim=True):
    p = [(0.0, 0.0), (r * 0.66, 0.0), (r * 0.70, h * 0.05), (r * 0.90, h * 0.72), (r * 0.93, h * 0.80)]
    if rim:
        p += [(r * 1.04, h * 0.82), (r * 1.06, h * 0.86), (r * 1.06, h * 0.96), (r * 1.02, h), (r * 0.90, h), (r * 0.88, h * 0.90)]
    else:
        p += [(r * 0.95, h), (r * 0.86, h), (r * 0.85, h * 0.9)]
    lathe(p, (x, y, z), mat, group, seg=seg)
    lathe([(r * 0.90, h * 0.90), (0.0, h * 0.93)], (x, y, z), soil, group, seg=seg)


URN = [(0.0, 0.0), (0.16, 0.0), (0.16, 0.04), (0.10, 0.07), (0.055, 0.12), (0.055, 0.16), (0.10, 0.19), (0.19, 0.25), (0.245, 0.34), (0.25, 0.40),
       (0.235, 0.43), (0.29, 0.46), (0.30, 0.49), (0.28, 0.505), (0.24, 0.50), (0.22, 0.44), (0.0, 0.45)]
