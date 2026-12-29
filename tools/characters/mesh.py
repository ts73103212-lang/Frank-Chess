"""格子→メッシュ化、間引き、UV展開（Blenderを部品として使う）、テクスチャ用の位置マップ。"""
from __future__ import annotations
import numpy as np
from numba import njit, prange
from sdf import sample_grid, grad_grid

F = np.float32


def polygonize(shape, h):
    from skimage.measure import marching_cubes
    D, lo, h = shape.grid(h)
    v, f, _, _ = marching_cubes(D, 0.0, spacing=(h, h, h))
    v = v.astype(F) + lo
    f = f[:, ::-1].astype(np.int64)
    # 向きの確認（外向き＝距離が増える向き）
    a, b, c = v[f[:200, 0]], v[f[:200, 1]], v[f[:200, 2]]
    n = np.cross(b - a, c - a)
    g = grad_grid(D, lo, h, (a + b + c) / 3)
    if np.sum(n * g) < 0:
        f = f[:, ::-1]
    return v, f, (D, lo, h)


def keep_large_components(v, f, min_faces=60):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    n = len(v)
    i = np.concatenate([f[:, 0], f[:, 1], f[:, 2]])
    j = np.concatenate([f[:, 1], f[:, 2], f[:, 0]])
    _, lab = connected_components(coo_matrix((np.ones(len(i)), (i, j)), shape=(n, n)), directed=False)
    fl = lab[f[:, 0]]
    cnt = np.bincount(fl)
    ok = cnt[fl] >= min_faces
    f = f[ok]
    used = np.zeros(n, bool)
    used[f.ravel()] = True
    remap = np.cumsum(used) - 1
    return v[used], remap[f]


def _bl_object(v, f):
    import bpy
    me = bpy.data.meshes.new('m')
    me.from_pydata(v.astype(float).tolist(), [], f.tolist())
    ob = bpy.data.objects.new('m', me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    return ob


def decimate(v, f, target, weight=None):
    """weight(頂点ごと 0..1) が大きい所ほど細かく残す。"""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ob = _bl_object(v, f)
    m = ob.modifiers.new('d', 'DECIMATE')
    m.ratio = min(1.0, target / len(f))
    m.use_collapse_triangulate = True
    if weight is not None:
        g = ob.vertex_groups.new(name='w')
        q = np.round(np.clip(weight, 0, 1) * 20).astype(int)
        for lv in np.unique(q):
            g.add(np.nonzero(q == lv)[0].tolist(), float(lv) / 20, 'REPLACE')
        m.vertex_group = 'w'
        m.invert_vertex_group = True
        m.vertex_group_factor = 1.0
    dg = bpy.context.evaluated_depsgraph_get()
    me = ob.evaluated_get(dg).to_mesh()
    nv = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get('co', nv)
    me.calc_loop_triangles()
    nf = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', nf)
    return nv.reshape(-1, 3), nf.reshape(-1, 3)


def snap(v, field, iters=3, amount=1.0):
    D, lo, h = field
    for _ in range(iters):
        d = sample_grid(D, lo, h, v)
        g = grad_grid(D, lo, h, v)
        v = v - g * (d * amount)[:, None]
    return v.astype(F)


def unwrap(v, f, scale_fn=None, angle=66.0, margin=0.004):
    """UV展開。戻り値は (頂点, 法線用の元番号, 面, uv)。UVの切れ目で頂点を分ける。"""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ob = _bl_object(v, f)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=np.radians(angle), island_margin=margin, area_weight=0.0,
                             correct_aspect=False, scale_to_bounds=False)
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
    if scale_fn is not None:
        isl = _islands(lv, uv, tri)
        cen = v[f].mean(1)
        area3 = 0.5 * np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1)
        e1 = uv[tri[:, 1]] - uv[tri[:, 0]]
        e2 = uv[tri[:, 2]] - uv[tri[:, 0]]
        area2 = 0.5 * np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0])
        s = scale_fn(cen)
        k = isl.max() + 1
        a3 = np.bincount(isl, area3, k)
        a2 = np.bincount(isl, area2, k)
        w = np.bincount(isl, s * area3, k) / np.maximum(a3, 1e-12)
        f_isl = w * np.sqrt(a3 / np.maximum(a2, 1e-12))
        loop_isl = np.repeat(isl, 3)
        for c in range(2):
            ctr = np.bincount(loop_isl, uv[:, c], k) / np.maximum(np.bincount(loop_isl, minlength=k), 1)
            uv[:, c] = (uv[:, c] - ctr[loop_isl]) * f_isl[loop_isl] * 0.2 + ctr[loop_isl]
        me.uv_layers.active.data.foreach_set('uv', uv.ravel())
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=margin, shape_method='CONCAVE')
        bpy.ops.object.mode_set(mode='OBJECT')
        me.uv_layers.active.data.foreach_get('uv', uv.ravel())
        uv = np.empty(n * 2, F)
        me.uv_layers.active.data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
    key = np.round(np.column_stack([lv.astype(np.float64), uv.astype(np.float64) * 65536])).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return v[lv[first]], lv[first], inv.reshape(-1, 3), uv[first]


