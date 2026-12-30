"""立った姿勢の仕草。数式でポーズを作り、30fps で GLB に書き出す。

歩く・走る動きは、進んだ距離と床の位置から実行時に作る（src/characters/gait.ts）ので、ここには入れない。
ひざ・あご・まぶたも実行時に動かす。足先(foot_*)は床から見た位置をそのまま書く。

回転の向き: +x = 前へ倒れる / +y = 本人の左を向く / +z = 本人の右へ傾く
"""
from __future__ import annotations
import numpy as np
from scipy.spatial.transform import Rotation
from rig import Pose, SIDES

FPS = 30
TAU = 2 * np.pi
sin, cos = np.sin, np.cos
SKIP = ('leg1', 'leg2', 'jaw', 'tongue', 'teeth', 'lid', 'lip', 'brow')  # 実行時に動かす骨


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Actor(Pose):
    """Pose に、左右ひとまとめの書き方を足したもの"""

    def feet(self, n, x=0.0, y=0.0, z=0.0, pitch=0.0, yaw=0.0):
        """立ち位置からのずれ。x は本人の左が +"""
        return self.foot(n, self.rig.pos[f'foot_{n}'] + np.array([x, y, z]), pitch, yaw)

    def stand(self):
        """つま先を少し外へ向けて立つ"""
        return self.feet('L', yaw=9).feet('R', yaw=9)

    def hang(self, n, x=0.0, out=0.0):
        """腕を体の横へ垂らす。x: 前後, out: 外へ開く角度。設計書の limb.palm だけ、手のひらを体の側へ回す"""
        turn = self.rig.sp['limb']['palm']
        if turn:
            self.rot(f'hand_{n}', 0, turn if n == 'L' else -turn, 0)
        return self.rot(f'arm1_{n}', x, 0, out if n == 'L' else -out)

    def hands(self, l, r=None, **k):
        r = l if r is None else r
        self.hand('L', (l[0], l[1], l[2]), **k)
        return self.hand('R', (-r[0], r[1], r[2]), **k)

    def ears(self, x=0, out=0, tip=0):
        """x: 前後, out: + で外へ開く・垂れる"""
        x, out, tip = (v * self.rig.sp['ear']['sway'] for v in (x, out, tip))
        if self.rig.sp['ear']['hang']:      # 垂れ耳: ぴんと立てる所では先が外へ持ち上がり、垂れる所では動かさない（頭に入る）
            x, out, tip = -0.6 * x, min(1.5, 1.4 * out), min(1.5, 1.2 * tip)
        elif self.rig.sp['ear']['fold']:    # 折れ耳: 垂れた先は下を向いているので、外へ開くには逆へ回す。大きくは動かさない
            tip = -0.5 * tip
        self.rot('ear1_L', x, 0, -out).rot('ear1_R', x, 0, out)
        return self.rot('ear2_L', x * 0.5, 0, -tip).rot('ear2_R', x * 0.5, 0, tip)

    def tail(self, wag, lift=0):
        for i in range(2, len(self.rig.sp['tail'])):     # 長いしっぽ: 先ほど遅れてついてくる分は、実行時に足す（furDog.ts）
            self.rot(f'tail{i}', lift * 0.12, wag * 0.35, 0)
        return self.rot('tail1', lift * 0.5, wag, 0)


rest = lambda g: g.pos['hand_L']            # noqa: E731  体の横に垂らした手首の位置（作図の姿勢と同じ）
READY = np.array([0.246, 0.452, 0.098])


def fit(g, p):
    """手を持っていく所。フランクの体で決めた位置を、その犬の肩の高さと前後・腕の長さ・体の幅に合わせる（設計書の reach。書かなければそのまま）"""
    r = g.sp['reach']
    if r is None:
        return p
    a = g.sp['arm'][0]
    return np.array([p[0] * r['x'], a[1] + (p[1] - 0.582) * r['k'], a[2] + (p[2] - 0.048) * r['k'] + r['z']])


def lap(g, p):
    """座っているときの fit。reach に seat（フランクの手の位置を縮める倍率, 上, 前へ足す量）があれば、腰を下げたあとの肩から測る。書かなければ fit と同じ"""
    r = g.sp['reach']
    if r is None or 'seat' not in r:
        return fit(g, p)
    a, (k, up, fore) = g.sp['arm'][0], r['seat']
    return np.array([p[0] * k, a[1] - g.sp['sit']['drop'] + (p[1] - 0.494) * k + up, a[2] + (p[2] - 0.048) * k + fore])


