"""骨組み。作図の姿勢（まっすぐ立つ）では、どの骨も回転なし。

立つ・4本足・すわる、のどれでも同じ骨を使う。足先(foot)だけは root の直下に置き、
ひざの曲がりは「腰と足先の位置」から解く。だから接地した足は床から動かない。
"""
from __future__ import annotations
import numpy as np
from implicit import norm, rx, ry, rz

SIDES = (('L', 1), ('R', -1))


def bones(sp):
    """[(名前, 親, 作図の姿勢での位置)]"""
    H = lambda x, y, z: tuple(np.array(sp['HC']) + np.array([x, y, z]) * sp['HS'])  # noqa: E731
    j1, j2, j3 = sp['leg']
    s, e, w = sp['arm']
    out = [
        ('root', None, (0, 0, 0)),
        ('hips', 'root', sp['hips']), ('spine', 'hips', sp['spine']), ('belly', 'spine', sp['belly']), ('chest', 'spine', sp['chest']),
        ('neck', 'chest', sp['neck']), ('head', 'neck', sp['head']),
        ('jaw', 'head', H(0, *sp['jaw_axis'])), ('tongue', 'jaw', H(*sp['tongue'][0])), ('tongue2', 'tongue', H(*sp['tongue'][1])),
        ('tongueB', 'head', H(0, *sp['jaw_axis'])),  # 舌の奥の山。舌を出すと上あごに、出さないと下あごに付いて動く
        ('teethU', 'head', H(0, -0.036, 0.130)), ('teethD', 'jaw', H(0, -0.056, 0.120)),  # 口を閉じると歯ぐきへ引っこむ
    ]
    for n, d in SIDES:
        b = np.array(sp['ear']['base'])
        R = ear_frame(sp, d)
        p1 = np.array(H(b[0] * d, b[1], b[2]))
        p2 = p1 + R[:, 1] * sp['ear']['L'] * sp['HS'] * (sp['ear']['fold']['at'] if sp['ear']['fold'] else 0.40)
        x, y, z = *sp['eye']['c'], 0.09
        out += [(f'ear1_{n}', 'head', tuple(p1)), (f'ear2_{n}', f'ear1_{n}', tuple(p2)),
                (f'brow_{n}', 'head', H(x * d, y + 0.058, z + 0.030)),
                (f'lidU_{n}', 'head', H(x * d, y, z)), (f'lidD_{n}', 'head', H(x * d, y, z)),
                (f'lip_{n}', 'head', H(d * sp['lip_corner'][0], *sp['lip_corner'][1:])),
                (f'lipj_{n}', 'jaw', H(d * sp['lip_corner'][0], *sp['lip_corner'][1:]))]  # 口角: 上は頭に、下はあごに付く
    for n, d in SIDES:
        m = lambda p: (p[0] * d, p[1], p[2])  # noqa: E731
        out += [(f'arm1_{n}', 'chest', m(s)), (f'arm2_{n}', f'arm1_{n}', m(e)), (f'hand_{n}', f'arm2_{n}', m(w)),
                (f'leg1_{n}', 'hips', m(j1)), (f'leg2_{n}', f'leg1_{n}', m(j2)), (f'foot_{n}', 'root', m(j3))]
    out += [('tail1', 'hips', sp['tail'][0]), ('pendant', 'chest', sp['pendant'])]
    out += [(f'tail{i + 1}', f'tail{i}', p) for i, p in enumerate(sp['tail'][:-1]) if i]     # 長いしっぽは、点ひとつごとに骨をつなぐ
    return out


def ear_frame(sp, d):
    from implicit import frame
    e = sp['ear']
    a, b = np.radians(e['out']), np.radians(e['back'])
    y = (d * np.sin(a), np.cos(a) * np.cos(b), -np.sin(b) * np.cos(a))
    t = np.radians(e['turn'] + (e.get('turn_l', 0) if d > 0 else 0))
    return frame(y, (d * np.sin(t), 0, np.cos(t)))