def _islands(lv, uv, tri):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    key = np.round(np.column_stack([lv.astype(np.float64), uv.astype(np.float64) * 65536])).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.ravel()
    t = inv[tri]
    n = inv.max() + 1
    i = np.concatenate([t[:, 0], t[:, 1]])
    j = np.concatenate([t[:, 1], t[:, 2]])
    _, lab = connected_components(coo_matrix((np.ones(len(i)), (i, j)), shape=(n, n)), directed=False)
    _, lab2 = np.unique(lab[t[:, 0]], return_inverse=True)
    return lab2.ravel()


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
        ix0 = max(0, int(np.floor(min(x0, x1, x2) - 0.5))); ix1 = min(size - 1, int(np.ceil(max(x0, x1, x2) + 0.5)))
        iy0 = max(0, int(np.floor(min(y0, y1, y2) - 0.5))); iy1 = min(size - 1, int(np.ceil(max(y0, y1, y2) + 0.5)))
        for y in range(iy0, iy1 + 1):
            for x in range(ix0, ix1 + 1):
                l0 = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / det
                l1 = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / det
                l2 = 1 - l0 - l1
                e = -0.02
                if l0 >= e and l1 >= e and l2 >= e:
                    inside = 2 if (l0 >= 0 and l1 >= 0 and l2 >= 0) else 1
                    if mask[y, x] >= inside:
                        continue
                    mask[y, x] = inside
                    for k in range(attrs.shape[1]):
                        out[y, x, k] = attrs[a, k] * l0 + attrs[b, k] * l1 + attrs[c, k] * l2


def raster(uv, tri, attrs, size):
    """UV空間へ頂点属性を書き込む。戻り値 (size,size,K), mask。v は上向き。"""
    out = np.zeros((size, size, attrs.shape[1]), F)
    mask = np.zeros((size, size), np.uint8)
    _raster(uv.astype(np.float64), tri.astype(np.int64), attrs.astype(F), size, out, mask)
    return out, mask > 0


def dilate(img, mask):
    """島の外を最寄りの色で埋める（ミップマップでの縁のにじみ対策）。"""
    from scipy.ndimage import distance_transform_edt
    _, (iy, ix) = distance_transform_edt(~mask, return_indices=True)
    return img[iy, ix]


def sdf_ao(field, p, n, steps=6, reach=0.16):
    D, lo, h = field
    occ = np.zeros(len(p), F)
    w = 1.0
    tot = 0.0
    for i in range(1, steps + 1):
        t = reach * (i / steps) ** 1.5
        d = sample_grid(D, lo, h, p + n * t)
        occ += w * np.clip((t - d) / t, 0, 1)
        tot += w
        w *= 0.8
    return np.clip(1 - occ / tot, 0, 1)
