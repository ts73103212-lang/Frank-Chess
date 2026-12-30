"""会話や対局に出す、猫の顔の絵。ゲームと同じ設計書から頭を作り、毛を1本ずつ生やして描く。

使い方: python portrait.py tito smile check ... [--quick] [--raw 出力先のフォルダー]
出力  : public/assets/portraits/<id>_<顔>.webp（384x384）。shade を選ぶと、影絵（160x160）
"""
from __future__ import annotations
import importlib
import os
import sys
import time
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '../dogs')]
import bits  # noqa: E402
import coat  # noqa: E402
import form  # noqa: E402
import make  # noqa: E402
import mesh as M  # noqa: E402
import tufts as T  # noqa: E402
from form import SIDES, eye_fit, eye_open, hp, nose_shape, rx, ry, rz  # noqa: E402
from groom import mix, srgb, ss  # noqa: E402
from rig import Pose  # noqa: E402
from shape import polygonize  # noqa: E402

OUT = os.path.join(make.ROOT, 'public/assets/portraits')
unit = make.unit
lin = lambda c: np.where(np.asarray(c) <= 0.04045, np.asarray(c) / 12.92, ((np.clip(c, 0, 1) + 0.055) / 1.055) ** 2.4)  # noqa: E731

# 顔のつまみの意味は src/characters/cat.ts の Face と同じ。絵ではゲームより大げさにする。view: 顔を見る向き（左右, 上下, かしげ）
BASE = dict(up=38, down=-40, slant=8, happy=0, pw=.48, ph=.72, gx=0, gy=.02, by=0, bt=0, bc=.16, odd=0, jaw=0, cheek=0, smile=.35, smirk=0, round=0, tongue=0,
            fangL=0, fangR=0, ball=1.0, ep=0, eo=0, et=0, lr=0, wu=0, wf=0, view=(-27, 3, 0), puff=0, tear=0, teeth=0)


def spec(name):
    """絵のための設計書。頭の下に、毛のたっぷり垂れる土台を足す。陰は光にまかせるので、塗りの陰は消す"""
    sp = dict(importlib.import_module(name).SPEC)
    sp['skull'] = {**sp['skull'], **sp['portrait']['bust']}
    sp['fur'] = {**sp['fur'], **sp['portrait'].get('fur', {})}
    one = ((1.0, 1.0, 1.0), (1.0, 1.0, 1.0))
    sp['coat'] = {**sp['coat'], 'shade': one, 'under': one, 'pad_under': (0.012, 0.035), 'lip_line': 0.034}
    sp['id'] = name + '-portrait'
    base, pt = sp['marks'], sp['portrait']

    def marks(P, j, big):
        """毛の1本ずつは光を通して淡く見えるので、縞は濃いめに塗る。垂れる毛は、体の柄によらず、前を白くする"""
        (m, *_), (w, *_) = base(P, j, big)
        w = np.maximum(w, 0.95 * P.part('neck') * ss(pt['bib'] + 14, pt['bib'] - 14, P.side + 9 * j))
        return [(m * (1 - w), *pt['marks'][0]), (w, *pt['marks'][1])]
    sp['marks'] = marks
    return sp


def head(name, sp, fine):
    """皮: (皮を張る姿勢での点, 面, 重み, 作図の位置, 作図での向き, 作図 → 皮を張る姿勢の変換)"""
    rig = form.Rig(sp)
    B = rig.matrices(make.binding(sp, rig))
    S, outer = (form.build(sp, B, sp['jaw_open'], ('head',), solid=s) for s in (False, True))
    outer.closed = form.build(sp, None, 0, ('head',), solid=True)
    path = os.path.join(make.CACHE, f'portrait_{name}_{fine}.npz')
    src = max(os.path.getmtime(os.path.join(HERE, f)) for f in (f'{name}.py', 'form.py', 'shape.py', 'make.py'))
    if os.path.exists(path) and os.path.getmtime(path) > src:
        return rig, B, S, outer, np.load(path)
    HC, k = np.array(sp['HC']), sp['HS']
    v, f = polygonize(S, HC - np.array([1.75, 1.95, 1.45]) * k, HC + np.array([1.75, 2.15, 1.45]) * k, (0.013 if fine else 0.020) * k)
    v, f = M.keep_largest(v, f)
    v = S.snap(v, 2, 0.9)
    n = S.grad(v)
    names = rig.names
    Ra, ta = np.array([B[b][0] for b in names]), np.array([B[b][1] for b in names])
    a = v
    for _ in range(2):
        ji, jw = make.weigh(sp, S, v, f, a, (v - HC) / k, names, 200 if fine else 60)
        W = np.zeros((len(v), len(names)))
        np.put_along_axis(W, ji.astype(int), jw, 1)
        X = np.einsum('ij,jkl->ikl', W, Ra)
        a, na = np.einsum('ikl,il->ik', np.linalg.inv(X), v - W @ ta), unit(np.einsum('ilk,il->ik', X, n))
    np.savez(path, v=v, f=f, W=W, a=a, na=na, X=X)
    return rig, B, S, outer, np.load(path)


def pose(sp, rig, x):
    """顔のつまみ → 骨の動き。src/characters/cat.ts の updateFace と同じ式"""
    P, r = Pose(rig), sp['eye']['r'] * sp['HS']
    P.rot('jaw', x['jaw'])
    op = np.clip(x['jaw'] / 7, 0, 1)
    P.move('tongue', 0, -0.006 * (1 - op) + 0.008 * x['tongue'] * op, -0.025 * (1 - op) + 0.022 * x['tongue'] * op).rot('tongue', -6 * op + 4 * x['tongue'])
    P.rot('tongue2', -8 * op + 34 * x['tongue'] * op)
    lid = {}
    for m, g in SIDES:
        up, rd = x['smile'] * (1 + g * 0.5 * x['smirk']), x['round']
        v = np.array([g * (0.010 * max(up, 0) - 0.030 * rd), (0.020 if up > 0 else 0.016) * up, 0.016 * rd - 0.006 * abs(up)])
        P.move(f'lip_{m}', *v).move(f'lipj_{m}', v[0], v[1] + 0.05 * np.sin(np.radians(x['jaw'])) * (1 - rd), v[2])
        P.move(f'pad_{m}', *(np.array([g * 0.002, 0.004, 0.002]) * (max(up, 0) + x[f'fang{m}'] * 0.9)))
        P.move(f'cheek_{m}', *(np.array([-g * 0.03, 0.96, 0.62]) * r * x['cheek']))
        P.move(f'brow_{m}', 0, 0.032 * x['by'], 0)
        P.move(f'whisk_{m}', *(v * 0.7)).rot(f'whisk_{m}', y=-g * (x['wf'] + 14 * x['cheek']), z=g * x['wu'])
        out = x['eo'] + (x['lr'] if g > 0 else 0)
        P.rot(f'ear1_{m}', x=x['ep'] * 0.8, y=g * x['et'] + g * out * 0.55, z=-g * out * 0.75).rot(f'ear2_{m}', x=x['ep'] * 0.35, z=-g * out * 0.25)
        odd, hp1 = x['odd'] * g, x['happy']
        sl, lo = (x['slant'] - odd * 4) * (1 - hp1), x['slant'] * 0.55 * (1 - hp1)
        a, b = (x['up'] + odd * 7) * (1 - hp1) + 28 * hp1, x['down'] * (1 - hp1) + 27 * hp1
        R = eye_fit(sp, g)[1]
        P.r[f'lidU_{m}'], P.r[f'lidD_{m}'] = R @ rz(sl * g) @ rx(-a) @ R.T, R @ rz(lo * g) @ rx(-b) @ R.T
        lid[g] = np.radians([a, sl, b, lo])
    return P, lid


