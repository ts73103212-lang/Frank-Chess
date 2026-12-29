"""コーギーの造形。数字はすべて「まっすぐ立った姿勢」で書き、骨と一緒に好きな姿勢へ動かす。"""
from __future__ import annotations
import numpy as np
from implicit import Shape, frame, rx, ry
from rig import SIDES, ear_frame, hand_back


def hp(sp, x, y, z):
    return np.array(sp['HC']) + np.array([x, y, z], float) * sp['HS']


def body(S, sp):
    """胴: なめらかな洋なし形。背中はほぼまっすぐで、おなかが前へふくらむ"""
    g = sp.get('girth', 1.0)
    S.ell('hips', (0, 0.250, 0.022), (0.194 * g, 0.109, 0.152 * g), 0, part='body')
    S.ell('spine', (0, 0.347, 0.050), (0.191 * g, 0.148, 0.166 * g), 0.05, part='body')
    S.ell('chest', (0, 0.470, 0.058), (0.169 * g, 0.148, 0.146 * g), 0.05, part='body')
    S.ell('chest', (0, 0.601, 0.057), (0.144, 0.122, 0.133), 0.05, part='body')
    S.ell('neck', (0, 0.719, 0.049), (0.136, 0.094, 0.122), 0.05, part='neck')
    a, b = sp['tail']
    S.cone('tail1', a, b, 0.024, 0.014, 0.040, part='tail')


def legs(S, sp):
    J1, J2, J3 = (np.array(p) for p in sp['leg'])
    for n, d in SIDES:
        m = np.array([d, 1, 1])
        S.cone(f'leg1_{n}', J1 * m, J2 * m, 0.074, 0.062, 0.05, flat=1.32, bone_b=f'leg2_{n}', part='leg')
        S.ell(f'leg1_{n}', (d * 0.108, 0.168, -0.040), (0.070, 0.066, 0.050), 0.050, part='leg')     # ももの後ろ。お尻から脚へなだらかにつなぐ
        S.cone(f'leg2_{n}', J2 * m, J3 * m, 0.062, 0.053, 0.035, flat=1.30, bone_b=f'foot_{n}', part='leg')
        x = d * 0.134
        f = f'foot_{n}'
        S.ell(f, (x, 0.043, 0.026), (0.066, 0.044, 0.074), 0.045, part='foot')
        S.ell(f, (x, 0.042, -0.016), (0.055, 0.042, 0.054), 0.025, part='foot')
        for dx in (-0.0435, -0.0148, 0.0148, 0.0435):       # 指は、足の甲から先まで続く細長い丸み。間の溝が正面から見える
            S.cone(f, (x + dx * 0.86, 0.046, 0.052), (x + dx, 0.0240, 0.103 - abs(dx) * 0.55), 0.0235, 0.0235, 0.004, part='foot')


def arms(S, sp, rig):
    A, E, W = (np.array(p) for p in sp['arm'])
    for n, d in SIDES:
        m = np.array([d, 1, 1])
        S.cone(f'arm1_{n}', A * m, E * m, 0.061, 0.053, 0.050, flat=1.22, bone_b=f'arm2_{n}', part='arm')
        S.cone(f'arm2_{n}', E * m, W * m, 0.052, 0.045, 0.022, flat=1.08, bone_b=f'hand_{n}', part='arm')
        R = hand_frame(rig, n)
        h = f'hand_{n}'
        S.ell(h, W * m + R @ np.array([0, 0.026, -0.006]), (0.054, 0.052, 0.041), 0.022, R=R, part='hand')
        for dx in HAND_X:       # 指は、手の甲の中ほどから先まで続く細長い丸み
            S.cone(h, W * m + R @ np.array([dx * 0.84, 0.030, 0.0125]), W * m + R @ np.array([dx, 0.0815 - abs(dx) * 0.50, -0.0030]), 0.0175, 0.0168, 0.004, part='hand')


HAND_X = (-0.0372, -0.0126, 0.0126, 0.0372)  # 指の並び


def hand_frame(rig, n):
    """x=指の並び, y=指先, z=手の甲"""
    return frame(rig.pos[f'hand_{n}'] - rig.pos[f'arm2_{n}'], hand_back(rig, n))


def eye_open(sp, P):
    """目の開きの縁の角度(度)。P: 目の正面から見た向き(rad)。0 が上、pi が下。下は浅く、ゆるい弧にする"""
    e = sp['eye']
    return e['open'] - e.get('low', 0) * np.maximum(0.0, -np.cos(P)) ** 1.5


_fit = {}