def base(rig, t, T, amt=1.0):
    """息づかい"""
    p = Actor(rig)
    b, s, (drop, bob) = sin(TAU * t / T), sin(TAU * t / T + 0.7), rig.sp['breath']
    p.move('hips', 0.006 * s * amt, bob * b - drop, 0).rot('hips', 0, 0, 0.9 * s * amt)
    p.rot('spine', 0.8 * b, 0, -0.6 * s * amt)
    p.move('chest', 0, 0.004 * b, 0.002 * b)
    p.rot('head', -1.2 * sin(TAU * t / T - 0.6), 0, 1.0 * sin(TAU * t / T + 0.4) * amt)
    p.ears(0, 1.2 * sin(TAU * t / T - 0.9), 1.5 * sin(TAU * t / T - 1.3))
    return p


def idle(g, t, T):
    p = base(g, t, T).stand()
    u = TAU * t / T
    return p.hang('L', 1.6 * sin(u - 0.5), 0.8 + 0.8 * sin(u)).hang('R', 1.6 * sin(u - 0.9), 0.8 + 0.8 * sin(u)).tail(9 * sin(2 * u))


def talk(g, t, T):
    p = base(g, t, T, 1.4)
    u = TAU * t / T
    p.rot('head', 3.5 * sin(2 * u) + 1.0, 5 * sin(u), 3 * sin(u + 0.5)).rot('chest', 0, 3.5 * sin(u), 0).stand()
    p.hand('L', fit(g, (0.178 + 0.012 * sin(u), 0.492 + 0.030 * sin(2 * u + 0.4), 0.158 + 0.016 * sin(u))))
    p.hand('R', fit(g, (-0.186, 0.470 + 0.026 * sin(2 * u + 2.0), 0.148 + 0.020 * sin(u + 1.5))))
    return p.tail(12 * sin(2 * u))


CHIN = ((-0.30, 1, 0.22), (0.16, 0.05, 1))                  # 手をあごに添える。指先は上、手の甲は正面


def chin(g, x, y, z, key='chin'):
    """あごに添える手の位置。フランクの頭で決めた数字を、その犬の頭の高さと前後に合わせる"""
    _, hy, hz = g.sp['HC']
    if g.sp['reach']:       # 頭の大きさも手の大きさもちがう犬は、ずらす量を設計書に書く
        a, b, c = g.sp['reach'].get(key, g.sp['reach']['chin'])
        return x + a, y + (hy - 0.848) + b, z + (hz - 0.052) + c
    return x, y + (hy - 0.848), z + (hz - 0.052)


def think(g, t, T):
    p = base(g, t, T, 0.6)
    u = TAU * t / T
    p.rot('head', 5 + 1.5 * sin(u), 9 + 3 * sin(u), -8 + 1.5 * sin(u)).rot('chest', 3, -4, 0).stand()
    p.hand('R', chin(g, -0.046, 0.664 + 0.005 * sin(2 * u), 0.196), elbow=(0.9, -0.55, 0.1), face=CHIN)
    p.hand('L', fit(g, (0.030, 0.505, 0.186)), elbow=(0.9, -0.5, 0.0))
    return p.tail(5 * sin(u))


PALM = ((-0.10, 1, 0.12), (0.10, 0.06, -1))                # 手のひらを正面へ


def wave(g, t, T):
    p = base(g, t, T)
    u = TAU * t / T
    p.rot('head', -3, -4, -6 + 3 * sin(u)).rot('chest', 0, 0, -4).stand()
    a = 16 * sin(2 * u)
    tip = Rotation.from_euler('z', -a, degrees=True).apply((-0.10, 1, 0.12))
    if g.sp['wave_hand'] == 'L':
        p = base(g, t, T).rot('head', -3, 4, 6 - 3 * sin(u)).rot('chest', 0, 0, 4).stand()
        up = g.sp['arm'][0][1] - 0.582      # 肩の高さのちがい
        p.hand('L', fit(g, (0.272 + 0.030 * sin(2 * u), 0.726 + (0 if g.sp['reach'] else up), 0.098)), elbow=(0.8, -0.6, -0.1), face=((tip[0], tip[1], tip[2]), PALM[1]))
        return p.hang('R', 2.0 * sin(2 * u), 3).tail(24 * sin(2 * u), 6)
    p.hand('R', fit(g, (-0.272 - 0.030 * sin(2 * u), 0.726, 0.098)), elbow=(0.8, -0.6, -0.1), face=((-tip[0], tip[1], tip[2]), PALM[1]))
    return p.hang('L', 2.0 * sin(2 * u), 3).tail(24 * sin(2 * u), 6)


