"""毛の皮のほかの部品: まぶたと目の輪・しっぽの皮・鼻・舌・牙・ひげ・目玉。皮を張る姿勢で作る。"""
from __future__ import annotations
import numpy as np
import hard as H
from form import SIDES, eye_fit, eye_open, hp, nose_shape, tail_line
from groom import srgb, ss
from mesh import decimate
from parts import LID, Collect, lid_shell, ribbon
from shape import polygonize

RING = ((-2.0, 0.998), (0.2, 1.026), (1.8, 1.050), (4.5, 1.066), (8.0, 1.074), (13.0, 1.066), (24.0, 0.980))    # 目の輪の断面: 縁からの角度, 高さ。線は実行時に描く（src/characters/fur.ts）


def lids(sp, seg=36, grid=(6, 14)):
    """[(頂点, 法線, 面, 骨)] まぶたと、目のまわりの輪。毛と同じ材質で塗る"""
    out = []
    for m, d in SIDES:
        c, R, r = eye_fit(sp, d)
        for bone, a, b in ((f'lidU_{m}', 0, 95), (f'lidD_{m}', -95, 0)):
            v, n, f = lid_shell(r * LID, a, b, 82, *grid)
            out.append((v @ R.T + c, n @ R.T, f, bone))
        P = np.linspace(0, 2 * np.pi, seg + 1)[:-1]
        o = eye_open(sp, P)
        v = np.concatenate([np.stack([np.sin(P) * np.sin(t), np.cos(P) * np.sin(t), np.cos(t)], 1) * r * q for t, q in ((np.radians(o + a), q) for a, q in RING)])
        f = H.grid_faces(len(RING), seg, True)
        n = H.normals(v, f)
        if np.sum(n[seg * 3:seg * 4] @ np.array([0, 0, 1.0])) < 0:
            f, n = f[:, ::-1], -n
        out.append((v @ R.T + c, n @ R.T, f, 'head'))
    return out


def tail(sp, rings=21, seg=12):
    """しっぽの皮: (頂点, 法線, 面, 付け根 0 → 先 1, 先へ向かう向き)"""
    r0, L = sp['tail']['r'], tail_line(sp, 400)
    end = r0[-1] / np.sum(np.linalg.norm(np.diff(L, axis=0), axis=1))                  # 先の丸みの長さ
    t = np.concatenate([np.linspace(0, 1 - end, rings - 4), 1 - end * (1 - np.sin(np.radians([32, 60, 82, 90])))])
    P = np.stack([np.interp(t, np.linspace(0, 1, 400), L[:, k]) for k in range(3)], 1)
    r = np.interp(t, np.linspace(0, 1, len(r0)), r0) * np.sqrt(np.clip(1 - np.clip((t - 1 + end) / end, 0, 1) ** 2, 1e-4, 1))
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    up = np.array([0.0, 0.3, 1.0])
    v, n, d, s = [], [], [], []
    for i in range(rings):
        up = up - T[i] * np.dot(up, T[i])
        up /= np.linalg.norm(up)
        q = np.cross(T[i], up)
        for k in range(seg):
            a = 2 * np.pi * k / seg
            o = q * np.cos(a) + up * np.sin(a)
            v.append(P[i] + o * r[i])
            n.append(o)
            d.append(T[i])
            s.append(t[i])
    f = H.grid_faces(rings, seg, True)
    v, n = np.array(v), np.array(n)
    n = H.normals(v, f)
    n[-seg:] = T[-1] * np.sign(np.sum(n[seg:2 * seg] * (v - np.repeat(P, seg, 0))[seg:2 * seg]))     # 先の1点
    if np.sum(n * (v - np.repeat(P, seg, 0))) < 0:
        f, n = f[:, ::-1], -n
    return v, n, f, np.array(s), np.array(d)


def whiskers(sp):
    """[(骨, 点の並び, 根もとの太さ)] 口ひげと、目の上のひげ"""
    k, w = sp['HS'], sp['whisker']
    out = []
    for m, d in SIDES:
        for x, y, z, el, back, ln, sag in w['hairs']:
            t = np.linspace(0, 1, 7)
            a, b = np.radians(el), np.radians(back)
            dr = np.array([np.cos(a) * np.cos(b), np.sin(a), -np.cos(a) * np.sin(b)])
            L = np.array([x, y, z]) + dr * (ln * t)[:, None] + np.array([0, -1.0, -0.25]) * (sag * t ** 2)[:, None]
            out.append((f'whisk_{m}', np.array([hp(sp, d * q[0], q[1], q[2]) for q in L]), w['r'] / sp['scale']))
        for x, y, z, el, back, ln, sag in w['brow']:
            t = np.linspace(0, 1, 6)
            a, b = np.radians(el), np.radians(back)
            dr = np.array([np.cos(a) * np.cos(b), np.sin(a), -np.cos(a) * np.sin(b)])
            L = np.array([x, y, z]) + dr * (ln * t)[:, None] + np.array([0.5, -0.6, -0.6]) * (sag * t ** 2)[:, None]
            out.append((f'brow_{m}', np.array([hp(sp, d * q[0], q[1], q[2]) for q in L]), 0.7 * w['r'] / sp['scale']))
    return out