def eye_fit(sp, d):
    """眼球の中心・向き・半径。c は正面から見た目の開きの中心。顔の表面に合わせて奥行きを決める。"""
    key = (sp['id'], d)
    if key not in _fit:
        S = Shape()
        head(S, sp, 0, no_eyes=True)
        y = sp['eye']
        R = ry(d * y['yaw']) @ rx(y['pitch'])
        rr = y['r'] * sp['HS']
        p = hp(sp, d * y['c'][0], y['c'][1], 0.25)
        for _ in range(80):
            p[2] -= S.eval(p[None])[0] * 0.7
        _fit[key] = (p - R[:, 2] * rr * (np.cos(np.radians(y['open'])) - y.get('out', 0.0)), R, rr)
    return _fit[key]


def ready(sp):
    """骨の位置を造形に合わせた骨組み。まぶたは眼球の中心、ペンダントは革ひもの下端で回る"""
    from rig import Rig
    g = Rig(sp)
    for n, d in SIDES:
        c = eye_fit(sp, d)[0]
        g.pos[f'lidU_{n}'], g.pos[f'lidD_{n}'] = c.copy(), c.copy()
    g.cord = cord_path(sp, g)
    g.pos['pendant'] = g.cord[0] + np.array([0, -0.0125, 0.007])
    return g


CORD_N = 44


def cord_height(a):
    """革ひもの高さ。a: 首のまわりの角度(rad)。0 が正面。うなじは少し高く、正面は胸へ下がる"""
    f, b = np.maximum(0.0, np.cos(a)), np.maximum(0.0, -np.cos(a))
    return 0.668 + 0.016 * b - 0.078 * f ** 1.4


def cord_path(sp, rig):
    """首の革ひも: 毛をかき分けて皮のすぐ上を一周する輪（作図の姿勢）"""
    from rig import Pose
    S = build(sp, rig, Pose(rig), parts=('body', 'arms'), solid=True)
    a = 2 * np.pi * np.arange(CORD_N) / CORD_N
    o = np.stack([0 * a, cord_height(a), np.full(CORD_N, CORD_Z)], 1)
    d = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
    return wrap(o, d, S.eval, 0.0075 + 0.009 * np.maximum(0.0, np.cos(a)) ** 2)


def wrap(o, d, height, want):
    """o から d の向きへ伸ばした点を、皮から want だけ浮いた、なめらかな輪にする。皮には沈めない"""
    t = np.full(len(d), 0.30)
    for _ in range(60):
        t -= (height(o + d * t[:, None]) - want) * 0.7
    for _ in range(40):
        t = (np.roll(t, 1) + 2 * t + np.roll(t, -1)) / 4
        t += np.maximum(want - height(o + d * t[:, None]), 0)
    return o + d * t[:, None]


CORD_Z = 0.052  # 首の中心の前後の位置


def head(S, sp, th, no_eyes=False, no_mouth=False):
    k = sp['HS']
    H = lambda x, y, z: hp(sp, x, y, z)  # noqa: E731
    r = lambda *a: tuple(np.array(a) * k)  # noqa: E731
    S.ell('head', H(0, 0.018, -0.012), r(0.140, 0.112, 0.112), 0.045, part='head')
    S.ell('head', H(0, 0.046, 0.044), r(0.108, 0.074, 0.080), 0.035, part='head')
    for n, d in SIDES:
        S.ell('head', H(d * 0.070, -0.038, 0.006), r(0.074, 0.075, 0.096), 0.05, part='head')
        S.ell('head', H(d * 0.052, -0.036, 0.080), r(0.046, 0.044, 0.058), 0.04, part='head')   # 口もとの頬
    S.ell('head', H(0, -0.088, -0.010), r(0.128, 0.068, 0.108), 0.05, part='head')
    # 鼻づら
    S.cone('head', H(0, -0.018, 0.090), H(0, -0.0125, 0.186), 0.066 * k, 0.043 * k, 0.045, part='muzzle')
    for n, d in SIDES:
        S.ell('head', H(d * 0.029, -0.027, 0.176), r(0.037, 0.027, 0.045), 0.02, part='muzzle')
    S.cone('head', H(0, 0.032, 0.110), H(0, 0.006, 0.205), 0.036 * k, 0.024 * k, 0.035, part='muzzle')
    # 下あご
    S.ell('jaw', H(0, -0.058, 0.100), r(0.066, 0.034, 0.092), 0.03, part='jaw')
    S.ell('jaw', H(0, -0.054, 0.172), r(0.040, 0.026, 0.040), 0.02, part='jaw')
    # 眉の土手
    for n, d in SIDES:
        S.ell('head', H(d * 0.066, 0.080, 0.060), r(0.042, 0.020, 0.030), 0.030, part='head')
    e = sp['ear']
    for n, d in SIDES:
        S.ear(f'ear1_{n}', H(e['base'][0] * d, *e['base'][1:]), ear_frame(sp, d), e['L'] * k, e['w'] * k,
              e['cup0'], e['cup1'], e['t0'] * k, e['t1'] * k, e['bend'], 0.042, part=f'ear_{n}')
    # 目のくぼみ
    if not no_eyes:
        for n, d in SIDES:
            c, R, rr = eye_fit(sp, d)
            S.ell('head', c, (rr * 1.075,) * 3, 0.014, part='head')              # まぶたの下の肉
            S.ell('head', c, (rr * 1.015,) * 3, 0.002, sign=-1, part='socket')
            t, b = np.radians(eye_open(sp, np.array([0.0, np.pi])) + 7)  # 上と下の縁。縁そのものは parts.lids の輪でかくす
            S.ell('head', c + R @ np.array([0, (np.sin(t) - np.sin(b)) / 2, (np.cos(t) + np.cos(b)) / 2]) * rr,
                  np.array([np.sin(t) * 1.005, (np.sin(t) + np.sin(b)) / 2 * 1.005, 0.90]) * rr, 0.004, R=R, sign=-1, part='socket')
    # 口
    if no_mouth:
        return
    q = sp['lip']
    jy, jz = sp['jaw_axis']
    S.mouth('head', sp['HC'], np.radians(th), [jy * k, jz * k, q['ax'] * k, q['cz'] * k, q['az'] * k, q['y0'] * k, q['y1'] * k,
                                               q['z0'] * k, q['z1'] * k, q['wave'] * k, q['curl'] * k], 0.004)
    S.ell('head', H(0, -0.034, 0.134), r(0.050, 0.017, 0.066), 0.008, sign=-1, part='mouth')
    S.ell('jaw', H(0, -0.052, 0.122), r(0.049, 0.017, 0.068), 0.008, sign=-1, part='mouth')


