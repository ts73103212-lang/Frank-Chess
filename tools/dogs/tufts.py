"""毛束。皮の上に細長い区画を敷きつめ、どの点がどの束に属するかを決める。

束の境目が、毛の長さ・陰・色分けのすべてで一致するので、色の境が毛束のギザギザになる。
"""
from __future__ import annotations
import numpy as np
from numba import njit, prange


@njit(parallel=True, cache=True)
def _pick(p, s, e, c, g, m, near, lp, lc, d1, d2, i1):
    """束ごとの向き g・大きさ m で測った、1番目と2番目に近い束"""
    for i in prange(p.shape[0]):
        a, b, k = 1e9, 1e9, 0
        for j in range(near.shape[1]):
            n = near[i, j]
            if lp[i] != lc[n]:
                continue
            x, y, z = c[n, 0] - p[i, 0], c[n, 1] - p[i, 1], c[n, 2] - p[i, 2]
            u = x * g[n, 0] + y * g[n, 1] + z * g[n, 2]
            r = max(x * x + y * y + z * z - u * u, 0.0)
            d = np.sqrt(r + (u / e) ** 2) / (s[i] * m[n])
            if d < a:
                b = a; a = d; k = n
            elif d < b:
                b = d
        d1[i] = a; d2[i] = b; i1[i] = k


def assign(p, s, tuft, lab=None, k=30):
    """tuft=(中心, 向き, 大きさ, 細長さ, 組)。lab: 点の組。作図の姿勢で隣り合う胴と手が、同じ束に入らないように分ける"""
    from scipy.spatial import cKDTree
    c, g, m, e, lc = tuft
    lab = np.zeros(len(p), np.int64) if lab is None else lab.astype(np.int64)
    far = lambda x, l: np.concatenate([x, l[:, None] * 1.0], 1)  # noqa: E731
    _, near = cKDTree(far(c, lc)).query(far(p, lab), k=k, workers=-1)
    d1, d2, i1 = np.empty(len(p)), np.empty(len(p)), np.empty(len(p), np.int64)
    _pick(p, s, e, c, g, m, near.astype(np.int64), lab, lc, d1, d2, i1)
    return d1, d2, i1


def lay(p, n, f, size, area, lab, e=7.0, seed=5, relax=1, twist=9.0):
    """p: 点, n: 法線, f: 流れ, size: 束の幅(m), area: 点ひとつぶんの面積。
    大きさも向きも少しずつ違う束を敷く（そろえすぎると、うろこに見える）"""
    from scipy.spatial import cKDTree
    r = np.random.default_rng(seed)
    want = area / (e * size * size * 0.80)
    k = int(want.sum())
    pick = r.choice(len(p), k, replace=False, p=want / want.sum())
    c, lc = p[pick].copy(), lab[pick].astype(np.int64)
    m = np.exp(r.normal(0, 0.32, k)).clip(0.5, 1.9)
    a = np.radians(r.normal(0, twist, k)).clip(-0.7, 0.7)

    def turn(c):
        _, i = cKDTree(p).query(c)
        g = f[i] * np.cos(a)[:, None] + np.cross(n[i], f[i]) * np.sin(a)[:, None]
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
    sub = r.choice(len(p), min(len(p), k * 40), replace=False)
    q, s = p[sub], size[sub]
    for _ in range(relax):
        _, _, i = assign(q, s, (c, turn(c), m, e, lc), lab[sub])
        w = np.bincount(i, minlength=k).astype(float)
        t = np.stack([np.bincount(i, q[:, x], k) for x in range(3)], 1)
        ok = w > 0
        c[ok] += (t[ok] / w[ok, None] - c[ok]) * 0.7
    return c, turn(c), m, e, lc


def uv_dir(pos, mask, d):
    """点の位置の画像 pos (H,W,3) から、3次元のずれ d (マスク内の並び) を uv の画素のずれに直す"""
    def diff(ax):
        a, b = np.roll(pos, -1, ax), np.roll(pos, 1, ax)
        ma, mb = np.roll(mask, -1, ax), np.roll(mask, 1, ax)
        fw, bw = (a - pos) * ma[..., None], (pos - b) * mb[..., None]
        k = ma.astype(np.float32) + mb
        return ((fw + bw) / np.maximum(k, 1)[..., None])[mask]
    xu, xv = diff(1).astype(float), diff(0).astype(float)
    a, b, c = np.sum(xu * xu, 1), np.sum(xu * xv, 1), np.sum(xv * xv, 1)
    det = a * c - b * b
    med = np.median(det)
    bad = det < med * 0.02
    det = np.where(bad, 1.0, det)
    ru, rv = np.sum(xu * d, 1), np.sum(xv * d, 1)
    u, v = (c * ru - b * rv) / det, (a * rv - b * ru) / det
    u[bad] = v[bad] = 0
    return np.stack([u, v], 1)
