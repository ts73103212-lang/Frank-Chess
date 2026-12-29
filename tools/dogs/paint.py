"""色のテクスチャ。毛の色分け・耳の内側・くちびる・口の中・目のふち・大きな陰を、立体の位置から塗る。"""
from __future__ import annotations
import numpy as np
import groom as G
from groom import mix, srgb, ss
from noise import fbm3, strands

F32 = np.float32
HAPPY = 27.5  # にっこり閉じた目の、まぶたの合わせ目の仰角(度)。src/characters/furDog.ts と同じ値


def shut_lids(sp, a, lid):
    """まぶたの点を、にっこり閉じた所まで回す行き先。[(選ぶ点, 回す関数, 目の正面からの角度), ...]"""
    from sculpt import eye_fit
    t = np.radians(HAPPY)
    E = np.array([[1, 0, 0], [0, np.cos(t), np.sin(t)], [0, -np.sin(t), np.cos(t)]])
    out = []
    for m, d in G.SIDES:
        c, R, r = eye_fit(sp, d)
        k, Q = (lid > 0.5) & (a[:, 0] * d > 0), (R @ E @ R.T).T
        q = (a[k] - c) @ Q
        out.append((k, lambda v, c=c, Q=Q: (v - c) @ Q + c, lambda n, Q=Q: n @ Q, np.degrees(np.arccos(np.clip(q @ R[:, 2] / np.linalg.norm(q, axis=1), -1, 1)))))
    return out


def ambient(S, p, n, reach=0.10, steps=5):
    occ, tot, w = np.zeros(len(p)), 0.0, 1.0
    for i in range(1, steps + 1):
        t = reach * (i / steps) ** 1.4
        occ += w * np.clip((t - S.eval(p + n * t)) / t, 0, 1)
        tot += w
        w *= 0.8
    return np.clip(1 - occ / tot, 0, 1)


