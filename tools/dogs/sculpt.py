"""犬の造形。寸法は犬ごとの設計書（frank.py など）にあり、「まっすぐ立った姿勢」で組み立てて、骨と一緒に好きな姿勢へ動かす。"""
from __future__ import annotations
import numpy as np
from implicit import Shape, frame, rx, ry, rz
from rig import SIDES, ear_fold, ear_frame, hand_back


def hp(sp, x, y, z):
    return np.array(sp['HC']) + np.array([x, y, z], float) * sp['HS']


def body(S, sp):
    for row in sp['trunk'].values():
        if row[0] == 'cone':        # 長い首など。('cone', 骨, 始点, 終点, 太さ, 太さ, 前後の平たさ, なじみ, 部位[, 終点の骨])
            _, bone, a, b, r1, r2, flat, k, part, *to = row
            S.cone(bone, a, b, r1, r2, k, flat=flat, bone_b=to[0] if to else None, part=part)
        else:
            bone, c, r, k, part = row
            S.ell(bone, c, r, k, part=part)
    bulk(S, sp, ('body', 'neck'))
    p, r, soft = sp['tail'], sp['tail_r'], sp['limb']['soft']
    m = sp['tail_curve']
    if m > 1:       # 点と点の間を、なめらかな曲線で細かくつなぐ（骨は、もとの点のまま）
        from scipy.interpolate import PchipInterpolator, CubicSpline
        u = np.arange(len(p))
        c, w = CubicSpline(u, np.array(p)), PchipInterpolator(u, r)
        for i in range((len(p) - 1) * m):
            S.cone(f'tail{i // m + 1}', c(i / m), c((i + 1) / m), float(w(i / m)), float(w((i + 1) / m)), 0.040 * soft, part='tail')
    for i in range(len(p) - 1 if m == 1 else 0):
        S.cone(f'tail{i + 1}', p[i], p[i + 1], r[i], r[i + 1], 0.040 * soft, part='tail')


def bulk(S, sp, parts):
    """設計書の bulk: 左右に足す丸み（肩・力こぶ・ももの筋肉など）。本人の左だけを書く"""
    for kind, bone, *row in sp['bulk']:
        for n, d in SIDES:
            b, m = f'{bone}_{n}' if bone[:3] in ('arm', 'leg', 'han', 'foo') else bone, np.array([d, 1, 1])
            if kind == 'cone':
                p, q, r1, r2, flat, k, part = row
                if part in parts:
                    S.cone(b, np.array(p) * m, np.array(q) * m, r1, r2, k, flat=flat, part=part)
            else:
                c, r, k, part, *turn = row
                if part in parts:
                    x, y, z = turn[0] if turn else (0, 0, 0)
                    S.ell(b, np.array(c) * m, r, k, R=ry(d * y) @ rx(x) @ rz(d * z), part=part)


FOOT_X = (-0.0435, -0.0148, 0.0148, 0.0435)     # 足の指の並び
HAND_X = (-0.0372, -0.0126, 0.0126, 0.0372)     # 手の指の並び


def legs(S, sp):
    J1, J2, J3 = (np.array(p) for p in sp['leg'])
    q = sp['limb']
    (a1, a2, a), (b1, b2, b), (c, r), k, soft = *q['leg'], q['thigh'], q['foot'], q['soft']
    for n, d in SIDES:
        m = np.array([d, 1, 1])
        S.cone(f'leg1_{n}', J1 * m, J2 * m, a1, a2, 0.05 * soft, flat=a, bone_b=f'leg2_{n}', part='leg')
        S.ell(f'leg1_{n}', np.array(c) * m, r, 0.050 * soft, part='leg')
        S.cone(f'leg2_{n}', J2 * m, J3 * m, b1, b2, 0.035 * soft, flat=b, bone_b=f'foot_{n}', part='leg')
        x, z = d * q['foot_x'], q['foot_z']
        f = f'foot_{n}'
        S.ell(f, (x, 0.043 * k, 0.026 * k + z), (0.066 * k, 0.044 * k, 0.074 * k), 0.045 * soft, part='foot')
        S.ell(f, (x, 0.042 * k, -0.016 * k + z), (0.055 * k, 0.042 * k, 0.054 * k), 0.025 * soft, part='foot')
        w = 0.0235 * k * q['toe']
        for dx in FOOT_X:       # 指は、足の甲から先まで続く細長い丸み。間の溝が正面から見える
            S.cone(f, (x + dx * 0.86 * k, 0.046 * k, 0.052 * k + z), (x + dx * k, 0.0240 * k + w - 0.0235 * k, (0.103 - abs(dx) * 0.55) * k + z), w, w, 0.004 * q['crisp'], part='foot')
    bulk(S, sp, ('leg', 'foot'))


