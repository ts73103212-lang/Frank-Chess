"""色のテクスチャ。毛の色分け・耳の内側・くちびる・口の中・目のふち・大きな陰を、立体の位置から塗る。"""
from __future__ import annotations
import numpy as np
import groom as G
from groom import mix, srgb, ss
from noise import fbm3, strands

F32 = np.float32
HAPPY = 27.5  # にっこり閉じた目の、まぶたの合わせ目の仰角(度)。src/characters/furDog.ts と同じ値


def shut_lids(sp, a, lid):
    """まぶたの点を、にっこり閉じた所まで回す行き先。[(選ぶ点, 位置と法線を回す関数, 目の開きの縁からの角度), ...]"""
    from sculpt import eye_fit, eye_open
    t = np.radians(HAPPY)
    E = np.array([[1, 0, 0], [0, np.cos(t), np.sin(t)], [0, -np.sin(t), np.cos(t)]])
    out = []
    for m, d in G.SIDES:
        c, R, r = eye_fit(sp, d)
        k, Q = (lid > 0.5) & (a[:, 0] * d > 0), (R @ E @ R.T).T
        q = (a[k] - c) @ Q
        x, y, z = (q @ R / np.linalg.norm(q, axis=1, keepdims=True)).T
        rim = np.degrees(np.arccos(np.clip(z, -1, 1))) - eye_open(sp, np.arctan2(x, y), d)
        out.append((k, lambda v, c=c, Q=Q: (v - c) @ Q + c, lambda n, Q=Q: n @ Q, rim))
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
    a0 = a
    a, na, tc = a.copy(), na.copy(), tc.copy()
    for k, at, to, _ in shut_lids(sp, a, lid):
        a[k], na[k], tc[k] = at(a[k]), to(na[k]), at(tc[k])
    names, D = S.nearest(p, 5)
    Y = G.level(sp, a[:, 1])
    w = G.soft_parts(names, D, 0.010, Y)
    q = G.head_local(sp, a)
    fl = G.flow(sp, rig, a, na, w)
    af, ff = a.astype(F32), fl.astype(F32)
    long = ss(0.008, 0.030, G.length(sp, rig, a, na, w))
    lines = lambda freq, l0, l1, seed: (strands(af, ff, freq, l0, 14, seed) * (1 - long) + strands(af, ff, freq, l1, 20, seed) * long) * 2 - 1  # noqa: E731
    h1 = lines(700.0, 0.014, 0.030, 3.0)       # 1本ずつの毛すじ（1.5mm ほど）
    h2 = lines(360.0, 0.022, 0.046, 7.0)       # 2〜3本のまとまり（3mm ほど）
    tuft = lines(120.0, 0.040, 0.080, 11.0)    # 毛束
    big = fbm3(a.astype(F32), 7.0, 3, 5.0) * 2 - 1
    # 明るい毛は細く、すき間の陰はもっと細く
    hi, lo = ss(0.10, 0.62, h2) + 0.75 * ss(0.12, 0.62, h1), ss(-0.18, -0.68, h2) + 0.75 * ss(-0.18, -0.68, h1)
    hair = hi - lo                             # -1.75 〜 1.75
    fine = h1
    # 色の境目は、毛1本ずつが入りまじる。束の中心もわずかに引きこむ
    ac = a + (tc - a) * (c['lock'][0] + c['lock'][1] * long)[:, None]
    jt = np.clip(0.55 * h2 + 0.45 * h1 + 0.25 * tuft + 0.22 * (tid * 2 - 1), -1.2, 1.2)
    wh = G.white(sp, rig, ac, na, w, jt)
    # オレンジ: 背は濃く、頬と前は淡く
    hd = w.get('head', 0) + w.get('muzzle', 0) + w.get('jaw', 0)
    ear = w.get('ear_L', 0) + w.get('ear_R', 0)
    tone = 0.045 * big + 0.035 * tuft + 0.115 * hair + 0.020 * (tid * 2 - 1) + 0.02 * long * (th - 0.45)
    tone = tone + hd * (0.09 * ss(0.05, -0.06, q[:, 1]) + 0.08 * ss(0.04, 0.12, q[:, 2]) - 0.03)
    tone = tone + (w.get('body', 0) + w.get('neck', 0)) * (0.09 * ss(-0.3, 0.6, na[:, 2]) - 0.07 * ss(0.0, -0.9, na[:, 2]))
    tone = tone - 0.07 * ear * ss(0.0, -0.4, na[:, 2])
    fur_ = np.broadcast_to(srgb(c['fur']), (N, 3))
    org = np.where((tone < 0)[:, None], mix(fur_, srgb(c['fur_dark']), np.clip(-tone * 3.0, 0, 1)), mix(fur_, srgb(c['fur_light']), np.clip(tone * 3.0, 0, 1)))
    wt = 0.66 + 0.17 * hair + 0.05 * tuft + 0.09 * big + 0.04 * (tid - 0.5)
    if c['locks']:      # 束の先ほど明るく、根もとと、となりの束との境目を暗く
        s = np.sum((a - tc) * ff, 1) / (3.0 * G.tuft_size(sp, a, w))
        lock = c['locks'] * long * (0.9 * (th - 0.42) + 0.8 * np.clip(s, -1, 1))
        wt, org = wt + lock * ss(0.020, 0.040, G.length(sp, rig, a, na, w)), org * (1 + 0.5 * lock)[:, None]
    whi = mix(np.broadcast_to(srgb(c['white_dark']), (N, 3)), srgb(c['white']), np.clip(wt, 0, 1))
    col = mix(org, whi, wh)
    # 3つ目からの色（目のまわりの濃い毛、黒い背中、そばかすなど）。設計書の marks が [(範囲 0..1, 色, 濃い色, 明るい色)] を返す
    for m, *hexes in (sp['marks'](G.Place(sp, rig, ac, na, w, jt, wh, a, a0)) if 'marks' in sp else ()):
        mid, dark, light = (np.broadcast_to(srgb(x), (N, 3)) for x in hexes)
        col = mix(col, np.where((tone < 0)[:, None], mix(mid, dark, np.clip(-tone * 3.0, 0, 1)), mix(mid, light, np.clip(tone * 3.0, 0, 1))), m)
        wh = wh * (1 - m) + m * (srgb(hexes[0]).mean() > 0.6)
    coat = col
    # 耳の内側
    ins = G.ear_inside(sp, a + (tc - a) * 0.6, na, w, 0.35 * (tid * 2 - 1) + 0.7 * h2 + 0.4 * h1)
    u, lat = np.zeros(N), np.zeros(N)
    for m, d in G.SIDES:
        e, _ = G.ear_local(sp, a, d)
        on = a[:, 0] * d > 0
        u, lat = np.where(on, e[:, 1] / sp['ear']['L'], u), np.where(on, e[:, 0] * d / sp['ear']['w'], lat)
    # 頭に近い側と奥ほど、深い桃色
    pink = mix(np.broadcast_to(srgb(c['ear_dark']), (N, 3)), srgb(c['ear']), np.clip(0.70 * ss(0.0, 0.55, u) + 0.42 * lat + 0.18 + 0.20 * h2 + 0.08 * h1, 0, 1))
    col = mix(col, pink, ins)
    # 大きな陰。白い毛は光を通すので、陰を薄く暖かく
    shade = np.where(wh[:, None] > 0.5, mix(np.array([c['shade'][0]]), np.ones(3), ao), mix(np.array([c['shade'][1]]), np.ones(3), ao))
    body = np.clip(1 - hd - ear - w.get('hand', 0) - w.get('foot', 0), 0, 1)
    for m, d in G.SIDES:  # 目のくぼみの陰は、まぶたの輪で隠れるので塗らない
        ec, _, er = eye_fit(sp, d)
        body = np.maximum(body, 1.8 * ss(2.5 * er, 1.6 * er, np.linalg.norm(a - ec, axis=1)))
    col = col * (1 - (1 - shade) * np.clip(1 - 0.55 * body, 0, 1)[:, None])
    # 頭の下に落ちる、やわらかい陰。頭と胸の境目が見えるようになる
    under = (w.get('body', 0) + w.get('neck', 0)) * ss(0.560, 0.680, Y + 0.006 * h2) * (0.35 + 0.65 * ss(-0.35, 0.25, na[:, 2]))
    col = col * mix(np.ones((N, 3)), np.where(wh[:, None] > 0.5, np.array([c['under'][0]]), np.array([c['under'][1]])), 0.80 * under)
    # 指の間のくぼみ
    paw = w.get('hand', np.zeros(N)) + w.get('foot', 0)
    k = np.flatnonzero(paw > 0.3)
    if len(k):
        s0 = S.eval(p[k])  # 点は平らな三角形の上にあるので、本当の面からのずれを引く
        gap = np.mean([np.clip((t - (S.eval(p[k] + n[k] * t) - s0)) / t, 0, 1) for t in np.array([0.005, 0.010, 0.016]) * sp['limb']['crisp']], 0)
        col[k] = col[k] * mix(np.ones((len(k), 3)), np.array([[0.42, 0.28, 0.22]]), np.clip(1.7 * (gap - 0.10), 0, 0.85) * paw[k] * (1 - w.get('foot', np.zeros(N))[k] * ss(c['toe_top'] - 0.012, c['toe_top'], a[k, 1])))
    # くちびると口の中
    m = S.carve(p, 'mouth')
    depth = -outer.eval(p)
    near = (hd > 0.5) & (q[:, 2] > -0.02)
    qs, wide = G.head_local(sp, a), lip_band(sp, a)
    lip = np.clip(ss(wide + 0.0010, wide - 0.0008, lip_far(sp, S, p, a) + 0.0004 * fine), 0, 1) * near
    inside = near & (m < 0.0013)
    deep = ss(*sp['lip']['deep'], depth)
    lipc = np.broadcast_to(srgb(c['lip']), (N, 3))
    mc = mix(mix(lipc, srgb('#8E3A36'), deep), srgb('#350D0E'), ss(0.020, 0.055, depth))
    phil = np.exp(-(qs[:, 0] / 0.0011) ** 2) * ss(*sp['lip']['split'], qs[:, 2]) * near * (qs[:, 1] < sp['nose'][1] - 0.012)   # 鼻から口への縦の線
    if not sp['lip']['chin']:
        from skin import lip_surface
        phil = phil * (qs[:, 1] > lip_surface(sp, qs[:, 0], qs[:, 2]))
    col = mix(col, lipc, np.maximum(lip, 0.85 * phil))
    col = np.where(inside[:, None], mc, col)
    # 肉球: 縁は濃く、まんなかはふっくら明るく
    pd = G.pads(sp, rig, a, na, w) + 0.0005 * fine
    pc = srgb(c['pad'])
    col = col * (1 - 0.28 * ss(0.0050, 0.0, pd))[:, None]
    col = mix(col, mix(np.broadcast_to(pc * 0.66, (N, 3)), np.minimum(pc * 1.22, 1), ss(-0.0005, -0.0085, pd) * (0.86 + 0.14 * big)), ss(0.0007, -0.0007, pd))
    # まぶた: 陰は付けず、毛の色だけ
    col[lids] = coat[lids]
    return np.clip(col, 0, 1)


