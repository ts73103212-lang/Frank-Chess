"""猫の骨組みと造形。猫はすわった姿勢しかとらないので、すわった形をそのまま作る。寸法は設計書（tito.py, adriano.py）にある。

体の数字は、床から頭のてっぺんまで（耳は入れない）を 1 とする。頭の数字は、頭の中心 HC から測り、頭の横幅の半分 HS を 1 とする。
皮を張る姿勢では、前足だけを前へ持ち上げておく。下ろしたまま作ると、おなかの皮とつながってしまう。
"""
from __future__ import annotations
import numpy as np
from shape import Shape, frame, norm, rx, ry, rz
import rig as dog_rig

SIDES = (('L', 1), ('R', -1))


def hp(sp, x, y, z):
    return np.array(sp['HC']) + np.array([x, y, z], float) * sp['HS']


def ear_frame(sp, d):
    e = sp['ear']
    a, b, t = np.radians(e['out']), np.radians(e['back']), np.radians(e['turn'])
    return frame((d * np.sin(a), np.cos(a) * np.cos(b), -np.sin(b) * np.cos(a)), (d * np.sin(t), 0, np.cos(t)))


def lift(sp, d):
    """皮を張る姿勢での、前足の向き"""
    x, z = sp['arm']['lift']
    return rx(-x) @ rz(d * z)


def arm(sp, d, rest=False):
    """肩・ひじ・手首"""
    p = [np.array(q, float) * (d, 1, 1) for q in sp['arm']['at']]
    if rest:
        return p
    A = lift(sp, d)
    return [p[0] + A @ (q - p[0]) for q in p]


def spline(P, n):
    """点 P を通るなめらかな曲線を、等間隔の n 点で"""
    from scipy.interpolate import CubicSpline
    P = np.asarray(P, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    c = CubicSpline(s, P)
    f = c(np.linspace(0, s[-1], 400))
    u = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(f, axis=0), axis=1))])
    return np.stack([np.interp(np.linspace(0, u[-1], n), u, f[:, k]) for k in range(3)], 1)


TAIL = 7      # しっぽの骨の数


def tail_line(sp, n):
    return spline(sp['tail']['path'], n)


def bones(sp):
    h = lambda *p: hp(sp, *p)  # noqa: E731
    e = sp['ear']
    out = [('root', None, np.zeros(3)), ('hips', 'root', sp['hips']), ('spine', 'hips', sp['spine']), ('chest', 'spine', sp['chest']),
           ('neck', 'chest', sp['neck']), ('head', 'neck', sp['head']),
           ('jaw', 'head', h(0, *sp['jaw_axis'])), ('tongue', 'jaw', h(*sp['tongue'][0])), ('tongue2', 'tongue', h(*sp['tongue'][1])),
           ('fang_L', 'head', h(*sp['fang']['up'])), ('fang_R', 'head', h(-sp['fang']['up'][0], *sp['fang']['up'][1:])), ('teethD', 'jaw', h(0, *sp['fang']['down'][1:]))]
    for n, d in SIDES:
        m = np.array([d, 1, 1])
        b = np.array(e['base']) * m
        x, y = sp['eye']['c']
        out += [(f'ear1_{n}', 'head', h(*b)), (f'ear2_{n}', f'ear1_{n}', h(*b) + ear_frame(sp, d)[:, 1] * e['L'] * sp['HS'] * 0.42),
                (f'brow_{n}', 'head', h(x * d, y + 0.36, 0.78)), (f'cheek_{n}', 'head', h(x * d, y - 0.36, 0.82)), (f'lidU_{n}', 'head', np.zeros(3)), (f'lidD_{n}', 'head', np.zeros(3)),
                (f'lip_{n}', 'head', h(*(np.array(sp['corner']) * m))), (f'lipj_{n}', 'jaw', h(*(np.array(sp['corner']) * m))),
                (f'pad_{n}', 'head', h(*(np.array(sp['pad']) * m))), (f'whisk_{n}', f'pad_{n}', h(*(np.array(sp['pad']) * m)))]
    for n, d in SIDES:
        s, k, w = arm(sp, d)
        out += [(f'arm1_{n}', 'chest', s), (f'arm2_{n}', f'arm1_{n}', k), (f'hand_{n}', f'arm2_{n}', w), (f'foot_{n}', 'root', np.array(sp['foot']['at']) * (d, 1, 1))]
    P = tail_line(sp, TAIL + 1)
    out += [(f'tail{i + 1}', f'tail{i}' if i else 'hips', P[i]) for i in range(TAIL)]
    return out


