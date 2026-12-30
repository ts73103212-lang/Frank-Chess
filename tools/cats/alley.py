"""街の背景にいる猫3匹を、1つの cats.glb に作る: 香箱ずわり(loaf)・丸まって眠る(sleep)・行儀よくすわる(sit)。

使い方: python alley.py
遠くから小さく見えるだけなので、絵は1枚も使わない。体の色と柄は頂点に、目・鼻・口は実行時に頭の座標で描く（src/characters/alleyCats.ts）。
長さは m。床が y=0、+Z が正面、+X が「本人の左」。
"""
from __future__ import annotations
import json
import os
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '../dogs')]
import hard as H  # noqa: E402
import make  # noqa: E402
import mesh as M  # noqa: E402
from form import spline  # noqa: E402
from glb import F32, Glb, I8, U8  # noqa: E402
from groom import mix, srgb, ss  # noqa: E402
from noise import fbm3  # noqa: E402
from paint import ambient  # noqa: E402
from shape import Shape, ear_half, polygonize, rx, ry, rz  # noqa: E402

unit = make.unit
LIMIT = 1500            # 1匹の三角形の数
FURMAX = 0.040          # 頂点の 1.0 が表す毛の長さ(m)
EAR = dict(base=(0.60, 0.60, -0.06), out=25, back=8, turn=22, L=0.98, w=0.48, tip=0.74, cup=0.52)


def ell(S, part, c, r, k=0.03, R=None):
    S.ell('b', np.array(c, float), np.array(r, float), k, R=R, part=part)


def cone(S, part, a, b, r1, r2, k=0.03):
    S.cone('b', np.array(a, float), np.array(b, float), r1, r2, k, part=part)


def tail(S, P, r, k=0.010):
    """P を通るしっぽ。r は付け根から先まで。戻り値は、なめらかな道すじ"""
    L = spline(P, 15)
    q = np.interp(np.linspace(0, 1, 15), np.linspace(0, 1, len(r)), r)
    for i in range(14):
        cone(S, 'tail', L[i], L[i + 1], q[i], q[i + 1], k if i == 0 else 0.004)
    return spline(P, 80)


def skull(S, o, R, k):
    """頭。長さは、頭の横幅の半分を 1 とする"""
    at = lambda x, y, z: np.array(o) + R @ (np.array([x, y, z], float) * k)  # noqa: E731
    e = lambda part, c, r, m: ell(S, part, at(*c), np.array(r) * k, m * k, R)  # noqa: E731
    e('head', (0, 0.11, -0.05), (0.98, 0.76, 0.84), 0.30)
    for d in (1, -1):
        e('head', (0.58 * d, -0.26, 0.20), (0.48, 0.42, 0.52), 0.25)
        e('head', (0.19 * d, -0.36, 0.82), (0.26, 0.19, 0.25), 0.12)
    e('head', (0, -0.54, 0.64), (0.27, 0.16, 0.27), 0.12)
    cone(S, 'head', at(0, 0.14, 0.58), at(0, -0.14, 0.90), 0.27 * k, 0.15 * k, 0.18 * k)
    e('head', (0, -0.19, 1.01), (0.105, 0.070, 0.070), 0.04)


def ears(o, R, k):
    """耳は薄いので、皮とは別に面を張る。[(点, 向き, 面, 付け根 0 → 先 1, 内側の桃色 0..1, 左=1/右=-1)]"""
    out = []
    a, b, t = np.radians(EAR['out']), np.radians(EAR['back']), np.radians(EAR['turn'])
    us, w, L = (-0.14, 0.30, 0.62, 0.86), EAR['w'], EAR['L']
    for d in (1, -1):
        up = unit(np.array([d * np.sin(a), np.cos(a) * np.cos(b), -np.sin(b) * np.cos(a)]))
        fr = unit(np.array([d * np.sin(t), 0, np.cos(t)]) - up * np.dot(up, [d * np.sin(t), 0, np.cos(t)]))
        E = np.stack([np.cross(up, fr), up, fr], 1)
        for front in (True, False):
            cols = (-1, -0.62, 0, 0.62, 1) if front else (-1, 0, 1)
            V, U, K = [], [], []
            for u in us:
                W = float(ear_half(u, w, EAR['tip']))
                for s in cols:
                    z = EAR['cup'] * W * s * s - (0 if front else 0.20 * (1 - s * s) * (1 - 0.6 * max(u, 0)))
                    V.append((s * W, u * L, z))
                    U.append(max(u, 0))
                    K.append((1 - ss(0.62, 0.98, abs(s))) * ss(0.95, 0.75, u) if front else 0.0)
            V.append((0, L, 0.02))
            U.append(1.0)
            K.append(0.0)
            n, f = len(cols), []
            for i in range(len(us) - 1):
                for j in range(n - 1):
                    p, q = i * n + j, (i + 1) * n + j
                    f += [(p, p + 1, q), (p + 1, q + 1, q)]
            top, i = len(V) - 1, (len(us) - 1) * n
            f += [(i + j, i + j + 1, top) for j in range(n - 1)]
            f = np.array(f)
            V = np.array(o) + ((np.array(V) @ E.T) + np.array(EAR['base']) * (d, 1, 1)) @ R.T * k
            nn = H.normals(V, f)
            if np.sum(nn @ (R @ fr)) * (1 if front else -1) < 0:
                f, nn = f[:, ::-1], -nn
            out.append((V, nn, f, np.array(U), np.array(K), d, R @ up))
    return out


