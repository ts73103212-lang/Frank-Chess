"""街の光を焼き込み、実行時用の GLB と画像を書き出す。場所の一覧は plan.py の AREAS。
    python bake.py <場所> [解像度 2048] [質 1=本番 .1=下見]   … 光を焼く（下見なら数分、本番は15分ほど）
    python bake.py <場所> compose                            … 焼いた光はそのまま、色調だけやり直す
    python bake.py <場所> cull                               … 残る面の数と、絵の細かさだけを調べる（1分ほど）
    python bake.py meta [場所…]                              … 当たり判定・歩ける範囲・床だけを rome_map.json へ書く（数秒）
環境変数 THREADS=2 で、使うコアの数を抑えられる。CITY=<街> で、ローマのほかの街を作る（cities/<街>/）。
"""
from __future__ import annotations
import fcntl
import json
import math
import os
import sys
import time
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '../common'))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402
import bl  # noqa: E402
import plan  # noqa: E402
import rome  # noqa: E402
from foliage import Foliage  # noqa: E402
from glb import Glb, F32, U8  # noqa: E402

PUB = os.path.abspath(os.path.join(HERE, '../../public/assets'))
CACHE = plan.CACHE
COLOR_SCALE = 2.6  # 頂点色(8bit)に入れる明るさの上限
T0 = time.time()


def log(*a):
    print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)


# ---------------------------------------------------------------- 見えない面を捨てる
def cameras(chunk):
    c = []
    if chunk not in rome.HOME:
        m = rome.module(chunk)
        return np.array(plan.eyes(chunk) + [tuple(q[0]) for q in getattr(m, 'CAMS', {}).values()] + list(getattr(m, 'EYES', [])), float)
    if chunk == 'garden':
        for x in np.arange(-6.5, 7.6, 1.75):
            for y in (-13.5, -11, -8.5, -6, -3.5, -1, 1):
                for z in (1.9, 3.3):
                    c.append((x, y, z))
        c += [(5.4, 2.0, 2.3), (5.4, 2.4, 3.0), (4.4, 2.2, 1.6), (6.4, 2.2, 1.6), (-3.4, -3.6, 2.3), (0, -13, 6.5), (0, -12, 4.6), (2, 3.5, 2.6), (-2.5, 3, 2.4)]
    else:
        for x in np.arange(7.5, 32, 2.0):
            for y in (-13.5, -11, -8.5, -6, -3.8):
                for z in (1.9, 3.3):
                    c.append((x, y, z))
        for x in (21.5, 24, 27, 30):
            for y in (-2, 0.5):
                c.append((x, y, 2.8))
        c += [(x, y, z) for x in (-5, -2, 1, 4, 6.5) for y in (-12, -8, -4, 0) for z in (2.4, 3.6)] + [(0, -13, 6.5), (5.4, 2.0, 2.3)]
        c += [e for e in plan.eyes('alley') if e[1] > -3 or (abs(e[0] - 11.25) < 1.7 and e[1] < 1)]  # 凱旋門へ抜ける道と、カフェの卓
    return np.array(c, float)


def pick(order, ok, near, far):
    """近い目を near 個と、残りの遠い目からまんべんなく far 個。高い塔の上のように、遠くからしか見えない面を捨てないため"""
    od = [j for j in order if ok[j]]
    rest = od[near:]
    if len(rest) > far:
        rest = [rest[int(q)] for q in np.linspace(0, len(rest) - 1, far)]
    return od[:near] + rest


