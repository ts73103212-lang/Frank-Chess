"""毛の長さ・流れ・色分け。位置はすべて「まっすぐ立った姿勢」の座標で考える。"""
from __future__ import annotations
import numpy as np
from rig import SIDES, ear_frame
from sculpt import HAND_X, hp, hand_frame


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def srgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def mix(a, b, t):
    return a + (b - a) * np.asarray(t)[..., None]


def soft_parts(names, D, k=0.016, a=None):
    """いちばん近い部位を、境目でなめらかに混ぜた重み。
    a: 作図の姿勢での位置。皮を張る姿勢では手が胴のそばに来るので、肩より下の胴には腕と手を混ぜない"""
    w = np.exp(-(D - D.min(1, keepdims=True)) / k)
    if a is not None:
        b = names.index('body')
        near = [names.index(n) for n in ('arm', 'hand')]
        on = D[:, near].min(1) < np.delete(D, near, 1).min(1)
        low = ~on * (np.minimum(D[:, b], D[:, names.index('leg')]) <= D.min(1) + 1e-6) * ss(0.53, 0.49, a[:, 1])
        arm = on * ss(0.53, 0.49, a[:, 1])      # 逆に、手には胴や脚の色を混ぜない
        for i in range(len(names)):
            w[:, i] *= 1 - (low if i in near else arm)
    w /= w.sum(1, keepdims=True)
    return {n: w[:, i] for i, n in enumerate(names)}


def limb(names, D, a):
    """毛束の組分け: 0=胴や頭 1=左の腕 2=右の腕。肩では束が胴とつながるよう、脇より下だけを分ける"""
    from noise import fbm3
    near = [names.index(n) for n in ('arm', 'hand')]
    on = (D[:, near].min(1) < np.delete(D, near, 1).min(1)) & (a[:, 1] < 0.50 + 0.05 * (fbm3(a.astype(np.float32), 40.0, 2, 3.0) - 0.5))
    return on * np.where(a[:, 0] > 0, 1, 2)


def head_local(sp, p):
    return (p - np.array(sp['HC'])) / sp['HS']


def ear_local(sp, p, d):
    e = sp['ear']
    R = ear_frame(sp, d)
    b = hp(sp, e['base'][0] * d, *e['base'][1:])
    q = (p - b) @ R / sp['HS']
    return q, R


def pads(sp, rig, p, n, w):
    """肉球の縁からの距離(m)。内側が負。皮そのものに塗るので、毛に埋もれず、足の横からもはみ出さない"""
    def melt(a, b, k):
        h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
        return b + (a - b) * h - k * h * (1 - h)

    def paw(u, t, face, big, toes, r):
        """u: 指の並び, t: 指先の向き, face: 足の裏を向く度合い"""
        m = None
        for x, y, q in big:
            c = np.hypot(np.abs(u) - x, t - y) - q
            m = c if m is None else melt(m, c, 0.014)
        for x, y in toes:
            m = np.minimum(m, (np.hypot((u - x) / r[0], (t - y) / r[1]) - 1) * r[0])
        return m + 0.05 * ss(0.30, -0.05, face)
    out = np.full(len(p), 0.05)
    for m, d in SIDES:
        on = p[:, 0] * d > 0
        R = hand_frame(rig, m)
        e = (p - rig.pos[f'hand_{m}']) @ R
        h = paw(e[:, 0], e[:, 1], -(n @ R[:, 2]), [(0, 0.033, 0.0165), (0.0150, 0.0200, 0.0145)], [(x, 0.0680 - abs(x) * 0.50) for x in HAND_X], (0.0106, 0.0128))
        x0 = rig.pos[f'foot_{m}'][0]
        f = paw(p[:, 0] - x0, p[:, 2], -n[:, 1], [(0, 0.029, 0.0190), (0.0185, 0.0130, 0.0165)], [(x, 0.0790 - abs(x) * 0.50) for x in (-0.0435, -0.0148, 0.0148, 0.0435)], (0.0124, 0.0145))
        out = np.where(on, np.minimum(np.where(w.get('hand', 0) > 0.3, h, 0.05), np.where(w.get('foot', 0) > 0.3, f, 0.05)), out)
    return out