def cheer(g, t, T):
    p = Actor(g)
    u = t / T
    j = max(0.0, sin(np.pi * smooth(0.18, 0.78, u))) if 0.18 < u < 0.78 else 0.0
    crouch = smooth(0, 0.14, u) * (1 - smooth(0.14, 0.26, u)) + smooth(0.76, 0.84, u) * (1 - smooth(0.86, 1.0, u))
    p.move('root', 0, 0.200 * j, 0).move('hips', 0, -0.042 * crouch - 0.004, 0)
    p.rot('hips', -4 * j + 6 * crouch).rot('head', -12 * j + 6 * crouch, 0, 5 * sin(TAU * u))
    k = smooth(0.10, 0.32, u) * (1 - smooth(0.82, 1.0, u))
    p.feet('L', 0.02 * j, -0.020 * j, -0.05 * j, 38 * j).feet('R', -0.02 * j, -0.020 * j, 0.03 * j, 26 * j)
    p.hands(rest(g) + (fit(g, np.array([0.252, 0.742, 0.062])) - rest(g)) * k)
    p.ears(-10 * j + 8 * crouch, -8 * j + 14 * crouch, -10 * j + 16 * crouch)
    return p.tail(26 * sin(TAU * u * 3), 14 * j)


def sad(g, t, T):
    p = base(g, t, T, 0.6)
    u = TAU * t / T
    p.move('hips', 0, -0.010, 0).rot('spine', 5).rot('chest', 8).rot('neck', 8).rot('head', 12 + 1.2 * sin(u), 4 * sin(u), 3).stand()
    p.hand('L', fit(g, (0.150, 0.352, 0.128))).hand('R', fit(g, (-0.150, 0.348, 0.128)))
    return p.ears(4, 4, 4).tail(4 * sin(u), -34)


def surprise(g, t, T):
    p = Actor(g)
    u = t / T
    j = sin(np.pi * np.clip(u / 0.38, 0, 1))
    k = smooth(0, 0.12, u) * (1 - smooth(0.72, 1.0, u))
    p.move('root', 0, 0.085 * j, 0)
    p.rot('spine', -6 * k).rot('chest', -6 * k).rot('head', -7 * k)
    p.feet('L', 0, 0, 0, 16 * j).feet('R', 0, 0, 0, 16 * j)
    p.hands(rest(g) + (fit(g, np.array([0.180, 0.600, 0.160])) - rest(g)) * k)
    return p.ears(-8 * k, -10 * k, -12 * k).tail(0, 26 * k)


def ready(g, t, T):
    """リフティングの構え。小刻みに弾む。"""
    p = Actor(g)
    u = TAU * t / T
    b = 0.5 - 0.5 * cos(u)
    p.move('hips', 0, -0.030 + 0.016 * b, -0.010).rot('hips', 9).rot('spine', 3).rot('head', -13 + 2 * b, 0, 2 * sin(u))
    p.feet('L', 0.014, 0, 0.030, 0, 12).feet('R', -0.014, 0, -0.030, 0, 12)
    return p.hands(fit(g, READY + (0, 0.012 * b, 0))).ears(-4, -3 * b, -5 * b).tail(12 * sin(u))


def kick(side):
    s = 1 if side == 'L' else -1
    o = 'R' if side == 'L' else 'L'

    def f(g, t, T):
        # 0.20秒で足の甲が最高点に来る（= 打点）
        p = Actor(g)
        a = smooth(0.0, 0.10, t) * (1 - smooth(0.10, 0.17, t))      # 引く
        k = smooth(0.08, 0.20, t) * (1 - smooth(0.26, 0.50, t))     # 振り抜く
        p.move('hips', -s * 0.022 * k, -0.026 + 0.034 * k - 0.008 * a, -0.012 * k)
        p.rot('hips', 7 - 17 * k + 5 * a, s * -8 * k, s * 6 * k).rot('spine', 3 - 6 * k)
        p.rot('head', -10 + 16 * k, s * 5 * k, 0)
        p.feet(side, -0.016 * s * k + 0.014 * s * (1 - k), 0.205 * k + 0.035 * a, 0.205 * k - 0.095 * a - 0.02 * (1 - k), -26 * k + 34 * a, 10)
        p.feet(o, -s * 0.014, 0, 0.012, 0, 12)
        op, fw = np.array([0.268, 0.560, -0.020]), np.array([0.222, 0.500, 0.170])
        p.hand(o, fit(g, (READY + (fw - READY) * k) * (1 if o == 'L' else -1, 1, 1)))
        p.hand(side, fit(g, (READY + (op - READY) * k) * (s, 1, 1)))
        return p.ears(-8 * k + 4 * a, -5 * k, -9 * k).tail(14 * k * s, 10 * k)
    return f