class Rig(dog_rig.Rig):
    def __init__(self, sp):
        self.sp = sp
        self.list = bones(sp)
        self.names = [b[0] for b in self.list]
        self.parent = {n: p for n, p, _ in self.list}
        self.pos = {n: np.array(p, float) for n, _, p in self.list}
        for n, d in SIDES:      # まぶたは眼球の中心で回る
            c = eye_fit(sp, d)[0]
            self.pos[f'lidU_{n}'], self.pos[f'lidD_{n}'] = c.copy(), c.copy()


def eye_open(sp, P):
    """目の開きの縁の角度(度)。P: 目の正面から見た向き(rad)。0 が上、pi が下。横へ広げると、目尻のとがった形になる"""
    e = sp['eye']
    return e['open'] - e['low'] * np.maximum(0.0, -np.cos(P)) ** 1.5 + e['wide'] * np.abs(np.sin(P)) ** 3


_fit = {}


def eye_fit(sp, d):
    """眼球の中心・向き・半径。c は正面から見た目の開きの中心。顔の表面に合わせて奥行きを決める"""
    key = (sp['id'], d)
    if key not in _fit:
        S = Shape()
        head(S, sp, 0, no_eyes=True, no_mouth=True)
        y = sp['eye']
        R = ry(d * y['yaw']) @ rx(y['pitch'])
        rr = y['r'] * sp['HS']
        p = hp(sp, d * y['c'][0], y['c'][1], 1.8)
        for _ in range(120):
            p[2] -= S.eval(p[None])[0] * 0.7
        _fit[key] = (p - R[:, 2] * rr * (np.cos(np.radians(y['open'])) - y['out']), R, rr)
    return _fit[key]


def rows(S, sp, table, H, k):
    """('ell', 骨, 中心, 半径, なじみ, 部位[, 傾き]) / ('cone', 骨, 始点, 終点, 太さ, 太さ, なじみ, 部位)。'LR' は左右に1つずつ"""
    for row in table.values():
        for d in ((1, -1) if row[0] == 'LR' else (1,)):
            for kind, bone, *a in (row[1:] if row[0] == 'LR' else (row,)):
                b = bone.replace('_*', '_L' if d > 0 else '_R')
                if kind == 'ell':
                    c, r, m, part, *t = a
                    R = None if not t else (ry(t[0][1] * d) @ rx(t[0][0]) @ rz(t[0][2] * d))
                    S.ell(b, H(d * c[0], c[1], c[2]), np.array(r) * k, m * k, R=R, part=part)
                else:
                    p, q, r1, r2, m, part = a
                    S.cone(b, H(d * p[0], p[1], p[2]), H(d * q[0], q[1], q[2]), r1 * k, r2 * k, m * k, part=part)


def head(S, sp, th, no_eyes=False, no_mouth=False, ears=True):
    k = sp['HS']
    H = lambda x, y, z: hp(sp, x, y, z)  # noqa: E731
    rows(S, sp, sp['skull'], H, k)
    e = sp['ear']
    if ears:
        for n, d in SIDES:
            R = ear_frame(sp, d)
            b = H(e['base'][0] * d, *e['base'][1:])
            S.cat_ear(f'ear1_{n}', b, R, e['L'] * k, e['w'] * k, e['cup'][0], e['cup'][1], e['t'][0] * k, e['t'][1] * k, e['bend'], e['tip'], e['lean'] * d, e['k'] * k, part=f'ear_{n}')
            for u, dx, r in e.get('notch', {}).get(n, ()):     # 耳の切れこみ
                from shape import ear_half
                w = float(ear_half(u, e['w'], e['tip']))
                z0 = (e['cup'][0] + (e['cup'][1] - e['cup'][0]) * u) * w + e['bend'] * u * u * e['L']
                at = lambda q, y, z: b + R @ np.array([(q * w + e['lean'] * u * u * e['w']) * d, y * e['L'], z]) * k  # noqa: E731
                S.cone(f'ear1_{n}', at(1.25, u + 0.02, z0 * 1.3), at(1 - dx, u - 0.03, z0 * (1 - dx) ** 2), r * k, r * 0.12 * k, 0.012 * k, flat=3.0, up=R[:, 2], sign=-1, part='notch')
    if not no_eyes:
        for n, d in SIDES:
            c, R, rr = eye_fit(sp, d)
            S.ell('head', c, (rr * 1.075,) * 3, 0.10 * k, part='head')
            S.ell('head', c, (rr * 1.015,) * 3, 0.012 * k, sign=-1, part='socket')
            t, b = np.radians(eye_open(sp, np.array([0.0, np.pi])) + 7)
            w = np.sin(np.radians(min(88.0, float(eye_open(sp, np.array([np.pi / 2]))[0]) + 5)))
            S.ell('head', c + R @ np.array([0, (np.sin(t) - np.sin(b)) / 2, (np.cos(t) + np.cos(b)) / 2 * 0.96]) * rr,
                  np.array([w, (np.sin(t) + np.sin(b)) / 2 * 1.005, 0.92]) * rr, 0.028 * k, R=R, sign=-1, part='socket')
    if no_mouth:
        return
    q = sp['lip']
    jy, jz = sp['jaw_axis']
    S.cat_mouth('head', sp['HC'], np.radians(th), [x * k for x in (jy, jz, q['ax'], q['cz'], q['az'], q['y0'], q['y1'], q['z0'], q['z1'], q['curl'], q['wave'], q['low'])], 0.022 * k)
    for bone, (c, a) in zip(('head', 'jaw'), sp['mouth']):
        S.ell(bone, H(*c), np.array(a) * k, 0.05 * k, sign=-1, part='mouth')


