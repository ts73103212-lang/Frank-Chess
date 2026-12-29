"""歩行や仕草のアニメーション。数式でポーズを作り、30fps で GLB に書き出す。

回転の向き（右手系）: +rx = 上向きの骨が前へ倒れる / +ry = 本人の左を向く / +rz = 本人の右へ傾く
足(foot_*)は root 直下の骨なので、接地中は床に対する動きをそのまま指定できる。
"""
from __future__ import annotations
import numpy as np
from corgi import BONES, BONE_POS

PARENT = {n: p for n, p, _ in BONES}
FPS = 30
TAU = 2 * np.pi
sin, cos = np.sin, np.cos


# ---------------------------------------------------------------- 四元数 (x,y,z,w)
def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz])


def qaxis(axis, deg):
    h = np.radians(deg) / 2
    a = np.asarray(axis, float)
    return np.array([*(a / np.linalg.norm(a) * sin(h)), cos(h)])


def euler(x=0, y=0, z=0):
    """y(向き) → x(前後) → z(左右) の順に効く、姿勢として読みやすい組み合わせ。"""
    return qmul(qmul(qaxis((0, 1, 0), y), qaxis((1, 0, 0), x)), qaxis((0, 0, 1), z))


def qrot(q, v):
    u = q[:3]
    t = 2 * np.cross(u, v)
    return v + q[3] * t + np.cross(u, t)


def qinv(q):
    return np.array([-q[0], -q[1], -q[2], q[3]])


def qarc(a, b):
    a = a / np.linalg.norm(a)
    b = b / np.linalg.norm(b)
    q = np.array([*np.cross(a, b), 1 + np.dot(a, b)])
    return q / np.linalg.norm(q)


class Pose:
    def __init__(self):
        self.r = {}
        self.t = {}
        self.s = {}

    def rot(self, b, x=0, y=0, z=0):
        self.r[b] = qmul(self.r[b], euler(x, y, z)) if b in self.r else euler(x, y, z)
        return self

    def move(self, b, x=0, y=0, z=0):
        self.t[b] = self.t.get(b, np.zeros(3)) + np.array([x, y, z], float)
        return self

    def world(self, b):
        """骨 b の root 空間での (位置, 回転)。"""
        chain = []
        while b:
            chain.append(b)
            b = PARENT[b]
        p, q = np.zeros(3), np.array([0, 0, 0, 1.0])
        for n in reversed(chain):
            off = BONE_POS[n] - (BONE_POS[PARENT[n]] if PARENT[n] else 0) + self.t.get(n, 0)
            p = p + qrot(q, off)
            q = qmul(q, self.r.get(n, np.array([0, 0, 0, 1.0])))
        return p, q

    def hand(self, n, target, pole=None, roll=0.0, wrist=(0, 0, 0)):
        """手先を target(root空間)へ。pole はひじを逃がす向き。"""
        s = 1 if n == 'L' else -1
        a1, a2, hd = f'arm1_{n}', f'arm2_{n}', f'hand_{n}'
        pc, qc = self.world('chest')
        sh = pc + qrot(qc, BONE_POS[a1] - BONE_POS['chest'])
        l1, l2 = np.linalg.norm(BONE_POS[a2] - BONE_POS[a1]), np.linalg.norm(BONE_POS[hd] - BONE_POS[a2])
        d = np.asarray(target, float) - sh
        L = np.clip(np.linalg.norm(d), abs(l1 - l2) + 0.01, (l1 + l2) * 0.985)
        d = d / np.linalg.norm(d)
        pole = np.array([s * 0.8, -0.6, -0.25] if pole is None else pole, float)
        pole = pole - d * np.dot(pole, d)
        pole /= np.linalg.norm(pole)
        c = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L)
        el = sh + d * (l1 * c) + pole * (l1 * np.sqrt(max(0, 1 - c * c)))
        wr = sh + d * L
        qi = qinv(qc)
        q1 = qarc(BONE_POS[a2] - BONE_POS[a1], qrot(qi, el - sh))
        if roll:
            q1 = qmul(qaxis(qrot(qi, el - sh), roll * s), q1)
        self.r[a1] = q1
        q01 = qmul(qc, q1)
        q2 = qarc(BONE_POS[hd] - BONE_POS[a2], qrot(qinv(q01), wr - el))
        self.r[a2] = q2
        self.r[hd] = euler(wrist[0], wrist[1] * s, wrist[2] * s)
        return self

    def foot(self, n, x=0.0, y=0.0, z=0.0, pitch=0.0, yaw=0.0):
        """足の位置（立ち姿からのずれ）。ももは足を追いかける。"""
        f, l = f'foot_{n}', f'leg_{n}'
        self.t[f] = np.array([x, y, z], float)
        self.r[f] = euler(pitch, yaw, 0)
        ph, qh = self.world('hips')
        hip = ph + qrot(qh, BONE_POS[l] - BONE_POS['hips'])
        cur = BONE_POS[f] + self.t[f] - hip
        self.r[l] = qarc(BONE_POS[f] - BONE_POS[l], qrot(qinv(qh), cur))
        return self


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def key(t, *ks):
    """(時刻, 値) を滑らかにつなぐ。値は数でも配列でも。"""
    ts = [k[0] for k in ks]
    vs = [np.asarray(k[1], float) for k in ks]
    if t <= ts[0]:
        return vs[0]
    for i in range(len(ks) - 1):
        if t <= ts[i + 1]:
            u = smooth(ts[i], ts[i + 1], t)
            return vs[i] + (vs[i + 1] - vs[i]) * u
    return vs[-1]


