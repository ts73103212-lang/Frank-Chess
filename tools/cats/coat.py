"""猫の毛の長さ・流れ・色と柄。位置はすべて、皮を張る姿勢（form.py）の座標で考える。"""
from __future__ import annotations
import numpy as np
import form
from form import SIDES, TOES, ear_frame, eye_fit, eye_open, hp
from groom import mix, srgb, ss
from noise import fbm3, strands
from shape import ear_half, ry

F32 = np.float32
HAPPY = 27.5        # にっこり閉じた目の、まぶたの合わせ目の仰角(度)。src/characters/cat.ts と同じ値


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


class Place:
    """毛の生えている場所。p 位置（口を閉じた形で） / s 皮を張る姿勢（口を開けた形）での位置 / n 皮の向き / q 頭の座標 / w 部位の重み"""

    def __init__(self, sp, S, p, n, s=None, tail=None, soft=0.010):
        self.sp, self.p, self.n = sp, p, n
        self.s = p if s is None else s
        self.q = (p - np.array(sp['HC'])) / sp['HS']
        names, D = S.nearest(self.s, 5)
        w = np.exp(-(D - D.min(1, keepdims=True)) / soft)
        w /= w.sum(1, keepdims=True)
        self.w = {k: np.zeros(len(p)) for k in ('hand', 'foot')}
        self.w.update({k: w[:, i] for i, k in enumerate(names)})
        self.tail = np.full(len(p), -1.0) if tail is None else tail        # しっぽの付け根 0 → 先 1。しっぽ以外は -1
        for k in self.w:
            self.w[k] = np.where(self.tail >= 0, 0.0, self.w[k])
        self.w['tail'] = (self.tail >= 0).astype(float)
        self.ax = np.abs(self.q[:, 0])

    def part(self, *names):
        return sum((self.w.get(k, 0.0) for k in names), np.zeros(len(self.p)))

    @property
    def around(self):
        """体のまわりの角度(度)。0=正面 180=背中"""
        z0 = np.interp(self.p[:, 1], (0.10, 0.30, 0.50), (-0.10, -0.06, 0.01))
        return np.degrees(np.arctan2(np.abs(self.p[:, 0]), self.p[:, 2] - z0))

    @property
    def over(self):
        """頭を前から後ろへ回る角度(度)。0=目の高さの正面 90=てっぺん 180=後ろ"""
        return np.degrees(np.arctan2(self.q[:, 1], self.q[:, 2] + 0.10)) % 360

    @property
    def side(self):
        """顔のまわりの角度(度)。0=正面 90=真横"""
        return np.degrees(np.arctan2(self.ax, self.q[:, 2] + 0.10))

    def eye(self):
        """目の中心から見た位置 (外, 上, 前)。眼球の半径を 1 とする"""
        out = np.zeros_like(self.p)
        for _, d in SIDES:
            c, R, r = eye_fit(self.sp, d)
            on = self.p[:, 0] * d > 0
            out[on] = ((self.p[on] - c) @ R / r) * np.array([d, 1, 1])
        return out

    def ear(self):
        """耳の (付け根 0 → 先 1, 内のふち -1 → 外のふち +1, 表を向く度合い -1..1)"""
        e = self.sp['ear']
        u, s, f = np.zeros(len(self.p)), np.zeros(len(self.p)), np.zeros(len(self.p))
        for _, d in SIDES:
            on = self.p[:, 0] * d > 0
            R = ear_frame(self.sp, d)
            b = np.array(e['base']) * (d, 1, 1)
            x = (self.q[on] - b) @ R
            t = x[:, 1] / e['L']
            W = np.array([ear_half(float(k), e['w'], e['tip']) for k in np.clip(t, -0.2, 0.97)])
            u[on], s[on], f[on] = t, (x[:, 0] * d - e['lean'] * np.maximum(t, 0) ** 2 * e['w']) / np.maximum(W, 1e-3), self.n[on] @ R[:, 2]
        return u, s, f

    def arm(self):
        """前足の 肩 0 → ひじ 1 → 手首 2"""
        out = np.zeros(len(self.p))
        for _, d in SIDES:
            on = self.p[:, 0] * d > 0
            s, e, w = form.arm(self.sp, d)
            x = self.p[on]
            a = np.clip((x - s) @ (e - s) / np.dot(e - s, e - s), 0, 1)
            b = np.clip((x - e) @ (w - e) / np.dot(w - e, w - e), 0, 1.2)
            near = np.linalg.norm(x - s - a[:, None] * (e - s), axis=1) < np.linalg.norm(x - e - b[:, None] * (w - e), axis=1)
            out[on] = np.where(near & (a < 0.999), a, 1 + b)
        return out

    def paw(self):
        """足先の座標 (外, 前, 足の裏を向く度合い)。大きさ k=1 の足で"""
        out = np.zeros((len(self.p), 3))
        a, f = self.sp['arm'], self.sp['foot']
        for m, d in SIDES:
            on = self.p[:, 0] * d > 0
            hand = on & (self.w['hand'] > self.w['foot'])
            A = form.lift(self.sp, d)
            rest = form.arm(self.sp, d, True)[2]
            o = form.arm(self.sp, d)[2] + A @ (np.array([rest[0], 0, rest[2] + a['toe_z']]) - rest)
            for k, R, o, g in ((hand, A @ ry(d * a['turn']), o, a['paw']), (on & ~hand, ry(d * f['turn']), np.array(f['at']) * (d, 0, 1), f['k'])):
                e = (self.p[k] - o) @ R / g
                out[k] = np.stack([e[:, 0] * d, e[:, 2], -(self.n[k] @ R[:, 1])], 1)
        return out