def loaf():
    """クリーム色。前足を胸の下へしまい、頭を上げている"""
    S = Shape()
    ell(S, 'body', (0, 0.108, -0.050), (0.122, 0.108, 0.180), 0)
    ell(S, 'body', (0, 0.112, 0.085), (0.098, 0.106, 0.090), 0.05)
    for d in (1, -1):
        ell(S, 'body', (0.086 * d, 0.076, -0.120), (0.066, 0.076, 0.096), 0.022, rx(-8))
        ell(S, 'body', (0.062 * d, 0.066, 0.105), (0.046, 0.062, 0.062), 0.030)
        ell(S, 'paw', (0.040 * d, 0.017, 0.146), (0.040, 0.017, 0.030), 0.014, ry(-24 * d))
        ell(S, 'paw', (0.108 * d, 0.015, -0.036), (0.024, 0.015, 0.040), 0.010, ry(12 * d))
    cone(S, 'neck', (0, 0.150, 0.070), (0, 0.232, 0.128), 0.074, 0.066, 0.045)
    T = tail(S, ((0.0, 0.050, -0.205), (-0.070, 0.030, -0.232), (-0.142, 0.024, -0.165), (-0.160, 0.024, -0.050), (-0.128, 0.023, 0.060), (-0.085, 0.022, 0.125)), (0.026, 0.024, 0.023, 0.017))
    return dict(S=S, head=((0, 0.268, 0.146), rx(-2), 0.086), tail=T, box=((-0.24, -0.02, -0.29), (0.20, 0.42, 0.30)), pivot=(0, 0.215, 0.105),
                base='#E6BD88', pale='#FFF1DC', mark='#C98B48', iris='#9DB84C', nose='#E48E86', ear='#F0B4A2', lid=0.46, stripe=1,
                back=(0, 0.25, -1.0), breath=(0.0045, 0.42))


def sit():
    """白黒。前足をそろえてすわり、しっぽを足もとに巻く"""
    S = Shape()
    ell(S, 'body', (0, 0.070, -0.055), (0.078, 0.070, 0.082), 0)
    ell(S, 'body', (0, 0.140, -0.036), (0.062, 0.078, 0.064), 0.03)
    ell(S, 'body', (0, 0.212, 0.000), (0.056, 0.066, 0.054), 0.03)
    for d in (1, -1):
        ell(S, 'body', (0.060 * d, 0.062, -0.022), (0.035, 0.062, 0.070), 0.016, rx(-12))
        cone(S, 'leg', (0.034 * d, 0.200, 0.020), (0.029 * d, 0.034, 0.052), 0.029, 0.0185, 0.016)
        ell(S, 'paw', (0.029 * d, 0.018, 0.064), (0.0235, 0.018, 0.031), 0.010)
        ell(S, 'paw', (0.080 * d, 0.015, 0.022), (0.023, 0.015, 0.036), 0.010, ry(18 * d))
    cone(S, 'neck', (0, 0.245, 0.004), (0, 0.318, 0.012), 0.047, 0.050, 0.030)
    T = tail(S, ((0.0, 0.030, -0.120), (0.070, 0.022, -0.128), (0.122, 0.020, -0.060), (0.126, 0.020, 0.030), (0.080, 0.019, 0.092), (0.012, 0.019, 0.112)), (0.020, 0.019, 0.019, 0.015))
    return dict(S=S, head=((0, 0.362, 0.026), rx(2), 0.083), tail=T, box=((-0.15, -0.02, -0.19), (0.19, 0.50, 0.17)), pivot=(0, 0.300, 0.010),
                base='#1F1D25', pale='#33303A', mark='#FBF5EA', iris='#E0B33C', nose='#D98A86', ear='#C98F88', lid=0.20, stripe=0,
                back=(0, -1.0, -0.25), breath=(0.0030, 0.36))