def spin_kick(g, t, T):
    """フランクの得意技。くるりと一回転して蹴る。打点は 0.46 秒。"""
    p = Actor(g)
    w = smooth(0.0, 0.10, t) * (1 - smooth(0.10, 0.20, t))
    j = sin(np.pi * np.clip((t - 0.10) / 0.42, 0, 1))
    k = smooth(0.34, 0.46, t) * (1 - smooth(0.54, 0.80, t))
    p.move('root', 0, 0.095 * j, 0).rot('root', 0, -360 * smooth(0.08, 0.46, t), 0)
    p.move('hips', 0, -0.030 - 0.030 * w + 0.034 * k, 0).rot('hips', 6 - 15 * k + 6 * w, 0, -5 * k).rot('head', -8 + 14 * k, 0, 8 * j)
    p.feet('R', 0.016 * k, 0.210 * k + 0.03 * j, 0.205 * k - 0.05 * j * (1 - k), -26 * k + 20 * j * (1 - k))
    p.feet('L', 0.0, -0.01 * j, 0.0, 22 * j)
    tw, cl = np.array([0.262, 0.570, 0.0]), np.array([0.140, 0.490, 0.170])
    p.hands(fit(g, READY + (cl - READY) * smooth(0.08, 0.2, t) * (1 - smooth(0.34, 0.46, t)) + (tw - READY) * k))
    return p.ears(-6, -10 * j, -16 * j).tail(26 * j, 12 * j)


def tempo_kick(g, t, T):
    """兄の得意技「緩急」。ためて、間を外して蹴る。打点は 0.62 秒。"""
    p = Actor(g)
    w = smooth(0.0, 0.18, t) * (1 - smooth(0.46, 0.60, t))
    k = smooth(0.50, 0.62, t) * (1 - smooth(0.70, 0.96, t))
    p.move('hips', 0.012 * w, -0.026 - 0.020 * w + 0.034 * k, -0.012 * k)
    p.rot('hips', 6 - 16 * k, 10 * w, -4 * k).rot('chest', 0, 12 * w - 6 * k).rot('head', -8 + 10 * k + 4 * w, -14 * w, 5 * w)
    p.feet('R', 0.016 * k, 0.205 * k + 0.08 * w, 0.205 * k - 0.105 * w, -26 * k + 46 * w).feet('L', 0.014, 0, 0.012, 0, 12)
    a, b = np.array([0.262, 0.545, -0.030]), np.array([0.170, 0.540, 0.166])
    p.hand('L', fit(g, READY + (b - READY) * w + (a - READY) * k))
    p.hand('R', fit(g, (READY + (a - READY) * max(w, k)) * (-1, 1, 1)))
    return p.ears(4 * w - 6 * k, -6 * w, -8 * k).tail(10 * sin(TAU * t * 1.4), 8 * k)


def miss(g, t, T):
    p = Actor(g)
    k = smooth(0.0, 0.16, t) * (1 - smooth(0.62, T, t))
    d = smooth(0.18, 0.40, t) * (1 - smooth(0.70, T, t))
    p.move('hips', 0, -0.028 - 0.030 * d, 0.030 * k).rot('hips', 14 * k).rot('chest', 8 * d).rot('head', -6 + 20 * d, 0, 9 * sin(TAU * t * 1.6) * d)
    p.feet('L', 0.014, 0, 0.02, 0, 12).feet('R', -0.024, 0, 0.075 * k, 0, 14)
    p.hands(fit(g, READY + (np.array([0.208, 0.392, 0.150]) - READY) * k))
    return p.ears(8 * d, 32 * d, 28 * d).tail(0, -20 * d)


# ---------------------------------------------------------------- 椅子
TABLE_HAND = np.array([0.138, 0.452, 0.222])


