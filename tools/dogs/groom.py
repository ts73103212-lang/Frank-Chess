"""毛の長さ・流れ・色分け。位置はすべて「まっすぐ立った姿勢」の座標で考える。"""
from __future__ import annotations
import numpy as np
from rig import SIDES, ear_fold, ear_frame
from sculpt import FOOT_X, HAND_X, hp, hand_frame


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def srgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def mix(a, b, t):
    return a + (b - a) * np.asarray(t)[..., None]


MARKS = (0.0, 0.058, 0.300, 0.530, 0.640, 0.722)   # 床, 足首, 腰, 胸, 首, 頭の付け根


def level(sp, y):
    """体の高さを、フランクの体での高さに読みかえる。毛の長さや陰を決める式の高さは、フランクの体で決めてあるので、
    脚の長い犬や首の長い犬でも、腰は腰、胸は胸の決まりが当たるようにする"""
    own = (0.0, sp['leg'][2][1], sp['hips'][1], sp['chest'][1], sp['neck'][1], sp['head'][1])
    return y if own == MARKS else np.interp(y, own, MARKS) + np.maximum(y - own[-1], 0)


def soft_parts(names, D, k=0.016, y=None):
    """いちばん近い部位を、境目でなめらかに混ぜた重み。
    y: 作図の姿勢での高さ（level で読みかえたもの）。皮を張る姿勢では手が胴のそばに来るので、肩より下の胴には腕と手を混ぜない"""
    w = np.exp(-(D - D.min(1, keepdims=True)) / k)
    if y is not None:
        b = names.index('body')
        near = [names.index(n) for n in ('arm', 'hand')]
        on = D[:, near].min(1) < np.delete(D, near, 1).min(1)
        low = ~on * (np.minimum(D[:, b], D[:, names.index('leg')]) <= D.min(1) + 1e-6) * ss(0.53, 0.49, y)
        arm = on * ss(0.53, 0.49, y)      # 逆に、手には胴や脚の色を混ぜない
        for i in range(len(names)):
            w[:, i] *= 1 - (low if i in near else arm)
    w /= w.sum(1, keepdims=True)
    return {n: w[:, i] for i, n in enumerate(names)}


def limb(sp, names, D, a):
    """毛束の組分け: 0=胴や頭 1=左の腕 2=右の腕。肩では束が胴とつながるよう、脇より下だけを分ける"""
    from noise import fbm3
    near = [names.index(n) for n in ('arm', 'hand')]
    on = (D[:, near].min(1) < np.delete(D, near, 1).min(1)) & (level(sp, a[:, 1]) < 0.50 + sp['tuft']['seam'] * (fbm3(a.astype(np.float32), 40.0, 2, 3.0) - 0.5))
    return on * np.where(a[:, 0] > 0, 1, 2)


def head_local(sp, p):
    return (p - np.array(sp['HC'])) / sp['HS']


def along(path, p):
    """点の列 path（長いしっぽなど）に沿った位置 0..1, そこでの向き, 芯から外への向き。向きは角でなめらかにつなぐ"""
    a = np.array(path, float)
    from scipy.interpolate import CubicSpline
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(a, axis=0), axis=1))] / np.linalg.norm(np.diff(a, axis=0), axis=1).sum()
    u = np.linspace(0, 1, 65)
    c = CubicSpline(s, a)
    from scipy.spatial import cKDTree
    d, i = cKDTree(c(u)).query(p, k=4)
    w = 1 / (d + 1e-4) ** 2
    t = np.sum(u[i] * w, 1) / w.sum(1)
    g, o = c(t, 1), p - c(t)
    return t, g / np.linalg.norm(g, axis=1, keepdims=True), o / np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-9)