def arms(S, sp, rig):
    A, E, W = (np.array(p) for p in sp['arm'])
    (a1, a2, a), (b1, b2, b) = sp['limb']['arm']
    k, soft = sp['limb']['hand'], sp['limb']['soft']
    for n, d in SIDES:
        m = np.array([d, 1, 1])
        S.cone(f'arm1_{n}', A * m, E * m, a1, a2, 0.050 * soft, flat=a, bone_b=f'arm2_{n}', part='arm')
        S.cone(f'arm2_{n}', E * m, W * m, b1, b2, 0.022 * soft, flat=b, bone_b=f'hand_{n}', part='arm')
        R = hand_frame(rig, n)
        h = f'hand_{n}'
        hw, hl, ht = sp['limb']['hand_shape']
        S.ell(h, W * m + R @ np.array([0, 0.026 * k * hl, -0.006 * k]), (0.054 * k * hw, 0.052 * k * hl, 0.041 * k * ht), 0.022 * soft, R=R, part='hand')
        g, thin = sp['limb']['fist'], sp['limb']['finger']
        if g:                   # 軽くにぎった手: 指は短く、先を手のひらの側へ折る。親指は体の側
            at = lambda x, y, z: W * m + R @ (np.array([x, y, z]) * k)  # noqa: E731, B023
            for dx in HAND_X:
                y = 0.0660 - abs(dx) * 0.40
                S.cone(h, at(dx * 0.84, 0.026, 0.0140), at(dx * 1.04, y, 0.0040), 0.0185 * k * thin, 0.0195 * k * thin, 0.004, part='hand')
                S.cone(h, at(dx * 1.04, y, 0.0040), at(dx * 0.94, y - 0.016 * g, 0.0040 - 0.034 * g), 0.0195 * k * thin, 0.0160 * k * thin, 0.004, part='hand')
            S.cone(h, at(d * 0.034, 0.006, -0.012), at(d * 0.043, 0.046, -0.026), 0.0190 * k, 0.0165 * k, 0.006, part='hand')
            continue
        for dx in HAND_X:       # 指は、手の甲の中ほどから先まで続く細長い丸み
            S.cone(h, W * m + R @ np.array([dx * 0.84 * k * hw, 0.030 * k * hl, 0.0125 * k]), W * m + R @ np.array([dx * k * hw, (0.0815 - abs(dx) * 0.50) * k * hl, -0.0030 * k]), 0.0175 * k * hw, 0.0168 * k * hw, 0.004 * sp['limb']['crisp'], part='hand')
    bulk(S, sp, ('arm', 'hand'))


def hand_frame(rig, n):
    """x=指の並び, y=指先, z=手の甲"""
    return frame(rig.pos[f'hand_{n}'] - rig.pos[f'arm2_{n}'], hand_back(rig, n))


def eye_open(sp, P, d=1):
    """目の開きの縁の角度(度)。P: 目の正面から見た向き(rad)。0 が上、pi が下。下は浅く、ゆるい弧にする。d: 1=本人の左目 -1=右目"""
    e = sp['eye']
    o = e['open'] - e.get('low', 0) * np.maximum(0.0, -np.cos(P)) ** 1.5
    if e['high']:
        o = o - e['high'] * np.maximum(0.0, np.cos(P)) ** 1.5
    if e['corner']:
        deg, at, wide = e['corner']
        o = o + deg * np.exp(-(((np.degrees(-P * d) - at + 180) % 360 - 180) / wide) ** 2)
    return o


def lid_drop(sp, p, d=1):
    """上まぶたの縁が、まん中よりどれだけ下がるか(度)。p: まん中から左右への角度(度)。src/characters/fur.ts の lidDrop と同じ式"""
    p = np.asarray(p, float)
    if not sp['eye']['arch']:
        return 0.0 * p
    k = np.minimum(np.abs(p), 62) / 50
    (a, m), (b, n) = sp['eye']['arch']
    return np.where(p * d > 0, a * k ** m, b * k ** n)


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


def cord_height(sp, a):
    """革ひもの高さ。a: 首のまわりの角度(rad)。0 が正面。うなじは少し高く、正面は胸へ下がる"""
    f, b, c = np.maximum(0.0, np.cos(a)), np.maximum(0.0, -np.cos(a)), sp['cord']
    return c['y'] + c['back'] * b - c['front'] * f ** 1.4


def cord_path(sp, rig):
    """首の革ひも: 毛をかき分けて皮のすぐ上を一周する輪（作図の姿勢）"""
    from rig import Pose
    S = build(sp, rig, Pose(rig), parts=sp['cord']['over'], solid=True)
    a = 2 * np.pi * np.arange(CORD_N) / CORD_N
    o = np.stack([0 * a, cord_height(sp, a), np.full(CORD_N, sp['cord']['z'])], 1)
    d = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
    return wrap(o, d, S.eval, sp['cord']['gap'][0] + sp['cord']['gap'][1] * np.maximum(0.0, np.cos(a)) ** 2)


def wrap(o, d, height, want):
    """o から d の向きへ伸ばした点を、皮から want だけ浮いた、なめらかな輪にする。皮には沈めない"""
    t = np.full(len(d), 0.30)
    for _ in range(60):
        t -= (height(o + d * t[:, None]) - want) * 0.7
    for _ in range(40):
        t = (np.roll(t, 1) + 2 * t + np.roll(t, -1)) / 4
        t += np.maximum(want - height(o + d * t[:, None]), 0)
    return o + d * t[:, None]