def body(S, sp):
    rows(S, sp, sp['trunk'], lambda x, y, z: np.array([x, y, z], float), 1.0)
    f = sp['foot']
    for n, d in SIDES:      # 後ろ足の先
        o, k, R = np.array(f['at']) * (d, 1, 1), f['k'], ry(d * f['turn'])
        paw(S, f'foot_{n}', o * (1, 0, 1), R, k, f['toe'], 'foot')


TOES = (-0.0390, -0.0132, 0.0132, 0.0390)


def paw(S, bone, o, R, k, toe, part):
    """足先。o は足首の真下の床。指は、甲の中ほどから先まで続く細長い丸み"""
    at = lambda x, y, z: o + R @ np.array([x, y, z]) * k  # noqa: E731
    S.ell(bone, at(0, 0.036, 0.014), np.array([0.050, 0.037, 0.056]) * k, 0.030 * k, R=R, part=part)
    for x in TOES:
        S.cone(bone, at(x * 0.80, 0.040, 0.038), at(x, 0.0225, (0.090 - abs(x) * 0.55) * toe), 0.0180 * k, 0.0192 * k, 0.0030 * k, part=part)


def arms(S, sp):
    a = sp['arm']
    for n, d in SIDES:
        s, e, w = arm(sp, d)
        A = lift(sp, d)
        (r1, r2), (r3, r4) = a['r']
        S.cone(f'arm1_{n}', s, e, r1, r2, a['k'][0], flat=1.15, bone_b=f'arm2_{n}', part='arm')
        S.cone(f'arm2_{n}', e, w, r3, r4, a['k'][1], bone_b=f'hand_{n}', part='arm')
        rest = arm(sp, d, True)[2]
        o = w + A @ (np.array([rest[0] + d * a.get('toe_x', 0), 0, rest[2] + a['toe_z']]) - rest)
        paw(S, f'hand_{n}', o, A @ ry(d * a['turn']), a['paw'], 1.0, 'hand')


def build(sp, M=None, jaw=0.0, parts=('body', 'arms', 'head'), solid=False, ears=True):
    """solid=True は、口と目のくぼみを切り抜く前の形"""
    S = Shape(M)
    if 'body' in parts:
        body(S, sp)
    if 'arms' in parts:
        arms(S, sp)
    if 'head' in parts:
        head(S, sp, jaw, solid, solid, ears)
    return S


def nose_shape(sp, M=None):
    """小さな逆三角の鼻"""
    k = sp['HS'] * sp['nose']['k']
    c = hp(sp, *sp['nose']['at'])
    S = Shape(M)
    o = lambda x, y, z: c + np.array([x, y, z]) * k  # noqa: E731
    r = lambda *a: np.array(a) * k  # noqa: E731
    S.cone('head', o(-0.060, 0.022, -0.012), o(0.060, 0.022, -0.012), 0.050 * k, 0.050 * k, 0, part='nose')
    S.ell('head', o(0, 0.010, 0.000), r(0.092, 0.058, 0.066), 0.03 * k, part='nose')
    S.ell('head', o(0, -0.052, -0.012), r(0.036, 0.048, 0.056), 0.045 * k, part='nose')
    for d in (1, -1):
        S.ell('head', o(d * 0.082, -0.004, -0.020), r(0.040, 0.042, 0.054), 0.02 * k, part='nose')
        S.ell('head', o(d * 0.052, -0.024, 0.050), r(0.019, 0.015, 0.030), 0.014 * k, sign=-1, part='nostril')
        S.cone('head', o(d * 0.060, -0.022, 0.044), o(d * 0.108, -0.010, 0.006), 0.012 * k, 0.005 * k, 0.010 * k, sign=-1, part='nostril')
    S.cone('head', o(0, -0.030, 0.060), o(0, -0.110, 0.040), 0.005 * k, 0.005 * k, 0.008 * k, sign=-1, part='groove')
    return S
