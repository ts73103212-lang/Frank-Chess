"""メッシュの間引き・UV展開（Blenderを部品として使う）・テクスチャ用の位置マップ。"""
from __future__ import annotations
import numpy as np
from numba import njit

F = np.float32


def adjacency(f, n):
    from scipy.sparse import coo_matrix
    i = np.concatenate([f[:, 0], f[:, 1], f[:, 2], f[:, 1], f[:, 2], f[:, 0]])
    j = np.concatenate([f[:, 1], f[:, 2], f[:, 0], f[:, 0], f[:, 1], f[:, 2]])
    a = coo_matrix((np.ones(len(i)), (i, j)), shape=(n, n)).tocsr()
    a.data[:] = 1
    return a


def keep_largest(v, f):
    from scipy.sparse.csgraph import connected_components
    _, lab = connected_components(adjacency(f, len(v)), directed=False)
    fl = lab[f[:, 0]]
    f = f[fl == np.bincount(fl).argmax()]
    return compact(v, f)


def compact(v, f, *extra):
    used = np.zeros(len(v), bool)
    used[f.ravel()] = True
    remap = np.cumsum(used) - 1
    out = (v[used], remap[f])
    return (*out, *[e[used] for e in extra]) if extra else out


def _object(v, f):
    import bpy
    me = bpy.data.meshes.new('m')
    me.from_pydata(np.asarray(v, float).tolist(), [], np.asarray(f).tolist())
    ob = bpy.data.objects.new('m', me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    return ob


def decimate(v, f, target, weight=None):
    """weight(頂点ごと 0..1) が大きい所ほど細かく残す。"""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ob = _object(v, f)
    m = ob.modifiers.new('d', 'DECIMATE')
    m.ratio = min(1.0, target / len(f))
    m.use_collapse_triangulate = True
    if weight is not None:
        g = ob.vertex_groups.new(name='w')
        q = np.round(np.clip(weight, 0, 1) * 40).astype(int)
        for lv in np.unique(q):
            g.add(np.nonzero(q == lv)[0].tolist(), float(lv) / 40, 'REPLACE')
        m.vertex_group = 'w'
        m.invert_vertex_group = True
        m.vertex_group_factor = 1.0
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    nv = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get('co', nv)
    me.calc_loop_triangles()
    nf = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', nf)
    return nv.reshape(-1, 3).astype(float), nf.reshape(-1, 3).astype(np.int64)


def unwrap(v, f, scale_fn, group=None, angle=66.0, margin=0.004, tidy=False):
    """UV展開。scale_fn(面の中心) で島ごとの細かさを変える。戻り値 (元の頂点番号, 面, uv, uv/m)。"""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ob = _object(v, f)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=np.radians(angle), island_margin=margin, area_weight=0.0, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    me = ob.data
    n = len(me.loops)
    uv = np.empty(n * 2, F)
    me.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    lv = np.empty(n, np.int32)
    me.loops.foreach_get('vertex_index', lv)
    tri = np.arange(n).reshape(-1, 3)
    assert n == len(f) * 3
    isl = _islands(lv, uv, tri)
    if group is not None:
        # わきの下でつながった腕と胴が、1枚の島の中で折り重なることがある。そのままだと、横腹に手の色がうつる（白い斑点）ので、組の境で切り離す
        g = np.asarray(group)[f].sum(1) >= 2
        bad = _overlap(uv.astype(np.float64), tri, isl, g, 1024)
        cut = (bad[isl] > 20) & g
        if cut.any():
            print(f'  uv: 腕と胴の重なり {bad.max()} 画素。{cut.sum()} 面を切り離す', flush=True)
            uv[np.repeat(cut, 3), 0] += 2.0
            isl = _islands(lv, uv, tri)
    if tidy:
        # 細い犬は、口の中とほほ、耳の表と裏が、1枚の島の中で重なることがある。重なった面を、別の島へ移す
        from scipy.sparse.csgraph import breadth_first_order
        E = adjacency_faces(f)
        for it in range(1, 6):
            bad = _overlap_any(uv.astype(np.float64), tri, isl, np.argsort(isl, kind='stable'), 2048)
            todo = np.unique(isl[bad])
            if not len(todo):
                break
            move = np.zeros(len(f), bool)
            for i in todo:
                k = np.flatnonzero(isl == i)
                o, _ = breadth_first_order(E[k][:, k], int(np.argmax(_area2(uv, tri[k]))), directed=False)
                o = k[np.r_[o, np.setdiff1d(np.arange(len(k)), o)]]
                move |= _overlap_any(uv.astype(np.float64), tri, isl, o, 2048)
            if not move.any():
                break
            print(f'  uv: 重なった {move.sum()} 面を切り離す', flush=True)
            uv[np.repeat(move, 3), 0] += 2.0 * it
            isl = _islands(lv, uv, tri)
    s = scale_fn(v[f].mean(1))
    a3 = _area3(v, f)
    k = isl.max() + 1
    A3 = np.bincount(isl, a3, k)
    A2 = np.bincount(isl, _area2(uv, tri), k)
    fi = np.bincount(isl, s * a3, k) / np.maximum(A3, 1e-12) * np.sqrt(A3 / np.maximum(A2, 1e-12))
    li = np.repeat(isl, 3)
    for c in range(2):
        ctr = np.bincount(li, uv[:, c], k) / np.maximum(np.bincount(li, minlength=k), 1)
        uv[:, c] = (uv[:, c] - ctr[li]) * fi[li] * 0.2 + ctr[li]
    me.uv_layers.active.data.foreach_set('uv', uv.ravel())
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=margin, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.empty(n * 2, F)
    me.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    key = np.round(np.column_stack([lv.astype(float), uv.astype(float) * 65536])).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    # 等倍の島での、1m あたりの uv の長さ
    per = np.median(np.sqrt(np.maximum(_area2(uv, tri), 1e-14) / np.maximum(a3, 1e-14)) / s)
    return lv[first], inv.reshape(-1, 3).astype(np.int64), uv[first], float(per)


def _area3(v, f):
    return 0.5 * np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1)