def sleep():
    """灰色のとら。輪になって、しっぽを鼻先まで回して眠る"""
    S = Shape()
    ring = lambda a, r, y: (r * np.cos(np.radians(a)), y, r * np.sin(np.radians(a)))  # noqa: E731
    A = (172, 205, 240, 275, 310, 345, 378, 402)
    r = (0.062, 0.076, 0.086, 0.090, 0.088, 0.080, 0.066, 0.054)
    for i in range(7):
        cone(S, 'body', ring(A[i], 0.106, r[i] * 0.94), ring(A[i + 1], 0.106, r[i + 1] * 0.94), r[i], r[i + 1], 0.030)
    ell(S, 'body', (-0.122, 0.060, 0.034), (0.052, 0.060, 0.080), 0.030, ry(-14))           # もも
    ell(S, 'body', (-0.010, 0.040, 0.040), (0.080, 0.040, 0.085), 0.030)                       # 輪のまんなかの、おなか
    ell(S, 'paw', (-0.062, 0.020, 0.128), (0.020, 0.018, 0.046), 0.012, ry(64))
    ell(S, 'paw', (0.020, 0.022, 0.152), (0.050, 0.021, 0.024), 0.012, ry(-8))
    T = tail(S, ((-0.140, 0.034, -0.030), (-0.182, 0.026, 0.050), (-0.160, 0.024, 0.130), (-0.085, 0.023, 0.182), (0.010, 0.022, 0.198), (0.078, 0.021, 0.176)), (0.027, 0.025, 0.025, 0.020))
    R = ry(-24) @ rz(-17) @ rx(3)
    return dict(S=S, head=((0.046, 0.096, 0.098), R, 0.084), tail=T, box=((-0.24, -0.02, -0.23), (0.23, 0.27, 0.25)), pivot=(0.085, 0.070, 0.040),
                base='#8A837A', pale='#DDD4C6', mark='#46413B', iris='#A9B24C', nose='#C87F7A', ear='#D9A296', lid=1.0, stripe=1,
                back=None, breath=(0.0060, 0.24))


RECIPES = dict(loaf=loaf, sleep=sleep, sit=sit)