REST_HAND = np.array([0.225, 0.300, 0.060])


def hands(p, l, r, **k):
    p.hand('L', (l[0], l[1], l[2]), **k)
    p.hand('R', (-r[0], r[1], r[2]), **k)
    return p


def ears(p, x=0, out=0, tip=0):
    """x: 前後, out: +で外へ開く/垂れる"""
    p.rot('ear1_L', x, 0, -out).rot('ear1_R', x, 0, out)
    p.rot('ear2_L', x * 0.5, 0, -tip).rot('ear2_R', x * 0.5, 0, tip)
    return p


def tail(p, wag, lift=0):
    p.rot('tail1', lift, wag, 0).rot('tail2', lift * 0.6, wag * 1.1, 0).rot('tail3', lift * 0.4, wag * 0.8, 0)
    return p


def stand(p):
    p.foot('L').foot('R')
    return p


# ---------------------------------------------------------------- 歩行
class Gait:
    """接地中の足は root に対して -speed で一定に下がる。滑らない歩行の要。"""

    def __init__(self, speed, stance, duty, lift, bounce, lean, swing):
        self.speed, self.stance, self.duty = speed, stance, duty
        self.lift, self.bounce, self.lean, self.swing = lift, bounce, lean, swing
        self.cycle = stance / duty          # 1周期で進む距離
        self.dur = self.cycle / speed       # 等速での1周期の秒数

    def foot(self, ph):
        ph %= 1.0
        d = self.duty
        if ph < d:
            z = self.stance / 2 - self.cycle * ph
            return z, 0.0, 0.0
        u = (ph - d) / (1 - d)
        # 離地と着地で速度がつながる3次補間
        v0 = -self.cycle * (1 - d)
        z0, z1 = -self.stance / 2, self.stance / 2
        h = np.array([2 * u**3 - 3 * u**2 + 1, u**3 - 2 * u**2 + u, -2 * u**3 + 3 * u**2, u**3 - u**2])
        z = h @ np.array([z0, v0, z1, v0])
        y = self.lift * sin(np.pi * u) ** 1.0 * (1 - 0.25 * u)
        pitch = 34 * sin(np.pi * min(1, u * 1.5)) * (u < 0.667) - 20 * smooth(0.45, 0.85, u) * (1 - smooth(0.90, 1.0, u))
        return z, y, pitch

    def pose(self, u):
        p = Pose()
        half = (2 * u) % 1.0
        up = -cos(TAU * (half - 0.14))            # 着地直後に沈み、空中で伸びる
        b = self.bounce
        sw = sin(TAU * (u + 0.25 - self.duty / 2))  # 左足が前のとき +
        p.move('hips', 0.010 * sin(TAU * (u - 0.05)), b * up - 0.006, 0)
        p.rot('hips', self.lean * 0.5, -7 * sw, 3.6 * sin(TAU * (u - 0.05)))
        p.rot('spine', self.lean * 0.3 + 1.5 * up, 4 * sw, -1.5 * sin(TAU * (u - 0.05)))
        p.move('chest', 0, 0.010 * up, 0).rot('chest', self.lean * 0.2, 9 * sw, -2.2 * sin(TAU * (u - 0.05)))
        p.rot('neck', -self.lean * 0.4, -3 * sw, 0)
        p.move('head', 0, 0.006 * -cos(TAU * (half - 0.26)), 0)
        p.rot('head', -self.lean * 0.55 + 2.6 * cos(TAU * (half - 0.30)), -3 * sw, 2.4 * sin(TAU * (u - 0.12)))
        for n, o in (('L', 0.0), ('R', 0.5)):
            z, y, pit = self.foot(u + o)
            p.foot(n, 0, y, z, pit)
        a = self.swing
        for n, s in (('L', -1), ('R', 1)):
            k = s * sw
            fwd = a * k
            p.hand(n, ((0.232 - 0.018 * abs(k)) * (1 if n == 'L' else -1), 0.318 + 0.055 * abs(k) * (k > 0) + 0.012 * up + a * 0.12, 0.045 + fwd),
                   pole=((1 if n == 'L' else -1) * 0.55, -0.35, -0.85))
        ears(p, -5 - 5 * cos(TAU * (half - 0.36)), 2 - 4 * cos(TAU * (half - 0.40)), 3 - 7 * cos(TAU * (half - 0.50)))
        tail(p, 13 * sin(TAU * u * 1 + 0.6), -4 * up)
        p.rot('pendant', 9 * cos(TAU * (half - 0.45)), 0, 7 * sin(TAU * (u - 0.15)))
        return p