def _area2(uv, tri):
    a, b = uv[tri[:, 1]] - uv[tri[:, 0]], uv[tri[:, 2]] - uv[tri[:, 0]]
    return 0.5 * np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).astype(float)


def _islands(lv, uv, tri):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    key = np.round(np.column_stack([lv.astype(float), uv.astype(float) * 65536])).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    t = inv.ravel()[tri]
    n = t.max() + 1
    i = np.concatenate([t[:, 0], t[:, 1]])
    j = np.concatenate([t[:, 1], t[:, 2]])
    _, lab = connected_components(coo_matrix((np.ones(len(i)), (i, j)), shape=(n, n)), directed=False)
    return np.unique(lab[t[:, 0]], return_inverse=True)[1].ravel()


def adjacency_faces(f):
    """辺でとなり合う面のつながり"""
    from scipy.sparse import coo_matrix
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
    t = np.tile(np.arange(len(f)), 3)
    _, k = np.unique(e, axis=0, return_inverse=True)
    B = coo_matrix((np.ones(len(t)), (t, k.ravel())), shape=(len(f), k.max() + 1)).tocsr()
    return (B @ B.T).tocsr()


@njit(cache=True)
def _overlap_any(uv, tri, isl, order, size):
    """order の順に面を置いていき、同じ島の先に置いた面と重なる面に印を付ける（印の付いた面は置かない）"""
    own, bad = np.full((size, size), -1, np.int64), np.zeros(tri.shape[0], np.bool_)
    for t in order:
        a, b, c = tri[t]
        ox = np.floor(uv[a, 0] / 2) * 2
        x0, y0, x1, y1, x2, y2 = (uv[a, 0] - ox) * size, uv[a, 1] * size, (uv[b, 0] - ox) * size, uv[b, 1] * size, (uv[c, 0] - ox) * size, uv[c, 1] * size
        det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(det) < 1e-9:
            continue
        for put in range(2):
            hit = 0
            for y in range(max(0, int(min(y0, y1, y2))), min(size - 1, int(max(y0, y1, y2))) + 1):
                for x in range(max(0, int(min(x0, x1, x2))), min(size - 1, int(max(x0, x1, x2))) + 1):
                    l0 = ((y1 - y2) * (x + 0.5 - x2) + (x2 - x1) * (y + 0.5 - y2)) / det
                    l1 = ((y2 - y0) * (x + 0.5 - x2) + (x0 - x2) * (y + 0.5 - y2)) / det
                    if l0 > 0.02 and l1 > 0.02 and l0 + l1 < 0.98:
                        if put:
                            own[y, x] = isl[t]
                        elif own[y, x] == isl[t]:
                            hit += 1
            if hit > 1:
                bad[t] = True
                break
    return bad