def pads(P):
    """肉球の縁からの距離(m, 足の大きさ 1 で)。内側が負"""
    e = P.paw()
    x, z, face = e.T

    def melt(a, b, k):
        h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
        return b + (a - b) * h - k * h * (1 - h)
    m = melt(np.hypot(x, z - 0.022) - 0.0155, np.hypot(np.abs(x) - 0.0135, z - 0.0085) - 0.0125, 0.012)
    for t in TOES:
        m = np.minimum(m, (np.hypot((x - t * 0.96) / 0.0098, (z - 0.0665 + abs(t) * 0.52) / 0.0125) - 1) * 0.0098)
    return np.where(P.part('hand', 'foot') > 0.3, m + 0.05 * ss(0.35, 0.0, face), 0.05)


def lip_line(sp, x, z, wave='wave'):
    """閉じた口の線の高さ（頭の座標）。shape.lip と同じ式。wave='low' で下くちびる"""
    q = sp['lip']
    t = np.clip((z - q['z0']) / (q['z1'] - q['z0']), 0, 1)
    t = t * t * (3 - 2 * t)
    s = np.minimum(1.3, np.abs(x) / q['ax'])
    return q['y0'] + (q['y1'] - q['y0']) * t + q['curl'] * s * s - q[wave] * np.sin(np.minimum(1.0, np.abs(x) / (q['ax'] * 0.62)) * np.pi) * t