def cull(chunk, objs, blockers):
    """どのカメラ位置からも見えない面を消し、物ごとの最短距離を返す。動く物（扉・舟など）は、全部の面を残す。"""
    reach = plan.AREAS[chunk]['reach']
    V, Fc, k = [], [], 0
    for o in blockers:
        if 'part' in o:
            continue
        me = o.data
        V += [tuple(v.co) for v in me.vertices]
        Fc += [tuple(i + k for i in p.vertices) for p in me.polygons]
        k += len(me.vertices)
    bvh = BVHTree.FromPolygons(V, Fc)
    C = cameras(chunk)
    CV = [Vector(c) for c in C]
    kept = total = flips = 0
    near = {}
    for o in objs:
        me = o.data
        n = len(me.polygons)
        ct = np.empty(n * 3); me.polygons.foreach_get('center', ct); ct = ct.reshape(-1, 3)
        nm = np.empty(n * 3); me.polygons.foreach_get('normal', nm); nm = nm.reshape(-1, 3)
        d = C[None] - ct[:, None]
        dist = np.linalg.norm(d, axis=2)
        side = (d * nm[:, None]).sum(2) / np.maximum(dist, 1e-6)
        dist = np.where((np.abs(side) > .02) & (dist < reach), dist, 1e9)
        order = np.argsort(dist, 1)
        keep = np.zeros(n, bool); flip = np.zeros(n, bool); best = 1e9
        if 'part' in o:
            keep[:] = True; best = float(dist.min())
        for i in range(n if 'part' not in o else 0):
            p = me.polygons[i]
            co = [me.vertices[v].co for v in p.vertices]
            pts = [Vector(ct[i])] + [Vector(ct[i]).lerp(v, .86) for v in co[:6]]
            if p.area > .03:  # 桟や鎧戸のすき間から見える面を取りこぼさない
                pts[1:1] = [Vector(ct[i]).lerp(co[k % len(co)].lerp(co[(k + 1) % len(co)], .5), .55) for k in range(len(co[:6]))]
            tried = 0
            # 表から見える位置を先に試し、裏からしか見えない面は向きを直して残す
            for j in pick(order[i], (dist[i] < 1e8) & (side[i] > 0), 26, 26) + pick(order[i], (dist[i] < 1e8) & (side[i] < 0), 14, 10):
                tried += 1
                nn = Vector(nm[i]) * (.004 if side[i, j] > 0 else -.004)
                for q in (pts if tried < 16 or p.area > 4 else pts[:5]):   # 大きな壁は、窓や帯が手前にあるので、すみの点まで全部ためす
                    a = q + nn
                    v = CV[j] - a
                    L = v.length
                    h = bvh.ray_cast(a, v / L, L - .01)
                    if h[0] is None:
                        keep[i] = True
                        flip[i] = side[i, j] < 0
                        break
                if keep[i]:
                    best = min(best, dist[i, j])
                    break
        total += n; kept += int(keep.sum())
        near[o.name] = best
        flips += int(flip.sum())
        if keep.all() and not flip.any():
            continue
        bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        for i in np.nonzero(flip)[0]:
            bm.faces[i].normal_flip()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in range(n) if not keep[i]], context='FACES')
        bm.to_mesh(me); bm.free()
    log('面', total, '→', kept, '(裏返し', flips, ')')
    return near


# ---------------------------------------------------------------- 展開
def unwrap(objs, near, name):
    objs = [o for o in objs if len(o.data.polygons)]
    for o in objs:  # 距離で解像度の配分を変える
        w = float(np.clip(6.0 / max(near[o.name], 1.0), .42, 1.5))
        if o.name.startswith('coppi') or o.name.startswith('roof'):
            w *= .55
        a = o.data.attributes.new('w', 'FLOAT', 'FACE')
        a.data.foreach_set('value', np.full(len(o.data.polygons), w, np.float32))
        a = o.data.attributes.new('part', 'INT', 'FACE')
        a.data.foreach_set('value', np.full(len(o.data.polygons), 1 + list(bl.PARTS).index(o['part']) if 'part' in o else 0, np.int32))
        if 'src' not in o.data.uv_layers:
            o.data.uv_layers.new(name='src')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    ob = objs[0]
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.join()
    ob.name = name
    me = ob.data
    at = me.uv_layers.new(name='atlas'); me.uv_layers.active = at
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    n = len(me.loops)
    uv = np.empty(n * 2, np.float32); me.uv_layers['atlas'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    w = np.empty(len(me.polygons), np.float32); me.attributes['w'].data.foreach_get('value', w)
    lt = np.empty(len(me.polygons), int); me.polygons.foreach_get('loop_total', lt)
    uv *= np.repeat(w, lt)[:, None]
    me.uv_layers['atlas'].data.foreach_set('uv', uv.ravel())
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, rotate_method=os.environ.get('ROT', 'AXIS_ALIGNED'), scale=True, margin_method='FRACTION', margin=float(os.environ.get('MAR', '0.0008')), shape_method=os.environ.get('SHP', 'CONCAVE'))
    bpy.ops.object.mode_set(mode='OBJECT')
    me.uv_layers['atlas'].data.foreach_get('uv', uvf := np.empty(n * 2, np.float32)); uv = uvf.reshape(-1, 2)
    # 充填率と密度
    area3 = np.empty(len(me.polygons), np.float32); me.polygons.foreach_get('area', area3)
    ls = np.empty(len(me.polygons), int); me.polygons.foreach_get('loop_start', ls)
    a2 = 0.0
    for s, t in zip(ls, lt):
        q = uv[s:s + t]
        a2 += abs(np.dot(q[:, 0], np.roll(q[:, 1], -1)) - np.dot(q[:, 1], np.roll(q[:, 0], -1))) / 2
    log('展開: 表面積 %.0f m2, 充填 %.0f%%, 2048で平均 %.0f px/m' % (area3.sum(), a2 * 100, math.sqrt(a2 * 2048 ** 2 / area3.sum())))
    return ob