def sit(p, t, T, amt=1.0):
    """椅子に腰かける。root は座面より 0.105 低い位置に置く。足は前へ投げ出す。"""
    b, q = sin(TAU * t / T), p.rig.sp['sit']
    p.move('hips', 0, -q['drop'] + 0.002 * b, 0.0).rot('spine', 1.0 * b * amt).move('chest', 0, 0.004 * b, 0)
    x, y, z = q['foot']
    for n, s in SIDES:
        p.feet(n, s * x, y + 0.005 * sin(TAU * t / T + s), z, q['pitch'], 10)
    return p


def sit_idle(g, t, T):
    p = Actor(g)
    u = TAU * t / T
    p.rot('hips', 4).rot('chest', 5).rot('head', 0 - 1.5 * sin(u - 0.6), 3 * sin(u), 1.5 * sin(u + 1))
    sit(p, t, T).hands(lap(g, TABLE_HAND))
    return p.ears(0, 1.5 * sin(u - 0.9), 2 * sin(u - 1.3)).tail(8 * sin(2 * u))


def sit_think(g, t, T):
    p = Actor(g)
    u = TAU * t / T
    p.rot('hips', 5).rot('chest', 8, -3).rot('head', 6 + 1.2 * sin(u), 6 + 5 * sin(u), -7)
    sit(p, t, T, 0.7)
    p.hand('R', chin(g, -0.040, 0.610 + 0.005 * sin(2 * u), 0.262, 'chin_sit'), elbow=(0.9, -0.55, 0.1), face=CHIN)
    p.hand('L', lap(g, (0.060, 0.456, 0.240)), elbow=(0.9, -0.4, 0.0))
    return p.tail(4 * sin(u))


def sit_move(g, t, T):
    """駒へ手を伸ばして置く。置く瞬間は 0.42 秒。"""
    p = Actor(g)
    k = smooth(0.05, 0.34, t) * (1 - smooth(0.56, T, t))
    d = smooth(0.30, 0.42, t) * (1 - smooth(0.46, 0.58, t))
    r = g.sp['reach'] or {}
    n = r.get('lean', 1.0)      # 前へのめる量の倍率。腕の長い犬は、のめらずに手だけ伸ばすと、手が口もとの前を通らない
    p.rot('hips', 4 + 13 * n * k).rot('spine', 9 * n * k).rot('chest', 5 + 12 * n * k, 9 * k).rot('head', -14 * n * k, -5 * k)
    sit(p, 0, 1)
    a, b = TABLE_HAND * (-1, 1, 1), np.array([-0.075, 0.545 - 0.055 * d, 0.400]) + r.get('move', (0, 0, 0))
    p.hand('R', lap(g, a + (b - a) * k), elbow=(0.9, 0.1, -0.4), wrist=(18 * k, 0, 0))
    p.hand('L', lap(g, TABLE_HAND))
    return p.ears(-4 * k, -4 * k, -5 * k).tail(6 * sin(TAU * t / T))


def sit_happy(g, t, T):
    p = Actor(g)
    u = TAU * t / T
    b = 0.5 - 0.5 * cos(2 * u)
    p.move('hips', 0, 0.012 * b, 0).rot('chest', -2).rot('head', -5 + 3 * b, 0, 6 * sin(u))
    sit(p, t, T).hands(lap(g, (0.188, 0.560 + 0.025 * b, 0.160)))
    return p.ears(-4, -6 * b, -8 * b).tail(26 * sin(2 * u), 6)


def sit_surprise(g, t, T):
    p = Actor(g)
    u = t / T
    k = smooth(0, 0.10, u) * (1 - smooth(0.70, 1.0, u))
    j = sin(np.pi * np.clip(u / 0.34, 0, 1))
    p.move('hips', 0, 0.040 * j, -0.01 * k).rot('hips', 4 * (1 - k)).rot('spine', -5 * k).rot('chest', 5 - 10 * k).rot('head', -8 * k)
    sit(p, 0, 1).hands(lap(g, TABLE_HAND + (np.array([0.172, 0.560, 0.170]) - TABLE_HAND) * k))
    return p.ears(-9 * k, -11 * k, -13 * k).tail(0, 24 * k)


def sit_sad(g, t, T):
    p = Actor(g)
    u = TAU * t / T
    p.rot('hips', 4).rot('spine', 6).rot('chest', 10).rot('neck', 7).rot('head', 10 + 1.2 * sin(u), 3 * sin(u), 3)
    sit(p, t, T, 0.6).hands(lap(g, (0.104, 0.408, 0.232)))
    return p.ears(4, 4, 4).tail(3 * sin(u), -26)


