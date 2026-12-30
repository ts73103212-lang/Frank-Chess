"""距離関数で形を作る部品。骨に付いているので、どんな姿勢でも同じ造形を作り直せる。

座標は glTF と同じ右手系: +Y が上、+Z が正面、+X が「本人の左」。
"""
from __future__ import annotations
import numpy as np
from numba import njit, prange

F = np.float32
ELL, CONE, EAR, MOUTH, CAPS = 0, 1, 2, 3, 4
NP = 44


def norm(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-9)


def frame(y, z=(0, 0, 1)):
    """y軸が y を向き、z軸ができるだけ z を向く回転。"""
    y = norm(y)
    z = np.asarray(z, float)
    z = z - y * np.dot(z, y)
    if np.linalg.norm(z) < 1e-5:
        z = np.array([1.0, 0, 0]) - y * y[0]
    z = norm(z)
    return np.stack([np.cross(y, z), y, z], 1)


def rx(d):
    a = np.radians(d); c, s = np.cos(a), np.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def ry(d):
    a = np.radians(d); c, s = np.cos(a), np.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rz(d):
    a = np.radians(d); c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


class Shape:
    """部品の足し引き。M は骨ごとの「作図の姿勢 → 今の姿勢」の (R, t)。"""

    def __init__(self, M=None):
        self.M = M or {}
        self.ops = []  # (sign, type, k, params, bone, part)

    def _xf(self, bone, p):
        if bone not in self.M:
            return np.asarray(p, float)
        R, t = self.M[bone]
        return R @ np.asarray(p, float) + t

    def _rot(self, bone, R):
        return R if bone not in self.M else self.M[bone][0] @ R

    def _push(self, sign, typ, k, par, bone, part):
        q = np.zeros(NP)
        q[:len(par)] = par
        self.ops.append((sign, typ, float(k), q, bone, part))

    def ell(self, bone, c, r, k=0.02, R=None, part='body', sign=1):
        R = np.eye(3) if R is None else R
        self._push(sign, ELL, k, [*self._xf(bone, c), *self._rot(bone, R).T.ravel(), *r], bone, part)

    def cone(self, bone, a, b, r1, r2, k=0.02, flat=1.0, up=(0, 0, 1), part='body', sign=1, bone_b=None):
        """2つの球をつないだ形。両端を別々の骨に付けられる。"""
        A, B = self._xf(bone, a), self._xf(bone_b or bone, b)
        u = self._rot(bone, np.eye(3)) @ np.asarray(up, float)
        R = frame(B - A, u)
        self._push(sign, CONE, k, [*A, *R.T.ravel(), np.linalg.norm(B - A), r1, r2, flat], bone, part)

    def ear(self, bone, base, R, L, w, cup0, cup1, t0, t1, bend, k=0.02, part='ear', grow=0.0, wide=0.36, root=0.05, lens=0.0, fold=(), point=0.0, nip=0.0):
        self._push(1, EAR, k, [*self._xf(bone, base), *self._rot(bone, R).T.ravel(), L, w, cup0, cup1, t0, t1, bend, grow, wide, root, lens, *(fold[:5] or (0,) * 5), point, *fold[5:]], bone, part)
        self.ops[-1][3][43] = nip

    def mouth(self, bone, o, th, par, k, part='mouth'):
        """口の切れこみ。o は作図座標の原点(頭の中心)。"""
        self._push(-1, MOUTH, k, [*self._xf(bone, o), *self._rot(bone, np.eye(3)).T.ravel(), th, *par], bone, part)

    # -------------------------------------------------------------- 評価
    def pack(self):
        n = len(self.ops)
        return (np.array([o[0] for o in self.ops], np.int64), np.array([o[1] for o in self.ops], np.int64),
                np.array([o[2] for o in self.ops]), np.array([o[3] for o in self.ops]).reshape(n, NP))

    def eval(self, p):
        p = np.asarray(p, np.float64).reshape(-1, 3)
        return _eval(p, *self.pack())

    def grad(self, p, e=0.0015):
        p = np.asarray(p, np.float64).reshape(-1, 3)
        a = self.pack()
        g = np.stack([_eval(p + d, *a) - _eval(p - d, *a) for d in np.eye(3) * e], 1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

    def snap(self, v, iters=4, amount=1.0):
        v = np.asarray(v, np.float64)
        for _ in range(iters):
            v = v - self.grad(v) * (self.eval(v) * amount)[:, None]
        return v

    def nearest(self, p, key):
        """足した部品のうち、いちばん近いものの bone(4) / part(5) と、名前ごとの距離。"""
        p = np.asarray(p, np.float64).reshape(-1, 3)
        names = sorted({o[key] for o in self.ops if o[0] > 0})
        ix = np.array([names.index(o[key]) if o[0] > 0 else -1 for o in self.ops], np.int64)
        _, t, _, q = self.pack()
        return names, _groups(p, t, q, ix, len(names))

    def carve(self, p, part):
        """引いた部品(口・目のくぼみ)までの距離。切り口の上では 0"""
        p = np.asarray(p, np.float64).reshape(-1, 3)
        _, t, _, q = self.pack()
        ix = np.array([0 if o[0] < 0 and o[5] == part else -1 for o in self.ops], np.int64)
        return _groups(p, t, q, ix, 1)[:, 0]

    def grid(self, lo, hi, h):
        n = np.ceil((np.asarray(hi) - np.asarray(lo)) / h).astype(int) + 1
        D = _grid(np.asarray(lo, float), h, n[0], n[1], n[2], *self.pack())
        return D


@njit(cache=True, inline='always')
def _smin(a, b, k):
    if k <= 0:
        return min(a, b)
    h = 0.5 + 0.5 * (b - a) / k
    h = min(1.0, max(0.0, h))
    return b + (a - b) * h - k * h * (1 - h)


@njit(cache=True)
def ear_width(u, w, u0=0.36, root=0.05, point=0.0):
    """耳の輪郭。u=0 が根もと、1 が先。u0 はいちばん広い所、root は根もとで細くなる割合、point は先のとがり具合。戻り値は片側の幅。"""
    if u <= u0:
        d = (u0 - u) / u0
        low = max(0.0, 0.08 - u) / 0.22      # 付け根の下は丸く閉じて、頬へつなぐ
        return w * (1 - root * d * d) * np.sqrt(max(0.05, 1 - low * low))
    if u >= 1.0:
        return 0.0
    return w * (1 - ((u - u0) / (1 - u0)) ** (2.15 - 0.95 * point)) ** (0.70 + 0.15 * point)


@njit(cache=True)
def _ear(q, a, b, c):
    """まっすぐな耳までの距離。a=幅, b=付け根から先へ, c=内側へ"""
    L, w, cup0, cup1, t0, t1, bend, grow = q[12], q[13], q[14], q[15], q[16], q[17], q[18], q[19]
    u = b / L
    uc = min(1.0, max(-0.4, u))
    W = max(ear_width(uc, w, q[20], q[21], q[28]), 1e-4) + grow
    if a * q[27] < 0:   # 折れ耳: 垂れた先の、頭の側のふちを引っこめて、耳の口を正面へ開く
        h = (np.sin(q[25]) * a + np.cos(q[25]) * (b - q[24] * L)) / q[26]       # 折り目から先へ。丸みの半径を 1 とする
        h = min(1.0, max(0.0, (h - 1.0) / max(q[23] - 1.0, 0.1)))
        W *= 1 - abs(q[27]) * h * h * (3 - 2 * h)
    if q[43] > 0 and a * q[27] < 0:     # 折れ耳: 折り目の、頭の側の角を丸く落とす
        h = (np.sin(q[25]) * a + np.cos(q[25]) * (b - q[24] * L)) / (0.34 * w)
        W *= 1 - q[43] * np.exp(-h * h)
    s = min(1.0, abs(a) / W)
    cu = cup0 + (cup1 - cup0) * min(1.0, max(0.0, uc))
    z0 = cu * W * s * s + bend * uc * uc * L
    T = (t0 + (t1 - t0) * min(1.0, max(0.0, uc))) * np.sqrt(max(0.0, 1 - s ** 4)) + grow
    dz = abs(c - z0) - T
    if q[22] > 0:       # 先をレンズのように薄く丸める。大きく曲げた耳は、板の面に垂直な厚みで測る
        e = max(0.0, uc - 1 + q[22]) / q[22]
        T = (T - grow) * np.sqrt(max(0.20, 1 - e * e)) + grow
        dz = abs(c - z0) / np.sqrt(1 + (2 * bend * max(0.0, uc)) ** 2) - T
    dx = abs(a) - W
    dy = b - L if b > L else (-0.12 * L - b if b < -0.12 * L else -1.0)
    o = np.sqrt(max(dz, 0) ** 2 + max(dx, 0) ** 2 + max(dy, 0) ** 2)
    i = min(max(dz, dx, dy), 0.0)
    return (o + i) * 0.80


@njit(cache=True)
def _unfold(q, a, b, c):
    """折れ耳: 点を、折る前のまっすぐな耳の座標へ戻す。根もとの面・折り目の丸み・垂れた先の3つのうち、いちばん近いもの。
    戻り値は (距離, 幅, 付け根から先へ, 内側へ, 折れた角度)"""
    ang, at, r = q[23], q[24] * q[12], q[26]
    b += q[29] * a * a / q[13]          # 折り目を山なりにする（ふちほど付け根の側へ下げる）
    cs, sn = np.cos(q[25]), np.sin(q[25])
    y = b - at
    e, f = cs * a - sn * y, sn * a + cs * y         # 折り目にそって / 折り目から先へ
    ang += q[31] * min(1.2, max(-1.2, e / q[13]))   # 折る角度を、内と外で変える
    lean = q[30]                                    # 垂れた先を、横へかたむける
    A = a - lean * max(0.0, y)
    best = (_ear(q, A, b, c), A, b, c, 0.0) if f <= 0 else (9.0, A, b, c, 0.0)
    th = np.arctan2(f, r - c)
    if 0 <= th <= ang:
        s, n = r * th, r - np.sqrt(f * f + (r - c) ** 2)
        A, B = cs * e + sn * s, at - sn * e + cs * s
        A -= lean * max(0.0, B - at)
        d = _ear(q, A, B, n)
        if d < best[0]:
            best = (d, A, B, n, th)
    ca, sa = np.cos(ang), np.sin(ang)
    y1, z1 = f - r * sa, c - r + r * ca
    s, n = y1 * ca + z1 * sa, z1 * ca - y1 * sa
    if s >= 0:
        s += r * ang
        A, B = cs * e + sn * s, at - sn * e + cs * s
        A -= lean * max(0.0, B - at)
        d = _ear(q, A, B, n)
        if d < best[0]:
            best = (d, A, B, n, ang)
    return best


@njit(cache=True)
def unfold(q, p):
    """耳の座標 p を、折る前の座標と、折れた角度(rad)に直す"""
    out, th = np.empty_like(p), np.empty(len(p))
    for i in range(len(p)):
        _, out[i, 0], out[i, 1], out[i, 2], th[i] = _unfold(q, p[i, 0], p[i, 1], p[i, 2])
    return out, th


@njit(cache=True)
def _prim(t, q, x, y, z):
    x -= q[0]; y -= q[1]; z -= q[2]
    a = q[3] * x + q[4] * y + q[5] * z
    b = q[6] * x + q[7] * y + q[8] * z
    c = q[9] * x + q[10] * y + q[11] * z
    if t == 0:  # 楕円体
        r0, r1, r2 = q[12], q[13], q[14]
        k0 = np.sqrt((a / r0) ** 2 + (b / r1) ** 2 + (c / r2) ** 2)
        k1 = np.sqrt((a / (r0 * r0)) ** 2 + (b / (r1 * r1)) ** 2 + (c / (r2 * r2)) ** 2)
        if k1 < 1e-6:
            return -min(r0, r1, r2)
        return k0 * (k0 - 1.0) / k1
    if t == 1:  # 丸い円すい
        h, r1, r2, fl = q[12], q[13], q[14], q[15]
        c = c / fl
        qx = np.sqrt(a * a + c * c)
        bb = (r1 - r2) / max(h, 1e-6)
        aa = np.sqrt(max(1e-6, 1 - bb * bb))
        k = -bb * qx + aa * b
        if k < 0:
            d = np.sqrt(qx * qx + b * b) - r1
        elif k > aa * h:
            d = np.sqrt(qx * qx + (b - h) ** 2) - r2
        else:
            d = qx * aa + b * bb - r1
        return d * (0.5 + 0.5 * fl) if fl < 1 else d
    if t == 2:  # 耳
        return _unfold(q, a, b, c)[0] if q[23] > 0 else _ear(q, a, b, c)
    if t == 3:  # 口: 上くちびるの面と、あごごと回した面のあいだ
        th = q[12]
        hy, hz = q[13], q[14]            # あごの軸
        ax, cz, az = q[15], q[16], q[17]  # 口の広がり(だ円)
        y0, y1, z0, z1 = q[18], q[19], q[20], q[21]
        wave, curl, dip = q[22], q[23], q[24]
        bow = q[25]
        f = _lip(a, c, y0, y1, z0, z1, wave, curl, ax, dip, bow)
        cs, sn = np.cos(-th), np.sin(-th)
        yy, zz = b - hy, c - hz
        yr = yy * cs - zz * sn + hy
        zr = yy * sn + zz * cs + hz
        g = _lip(a, zr, y0, y1, z0, z1, wave, curl, ax, dip, bow)
        up = b - f
        lo = g - yr
        if q[27] > 0:       # 弧の口（lip.arc）。q[25] は bow
            f, sl = _arc(a, c, q[26], q[27], q[28], q[29], q[30], q[31], q[32])
            g, s2 = _arc(a, zr, q[26], q[27], q[28], q[29], q[30], q[31], q[32])
            up, lo = (b - f) * sl, (g - yr) * s2
        e = np.sqrt((a / ax) ** 2 + ((c - cz) / az) ** 2)
        side = (e - 1.0) * min(ax, az) * 0.8
        k = 0.012
        d = -_smin(-up, -lo, k)
        return -_smin(-d, -side, 0.016)
    return 1.0


@njit(cache=True)
def _lip(x, z, y0, y1, z0, z1, wave, curl, ax, dip, bow):
    """閉じたときのくちびるの線の高さ。奥(z0)で y0、手前(z1)で y1。"""
    t = min(1.0, max(0.0, (z - z0) / (z1 - z0)))
    t = 1 - (1 - t) ** bow if bow > 0 else t * t * (3 - 2 * t)
    s = min(1.3, abs(x) / ax)
    return y0 + (y1 - y0) * t + curl * s * s - wave * np.sin(min(1.0, abs(x) / (ax * dip)) * np.pi) * t


@njit(cache=True)
def _arc(x, z, low, rise, p, cup, w, zc, end):
    """横から見ても正面から見ても下へふくらむ、弧の口の線。口の奥の点 zc のまわりの角度で高さが決まる(正面が 0、口角が end)。
    返すのは高さと、高さの差を線からの距離に直す倍率"""
    r = max(np.sqrt(x * x + (z - zc) ** 2), 0.02)
    s = np.arctan2(abs(x), z - zc) / end
    k = 1.0 if s < 1.02 else 0.0
    s = min(1.02, s)
    c = cup * np.exp(-(s / w) ** 2)
    g = (rise * p * s ** (p - 1) - 2 * s / (w * w) * c) / (end * r) * k
    return low + rise * s ** p + c, 1.0 / np.sqrt(1.0 + g * g)


def arc(x, z, q):
    """_arc を、点の並びに。q: 設計書の lip.arc"""
    x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float))
    a = np.array([_arc(float(i), float(j), *map(float, q[:6]), float(np.radians(q[6]))) for i, j in zip(x.ravel(), z.ravel())]).reshape(*x.shape, 2)
    return a[..., 0], a[..., 1]