def length(sp, rig, p, n, w):
    """毛の長さ(m)"""
    q = head_local(sp, p)
    ax = np.abs(q[:, 0])
    L = np.zeros(len(p))
    g = sp.get('fur', {})
    # 胴
    front = ss(0.2, 0.8, n[:, 2]) * ss(0.36, 0.52, p[:, 1])
    low = ss(0.26, 0.16, p[:, 1])                                   # 脚の付け根へ向かって短くし、すそを作らない
    belly = ss(0.0, 0.6, n[:, 2]) * ss(0.50, 0.40, p[:, 1])
    body = 0.060 + 0.010 * front - 0.038 * low - 0.016 * belly * (1 - low)
    hang = 1 - 0.55 * ss(-0.15, -0.70, n[:, 1]) * ss(0.30, 0.22, p[:, 1])   # 下を向いた面の毛は、すだれのように下がって見えるので短く
    L += w.get('body', 0) * body * hang
    L += w.get('neck', 0) * 0.062
    L += w.get('tail', 0) * 0.030
    L += w.get('leg', 0) * (0.0125 + 0.012 * ss(0.075, 0.18, p[:, 1])) * hang
    L += w.get('foot', 0) * (0.0044 + 0.0080 * ss(0.055, 0.095, p[:, 1]))
    arm = np.zeros(len(p))
    for m, d in SIDES:
        a, b = rig.pos[f'arm1_{m}'], rig.pos[f'hand_{m}']
        t = np.clip((p - a) @ (b - a) / np.dot(b - a, b - a), 0, 1)
        arm = np.where(p[:, 0] * d > 0, 0.040 - 0.026 * t + 0.014 * np.exp(-((t - 0.52) / 0.16) ** 2) * ss(0.35, -0.5, n[:, 2]), arm)  # ひじの後ろは飾り毛
    L += w.get('arm', 0) * arm
    L += w.get('hand', 0) * 0.0046
    # 頭: 鼻づらと目のまわりは短く、頬から首へ長く
    face = np.sqrt((q[:, 0] / 0.120) ** 2 + ((q[:, 1] - 0.010) / 0.090) ** 2 + ((q[:, 2] - 0.150) / 0.110) ** 2)
    hl = 0.0065 + 0.0115 * ss(0.75, 1.35, face) + 0.008 * ss(0.085, 0.120, q[:, 1]) * ss(0.075, 0.040, ax)   # 頭のてっぺんは少し立つ
    ruff = ss(0.075, 0.150, ax) * ss(0.050, -0.045, q[:, 1]) * ss(0.110, 0.040, q[:, 2])
    under = ss(-0.070, -0.110, q[:, 1]) * ss(0.110, 0.030, q[:, 2])
    hl = hl + 0.064 * np.maximum(ruff, under)
    # 目のふちには毛をかぶせない。毛が目へ向かって流れる内側は、とくに短く
    from sculpt import eye_fit
    clear = np.ones(len(p))
    for m, d in SIDES:
        c, R, r = eye_fit(sp, d)
        e = p - c
        l = np.linalg.norm(e, axis=1)
        inner = ss(0.1, 0.7, (e @ R[:, 0]) * -d / np.maximum(l, 1e-6))
        clear = np.minimum(clear, ss(1.02 * r, (1.22 + 0.25 * inner) * r, l))
    hl = hl * (0.10 + 0.90 * clear)
    L += w.get('head', 0) * hl
    L += w.get('muzzle', 0) * 0.0060 * (0.15 + 0.85 * clear)
    L += w.get('jaw', 0) * (0.0060 + 0.030 * under)
    for m, d in SIDES:
        e = ear_local(sp, p, d)[0]
        u = e[:, 1] / sp['ear']['L']
        # 内側のふち（頭の中心寄り）の毛束
        side = (e[:, 0] * (-d)) / sp['ear']['w']
        R_ = ear_frame(sp, d)
        face = ss(0.05, 0.45, n @ R_[:, 2]) * ss(0.95, 0.60, side) * ss(-1.0, -0.80, side)
        L += w.get(f'ear_{m}', 0) * (0.0125 + 0.020 * ss(0.25, 0.85, side) * ss(0.85, 0.25, u) + 0.006 * ss(0.4, 0.95, np.abs(side)) + 0.022 * ss(0.20, 0.0, u)) * (1 - 0.80 * face)
    return L