def ringline(sp, e, lid, wide=1.0):
    """目のふちの線 0..1。e: 目の正面から見た位置（外, 上, 前、眼球の半径を 1）。src/characters/fur.ts と同じ考え方"""
    er = np.linalg.norm(e, axis=1)
    d = e / np.maximum(er, 1e-9)[:, None]
    th = np.degrees(np.arccos(np.clip(d[:, 2], -1, 1))) - eye_open(sp, np.arctan2(d[:, 0], d[:, 1]))
    a, sl, b, lo = lid
    eu, el = np.arctan2(np.cos(sl) * d[:, 1] - np.sin(sl) * d[:, 0], d[:, 2]), np.arctan2(np.cos(lo) * d[:, 1] - np.sin(lo) * d[:, 0], d[:, 2])
    part = ss(a + 0.16, a + 0.04, eu) * ss(b - 0.10, b - 0.02, el)
    an = np.arctan2(d[:, 0], d[:, 1])
    w = (2.2 + 3.4 * np.maximum(0.5 + 0.5 * np.cos(an), 0) ** 1.2) * wide
    w *= 1 - (1 - ss(0.70, 1.30, a - b)) * ss(0.5, 0.9, np.abs(d[:, 0]) / np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6))
    return part * ss(w + 0.9, w - 0.9, th) * (er < 1.12) * (e[:, 2] > 0), er, th


def brow(tint, e, x, g):
    """まゆを塗る度合い 0..1。src/characters/fur.ts の brow と同じ式"""
    (bx, by, tilt), (L, thick, tip, start) = tint['at'], tint['size']
    odd = x['odd'] * g
    q = e[:, :2] - np.array([bx, by + x['by'] + odd * 0.16])
    t = np.radians(x['bt'] + tilt - odd * 8)
    u, y = (np.cos(t) * q[:, 0] + np.sin(t) * q[:, 1]) / L, np.cos(t) * q[:, 1] - np.sin(t) * q[:, 0]
    y = y + x['bc'] * u * u
    w = thick * ss(-1.15, start, u) * (1 + (tip - 1) * ss(-0.30, 1.10, u))
    return ss(1.30, 0.30, np.abs(y) / np.maximum(w, 0.03)) * ss(1.15, 0.80, np.abs(u)) * (e[:, 2] > 0) * (np.linalg.norm(e, axis=1) > 1.075)