# ---------------------------------------------------------------- 焼き込み
def target(ob, img):
    for m in ob.data.materials:
        t = m.node_tree
        n = t.nodes.get('BAKE') or t.nodes.new('ShaderNodeTexImage')
        n.name = 'BAKE'; n.image = img
        for q in t.nodes:
            q.select = False
        n.select = True; t.nodes.active = n


def bake(ob, kind, res, spp, uv, res_y=None):
    sc = bpy.context.scene
    img = bpy.data.images.new('bk', res, res_y or res, alpha=True, float_buffer=True, is_data=True)
    img.generated_color = (0, 0, 0, 0)
    target(ob, img)
    ob.data.uv_layers.active = ob.data.uv_layers[uv]
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    sc.cycles.samples = spp
    k = dict(margin=0, use_clear=True, target='IMAGE_TEXTURES')
    if kind == 'POSITION':
        bpy.ops.object.bake(type='POSITION', **k)
    elif kind == 'NORMAL':
        bpy.ops.object.bake(type='NORMAL', normal_space='OBJECT', **k)
    elif kind == 'EMIT':
        bpy.ops.object.bake(type='EMIT', **k)
    else:
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={kind}, **k)
    a = np.empty(len(img.pixels), np.float32); img.pixels.foreach_get(a)
    a = a.reshape(img.size[1], img.size[0], 4)
    bpy.data.images.remove(img)
    log('焼き込み', kind, res, spp)
    return a


import numba as nb  # noqa: E402


@nb.njit(parallel=True, fastmath=True, cache=True)
def joint_blur(L, P, N, M, rad, sp, sl):
    """位置と向きが近い所だけで平均する。sl>0 なら明るさの段差（影の縁）も残す。"""
    h, w = M.shape
    out = np.zeros_like(L)
    for y in nb.prange(h):
        for x in range(w):
            if M[y, x] < .5:
                continue
            s0 = s1 = s2 = sw = 0.0
            l0 = L[y, x, 0] + L[y, x, 1] + L[y, x, 2]
            for dy in range(-rad, rad + 1):
                yy = y + dy
                if yy < 0 or yy >= h:
                    continue
                for dx in range(-rad, rad + 1):
                    xx = x + dx
                    if xx < 0 or xx >= w or M[yy, xx] < .5:
                        continue
                    d = 0.0; n = 0.0
                    for c in range(3):
                        q = P[y, x, c] - P[yy, xx, c]
                        d += q * q
                        n += N[y, x, c] * N[yy, xx, c]
                    if n < .5:
                        continue
                    wt = math.exp(-d / (2 * sp * sp)) * n * n
                    if sl > 0:
                        dl = l0 - (L[yy, xx, 0] + L[yy, xx, 1] + L[yy, xx, 2])
                        wt *= math.exp(-dl * dl / (2 * sl * sl))
                    s0 += L[yy, xx, 0] * wt; s1 += L[yy, xx, 1] * wt; s2 += L[yy, xx, 2] * wt; sw += wt
            if sw > 0:
                out[y, x, 0] = s0 / sw; out[y, x, 1] = s1 / sw; out[y, x, 2] = s2 / sw
    return out