@njit(cache=True, parallel=True)
def _eval(p, sg, t, k, q):
    n = p.shape[0]
    out = np.empty(n)
    for i in prange(n):
        out[i] = _one(p[i, 0], p[i, 1], p[i, 2], sg, t, k, q)
    return out


@njit(cache=True)
def _one(x, y, z, sg, t, k, q):
    d = 1.0
    for j in range(t.shape[0]):
        e = _prim(t[j], q[j], x, y, z)
        if sg[j] > 0:
            d = _smin(d, e, k[j])
        else:
            d = -_smin(-d, e, k[j])
    return d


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
                # 表面から遠い所は飛ばして埋める
                s = int(d / h * 0.45) if d > 0 else 0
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


def polygonize(shape, lo, hi, h):
    from skimage.measure import marching_cubes
    D = shape.grid(lo, hi, h)
    v, f, _, _ = marching_cubes(D, 0.0, spacing=(h, h, h))
    v = v + np.asarray(lo)
    f = f.astype(np.int64)
    c = v[f[::97]].mean(1)
    n = np.cross(v[f[::97, 1]] - v[f[::97, 0]], v[f[::97, 2]] - v[f[::97, 0]])
    if np.sum(n * shape.grad(c)) < 0:
        f = f[:, ::-1]
    return v, f