def ear_fold(sp, d, k=1.0):
    """折れ耳の折り方。形(implicit)と毛(groom)の両方で使う: 折る角度, 折る所, 折り目の傾き, 丸みの半径, 口の開き, 折り目の山なり, 先の横への傾き, 折る角度の内外の差。折れ耳でなければ空"""
    f = sp['ear']['fold']
    return (np.radians(f['deg']), f['at'], -d * np.radians(f['skew']), f['r'] * k, d * f.get('open', 0.0), f.get('arch', 0.0), d * f.get('lean', 0.0), d * np.radians(f.get('twist', 0.0))) if f else ()


def ear_tip(sp, d):
    """折れ耳の、垂れた先。折り目の骨 ear2 から見た位置（作図の姿勢）。試験で、先が頭に入らないかを見るのに使う"""
    ang, at, sk, r, _, arch, lean, twist = ear_fold(sp, d)
    L = sp['ear']['L']
    c, s = np.cos(sk), np.sin(sk)
    y = L * (1 - at)
    e = c * lean * y - s * y
    ang += twist * np.clip(e / sp['ear']['w'], -1.2, 1.2)
    f = s * lean * y + c * y - r * ang
    y1, z1 = r * np.sin(ang) + f * np.cos(ang), r - r * np.cos(ang) + f * np.sin(ang)
    x = c * e + s * y1
    return ear_frame(sp, d) @ np.array([x, -s * e + c * y1 - arch * x * x / sp['ear']['w'], z1]) * sp['HS']


class Rig:
    def __init__(self, sp):
        self.sp = sp
        self.list = bones(sp)
        self.names = [b[0] for b in self.list]
        self.parent = {n: p for n, p, _ in self.list}
        self.pos = {n: np.array(p, float) for n, _, p in self.list}

    def world(self, pose, name):
        """root 空間での (R, 位置)"""
        chain = []
        b = name
        while b:
            chain.append(b)
            b = self.parent[b]
        R, p = np.eye(3), np.zeros(3)
        for n in reversed(chain):
            pr = self.parent[n]
            p = p + R @ (self.pos[n] - (self.pos[pr] if pr else 0) + pose.t.get(n, 0))
            R = R @ pose.r.get(n, np.eye(3))
        return R, p

    def matrices(self, pose):
        """作図の姿勢の点を、その骨と一緒に動かす (R, t)"""
        out = {}
        for n in self.names:
            R, p = self.world(pose, n)
            out[n] = (R, p - R @ self.pos[n])
        return out


def align(a, b):
    """向き a を b へ重ねる最小の回転"""
    a, b = norm(a), norm(b)
    v, c = np.cross(a, b), float(np.dot(a, b))
    if c < -0.9999:
        return rx(180)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def two_bone(l1, l2, o, t, pole):
    """付け根 o、先 t、曲がる向き pole から、中の関節の位置を求める"""
    d = t - o
    D = np.linalg.norm(d)
    d = d / max(D, 1e-9)
    L = min(max(D, abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4)
    p = pole - d * np.dot(pole, d)
    p = norm(p)
    c = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L)
    k = o + d * (l1 * c) + p * (l1 * np.sqrt(max(0.0, 1 - c * c)))
    if D > l1 + l2:  # 届かない分は均等に伸ばす
        k = o + d * (D * l1 / (l1 + l2))
    return k


