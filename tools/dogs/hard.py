"""毛ではない部品（鼻・革ひも・金具・ペンダント・舌・目玉）。頂点色のアルファ=つや。"""
import numpy as np
from implicit import F, frame


def basis_from_dir(d, up=(0, 0, 1)):
    return frame(d, up).astype(F)


class Parts:
    def __init__(self):
        self.v, self.n, self.c, self.f, self.b = [], [], [], [], []
        self.k = 0

    def add(self, v, n, c, f, bone):
        self.v.append(np.asarray(v, F)); self.n.append(np.asarray(n, F))
        c = np.asarray(c, F)
        self.c.append(np.broadcast_to(c, (len(v), 4)) if c.ndim == 1 else c)
        self.f.append(np.asarray(f) + self.k); self.b += [bone] * len(v)
        self.k += len(v)

    def arrays(self):
        return np.concatenate(self.v), np.concatenate(self.n), np.concatenate(self.c), np.concatenate(self.f), self.b


def grid_faces(a, b, wrap=False):
    f = []
    for i in range(a - 1):
        for j in range(b if wrap else b - 1):
            p, q = i * b + j, i * b + (j + 1) % b
            r, s = p + b, q + b
            f += [(p, r, q), (q, r, s)]
    return np.array(f)


def normals(v, f):
    n = np.zeros_like(v)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for i in range(3):
        np.add.at(n, f[:, i], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def ellipsoid(c, r, R=None, seg=16, rings=10):
    th = np.linspace(0, np.pi, rings)
    ph = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    T, P = np.meshgrid(th, ph, indexing='ij')
    u = np.stack([np.sin(T) * np.sin(P), np.cos(T), np.sin(T) * np.cos(P)], -1).reshape(-1, 3).astype(F)
    r = np.asarray(r, F)
    v, n = u * r, u / r
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    if R is not None:
        v, n = v @ R.T, n @ R.T
    return v + np.asarray(c, F), n, grid_faces(rings, seg, True)


def lathe(profile, c, axis=(0, 1, 0), seg=16):
    """profile: [(半径, 高さ, 色番号)]。角を立てたい所は同じ点を2回書く。"""
    pr = np.array([(a, b) for a, b, *_ in profile], F)
    ph = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    R = basis_from_dir(axis)
    v = np.stack([np.outer(pr[:, 0], np.sin(ph)), np.repeat(pr[:, 1:2], seg, 1), np.outer(pr[:, 0], np.cos(ph))], -1).reshape(-1, 3)
    f = grid_faces(len(pr), seg, True)[:, ::-1]
    # 断面の接線から法線（重複点は片側の接線を使う）
    t = np.zeros_like(pr)
    for i in range(len(pr)):
        a = pr[i] - pr[i - 1] if i else None
        b = pr[i + 1] - pr[i] if i < len(pr) - 1 else None
        parts = [x / np.linalg.norm(x) for x in (a, b) if x is not None and np.linalg.norm(x) > 1e-6]
        t[i] = np.mean(parts, 0) if parts else (0, 1)
    nr, ny = t[:, 1], -t[:, 0]
    n = np.stack([np.outer(nr, np.sin(ph)), np.repeat(ny[:, None], seg, 1), np.outer(nr, np.cos(ph))], -1).reshape(-1, 3)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    return v.astype(F) @ R.T + np.asarray(c, F), n.astype(F) @ R.T, f, np.repeat([p[2] if len(p) > 2 else 0 for p in profile], seg)


def tube(path, r, seg=8, closed=True):
    P = np.asarray(path, F)
    m = len(P)
    v, n = [], []
    for i in range(m):
        t = P[(i + 1) % m] - P[i - 1] if closed else P[min(i + 1, m - 1)] - P[max(i - 1, 0)]
        t = t / np.linalg.norm(t)
        o = P[i] * np.array([1, 0, 1], F)
        o = o - t * np.dot(o, t)
        o = o / max(np.linalg.norm(o), 1e-6)
        b = np.cross(t, o)
        for k in range(seg):
            a = 2 * np.pi * k / seg
            d = o * np.cos(a) + b * np.sin(a)
            v.append(P[i] + d * r); n.append(d)
    f = []
    for i in range(m if closed else m - 1):
        for k in range(seg):
            p, q = i * seg + k, i * seg + (k + 1) % seg
            r2, s = ((i + 1) % m) * seg + k, ((i + 1) % m) * seg + (k + 1) % seg
            f += [(p, q, r2), (q, s, r2)]
    return np.array(v, F), np.array(n, F), np.array(f)


def torus(c, axis, R, r, seg=14, side=7):
    B = basis_from_dir(axis)
    pts = [(np.sin(a) * R, 0, np.cos(a) * R) for a in np.linspace(0, 2 * np.pi, seg, endpoint=False)]
    v, n, f = tube(pts, r, side)
    return v @ B.T + np.asarray(c, F), n @ B.T, f


def eye_cap(r, seg=24, rings=9):
    """正面を向いた目のふくらみ。uv は 0..1 で中央が瞳の基準。"""
    v, n, uv = [(0, 0, r[2])], [(0, 0, 1)], [(0.5, 0.5)]
    for i in range(1, rings):
        q = min(0.985, (i / (rings - 1)) ** 0.85)
        for k in range(seg):
            a = 2 * np.pi * k / seg
            x, y = np.cos(a) * q, np.sin(a) * q
            z = np.sqrt(1 - q * q)
            v.append((x * r[0], y * r[1], z * r[2]))
            m = np.array([x / r[0], y / r[1], z / r[2]])
            n.append(m / np.linalg.norm(m)); uv.append((0.5 + x / 2, 0.5 + y / 2))
    f = [(0, 1 + k, 1 + (k + 1) % seg) for k in range(seg)]
    for i in range(rings - 2):
        for k in range(seg):
            a, b = 1 + i * seg + k, 1 + i * seg + (k + 1) % seg
            f += [(a, a + seg, b), (b, a + seg, b + seg)]
    return np.array(v, F), np.array(n, F), np.array(uv, F), np.array(f)


PAWN = [(0.0, 0.0), (0.034, 0.0), (0.0345, 0.004), (0.0345, 0.011), (0.0300, 0.016), (0.0300, 0.016), (0.0300, 0.020), (0.0250, 0.026),
        (0.0180, 0.036), (0.0140, 0.048), (0.0120, 0.060), (0.0115, 0.066), (0.0200, 0.068), (0.0205, 0.071), (0.0185, 0.0745), (0.0115, 0.0765),
        (0.0160, 0.081), (0.0190, 0.088), (0.0198, 0.095), (0.0180, 0.103), (0.0125, 0.110), (0.0060, 0.1135), (0.0, 0.1142)]

# 台のふちと、すその細い帯、首の輪を金(1)にしたポーン
PAWN_TRIM = [(0.0, 0.0, 0), (0.0340, 0.0, 1), (0.0352, 0.003, 1), (0.0352, 0.0085, 1), (0.0325, 0.0115, 1), (0.0325, 0.0115, 0), (0.0318, 0.019, 0), (0.0275, 0.0265, 0), (0.0275, 0.0265, 1),
             (0.0280, 0.0280, 1), (0.0265, 0.0300, 1), (0.0265, 0.0300, 0), (0.0200, 0.037, 0), (0.0150, 0.050, 0), (0.0122, 0.0665, 0), (0.0122, 0.0665, 1), (0.0200, 0.0685, 1), (0.0203, 0.0715, 1),
             (0.0125, 0.0745, 1), (0.0125, 0.0745, 0), (0.0165, 0.080, 0), (0.0200, 0.088, 0), (0.0206, 0.095, 0), (0.0185, 0.103, 0), (0.0125, 0.110, 0), (0.0060, 0.1135, 0), (0.0, 0.1142, 0)]

KING = [(0.0, 0.0, 0), (0.0350, 0.0, 1), (0.0355, 0.004, 1), (0.0350, 0.008, 1), (0.0350, 0.008, 0), (0.0335, 0.020, 0), (0.0280, 0.027, 0), (0.0280, 0.027, 1),
        (0.0285, 0.031, 1), (0.0250, 0.034, 1), (0.0250, 0.034, 0), (0.0190, 0.046, 0), (0.0155, 0.062, 0), (0.0150, 0.078, 0), (0.0150, 0.078, 1), (0.0225, 0.080, 1),
        (0.0225, 0.085, 1), (0.0160, 0.087, 1), (0.0160, 0.087, 0), (0.0185, 0.100, 0), (0.0245, 0.118, 0), (0.0255, 0.121, 0), (0.0200, 0.126, 0), (0.0060, 0.131, 0), (0.0, 0.132, 0)]

BISHOP = [(0.0, 0.0, 0), (0.0350, 0.0, 1), (0.0365, 0.002, 1), (0.0365, 0.008, 1), (0.0355, 0.010, 1), (0.0355, 0.010, 0), (0.0350, 0.018, 0), (0.0300, 0.025, 0), (0.0270, 0.028, 0), (0.0270, 0.028, 1),
          (0.0282, 0.030, 1), (0.0265, 0.033, 1), (0.0265, 0.033, 0), (0.0215, 0.041, 0), (0.0185, 0.052, 0), (0.0172, 0.066, 0), (0.0172, 0.066, 1), (0.0265, 0.068, 1), (0.0272, 0.0705, 1), (0.0265, 0.073, 1),
          (0.0180, 0.075, 1), (0.0180, 0.075, 0), (0.0235, 0.080, 0), (0.0268, 0.089, 0), (0.0265, 0.098, 0), (0.0225, 0.107, 0), (0.0150, 0.1135, 0), (0.0070, 0.1165, 0), (0.0, 0.117, 0)]

QUEEN = [(0.0, 0.0), (0.0335, 0.0), (0.0352, 0.003), (0.0352, 0.009), (0.0335, 0.012), (0.0318, 0.013), (0.0325, 0.017), (0.0300, 0.023), (0.0255, 0.027), (0.0270, 0.030), (0.0262, 0.034), (0.0225, 0.037),
         (0.0185, 0.046), (0.0155, 0.060), (0.0145, 0.074), (0.0150, 0.079), (0.0215, 0.081), (0.0222, 0.084), (0.0215, 0.087), (0.0150, 0.089), (0.0165, 0.092), (0.0190, 0.094), (0.0165, 0.097), (0.0140, 0.099), (0.0170, 0.110), (0.0205, 0.118)]

ROOK = [(0.0, 0.0, 0), (0.0335, 0.0, 1), (0.0350, 0.002, 1), (0.0350, 0.007, 1), (0.0350, 0.007, 0), (0.0345, 0.014, 0), (0.0290, 0.020, 0), (0.0270, 0.026, 0), (0.0270, 0.026, 1),
        (0.0285, 0.028, 1), (0.0270, 0.031, 1), (0.0270, 0.031, 0), (0.0215, 0.040, 0), (0.0180, 0.052, 0), (0.0165, 0.066, 0), (0.0165, 0.066, 1), (0.0235, 0.068, 1), (0.0235, 0.072, 1),
        (0.0165, 0.074, 1), (0.0165, 0.074, 0), (0.0180, 0.080, 0), (0.0262, 0.086, 0), (0.0262, 0.092, 0), (0.0262, 0.092, 0), (0.0, 0.092, 0)]
