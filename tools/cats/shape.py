"""猫の形の部品。犬の部品（tools/dogs/implicit.py）に、先のとがった耳と、猫の口を足したもの。

座標は犬と同じ: +Y が上、+Z が正面、+X が「本人の左」。
"""
from __future__ import annotations
import os
import sys
import numpy as np
from numba import njit, prange

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(HERE, '../dogs'))
import implicit as I  # noqa: E402
from implicit import NP, _smin, frame, norm, polygonize, rx, ry, rz  # noqa: E402,F401

_dog = I._prim
CAT_EAR, CAT_MOUTH = 5, 6


@njit(cache=True)
def ear_half(u, w, tip):
    """耳の輪郭。u=0 が付け根、1 が先。片側の幅。tip が小さいほど先が丸い"""
    if u >= 1:
        return 0.0
    if u <= 0:
        low = min(1.0, -u / 0.22)          # 付け根の下は丸く閉じて、頬へつなぐ
        return 0.80 * w * np.sqrt(max(0.03, 1 - low * low))
    low = max(0.0, 1 - u / 0.30)
    return w * ((1 - u) * (1 + 0.62 * u)) ** tip * (1 - 0.20 * low * low)


@njit(cache=True)
def lip(x, z, y0, y1, z0, z1, ax, curl, wave):
    """閉じたときのくちびるの線の高さ。奥(z0)で y0、手前(z1)で y1。wave は「ω」の形の深さ"""
    t = min(1.0, max(0.0, (z - z0) / (z1 - z0)))
    t = t * t * (3 - 2 * t)
    s = min(1.3, abs(x) / ax)
    return y0 + (y1 - y0) * t + curl * s * s - wave * np.sin(min(1.0, abs(x) / (ax * 0.62)) * np.pi) * t


@njit(cache=True)
def _prim(t, q, x, y, z):
    if t < 5:
        return _dog(t, q, x, y, z)
    x -= q[0]; y -= q[1]; z -= q[2]
    a = q[3] * x + q[4] * y + q[5] * z
    b = q[6] * x + q[7] * y + q[8] * z
    c = q[9] * x + q[10] * y + q[11] * z
    if t == 6:  # 口: 上くちびるの面と、あごごと回した下くちびるの面のあいだ。下くちびるは波が浅く、閉じるとひげのふくらみの内側にかくれる
        th, hy, hz, ax, cz, az, y0, y1, z0, z1, curl, wave, wave2 = q[12:25]
        f = lip(a, c, y0, y1, z0, z1, ax, curl, wave)
        cs, sn = np.cos(-th), np.sin(-th)
        yy, zz = b - hy, c - hz
        yr, zr = yy * cs - zz * sn + hy, yy * sn + zz * cs + hz
        g = lip(a, zr, y0, y1, z0, z1, ax, curl, wave2)
        e = np.sqrt((a / ax) ** 2 + ((c - cz) / az) ** 2)
        side = (e - 1.0) * min(ax, az) * 0.8
        d = -_smin(f - b, yr - g, 0.004)
        return -_smin(-d, -side, 0.016)
    L, w, cup0, cup1, t0, t1, bend, tip, lean = q[12], q[13], q[14], q[15], q[16], q[17], q[18], q[19], q[20]
    u = b / L
    uc = min(1.0, max(-0.3, u))
    v = max(0.0, uc)
    a -= lean * v * v * w                       # 先を外（または内）へ流す
    W = max(ear_half(uc, w, tip), 1e-4)
    s = min(1.0, abs(a) / W)
    cu = cup0 + (cup1 - cup0) * v
    z0 = cu * W * s * s + bend * v * v * L       # ふちが前へ立ち、まんなかがくぼむ
    T = (t0 + (t1 - t0) * v) * np.sqrt(max(0.0, 1 - s ** 4))
    dz = abs(c - z0) - T
    dx = abs(a) - W
    dy = b - L if b > L else (-0.30 * L - b if b < -0.30 * L else -1.0)
    o = np.sqrt(max(dz, 0.0) ** 2 + max(dx, 0.0) ** 2 + max(dy, 0.0) ** 2)
    return (o + min(max(dz, max(dx, dy)), 0.0)) * 0.78