def paint(sp, rig, S, outer, p, n, a, na, lid, ao, tc=None, tid=None, th=None):
    """p,n: 皮を張る姿勢 / a,na: 作図の姿勢 / lid: まぶた=1 / ao: 0..1
    tc: 毛束の中心(作図の姿勢), tid: 束ごとの乱数 0..1, th: 束の中で中心ほど 1"""
    c = sp['coat']
    N = len(p)
    from sculpt import eye_fit
    # まぶたの柄は、にっこり閉じたときに、まわりの毛とつながる所の柄を塗る
    lids = lid > 0.5
    a, na, tc = a.copy(), na.copy(), tc.copy()
    for k, at, to, _ in shut_lids(sp, a, lid):
        a[k], na[k], tc[k] = at(a[k]), to(na[k]), at(tc[k])
    names, D = S.nearest(p, 5)
    w = G.soft_parts(names, D, 0.010, a)
    q = G.head_local(sp, a)
    fl = G.flow(sp, rig, a, na, w)
    af, ff = a.astype(F32), fl.astype(F32)
    long = ss(0.008, 0.030, G.length(sp, rig, a, na, w))
    lines = lambda freq, l0, l1, seed: (strands(af, ff, freq, l0, 12, seed) * (1 - long) + strands(af, ff, freq, l1, 18, seed) * long) * 2 - 1  # noqa: E731
    fine = lines(520.0, 0.016, 0.030, 3.0)     # 1本ずつの毛すじ
    mid = lines(230.0, 0.030, 0.075, 7.0)      # 数本ずつまとまった毛すじ
    tuft = lines(95.0, 0.050, 0.110, 11.0)     # 毛束
    big = fbm3(a.astype(F32), 9.0, 3, 5.0) * 2 - 1
    j = np.clip(0.62 * tuft + 0.38 * fine, -1, 1)
    # 色分けは「束の中心の少し先」で決める。境目が毛束の形になる
    ac = a + (tc - a) * (0.15 + 0.75 * long)[:, None]
    jt = np.clip((tid * 2 - 1) * (0.25 + 0.50 * long) + 0.25 * fine, -1, 1)
    wh = G.white(sp, rig, ac, na, w, jt)
    # オレンジ: 背と頭のてっぺんは濃く、頬と境目は淡く
    hd = w.get('head', 0) + w.get('muzzle', 0) + w.get('jaw', 0)
    ear = w.get('ear_L', 0) + w.get('ear_R', 0)
    tone = 0.06 * big + 0.09 * tuft + 0.13 * mid + 0.07 * fine + (0.03 + 0.03 * long) * (tid * 2 - 1) + 0.04 * long * (th - 0.45)
    tone = tone + hd * (0.10 * ss(0.05, -0.06, q[:, 1]) + 0.10 * ss(0.04, 0.12, q[:, 2]) - 0.05)
    tone = tone + (w.get('body', 0) + w.get('neck', 0)) * (0.12 * ss(-0.3, 0.6, na[:, 2]) - 0.10 * ss(0.0, -0.9, na[:, 2]))
    tone = tone - 0.10 * ear * ss(0.0, -0.4, na[:, 2])
    org = np.where((tone < 0)[:, None], mix(np.broadcast_to(srgb(c['fur']), (N, 3)), srgb(c['fur_dark']), np.clip(-tone * 3.2, 0, 1)),
                   mix(np.broadcast_to(srgb(c['fur']), (N, 3)), srgb(c['fur_light']), np.clip(tone * 3.2, 0, 1)))
    wt = 0.38 + 0.16 * fine + (0.16 + 0.18 * long) * mid + 0.16 * tuft + 0.14 * big + 0.10 * long * (tid - 0.5) + 0.10 * long * (th - 0.45)
    whi = mix(np.broadcast_to(srgb(c['white_dark']), (N, 3)), srgb(c['white']), np.clip(wt + 0.28, 0, 1))
    col = mix(org, whi, wh)
    coat = col
    # 耳の内側
    ins = G.ear_inside(sp, a + (tc - a) * 0.6, na, w, 0.7 * (tid * 2 - 1) + 0.5 * fine)
    u = np.zeros(N)
    for m, d in G.SIDES:
        e, _ = G.ear_local(sp, a, d)
        u = np.where(a[:, 0] * d > 0, e[:, 1] / sp['ear']['L'], u)
    pink = mix(np.broadcast_to(srgb(c['ear_dark']), (N, 3)), srgb(c['ear']), np.clip(ss(-0.05, 0.55, u) + 0.10 * fine, 0, 1))
    col = mix(col, pink, ins)
    # 大きな陰。白い毛は光を通すので、陰を薄く暖かく
    shade = np.where(wh[:, None] > 0.5, mix(np.array([[0.80, 0.68, 0.58]]), np.ones(3), ao), mix(np.array([[0.62, 0.46, 0.36]]), np.ones(3), ao))
    body = np.clip(1 - hd - ear - w.get('hand', 0) - w.get('foot', 0), 0, 1)
    for m, d in G.SIDES:  # 目のくぼみの陰は、まぶたの輪で隠れるので塗らない
        ec, _, er = eye_fit(sp, d)
        body = np.maximum(body, 1.8 * ss(2.5 * er, 1.6 * er, np.linalg.norm(a - ec, axis=1)))
    col = col * (1 - (1 - shade) * np.clip(1 - 0.55 * body, 0, 1)[:, None])
    # 頭の下に落ちる、やわらかい陰。頭と胸の境目が見えるようになる
    under = (w.get('body', 0) + w.get('neck', 0)) * ss(0.560, 0.680, a[:, 1] + 0.010 * mid) * (0.35 + 0.65 * ss(-0.35, 0.25, na[:, 2]))
    col = col * mix(np.ones((N, 3)), np.array([[0.70, 0.55, 0.45]]), 0.80 * under)
    # 指の間のくぼみ
    paw = w.get('hand', np.zeros(N)) + w.get('foot', 0)
    k = np.flatnonzero(paw > 0.3)
    if len(k):
        s0 = S.eval(p[k])  # 点は平らな三角形の上にあるので、本当の面からのずれを引く
        gap = np.mean([np.clip((t - (S.eval(p[k] + n[k] * t) - s0)) / t, 0, 1) for t in (0.005, 0.010, 0.016)], 0)
        col[k] = col[k] * mix(np.ones((len(k), 3)), np.array([[0.42, 0.28, 0.22]]), np.clip(1.7 * (gap - 0.10), 0, 0.85) * paw[k])
    # くちびると口の中
    m = S.carve(p, 'mouth')
    depth = -outer.eval(p)
    near = (hd > 0.5) & (q[:, 2] > -0.02)
    lip = np.clip(ss(0.0030, 0.0014, m + 0.0004 * fine), 0, 1) * near
    inside = near & (m < 0.0013)
    deep = ss(0.008, 0.020, depth)
    lipc = np.broadcast_to(srgb(c.get('lip', '#3A231E')), (N, 3))
    mc = mix(mix(lipc, srgb('#8E3A36'), deep), srgb('#350D0E'), ss(0.020, 0.055, depth))
    col = mix(col, lipc, lip * (1 - 0.0))
    col = np.where(inside[:, None], mc, col)
    # まぶた: 陰は付けず、毛の色だけ
    col[lids] = coat[lids]
    return np.clip(col, 0, 1)