def length(P):
    """毛の長さ（体の高さを 1 として）"""
    sp, q, ax, p, n = P.sp, P.q, P.ax, P.p, P.n
    g = sp['fur']
    th = P.around
    L = P.part('body') * (g['body'] + (g['bust'] - g['body']) * ss(70, 25, th) * ss(g['bust_y'][0], g['bust_y'][1], p[:, 1]) - g['low'] * ss(0.14, 0.05, p[:, 1]))
    L = L * (1 - 0.6 * ss(-0.2, -0.8, n[:, 1]) * ss(0.12, 0.05, p[:, 1]))      # 床に着くおしりの下
    L += P.part('neck') * (g['neck'] + g['ruff'] * ss(150, 40, th))
    L += P.part('leg') * (g['leg'] - 0.6 * g['leg'] * ss(0.10, 0.03, p[:, 1]))
    L += P.part('foot') * g['paw'] + P.part('hand') * g['paw']
    u = P.arm()
    L += P.part('arm') * np.interp(u, (0, 0.8, 1.6, 2.0), g['arm'])
    # ---- 頭
    e = P.eye()
    er = np.linalg.norm(e, axis=1)
    face = np.sqrt((q[:, 0] / 0.80) ** 2 + ((q[:, 1] + 0.10) / 0.62) ** 2 + ((q[:, 2] - 1.02) / 0.80) ** 2)
    h = g['face'] + (g['head'] - g['face']) * ss(0.55, 1.15, face) + g['crown'] * ss(45, 80, P.over) * ss(0.35, 0.05, ax) * (P.over < 150)
    ch = ss(0.62, 0.98, ax) * ss(0.22, -0.22, q[:, 1]) * ss(0.80, 0.35, q[:, 2])                  # 頬の房
    un = ss(-0.50, -0.72, q[:, 1]) * ss(0.80, 0.20, q[:, 2])
    nape = ss(-0.35, -0.75, q[:, 2]) * ss(0.35, -0.35, q[:, 1])
    h = h + np.maximum(np.maximum(g['cheek'] * ch, g['chin'] * un), (g['neck'] - g['head']) * nape)
    clear = ss(1.03, 1.34, er)                                                                  # 目のふちには毛をかぶせない
    h = h * (0.10 + 0.90 * clear)
    if g.get('brow'):
        h = h + g['brow']['add'] * brow_at(P, e)
    L += P.part('head') * h
    L += P.part('muzzle') * (g['muzzle'] * (0.30 + 0.70 * ss(0.10, 0.26, np.linalg.norm(q - np.array(sp['nose']['at']), axis=1))) * (0.25 + 0.75 * clear))
    L += P.part('jaw') * (g['muzzle'] + (g['chin'] - g['muzzle']) * ss(0.78, 0.45, q[:, 2]) * ss(-0.55, -0.68, q[:, 1]))
    if sp.get('scar'):
        L = L * (1 - 0.92 * scar_at(P)[0])
    # ---- 耳: 外側は短く、内のふちの根もとから長い房
    u, s, f = P.ear()
    inn = ss(0.10, 0.50, f)
    back, tuft, edge = g['ear']
    root = ss(0.16, -0.02, u)
    outer = back + edge * ss(0.72, 1.0, np.abs(s)) + (g['head'] - back) * root
    lock = tuft * ss(0.72, 0.10, u) * np.maximum(ss(-0.05, -0.70, s), 0.45 * ss(0.55, 0.90, s) * ss(0.35, 0.05, u))
    L += P.part('ear_L', 'ear_R') * (outer * (1 - inn) + inn * (0.10 * back + lock + edge * ss(0.86, 1.0, np.abs(s))))
    L += P.part('ear_L', 'ear_R') * g.get('ear_tip', 0) * ss(0.80, 1.0, u)
    # ---- しっぽ
    t = P.tail
    a = g['tail']
    L += P.part('tail') * np.interp(t, np.linspace(0, 1, len(a)), a)
    return L


def ear_lock(w):
    """耳の内側の房が、どこまで伸びるか。w は1本の毛に沿って変わらない値なので、先だけがふぞろいにとがる"""
    out = np.zeros(len(w))
    for n, a in ((9.0, 0.30), (21.0, 0.34)):
        x = w * n + 0.37 * n
        i = np.floor(x)
        r = np.modf(np.sin(i * 127.1 + n * 31.7) * 43758.5453)[0]
        out += a * np.abs(r) * (1 - np.abs(2 * (x - i) - 1)) ** 0.7
    return out


def scar_at(P):
    """鼻すじの古い傷: (毛の抜けた所 0..1, そのふち 0..1)"""
    d = stroke(P.q[:, 0], P.q[:, 1], P.sp['scar'], 1.0)
    on = (P.q[:, 2] > 0.5) * P.part('head', 'muzzle')
    return ss(-0.006, 0.006, d) * on, ss(-0.030, -0.004, d) * on