def fill(rgb, m, it=14):
    """島の外へ色をにじませ、縮小表示での継ぎ目を防ぐ。"""
    rgb = rgb.copy(); k = (m > .5).astype(np.float32)
    rgb *= k[..., None]
    for _ in range(it):
        s = np.zeros_like(rgb); c = np.zeros_like(k)
        for sh, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
            s += np.roll(rgb, sh, ax); c += np.roll(k, sh, ax)
        new = (k < .5) & (c > 0)
        rgb[new] = s[new] / c[new][:, None]
        k[new] = 1
    # 残りは粗い平均で埋める
    q = 32
    H, W = k.shape
    a = rgb.reshape(H // q, q, W // q, q, 3).sum((1, 3)); b = k.reshape(H // q, q, W // q, q).sum((1, 3))
    mean = rgb.sum((0, 1)) / max(k.sum(), 1)
    a = np.where(b[..., None] > 0, a / np.maximum(b, 1)[..., None], mean)
    big = np.repeat(np.repeat(a, q, 0), q, 1)
    return np.where(k[..., None] > .5, rgb, big)


SKY = [1.0]  # いま焼いている場所の、空の強さ


def lights(sun=True, sky=True):
    for o in bpy.context.scene.objects:
        if o.type == 'LIGHT':
            o.hide_render = not (sky if o.name.startswith('lamp') and not plan.ROME else sun)   # 灯り（kit.py）は、まわりの光の側
    bpy.context.scene.world.node_tree.nodes['Background'].inputs[1].default_value = SKY[0] if sky else 0.0


def setup():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 5; sc.cycles.diffuse_bounces = 4; sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
    sc.cycles.sample_clamp_indirect = 4.0
    sc.render.bake.margin = 0
    if os.environ.get('THREADS'):
        sc.render.threads_mode = 'FIXED'; sc.render.threads = int(os.environ['THREADS'])
        nb.set_num_threads(int(os.environ['THREADS']))


# ---------------------------------------------------------------- 書き出し
def tri_arrays(ob, uvname, part=0):
    me = ob.data
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    li = np.empty(nt * 3, int); me.loop_triangles.foreach_get('loops', li)
    pi = np.empty(nt, int); me.loop_triangles.foreach_get('polygon_index', pi)
    pt = np.empty(len(me.polygons), np.int32); me.attributes['part'].data.foreach_get('value', pt)
    li = li.reshape(-1, 3)[pt[pi] == part].ravel()
    vi = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[uvname].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    P, U = co[vi[li]], uv[li]
    U = np.stack([U[:, 0], 1 - U[:, 1]], 1)  # 画像は上が0
    key = np.concatenate([np.round(P * 2000), np.round(U * 65535)], 1).astype(np.int64)
    _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return yup(P[idx]), U[idx], inv.ravel().reshape(-1, 3)


def yup(p):
    p = np.asarray(p, np.float32)
    return np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)


def reorder(V, A, F):
    """面の順に頂点を並べ直し、GPU の頂点キャッシュに優しくする。"""
    # 近い面どうしをまとめる（モートン順）
    c = V[F].mean(1)
    q = ((c - c.min(0)) / (np.ptp(c, axis=0).max() + 1e-6) * 1023).astype(np.int64)
    code = np.zeros(len(q), np.int64)
    for b in range(10):
        for k in range(3):
            code |= ((q[:, k] >> b) & 1) << (3 * b + k)
    F = F[np.argsort(code)]
    order = np.full(len(V), -1); n = 0
    seq = []
    for i in F.ravel():
        if order[i] < 0:
            order[i] = n; n += 1; seq.append(i)
    seq = np.array(seq)
    return V[seq], [a[seq] for a in A], order[F]