WALK = Gait(speed=1.15, stance=0.200, duty=0.42, lift=0.062, bounce=0.020, lean=5, swing=0.095)
RUN = Gait(speed=2.60, stance=0.255, duty=0.30, lift=0.105, bounce=0.036, lean=13, swing=0.150)


# ---------------------------------------------------------------- 仕草
def base_idle(t, T, amt=1.0):
    p = Pose()
    b = sin(TAU * t / T)
    p.move('hips', 0.006 * sin(TAU * t / T + 0.7) * amt, 0.0035 * b, 0)
    p.rot('hips', 0, 0, 0.9 * sin(TAU * t / T + 0.7) * amt)
    p.rot('spine', 0.8 * b, 0, -0.6 * sin(TAU * t / T + 0.7) * amt)
    p.move('chest', 0, 0.004 * b, 0.002 * b)
    p.rot('head', -1.2 * sin(TAU * t / T - 0.6), 0, 1.0 * sin(TAU * t / T + 0.4) * amt)
    ears(p, 0, 1.2 * sin(TAU * t / T - 0.9), 1.5 * sin(TAU * t / T - 1.3))
    return p


def idle(t, T):
    p = base_idle(t, T)
    stand(p)
    h = REST_HAND + (0, 0.004 * sin(TAU * t / T), 0)
    hands(p, h, h)
    tail(p, 9 * sin(TAU * t / T * 2))
    return p


def talk(t, T):
    p = base_idle(t, T, 1.4)
    u = TAU * t / T
    p.rot('head', 3.5 * sin(2 * u) + 1.5, 5 * sin(u), 3 * sin(u + 0.5))
    p.rot('chest', 0, 3.5 * sin(u), 0)
    stand(p)
    p.hand('L', (0.185 + 0.015 * sin(u), 0.440 + 0.035 * sin(2 * u + 0.4), 0.185 + 0.020 * sin(u)))
    p.hand('R', (-0.195, 0.415 + 0.030 * sin(2 * u + 2.0), 0.165 + 0.025 * sin(u + 1.5)))
    tail(p, 12 * sin(2 * u))
    return p


def think(t, T):
    p = base_idle(t, T, 0.6)
    u = TAU * t / T
    p.rot('head', 7 + 1.5 * sin(u), 9 + 3 * sin(u * 1), -8 + 1.5 * sin(u))
    p.rot('chest', 3, -4, 0)
    stand(p)
    p.hand('R', (-0.030, 0.592 + 0.006 * sin(2 * u), 0.232), pole=(-0.9, -0.55, 0.1))
    p.hand('L', (0.020, 0.452, 0.215), pole=(0.9, -0.5, 0.0))
    p.rot('ear1_R', 6, 0, 26).rot('ear2_R', 28, 0, 26)
    tail(p, 5 * sin(u))
    return p