def tuft_size(sp, p, w):
    """毛束の幅(m)"""
    q = head_local(sp, p)
    s = np.full(len(p), 0.0080)
    hd = w.get('head', 0) + w.get('muzzle', 0) + w.get('jaw', 0)
    face = np.sqrt((q[:, 0] / 0.120) ** 2 + ((q[:, 1] - 0.010) / 0.095) ** 2 + ((q[:, 2] - 0.140) / 0.120) ** 2)
    s += hd * (0.0050 + 0.0030 * ss(0.8, 1.6, face) - 0.0080)
    ruff = np.maximum(ss(0.085, 0.150, np.abs(q[:, 0])) * ss(0.030, -0.055, q[:, 1]) * ss(0.110, 0.040, q[:, 2]), ss(-0.070, -0.120, q[:, 1]) * ss(0.110, 0.030, q[:, 2]))
    s += hd * 0.0085 * ruff + w.get('neck', 0) * 0.0060
    s += (w.get('ear_L', 0) + w.get('ear_R', 0)) * (0.0062 - 0.0080)
    s += w.get('arm', 0) * (0.0074 - 0.0080) + (w.get('hand', 0) + w.get('foot', 0)) * (0.0056 - 0.0080) + w.get('leg', 0) * (0.0074 - 0.0080)
    return s


def flow(sp, rig, p, n, w):
    """毛の流れ（表面に沿う単位ベクトル）と、寝かせ具合 0..1"""
    q = head_local(sp, p)
    F = np.zeros_like(p)
    down = np.tile([0.0, -1.0, 0.0], (len(p), 1))
    out = np.stack([p[:, 0], np.zeros(len(p)), p[:, 2]], 1)
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6)
    part = np.sign(p[:, 0]) * ss(0.0, 0.035, np.abs(p[:, 0])) * (0.16 + 0.26 * ss(0.2, -0.6, n[:, 2]))   # 背すじで左右に分ける
    F += (w.get('body', np.zeros(len(p))) + w.get('neck', 0))[:, None] * (down + out * 0.18 + part[:, None] * np.array([1.0, 0, 0]))
    F += w.get('leg', np.zeros(len(p)))[:, None] * down
    F += w.get('foot', np.zeros(len(p)))[:, None] * np.array([0, -0.45, 0.9])
    F += w.get('tail', np.zeros(len(p)))[:, None] * np.array([0, 0.45, -0.9])
    for m, d in SIDES:
        on = (p[:, 0] * d > 0).astype(float)
        a, b = rig.pos[f'arm1_{m}'], rig.pos[f'hand_{m}']
        F += (w.get('arm', np.zeros(len(p))) * on)[:, None] * ((b - a) / np.linalg.norm(b - a))
        R = hand_frame(rig, m)
        F += (w.get('hand', np.zeros(len(p))) * on)[:, None] * R[:, 1]
        e, Re = ear_local(sp, p, d)
        k = np.clip(e[:, 0] / sp['ear']['w'], -1, 1)
        lo = ss(0.22, 0.02, e[:, 1] / sp['ear']['L'])[:, None]      # 付け根の下では、頬の毛に合わせて下と外へ流す
        F += w.get(f'ear_{m}', np.zeros(len(p)))[:, None] * ((1 - lo) * (Re[:, 1] + Re[:, 0] * (k * 0.5)[:, None]) + lo * np.array([d * 0.45, -0.85, -0.10]))
    # 顔: 鼻先から外へ。頬は下と後ろへ流れる
    v = q - np.array([0, 0.004, 0.225])
    v = v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-6)
    ch = ss(0.030, -0.060, q[:, 1]) * ss(0.050, 0.120, np.abs(q[:, 0]) + np.maximum(0, -q[:, 1] - 0.05))
    v = v + ch[:, None] * np.stack([0.28 * np.sign(q[:, 0]), np.full(len(q), -0.90), np.full(len(q), -0.10)], 1)
    F += (w.get('head', np.zeros(len(p))) + w.get('muzzle', 0) + w.get('jaw', 0))[:, None] * v
    F = F - n * np.sum(F * n, 1, keepdims=True)
    m = np.linalg.norm(F, axis=1, keepdims=True)
    return F / np.maximum(m, 1e-6)


