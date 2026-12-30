"""格子→メッシュ化、間引き（Blender を部品として使う）。駒を作る道具が使う。"""
from __future__ import annotations
import numpy as np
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