def brow_at(P, e):
    """まゆの毛束を盛る所 0..1。目の正面から見て、眼球の半径を 1 とした位置"""
    b = P.sp['fur']['brow']
    x, y = e[:, 0] - b['at'][0], e[:, 1] - b['at'][1]
    c, s = np.cos(np.radians(b['tilt'])), np.sin(np.radians(b['tilt']))
    u, v = (c * x + s * y) / b['long'], c * y - s * x
    return ss(1.15, 0.75, np.abs(u)) * ss(1.3, 0.6, np.abs(v + b['arch'] * u * u) / b['thick']) * ss(0.0, 0.3, e[:, 2])


def flow(P):
    """毛の流れ（皮に沿う単位ベクトル）と、寝かせ具合 0..1"""
    sp, q, p, n = P.sp, P.q, P.p, P.n
    N = len(p)
    F = np.zeros((N, 3))
    down = np.array([0.0, -1.0, 0.0])
    out = unit(np.stack([p[:, 0], np.zeros(N), p[:, 2] + 0.05], 1))
    part = np.sign(p[:, 0]) * ss(0.0, 0.03, np.abs(p[:, 0])) * (0.10 + 0.25 * ss(0.2, -0.6, n[:, 2]))
    F += P.part('body', 'neck')[:, None] * (down + out * 0.15 + part[:, None] * np.array([1.0, 0, 0]))
    if 'tip' in sp['fur']:          # 顔だけの絵: 垂れる毛は、あごの下の1点へ集まる
        F += 6 * P.part('neck')[:, None] * unit(np.array(sp['fur']['tip']) - q)
    F += P.part('leg')[:, None] * np.array([0, -0.80, 0.55])
    for m, d in SIDES:
        on = (p[:, 0] * d > 0).astype(float)
        s, e, w = form.arm(sp, d)
        u = P.arm()
        F += (P.part('arm') * on)[:, None] * np.where((u < 1)[:, None], unit(e - s), unit(w - e))
        F += (P.part('hand') * on)[:, None] * (form.lift(sp, d) @ np.array([0, -0.25, 0.95]))
    F += P.part('foot')[:, None] * np.array([0, -0.25, 0.95])
    # 顔: 鼻先から外へ。頬は外と下へ、頭の後ろは下へ
    v = unit(q - np.array(sp['whorl']))
    ch = ss(0.10, -0.30, q[:, 1]) * ss(0.40, 0.85, P.ax)
    bk = ss(0.15, -0.55, q[:, 2])
    un = ss(-0.45, -0.70, q[:, 1])
    v = v + ch[:, None] * np.stack([0.55 * np.sign(q[:, 0]), np.full(N, -0.55), np.full(N, -0.15)], 1) + (1.5 * bk)[:, None] * down + un[:, None] * np.array([0, -0.7, -0.35])
    F += P.part('head', 'muzzle', 'jaw')[:, None] * v
    u, s, f = P.ear()
    for m, d in SIDES:
        on = P.part(f'ear_{m}') * (p[:, 0] * d > 0)
        R = ear_frame(sp, d)
        inn = ss(0.0, 0.5, f)[:, None]
        k = np.clip(s, -1, 1)[:, None]
        back = R[:, 1] + R[:, 0] * d * k * 0.45
        # 内側の房は、内のふちから外へ向かって、開きを横切る
        fan = R[:, 0] * d * (0.85 * ss(0.4, -0.6, s) - 0.5 * ss(0.4, 0.9, s))[:, None] + R[:, 1] * 0.62 + R[:, 2] * 0.45
        lo = ss(0.14, -0.05, u)[:, None] * (1 - inn)
        F += on[:, None] * ((back * (1 - inn) + fan * inn) * (1 - lo) + lo * np.array([d * 0.45, -0.70, -0.35]))
    if 'dir' in P.__dict__:
        F = np.where((P.tail >= 0)[:, None], P.dir, F)
    F = F - n * np.sum(F * n, 1, keepdims=True)
    flat = np.linalg.norm(F, axis=1)
    F = unit(F)
    lean = 0.84 + 0.05 * P.part('body') - sp['fur'].get('tail_up', 0.10) * P.part('tail') - sp['fur']['cheek_up'] * P.part('head') * ch + 0.06 * P.part('hand', 'foot', 'muzzle')
    lean = lean - sp['fur']['ruff_up'] * P.part('neck')
    lean = np.where(P.tail >= 0, lean * ss(0.0, 0.8, flat), lean)          # しっぽの先のふたでは、毛がまっすぐ立つ
    return F, lean