def head(S, sp, th, no_eyes=False, no_mouth=False):
    k = sp['HS']
    H = lambda x, y, z: hp(sp, x, y, z)  # noqa: E731
    r = lambda *a: tuple(np.array(a) * k)  # noqa: E731

    def put(d, kind, bone, *a):
        if kind == 'ell':
            c, q, b, part = a
            S.ell(bone, H(d * c[0], c[1], c[2]), r(*q), b, part=part)
        else:
            p, q, r1, r2, b, part = a
            S.cone(bone, H(d * p[0], p[1], p[2]), H(d * q[0], q[1], q[2]), r1 * k, r2 * k, b, part=part)
    for row in sp['skull'].values():
        if row[0] == 'LR':
            for _, d in SIDES:
                for one in row[1:]:
                    put(d, *one)
        else:
            put(1, *row)
    e = sp['ear']
    for n, d in SIDES:
        S.ear(f'ear1_{n}', H(e['base'][0] * d, *e['base'][1:]), ear_frame(sp, d), e['L'] * k, e['w'] * k,
              e['cup0'], e['cup1'], e['t0'] * k, e['t1'] * k, e['bend'], e['k'], part=f'ear_{n}', wide=e['wide'], root=e['root'], lens=e['lens'], fold=ear_fold(sp, d, k), point=e['point'], nip=e['nip'])
    # 目のくぼみ
    if not no_eyes:
        for n, d in SIDES:
            c, R, rr = eye_fit(sp, d)
            S.ell('head', c, (rr * 1.075,) * 3, 0.014, part='head')              # まぶたの下の肉
            S.ell('head', c, (rr * 1.015,) * 3, 0.002, sign=-1, part='socket')
            t, b = np.radians(eye_open(sp, np.array([0.0, np.pi])) + 7)  # 上と下の縁。縁そのものは parts.lids の輪でかくす
            S.ell('head', c + R @ np.array([0, (np.sin(t) - np.sin(b)) / 2, (np.cos(t) + np.cos(b)) / 2]) * rr,
                  np.array([sp['eye']['cut'] or np.sin(t) * 1.005, (np.sin(t) + np.sin(b)) / 2 * 1.005, 0.90]) * rr, 0.004, R=R, sign=-1, part='socket')
            if sp['eye']['corner']:
                P = -d * np.radians(sp['eye']['corner'][1])
                q = np.radians(eye_open(sp, P, d) + 7 - 21)
                S.ell('head', c + R @ np.array([np.sin(P) * np.sin(q), np.cos(P) * np.sin(q), np.cos(q)]) * rr * 1.04, (rr * np.sin(np.radians(21)),) * 3, 0.004, sign=-1, part='socket')
    # 口
    if no_mouth:
        return
    q = sp['lip']
    jy, jz = sp['jaw_axis']
    S.mouth('head', sp['HC'], np.radians(th), [jy * k, jz * k, q['ax'] * k, q['cz'] * k, q['az'] * k, q['y0'] * k, q['y1'] * k,
                                               q['z0'] * k, q['z1'] * k, q['wave'] * k, q['curl'] * k, q['dip'], q['bow'],
                                               *((q['arc'][0] * k, q['arc'][1] * k, q['arc'][2], q['arc'][3] * k, q['arc'][4], q['arc'][5] * k, np.radians(q['arc'][6])) if q['arc'] else ())], 0.004)
    for bone, (c, a) in zip(('head', 'jaw'), sp['mouth']):
        S.ell(bone, H(*c), r(*a), 0.008, sign=-1, part='mouth')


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
    k = sp['HS'] * sp['nose_k']
    c = hp(sp, *sp['nose'])
    S = Shape(M)
    t = np.array(sp['nose_s'])
    o = lambda x, y, z: c + np.array([x, y, z]) * t * k  # noqa: E731
    r = lambda *a: tuple(np.array(a) * t * k)  # noqa: E731
    S.ell('head', o(0, 0.003, -0.002), r(0.0300, 0.0210, 0.0215), 0, part='nose')
    S.ell('head', o(0, -0.0125, 0.000), r(0.0165, 0.0145, 0.0185), 0.012, part='nose')
    for d in (1, -1):
        S.ell('head', o(d * 0.0180, -0.0035, 0.000), r(0.0135, 0.0145, 0.0180), 0.008, part='nose')
        S.ell('head', o(d * 0.0135, -0.0050, 0.0205), r(0.0062, 0.0062, 0.0085), 0.004, sign=-1, part='nostril')
        S.cone('head', o(d * 0.0155, -0.0052, 0.0200), o(d * 0.0285, -0.0040, 0.0075), 0.0036 * k, 0.0013 * k, 0.003, sign=-1, part='nostril')
    S.cone('head', o(0, 0.004, 0.0235), o(0, -0.026, 0.0180), 0.0011 * k, 0.0011 * k, 0.002, sign=-1, part='groove')
    return S