class Pose:
    def __init__(self, rig):
        self.rig = rig
        self.r = {}
        self.t = {}

    def rot(self, b, x=0, y=0, z=0):
        """y(向き) → x(前後) → z(左右) の順に効く"""
        self.r[b] = self.r.get(b, np.eye(3)) @ ry(y) @ rx(x) @ rz(z)
        return self

    def move(self, b, x=0, y=0, z=0):
        self.t[b] = self.t.get(b, np.zeros(3)) + np.array([x, y, z], float)
        return self

    def world(self, b):
        return self.rig.world(self, b)

    def foot(self, n, pos, pitch=0, yaw=0, roll=0, knee=(0, 0.15, 1)):
        """足先を root 空間の pos へ。knee はひざの出る向き。"""
        g = self.rig
        d = 1 if n == 'L' else -1
        f, a, b = f'foot_{n}', f'leg1_{n}', f'leg2_{n}'
        self.t[f] = np.asarray(pos, float) - g.pos[f]
        self.r[f] = ry(yaw * d) @ rx(pitch) @ rz(roll * d)
        Rh, _ = self.world('hips')
        ph = self.world('hips')[1] + Rh @ (g.pos[a] - g.pos['hips'] + self.t.get(a, 0))
        l1, l2 = np.linalg.norm(g.pos[b] - g.pos[a]), np.linalg.norm(g.pos[f] - g.pos[b])
        t = np.asarray(pos, float)
        k = two_bone(l1, l2, ph, t, np.array([knee[0] * d, knee[1], knee[2]], float))
        R1 = align(Rh @ (g.pos[b] - g.pos[a]), k - ph) @ Rh
        self.r[a] = Rh.T @ R1
        R2 = align(R1 @ (g.pos[f] - g.pos[b]), t - k) @ R1
        self.r[b] = R1.T @ R2
        self.t[b] = R1.T @ (k - ph) - (g.pos[b] - g.pos[a])
        return self

    def hand(self, n, pos, elbow=(0.8, -0.6, -0.25), face=None, roll=0.0, wrist=(0, 0, 0)):
        """手首を root 空間の pos へ。face を渡すと、手の甲の向きと指先の向き(root空間)を決め打ちにする。"""
        g = self.rig
        d = 1 if n == 'L' else -1
        a, b, h = f'arm1_{n}', f'arm2_{n}', f'hand_{n}'
        Rc, pc = self.world('chest')
        ps = pc + Rc @ (g.pos[a] - g.pos['chest'] + self.t.get(a, 0))
        l1, l2 = np.linalg.norm(g.pos[b] - g.pos[a]), np.linalg.norm(g.pos[h] - g.pos[b])
        t = np.asarray(pos, float)
        k = two_bone(l1, l2, ps, t, np.array([elbow[0] * d, elbow[1], elbow[2]], float))
        if np.linalg.norm(t - ps) > l1 + l2:  # 腕は伸ばしすぎない（1.12倍まで）
            L = min(np.linalg.norm(t - ps), (l1 + l2) * 1.12)
            t = ps + norm(t - ps) * L
            k = ps + norm(t - ps) * (L * l1 / (l1 + l2))
        R1 = align(Rc @ (g.pos[b] - g.pos[a]), k - ps) @ Rc
        if roll:
            from scipy.spatial.transform import Rotation
            R1 = Rotation.from_rotvec(norm(k - ps) * np.radians(roll * d)).as_matrix() @ R1
        self.r[a] = Rc.T @ R1
        self.t[b] = R1.T @ (k - ps) - (g.pos[b] - g.pos[a])
        R2 = align(R1 @ (g.pos[h] - g.pos[b]), t - k) @ R1
        self.r[b] = R1.T @ R2
        self.t[h] = R2.T @ (t - k) - (g.pos[h] - g.pos[b])
        if face is None:
            self.r[h] = ry(wrist[1] * d) @ rx(wrist[0]) @ rz(wrist[2] * d)
        else:
            from implicit import frame
            tip, back = face
            m = np.array([d, 1, 1.0])
            F0 = frame(g.pos[h] - g.pos[b], hand_back(g, n))
            F1 = frame(np.asarray(tip, float) * m, np.asarray(back, float) * m)
            self.r[h] = R2.T @ F1 @ F0.T
        return self


def hand_back(g, n):
    """作図の姿勢での、手の甲の向き（体の外・前・上）"""
    d = 1 if n == 'L' else -1
    return np.array([d * 0.50, 0.30, 0.81])