def ear_local(sp, p, d):
    """耳の座標（幅, 付け根から先へ, 内側へ）と、その向き。折れ耳は、折る前のまっすぐな耳に戻した座標と、点ごとの向き (N,3,3)"""
    e = sp['ear']
    R = ear_frame(sp, d)
    b = hp(sp, e['base'][0] * d, *e['base'][1:])
    q = (p - b) @ R / sp['HS']
    if not e['fold']:
        return q, R
    from implicit import NP, rx, unfold
    f = ear_fold(sp, d)
    par = np.zeros(NP)
    par[12:32] = [e[k] for k in ('L', 'w', 'cup0', 'cup1', 't0', 't1', 'bend')] + [0, e['wide'], e['root'], e['lens'], *f[:5], e['point'], *f[5:]]
    par[43] = e['nip']
    q, th = unfold(par, np.ascontiguousarray(q, float))
    c, s = np.cos(f[2]), np.sin(f[2])
    Q = np.array([[c, s, 0], [-s, c, 0], [0, 0, 1.0]])      # 折り目にそった向き, 折り目から先への向き, 内側
    X = np.zeros((len(p), 3, 3))
    X[:, 0, 0], X[:, 1, 1], X[:, 2, 2], X[:, 1, 2], X[:, 2, 1] = 1, np.cos(th), np.cos(th), -np.sin(th), np.sin(th)
    return q, R @ Q @ X @ Q.T


def axis(R, i):
    """ear_local の向きの、i 番目の軸"""
    return R[:, i] if R.ndim == 2 else R[:, :, i]


def facing(n, a):
    """皮の向き n が、軸 a をどれだけ向いているか"""
    return n @ a if a.ndim == 1 else np.sum(n * a, 1)


def pads(sp, rig, p, n, w):
    """肉球の縁からの距離(m)。内側が負。皮そのものに塗るので、毛に埋もれず、足の横からもはみ出さない"""
    def melt(a, b, k):
        h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
        return b + (a - b) * h - k * h * (1 - h)

    def paw(u, t, face, big, toes, r, seen=(0.30, -0.05)):
        """u: 指の並び, t: 指先の向き, face: 足の裏を向く度合い"""
        m = None
        for x, y, q in big:
            c = np.hypot(np.abs(u) - x, t - y) - q
            m = c if m is None else melt(m, c, 0.014)
        for x, y in toes:
            m = np.minimum(m, (np.hypot((u - x) / r[0], (t - y) / r[1]) - 1) * r[0])
        return m + 0.05 * ss(*seen, face)
    out = np.full(len(p), 0.05)
    kh, kf = sp['limb']['hand'], sp['limb']['foot']
    for m, d in SIDES:
        on = p[:, 0] * d > 0
        R = hand_frame(rig, m)
        e = (p - rig.pos[f'hand_{m}']) @ R / kh / np.array([*sp['limb']['hand_shape'][:2], 1.0])
        h = paw(e[:, 0], e[:, 1], -(n @ R[:, 2]), [(0, 0.033, 0.0165), (0.0150, 0.0200, 0.0145)], [(x, 0.0680 - abs(x) * 0.50) for x in HAND_X], (0.0106, 0.0128)) * kh
        x0 = rig.pos[f'foot_{m}'][0]
        f = paw((p[:, 0] - x0) / kf, (p[:, 2] - sp['limb']['foot_z']) / kf, -n[:, 1], [(0, 0.029, 0.0190), (0.0185, 0.0130, 0.0165)], [(x, 0.0790 - abs(x) * 0.50) for x in FOOT_X], (0.0124, 0.0145), sp['limb']['sole']) * kf
        if sp['limb']['fist']:      # にぎった手では、肉球は指の中にかくれる
            h = np.full(len(p), 0.05)
        out = np.where(on, np.minimum(np.where(w.get('hand', 0) > 0.3, h, 0.05), np.where(w.get('foot', 0) > 0.3, f, 0.05)), out)
    return out


def brow_at(sp, q):
    """まゆの毛束を盛る所 0..1（頭の座標）。目の中心の真上から外へ、設計書の fur.brow の形で"""
    b = sp['fur']['brow']
    x, y = np.abs(q[:, 0]) - sp['eye']['c'][0] - b['x'], q[:, 1] - sp['eye']['c'][1] - b['y']
    c, s_ = np.cos(np.radians(b['tilt'])), np.sin(np.radians(b['tilt']))
    u, v = (c * x + s_ * y) / b['long'], c * y - s_ * x
    th = b['thick'] * ss(-1.15, -0.55, u) * (1 - (1 - b['end']) * ss(-0.30, 1.05, u))
    return ss(1.15, 0.80, np.abs(u)) * ss(1.25, 0.75, np.abs(v + b['arch'] * u * u) / np.maximum(th, 1e-4)) * ss(0.0, 0.04, q[:, 2])