def white(sp, rig, p, n, w, j):
    """白い毛の範囲 0..1。j は境目を毛束で乱す値(-1..1)"""
    c = sp['coat']
    q = head_local(sp, p)
    ax = np.abs(q[:, 0])
    W = np.zeros(len(p))
    # 額の白い筋: 鼻筋から頭のてっぺんへ
    phi = np.degrees(np.arctan2(q[:, 1] - 0.0, np.maximum(q[:, 2] + 0.03, -0.3)))
    bw = np.interp(phi, c['blaze'][0], c['blaze'][1])
    blaze = ss(0.004, -0.004, ax - bw - j * 0.006) * (phi < c['blaze'][0][-1]) * (phi > -60)
    # 鼻づらと頬の下: 目の内側から、頬を回って首のうしろへ下がる線
    az = np.degrees(np.arctan2(ax, q[:, 2] + 0.02))
    yl = np.interp(az, c['cheek'][0], c['cheek'][1])
    head = np.maximum(blaze, ss(0.004 + 0.012 * ss(30, 62, az), -0.004 - 0.012 * ss(30, 62, az), q[:, 1] - yl - j * (0.006 + 0.020 * ss(38, 62, az))))
    W += (w.get('head', 0) + w.get('muzzle', 0) + w.get('jaw', 0)) * head
    # 胸からお腹の白い帯
    th = np.degrees(np.abs(np.arctan2(p[:, 0], p[:, 2] + 0.03)))
    lim = np.interp(p[:, 1], c['bib'][0], c['bib'][1])
    bib = ss(9, -9, th - lim - j * 6.5)
    # お尻の淡い毛。左右ふたつの丸い山
    r = np.sqrt(((np.abs(p[:, 0]) - 0.076) / 0.058) ** 2 + ((p[:, 1] - 0.158) / 0.072) ** 2)
    pants = ss(1.25, 0.70, r + j * 0.16) * ss(-0.03, -0.09, p[:, 2]) * c.get('pants', 0.0)
    W += (w.get('body', 0) + w.get('neck', 0)) * np.maximum(bib, pants)
    sock = ss(0.016, -0.016, p[:, 1] - c['sock'] - j * 0.026 - 0.060 * ss(125, 35, th))
    W += w.get('leg', 0) * np.maximum(sock, bib * ss(0.10, 0.2, p[:, 1]))
    W += w.get('foot', 0)
    for m, d in SIDES:
        on = p[:, 0] * d > 0
        a, b = rig.pos[f'arm2_{m}'], rig.pos[f'hand_{m}']
        t = (p - a) @ (b - a) / np.dot(b - a, b - a)
        W += w.get('arm', 0) * on * ss(-0.15, 0.15, t - c['glove'] - j * 0.22)
    W += w.get('hand', 0)
    W += w.get('tail', 0) * ss(-0.176, -0.196, p[:, 2] + j * 0.006) * c.get('tail_tip', 0)
    for m, d in SIDES:
        if c.get('white_tip') == m:
            e = ear_local(sp, p, d)[0]
            W += w.get(f'ear_{m}', 0) * ss(-0.05, 0.05, e[:, 1] / sp['ear']['L'] - 0.79 - j * 0.060)
    return np.clip(W, 0, 1)


def ear_inside(sp, p, n, w, j):
    """耳の内側の桃色の範囲"""
    I = np.zeros(len(p))
    for m, d in SIDES:
        e, R = ear_local(sp, p, d)
        u = e[:, 1] / sp['ear']['L']
        from implicit import ear_width
        W = np.array([ear_width(float(x), 1.0) for x in np.clip(u, 0, 1)]) * sp['ear']['w']
        s = e[:, 0] * d / np.maximum(W, 1e-4)      # +1 が外側のふち
        band = ss(0.68, 0.40, s + j * 0.12) * ss(-0.66, -0.20, s + j * 0.22 + 0.20 * ss(0.5, 0.1, u))
        I += w.get(f'ear_{m}', 0) * band * ss(0.0, 0.35, n @ R[:, 2]) * ss(0.02, 0.14, u + j * 0.06) * ss(0.93, 0.80, u + j * 0.05)
    return np.clip(I, 0, 1)
