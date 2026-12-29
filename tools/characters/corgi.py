"""コーギー兄弟の造形と塗り。1.0 = 頭のてっぺんまでの高さ。

絵の基準: assets の 00-Frank.png / 01-Daniele.png。
フランクの白い耳先は「本人の右耳」= -X 側。左右反転で作らないこと。
"""
from __future__ import annotations
import numpy as np
from sdf import Shape, Ellipsoid, RoundCone, F, rot, basis_from_dir
from noise import strands, noise3, fbm3


def srgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], F)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t[..., None]


HC = np.array([0, 0.822, 0.02], F)  # 頭の中心
HS = 1.12  # 頭の大きさ（スマホでも表情が読めるよう、絵より少しだけ大きく）


def hp(x, y, z):
    return HC + np.array([x, y, z], F) * HS


def hr(*r):
    return tuple(np.array(r, F) * HS)

BONES = [
    # name, parent, head position
    ('root', None, (0, 0, 0)),
    ('hips', 'root', (0, 0.285, 0.0)),
    ('spine', 'hips', (0, 0.395, 0.0)),
    ('chest', 'spine', (0, 0.515, 0.0)),
    ('neck', 'chest', (0, 0.625, 0.0)),
    ('head', 'neck', (0, 0.700, 0.0)),
    ('jaw', 'head', tuple(hp(0, -0.070, 0.055))),
    ('tongue', 'jaw', tuple(hp(0, -0.083, 0.110))),
    ('ear1_L', 'head', tuple(hp(0.105, 0.100, -0.020))),
    ('ear2_L', 'ear1_L', tuple(hp(0.158, 0.215, -0.024))),
    ('ear1_R', 'head', tuple(hp(-0.105, 0.100, -0.020))),
    ('ear2_R', 'ear1_R', tuple(hp(-0.158, 0.215, -0.024))),
    ('arm1_L', 'chest', (0.128, 0.550, 0.0)),
    ('arm2_L', 'arm1_L', (0.252, 0.480, 0.008)),
    ('hand_L', 'arm2_L', (0.350, 0.396, 0.028)),
    ('arm1_R', 'chest', (-0.128, 0.550, 0.0)),
    ('arm2_R', 'arm1_R', (-0.252, 0.480, 0.008)),
    ('hand_R', 'arm2_R', (-0.350, 0.396, 0.028)),
    ('leg_L', 'hips', (0.112, 0.205, 0.0)),
    ('foot_L', 'root', (0.132, 0.055, 0.0)),
    ('leg_R', 'hips', (-0.112, 0.205, 0.0)),
    ('foot_R', 'root', (-0.132, 0.055, 0.0)),
    ('tail1', 'hips', (0, 0.262, -0.165)),
    ('tail2', 'tail1', (0, 0.318, -0.272)),
    ('tail3', 'tail2', (0, 0.445, -0.300)),
    ('pendant', 'chest', (0, 0.560, 0.172)),
]
BONE_POS = {n: np.array(p, F) for n, _, p in BONES}


def march(shape, o, d, t0=0.5, steps=60):
    """外側から内側へ向かって表面を探す。o + d*t が表面。"""
    o = np.asarray(o, F)
    d = np.asarray(d, F)
    d = d / np.linalg.norm(d)
    t = t0
    for _ in range(steps):
        s = float(shape.eval((o + d * t)[None])[0])
        t -= s * 0.8
        if abs(s) < 1e-4:
            break
    return o + d * t, d


def normal(shape, p, e=0.004):
    g = np.array([shape.eval((p + np.eye(3, dtype=F)[i] * e)[None])[0] -
                  shape.eval((p - np.eye(3, dtype=F)[i] * e)[None])[0] for i in range(3)], F)
    return g / np.linalg.norm(g)