def length(sp, rig, p, n, w):
    """毛の長さ(m)"""
    q, Y = head_local(sp, p), level(sp, p[:, 1])
    ax = np.abs(q[:, 0])
    L = np.zeros(len(p))
    g = sp['fur']
    # 胴
    front = ss(0.2, 0.8, n[:, 2]) * ss(0.36, 0.52, Y)
    low = ss(0.26, 0.16, Y)                                   # 脚の付け根へ向かって短くし、すそを作らない
    belly = ss(0.0, 0.6, n[:, 2]) * ss(0.50, 0.40, Y)
    b0, b1, b2, b3 = g['body']
    body = b0 + b1 * front - b2 * low - b3 * belly * (1 - low)
    hang = 1 - 0.55 * ss(-0.15, -0.70, n[:, 1]) * ss(0.30, 0.22, Y)   # 下を向いた面の毛は、すだれのように下がって見えるので短く
    L += w.get('body', 0) * body * hang
    L += w.get('neck', 0) * g['neck']
    L += w.get('tail', 0) * g['tail']
    L += w.get('leg', 0) * (g['leg'][0] + g['leg'][1] * ss(0.075, 0.18, Y)) * hang
    L += w.get('foot', 0) * (g['foot'][0] + g['foot'][1] * ss(0.055, 0.095, Y))
    arm = np.zeros(len(p))
    a0, a1, a2 = g['arm']
    for m, d in SIDES:
        a, b = rig.pos[f'arm1_{m}'], rig.pos[f'hand_{m}']
        t = np.clip((p - a) @ (b - a) / np.dot(b - a, b - a), 0, 1)
        arm = np.where(p[:, 0] * d > 0, a0 - a1 * t + a2 * np.exp(-((t - 0.52) / 0.16) ** 2) * ss(0.35, -0.5, n[:, 2]), arm)  # ひじの後ろは飾り毛
    L += w.get('arm', 0) * arm
    L += w.get('hand', 0) * g['hand']
    # 頭: 鼻づらと目のまわりは短く、頬から首へ長く
    face = np.sqrt((q[:, 0] / 0.120) ** 2 + ((q[:, 1] - 0.010) / 0.090) ** 2 + ((q[:, 2] - 0.150) / 0.110) ** 2)
    h0, h1, h2 = g['head']
    hl = h0 + h1 * ss(0.75, 1.35, face) + h2 * ss(0.085, 0.120, q[:, 1]) * ss(0.075, 0.040, ax)   # 頭のてっぺんは少し立つ
    ruff = ss(0.075, 0.150, ax) * ss(0.050, -0.045, q[:, 1]) * ss(0.110, 0.040, q[:, 2])
    under = ss(-0.070, -0.110, q[:, 1]) * ss(0.110, 0.030, q[:, 2])
    hl = hl + g['ruff'] * np.maximum(ruff, under)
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
    if g['brow']:       # まゆの毛は、目の輪の上へもかぶさる
        hl = hl + g['brow']['add'] * brow_at(sp, q)
    L += w.get('head', 0) * hl
    L += w.get('muzzle', 0) * g['muzzle'] * (0.15 + 0.85 * clear)
    L += w.get('jaw', 0) * (g['jaw'][0] + g['jaw'][1] * under)
    e0, e1, e2, e3 = g['ear']
    for m, d in SIDES:
        e, R_ = ear_local(sp, p, d)
        u = e[:, 1] / sp['ear']['L']
        # 内側のふち（頭の中心寄り）の毛束
        side = (e[:, 0] * (-d)) / sp['ear']['w']
        face = ss(0.05, 0.45, facing(n, axis(R_, 2))) * ss(0.95, 0.60, side) * ss(-1.0, -0.80, side)
        L += w.get(f'ear_{m}', 0) * (e0 + e1 * ss(0.25, 0.85, side) * ss(0.85, 0.25, u) + e2 * ss(0.4, 0.95, np.abs(side)) + e3 * ss(0.20, 0.0, u)) * (1 - sp['ear']['bare'] * face)
    return sp['hair'](Place(sp, rig, p, n, w, None), L) if 'hair' in sp else L