def build(sp, rig, pose, parts=('body', 'legs', 'arms', 'head'), jaw=None, solid=False):
    """solid=True は、口と目のくぼみを切り抜く前の形"""
    S = Shape(rig.matrices(pose))
    if 'body' in parts:
        body(S, sp)
    if 'legs' in parts:
        legs(S, sp)
    if 'arms' in parts:
        arms(S, sp, rig)
    if 'head' in parts:
        R = pose.r.get('jaw')
        th = np.degrees(np.arctan2(R[2, 1], R[1, 1])) if R is not None else 0.0
        head(S, sp, th if jaw is None else jaw, solid, solid)
    return S


def quad_shape(sp, rig, pose):
    """4本足で立ったときの形。胴は床から見た数字で別に作り、手足と頭は骨に付ける。
    骨だけでは、立ち姿の皮を曲げた所（首の後ろ・胸の前・脚の付け根）がくぼむので、この形へ寄せる補正を作る（build.py）"""
    M = rig.matrices(pose)
    S = Shape(M)
    at = lambda b: M[b][0] @ rig.pos[b] + M[b][1]  # noqa: E731
    F = sp['quad']['form']
    for c, r, *tilt in F['trunk']:
        S.ell('root', c, r, 0.045, R=rx(*tilt) if tilt else None, part='body')
    for n, d in SIDES:
        m = np.array([d, 1, 1])
        for key, a, b, e in (('hind', 'leg1', 'leg2', 'foot'), ('fore', 'arm1', 'arm2', 'hand')):
            c, r, r1, r2, r3 = F[key]
            S.ell('root', np.array(c) * m, r, 0.045, part='leg')
            A, K, E = at(f'{a}_{n}'), at(f'{b}_{n}'), at(f'{e}_{n}')
            S.cone('root', A, K, r1, r2, 0.040, part='leg')
            S.cone('root', K, E, r2, r3, 0.030, part='leg')
    head(S, sp, 0.0, True, True)
    return S


def nose_shape(sp, M=None):
    k = sp['HS']
    c = hp(sp, *sp['nose'])
    S = Shape(M)
    o = lambda x, y, z: c + np.array([x, y, z]) * k  # noqa: E731
    r = lambda *a: tuple(np.array(a) * k)  # noqa: E731
    S.ell('head', o(0, 0.003, -0.002), r(0.0300, 0.0210, 0.0215), 0, part='nose')
    S.ell('head', o(0, -0.0125, 0.000), r(0.0165, 0.0145, 0.0185), 0.012, part='nose')
    for d in (1, -1):
        S.ell('head', o(d * 0.0180, -0.0035, 0.000), r(0.0135, 0.0145, 0.0180), 0.008, part='nose')
        S.ell('head', o(d * 0.0135, -0.0050, 0.0205), r(0.0062, 0.0062, 0.0085), 0.004, sign=-1, part='nostril')
        S.cone('head', o(d * 0.0155, -0.0052, 0.0200), o(d * 0.0285, -0.0040, 0.0075), 0.0036 * k, 0.0013 * k, 0.003, sign=-1, part='nostril')
    S.cone('head', o(0, 0.004, 0.0235), o(0, -0.026, 0.0180), 0.0011 * k, 0.0011 * k, 0.002, sign=-1, part='groove')
    return S