def sit_bold(g, t, T):
    """王手をかけた時の、ちょっと得意げな乗り出し。"""
    p = Actor(g)
    u = TAU * t / T
    p.rot('hips', 7).rot('spine', 4).rot('chest', 9, 5).rot('head', -8 + 1.5 * sin(u), 4, -7)
    sit(p, t, T)
    p.hand('L', lap(g, (0.140, 0.450, 0.262))).hand('R', lap(g, (-0.156, 0.482 + 0.01 * sin(2 * u), 0.272)))
    return p.ears(-5, -5, -6).tail(16 * sin(2 * u), 4)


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
# luca・fabio・ale・marco・rino・gianluigi・andrea は、得意技を作るまでフランクと同じ（案は、ヘディング・吸収・虹の軌道。src/lifting/core.ts と組で作る）
SPECIAL = {**{n: ('special', spin_kick, 0.92, False, 0.46) for n in ('luca', 'fabio', 'ale', 'marco', 'rino', 'gianluigi', 'andrea')}, 'frank': ('special', spin_kick, 0.92, False, 0.46), 'daniele': ('special', tempo_kick, 1.05, False, 0.62)}
CONTACT = {'kick_R': 0.20, 'kick_L': 0.20, 'sit_move': 0.42}


def add_clip(g, node, rig, k, name, fn, T, loop):
    fps = 15 if loop and T > 1.5 else FPS                   # ゆっくりした動きは半分の細かさで足りる
    n = max(2, int(round(T * fps)) + 1)
    ts = np.linspace(0, T, n)
    ps = [fn(rig, 0.0 if (loop and i == n - 1) else t, T) for i, t in enumerate(ts)]
    ch = []
    for b in rig.names:
        if b.startswith(SKIP):
            continue
        par = rig.parent[b]
        off = rig.pos[b] - (rig.pos[par] if par else 0)
        if any(b in p.r for p in ps):
            q = Rotation.from_matrix(np.array([p.r.get(b, np.eye(3)) for p in ps])).as_quat()
            for i in range(1, n):
                if np.dot(q[i], q[i - 1]) < 0:
                    q[i] = -q[i]
            if np.abs(np.abs(q[:, 3]) - 1).max() > 1e-6:
                ch.append((node[b], 'rotation', q, 'LINEAR'))
        if any(b in p.t for p in ps):
            t = np.array([p.t.get(b, np.zeros(3)) for p in ps])
            if np.abs(t).max() > 1e-4:
                ch.append((node[b], 'translation', (off + t) * k, 'LINEAR'))
    g.animation(name, ts, ch)


def export(g, node, rig, sp, ex):
    k = sp['scale']
    if sp['id'] not in SPECIAL:
        raise SystemExit(f"リフティングの得意技が無い。clips.py の SPECIAL に「{sp['id']}」を足す（作るまでは 'frank' と同じ行を写してよい）")
    sx = SPECIAL[sp['id']]
    for name, fn, T, loop in CLIPS + [sx[:4]]:
        add_clip(g, node, rig, k, name, fn, T, loop)
    ex['contact'] = {**CONTACT, 'special': sx[4]}
    ex['quad'] = quad_pose(rig, sp, k)


def quad_pose(rig, sp, k):
    """4本足の姿勢。実行時は、これと立ち姿のあいだをなめらかにつなぐ"""
    import poses
    p = poses.quad(rig, sp)
    body = {}
    for b in ('hips', 'spine', 'belly', 'chest', 'neck', 'head'):
        par = rig.parent[b]
        body[b] = {'q': [round(float(x), 5) for x in Rotation.from_matrix(p.r.get(b, np.eye(3))).as_quat()],
                   'p': [round(float(x) * k, 5) for x in rig.pos[b] - rig.pos[par] + p.t.get(b, 0)]}
    out = {'body': body}
    for n, _ in SIDES[:1]:
        for key, b, a in (('hind', f'foot_{n}', f'leg1_{n}'), ('fore', f'hand_{n}', f'arm1_{n}')):
            R, q = p.world(b)
            root = rig.pos[a] - rig.pos[rig.parent[a]] + p.t.get(a, 0)      # 付け根。4本足では、立ち姿の所から少しずれる
            out[key] = {'p': [round(float(x) * k, 5) for x in q], 'q': [round(float(x), 5) for x in Rotation.from_matrix(R).as_quat()],
                        'root': [round(float(x) * k, 5) for x in root]}
    return out
