"""コーギーの造形。数字はすべて「まっすぐ立った姿勢」で書き、骨と一緒に好きな姿勢へ動かす。"""
from __future__ import annotations
import numpy as np
from implicit import Shape, frame, rx, ry
from rig import SIDES, ear_frame, hand_back


def hp(sp, x, y, z):
    return np.array(sp['HC']) + np.array([x, y, z], float) * sp['HS']


def body(S, sp):
    g = sp.get('girth', 1.0)
    S.ell('hips', (0, 0.294, -0.004), (0.214 * g, 0.162, 0.180 * g), 0, part='body')
    S.ell('spine', (0, 0.372, 0.026), (0.188 * g, 0.150, 0.162 * g), 0.08, part='body')
    S.ell('chest', (0, 0.492, 0.008), (0.150 * g, 0.135, 0.144 * g), 0.08, part='body')
    S.ell('chest', (0, 0.580, -0.004), (0.138, 0.088, 0.118), 0.07, part='body')
    S.ell('chest', (0, 0.545, 0.050), (0.108, 0.112, 0.100), 0.06, part='body')
    S.ell('neck', (0, 0.655, 0.008), (0.130, 0.100, 0.122), 0.06, part='neck')
    for n, d in SIDES:
        S.ell('hips', (d * 0.090, 0.222, -0.058), (0.108 * g, 0.106, 0.108), 0.05, part='body')
    a, b = sp['tail']
    S.cone('tail1', a, b, 0.030, 0.019, 0.026, part='tail')


def legs(S, sp):
    J1, J2, J3 = (np.array(p) for p in sp['leg'])
    for n, d in SIDES:
        m = np.array([d, 1, 1])
        S.cone(f'leg1_{n}', J1 * m, J2 * m, 0.098, 0.077, 0.05, bone_b=f'leg2_{n}', part='leg')
        S.cone(f'leg2_{n}', J2 * m, J3 * m, 0.075, 0.057, 0.035, bone_b=f'foot_{n}', part='leg')
        x = d * 0.122
        f = f'foot_{n}'
        S.ell(f, (x, 0.041, 0.034), (0.064, 0.042, 0.082), 0.030, part='foot')
        S.ell(f, (x, 0.042, -0.018), (0.052, 0.042, 0.050), 0.025, part='foot')
        for dx in (-0.041, -0.0142, 0.0142, 0.041):
            S.ell(f, (x + dx, 0.030, 0.103 - abs(dx) * 0.52), (0.0205, 0.0290, 0.0310), 0.005, part='foot')


def arms(S, sp, rig):
    A, E, W = (np.array(p) for p in sp['arm'])
    for n, d in SIDES:
        m = np.array([d, 1, 1])
        S.cone(f'arm1_{n}', A * m, E * m, 0.067, 0.057, 0.045, bone_b=f'arm2_{n}', part='arm')
        S.cone(f'arm2_{n}', E * m, W * m, 0.056, 0.042, 0.022, bone_b=f'hand_{n}', part='arm')
        R = hand_frame(rig, n)
        h = f'hand_{n}'
        S.ell(h, W * m + R @ np.array([0, 0.036, -0.002]), (0.058, 0.050, 0.046), 0.018, R=R, part='hand')
        for dx in (-0.0400, -0.0137, 0.0137, 0.0400):
            S.ell(h, W * m + R @ np.array([dx, 0.074 - abs(dx) * 0.55, -0.004]), (0.0190, 0.0270, 0.0260), 0.005, R=R, part='hand')


def hand_frame(rig, n):
    """x=指の並び, y=指先, z=手の甲"""
    return frame(rig.pos[f'hand_{n}'] - rig.pos[f'arm2_{n}'], hand_back(rig, n))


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


def cord_path(sp, rig):
    """首輪の革ひも: 皮から、毛の厚みの途中まで浮かせた輪"""
    from rig import Pose
    S = build(sp, rig, Pose(rig), parts=('body', 'arms'), solid=True)
    m = 44
    a = 2 * np.pi * np.arange(m) / m
    f = np.maximum(0.0, np.cos(a))
    o = np.stack([0 * a, 0.700 - 0.118 * f ** 1.2, 0 * a], 1)
    d = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
    t = np.full(m, 0.36)
    for _ in range(60):
        t -= S.eval(o + d * t[:, None]) * 0.8
    g = np.clip((np.cos(a) + 0.12) / 0.62, 0, 1)                   # 頬の毛の下へ入ってから、毛の中へしずめる
    g = g * g * (3 - 2 * g)
    P = o + d * (t - 0.010 + 0.034 * g)[:, None]  # 横から後ろは毛の中（皮の下）にかくれる
    for _ in range(3):
        P = (np.roll(P, 1, 0) + 2 * P + np.roll(P, -1, 0)) / 4
    return P


def cord_quad(sp, rig, pose):
    """4本足のときの革ひも: うなじから回り、胸の前へ垂れる。cord_path と同じ並びの点"""
    S = build(sp, rig, pose, parts=('body', 'arms'), solid=True)
    m = 44
    a = 2 * np.pi * np.arange(m) / m
    fr, bk = np.maximum(0.0, np.cos(a)), np.maximum(0.0, -np.cos(a))
    d = np.sin(a)[:, None] * np.array([1.0, 0, 0]) + fr[:, None] * np.array([0, -0.46, 0.89]) + bk[:, None] * np.array([0, 0.97, -0.24])
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    o = np.tile(pose.world('neck')[1], (m, 1))
    t = np.full(m, 0.30)
    for _ in range(60):
        t -= S.eval(o + d * t[:, None]) * 0.8
    g = np.clip((np.cos(a) - 0.08) / 0.70, 0, 1)
    g = g * g * (3 - 2 * g)
    P = o + d * (t - 0.010 + 0.038 * g)[:, None]
    for _ in range(3):
        P = (np.roll(P, 1, 0) + 2 * P + np.roll(P, -1, 0)) / 4
    return P