class Corgi:
    def __init__(self, spec):
        self.spec = spec
        self.ear_frames = {}
        self.hand_frames = {}
        self.fur = Shape()
        self.jaw = Shape()
        self._build()

    # ------------------------------------------------------------ 造形
    def _build(self):
        S, sp = self.fur, self.spec
        g = sp.get('girth', 1.0)
        # 胴: 肩はなで肩、お腹と腰はまるく
        S.add(Ellipsoid((0, 0.292, 0.004), (0.216 * g, 0.182, 0.194 * g), bone='hips', part='body'), 0)
        S.add(Ellipsoid((0, 0.408, 0.008), (0.190 * g, 0.160, 0.170 * g), bone='spine', part='body'), 0.07)
        S.add(Ellipsoid((0, 0.512, 0.008), (0.160 * g, 0.130, 0.148 * g), bone='chest', part='body'), 0.07)
        S.add(Ellipsoid((0, 0.622, 0.006), (0.146, 0.092, 0.136), bone='neck', part='body'), 0.06)
        # 脚
        for s, n in ((1, 'L'), (-1, 'R')):
            S.add(Ellipsoid((s * 0.120, 0.186, 0.012), (0.102 * g, 0.108, 0.116 * g), bone=f'leg_{n}', part='leg'), 0.05)
            S.add(RoundCone((s * 0.128, 0.140, 0.0), (s * 0.133, 0.062, 0.0), 0.074, 0.063, bone=f'foot_{n}', part='leg'), 0.04)
            S.add(Ellipsoid((s * 0.136, 0.046, 0.042), (0.077, 0.052, 0.102), bone=f'foot_{n}', part='foot'), 0.03)
            for dx in (-0.046, -0.0160, 0.0160, 0.046):
                z = 0.124 - abs(dx) * 0.42
                S.add(Ellipsoid((s * 0.136 + dx, 0.035, z), (0.0225, 0.029, 0.031), bone=f'foot_{n}', part='foot'), 0.008)
        # 腕
        for s, n in ((1, 'L'), (-1, 'R')):
            sh, el, wr = (BONE_POS[f'{b}_{n}'] for b in ('arm1', 'arm2', 'hand'))
            S.add(RoundCone(sh, el, 0.064, 0.055, bone=f'arm1_{n}', part='arm'), 0.045)
            S.add(RoundCone(el, wr, 0.055, 0.049, bone=f'arm2_{n}', part='arm'), 0.025)
            # 手: x=指の並ぶ向き, y=指先の向き, z=手のひらの向き（体の内側・下）
            y = (wr - el) / np.linalg.norm(wr - el)
            z = np.array([-s * 0.62, -0.78, -0.05], F)
            z = z - y * np.dot(z, y)
            z /= np.linalg.norm(z)
            R = np.stack([np.cross(y, z), y, z], 1).astype(F)
            self.hand_frames[n] = (wr, R)
            S.add(Ellipsoid(wr + R @ np.array([0, 0.034, 0.002], F), (0.056, 0.055, 0.050), R, bone=f'hand_{n}', part='hand'), 0.02)
            for a in (-34, 0, 34):
                dx, dy = np.sin(np.radians(a)) * 0.042, 0.052 + np.cos(np.radians(a)) * 0.026
                S.add(Ellipsoid(wr + R @ np.array([dx, dy, 0.004], F), (0.0215, 0.027, 0.0235), R, bone=f'hand_{n}', part='hand'), 0.007)
        # 頭: まるい頭蓋に、ふっくらした頬
        S.add(Ellipsoid(hp(0, 0.012, -0.012), hr(0.184, 0.152, 0.164), bone='head', part='head'), 0.045)
        S.add(Ellipsoid(hp(0, 0.052, 0.050), hr(0.146, 0.092, 0.098), bone='head', part='head'), 0.05)
        for s in (1, -1):
            S.add(Ellipsoid(hp(s * 0.100, -0.050, 0.022), hr(0.108, 0.092, 0.108), bone='head', part='head'), 0.05)
        S.add(Ellipsoid(hp(0, -0.088, 0.0), hr(0.156, 0.076, 0.130), bone='head', part='head'), 0.05)
        # 鼻づら
        ml = sp.get('muzzle', 1.0)
        S.add(RoundCone(hp(0, -0.034, 0.090), hp(0, -0.024, 0.090 + 0.112 * ml), 0.082 * HS, 0.050 * HS, bone='head', part='muzzle'), 0.045)
        S.add(RoundCone(hp(0, 0.046, 0.120), hp(0, 0.004, 0.090 + 0.120 * ml), 0.044 * HS, 0.028 * HS, bone='head', part='muzzle'), 0.04)
        for s in (1, -1):
            S.add(Ellipsoid(hp(s * 0.031, -0.045, 0.083 + 0.114 * ml), hr(0.043, 0.036, 0.046), bone='head', part='muzzle'), 0.02)
        self._ears(S)
        # しっぽ
        T = [(0, 0.262, -0.150), (0, 0.288, -0.235), (0, 0.358, -0.298), (0, 0.446, -0.302), (0, 0.512, -0.250)]
        R = [0.044, 0.064, 0.076, 0.068, 0.030]
        B = ['tail1', 'tail2', 'tail2', 'tail3']
        for i in range(4):
            S.add(RoundCone(T[i], T[i + 1], R[i], R[i + 1], bone=B[i], part='tail'), 0.03)
        self.smooth_body = Shape()  # 房を足す前の形（位置決め用）
        self.smooth_body.ops = list(S.ops)
        self._tufts(S)
        self._eyes(S)
        self._mouth(S)

    def _ears(self, S):
        """大きくて先の丸い三角。前面はくぼませる。"""
        sp = self.spec
        w = sp.get('ear_width', 1.0) * HS
        for s, n in ((1, 'L'), (-1, 'R')):
            base = hp(s * 0.104, 0.088, -0.020)
            d = np.array([s * sp.get('ear_out', 0.42), 0.90, -0.03], F)
            d /= np.linalg.norm(d)
            face = np.array([s * 0.28, 0.0, 1.0], F)
            L = sp.get('ear_len', 0.262) * HS
            ts = [0.0, 0.34, 0.66, 1.0]
            rs = [0.066, 0.092, 0.080, 0.042]
            pts = [base + d * L * t for t in ts]
            for i in range(3):
                S.add(RoundCone(pts[i], pts[i + 1], rs[i] * w, rs[i + 1] * w, flat=0.42, up=face,
                                bone=f'ear{1 if i == 0 else 2}_{n}', part=f'ear_{n}'), 0.035 if i == 0 else 0.012)
            fr = basis_from_dir(d, face)
            self.ear_frames[n] = (base, fr, L)
            f = fr[:, 2]
            ri = [0.040, 0.066, 0.053, 0.020]
            pi = [base + d * L * 0.10, pts[1], pts[2], base + d * L * 0.95]
            for i in range(3):
                S.sub(RoundCone(pi[i] + f * 0.050, pi[i + 1] + f * 0.047, ri[i] * w, ri[i + 1] * w, flat=0.66, up=face,
                                bone=f'ear1_{n}', part=f'ear_{n}'), 0.016)

    def _tufts(self, S):
        """胸・頬・しっぽの毛束。輪郭に「ふわっ」を作る。"""
        body = self.smooth_body
        rng = np.random.default_rng(7)

        def tuft(p, d, L, r, bone, part, flat=0.62, sink=0.45, k=0.010):
            n = normal(body, p)
            d = np.asarray(d, F)
            d = d / np.linalg.norm(d)
            a = p - n * r * sink
            S.add(RoundCone(a, a + d * L, r, 0.0035, flat=flat, up=n, bone=bone, part=part), k)

        # 胸のふさ: あごの下から段々に。先を少し浮かせて影を作る
        rows = [(0.672, 74, 8, 0.092, 0.042, 'neck'), (0.618, 62, 7, 0.100, 0.042, 'neck'),
                (0.556, 52, 6, 0.102, 0.042, 'chest'), (0.492, 42, 5, 0.100, 0.041, 'chest'),
                (0.425, 32, 4, 0.094, 0.039, 'spine'), (0.356, 20, 3, 0.084, 0.036, 'spine')]
        for y, spread, cnt, L, r, bone in rows:
            for i in range(cnt):
                a = np.radians((i / (cnt - 1) - 0.5) * 2 * spread + rng.uniform(-4, 4))
                p, _ = march(body, (0, y + rng.uniform(-0.010, 0.010), 0), (np.sin(a), 0, np.cos(a)))
                out = np.array([np.sin(a), 0, np.cos(a)], F)
                tuft(p, out * 0.46 + np.array([0, -1, 0]) + rng.uniform(-0.08, 0.08, 3), L * rng.uniform(0.9, 1.12), r, bone, 'body')
        # 首の後ろ〜肩
        for a in (92, 120, 150, 180, -150, -120, -92):
            r = np.radians(a)
            p, _ = march(body, (0, 0.640, 0), (np.sin(r), 0, np.cos(r)))
            tuft(p, (np.sin(r) * 0.50, -1, np.cos(r) * 0.50), 0.092, 0.040, 'neck', 'body')
        # 頬
        for s in (1, -1):
            for y, z, L in ((-0.012, 0.004, 0.050), (-0.046, 0.016, 0.062), (-0.082, 0.026, 0.068), (-0.112, 0.050, 0.062), (-0.122, 0.084, 0.048)):
                p, _ = march(body, hp(0, y, z), (s, -0.10, 0))
                tuft(p, (s * 0.62, -0.80, -0.08), L * HS, 0.030, 'head', 'head', k=0.012)
            for y, z in ((-0.03, -0.05), (-0.085, -0.045)):
                p, _ = march(body, hp(0, y, z), (s, -0.1, -0.35))
                tuft(p, (s * 0.5, -0.85, -0.25), 0.07, 0.032, 'head', 'head', k=0.012)
        # 頭のてっぺん
        for x, L in ((0.0, 0.050), (0.026, 0.042), (-0.028, 0.044)):
            p, _ = march(body, hp(x, 0, 0.02), (0, 1, 0.0))
            tuft(p, (x * 6, 0.70, -0.80), L, 0.021, 'head', 'head')
        # もも
        for s, n in ((1, 'L'), (-1, 'R')):
            p, _ = march(body, (s * 0.12, 0.212, 0), (s, -0.05, 0.12), 0.4)
            tuft(p, (s * 0.42, -1, -0.05), 0.075, 0.036, f'leg_{n}', 'leg')
            p, _ = march(body, (s * 0.10, 0.232, 0), (s, -0.05, -0.75), 0.4)
            tuft(p, (s * 0.32, -1, -0.30), 0.080, 0.038, 'hips', 'body')
        # しっぽ
        tail = [((0, 0.316, -0.272), 'tail2'), ((0, 0.394, -0.304), 'tail2'), ((0, 0.464, -0.292), 'tail3')]
        dirs = [(0, 0.55, -0.85), (0, 0.95, -0.45), (0, 0.95, 0.35)]
        for (c, b), dv in zip(tail, dirs):
            for a in (0, 52, -52, 104, -104):
                ax = np.radians(a)
                o = np.array([np.sin(ax), 0, 0], F) + np.array([0, -0.55, -0.85], F) * np.cos(ax)
                p, _ = march(body, c, o, 0.16)
                tuft(p, np.asarray(dv) * 1.0 + o * 0.50, 0.066, 0.036, b, 'tail', k=0.014)
        # 太い眉（兄）
        if self.spec.get('brow_tufts'):
            for s in (1, -1):
                pts = [(0.036, 0.071), (0.064, 0.091), (0.094, 0.100), (0.118, 0.092)]
                R = (0.0110, 0.0155, 0.0140)
                for (x0, y0), (x1, y1), r in zip(pts[:-1], pts[1:], R):
                    a, _ = march(body, hp(s * x0, y0, 0), (0, 0, 1))
                    b, _ = march(body, hp(s * x1, y1, 0), (s * 0.15, 0, 1))
                    S.add(RoundCone(a + (0, 0, 0.004), b + (0, 0, 0.004), r, r * 0.92, flat=0.8, bone='head', part='brow'), 0.006)
                e, _ = march(body, hp(s * 0.118, 0.092, 0), (s * 0.15, 0, 1))
                S.add(RoundCone(e + (0, 0, 0.003), e + (s * 0.030, -0.018, -0.014), 0.012, 0.003, flat=0.8, bone='head', part='brow'), 0.006)

    def _eyes(self, S):
        """目玉は顔の面からほんの少しだけふくらむ。"""
        sp = self.spec
        self.eyes = {}
        r = np.array(sp.get('eye_r', (0.050, 0.055, 0.030)), F) * HS
        for s, n in ((1, 'L'), (-1, 'R')):
            p, _ = march(self.smooth_body, hp(s * sp.get('eye_x', 0.080), sp.get('eye_y', 0.030), 0.0), (s * 0.12, 0.02, 1))
            nn = normal(self.smooth_body, p, 0.02)
            yaw = np.degrees(np.arctan2(abs(nn[0]), nn[2])) * 0.80
            R = rot(sp.get('eye_pitch', -4), s * yaw, 0)
            c = p - R[:, 2] * r[2] * 0.58
            self.eyes[n] = (c, R, r)
            S.sub(Ellipsoid(c, r * np.array([1.03, 1.03, 1.0], F), R, bone='head', part='socket'), 0.004)

    def _mouth(self, S):
        ml = self.spec.get('muzzle', 1.0)
        z = 0.122 + 0.019 * ml
        self.jaw_z = z
        self.cavity = Ellipsoid(hp(0, -0.079, z), hr(0.062, 0.027, 0.088), bone='head', part='mouth')
        S.sub(self.cavity, 0.006)
        J = self.jaw
        J.add(Ellipsoid(hp(0, -0.089, z - 0.012), hr(0.060, 0.032, 0.086), bone='jaw', part='jaw'), 0)
        J.sub(Ellipsoid(hp(0, -0.060, z - 0.004), hr(0.050, 0.028, 0.076), bone='jaw', part='jaw_in'), 0.005)

    # ------------------------------------------------------------ 重み
    def weights(self, p, jaw=False):
        names = [b[0] for b in BONES]
        W = np.full((len(p), len(names)), 9.0, F)
        if jaw:
            w = np.zeros((len(p), len(names)), F)
            w[:, names.index('jaw')] = 1
            return w
        for op, pr, _ in self.fur.ops:
            if op == '-' or not pr.bone:
                continue
            i = names.index(pr.bone)
            W[:, i] = np.minimum(W[:, i], pr.d(p))
        # 耳は付け根→先へ滑らかに
        for n in 'LR':
            base, R, L = self.ear_frames[n]
            q = (p - base) @ R
            i1, i2 = names.index(f'ear1_{n}'), names.index(f'ear2_{n}')
            d = np.minimum(W[:, i1], W[:, i2])
            t = smooth(0.25, 0.62, q[:, 1] / L)
            W[:, i1] = d - 0.022 * np.log(np.maximum(1e-4, 1 - t))
            W[:, i2] = d - 0.022 * np.log(np.maximum(1e-4, t))
        s = np.full(len(names), 0.018, F)
        for n in ('hips', 'spine', 'chest', 'neck'):
            s[names.index(n)] = 0.022
        dm = W.min(1, keepdims=True)
        w = np.exp(-(W - dm) / s)
        # 腕と胴がたがいの皮を引っぱらないよう、肩の近くだけで混ぜる
        near = np.argmin(W, 1)
        arm_all = [names.index(f'{b}_{n}') for n in 'LR' for b in ('arm1', 'arm2', 'hand')]
        torso = [names.index(b) for b in ('hips', 'spine', 'leg_L', 'leg_R', 'foot_L', 'foot_R', 'tail1', 'tail2', 'neck')]
        is_arm = np.isin(near, arm_all)
        for n in 'LR':
            i1, i2, i3 = (names.index(f'{b}_{n}') for b in ('arm1', 'arm2', 'hand'))
            ds = np.linalg.norm(p - BONE_POS[f'arm1_{n}'], axis=1)
            side = np.sign(p[:, 0]) == (1 if n == 'L' else -1)
            w[~is_arm, i2] = 0
            w[~is_arm, i3] = 0
            w[:, i1] *= np.where(is_arm, 1.0, smooth(0.135, 0.070, ds)) * side
            w[:, i2] *= side
            w[:, i3] *= side
            along = np.clip(((p - BONE_POS[f'arm1_{n}']) @ (BONE_POS[f'arm2_{n}'] - BONE_POS[f'arm1_{n}'])) /
                            np.sum((BONE_POS[f'arm2_{n}'] - BONE_POS[f'arm1_{n}']) ** 2), 0, 1)
            m = is_arm & side
            w[m, names.index('chest')] *= smooth(0.42, 0.0, along)[m]
        for i in torso:
            w[is_arm, i] = 0
        for n in 'LR':  # 頭と手が触れる位置でも混ざらないように
            w[:, names.index(f'hand_{n}')] *= w[:, names.index('head')] < 0.5
        w = np.maximum(w, 0)
        idx = np.argsort(-w, 1)[:, 4:]
        np.put_along_axis(w, idx, 0, 1)
        w[w < 0.02] = 0
        return w / w.sum(1, keepdims=True)

    # ------------------------------------------------------------ 塗り
    def flow(self, p, n, part):
        """毛の流れ。顔は鼻先から放射状、体は下向き、耳と尾は先へ。"""
        f = np.tile(np.array([0, -1, 0], F), (len(p), 1))
        head = np.isin(part, [PART['head'], PART['muzzle'], PART['brow'], PART['jaw']])
        v = p[head] - hp(0, 0.0, 0.225)
        f[head] = v + np.array([0, -0.02, -0.05], F)
        for nme in 'LR':
            m = part == PART[f'ear_{nme}']
            base, R, L = self.ear_frames[nme]
            q = (p[m] - base) @ R
            f[m] = R[:, 1] + R[:, 0] * (q[:, :1] * 2.4)
        m = part == PART['tail']
        f[m] = np.array([0, 0.8, 0.15], F) + np.stack([p[m, 0] * 3, 0 * p[m, 0], -1.0 * (p[m, 1] < 0.36)], 1)
        for s, nme in ((1, 'L'), (-1, 'R')):
            m = np.isin(part, [PART['arm'], PART['hand']]) & (np.sign(p[:, 0]) == s)
            f[m] = np.array([s * 0.45, -0.85, 0.2], F)
        f = f - n * np.sum(f * n, 1, keepdims=True)
        return (f / np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-6)).astype(F)

    def parts(self, p):
        best = np.full(len(p), 9.0, F)
        lab = np.zeros(len(p), np.int32)
        for op, pr, _ in self.fur.ops:
            if op == '-' or pr.part not in PART:
                continue
            d = pr.d(p)
            m = d < best
            best[m] = d[m]
            lab[m] = PART[pr.part]
        return lab

    def white_mask(self, p, n, part, st, st2):
        """白い毛の範囲 0..1。境目は毛筋で細かく乱す。"""
        sp = self.spec
        j = (st - 0.5) * 0.050 + (st2 - 0.5) * 0.020
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        q = (p - HC) / HS
        ax = np.abs(x) / HS
        w = np.zeros(len(p), F)
        e = 0.006
        # 頭
        phi = np.degrees(np.arctan2(q[:, 1], np.maximum(q[:, 2], -0.2)))
        bw = np.interp(phi, [-20, 0, 18, 40, 62, 85, 104, 114], sp['blaze'])
        blaze = smooth(e, -e, ax - bw - j * 0.42) * (bw > 0) * (q[:, 2] > -0.045)
        mz = Ellipsoid(hp(0, -0.046, 0.164), hr(*sp.get('mask_r', (0.110, 0.080, 0.122)))).d(p)
        muzz = smooth(e, -e, mz - j * 0.5)
        x0, y0, x1, y1 = sp['cheek_line']
        yb = y0 + (y1 - y0) * np.clip((ax - x0) / (x1 - x0), -0.4, 1.4)
        back = smooth(0.0, -0.08, q[:, 2])
        yb = yb * (1 - back) - 0.30 * back  # 後頭部は白くしない
        cheek = smooth(e, -e, q[:, 1] - yb - j)
        hw = np.maximum(np.maximum(blaze, muzz), cheek)
        head = np.isin(part, [PART['head'], PART['muzzle'], PART['jaw']])
        w[head] = hw[head]
        # 胴: 正面からの角度で帯を決める
        th = np.degrees(np.abs(np.arctan2(x, z + 0.02)))
        lim = np.interp(y, [0.12, 0.22, 0.32, 0.44, 0.56, 0.64, 0.72, 0.80], sp['bib'])
        bib = smooth(3.0, -3.0, th - lim - j * 420)
        body = part == PART['body']
        w[body] = bib[body]
        leg = part == PART['leg']
        lw = np.maximum(bib, smooth(0.012, -0.012, y - sp.get('sock', 0.150) - j * 1.2 - 0.05 * smooth(60, 20, th)))
        w[leg] = lw[leg]
        w[part == PART['foot']] = 1
        for s, nme in ((1, 'L'), (-1, 'R')):
            m = np.isin(part, [PART['arm'], PART['hand']]) & (np.sign(x) == s)
            el, wr = BONE_POS[f'arm2_{nme}'], BONE_POS[f'hand_{nme}']
            d = (wr - el) / np.linalg.norm(wr - el)
            t = (p - el) @ d / np.linalg.norm(wr - el)
            a = smooth(-0.06, 0.06, t - sp.get('glove', 0.12) - j * 5)
            w[m] = a[m]
        w[part == PART['hand']] = 1
        m = part == PART['tail']
        tip = smooth(-0.012, 0.012, (y + z * 0.35) - sp.get('tail_tip', 0.375) - j * 1.6)
        w[m] = tip[m]
        w[part == PART['brow']] = 1
        return w

    def paint(self, p, n, ao, jaw=False):
        sp = self.spec
        part = np.full(len(p), PART['jaw'], np.int32) if jaw else self.parts(p)
        fl = self.flow(p, n, part)
        st = strands(p, fl, 330.0, 0.070, 16, 3.0)
        st2 = strands(p, fl, 150.0, 0.105, 16, 11.0)
        big = fbm3(p, 9.0, 3, 5.0)
        w = self.white_mask(p, n, part, st, st2) if not jaw else np.ones(len(p), F)
        base = mix(np.tile(sp['fur_dark'], (len(p), 1)), sp['fur_light'], np.clip(0.52 + (st - 0.5) * 0.9 + (st2 - 0.5) * 0.65 + (big - 0.5) * 0.5, 0, 1))
        wh = mix(np.tile(sp['white_dark'], (len(p), 1)), sp['white_light'], np.clip(0.62 + (st - 0.5) * 0.62 + (st2 - 0.5) * 0.50 + (big - 0.5) * 0.3, 0, 1))
        c = mix(base, wh, w)
        q = (p - HC) / HS
        # 耳の内側と、フランクの右耳の白い先
        for nme in 'LR':
            base_p, R, L = self.ear_frames[nme]
            m = part == PART[f'ear_{nme}']
            if not m.any():
                continue
            e = (p[m] - base_p) @ R
            t = e[:, 1] / L
            half = np.interp(t, [0.0, 0.12, 0.36, 0.66, 0.90, 1.02], [0.026, 0.044, 0.060, 0.050, 0.024, 0.0]) * sp.get('ear_width', 1.0) * HS
            front = (n[m] @ R[:, 2])
            js = (st[m] - 0.5) * 0.030 + (st2[m] - 0.5) * 0.02
            inner = smooth(0.006, -0.006, np.abs(e[:, 0]) - half - js) * smooth(-0.05, 0.25, front) * smooth(0.02, 0.09, t)
            col = mix(np.tile(sp['ear_dark'], (m.sum(), 1)), sp['ear_light'],
                      np.clip(0.25 + t * 0.55 + (st[m] - 0.5) * 0.55, 0, 1))
            cc = mix(c[m], col, inner)
            if sp.get('white_tip') == nme:
                tipm = smooth(-0.02, 0.02, t - 0.86 - (st[m] - 0.5) * 0.13 - (st2[m] - 0.5) * 0.10)
                cc = mix(cc, wh[m], tipm)
            c[m] = cc
        # 目のふち
        if not jaw:
            for nme in 'LR':
                ec, R, r = self.eyes[nme]
                e = (p - ec) @ R
                rr = np.sqrt((e[:, 0] / r[0]) ** 2 + (e[:, 1] / r[1]) ** 2)
                de = Ellipsoid(ec, r, R).d(p)  # 目玉の表面からの距離で縁取る（見えている輪郭に沿う）
                wd = 0.0034 + 0.0042 * np.clip(e[:, 1] / r[1] + 0.2, 0, 1)
                lid = np.maximum(smooth(wd + 0.0022, wd, de), smooth(1.03, 0.99, rr)) * (e[:, 2] > -0.02)
                c = mix(c, np.broadcast_to(sp['rim'], c.shape), lid.astype(F))
                shade = smooth(1.60, 1.05, rr) * (e[:, 2] > -0.03) * sp.get('eye_shade', 0.10)
                c = c * (1 - shade[:, None])
            # 額の薄い眉（フランク）
            if sp.get('brow_paint') is not None:
                for s in (1, -1):
                    xx = (q[:, 0] * s - 0.085) / 0.050
                    yy = q[:, 1] - (0.106 - 0.022 * xx * xx + 0.004 * xx)
                    b = smooth(1.05, 0.80, np.abs(xx)) * smooth(0.0085, 0.004, np.abs(yy) - (st - 0.5) * 0.004) * (q[:, 2] > 0.04)
                    c = mix(c, np.broadcast_to(sp['brow_paint'], c.shape), (b * 0.70).astype(F))
            # 口の中と、口角の線
            dcav = self.cavity.d(p)
            c = mix(c, np.broadcast_to(srgb('#6E2A2C'), c.shape), smooth(0.0045, 0.0005, dcav))
            line = np.abs(q[:, 1] - (-0.070 + 5.0 * np.maximum(0, np.abs(q[:, 0]) - 0.050) ** 1.7))
            zone = smooth(0.098, 0.086, np.abs(q[:, 0])) * smooth(0.040, 0.054, np.abs(q[:, 0])) * (q[:, 2] > 0.05)
            c = mix(c, np.broadcast_to(srgb('#4A2A22'), c.shape), (smooth(0.0052, 0.0022, line) * zone * 0.9).astype(F))
            # 鼻の下の溝
            g = smooth(0.0045, 0.0015, np.abs(q[:, 0])) * smooth(-0.066, -0.052, q[:, 1]) * smooth(0.0, -0.012, q[:, 1]) * (q[:, 2] > 0.19)
            c = mix(c, np.broadcast_to(srgb('#B79A8E'), c.shape), (g * 0.8).astype(F))
            # 指の間・肉球
            c = self._toes(p, n, c, part)
        else:
            inner = Ellipsoid(hp(0, -0.060, self.jaw_z - 0.004), hr(0.050, 0.028, 0.076)).d(p)
            m = smooth(0.0035, 0.0005, inner)
            c = mix(c, np.broadcast_to(srgb('#7C3234'), c.shape), m)
            rim = smooth(0.0085, 0.004, np.abs(inner - 0.006)) * (n[:, 1] > 0.15)
            c = mix(c, np.broadcast_to(srgb('#4A2A28'), c.shape), (rim * 0.85).astype(F))
        # 陰（暖色寄りに沈める）
        k = np.clip(ao, 0, 1)
        tint = sp.get('ao_tint', np.array([0.62, 0.42, 0.36], F))
        k = np.maximum(k, w * (0.30 + 0.70 * k))
        c = c * (tint + (1 - tint) * k[:, None])
        return np.clip(c, 0, 1), part

    def _toes(self, p, n, c, part):
        pad = srgb('#5A3B38')
        for s in (1, -1):
            f = (part == PART['foot']) & (np.sign(p[:, 0]) == s)
            u = p[:, 0] - s * 0.136
            for gx in (-0.030, 0.0, 0.030):
                g = smooth(0.0042, 0.0012, np.abs(u - gx)) * smooth(0.075, 0.100, p[:, 2]) * smooth(0.062, 0.045, p[:, 1])
                c = mix(c, np.broadcast_to(srgb('#A98C7E'), c.shape), (g * f * 0.8).astype(F))
            c = mix(c, np.broadcast_to(pad, c.shape), (f * smooth(0.010, 0.004, p[:, 1]) * 0.8).astype(F))
            # 手のひらの肉球
            nme = 'L' if s > 0 else 'R'
            wr, R = self.hand_frames[nme]
            q = (p - wr) @ R
            hm = (part == PART['hand']) & (np.sign(p[:, 0]) == s) & (n @ R[:, 2] > 0.15)
            big = np.sqrt((q[:, 0] / 0.027) ** 2 + ((q[:, 1] - 0.024) / 0.021) ** 2)
            c = mix(c, np.broadcast_to(pad, c.shape), (hm * smooth(1.08, 0.92, big)).astype(F))
            for a in (-34, 0, 34):
                dx, dy = np.sin(np.radians(a)) * 0.042, 0.050 + np.cos(np.radians(a)) * 0.026
                t = np.sqrt(((q[:, 0] - dx) / 0.0118) ** 2 + ((q[:, 1] - dy) / 0.0135) ** 2)
                c = mix(c, np.broadcast_to(pad, c.shape), (hm * smooth(1.1, 0.9, t)).astype(F))
        return c