def wave(t, T):
    p = base_idle(t, T)
    u = TAU * t / T
    p.rot('head', -3, -4, -6 + 3 * sin(u)).rot('chest', 0, 0, -4)
    stand(p)
    p.hand('R', (-0.300 - 0.052 * sin(2 * u), 0.760, 0.135), pole=(-0.8, -0.6, -0.1), roll=70, wrist=(0, 0, -16 * sin(2 * u)))
    h = REST_HAND
    p.hand('L', h)
    tail(p, 24 * sin(2 * u), 6)
    return p


def cheer(t, T):
    p = Pose()
    u = t / T
    j = max(0.0, sin(np.pi * smooth(0.18, 0.78, u))) if 0.18 < u < 0.78 else 0.0
    crouch = smooth(0, 0.14, u) * (1 - smooth(0.14, 0.26, u)) + smooth(0.76, 0.84, u) * (1 - smooth(0.86, 1.0, u))
    y = 0.200 * j - 0.040 * crouch
    p.move('root', 0, 0.200 * j, 0).move('hips', 0, -0.040 * crouch, 0)
    p.rot('hips', -4 * j + 5 * crouch).rot('head', -14 * j + 6 * crouch, 0, 5 * sin(TAU * u))
    k = smooth(0.10, 0.32, u) * (1 - smooth(0.82, 1.0, u))
    up = np.array([0.285, 0.800, 0.080])
    h = REST_HAND + (up - REST_HAND) * k
    p.foot('L', 0.02 * j, -0.015 * j, -0.05 * j, 38 * j).foot('R', -0.02 * j, -0.015 * j, 0.03 * j, 26 * j)
    hands(p, h, h, pole=None)
    ears(p, -10 * j + 8 * crouch, -8 * j + 14 * crouch, -10 * j + 16 * crouch)
    tail(p, 26 * sin(TAU * u * 3), 14 * j)
    return p


def sad(t, T):
    p = base_idle(t, T, 0.6)
    u = TAU * t / T
    p.move('hips', 0, -0.012, 0).rot('spine', 5).rot('chest', 8).rot('neck', 8).rot('head', 14 + 1.2 * sin(u), 4 * sin(u), 3)
    stand(p)
    p.hand('L', (0.165, 0.262, 0.140)).hand('R', (-0.165, 0.258, 0.140))
    ears(p, 12, 62, 40)
    tail(p, 4 * sin(u), -34)
    return p


def surprise(t, T):
    p = Pose()
    u = t / T
    j = sin(np.pi * np.clip(u / 0.38, 0, 1))
    k = smooth(0, 0.12, u) * (1 - smooth(0.72, 1.0, u))
    p.move('root', 0, 0.085 * j, 0)
    p.rot('spine', -6 * k).rot('chest', -6 * k).rot('head', -7 * k)
    p.foot('L', 0, 0, 0, 16 * j).foot('R', 0, 0, 0, 16 * j)
    h = REST_HAND + (np.array([0.205, 0.545, 0.205]) - REST_HAND) * k
    hands(p, h, h)
    ears(p, -8 * k, -13 * k, -14 * k)
    tail(p, 0, 26 * k)
    return p


def ready(t, T):
    """リフティングの構え。小刻みに弾む。"""
    p = Pose()
    u = TAU * t / T
    b = abs(sin(u / 2)) if False else 0.5 - 0.5 * cos(u)
    p.move('hips', 0, -0.030 + 0.016 * b, -0.010).rot('hips', 9).rot('spine', 3).rot('head', -13 + 2 * b, 0, 2 * sin(u))
    p.foot('L', 0.018, 0, 0.030, 0, 12).foot('R', -0.018, 0, -0.030, 0, -12)
    h = np.array([0.268, 0.395 + 0.012 * b, 0.105])
    hands(p, h, h)
    ears(p, -4, -3 * b, -5 * b)
    tail(p, 12 * sin(u))
    return p