def head(S, sp, th, no_eyes=False, no_mouth=False):
    k = sp['HS']
    H = lambda x, y, z: hp(sp, x, y, z)  # noqa: E731
    r = lambda *a: tuple(np.array(a) * k)  # noqa: E731
    S.ell('head', H(0, 0.022, -0.024), r(0.150, 0.114, 0.130), 0.045, part='head')
    S.ell('head', H(0, 0.046, 0.036), r(0.114, 0.080, 0.086), 0.04, part='head')
    for n, d in SIDES:
        S.ell('head', H(d * 0.080, -0.040, 0.014), r(0.084, 0.086, 0.092), 0.05, part='head')
    S.ell('head', H(0, -0.088, -0.010), r(0.136, 0.070, 0.112), 0.05, part='head')
    # 鼻づら
    S.cone('head', H(0, -0.024, 0.078), H(0, -0.021, 0.168), 0.070 * k, 0.047 * k, 0.045, part='muzzle')
    for n, d in SIDES:
        S.ell('head', H(d * 0.028, -0.036, 0.158), r(0.039, 0.032, 0.045), 0.02, part='muzzle')
    S.cone('head', H(0, 0.024, 0.092), H(0, 0.006, 0.182), 0.036 * k, 0.026 * k, 0.035, part='muzzle')
    # 下あご
    S.ell('jaw', H(0, -0.076, 0.070), r(0.068, 0.038, 0.088), 0.03, part='jaw')
    S.ell('jaw', H(0, -0.078, 0.134), r(0.037, 0.030, 0.034), 0.02, part='jaw')
    # 眉の土手
    for n, d in SIDES:
        S.ell('head', H(d * 0.062, 0.090, 0.062), r(0.046, 0.022, 0.032), 0.035, part='head')
    e = sp['ear']
    for n, d in SIDES:
        S.ear(f'ear1_{n}', H(e['base'][0] * d, *e['base'][1:]), ear_frame(sp, d), e['L'] * k, e['w'] * k,
              e['cup0'], e['cup1'], e['t0'] * k, e['t1'] * k, e['bend'], 0.030, part=f'ear_{n}')
    # 目のくぼみ
    if not no_eyes:
        for n, d in SIDES:
            c, R, rr = eye_fit(sp, d)
            S.ell('head', c, (rr * 1.075,) * 3, 0.014, part='head')              # まぶたの下の肉
            S.ell('head', c, (rr * 1.015,) * 3, 0.002, sign=-1, part='socket')
            o = np.radians(sp['eye']['open'] + 7)  # 縁は parts.lids の輪でかくす
            D = 0.62
            S.ell('head', c + R[:, 2] * rr * D, (rr * np.hypot(np.sin(o), D - np.cos(o)),) * 3, 0.004, sign=-1, part='socket')
    # 口
    if no_mouth:
        return
    q = sp['lip']
    jy, jz = sp['jaw_axis']
    S.mouth('head', sp['HC'], np.radians(th), [jy * k, jz * k, q['ax'] * k, q['cz'] * k, q['az'] * k, q['y0'] * k, q['y1'] * k,
                                               q['z0'] * k, q['z1'] * k, q['wave'] * k, q['curl'] * k], 0.004)
    S.ell('head', H(0, -0.044, 0.102), r(0.046, 0.017, 0.062), 0.008, sign=-1, part='mouth')
    S.ell('jaw', H(0, -0.061, 0.088), r(0.045, 0.018, 0.062), 0.008, sign=-1, part='mouth')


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


def nose_shape(sp, M=None):
    k = sp['HS']
    c = hp(sp, *sp['nose'])
    S = Shape(M)
    o = lambda x, y, z: c + np.array([x, y, z]) * k  # noqa: E731
    r = lambda *a: tuple(np.array(a) * k)  # noqa: E731
    S.ell('head', o(0, 0.003, -0.002), r(0.0315, 0.0215, 0.0225), 0, part='nose')
    S.ell('head', o(0, -0.012, 0.000), r(0.0155, 0.0150, 0.0185), 0.012, part='nose')
    for d in (1, -1):
        S.ell('head', o(d * 0.0195, -0.004, 0.000), r(0.0145, 0.0140, 0.0175), 0.008, part='nose')
        S.ell('head', o(d * 0.0125, -0.0045, 0.0215), r(0.0062, 0.0052, 0.0085), 0.004, sign=-1, part='nostril')
        S.cone('head', o(d * 0.0150, -0.0058, 0.0200), o(d * 0.0290, -0.0085, 0.0085), 0.0036 * k, 0.0014 * k, 0.003, sign=-1, part='nostril')
    S.cone('head', o(0, 0.004, 0.0235), o(0, -0.026, 0.0180), 0.0011 * k, 0.0011 * k, 0.002, sign=-1, part='groove')
    return S
