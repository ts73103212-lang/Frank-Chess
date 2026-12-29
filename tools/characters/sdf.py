"""距離関数(SDF)の部品と、なめらかに溶け合わせるための格子。

座標は glTF と同じ右手系: +Y が上、+Z が正面、+X が「本人の左」。
"""
from __future__ import annotations
import numpy as np

F = np.float32


def rot(ax=0.0, ay=0.0, az=0.0):
    """XYZ の順に回す回転行列（度）。"""
    ax, ay, az = np.radians([ax, ay, az])
    cx, sx, cy, sy, cz, sz = np.cos(ax), np.sin(ax), np.cos(ay), np.sin(ay), np.cos(az), np.sin(az)
    rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return (rz @ ry @ rx).astype(F)


def basis_from_dir(d, up=(0, 0, 1)):
    """y軸が d を向く回転。z軸はできるだけ up 側。"""
    y = np.asarray(d, F)
    y = y / np.linalg.norm(y)
    z = np.asarray(up, F) - y * np.dot(up, y)
    if np.linalg.norm(z) < 1e-4:
        z = np.array([1, 0, 0], F) - y * y[0]
    z = z / np.linalg.norm(z)
    x = np.cross(y, z)
    return np.stack([x, y, z], 1).astype(F)


class Prim:
    """center/half は影響範囲（外接箱）。bone は骨、part は色分けに使う部位名。"""

    center: np.ndarray
    half: np.ndarray

    def __init__(self, bone='', part=''):
        self.bone = bone
        self.part = part

    def d(self, p):  # p: (...,3)
        raise NotImplementedError


class Ellipsoid(Prim):
    def __init__(self, c, r, R=None, **kw):
        super().__init__(**kw)
        self.c = np.asarray(c, F)
        self.r = np.asarray(r, F)
        self.R = None if R is None else np.asarray(R, F)
        self.center = self.c
        self.half = np.full(3, float(np.max(self.r)), F) if R is not None else self.r

    def local(self, p):
        q = p - self.c
        return q if self.R is None else q @ self.R

    def d(self, p):
        q = self.local(p)
        k0 = np.sqrt(np.sum((q / self.r) ** 2, -1))
        k1 = np.sqrt(np.sum((q / (self.r * self.r)) ** 2, -1))
        return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


class RoundCone(Prim):
    """2つの球をつないだ形。flat で薄くつぶせる（耳や房）。"""

    def __init__(self, a, b, r1, r2, flat=1.0, up=(0, 0, 1), **kw):
        super().__init__(**kw)
        self.a = np.asarray(a, F)
        self.b = np.asarray(b, F)
        self.r1, self.r2 = float(r1), float(r2)
        self.flat = float(flat)
        self.L = float(np.linalg.norm(self.b - self.a))
        self.R = basis_from_dir(self.b - self.a, up)
        m = max(r1, r2)
        self.center = (self.a + self.b) / 2
        self.half = np.abs(self.b - self.a) / 2 + m

    def local(self, p):
        """x=幅, y=長さ方向(0..L), z=厚み"""
        return (p - self.a) @ self.R

    def d(self, p):
        q = self.local(p)
        if self.flat != 1.0:
            q = q * np.array([1, 1, 1 / self.flat], F)
        h, r1, r2 = self.L, self.r1, self.r2
        qx = np.sqrt(q[..., 0] ** 2 + q[..., 2] ** 2)
        qy = q[..., 1]
        b = (r1 - r2) / h
        a = np.sqrt(max(1e-6, 1 - b * b))
        k = -b * qx + a * qy
        out = qx * a + qy * b - r1
        out = np.where(k < 0, np.sqrt(qx * qx + qy * qy) - r1, out)
        out = np.where(k > a * h, np.sqrt(qx * qx + (qy - h) ** 2) - r2, out)
        if self.flat != 1.0:
            # つぶした方向の距離を過大評価しない
            out = out * (0.5 + 0.5 * self.flat)
        return out


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


class Shape:
    """部品を順に足し引きする。格子でもばらの点でも同じ結果になる。"""

    def __init__(self):
        self.ops: list[tuple[str, Prim, float]] = []

    def add(self, prim, k=0.02):
        self.ops.append(('+', prim, k))
        return prim

    def sub(self, prim, k=0.01):
        self.ops.append(('-', prim, k))
        return prim

    def bounds(self, pad=0.03):
        lo = np.min([o[1].center - o[1].half for o in self.ops if o[0] == '+'], 0) - pad
        hi = np.max([o[1].center + o[1].half for o in self.ops if o[0] == '+'], 0) + pad
        return lo, hi

    def eval(self, p):
        d = np.full(p.shape[:-1], 1.0, F)
        for op, pr, k in self.ops:
            e = pr.d(p)
            d = smin(d, e, k) if op == '+' else smax(d, -e, k)
        return d.astype(F)

    def grid(self, h=0.006):
        lo, hi = self.bounds()
        n = np.ceil((hi - lo) / h).astype(int) + 1
        ax = [lo[i] + h * np.arange(n[i], dtype=F) for i in range(3)]
        D = np.full(tuple(n), 0.12, F)
        for op, pr, k in self.ops:
            m = pr.half + 0.06 + k
            s = []
            for i in range(3):
                a = max(0, int(np.floor((pr.center[i] - m[i] - lo[i]) / h)))
                b = min(n[i], int(np.ceil((pr.center[i] + m[i] - lo[i]) / h)) + 1)
                s.append(slice(a, max(a + 1, b)))
            g = np.stack(np.meshgrid(ax[0][s[0]], ax[1][s[1]], ax[2][s[2]], indexing='ij'), -1)
            e = np.minimum(pr.d(g), 0.12)
            sub = D[tuple(s)]
            D[tuple(s)] = smin(sub, e, k) if op == '+' else smax(sub, -e, k)
        return D, lo.astype(F), h


def sample_grid(D, lo, h, p):
    from scipy.ndimage import map_coordinates
    q = ((p - lo) / h).T
    return map_coordinates(D, q, order=1, mode='nearest')


def grad_grid(D, lo, h, p, e=None):
    e = e or h
    g = np.empty_like(p)
    for i in range(3):
        o = np.zeros(3, F)
        o[i] = e
        g[:, i] = sample_grid(D, lo, h, p + o) - sample_grid(D, lo, h, p - o)
    n = np.linalg.norm(g, axis=1, keepdims=True)
    return g / np.maximum(n, 1e-9)