@njit(cache=True)
def _one(x, y, z, sg, t, k, q):
    d = 9.0
    for j in range(t.shape[0]):
        e = _prim(t[j], q[j], x, y, z)
        if sg[j] > 0:
            d = _smin(d, e, k[j])
        else:
            d = -_smin(-d, e, k[j])
    return d


@njit(cache=True, parallel=True)
def _eval(p, sg, t, k, q):
    out = np.empty(p.shape[0])
    for i in prange(p.shape[0]):
        out[i] = _one(p[i, 0], p[i, 1], p[i, 2], sg, t, k, q)
    return out


@njit(cache=True, parallel=True)
def _grid(lo, h, nx, ny, nz, sg, t, k, q):
    D = np.empty((nx, ny, nz), np.float32)
    for i in prange(nx):
        x = lo[0] + h * i
        for j in range(ny):
            y = lo[1] + h * j
            m = 0
            while m < nz:
                d = _one(x, y, lo[2] + h * m, sg, t, k, q)
                D[i, j, m] = min(d, 0.2)
                s = int(d / h * 0.45) if d > 0 else 0       # 表面から遠い所は飛ばして埋める
                for u in range(1, min(s, nz - 1 - m) + 1):
                    D[i, j, m + u] = min(max(d - u * h, h), 0.2)
                m += max(1, s + 1)
    return D


@njit(cache=True, parallel=True)
def _groups(p, t, q, ix, m):
    out = np.full((p.shape[0], m), 9.0, np.float32)
    for i in prange(p.shape[0]):
        for j in range(t.shape[0]):
            if ix[j] >= 0:
                d = _prim(t[j], q[j], p[i, 0], p[i, 1], p[i, 2])
                if d < out[i, ix[j]]:
                    out[i, ix[j]] = d
    return out


class Shape(I.Shape):
    """部品の足し引き。使い方は犬の Shape と同じ"""

    def cat_ear(self, bone, base, R, L, w, cup0, cup1, t0, t1, bend, tip, lean, k=0.02, part='ear'):
        self._push(1, CAT_EAR, k, [*self._xf(bone, base), *self._rot(bone, R).T.ravel(), L, w, cup0, cup1, t0, t1, bend, tip, lean], bone, part)

    def cat_mouth(self, bone, o, th, par, k, part='mouth'):
        self._push(-1, CAT_MOUTH, k, [*self._xf(bone, o), *self._rot(bone, np.eye(3)).T.ravel(), th, *par], bone, part)

    def eval(self, p):
        return _eval(np.asarray(p, np.float64).reshape(-1, 3), *self.pack())

    def grad(self, p, e=0.0012):
        p = np.asarray(p, np.float64).reshape(-1, 3)
        a = self.pack()
        g = np.stack([_eval(p + d, *a) - _eval(p - d, *a) for d in np.eye(3) * e], 1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

    def nearest(self, p, key):
        p = np.asarray(p, np.float64).reshape(-1, 3)
        names = sorted({o[key] for o in self.ops if o[0] > 0})
        ix = np.array([names.index(o[key]) if o[0] > 0 else -1 for o in self.ops], np.int64)
        _, t, _, q = self.pack()
        return names, _groups(p, t, q, ix, len(names))

    def carve(self, p, part):
        p = np.asarray(p, np.float64).reshape(-1, 3)
        _, t, _, q = self.pack()
        ix = np.array([0 if o[0] < 0 and o[5] == part else -1 for o in self.ops], np.int64)
        return _groups(p, t, q, ix, 1)[:, 0]

    def grid(self, lo, hi, h):
        n = np.ceil((np.asarray(hi) - np.asarray(lo)) / h).astype(int) + 1
        return _grid(np.asarray(lo, float), h, n[0], n[1], n[2], *self.pack())