def tuft_size(P):
    """毛束の幅（体の高さを 1 として）"""
    t = P.sp['tuft']
    s = np.full(len(P.p), t['body'])
    face = np.sqrt((P.q[:, 0] / 0.85) ** 2 + ((P.q[:, 1] + 0.05) / 0.70) ** 2 + ((P.q[:, 2] - 1.0) / 0.80) ** 2)
    s += P.part('head', 'muzzle', 'jaw') * (t['face'] + (t['head'] - t['face']) * ss(0.7, 1.4, face) - t['body'])
    s += P.part('ear_L', 'ear_R') * (t['ear'] - t['body']) + P.part('arm') * (t['arm'] - t['body']) + P.part('hand', 'foot') * (t['paw'] - t['body'])
    return s


def lip_far(P, S):
    """口のふちからの距離。上くちびると下くちびるの、それぞれの線からの高さでも測る"""
    q, s = P.q, (P.s - np.array(P.sp['HC'])) / P.sp['HS']
    low = s[:, 1] < lip_line(P.sp, s[:, 0], s[:, 2]) - 0.02           # 口を開けた形で、上くちびるより下にあるのが、下くちびる
    y = np.where(low, lip_line(P.sp, q[:, 0], q[:, 2], 'low'), lip_line(P.sp, q[:, 0], q[:, 2]))
    return np.maximum(S.carve(P.s, 'mouth'), 0.80 * np.abs(q[:, 1] - y) * (q[:, 2] > 0.2) * P.sp['HS'])


def in_mouth(P, S, outer):
    """(口の中か, 切り抜く前の面からの深さ)。くちびるの下側の浅い所は、まだ毛の生えた皮とみなす"""
    k = P.sp['HS']
    far, deep = S.carve(P.s, 'mouth'), -outer.eval(P.s)
    if getattr(outer, 'closed', None):          # 口を閉じると隠れる所は、開けた形で浅く見えても、口の中
        deep = np.maximum(deep, -outer.closed.eval(P.p))
    return (P.part('head', 'muzzle', 'jaw', 'neck') > 0.4) & (P.q[:, 2] > 0.1) & ((far < 0.008 * k) | (deep > 0.030 * k) & (far < 0.08 * k)), deep


def fur(P, S, lid, outer):
    """頂点ごとの毛の長さと流れ（長さ=寝かせ具合）"""
    sp, q = P.sp, P.q
    k = sp['HS']
    L = length(P)
    big = fbm3((P.p * sp['scale']).astype(F32), 26.0, 2, 9.0) * 2 - 1
    L = L * (1 + 0.36 * big * ss(0.012, 0.03, L * sp['scale']))
    hd = P.part('head', 'muzzle', 'jaw')
    L = L * np.where((hd > 0.4) & (q[:, 2] > 0.2), ss(0.006 * k, 0.075 * k, lip_far(P, S)), 1) * np.where(hd > 0.4, ss(0.012 * k, 0.06 * k, S.carve(P.s, 'socket')), 1)
    at, nk = np.array(sp['nose']['at']), sp['nose']['k']
    nose = np.linalg.norm((q - at - np.array([0, -0.015, -0.02])) / (np.array([0.135, 0.100, 0.120]) * nk), axis=1)
    L = L * ss(0.95, 1.35, nose)
    L = L * ss(0.0, 0.007, pads(P))
    L[in_mouth(P, S, outer)[0]] = 0
    for i, _, _, th in shut_lids(sp, P.p, lid):       # まぶた: 閉じたとき、まわりの輪に接する所は短く
        L[i] = 0.0024 / sp['scale'] * (1 - 0.58 * ss(-16, 1, th))
    fl, lean = flow(P)
    return np.where(L * sp['scale'] < 0.0008, 0, L), fl * lean[:, None]