PART = {n: i + 1 for i, n in enumerate(['head', 'muzzle', 'jaw', 'brow', 'ear_L', 'ear_R', 'body', 'leg', 'foot', 'arm', 'hand', 'tail'])}

FRANK = dict(
    id='frank', scale=1.0,
    fur_dark=srgb('#C8701E'), fur_light=srgb('#F5AE55'),
    white_dark=srgb('#EBDCCB'), white_light=srgb('#FFFDF8'),
    ear_dark=srgb('#CF7B74'), ear_light=srgb('#F6BDB2'),
    rim=srgb('#7A3F16'),
    blaze=[0.095, 0.070, 0.036, 0.029, 0.024, 0.017, 0.007, 0.0],
    cheek_line=(0.060, -0.010, 0.172, -0.086),
    bib=[62, 52, 46, 50, 60, 72, 78, 70],
    white_tip='R', brow_paint=srgb('#A9591A'),
    eye_r=(0.0490, 0.0540, 0.030),
)

DANIELE = dict(
    id='daniele', scale=1.10,
    fur_dark=srgb('#1D2138'), fur_light=srgb('#565E82'),
    white_dark=srgb('#C9C3CB'), white_light=srgb('#FCFAFC'),
    ear_dark=srgb('#54343E'), ear_light=srgb('#9C6E78'),
    rim=srgb('#14162A'),
    blaze=[0.090, 0.058, 0.030, 0.026, 0.026, 0.024, 0.019, 0.0],
    cheek_line=(0.060, -0.032, 0.172, -0.074),
    bib=[60, 48, 42, 47, 58, 74, 82, 74],
    brow_tufts=True, girth=0.97, ear_width=0.92, ear_len=0.285, ear_out=0.37,
    eye_r=(0.0465, 0.0480, 0.029), eye_y=0.022,
    glove=0.30, tail_tip=0.405, ao_tint=np.array([0.52, 0.46, 0.52], F),
)
SPECS = {'frank': FRANK, 'daniele': DANIELE}