def lip_far(sp, S, p, a):
    """口のふちからの距離(m)。口の中の空洞は頬の皮のすぐ裏まで広がっているので、口の線からの高さでも測る。p: 皮を張る姿勢 / a: 作図の姿勢"""
    from skin import lip_past, lip_slope, lip_surface
    q = G.head_local(sp, a)
    line = 0.80 * np.abs(q[:, 1] - lip_surface(sp, q[:, 0], q[:, 2])) * lip_slope(sp, q[:, 0], q[:, 2]) * (q[:, 2] > -0.02) + lip_past(sp, q[:, 0], q[:, 2])
    # 弧の口は、口の穴（lip.ax）が口角の手前で終わる。その先は、穴の無い皮に線だけを引く
    return line + (q[:, 2] <= -0.02) if sp['lip']['arc'] else np.maximum(S.carve(p, 'mouth'), line)


def lip_band(sp, a):
    """くちびるの黒い縁の幅。下くちびるの横は太く、正面と口角へ向かって細い。a: 作図の姿勢"""
    from skin import lip_surface
    q, ax = G.head_local(sp, a), sp['lip']['ax']
    x = np.abs(q[:, 0])
    side = ss(0.18 * ax, 0.44 * ax, x) * ss(0.94 * ax, 0.66 * ax, x)
    return sp['lip']['line'] + sp['lip']['band'] * side * ss(0.004, -0.004, q[:, 1] - lip_surface(sp, q[:, 0], q[:, 2]))