def groom(name, c, v, n, part, s):
    """頂点ごとの (下地の色, 柄までの距離, 縞の位相, 毛の長さ, 毛の流れ)。part: 部位の重み / s: しっぽの付け根 0 → 先 1（しっぽ以外は -1）"""
    o, R, k = c['head']
    q = (v - np.array(o)) @ R / k
    N = len(v)
    big = fbm3(v.astype(np.float32), 22.0, 2, 4.0) * 2 - 1
    hd, tl, paw = part['head'], part['tail'], part['paw']
    base, pale = srgb(c['base']), srgb(c['pale'])
    zero = np.zeros(N)
    w, d, ph = zero.copy(), zero.copy(), zero.copy()
    over = np.degrees(np.arctan2(v[:, 0], v[:, 1] - 0.05))
    if name == 'loaf':
        w = np.maximum(hd * ss(0.10, -0.32, q[:, 1]) * ss(0.1, 0.6, q[:, 2]), np.maximum(paw, ss(0.05, 0.13, v[:, 2]) * ss(0.20, 0.10, v[:, 1]) * (1 - hd)))
        ph = v[:, 2] * 21 + 0.7 * big
        d = 0.55 * ss(0.05, 0.16, v[:, 1]) * ss(80, 45, np.abs(over)) * (1 - hd) * (1 - tl) * ss(0.13, 0.04, v[:, 2])
        ph, d = np.where(tl > 0.5, s * 5.5, ph), np.where(tl > 0.5, 0.65, d)
    elif name == 'sit':
        th = np.degrees(np.arctan2(np.abs(v[:, 0]), v[:, 2] + 0.035))
        bib = np.interp(v[:, 1], (0.0, 0.08, 0.16, 0.24, 0.30), (70, 46, 40, 44, 60)) - th                      # 胸の白。角度(度)で測る
        d = np.where(hd > 0.5, 0, bib / 22)
        d = np.maximum(d, np.maximum(paw, 0) * ss(0.050, 0.030, v[:, 1]) * 1.0 - 0.0)
        leg = part['leg']
        d = np.where(leg > 0.5, np.maximum(d, (0.115 + 0.01 * big - v[:, 1]) / 0.05), d)
        d = np.where(tl > 0.5, (s - 0.80) / 0.12, d)
        d = np.where((tl < 0.5) & (paw < 0.5) & (leg < 0.5) & (v[:, 2] < -0.02), -1, d)
    else:
        a = (np.degrees(np.arctan2(v[:, 2], v[:, 0])) - 130) % 360 + 130            # 背骨にそった角度。つなぎ目は、頭と尻のあいだ
        out = np.hypot(v[:, 0], v[:, 2]) - 0.106                                    # 輪の外側ほど大きい
        ph = a * 0.040 + 0.55 * big + 4.0 * np.maximum(out, 0)
        d = 0.88 * ss(-0.045, 0.010, out + 0.45 * (v[:, 1] - 0.09)) * (1 - hd) * (1 - paw)
        ph, d = np.where(tl > 0.5, s * 6.0, ph), np.where(tl > 0.5, 0.85, d)
        w = np.maximum(0.9 * hd * ss(0.05, -0.32, q[:, 1]) * ss(0.1, 0.6, q[:, 2]), np.maximum(0.7 * paw, 0.55 * ss(-0.02, -0.07, out) * (1 - hd) * (1 - tl)))
    col = mix(np.broadcast_to(base, (N, 3)), pale, np.clip(w + 0.05 * big, 0, 1)) * (1 + 0.05 * big)[:, None]
    # ---- 毛の長さ(m)と流れ
    face = np.linalg.norm((q - np.array([0, -0.1, 0.9])) / np.array([0.85, 0.75, 0.7]), axis=1)
    L = 0.0185 * (1 + 0.30 * big)
    L = L + (0.0075 * ss(0.10, 0.16, v[:, 2]) * ss(0.05, 0.12, v[:, 1]) if name == 'loaf' else 0.0090 * ss(0.02, 0.05, v[:, 2]) * ss(0.13, 0.20, v[:, 1]) if name == 'sit' else 0.003)
    hl = 0.0042 + 0.0062 * ss(0.65, 1.20, face) + 0.0110 * ss(0.60, 0.95, np.abs(q[:, 0])) * ss(0.25, -0.20, q[:, 1]) * ss(0.85, 0.35, q[:, 2])
    L = L * (1 - hd) + hl * hd
    L = L * (1 - tl) + 0.0170 * tl
    L = L * (1 - paw) + 0.0045 * paw
    if 'leg' in part:
        L = L * (1 - part['leg']) + np.interp(v[:, 1], (0.03, 0.18), (0.0055, 0.0130)) * part['leg']
    L = L * ss(0.0, 0.012, v[:, 1] + 0.010 * np.clip(n[:, 1] + 0.6, 0, 1))               # 床に着く所は短く
    if c['back'] is None:
        f = np.stack([v[:, 2], np.full(N, -0.03), -v[:, 0]], 1)                            # 輪にそって、頭から尻へ
        f = unit(f) + np.array([0, -0.25, 0])
    else:
        f = np.broadcast_to(np.array(c['back'], float), (N, 3)) + np.stack([np.sign(v[:, 0]) * ss(0.01, 0.05, np.abs(v[:, 0])) * 0.3, np.full(N, -0.35), zero], 1)
    hf = (unit(q - np.array([0, -0.2, 1.02])) + ss(0.45, 0.85, np.abs(q[:, 0]))[:, None] * np.array([0, -0.5, -0.1])) @ R.T
    f = f * (1 - hd)[:, None] + hf * hd[:, None]
    j = np.argmin(np.linalg.norm(v[:, None] - c['tail'][None], axis=2), 1) if len(v) else 0
    td = unit(np.gradient(c['tail'], axis=0))[j]
    f = np.where((tl > 0.5)[:, None], td, f)
    f = np.where((paw > 0.5)[:, None], np.array([0, -0.2, 1.0]) if name != 'sleep' else np.array([0.3, -0.2, 1.0]), f)
    f = unit(f - n * np.sum(f * n, 1, keepdims=True))
    return np.clip(col, 0, 1), np.clip(d, -2, 2), ph, np.maximum(L, 0), f