def tongue(sp):
    """舌。まんなかに溝。奥は口の床へ沈む"""
    T, k = sp['tongue'], sp['HS']
    z0, z1, wd = T[0][2] - 0.10, sp['tongue_tip'], 0.150
    ts = np.array([0, 0.18, 0.36, 0.54, 0.70, 0.82, 0.91, 0.97, 1.0])
    nx = 7
    top, bot = [], []
    for t in ts:
        z = z0 + (z1 - z0) * t
        w = wd * np.sqrt(max(0.0, 1 - max(0.0, (t - 0.62) / 0.38) ** 2.2))
        y = np.interp(z, (T[0][2], T[1][2]), (T[0][1], T[1][1]))
        for q in np.linspace(-1, 1, nx):
            e = np.sqrt(max(0.0, 1 - q * q)) * np.sqrt(max(0.0, 1 - max(0.0, (t - 0.75) / 0.25) ** 2))
            top.append((q * w, y + 0.045 * e ** 0.8 - 0.020 * np.exp(-(q / 0.2) ** 2) * min(1, 3 * (1 - t)), z))
            bot.append((q * w, y - 0.045 * e, z))
    V = np.array(top + bot)
    o, f = len(top), []
    for i in range(len(ts) - 1):
        for q in range(nx - 1):
            a = i * nx + q
            f += [(a, a + nx, a + 1), (a + 1, a + nx, a + nx + 1), (o + a, o + a + 1, o + a + nx), (o + a + 1, o + a + nx + 1, o + a + nx)]
    f = np.array(f)
    V = np.array(sp['HC']) + V * k
    n = H.normals(V, f)
    t = np.repeat(np.concatenate([ts, ts]), nx)
    g = np.exp(-(V[:, 0] / (0.02 * k)) ** 2) * (np.arange(len(V)) < o)
    c = srgb('#F2918A') + (srgb('#B84A48') - srgb('#F2918A')) * np.clip(1 - 1.5 * t + 0.45 * g, 0, 1)[:, None]
    w2 = ss(0.45, 0.75, t)
    return V, n, np.concatenate([c, np.full((len(V), 1), 0.30)], 1), f, np.stack([1 - w2, w2], 1)


def tooth(at, r, h, tip=(0, -1, 0.05), seg=6):
    v, n, f, _ = H.lathe([(r, 0.0), (r * 0.95, h * 0.35), (r * 0.62, h * 0.78), (0.0, h)], at, axis=tip, seg=seg)
    return v, n, f


def build(sp, rig, bind, names):
    C = Collect(rig, bind, names)
    k = sp['HS']
    # 鼻
    N, c, g = nose_shape(sp), hp(sp, *sp['nose']['at']), sp['nose']['k']
    v, f = polygonize(N, c - 0.22 * k * g, c + 0.22 * k * g, 0.009 * k * g)
    v, f = decimate(v, f, 420)
    v = N.snap(v, 3)
    f = f[v[f].mean(1)[:, 2] > c[2] - 0.055 * k * g]
    n = N.grad(v)
    dark = np.clip(1 - N.carve(v, 'nostril') / (0.016 * k), 0, 1)
    base, top = (srgb(x) for x in sp['coat']['nose'])
    lit = np.clip(0.5 + 0.5 * n[:, 1], 0, 1)[:, None]
    C.add(v, n, np.concatenate([(base + (top - base) * lit ** 1.5) * (1 - 0.80 * dark)[:, None], (0.22 * (1 - dark))[:, None]], 1), f, 'head')
    v, n, c4, f, w = tongue(sp)
    C.add(v, n, c4, f, None, w, ['tongue', 'tongue2'])
    white = (*srgb('#FFF8EA'), 0.35)
    F = sp['fang']
    for m, d in SIDES:
        C.add(*_t(tooth(hp(sp, F['up'][0] * d, F['up'][1], F['up'][2]), F['r'] * k, F['len'] * k), white), f'fang_{m}')
        C.add(*_t(tooth(hp(sp, F['down'][0] * d, F['down'][1], F['down'][2]), F['r'] * 0.8 * k, F['len'] * 0.6 * k, (0, 1, 0.05)), white), 'teethD')
    for bone, L, r in whiskers(sp):
        t = np.linspace(0, 1, len(L))
        w = r * (1 - 0.80 * t)
        v, n, f = ribbon(L, w, w, np.tile([0.0, 1.0, 0.1], (len(L), 1)), 3)
        C.add(v, n * 0.05 + np.array([0, 0.75, 0.65]), (*srgb(sp['coat']['whisker']), 0.0), f, bone)
    return C


def _t(vnf, c):
    v, n, f = vnf
    return v, n, c, f


def eyes(sp, rig, rings=6, seg=22):
    """左右の目玉をひとつのメッシュに。戻り値 (頭の骨から見た位置, 目の座標での向き, 面, 右目=1)"""
    V, N, F, E, k = [], [], [], [], 0
    top = float(np.max(eye_open(sp, np.linspace(0, 6.28, 60)))) + 9
    T, P = np.radians(np.linspace(0, top, rings + 1))[1:], 2 * np.pi * np.arange(seg) / seg
    d = np.array([(0, 0, 1)] + [(np.sin(t) * np.cos(p), np.sin(t) * np.sin(p), np.cos(t)) for t in T for p in P])
    f = [(0, 1 + i, 1 + (i + 1) % seg) for i in range(seg)]
    for i in range(rings - 1):
        for j in range(seg):
            a, b = 1 + i * seg + j, 1 + i * seg + (j + 1) % seg
            f += [(a, a + seg, b), (b, a + seg, b + seg)]
    for i, (_, s) in enumerate(SIDES):
        c, R, r = eye_fit(sp, s)
        V.append(d * r @ R.T + c - rig.pos['head'])
        N.append(d)
        F.append(np.array(f) + k)
        E.append(np.full(len(d), float(i)))
        k += len(d)
    return np.concatenate(V), np.concatenate(N), np.concatenate(F), np.concatenate(E)