def kick(side):
    s = 1 if side == 'L' else -1
    o = 'R' if side == 'L' else 'L'

    def f(t, T):
        # 0.20秒で足の甲が最高点に来る（= 打点）
        p = Pose()
        a = smooth(0.0, 0.10, t) * (1 - smooth(0.10, 0.17, t))      # 引く
        k = smooth(0.08, 0.20, t) * (1 - smooth(0.26, 0.50, t))     # 振り抜く
        c = 1 - smooth(0.42, T, t) * 1.0
        p.move('hips', -s * 0.022 * k, -0.026 + 0.030 * k - 0.008 * a, -0.022 * k)
        p.rot('hips', 7 - 15 * k + 5 * a, s * -8 * k, s * 6 * k).rot('spine', 3 - 6 * k)
        p.rot('head', -10 + 16 * k, s * 5 * k, 0)
        fr = np.array([-0.020 * s * k + 0.018 * s * (1 - k), 0.235 * k + 0.035 * a, 0.225 * k - 0.105 * a - 0.02 * (1 - k)])
        p.foot(side, fr[0], fr[1], fr[2], -24 * k + 34 * a, s * 10)
        p.foot(o, -s * 0.018, 0, 0.012, 0, -s * 12)
        hs = np.array([0.268, 0.395, 0.105])
        op = np.array([0.315, 0.560, -0.010])
        fw = np.array([0.255, 0.470, 0.190])
        p.hand(o, (hs + (fw - hs) * k) * (1 if o == 'L' else -1, 1, 1))
        p.hand(side, (hs + (op - hs) * k) * (s, 1, 1))
        ears(p, -8 * k + 4 * a, -5 * k, -9 * k)
        tail(p, 14 * k * s, 10 * k)
        return p
    return f


def spin_kick(t, T):
    """フランクの得意技。くるりと一回転して蹴る。打点は 0.46 秒。"""
    p = Pose()
    w = smooth(0.0, 0.10, t) * (1 - smooth(0.10, 0.20, t))
    turn = smooth(0.08, 0.46, t)
    j = sin(np.pi * np.clip((t - 0.10) / 0.42, 0, 1))
    k = smooth(0.34, 0.46, t) * (1 - smooth(0.54, 0.80, t))
    p.move('root', 0, 0.095 * j, 0).rot('root', 0, -360 * turn, 0)
    p.move('hips', 0, -0.030 - 0.030 * w + 0.030 * k, 0).rot('hips', 6 - 13 * k + 6 * w, 0, -5 * k).rot('head', -8 + 14 * k, 0, 8 * j)
    p.foot('R', 0.018 * k, 0.24 * k + 0.03 * j, 0.225 * k - 0.05 * j * (1 - k), -24 * k + 20 * j * (1 - k))
    p.foot('L', 0.0, -0.01 * j, 0.0, 22 * j)
    tw = np.array([0.300, 0.560, 0.0])
    cl = np.array([0.150, 0.440, 0.180])
    r = np.array([0.268, 0.395, 0.105])
    h = r + (cl - r) * smooth(0.08, 0.2, t) * (1 - smooth(0.34, 0.46, t)) + (tw - r) * k
    hands(p, h, h)
    ears(p, -6, -10 * j, -16 * j)
    tail(p, 26 * j, 12 * j)
    return p


def tempo_kick(t, T):
    """兄の得意技「緩急」。ためて、間を外して蹴る。打点は 0.62 秒。"""
    p = Pose()
    w = smooth(0.0, 0.18, t) * (1 - smooth(0.46, 0.60, t))
    k = smooth(0.50, 0.62, t) * (1 - smooth(0.70, 0.96, t))
    p.move('hips', 0.012 * w, -0.026 - 0.020 * w + 0.032 * k, -0.02 * k)
    p.rot('hips', 6 - 14 * k, 10 * w, -4 * k).rot('chest', 0, 12 * w - 6 * k).rot('head', -8 + 10 * k + 4 * w, -14 * w, 5 * w)
    p.foot('R', 0.018 * k, 0.235 * k + 0.09 * w, 0.225 * k - 0.120 * w, -24 * k + 46 * w).foot('L', 0.018, 0, 0.012, 0, 12)
    a, b, r = np.array([0.300, 0.520, -0.030]), np.array([0.180, 0.500, 0.180]), np.array([0.268, 0.395, 0.105])
    p.hand('L', r + (b - r) * w + (a - r) * k)
    q = r + (a - r) * max(w, k)
    p.hand('R', q * (-1, 1, 1))
    ears(p, 4 * w - 6 * k, -6 * w, -8 * k)
    tail(p, 10 * sin(TAU * t * 1.4), 8 * k)
    return p