def build(name, g, mat):
    c = RECIPES[name]()
    S, (o, R, k) = c['S'], c['head']
    o = np.array(o, float)
    skull(S, o, R, k)
    v, f = polygonize(S, *c['box'], 0.0036)
    v, f = M.keep_largest(v, f)
    fl = v[:, 1] < 0.0015                       # 床より下は平らにつぶす
    v[fl, 1] = 0.0

    def fine(v):
        q = (v - o) @ R / k
        w = 0.85 * np.clip(1.35 - np.linalg.norm((q - np.array([0, -0.15, 0.80])) / np.array([0.85, 0.70, 0.60]), axis=1), 0, 1)
        names, D = S.nearest(v, 5)
        for b, x in (('head', 0.30), ('paw', 0.42), ('tail', 0.34), ('leg', 0.30)):
            if b in names:
                w = np.maximum(w, x * (D[:, names.index(b)] < 0.004))
        return np.where(v[:, 1] < 0.002, 0.02, np.maximum(w, 0.14))
    E = ears(o, R, k)
    v, f = make.thin(v, f, LIMIT - sum(len(e[2]) for e in E) - 36, fine, 0.02)
    v[:, 1] = np.maximum(v[:, 1], 0)
    f = f[~(v[f][:, :, 1] < 0.0012).all(1)]     # 床に着いた面は見えない
    v, f = M.compact(v, f)[:2]
    w = v.copy()
    free = v[:, 1] > 0.004
    w[free] = S.snap(v[free], 2, 0.9)
    v, n = w, S.grad(w)
    names, D = S.nearest(v, 5)
    W = np.exp(-(D - D.min(1, keepdims=True)) / 0.006)
    W /= W.sum(1, keepdims=True)
    part = {b: W[:, i] for i, b in enumerate(names)}
    part.setdefault('leg', np.zeros(len(v)))
    T = c['tail']
    near = np.argmin(np.linalg.norm(v[:, None] - T[None], axis=2), 1) / (len(T) - 1)
    s = np.where(part['tail'] > 0.5, near, -1.0)
    col, d, ph, L, comb = groom(name, c, v, n, part, s)
    if c['stripe']:             # しっぽと胴、胴の輪のつなぎ目では縞の数がとぶ。そこにかかる面には縞を描かない
        d[np.unique(f[np.ptp(ph[f], axis=1) > 1.2])] = 0
    ao = np.clip(ambient(S, v, n, 0.07), 0, 1) * (0.55 + 0.45 * ss(-0.01, 0.05, v[:, 1] + 0.03 * np.clip(n[:, 1], 0, 1)))
    # 頭の動きは首でなじませる
    A = M.adjacency(f, len(v))
    deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)
    h = part['head'].copy()
    for _ in range(5):
        h = 0.5 * h + 0.5 * (A @ h) / deg
    h = np.where((v - o) @ R[:, 1] > -0.30 * k, np.maximum(h, part['head']), h)
    q = (v - o) @ R / k
    breath = (part['body'] + 0.6 * part.get('neck', 0)) * ss(0.01, 0.06, v[:, 1])
    rig = np.stack([breath, h, np.zeros(len(v)), np.where(s >= 0, np.maximum(s, 0) ** 1.6, 0)], 1)
    # ---- 耳を足す
    V, N, F, C, AO, RIG, MK, FU = [v], [n], [f], [col], [ao], [rig], [np.stack([d, ph], 1)], [np.concatenate([comb, L[:, None]], 1)]
    m = len(v)
    pink, dark, base, pale = srgb(c['ear']), srgb(c['ear']) * 0.62, srgb(c['base']), srgb(c['pale'])
    for ev, en, ef, u, inn, side, up in E:
        V.append(ev); N.append(en); F.append(ef + m)
        fur0 = mix(np.broadcast_to(base, ev.shape), pale, 0.0)
        C.append(mix(fur0, mix(np.broadcast_to(dark, ev.shape), pink, ss(0.0, 0.6, u)), inn))
        AO.append(0.55 + 0.45 * ss(-0.05, 0.45, u))
        RIG.append(np.stack([np.zeros(len(ev)), np.ones(len(ev)), 0.5 * u ** 1.3 * 0.98 + (0.5 if side < 0 else 0.0), np.zeros(len(ev))], 1))
        MK.append(np.tile([-1.0 if not c['stripe'] else 0.0, 0.0], (len(ev), 1)))
        t = unit(up - en * np.sum(up * en, 1, keepdims=True))
        FU.append(np.concatenate([t, ((1 - inn) * 0.0050 + 0.004 * ss(0.2, 0.0, u))[:, None]], 1))
        m += len(ev)
    # ---- ひげ。両面から見えるように、裏返しを重ねる
    for d in (1, -1):
        for x, y, z, el, bk in ((0.30, -0.33, 0.86, 12, 20), (0.33, -0.38, 0.84, -2, 24), (0.30, -0.43, 0.84, -16, 22)):
            a, b = np.radians(el), np.radians(bk)
            p, t = np.array([d * x, y, z]), np.array([d * np.cos(a) * np.cos(b), np.sin(a), -np.cos(a) * np.sin(b)])
            ev = o + np.array([p + [0, 0.011, 0], p - [0, 0.011, 0], p + t * 0.95 + [0, -0.10, 0]]) @ R.T * k
            V.append(ev); N.append(np.tile(R @ unit(np.array([d * 0.4, 0.6, 0.7])), (3, 1))); F.append(np.array([[0, 1, 2], [0, 2, 1]]) + m)
            C.append(np.ones((3, 3))); AO.append(np.ones(3)); RIG.append(np.tile([0, 1.0, 0, 0], (3, 1))); MK.append(np.tile([-9.0, 0.0], (3, 1))); FU.append(np.zeros((3, 4)))
            m += 3
    v, n, f, col, ao, rig, mk, fur = (np.concatenate(x) for x in (V, N, F, C, AO, RIG, MK, FU))
    src, tri, uv, per = M.unwrap(v, f, lambda q: np.ones(len(q)), margin=0.004)
    v, n, col, ao, rig, mk, fur = (x[src] for x in (v, n, col, ao, rig, mk, fur))
    # 毛は、流れに沿って寝かせる。長さは FURMAX を 1 とする
    lean = np.where(rig[:, 3] > 0, 0.70, 0.80)[:, None]
    fur = np.concatenate([fur[:, :3] * lean, np.clip(fur[:, 3:] / FURMAX, 0, 1)], 1)
    i8 = lambda x: (np.round(np.clip(x, -1, 1) * 127).astype(np.int8), I8, True)  # noqa: E731
    u8 = lambda x: (np.round(np.clip(x, 0, 1) * 255).astype(np.uint8), U8, True)  # noqa: E731
    mesh = g.mesh(name, [g.prim(v, tri, mat, n, uv, np.concatenate([col, ao[:, None]], 1), extra={'_RIG': u8(rig), '_FUR': i8(fur), '_MARK': (mk.astype(np.float32), F32, False)}, ntype=I8)])
    face = np.eye(4)
    face[:3, :3], face[:3, 3] = R.T / k, -R.T @ o / k
    top = float(v[:, 1].max())
    extras = dict(face=[round(float(x), 6) for x in face.T.ravel()], head=[round(float(x), 4) for x in o], pivot=list(c['pivot']), per=round(per, 4), mark=c['mark'], iris=c['iris'], nose=c['nose'],
                  lid=c['lid'], stripe=c['stripe'], breath=list(c['breath']), height=round(top, 4), size=k,
                  foot=[round(float(x), 3) for x in (*(v[v[:, 1] < 0.05][:, [0, 2]].min(0)), *(v[v[:, 1] < 0.05][:, [0, 2]].max(0)))])
    print(f'{name}: {len(tri)} 面, {len(v)} 点, 高さ {top:.3f} m, 幅 {np.ptp(v[:, 0]):.3f} 奥行き {np.ptp(v[:, 2]):.3f}, 毛 {fur[:, 3].max() * FURMAX * 1000:.0f} mm', flush=True)
    if len(tri) > LIMIT:
        raise SystemExit(f'{name} の面が多すぎる')
    return g.node(name=name, mesh=mesh, extras=extras)


if __name__ == '__main__':
    g = Glb()
    mat = g.material(name='alley', pbrMetallicRoughness={'metallicFactor': 0, 'roughnessFactor': 1})
    g.j['scenes'][0]['nodes'] = [build(x, g, mat) for x in RECIPES]
    path = os.path.join(make.OUT, 'cats.glb')
    print(f'{path} {g.save(path) / 1024:.0f} KB')