def tuft_size(sp, p, w):
    """毛束の幅(m)"""
    q, t = head_local(sp, p), sp['tuft']
    b = t['body']
    s = np.full(len(p), b)
    hd = w.get('head', 0) + w.get('muzzle', 0) + w.get('jaw', 0)
    face = np.sqrt((q[:, 0] / 0.120) ** 2 + ((q[:, 1] - 0.010) / 0.095) ** 2 + ((q[:, 2] - 0.140) / 0.120) ** 2)
    s += hd * (t['head'][0] + t['head'][1] * ss(0.8, 1.6, face) - b)
    ruff = np.maximum(ss(0.085, 0.150, np.abs(q[:, 0])) * ss(0.030, -0.055, q[:, 1]) * ss(0.110, 0.040, q[:, 2]), ss(-0.070, -0.120, q[:, 1]) * ss(0.110, 0.030, q[:, 2]))
    s += hd * t['ruff'] * ruff + w.get('neck', 0) * t['neck']
    s += (w.get('ear_L', 0) + w.get('ear_R', 0)) * (t['ear'] - b)
    s += w.get('arm', 0) * (t['arm'] - b) + (w.get('hand', 0) + w.get('foot', 0)) * (t['paw'] - b) + w.get('leg', 0) * (t['leg'] - b)
    if t['tail']:
        s += w.get('tail', 0) * (t['tail'] - b)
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
        F += w.get(f'ear_{m}', np.zeros(len(p)))[:, None] * ((1 - lo) * (axis(Re, 1) + axis(Re, 0) * (k * 0.5)[:, None]) + lo * np.array([d * 0.45, -0.85, -0.10]))
    # 顔: 鼻先から外へ。頬は下と後ろへ流れる
    v = q - np.array(sp['whorl'])
    v = v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-6)
    ch = ss(0.030, -0.060, q[:, 1]) * ss(0.050, 0.120, np.abs(q[:, 0]) + np.maximum(0, -q[:, 1] - 0.05))
    v = v + ch[:, None] * np.stack([sp['fur']['cheek'][0] * np.sign(q[:, 0]), np.full(len(q), -0.90), np.full(len(q), -0.10)], 1)
    F += (w.get('head', np.zeros(len(p))) + w.get('muzzle', 0) + w.get('jaw', 0))[:, None] * v
    if 'comb' in sp:
        F = sp['comb'](Place(sp, rig, p, n, w, None), F)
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
    pants = ss(1.25, 0.70, r + j * 0.16) * ss(-0.03, -0.09, p[:, 2]) * c['pants']
    W += (w.get('body', 0) + w.get('neck', 0)) * np.maximum(bib, pants)
    sock = ss(0.016, -0.016, p[:, 1] - c['sock'] - j * 0.026 - c['sock_rise'] * ss(125, 35, th))
    W += w.get('leg', 0) * np.maximum(sock, bib * ss(0.10, 0.2, level(sp, p[:, 1])))
    W += w.get('foot', 0)
    for m, d in SIDES:
        on = p[:, 0] * d > 0
        a, b = rig.pos[f'arm2_{m}'], rig.pos[f'hand_{m}']
        t = (p - a) @ (b - a) / np.dot(b - a, b - a)
        W += w.get('arm', 0) * on * ss(-0.15, 0.15, t - c['glove'] - j * 0.22)
    W += w.get('hand', 0)
    W += w.get('tail', 0) * ss(-0.176, -0.196, p[:, 2] + j * 0.006) * c['tail_tip']
    for m, d in SIDES:
        if c.get('white_tip') == m:
            e = ear_local(sp, p, d)[0]
            W += w.get(f'ear_{m}', 0) * ss(-0.05, 0.05, e[:, 1] / sp['ear']['L'] - 0.79 - j * 0.060)
    W = np.clip(W, 0, 1)
    return sp['white'](Place(sp, rig, p, n, w, j), W) if 'white' in sp else W