def miss(t, T):
    p = Pose()
    k = smooth(0.0, 0.16, t) * (1 - smooth(0.62, T, t))
    d = smooth(0.18, 0.40, t) * (1 - smooth(0.70, T, t))
    p.move('hips', 0, -0.030 - 0.030 * d, 0.030 * k).rot('hips', 14 * k).rot('chest', 8 * d).rot('head', -6 + 22 * d, 0, 9 * sin(TAU * t * 1.6) * d)
    p.foot('L', 0.018, 0, 0.02, 0, 12).foot('R', -0.03, 0, 0.075 * k, 0, -14)
    h = np.array([0.268, 0.395, 0.105])
    e = np.array([0.235, 0.300, 0.190])
    hands(p, h + (e - h) * k, h + (e - h) * k)
    ears(p, 8 * d, 40 * d, 26 * d)
    tail(p, 0, -20 * d)
    return p


def sit(p, t, T, amt=1.0):
    """椅子に腰かける。root は座面より 0.105 低い位置に置く。"""
    b = sin(TAU * t / T)
    p.move('hips', 0, 0.002 * b, 0)
    p.rot('spine', 1.0 * b * amt).move('chest', 0, 0.004 * b, 0)
    for n, s in (('L', 1), ('R', -1)):
        p.foot(n, s * 0.016, 0.085 + 0.006 * sin(TAU * t / T + s), 0.195, -52, s * 10)
    return p


def sit_idle(t, T):
    p = Pose()
    u = TAU * t / T
    p.rot('chest', 4).rot('head', 2 - 1.5 * sin(u - 0.6), 3 * sin(u), 1.5 * sin(u + 1))
    sit(p, t, T)
    p.hand('L', (0.150, 0.365, 0.235)).hand('R', (-0.150, 0.365, 0.235))
    ears(p, 0, 1.5 * sin(u - 0.9), 2 * sin(u - 1.3))
    tail(p, 8 * sin(2 * u))
    return p


def sit_think(t, T):
    p = Pose()
    u = TAU * t / T
    p.rot('chest', 9, -3).rot('head', 8 + 1.2 * sin(u), 6 + 5 * sin(u), -7)
    sit(p, t, T, 0.7)
    p.hand('R', (-0.028, 0.585 + 0.006 * sin(2 * u), 0.262), pole=(-0.9, -0.55, 0.1))
    p.hand('L', (0.060, 0.375, 0.250), pole=(0.9, -0.4, 0.0))
    p.rot('ear1_R', 4, 0, 20).rot('ear2_R', 22, 0, 20)
    tail(p, 4 * sin(u))
    return p


def sit_move(t, T):
    """駒へ手を伸ばして置く。置く瞬間は 0.42 秒。"""
    p = Pose()
    k = smooth(0.05, 0.34, t) * (1 - smooth(0.56, T, t))
    d = smooth(0.30, 0.42, t) * (1 - smooth(0.46, 0.58, t))
    p.rot('spine', 7 * k).rot('chest', 4 + 11 * k, 9 * k).rot('head', 2 + 5 * k, -5 * k)
    sit(p, 0, 1)
    a = np.array([-0.150, 0.365, 0.235])
    b = np.array([-0.080, 0.475 - 0.055 * d, 0.400])
    p.hand('R', a + (b - a) * k, pole=(-0.9, 0.1, -0.4))
    p.hand('L', (0.150, 0.365, 0.235))
    ears(p, -4 * k, -4 * k, -5 * k)
    tail(p, 6 * sin(TAU * t / T))
    return p


def sit_happy(t, T):
    p = Pose()
    u = TAU * t / T
    b = 0.5 - 0.5 * cos(2 * u)
    p.move('hips', 0, 0.012 * b, 0).rot('chest', -2).rot('head', -5 + 3 * b, 0, 6 * sin(u))
    sit(p, t, T)
    h = np.array([0.215, 0.560 + 0.025 * b, 0.205])
    hands(p, h, h)
    ears(p, -4, -7 * b, -9 * b)
    tail(p, 26 * sin(2 * u), 6)
    return p


def sit_surprise(t, T):
    p = Pose()
    u = t / T
    k = smooth(0, 0.10, u) * (1 - smooth(0.70, 1.0, u))
    j = sin(np.pi * np.clip(u / 0.34, 0, 1))
    p.move('hips', 0, 0.040 * j, -0.01 * k).rot('spine', -5 * k).rot('chest', 4 - 10 * k).rot('head', 2 - 8 * k)
    sit(p, 0, 1)
    r = np.array([0.150, 0.365, 0.235])
    h = r + (np.array([0.190, 0.560, 0.215]) - r) * k
    hands(p, h, h)
    ears(p, -9 * k, -14 * k, -15 * k)
    tail(p, 0, 24 * k)
    return p