def shut_lids(sp, a, lid):
    """まぶたの点を、にっこり閉じた所まで回す行き先。[(選ぶ点, 位置を回す関数, 法線を回す関数, 目の開きの縁からの角度)]"""
    t = np.radians(HAPPY)
    E = np.array([[1, 0, 0], [0, np.cos(t), np.sin(t)], [0, -np.sin(t), np.cos(t)]])
    out = []
    for m, d in SIDES:
        c, R, r = eye_fit(sp, d)
        k, Q = (lid > 0.5) & (a[:, 0] * d > 0), (R @ E @ R.T).T
        x, y, z = unit((a[k] - c) @ Q @ R).T
        rim = np.degrees(np.arccos(np.clip(z, -1, 1))) - eye_open(sp, np.arctan2(x, y))
        out.append((k, lambda v, c=c, Q=Q: (v - c) @ Q + c, lambda n, Q=Q: n @ Q, rim))
    return out


def stroke(u, v, line, wide, scale=(1, 1)):
    """折れ線までの距離から、筆の跡 0..1。line=[(u, v, 太さ)]。端へ向かって細くなる"""
    best = np.full(len(u), -9.0)
    U, V = u / scale[0], v / scale[1]
    for (a, b, r0), (c, d, r1) in zip(line[:-1], line[1:]):
        a, b, c, d = a / scale[0], b / scale[1], c / scale[0], d / scale[1]
        k = np.clip(((U - a) * (c - a) + (V - b) * (d - b)) / max((c - a) ** 2 + (d - b) ** 2, 1e-9), 0, 1)
        r = wide * (r0 + (r1 - r0) * k)
        best = np.maximum(best, r - np.hypot(U - a - k * (c - a), V - b - k * (d - b)))
    return best