@njit(cache=True)
def _overlap(uv, tri, isl, grp, size):
    """1枚の島の中で、ちがう組（腕と胴）の三角形が重なっている画素の数（島ごと）"""
    own, bad = np.full((size, size), -1, np.int64), np.zeros(isl.max() + 1, np.int64)
    for t in range(tri.shape[0]):
        a, b, c = tri[t]
        x0, y0, x1, y1, x2, y2 = uv[a, 0] * size, uv[a, 1] * size, uv[b, 0] * size, uv[b, 1] * size, uv[c, 0] * size, uv[c, 1] * size
        det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(y0, y1, y2))), min(size - 1, int(max(y0, y1, y2))) + 1):
            for x in range(max(0, int(min(x0, x1, x2))), min(size - 1, int(max(x0, x1, x2))) + 1):
                l0 = ((y1 - y2) * (x + 0.5 - x2) + (x2 - x1) * (y + 0.5 - y2)) / det
                l1 = ((y2 - y0) * (x + 0.5 - x2) + (x0 - x2) * (y + 0.5 - y2)) / det
                if l0 > 0 and l1 > 0 and l0 + l1 < 1:
                    o = own[y, x]
                    if o >= 0 and isl[o] == isl[t] and grp[o] != grp[t]:
                        bad[isl[t]] += 1
                    own[y, x] = t
    return bad


@njit(cache=True)
def _raster(uv, tri, attrs, size, out, mask):
    for t in range(tri.shape[0]):
        a, b, c = tri[t]
        x0, y0 = uv[a, 0] * size - 0.5, uv[a, 1] * size - 0.5
        x1, y1 = uv[b, 0] * size - 0.5, uv[b, 1] * size - 0.5
        x2, y2 = uv[c, 0] * size - 0.5, uv[c, 1] * size - 0.5
        det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(det) < 1e-12:
            continue
        # 縁から 0.75 画素までは外側も塗る。細い三角形が画素の中心を1つも通らないと、となりの島の色を拾ってしまう
        d = abs(det)
        e0 = -0.75 * np.hypot(y1 - y2, x2 - x1) / d; e1 = -0.75 * np.hypot(y2 - y0, x0 - x2) / d; e2 = -0.75 * np.hypot(y0 - y1, x1 - x0) / d
        ix0 = max(0, int(np.floor(min(x0, x1, x2) - 0.5))); ix1 = min(size - 1, int(np.ceil(max(x0, x1, x2) + 0.5)))
        iy0 = max(0, int(np.floor(min(y0, y1, y2) - 0.5))); iy1 = min(size - 1, int(np.ceil(max(y0, y1, y2) + 0.5)))
        for y in range(iy0, iy1 + 1):
            for x in range(ix0, ix1 + 1):
                l0 = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / det
                l1 = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / det
                l2 = 1 - l0 - l1
                if l0 >= e0 and l1 >= e1 and l2 >= e2:
                    inside = 2 if (l0 >= 0 and l1 >= 0 and l2 >= 0) else 1
                    if mask[y, x] >= inside:
                        continue
                    mask[y, x] = inside
                    for k in range(attrs.shape[1]):
                        out[y, x, k] = attrs[a, k] * l0 + attrs[b, k] * l1 + attrs[c, k] * l2


def raster(uv, tri, attrs, size):
    """UV空間へ頂点の値を書き込む。戻り値 (size,size,K), mask。"""
    out = np.zeros((size, size, attrs.shape[1]), F)
    mask = np.zeros((size, size), np.uint8)
    _raster(uv.astype(np.float64), tri.astype(np.int64), attrs.astype(F), size, out, mask)
    return out, mask > 0


def dilate(img, mask):
    """島の外を最寄りの色で埋める（縮小表示での縁のにじみ対策）。"""
    from scipy.ndimage import distance_transform_edt
    _, (iy, ix) = distance_transform_edt(~mask, return_indices=True)
    return img[iy, ix]


def uv_flow(v, f, uv, d):
    """頂点ごとの向き d（立体の中のベクトル）が、uv の上ではどちらへどれだけ進むか"""
    e1, e2 = v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]
    u1, u2 = uv[f[:, 1]] - uv[f[:, 0]], uv[f[:, 2]] - uv[f[:, 0]]
    a, b, c = np.sum(e1 * e1, 1), np.sum(e1 * e2, 1), np.sum(e2 * e2, 1)
    det = np.maximum(a * c - b * b, 1e-14)
    area = np.sqrt(det)
    out, w = np.zeros((len(v), 2)), np.zeros(len(v))
    for k in range(3):
        x = d[f[:, k]]
        p, q = np.sum(x * e1, 1), np.sum(x * e2, 1)
        s, t = (c * p - b * q) / det, (a * q - b * p) / det
        g = (u1 * s[:, None] + u2 * t[:, None]) * area[:, None]
        for j in range(2):
            out[:, j] += np.bincount(f[:, k], g[:, j], len(v))
        w += np.bincount(f[:, k], area, len(v))
    return out / np.maximum(w, 1e-12)[:, None]