def under_cord(rig, a, L):
    """革ひもの下とすぐ上の毛を押さえ、ひもが見えるようにする"""
    c = rig.cord
    m = c[:, 2] > 0.02
    c = np.concatenate([c[m] * (1 - t) + np.roll(c, -1, 0)[m] * t for t in (0, 0.25, 0.5, 0.75)])
    from scipy.spatial import cKDTree
    _, i = cKDTree(c[:, [0, 1]]).query(a[:, [0, 1]])
    dy = a[:, 1] - c[i, 1]
    ok = (a[:, 2] > 0.02) & (np.abs(a[:, 0] - c[i, 0]) < 0.03)
    side = ss(0.170, 0.130, np.abs(a[:, 0]))              # 横では、頬の毛の下へもぐる
    lim = np.where(dy > 0, 0.013 + 0.85 * np.maximum(dy - 0.004, 0), 0.016 + 2.6 * np.maximum(-dy - 0.004, 0))
    return np.where(ok & (np.abs(dy) < 0.075), L + (np.minimum(L, lim) - L) * side, L)


def fur(sp, rig, S, p, a, na, lid):
    """頂点ごとの毛の長さ(m)と流れ(作図の姿勢, 長さ=寝かせ具合)"""
    names, D = S.nearest(p, 5)
    w = G.soft_parts(names, D, 0.014, a)
    L = G.length(sp, rig, a, na, w)
    big = fbm3(a.astype(F32), 26.0, 2, 9.0) * 2 - 1
    L = L * (1 + 0.36 * big * ss(0.012, 0.03, L))
    m, s = S.carve(p, 'mouth'), S.carve(p, 'socket')
    q = G.head_local(sp, a)
    hd = w.get('head', 0) + w.get('muzzle', 0) + w.get('jaw', 0)
    L = L * np.where((hd > 0.4) & (q[:, 2] > -0.02), ss(0.0022, 0.012, m), 1) * np.where(hd > 0.4, ss(0.0025, 0.012, s), 1)
    # 鼻の下じき
    nose = np.linalg.norm((q - np.array(sp['nose']) - np.array([0, -0.004, -0.004])) / np.array([0.033, 0.024, 0.030]), axis=1)
    L = L * ss(0.95, 1.25, nose)
    L = under_cord(rig, a, L)
    for k, _, _, th in shut_lids(sp, a, lid):  # まぶた: 閉じたとき、まわりの輪に接する所は短く
        L[k] = 0.0024 * (1 - 0.75 * ss(sp['eye']['open'] - 16, sp['eye']['open'] + 1, th))
    fl = G.flow(sp, rig, a, na, w)
    lean = 0.86 - 0.14 * w.get('neck', 0) - 0.42 * w.get('tail', 0) + 0.04 * ss(0.02, 0.008, L)
    lean -= 0.12 * w.get('body', 0) * ss(0.2, 0.8, na[:, 2]) * ss(0.38, 0.55, a[:, 1]) + 0.12 * hd * ss(0.02, 0.045, L)
    return np.where(L < 0.0008, 0, L), fl * lean[:, None]