def paint(sp, S, outer, P, lid, ao, tc, tid, th):
    """P: 塗る点 / lid: まぶた=1 / ao: 0..1 / tc: 毛束の中心, tid: 束ごとの乱数 0..1, th: 束の中で中心ほど 1"""
    c = sp['coat']
    N, k, m = len(P.p), sp['HS'], sp['scale']
    lids = lid > 0.5
    p, n, tc, pos = P.p.copy(), P.n.copy(), tc.copy(), P.s.copy()
    for i, at, to, _ in shut_lids(sp, p, lid):      # まぶたの柄は、閉じたときに、まわりの毛とつながる所の柄
        p[i], n[i], tc[i], pos[i] = at(p[i]), to(n[i]), at(tc[i]), at(pos[i])
    dirs = P.__dict__.get('dir')
    P = Place(sp, S, p, n, pos, P.tail)
    if dirs is not None:
        P.dir = dirs
    fl, _ = flow(P)
    L = length(P)
    a, f = (p * m).astype(F32), fl.astype(F32)
    long = ss(0.008, 0.030, L * m)
    lines = lambda freq, l0, l1, seed: (strands(a, f, freq, l0, 14, seed) * (1 - long) + strands(a, f, freq, l1, 20, seed) * long) * 2 - 1  # noqa: E731
    h1, h2, tuft = lines(c['hair'][0], 0.014, 0.030, 3.0), lines(c['hair'][1], 0.022, 0.046, 7.0), lines(c['hair'][2], 0.040, 0.080, 11.0)
    big = fbm3(a, 7.0, 3, 5.0) * 2 - 1
    hair = ss(0.10, 0.62, h2) + 0.75 * ss(0.12, 0.62, h1) - ss(-0.18, -0.68, h2) - 0.75 * ss(-0.18, -0.68, h1)
    jt = np.clip(0.55 * h2 + 0.45 * h1 + 0.25 * tuft + 0.22 * (tid * 2 - 1), -1.2, 1.2)
    # 色の境目は、毛1本ずつが入りまじる。束の中心もわずかに引きこむ
    pull = (tc - p) * (0.12 + 0.30 * long)[:, None]
    B = Place(sp, S, p + pull, n, pos + pull, P.tail)
    hd, ear = P.part('head', 'muzzle', 'jaw'), P.part('ear_L', 'ear_R')
    tone = 0.045 * big + 0.035 * tuft + 0.115 * hair + 0.020 * (tid * 2 - 1) + 0.02 * long * (th - 0.45)
    tone = tone + hd * (0.07 * ss(0.2, -0.4, P.q[:, 1]) + 0.05 * ss(0.4, 0.9, P.q[:, 2]) - 0.02) + P.part('body', 'neck') * (0.08 * ss(-0.3, 0.6, n[:, 2]) - 0.06 * ss(0.0, -0.9, n[:, 2])) - 0.06 * ear * ss(0.0, -0.4, n[:, 2])

    def tint(mid, dark, light, t):
        mid, dark, light = (np.broadcast_to(srgb(x), (N, 3)) for x in (mid, dark, light))
        return np.where((t < 0)[:, None], mix(mid, dark, np.clip(-t * 3.0, 0, 1)), mix(mid, light, np.clip(t * 3.0, 0, 1)))
    col = tint(*c['fur'], tone)
    pale = np.zeros(N)
    for mask, *hexes in sp['marks'](B, jt, big):
        col = mix(col, tint(*hexes, tone), np.clip(mask, 0, 1))
        pale = pale * (1 - np.clip(mask, 0, 1)) + np.clip(mask, 0, 1) * (srgb(hexes[0]).mean() > 0.62)
    coat = col
    # ---- 耳の内側
    u, s, face = B.ear()
    j = 0.35 * (tid * 2 - 1) + 0.7 * h2 + 0.4 * h1
    ins = ear * ss(0.05, 0.40, face) * ss(1.0, 0.80, np.abs(s) + 0.05 * j) * ss(0.02, 0.12, u + 0.05 * j) * ss(0.97, 0.86, u + 0.04 * j)
    pink = mix(np.broadcast_to(srgb(c['ear'][1]), (N, 3)), srgb(c['ear'][0]), np.clip(0.75 * ss(0.05, 0.75, u) + 0.55 * ss(0.25, 0.95, np.abs(s)) + 0.12 * h2, 0, 1))
    col = mix(col, pink, ins)
    lock = ear * ss(0.05, 0.40, face) * ss(0.05, -0.05, s + 1.10 * u - 0.05 - ear_lock(u - 0.31 * s))                       # 内のふちから開きを横切る房は、淡い色。先はふぞろい
    col = mix(col, tint(*c['pale'], tone + 0.05), 0.92 * lock)
    pale = np.maximum(pale * (1 - ins), lock)
    # ---- 大きな陰
    shade = np.where(pale[:, None] > 0.5, mix(np.array([c['shade'][0]]), np.ones(3), ao), mix(np.array([c['shade'][1]]), np.ones(3), ao))
    body = np.clip(1 - hd - ear - P.part('hand', 'foot'), 0, 1)
    e = P.eye()
    body = np.maximum(body, 1.8 * ss(2.3, 1.5, np.linalg.norm(e, axis=1)))        # 目のくぼみの陰は、まぶたの輪で隠れるので塗らない
    col = col * (1 - (1 - shade) * np.clip(1 - 0.55 * body, 0, 1)[:, None])
    # 頭の下に落ちる陰
    under = P.part('body', 'neck') * ss(sp['neck'][1] - 0.08, sp['neck'][1] + 0.05, p[:, 1] + 0.006 * h2) * (0.35 + 0.65 * ss(-0.35, 0.25, n[:, 2]))
    col = col * mix(np.ones((N, 3)), np.where(pale[:, None] > 0.5, np.array([c['under'][0]]), np.array([c['under'][1]])), 0.75 * under)
    # 指の間のくぼみ
    paw = P.part('hand', 'foot')
    i = np.flatnonzero(paw > 0.3)
    if len(i):
        s0 = S.eval(pos[i])
        gap = np.mean([np.clip((t - (S.eval(pos[i] + n[i] * t) - s0)) / t, 0, 1) for t in (0.005, 0.010, 0.016)], 0)
        x, z, _ = P.paw()[i].T
        cut = np.min([np.abs(np.abs(x) - t) for t in (0.0, 0.0268)], 0)                       # 指と指のあいだの線
        cut = ss(0.0032, 0.0006, cut) * ss(0.052, 0.072, z + 0.4 * np.abs(x))
        col[i] = col[i] * mix(np.ones((len(i), 3)), np.array([c['toe']]), np.clip(np.maximum(1.5 * (gap - 0.10) * ss(0.02, 0.05, z), 0.80 * cut), 0, 0.90) * paw[i])
    # ---- 口: くちびるの線、口の中、鼻から口への縦の線
    q = P.q
    near = (hd > 0.5) & (q[:, 2] > 0.2)
    x = P.ax / sp['lip']['ax']
    wide = (c['lip_line'] * ss(1.05, 0.80, x) * (0.65 + 0.35 * ss(0.0, 0.25, x))) * k
    lip = ss(wide + 0.004 * k, wide - 0.004 * k, lip_far(P, S)) * near
    inside, depth = in_mouth(P, S, outer)
    lipc = np.broadcast_to(srgb(c['lip']), (N, 3))
    mc = mix(mix(lipc, srgb('#9A4540'), ss(0.03 * k, 0.08 * k, depth)), srgb('#350D0F'), ss(0.10 * k, 0.24 * k, depth))
    # ひげのふくらみの下側は、口を閉じると横から見える。ふちだけは毛の色のまま、奥へ向かって暗くする
    skin = tint(*c['pale'], tone - 0.10)
    sy = (pos - np.array(sp['HC'])) / k
    mc = mix(skin, mc, np.where(sy[:, 1] > lip_line(sp, sy[:, 0], sy[:, 2]) - 0.02, ss(c.get('pad_under', (0.045, 0.075))[0] * k, c.get('pad_under', (0.045, 0.075))[1] * k, depth), 1.0))
    phil = np.exp(-(q[:, 0] / 0.0085) ** 2) * ss(0.86, 0.92, q[:, 2]) * near * (q[:, 1] < sp['nose']['at'][1] - 0.05) * (q[:, 1] > lip_line(sp, q[:, 0], q[:, 2]) - 0.01)
    col = mix(col, lipc, np.maximum(lip, 0.85 * phil))
    # ひげの根もとの点々
    for r in sp['whisker']['rows']:
        for w in r:
            dot = np.linalg.norm(np.stack([P.ax - w[0], q[:, 1] - w[1]], 1), axis=1)
            col = mix(col, srgb(c['dot']), 0.70 * ss(0.022, 0.008, dot) * (P.part('muzzle') > 0.3) * (q[:, 2] > 0.7))
    col = np.where(inside[:, None], mc, col)
    # ---- 肉球
    pd = pads(P)
    pc = srgb(c['pad'])
    col = col * (1 - 0.22 * ss(0.0050, 0.0, pd))[:, None]
    col = mix(col, mix(np.broadcast_to(pc * 0.74, (N, 3)), np.minimum(pc * 1.12, 1), ss(-0.0005, -0.0075, pd) * (0.86 + 0.14 * big)), ss(0.0007, -0.0007, pd))
    if sp.get('scar'):
        cut, rim = scar_at(P)
        col = mix(mix(col, srgb(c['scar'][1]), 0.45 * rim), srgb(c['scar'][0]), 0.85 * cut)
    # 目のふちの濃い毛（目頭のくさび形）
    wedge = stroke(e[:, 0], e[:, 1], c['tear'], 1.0)
    col = mix(col, srgb(c['tear_col']), c['tear_on'] * ss(-0.05, 0.05, wedge + 0.05 * jt) * (e[:, 2] > 0) * (hd > 0.5))
    # まぶた: 閉じ目の線の近くほど、体の毛の色が濃い。淡い一色だと、閉じた目が卵に見える
    el = np.degrees(np.arctan2(e[:, 1], e[:, 2])) - HAPPY
    near = np.exp(-(el / np.where(el > 0, 26.0, 20.0)) ** 2) * np.clip(0.72 + 0.30 * jt, 0, 1)
    col[lids] = mix(coat, tint(*c['fur'], 1.5 * tone + 0.05), 0.80 * near)[lids]
    return np.clip(col, 0, 1)