def eyeball(sp, g, x, cam, sun, lid, iris, seg=420):
    """目玉: (点, 面, 色)。色は光の計算をせずに、描いたとおりに出す。src/characters/cat.ts の目の塗りを、細かくしたもの"""
    c, R, r = eye_fit(sp, g)
    top = 82.0
    t, p = np.meshgrid(np.radians(np.linspace(0.01, top, seg // 2)), np.linspace(0, 2 * np.pi, seg, endpoint=False), indexing='ij')
    d = np.stack([np.sin(t) * np.cos(p), np.sin(t) * np.sin(p), np.cos(t)], -1).reshape(-1, 3)
    import hard as H
    f = H.grid_faces(seg // 2, seg, True)
    v = d @ R.T * r + c
    if np.sum(H.normals(v, f)[:seg] @ R[:, 2]) < 0:
        f = f[:, ::-1]
    e = (cam - c) @ R / r - d
    e /= np.linalg.norm(e, axis=1, keepdims=True)
    # 視線: 目玉は外を向いているので、内へ戻した向きを正面とする
    from scipy.spatial.transform import Rotation as Ro, Slerp
    q = Slerp([0, 1], Ro.from_matrix([np.eye(3), R]))(0.86).as_matrix()
    z = np.array([x['gx'], x['gy'], 1.0]) @ q
    ev = (cam - c) @ R
    ev /= np.linalg.norm(ev)
    k = x.get('meet', 0.5)          # カメラを見返す度合い
    z = z / z[2] * (1 - k) + (ev / max(ev[2], 0.3) + np.array([x['gx'], x['gy'], 0])) * k
    gz = unit(np.array([np.clip(z[0], -0.5, 0.5), np.clip(z[1], -0.4, 0.4), 1.0]))
    rt = unit(np.cross([0, 1, 0], gz))
    up = np.cross(gz, rt)
    size = np.sin(np.radians(sp['eye']['open'] + sp['eye']['wide'])) * 1.02 * x['ball']
    s, vv = np.stack([d @ rt, d @ up], 1) / size, np.stack([e @ rt, e @ up], 1)
    rs = np.linalg.norm(s, axis=1)
    px = 0.012
    aa = lambda y, w: ss(w, -w, y)  # noqa: E731
    col = mix(np.broadcast_to([0.78, 0.70, 0.66], d.shape), np.array([0.96, 0.94, 0.90]), ss(0.40, 0.75, d[:, 2]))
    col = col * (1 - 0.30 * ss(1.18, 0.98, rs))[:, None]
    q = s - vv * (0.26 * ss(1.0, 0.6, rs))[:, None]
    rr, an = np.linalg.norm(q, axis=1), np.arctan2(q[:, 1], q[:, 0])
    ray = (np.sin(an * 41 + np.sin(an * 13) * 1.7) * 0.5 + np.sin(an * 67 + 1.3 + rr * 3) * 0.35 + 0.35 * np.sin(an * 113 + 2 * np.sin(an * 29) + rr * 5))
    l2 = unit(np.array([(sun @ R)[0], max((sun @ R)[1], 0.35) * 1.25]))
    near, mid, dark, glow = (srgb(h) for h in iris)
    ir = mix(np.broadcast_to(near, d.shape), mid, ss(0.34, 0.78, rr + ray * 0.06))
    ir = mix(ir, dark, ss(0.66, 1.0, rr + ray * 0.04) * 0.92) * (1 + 0.17 * ray)[:, None]
    ir = ir * (1.10 + (0.40 - 1.10) * ss(-0.35, 0.80, q[:, 1]))[:, None]
    ir = mix(ir, glow, np.clip(ss(0.15, 0.85, -(q @ unit(np.array([l2[0] * 0.7, l2[1]])))) * ss(0.98, 0.74, rr) * (0.85 + 0.2 * ray), 0, 1))
    col = mix(col, ir, aa(rs - 1.0, px))
    a, b = x['pw'], x['ph']
    A = (a * a + b * b) / (2 * a)
    F = np.hypot(np.abs(q[:, 0]) + A - a, q[:, 1]) - A
    F = F + ((np.linalg.norm(q / np.array([a, b]), axis=1) - 1) * a - F) * ss(0.32, 0.50, a)
    col = mix(col, np.array([0.045, 0.036, 0.036]), aa(F, 0.016))
    la, sl = lid[0], lid[1] * g
    el = np.arctan2(d[:, 0] * np.sin(-sl) + d[:, 1] * np.cos(-sl), np.maximum(d[:, 2], 1e-3))
    col = col * mix(np.ones(3)[None], np.array([0.46, 0.38, 0.38]), ss(la - 0.42, la - 0.02, el) * 0.85)
    bl = np.arctan2(d[:, 1], np.maximum(d[:, 2], 1e-3))
    col = col * mix(np.ones(3)[None], np.array([0.74, 0.66, 0.64]), ss(lid[2] + 0.16, lid[2] + 0.0, bl) * 0.6)
    col = col + np.array([0.13, 0.18, 0.24]) * (ss(-0.15, 0.95, s @ l2) * ss(1.05, 0.80, rs))[:, None]
    hh = s - vv * 0.10
    y1 = min(l2[1] * 0.44, (np.sin(la) - gz[1]) / size - 0.27)
    k1, k2 = hh - np.array([l2[0] * 0.44, y1]), hh - l2 * np.array([-0.62, 0.52])
    col = mix(col, np.ones(3), aa(np.hypot(k1[:, 0], k1[:, 1] * 0.92) - 0.195, 0.028) * 0.98)
    col = mix(col, np.ones(3), aa(np.linalg.norm(k2, axis=1) - 0.085, 0.024) * 0.70)
    if x['tear']:           # なみだ目: 下まぶたの上に、光る水の帯
        wet = ss(lid[2] + 0.17, lid[2] + 0.10, bl)
        col = mix(col, np.minimum(col * 1.25 + 0.16, 1), 0.75 * wet)
        col = mix(col, np.ones(3), 0.7 * aa(np.abs(bl - lid[2] - 0.135) - 0.012, 0.012) * ss(0.75, 0.35, np.abs(s[:, 0])))
    return v, f, np.clip(col, 0, 1)


def locks(P, L, fl, lean, p, n, X, x, rng, K=8):
    """毛1本ずつの点の並び (本, K, 3) と、毛束の (中心, 番号, 中心らしさ)"""
    N = len(p)
    size = coat.tuft_size(P) * (0.78 + 0.80 * P.part('neck'))
    dens = np.full(N, 1.0)
    area = 1.0 / np.maximum(P.dens, 1e-9)
    tf = T.lay(P.p, P.n, fl, size, dens * area, np.zeros(N, int))
    d1, d2, i1 = T.assign(P.p, size, tf)
    from scipy.spatial import cKDTree
    c = cKDTree(P.p).query(tf[0])[1]
    t = np.linspace(0, 1, K)[None, :, None]
    comb = np.einsum('ikl,il->ik', X, fl)
    comb = unit(comb - n * np.sum(comb * n, 1, keepdims=True))
    side = np.cross(n, comb)
    j = rng.normal(0, 1, (N, 4))
    a = 0.16 * j[:, 0]
    comb = comb * np.cos(a)[:, None] + side * np.sin(a)[:, None]
    ln = np.clip(lean * (1 - 0.62 * x['puff']) + 0.06 * j[:, 1], 0.1, 0.97)[:, None, None]
    len1 = (L * np.clip(1.0 + 0.16 * j[:, 2], 0.45, 1.5) * (1 + 0.45 * x['puff']) * (0.72 + 0.42 * np.clip((d2 - d1) / np.maximum(d2 + d1, 1e-6), 0, 1)))[:, None, None]
    o = (n[:, None] * (t * (1 - 0.72 * ln * t ** 0.7)) + comb[:, None] * ln * t ** 1.25) * len1
    long = ss(0.010, 0.040, L)
    # 毛先ほど、束の中心の毛へ寄る
    tip = p[c][i1] + o[c][i1][:, -1] - (p + o[:, -1])
    far = np.linalg.norm(tip, axis=1)
    k = (0.18 + 0.30 * long + 0.22 * P.part('neck')) * np.minimum(1, 0.9 * len1[:, 0, 0] / np.maximum(far, 1e-9))
    q = p[:, None] + o + (k[:, None] * tip)[:, None] * t ** 1.8
    # ゆるいちぢれ
    ph = rng.random(N)[:, None] * 6.28
    q = q + side[:, None] * (0.030 * len1 * np.sin(ph + 5.0 * t[..., 0] * (0.6 + 0.4 * j[:, 3:4])) [..., None] * t)
    return q, tf[0][i1], rng.random(len(tf[0]))[i1], np.clip((d2 - d1) / np.maximum(d2 + d1, 1e-6), 0, 1)


class Studio:
    """絵をとる場所。長さは、頭の横幅の半分を 1 とする"""

    def __init__(self, size, spp, threads):
        import bpy
        self.bpy = bpy
        bpy.ops.wm.read_factory_settings(use_empty=True)
        s = self.s = bpy.context.scene
        s.render.engine = 'CYCLES'
        s.cycles.device, s.cycles.samples = 'CPU', spp
        s.cycles.use_adaptive_sampling, s.cycles.adaptive_threshold = True, 0.05
        s.cycles.use_denoising = True
        try:
            s.cycles.denoiser = 'OPENIMAGEDENOISE'
        except TypeError:
            s.cycles.use_denoising = False
        s.cycles.max_bounces, s.cycles.diffuse_bounces, s.cycles.glossy_bounces, s.cycles.transmission_bounces, s.cycles.transparent_max_bounces = 7, 2, 2, 6, 4
        s.cycles.sample_clamp_indirect = 6.0
        s.cycles.pixel_filter_type, s.cycles.filter_width = 'BLACKMAN_HARRIS', 1.4
        s.cycles_curves.shape = 'RIBBONS'
        s.render.threads_mode, s.render.threads = 'FIXED', threads
        s.render.resolution_x = s.render.resolution_y = size
        s.render.resolution_percentage = 100
        s.render.film_transparent = True
        s.render.image_settings.file_format, s.render.image_settings.color_mode, s.render.image_settings.color_depth = 'OPEN_EXR', 'RGBA', '16'
        s.view_settings.view_transform = 'Raw'

    def mat(self, name, build):
        m = self.bpy.data.materials.new(name)
        m.use_nodes = True
        n = m.node_tree.nodes
        n.clear()
        o = n.new('ShaderNodeOutputMaterial')
        m.node_tree.links.new(build(n, m.node_tree.links), o.inputs['Surface'])
        return m

    def attr(self, n, name='col'):
        a = n.new('ShaderNodeAttribute')
        a.attribute_name = name
        return a

    def soft(self, rough=0.6, spec=0.3, coat_=0.0, sss=0.0):
        """塗った色のとおりの、ふつうの面"""
        def b(n, l):
            p = n.new('ShaderNodeBsdfPrincipled')
            l.new(self.attr(n).outputs['Color'], p.inputs['Base Color'])
            p.inputs['Roughness'].default_value = rough
            p.inputs['Specular IOR Level'].default_value = spec
            p.inputs['Coat Weight'].default_value = coat_
            p.inputs['Coat Roughness'].default_value = 0.12
            if sss:
                p.inputs['Subsurface Weight'].default_value = sss
                p.inputs['Subsurface Radius'].default_value = (1.0, 0.35, 0.22)
                p.inputs['Subsurface Scale'].default_value = 0.06
            return p.outputs[0]
        return b

    def light(self, at, size, power, color, target=(0, 0, 0)):
        d = self.bpy.data.lights.new('l', 'AREA')
        d.energy, d.size, d.color = power, size, color
        o = self.bpy.data.objects.new('l', d)
        self.s.collection.objects.link(o)
        from mathutils import Vector
        o.location = at
        o.rotation_euler = (Vector(target) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()

    def mesh(self, v, f, col, mat, sub=0, smooth=True, raw=False):
        b = self.bpy
        me = b.data.meshes.new('m')
        me.vertices.add(len(v))
        me.vertices.foreach_set('co', np.asarray(v, np.float32).ravel())
        me.loops.add(len(f) * 3)
        me.loops.foreach_set('vertex_index', np.asarray(f, np.int32).ravel())
        me.polygons.add(len(f))
        me.polygons.foreach_set('loop_start', np.arange(len(f), dtype=np.int32) * 3)
        me.update(calc_edges=True)
        me.polygons.foreach_set('use_smooth', np.full(len(f), smooth))
        c = me.attributes.new('col', 'FLOAT_COLOR', 'POINT')
        c.data.foreach_set('color', np.concatenate([col if raw else lin(col), np.ones((len(v), 1))], 1).astype(np.float32).ravel())
        me.materials.append(mat)
        o = b.data.objects.new('m', me)
        self.s.collection.objects.link(o)
        if sub:
            m = o.modifiers.new('s', 'SUBSURF')
            m.levels = m.render_levels = sub
        return o

    def hair(self, q, radius, col, mat):
        """q: (本, 点, 3)"""
        b = self.bpy
        N, K = q.shape[:2]
        cu = b.data.hair_curves.new('h')
        cu.add_curves([K] * N)
        cu.points.foreach_set('position', q.astype(np.float32).ravel())
        cu.points.foreach_set('radius', np.asarray(radius, np.float32).ravel())
        lum = np.clip(np.asarray(col).mean(1), 0, 1)          # 淡い毛は、根もとまで明るい
        cu.attributes.new('root', 'FLOAT', 'CURVE').data.foreach_set('value', (0.44 + 0.40 * ss(0.45, 0.85, lum)).astype(np.float32))
        c = cu.attributes.new('col', 'FLOAT_COLOR', 'CURVE')
        c.data.foreach_set('color', np.concatenate([lin(col), np.ones((N, 1))], 1).astype(np.float32).ravel())
        cu.materials.append(mat)
        o = b.data.objects.new('h', cu)
        self.s.collection.objects.link(o)
        return o

    def render(self, path):
        self.s.render.filepath = path
        self.bpy.ops.render.render(write_still=True)
        im = self.bpy.data.images.load(path)
        w, h = im.size
        a = np.empty(w * h * 4, np.float32)
        im.pixels.foreach_get(a)
        return a.reshape(h, w, 4)[::-1]


def shoot(name, face, quick=False, threads=2, log=print):
    t0 = time.time()
    mod = importlib.import_module(name)
    sp = spec(name)
    pt = sp['portrait']
    x = {**BASE, **pt['faces'].get('all', {}), **pt['faces'][face]}
    rig, B, S, outer, g = head(name, sp, not quick)
    v, f, W, a, na, X0 = (g[k] for k in ('v', 'f', 'W', 'a', 'na', 'X'))
    HC, k = np.array(sp['HC']), sp['HS']
    P0, lid = pose(sp, rig, x)
    Mt = rig.matrices(P0)
    names = rig.names
    Rb = np.array([Mt[b][0] @ B[b][0].T for b in names])
    tb = np.array([Mt[b][1] - Mt[b][0] @ B[b][0].T @ B[b][1] for b in names])
    XR = np.einsum('ij,jkl->ikl', W, Rb)
    pv = np.einsum('ikl,il->ik', XR, v) + W @ tb
    move = lambda b, p: p @ (Mt[b][0] @ B[b][0].T).T + (Mt[b][1] - Mt[b][0] @ B[b][0].T @ B[b][1])  # noqa: E731  皮を張る姿勢 → いまの顔
    H1 = lambda p: (p - HC) / k  # noqa: E731
    import hard as H
    pn = H.normals(pv, f)
    # ---------------- カメラと光（頭の座標）
    yaw, pitch, roll = np.radians(x['view'])
    w = np.array([np.sin(yaw) * np.cos(pitch), np.sin(pitch), np.cos(yaw) * np.cos(pitch)])
    r0 = unit(np.cross([0, 1, 0], w))
    u0 = np.cross(w, r0)
    r1, u1 = r0 * np.cos(roll) + u0 * np.sin(roll), u0 * np.cos(roll) - r0 * np.sin(roll)
    at = np.array([0, 0.18, 0.05])
    cam = at + w * 14
    st = Studio(320 if quick else 580, 24 if quick else 44, threads)
    from mathutils import Matrix
    cd = st.bpy.data.cameras.new('c')
    cd.type, cd.lens_unit, cd.angle = 'PERSP', 'FOV', np.radians(17.5)
    co = st.bpy.data.objects.new('c', cd)
    co.matrix_world = Matrix(np.block([[np.stack([r1, u1, w], 1), cam[:, None]], [np.zeros((1, 3)), np.ones((1, 1))]]).tolist())
    st.s.collection.objects.link(co)
    st.s.camera = co
    here = lambda q: at + r1 * q[0] + u1 * q[1] + w * q[2]  # noqa: E731
    for q, size, power, c in pt['lights']:
        st.light(here(np.array(q, float)), size, power, c, at)
    wd = st.bpy.data.worlds.new('w')
    st.s.world = wd
    wd.use_nodes = True
    bg = next(n for n in wd.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value, bg.inputs[1].default_value = (*pt['sky'][0], 1), pt['sky'][1]
    sun = unit(r1 * -0.55 + u1 * 0.75 + w * 0.6)
    # ---------------- 皮
    P = coat.Place(sp, S, a, na, v)
    N = len(v)
    lidv = np.zeros(N)
    tint = pt['tint']
    loop = lipline(v, f, -outer.eval(v) / k, H1(pv), H1(v), 0.004 + 0.022 * ss(4, 0, x['jaw']))
    st.hair(loop[None], np.full((1, len(loop)), pt.get('lipw', 0.0125)), srgb(sp['coat']['lip'])[None] * 0.65, st.mat('lip', st.soft(0.6, 0.12)))

    def dye(P, bind, col, white):
        """実行時に足す色（まゆ・目のふちの線）。bind: 皮を張る姿勢での位置"""
        line = np.zeros(len(col))
        for m, d in SIDES:
            on = bind[:, 0] * d > 0
            c, R, r = eye_fit(sp, d)
            e = (bind[on] - c) @ R / r * np.array([d, 1, 1])
            b = brow(tint['brow'], e, x, d)
            if tint['brow'].get('halo'):         # まゆのまわりは淡い毛。額の縞とまじらず、小さな絵でも読みとれる
                (L1, t1, *q1), (h1, h2) = tint['brow']['size'], tint['brow']['halo']
                col[on] = mix(col[on], srgb(sp['coat']['pale'][0]), h2 * brow({**tint['brow'], 'size': (L1 * 1.08, t1 * h1, 1.0, q1[1])}, e, x, d))
            if tint['brow'].get('paint'):
                b = ss(0.30, 0.70, b + 0.30 * (white[on] - 0.5))
                col[on] = mix(col[on], np.array(tint['brow']['paint']), b * tint['brow']['amount'])
            else:
                col[on] = col[on] * mix(np.ones(3)[None], np.array(tint['brow']['tint']), b * tint['brow']['amount'])
            line[on] = ringline(sp, e, lid[d], pt.get('ring', 1.8))[0]
        return mix(col, np.array(tint['line']), line)
    rng = np.random.default_rng(11)
    one = np.ones(N)
    skin = coat.paint(sp, S, outer, P, lidv, one, a, rng.random(N), 0.5 * one) * np.array(pt.get('skin', (0.90, 0.84, 0.82)))
    fl0, lean0 = coat.flow(P)
    L0, comb0 = coat.fur(P, S, lidv, outer)
    L0[(S.carve(v, 'mouth') < 0.010 * k)] = 0
    skin = dye(P, v, skin * mix(np.ones(3)[None], np.array(pt.get('under', (0.84, 0.74, 0.68))), ss(0.004, 0.020, L0)), rng.random(N))
    st.mesh(H1(pv), f, skin, st.mat('skin', st.soft(0.55, 0.25)))
    log(f'  {time.time() - t0:5.1f}s 皮 {len(f)} 面')
    # ---------------- まぶた
    lc = {}
    for vv, nn, ff, bone in bits.lids(sp, 96, (48, 60)):
        lc.setdefault(bone, []).append((vv, nn, ff))
    cards = []
    for bone, parts in lc.items():
        for vv, nn, ff in parts:
            Q = coat.Place(sp, S, vv, nn)
            isl = np.full(len(vv), 1.0 if bone != 'head' else 0.0)
            col = coat.paint(sp, S, outer, Q, isl, np.ones(len(vv)), vv, np.full(len(vv), 0.5), np.full(len(vv), 0.5))
            d = 1 if vv[:, 0].mean() > 0 else -1
            c, R, r = eye_fit(sp, d)
            e = (vv - c) @ R / r * np.array([d, 1, 1])
            if bone == 'head':
                q = ringline(sp, e, lid[d], pt.get('ring', 1.8))
                wall = ss(0.0, -1.0, q[2])          # 輪の内側の壁
                col = col * np.array(pt.get('rim', (1, 1, 1)))
                col = mix(col, np.array(tint['line']), np.maximum(q[0], wall * (1 - x['happy'])))
            else:
                le = np.degrees(np.arctan2(e[:, 1], e[:, 2]))
                wide = pt.get('lash', 9.0) if bone.startswith('lidU') else 3.2 + 2.0 * x['happy']
                col = mix(col, np.array(tint['line']), ss(wide + 1.2, wide - 1.2, np.abs(le)))
            vq = move(bone, vv)
            if bone == 'head':          # 閉じた目では、輪の段差をならす
                vq = move('head', c + (vv - c) * (1 - 0.022 * x['happy']))
            cards.append((vv, nn, vq, H.normals(vq, ff), ff, isl, bone))
            st.mesh(H1(vq), ff, col, st.mat('lid', st.soft(0.5, 0.3)))
    # ---------------- 目玉
    glow = st.mat('eye', lambda n, l: eye_node(st, n, l))
    for m, d in SIDES:
        ev, ef, ec = eyeball(sp, d, x, cam * k + HC, sun, lid[d], pt['iris'], 160 if quick else 460)
        st.mesh(H1(ev), ef, undevelop(ec, pt.get('gain', 1.0)), glow, raw=True)
    # ---------------- 鼻・舌・牙・ひげ
    nk = nose_shape(sp)
    c, kk = hp(sp, *sp['nose']['at']), sp['nose']['k'] * k
    nv, nf = polygonize(nk, c - 0.22 * kk, c + 0.22 * kk, 0.005 * kk)
    nf = nf[nv[nf].mean(1)[:, 2] > c[2] - 0.060 * kk]
    dark = np.clip(1 - nk.carve(nv, 'nostril') / (0.014 * k), 0, 1)[:, None]
    lo, hi = (srgb(q) for q in sp['coat']['nose'])
    from noise import fbm3
    pore = fbm3((nv / k * 60).astype(np.float32), 1.0, 2, 3.0)[:, None]
    st.mesh(H1(nv), nf, mix(lo * (0.86 + 0.25 * pore), lo * 0.18, dark[:, 0]), st.mat('nose', st.soft(0.34, 0.5, 0.35)))
    tv, _, tc, tf, tw = bits.tongue(sp)
    qv = sum(tw[:, i:i + 1] * move(b, _bind(sp, rig, B, b, tv)) for i, b in enumerate(('tongue', 'tongue2')))
    st.mesh(H1(qv), tf, np.clip(tc[:, :3] * 0.92, 0, 1), st.mat('tongue', st.soft(0.30, 0.5, 0.25, 0.2)), 2)
    ivory = st.mat('tooth', st.soft(0.22, 0.6, 0.4))
    bite = ss(1.5, 6.0, x['jaw'])
    F = sp['fang']
    for m, d in SIDES:
        z = max(x[f'fang{m}'], 0.85 * bite)
        if z > 0.05:
            tooth(st, sp, rig, B, move, 'head', (F['up'][0] * d, *F['up'][1:]), F['r'], F['len'] * z * 1.15, (0, -1, 0.05), ivory)
        if bite > 0.05:
            tooth(st, sp, rig, B, move, 'jaw', (F['down'][0] * d, *F['down'][1:]), F['r'] * 0.8, F['len'] * 0.6 * bite, (0, 1, 0.05), ivory)
        if x['teeth']:
            for i in range(3):
                q = (F['up'][0] * d * (0.16 + 0.24 * i), F['up'][1] + 0.012, F['up'][2] + 0.045 - 0.012 * i)
                tooth(st, sp, rig, B, move, 'head', q, F['r'] * 0.52, F['len'] * 0.30 * x['teeth'], (0, -1, 0.05), ivory, 0.8)
    wh = [(bone, np.array(Lq), r) for bone, Lq, r in bits.whiskers(sp)]
    for bone, Lq, r in wh:
        q = H1(move(bone, _bind(sp, rig, B, bone, Lq)))
        t = np.linspace(0, 1, len(q))
        from scipy.interpolate import CubicSpline
        q = CubicSpline(t, q)(np.linspace(0, pt.get('whisk', 0.62), 24))
        st.hair(q[None], (r / k * 0.62 * (1 - 0.85 * np.linspace(0, 1, 24)))[None], srgb(sp['coat']['whisker'])[None], st.mat('whisker', st.soft(0.35, 0.4)))
    log(f'  {time.time() - t0:5.1f}s 部品')
    # ---------------- 毛
    count = pt.get('hairs', 200000) // (3 if quick else 1)
    src = [(v, na, a, pv, pn, f, np.einsum('ikl,ilm->ikm', XR, X0), np.zeros(N), L0, 'head')]
    for vv, nn, vq, nq, ff, isl, bone in cards:
        Rq = Mt[bone][0] @ B[bone][0].T
        src.append((vv, nn, vv, vq, nq, ff, np.broadcast_to(Rq, (len(vv), 3, 3)), isl, None, bone))
    Q, C, RR = [], [], []
    for vb, an, ap, pp, qn, ff, XX, isl, Lv, bone in src:
        if Lv is None:
            Lv = coat.fur(coat.Place(sp, S, ap, an), S, isl, outer)[0]
        tri = np.linalg.norm(np.cross(pp[ff[:, 1]] - pp[ff[:, 0]], pp[ff[:, 2]] - pp[ff[:, 0]]), axis=1) / 2 / k ** 2
        l3 = Lv[ff].mean(1) / k
        face1 = tri * np.clip(0.10 / np.maximum(l3, 0.02), 0.6, 2.6) * (l3 > 0.004) * ((Lv[ff] > 0).all(1))
        # カメラの裏側は、毛を減らす
        back = (qn[ff].mean(1) @ w) < -0.35
        face1 = face1 * np.where(back, 0.25, 1.0)
        full = 9.0          # 頭まわりの、だいたいの面積
        n1 = int(count * min(1.5, face1.sum() / full))
        if n1 < 10:
            continue
        i = rng.choice(len(ff), n1, p=face1 / face1.sum())
        r1_, r2_ = np.sqrt(rng.random(n1)), rng.random(n1)
        bc = np.stack([1 - r1_, r1_ * (1 - r2_), r1_ * r2_], 1)
        at3 = lambda q: np.einsum('ij,ijk->ik', bc, q[ff[i]].reshape(n1, 3, -1))  # noqa: E731
        hp3, hv, hn, ha = at3(pp), at3(vb), unit(at3(qn)), at3(ap)
        han, hX, hi1 = unit(at3(an)), at3(XX.reshape(len(XX), 9)).reshape(-1, 3, 3), at3(isl[:, None])[:, 0]
        U = coat.Place(sp, S, ha, han, hv)
        U.dens = n1 * face1[i] / face1.sum() / np.maximum(tri[i] * k ** 2, 1e-12)
        L, _ = coat.fur(U, S, hi1, outer)
        L = L * (1 - 0.55 * U.part('neck') * ss(0.25, 0.95, np.hypot(U.q[:, 0], U.q[:, 2] - 0.15)))       # 垂れる毛は、まんなかほど長い
        if len(ff) < 30000:         # 閉じた目のまぶたと輪は、まわりの毛とまじるように、毛を長めに
            L = np.where(L > 0, L * (1 + 1.4 * x['happy']) + 0.35 * x['happy'] * sp['fur']['face'], 0)
        fl, lean = coat.flow(U)
        ok = L > 0.0012
        for key in ('p', 's', 'n', 'q', 'tail', 'ax', 'dens'):
            setattr(U, key, getattr(U, key)[ok])
        U.w = {b: q[ok] for b, q in U.w.items()}
        L, fl, lean, hp3, hn, hX, hv, hi1 = L[ok], fl[ok], lean[ok], hp3[ok], hn[ok], hX[ok], hv[ok], hi1[ok]
        q, tc1, tid, th = locks(U, L, fl, lean, hp3, hn, hX, x, rng)
        col = coat.paint(sp, S, outer, U, hi1, np.ones(len(L)), tc1, tid, th)
        if isl[0] < 0.5:
            col = dye(U, hv, col, rng.random(len(L)))
        else:
            d = 1 if hv[:, 0].mean() > 0 else -1
            c, R, r = eye_fit(sp, d)
            e = (hv - c) @ R / r
            le = np.abs(np.degrees(np.arctan2(e[:, 1], e[:, 2])))
            wide = pt.get('lash', 9.0) - 0.5 if bone.startswith('lidU') else 3.0 + 1.6 * x['happy']
            col = mix(col, np.array(tint['line']), ss(wide + 1.5, wide - 1.0, le))
        Q.append(H1(q.reshape(-1, 3)).reshape(q.shape))
        col = np.clip(col * (1 + rng.normal(0, 0.05, (len(L), 1))), 0, 1)
        dark1 = ss(0.80, 0.50, col.min(1))[:, None]         # 毛の間で光がまわると色が淡くなるので、色の濃い毛は、先に濃くしておく
        C.append(col ** (1 + (pt.get('deep', 1.25) - 1) * (0.35 + 0.65 * dark1)) * mix(np.array([pt.get('warm', (1, 1, 1))]), np.array(pt.get('hue', (1, 1, 1))), dark1[:, 0]))
        thick = pt.get('thick', 0.0040) * (0.62 + 0.55 * ss(0.006, 0.05, L))
        RR.append(thick[:, None] * np.array([0.85, 1.0, 1.0, 0.95, 0.85, 0.68, 0.45, 0.16])[None])
    Q, C, RR = np.concatenate(Q), np.concatenate(C), np.concatenate(RR)
    st.hair(Q, RR, C, st.mat('hair', lambda n, l: hair_node(st, n, l, pt)))
    if x['tear']:
        tear(st, sp, x, pv, w, r1, u1, pt.get('gain', 1.0), H1)
    log(f'  {time.time() - t0:5.1f}s 毛 {len(Q)} 本')
    path = os.path.join(make.CACHE, f'portrait_{name}_{face}.exr')
    img = st.render(path)
    log(f'  {time.time() - t0:5.1f}s {name} {face}')
    del mod
    return img


def lipline(v, f, depth, q, qb, lift, level=0.012):
    """口のふちを一周する線（いまの顔での位置）。皮が口の中へ折れこむ所を、面の上でたどる"""
    d = depth - level
    on = (qb[:, 2] > 0.25) & (np.abs(qb[:, 1] + 0.52) < 0.42) & (np.abs(qb[:, 0]) < 0.75)
    t = f[on[f].all(1)]
    s = d[t] > 0
    t = t[s.any(1) & ~s.all(1)]
    link, at = {}, {}
    for tri in t:
        cut = []
        for i in range(3):
            a, b = sorted((int(tri[i]), int(tri[(i + 1) % 3])))
            if (d[a] > 0) != (d[b] > 0):
                u = d[a] / (d[a] - d[b])
                at[a, b] = q[a] + (q[b] - q[a]) * u
                cut.append((a, b))
        if len(cut) == 2:
            link.setdefault(cut[0], []).append(cut[1])
            link.setdefault(cut[1], []).append(cut[0])
    best, seen = [], set()
    for start in link:
        if start in seen:
            continue
        path, now, prev = [], start, None
        while now is not None and now not in seen:
            seen.add(now)
            path.append(now)
            now, prev = next((n for n in link[now] if n != prev and n not in seen), None), now
        if len(path) > len(best):
            best = path
    p = np.array([at[k] for k in best])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.concatenate([p, p[:1]]), axis=0), axis=1))])
    p = np.stack([np.interp(np.linspace(0, s[-1], 420, endpoint=False), s, np.append(p[:, i], p[0, i])) for i in range(3)], 1)
    for _ in range(14):         # 網目のがたつきをならす
        p = 0.5 * p + 0.25 * (np.roll(p, 1, 0) + np.roll(p, -1, 0))
    out = p - np.array([0, p[:, 1].mean() + 0.02, 0.25])
    p = p + unit(out) * lift            # 閉じた口では、線が毛の下にかくれるので、少し手前へ出す
    return np.concatenate([p, p[:3]])


def _bind(sp, rig, B, bone, p):
    """作図の位置 → 皮を張る姿勢（move の入り口）"""
    return p @ B[bone][0].T + B[bone][1]


def tooth(st, sp, rig, B, move, bone, at, r, h, axis, mat, flat=1.0):
    k = sp['HS']
    v, _, f = bits.tooth(hp(sp, *at), r * k, h * k, axis, 28)
    if flat != 1.0:
        c = hp(sp, *at)
        v = c + (v - c) * np.array([1.25, 1, flat])
    st.mesh((move(bone, _bind(sp, rig, B, bone, v)) - np.array(sp['HC'])) / k, f, np.broadcast_to(srgb('#FFF6E6'), v.shape), mat)


def tear(st, sp, x, pv, w, r1, u1, gain, H1):
    """ほほを伝う涙のつぶ。色は、描いたとおりに出す"""
    d = -1 if x['view'][0] < 0 else 1
    c, R, r = eye_fit(sp, d)
    k = sp['HS']
    from scipy.spatial import cKDTree
    import hard as H
    q = H1(pv[cKDTree(pv).query(c + R @ np.array([d * 0.02, -1.20, 0.70]) * r)[1]]) + w * 0.05
    t, p = np.meshgrid(np.linspace(0, np.pi, 40), np.linspace(0, 2 * np.pi, 64, endpoint=False), indexing='ij')
    s = np.sin(t) * np.where(t < np.pi / 2, np.sin(t) ** 1.1, 1)            # 上のとがった、しずくの形
    n = np.stack([s * np.cos(p), np.cos(t) * np.where(t < np.pi / 2, 1.45, 1), s * np.sin(p)], -1).reshape(-1, 3)
    f = H.grid_faces(40, 64, True)
    v = q + (n[:, :1] * r1 + n[:, 1:2] * u1 + n[:, 2:] * w * 0.8) * 0.082
    e = np.hypot(n[:, 0], n[:, 1] / np.where(n[:, 1] > 0, 1.45, 1))
    col = mix(np.broadcast_to([0.86, 0.93, 0.97], v.shape), np.array([0.56, 0.68, 0.78]), ss(0.55, 0.98, e) * ss(0.5, -0.6, n[:, 1] + 0.4 * n[:, 0]))
    col = mix(col, np.ones(3), ss(0.30, 0.22, np.hypot(n[:, 0] + 0.34, n[:, 1] - 0.10)))
    col = mix(col, np.ones(3), 0.8 * ss(0.16, 0.08, np.abs(e - 0.72)) * ss(0.2, 0.7, n[:, 0] - n[:, 1]))

    def b(nd, l):
        e1, tr, m = eye_node(st, nd, l), nd.new('ShaderNodeBsdfTransparent'), nd.new('ShaderNodeMixShader')
        m.inputs[0].default_value = 0.14
        l.new(e1, m.inputs[1])
        l.new(tr.outputs[0], m.inputs[2])
        return m.outputs[0]
    st.mesh(v, f, undevelop(col, gain), st.mat('tear', b), raw=True)


def eye_node(st, n, l):
    """目玉: 塗った色を、そのまま光らせる"""
    e = n.new('ShaderNodeEmission')
    l.new(st.attr(n).outputs['Color'], e.inputs['Color'])
    return e.outputs[0]


def hair_node(st, n, l, pt):
    """毛: 根もとは濃く、毛先は明るい"""
    h = n.new('ShaderNodeBsdfHairPrincipled')
    h.parametrization = 'COLOR'
    a, info = st.attr(n), n.new('ShaderNodeHairInfo')
    ramp = n.new('ShaderNodeMapRange')
    ramp.inputs['To Max'].default_value = 1.14
    l.new(st.attr(n, 'root').outputs['Fac'], ramp.inputs['To Min'])
    l.new(info.outputs['Intercept'], ramp.inputs['Value'])
    mul = n.new('ShaderNodeVectorMath')
    mul.operation = 'SCALE'
    l.new(a.outputs['Color'], mul.inputs[0])
    l.new(ramp.outputs[0], mul.inputs['Scale'])
    l.new(mul.outputs[0], h.inputs['Color'])
    h.inputs['Roughness'].default_value = 0.42
    h.inputs['Radial Roughness'].default_value = 0.55
    return h.outputs[0]


KNEE, SAT = 0.55, 1.12


def develop(img, gain):
    """光の量 → 画面の色。色を少し濃くし、明るい所は、やわらかく抑える"""
    a = np.clip(img[..., 3:], 0, 1)
    c = img[..., :3] / np.maximum(a, 1e-4) * gain
    m = c.mean(-1, keepdims=True)
    c = np.maximum(m + (c - m) * SAT, 0)
    c = np.where(c > KNEE, KNEE + (1 - KNEE) * (1 - np.exp(-(c - KNEE) / (1 - KNEE))), c)
    c = np.where(c <= 0.0031308, 12.92 * c, 1.055 * np.maximum(c, 1e-8) ** (1 / 2.4) - 0.055)
    return np.concatenate([np.clip(c, 0, 1), a], -1)


def undevelop(col, gain):
    """develop の逆。塗った色(sRGB)のとおりに写る、光の量"""
    c = np.minimum(lin(col), 0.985)
    c = np.where(c > KNEE, KNEE - (1 - KNEE) * np.log(np.maximum(1 - (c - KNEE) / (1 - KNEE), 1e-6)), c)
    m = c.mean(-1, keepdims=True)
    return np.maximum(m + (c - m) / SAT, 0) / gain


def frame(rgba, size, box):
    """透明な余白を落とし、box(左, 上, 右, 下) いっぱいに収める"""
    # ひげは細いので、大きさを決めるときには数えない
    from scipy.ndimage import maximum_filter, minimum_filter
    n = max(3, len(rgba) // 60)
    m = np.argwhere(maximum_filter(minimum_filter(rgba[..., 3], n), n) > 0.35)
    (y0, x0), (y1, x1) = m.min(0), m.max(0) + 1
    s = min((box[2] - box[0]) / (x1 - x0), (box[3] - box[1]) / (y1 - y0))
    cx, cy = (x0 + x1) / 2 - (box[0] + box[2]) / 2 / s, (y0 + y1) / 2 - (box[1] + box[3]) / 2 / s
    p = rgba.copy()
    p[..., :3] *= p[..., 3:]
    pad = 200
    p = np.pad(p, ((pad, pad), (pad, pad), (0, 0)))
    bx = (cx + pad, cy + pad, cx + pad + size / s, cy + pad + size / s)
    out = np.stack([np.asarray(Image.fromarray(p[..., i].astype(np.float32)).resize((size, size), Image.LANCZOS, box=bx)) for i in range(4)], -1)
    out[..., :3] /= np.maximum(out[..., 3:], 1e-3)
    return Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')


if __name__ == '__main__':
    arg = [q for q in sys.argv[1:] if not q.startswith('--')]
    quick = '--quick' in sys.argv
    name = arg[0]
    for face in arg[1:]:
        pt = importlib.import_module(name).SPEC['portrait']
        img = shoot(name, 'smile' if face == 'shade' else face, quick, int(os.environ.get('THREADS', 2)))
        im = develop(img, pt.get('gain', 1.0))
        raw = next((q.split('=')[1] for q in sys.argv if q.startswith('--raw=')), None)
        if raw:
            big = frame(im, 900, (40, 20, 860, 880))
            paper = Image.new('RGBA', big.size, (247, 236, 214, 255))
            paper.alpha_composite(big)
            paper.convert('RGB').save(os.path.join(raw, f'{name}_{face}.png'))
        if quick or raw:
            continue
        frame(im, 384, (22, 5, 366, 376)).save(os.path.join(OUT, f'{name}_{face}.webp'), quality=88, method=6)