def sit_sad(t, T):
    p = Pose()
    u = TAU * t / T
    p.rot('spine', 6).rot('chest', 10).rot('neck', 7).rot('head', 13 + 1.2 * sin(u), 3 * sin(u), 3)
    sit(p, t, T, 0.6)
    p.hand('L', (0.105, 0.330, 0.235)).hand('R', (-0.105, 0.330, 0.235))
    ears(p, 12, 60, 38)
    tail(p, 3 * sin(u), -26)
    return p


def sit_bold(t, T):
    """王手をかけた時の、ちょっと得意げな乗り出し。"""
    p = Pose()
    u = TAU * t / T
    p.rot('spine', 4).rot('chest', 10, 5).rot('head', -4 + 1.5 * sin(u), 4, -7)
    sit(p, t, T)
    p.hand('L', (0.145, 0.372, 0.275)).hand('R', (-0.165, 0.420 + 0.01 * sin(2 * u), 0.300))
    ears(p, -5, -6, -7)
    tail(p, 16 * sin(2 * u), 4)
    return p


CLIPS = [
    # 名前, 関数, 長さ, ループ
    ('idle', idle, 3.2, True), ('talk', talk, 2.0, True), ('think', think, 3.2, True), ('wave', wave, 1.2, True),
    ('cheer', cheer, 0.95, False), ('sad', sad, 3.0, True), ('surprise', surprise, 0.90, False),
    ('ready', ready, 0.62, True), ('kick_R', kick('R'), 0.56, False), ('kick_L', kick('L'), 0.56, False),
    ('miss', miss, 1.05, False),
    ('sit_idle', sit_idle, 3.2, True), ('sit_think', sit_think, 3.6, True), ('sit_move', sit_move, 0.90, False),
    ('sit_happy', sit_happy, 1.2, True), ('sit_surprise', sit_surprise, 0.95, False), ('sit_sad', sit_sad, 3.0, True),
    ('sit_bold', sit_bold, 2.4, True),
]
SPECIAL = {'frank': ('special', spin_kick, 0.92, False), 'daniele': ('special', tempo_kick, 1.05, False)}
CONTACT = {'kick_R': 0.20, 'kick_L': 0.20, 'special': {'frank': 0.46, 'daniele': 0.62}, 'sit_move': 0.42}
ID = np.array([0, 0, 0, 1.0])


def sample(fn, T, loop, n=None):
    n = n or max(2, int(round(T * FPS)) + 1)
    ts = np.linspace(0, T, n)
    poses = [fn(0.0 if (loop and i == n - 1) else t, T) for i, t in enumerate(ts)]
    return ts, poses


def add_clip(G, node_of, k, name, ts, poses):
    ch = []
    for b, parent, _ in BONES:
        if any(b in p.r for p in poses):
            q = np.array([p.r.get(b, ID) for p in poses])
            for i in range(1, len(q)):
                if np.dot(q[i], q[i - 1]) < 0:
                    q[i] = -q[i]
            if np.abs(q - ID).max() > 1e-4:
                ch.append((node_of[b], 'rotation', q, 'LINEAR'))
        if any(b in p.t for p in poses):
            off = BONE_POS[b] - (BONE_POS[parent] if parent else 0)
            tr = np.array([(off + p.t.get(b, 0)) * k for p in poses])
            ch.append((node_of[b], 'translation', tr, 'LINEAR'))
    G.animation(name, ts, ch)


def export(G, node_of, k, sp):
    for name, g in (('walk', WALK), ('run', RUN)):
        n = 17
        ts = np.linspace(0, g.dur, n)
        poses = [g.pose((i % (n - 1)) / (n - 1)) for i in range(n)]
        add_clip(G, node_of, k, name, ts, poses)
    for name, fn, T, loop in CLIPS + [SPECIAL[sp['id']]]:
        ts, poses = sample(fn, T, loop)
        add_clip(G, node_of, k, name, ts, poses)
    con = dict(CONTACT)
    con['special'] = CONTACT['special'][sp['id']]
    top = G.j['nodes'][-1]
    top['extras'].update({
        'height': round(float(k), 3),
        'gait': {n: {'speed': round(g.speed * k, 4), 'cycle': round(g.cycle * k, 4), 'duty': g.duty} for n, g in (('walk', WALK), ('run', RUN))},
        'contact': con,
    })