class Place:
    """犬ごとの関数（設計書の white・marks と、毛の長さ hair(P, L)・流れ comb(P, F)）に渡す、毛の生えている場所。どれも、まっすぐ立った姿勢で考える。

    p 位置 / n 皮の向き / q 頭の座標 / w 部位の重み{'body','neck','leg','foot','arm','hand','tail','head','muzzle','jaw','ear_L','ear_R'}
    j 境目を毛束で乱す値(-1..1)。境目の式に足すと、毛のぎざぎざになる
    W 白い毛の範囲 0..1（marks のときだけ）。白い所に塗りたくない柄は、(1 - P.W) を掛ける
    r 毛束の中心へ寄せる前の、頭の座標（marks のときだけ q とちがう）。傷のような細い線は、q で塗ると毛束ごとに折れるので、こちらで塗る
    o まぶたと目の輪も、回す前の本当の位置（marks のときだけ p とちがう。まぶたの柄は、閉じたときにつながるように回した所で塗るため、目の上の線はこちらで塗る）
    """
    def __init__(self, sp, rig, p, n, w, j, W=None, raw=None, o=None):
        self.o = p if o is None else o
        self.sp, self.rig, self.p, self.n, self.w, self.j, self.W, self.q = sp, rig, p, n, w, j, W, head_local(sp, p)
        self.r = self.q if raw is None else head_local(sp, raw)

    def part(self, *names):
        """部位の重みの合計"""
        return sum(self.w.get(k, np.zeros(len(self.p))) for k in names)

    @property
    def around(self):
        """体のまわりの角度(度)。0=正面 180=背中"""
        return np.degrees(np.abs(np.arctan2(self.p[:, 0], self.p[:, 2] + 0.03)))

    @property
    def cheek(self):
        """顔のまわりの角度(度)。0=正面 180=うしろ"""
        return np.degrees(np.arctan2(np.abs(self.q[:, 0]), self.q[:, 2] + 0.02))

    def eye(self):
        """目の中心から見た位置 (外, 上, 前)。眼球の半径を 1 とする"""
        from sculpt import eye_fit
        out = np.zeros_like(self.p)
        for _, d in SIDES:
            c, R, r = eye_fit(self.sp, d)
            on = self.p[:, 0] * d > 0
            out[on] = ((self.p[on] - c) @ R / r) * np.array([d, 1, 1])
        return out

    def ear(self):
        """耳の (付け根 0 → 先 1, 内側のふち -1 → 外側のふち +1)"""
        u, s = np.zeros(len(self.p)), np.zeros(len(self.p))
        for _, d in SIDES:
            e, on = ear_local(self.sp, self.p, d)[0], self.p[:, 0] * d > 0
            u[on], s[on] = e[on, 1] / self.sp['ear']['L'], e[on, 0] * d / self.sp['ear']['w']
        return u, s


def ear_inside(sp, p, n, w, j):
    """耳の内側の桃色の範囲"""
    I = np.zeros(len(p))
    c = sp['coat']
    (a0, a1), (b0, b1) = c['ear_in']
    for m, d in SIDES:
        e, R = ear_local(sp, p, d)
        u = e[:, 1] / sp['ear']['L']
        from implicit import ear_width
        W = np.array([ear_width(float(x), 1.0, sp['ear']['wide'], sp['ear']['root'], sp['ear']['point']) for x in np.clip(u, 0, 1)]) * sp['ear']['w']
        s = e[:, 0] * d / np.maximum(W, 1e-4)      # +1 が外側のふち
        band = ss(a0, a1, s + j * 0.12 * c['ear_rag']) * ss(b0, b1, s + j * 0.22 * c['ear_rag'] + 0.20 * ss(0.5, 0.1, u))
        I += w.get(f'ear_{m}', 0) * band * ss(0.0, 0.35, facing(n, axis(R, 2))) * ss(0.02, 0.14, u + j * 0.06) * ss(c['ear_top'][0], c['ear_top'][1], u + j * c['ear_top'][2])
        if c['ear_roll']:       # 折れ耳の折り目のきわは、外の毛の色が巻きこんで見える
            f = ear_fold(sp, d)
            h = (np.sin(f[2]) * e[:, 0] + np.cos(f[2]) * (e[:, 1] - f[1] * sp['ear']['L'])) / sp['ear']['L']
            I *= np.where(p[:, 0] * d > 0, np.maximum(ss(-c['ear_roll'][0], -c['ear_roll'][1], h + j * 0.02), ss(*c['ear_roll'][2:], h)), 1)
    return np.clip(I, 0, 1)