def export(chunk, obs, F: Foliage, C):
    g = Glb('frank-chess world tools')
    m = {n: g.material(name=f'{chunk}_{n}') for n in ('a', 'b', 'solid', 'leaf', 'cloth')}
    out, moving = [], []
    for ob, t in zip(obs, 'ab'):
        for k, name in enumerate([''] + list(bl.PARTS)):  # 動く物は、軸を原点にした別の節にする: <場所>_a@<名前>
            V, U, I = tri_arrays(ob, 'atlas', k)
            if not len(I):
                continue
            o = yup([bl.PARTS[name]])[0] if name else np.zeros(3, np.float32)
            V, (U,), I = reorder(V - o, [U], I)
            pr = [g.prim(V, I, m[t], uv=np.clip(U, 0, 1))]
            if name:
                moving.append(g.node(name=f'{chunk}_{t}@{name}', mesh=g.mesh(f'{chunk}_{t}@{name}', pr), translation=[float(v) for v in o]))
            else:
                out.append((t, pr, len(I)))
    enc = lambda c: np.clip(c / COLOR_SCALE, 0, 1) ** .5  # noqa: E731  暗部の階調を守る平方根符号化
    if F.cores or F.fruit:
        P, COL, I, _ = F.core_arrays()
        out.append(('solid', [g.prim(yup(P), I, m['solid'], color=np.hstack([enc(COL), np.zeros((len(COL), 1))]))], len(I)))
    if F.cards:
        P, UV, COL, SW, I = F.arrays()
        out.append(('leaf', [g.prim(yup(P), I, m['leaf'], uv=UV, color=np.hstack([enc(COL), np.clip(SW, 0, 1)[:, None]]))], len(I)))
    if C.P:
        P, COL, SW, I = C.arrays()
        out.append(('cloth', [g.prim(yup(P), I, m['cloth'], color=np.hstack([enc(COL), np.clip(SW, 0, 1)[:, None]]))], len(I)))
    w = bl.GROUPS.get(chunk + '_water')
    if w:  # 水面は形だけ。色と波はゲームの側で描く
        V, I, k = [], [], 0
        for ob in w:
            me = ob.data; me.calc_loop_triangles()
            V += [tuple(ob.matrix_world @ v.co) for v in me.vertices]; I += [tuple(k + i for i in t.vertices) for t in me.loop_triangles]; k = len(V)
        out.append(('water', [g.prim(yup(V), np.array(I), g.material(name=f'{chunk}_water'))], len(I)))
    ch = [g.node(name=f'{chunk}_{n}', mesh=g.mesh(f'{chunk}_{n}', pr)) for n, pr, _ in out] + moving
    root = g.node(name=chunk, children=ch, extras={'placeholder': False, 'colorScale': COLOR_SCALE})
    g.j['scenes'][0]['nodes'] = [root]
    p = os.path.join(PUB, 'models', f'{plan.CITY}_{chunk}.glb')
    n = g.save(p)
    log('GLB', os.path.basename(p), n // 1024, 'KB', {k: t for k, _, t in out})


def floor_light(chunk, spp, k=1.0):
    """床の光: 日なた(0..1) と まわりからの光(RGB)。動く影を重ねられるよう分けておく。"""
    x0, x1, y0, y1 = plan.AREAS[chunk]['region']
    rx, ry = (int(v * k) for v in plan.AREAS[chunk]['res'])
    m = bl.material('white_floor', '#ffffff', stain=0, grain=0)
    V, Fc = plan.terrain((x0, x1, y0, y1), .002, risers=False)
    me = bpy.data.meshes.new('fl'); me.from_pydata(V, [], Fc)
    ul = me.uv_layers.new(name='atlas')
    for i, l in enumerate(me.loops):
        x, y, _ = V[l.vertex_index]
        ul.data[i].uv = ((x - x0) / (x1 - x0), (y - y0) / (y1 - y0))
    me.materials.append(m)
    ob = bpy.data.objects.new('fl', me); bpy.context.scene.collection.objects.link(ob)
    lights(True, False)
    d = bake(ob, 'DIRECT', rx, spp, 'atlas', ry)[..., :3]
    lights(False, True)
    a = bake(ob, 'DIRECT', rx // 4, spp * 4, 'atlas', ry // 4)[..., :3]
    lights(True, True)
    a = a + bake(ob, 'INDIRECT', rx // 4, spp * 6, 'atlas', ry // 4)[..., :3]
    bpy.data.objects.remove(ob)
    return d, a


def main(chunk, res=2048, q=1.0):
    names, light = rome.around(chunk), plan.AREAS[chunk]['light']
    M, F, C = rome.build(names)
    rome.grounds(M, names)
    sc = bpy.context.scene
    rome.world_light(sc, light); setup()
    SKY[0] = plan.LIGHTS[light]['sky']
    static = rome.objects(names)
    for n in names:
        if F[n].cards:
            F[n].light(static, plan.sun(light))
            F[n].occluder('occ_' + n)
        if C[n].P:
            C[n].to_blender('cl_' + n)
    if chunk in rome.HOME:  # 画面手前の木かげ（木そのものは描かない）
        sh = Foliage()
        for i, (x, y, z) in enumerate(((3.2, -15.2, 6.2), (9.8, -14.8, 6.6), (-3.5, -15.6, 6.0), (17.5, -15.0, 6.4), (25, -15.4, 6.2), (32, -15.0, 6.5))):
            sh.crown((x, y, z), (3.4, 2.6, 1.0), ['bush_a'], 130, 1.1, seed=40 + i, core=.42, lobes=7)
        sh.vis = lambda p: 1.0
        sh.occluder('occ_front')
    log('組み立て', rome.stats())
    objs = list(bl.GROUPS[chunk])
    near = cull(chunk, objs, static + bl.GROUPS['floor'])
    halves = split(objs, near)
    obs = [unwrap(h, near, f'{chunk}_{t}') for h, t in zip(halves, 'ab')]
    if q <= 0:
        return
    for ob, t in zip(obs, 'ab'):
        light_atlas(ob, f'{chunk}_{t}', res, q)
    d, a = floor_light(chunk, max(8, int(64 * q)), 1 if q >= 1 else .5)
    np.savez_compressed(os.path.join(CACHE, f'floor_{chunk}.npz'), d=d, a=a)
    compose_floor(chunk)
    export(chunk, obs, F[chunk], C[chunk])
    meta([chunk])


def split(objs, near):
    """東西で2枚に分ける。1枚あたりの密度をそろえ、画面外の半分は描かずに済む。"""
    L = []
    for o in objs:
        if not len(o.data.polygons):
            continue
        A = sum(p.area for p in o.data.polygons)
        w = float(np.clip(6.0 / max(near[o.name], 1.0), .42, 1.5)) * (.55 if o.name.startswith(('coppi', 'roof')) else 1)
        x = np.mean([v.co.x for p in o.data.polygons for v in (o.data.vertices[i] for i in p.vertices)])
        L.append((x, A * w * w, o))
    L.sort(key=lambda t: t[0])
    c = np.cumsum([t[1] for t in L])
    k = int(np.searchsorted(c, c[-1] / 2))
    log('東西の境 x=%.1f' % L[k][0])
    return [t[2] for t in L[:k]], [t[2] for t in L[k:]]


def light_atlas(ob, name, res, q):
    r2, r4 = res // 2, res // 4
    col = bake(ob, 'COLOR', res, 4 if q >= 1 else 1, 'atlas')
    pos = bake(ob, 'POSITION', res, 1, 'atlas')
    nor = bake(ob, 'NORMAL', res, 1, 'atlas')[..., :3] * 2 - 1
    mask = (col[..., 3] > .5).astype(np.float32)
    lights(True, False)
    dr = bake(ob, 'DIRECT', res, max(4, int(28 * q)), 'atlas')[..., :3]
    lights(False, True)
    sk = bake(ob, 'DIRECT', r2, max(8, int(64 * q)), 'atlas')
    lights(True, True)
    ind = bake(ob, 'INDIRECT', r4, max(8, int(170 * q)), 'atlas')
    nor /= np.maximum(np.linalg.norm(nor, axis=2, keepdims=True), 1e-4)
    f32 = lambda a: np.ascontiguousarray(a, np.float32)  # noqa: E731
    P, N = f32(pos[..., :3]), f32(nor)
    dr = joint_blur(f32(dr), P, N, mask, 1, .03, .55)

    def smooth(L, step, rad, sp):
        P2, N2 = f32(P[::step, ::step]), f32(N[::step, ::step])
        m2 = f32((L[..., 3] > .5) & (mask[::step, ::step] > .5))
        o = joint_blur(joint_blur(f32(L[..., :3]), P2, N2, m2, rad, sp, 0), P2, N2, m2, rad // 2 + 1, sp, 0)
        o = fill(o, m2, 6)
        return np.stack([np.asarray(Image.fromarray(o[..., i]).resize((res, res), Image.BILINEAR)) for i in range(3)], -1)
    il = smooth(sk, 2, 6, .09) + smooth(ind, 4, 5, .22)
    glow = {}  # 灯りや炎のように、自分で光る面（kit.glow）
    if any(m.get('emit') for m in ob.data.materials):
        glow['em'] = bake(ob, 'EMIT', res, 1, 'atlas')[..., :3].astype(np.float16)
    np.savez_compressed(os.path.join(CACHE, f'bake_{name}.npz'), col=col[..., :3].astype(np.float16), dr=dr.astype(np.float16), il=il.astype(np.float16), mask=mask.astype(np.uint8), **glow)
    compose(name)


def compose(chunk):
    z = np.load(os.path.join(CACHE, f'bake_{chunk}.npz'))
    col, dr, il, mask = (z[k].astype(np.float32) for k in ('col', 'dr', 'il', 'mask'))
    rgb = fill(col * (dr + il) + (z['em'].astype(np.float32) if 'em' in z.files else 0), mask)
    o = np.clip(rome.grade(rgb[::-1]), 0, 1)
    im = Image.fromarray((o * 255 + .5).astype(np.uint8))
    im.save(os.path.join(PUB, 'textures', f'{plan.CITY}_{chunk}.webp'), quality=86, method=6)
    im.save(os.path.join(CACHE, f'{plan.CITY}_{chunk}.png'))
    log('絵', im.size, os.path.getsize(os.path.join(PUB, 'textures', f'{plan.CITY}_{chunk}.webp')) // 1024, 'KB')


def compose_floor(chunk):
    from scipy.ndimage import gaussian_filter
    z = np.load(os.path.join(CACHE, f'floor_{chunk}.npz'))
    d, a = z['d'], z['a']
    q = plan.LIGHTS[plan.AREAS[chunk]['light']]
    L = np.array(q['color']) * q['power'] * plan.sun(plan.AREAS[chunk]['light'])[2] / math.pi  # 日なたの平らな面が受ける量
    # 木もれ日の灯りは暖色なので、日なたの割合に読み替える
    s = np.clip((d[..., 0]) / L[0], 0, 1)
    s = gaussian_filter(s, .8)
    amb = np.stack([gaussian_filter(a[..., i], 2.0) for i in range(3)], -1)
    np.save(os.path.join(CACHE, f'amb_{chunk}.npy'), amb)
    Image.fromarray((s[::-1] * 255 + .5).astype(np.uint8)).save(os.path.join(PUB, 'textures', f'{plan.CITY}_{chunk}_sun.jpg'), quality=86)
    e = np.clip(amb[::-1] / 1.6, 0, 1) ** .5
    im = Image.fromarray((e * 255 + .5).astype(np.uint8))
    k = 512 / max(im.size)
    im.resize((round(im.width * k), round(im.height * k)), Image.BICUBIC).save(os.path.join(PUB, 'textures', f'{plan.CITY}_{chunk}_amb.jpg'), quality=88, subsampling=0)
    log('床', chunk, 'sun', s.mean().round(3), 'amb', amb.mean((0, 1)).round(3))


def raise_point(p):
    """点の高さは、その場の地面から測って書く。ゲームへは、街の高さで渡す"""
    h = plan.ground(p[0], p[1])
    return p if not h else [*p[:2], round((p[2] if len(p) > 2 else 0) + h, 3), *p[3:]]


def meta(names):
    """当たり判定と立ち位置を、作り直した場所の分だけ書きかえる。町割り（plan.py）の分は毎回そっくり入れ直す。"""
    p = os.path.join(PUB, 'models', f'{plan.CITY}_map.json')
    os.makedirs(CACHE, exist_ok=True)
    with open(os.path.join(CACHE, 'meta.lock'), 'w') as lock:  # 何か所かを並べて焼いても、消し合わない
        fcntl.flock(lock, fcntl.LOCK_EX)
        old = json.load(open(p)).get('areas', {}) if os.path.exists(p) else {}
        j = dict(ambScale=1.6, colorScale=COLOR_SCALE, **plan.flat())
        for k, a in j['areas'].items():
            fresh = k in names
            a['colliders'] = rome.COLLIDERS[k] if fresh else old.get(k, {}).get('colliders', [])
            a['points'] = {n: raise_point(p) for n, p in rome.POINTS[k].items()} if fresh else old.get(k, {}).get('points', {})
            a['ready'] = os.path.exists(os.path.join(PUB, 'models', f'{plan.CITY}_{k}.glb'))
        json.dump(j, open(p + '.tmp', 'w'), ensure_ascii=False, separators=(',', ':'))
        os.replace(p + '.tmp', p)
    log('meta', {k: len(a['colliders']) for k, a in j['areas'].items()})


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[0] == 'meta':
        n = a[1:] or [k for k in plan.AREAS if rome.has(k)]
        rome.build(n)
        meta(n)
    elif len(a) > 1 and a[1] == 'compose':
        compose(a[0] + '_a'); compose(a[0] + '_b'); compose_floor(a[0])
    elif len(a) > 1 and a[1] == 'cull':
        main(a[0], 2048, 0)
    else:
        main(a[0], int(a[1]) if len(a) > 1 else 2048, float(a[2]) if len(a) > 2 else 1.0)