def under_cord(sp, a, L, w):
    """革ひもの下の毛を押さえ、上の毛はひもにかぶさらない長さで止める"""
    from sculpt import cord_height
    dy = a[:, 1] - cord_height(sp, np.arctan2(a[:, 0], a[:, 2] - sp['cord']['z']))
    lim = np.where(dy > 0, 0.008 + 0.88 * np.maximum(dy - 0.003, 0), 0.010 + 2.6 * np.maximum(-dy - 0.005, 0))
    on = np.clip(w.get('body', 0) + w.get('neck', 0) + w.get('head', 0), 0, 1) * (np.abs(dy) < 0.09)
    return L + (np.minimum(L, lim) - L) * on


def fur(sp, rig, S, p, a, na, lid):
    """頂点ごとの毛の長さ(m)と流れ(作図の姿勢, 長さ=寝かせ具合)"""
    names, D = S.nearest(p, 5)
    Y = G.level(sp, a[:, 1])
    w = G.soft_parts(names, D, 0.014, Y)
    L = G.length(sp, rig, a, na, w)
    big = fbm3(a.astype(F32), 26.0, 2, 9.0) * 2 - 1
    L = L * (1 + 0.36 * big * ss(0.012, 0.03, L))
    m, s = lip_far(sp, S, p, a), S.carve(p, 'socket')
    q = G.head_local(sp, a)
    hd = w.get('head', 0) + w.get('muzzle', 0) + w.get('jaw', 0)
    L = L * np.where((hd > 0.4) & (q[:, 2] > -0.02), ss(0, 1, (m - lip_band(sp, a) - 0.0012) / 0.012), 1) * np.where(hd > 0.4, ss(0.0025, 0.012, s), 1)
    # 鼻の下じき
    nose = np.linalg.norm((q - np.array(sp['nose']) - np.array([0, -0.004, -0.004])) / (np.array([0.033, 0.024, 0.030]) * sp['nose_k']), axis=1)
    L = L * ss(0.95, 1.25, nose)
    L = under_cord(sp, a, L, w) * ss(0.0, 0.008, G.pads(sp, rig, a, na, w))
    for k, _, _, th in shut_lids(sp, a, lid):  # まぶた: 閉じたとき、まわりの輪に接する所は短く
        L[k] = sp['fur']['lid'] * (1 - 0.58 * ss(-16, 1, th))
    fl = G.flow(sp, rig, a, na, w)
    lean = 0.86 + 0.05 * w.get('body', 0) - sp['fur']['neck_up'] * w.get('neck', 0) - sp['fur']['tail_up'] * w.get('tail', 0) + 0.04 * ss(0.02, 0.008, L)
    lean -= 0.12 * w.get('body', 0) * ss(0.2, 0.8, na[:, 2]) * ss(0.38, 0.55, Y) + 0.12 * hd * ss(0.02, 0.045, L)
    lean -= sp['fur']['cheek'][1] * hd * ss(0.02, 0.045, L)
    for part, v in sp['fur']['up'].items():
        lean -= v * w.get(part, 0) * ss(0.010, 0.025, L)
    return np.where(L < 0.0008, 0, L), fl * lean[:, None]
