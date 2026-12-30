"""毛ではない部品: 鼻・歯・舌・まつ毛・肉球・革ひも・ペンダント。作図の姿勢で作り、皮を張る姿勢へ移す。"""
from __future__ import annotations
import numpy as np
import hard as H
import pendant
from groom import srgb, ss
from implicit import polygonize
from mesh import decimate
from rig import SIDES
from sculpt import eye_fit, eye_open, hp, lid_drop, nose_shape
from skin import lip_surface


def teeth_row(C, sp, solid, white):
    """口角の手前から反対側まで並ぶ、四角い歯。設計書の teeth_row = dict(up=歯の数, low=歯の数, arch=歯の並ぶ弧(左右の半径, 中心の前後, 前への半径, 正面から何度まで), high=(上の歯の長さ, 下の歯の長さ), t=厚みの半分, root=口の線から付け根まで, back=下の歯を内へ寄せる量)。
    長さはどれも頭の座標。歯の高さは、その外側のくちびるの線に合わせる"""
    q, k = sp['teeth_row'], sp['HS']
    rx_, cz, rz_, end = q['arch']
    deep = lambda P: solid.eval(np.array(sp['HC']) + P * k)  # noqa: E731
    for up, count, high, back in ((1, q['up'], q['high'][0], 0.0), (-1, q['low'], q['high'][1], q['back'])):
        a = np.radians(np.linspace(-end, end, 400))
        L = np.stack([(rx_ - back) * np.sin(a), cz + (rz_ - back) * np.cos(a)], 1)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]
        w = s[-1] / count / 2
        for m in (np.arange(count) + 0.5) * 2 * w:
            o, e = (np.array([np.interp(m + d, s, L[:, c]) for c in (0, 1)]) for d in (0.0, 0.002))
            side = np.array([e[0] - o[0], 0, e[1] - o[1]]) / np.linalg.norm(e - o)
            out = np.array([-side[2], 0, side[0]])
            out = out if out @ np.array([o[0], 0, o[1] - 0.08]) > 0 else -out
            r = np.linspace(0, 0.08, 81)
            R = np.stack([o[0] + out[0] * r, 0 * r, o[1] + out[2] * r], 1)
            R[:, 1] = lip_surface(sp, R[:, 0], R[:, 2])
            D = deep(R)
            y = R[int(np.argmax(D > 0)), 1]         # 外側のくちびるの線の高さ
            v, n, f, _ = H.lathe([(1.0, 0.0), (0.98, 0.55), (0.82, 0.90), (0.0, 1.0)], np.zeros(3), axis=(0, -up, 0), seg=8)
            c = np.sign(v) * np.abs(v) ** np.array([0.35, 1.0, 0.6])       # 丸い断面を、角の丸い四角に
            p = c[:, :1] * side * w * 1.06 + c[:, 1:2] * np.array([0, high, 0]) + c[:, 2:] * out * q['t']
            g = n[:, :1] * side / w + n[:, 1:2] * np.array([0, 1 / high, 0]) + n[:, 2:] * out / q['t']
            at = np.array([o[0], y + up * q['root'], o[1]]) - out * max(0.0, 0.012 + float(deep(np.array([[o[0], y, o[1]]]))[0]) / k)
            C.add(np.array(sp['HC']) + (at + p) * k, g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9), white, f, 'teethU' if up > 0 else 'teethD')


class Collect:
    def __init__(self, rig, bind, names):
        B = rig.matrices(bind)
        self.B, self.names, self.k = B, names, 0
        self.v, self.n, self.c, self.f, self.j, self.w = [], [], [], [], [], []
        self.span = {}  # 名前 → 頂点の範囲

    def add(self, v, n, c, f, bone, w=None, bones=None):
        """bone ひとつに付ける。w,bones を渡すと複数の骨で混ぜる"""
        v, n, f = np.asarray(v, float), np.asarray(n, float), np.asarray(f)
        m = len(v)
        # 面の裏返りを直す（裏向きの面は描かれない）
        g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        f = np.where((np.sum(g * n[f].mean(1), 1) < 0)[:, None], f[:, ::-1], f)
        if bones is None:
            bones, w = [bone], np.ones((m, 1))
        R = np.array([self.B[b][0] for b in bones])
        t = np.array([self.B[b][1] for b in bones])
        M = np.einsum('ij,jkl->ikl', w, R)
        self.v.append(np.einsum('ikl,il->ik', M, v) + w @ t)
        q = np.einsum('ikl,il->ik', M, n)
        self.n.append(q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9))
        c = np.asarray(c, float)
        self.c.append(np.broadcast_to(c, (m, 4)) if c.ndim == 1 else c)
        self.f.append(np.asarray(f) + self.k)
        self.k += m
        ji = np.argsort(-w, 1)[:, :4]
        ww = np.take_along_axis(w, ji, 1)
        idx = np.array([self.names.index(b) for b in bones])[ji]
        pad = 4 - idx.shape[1]
        self.j.append(np.pad(np.where(ww > 0, idx, 0), ((0, 0), (0, pad))))
        self.w.append(np.pad(ww / ww.sum(1, keepdims=True), ((0, 0), (0, pad))))

    def arrays(self):
        c = np.concatenate(self.c)
        lin = c.copy()
        lin[:, :3] = np.where(c[:, :3] <= 0.04045, c[:, :3] / 12.92, ((c[:, :3] + 0.055) / 1.055) ** 2.4)
        return np.concatenate(self.v), np.concatenate(self.n), lin, np.concatenate(self.f), np.concatenate(self.j), np.concatenate(self.w)


def ribbon(P, W, T, up, seg=8):
    """中心線 P に沿った平たい管。W=横幅, T=厚み, up=厚みの向き"""
    m = len(P)
    v, n = [], []
    for i in range(m):
        t = P[min(i + 1, m - 1)] - P[max(i - 1, 0)]
        t = t / np.linalg.norm(t)
        u = up[i] - t * np.dot(up[i], t)
        u = u / np.linalg.norm(u)
        s = np.cross(t, u)
        for k in range(seg):
            a = 2 * np.pi * k / seg
            v.append(P[i] + s * np.cos(a) * W[i] + u * np.sin(a) * T[i])
            d = s * np.cos(a) / max(W[i], 1e-5) + u * np.sin(a) / max(T[i], 1e-5)
            n.append(d / np.linalg.norm(d))
    f = []
    for i in range(m - 1):
        for k in range(seg):
            p, q = i * seg + k, i * seg + (k + 1) % seg
            f += [(p, q, p + seg), (q, q + seg, p + seg)]
    v += [P[0], P[-1]]
    n += [-(P[1] - P[0]) / np.linalg.norm(P[1] - P[0]), (P[-1] - P[-2]) / np.linalg.norm(P[-1] - P[-2])]
    a, b, o = m * seg, m * seg + 1, (m - 1) * seg
    f += [(a, (k + 1) % seg, k) for k in range(seg)] + [(b, o + k, o + (k + 1) % seg) for k in range(seg)]
    return np.array(v), np.array(n), np.array(f)


def lid_shell(r, th0, th1, phi, nt, np_, drop=None):
    """目の横軸まわりの、球の一部。th=縁の仰角。drop(左右の角度) を渡すと、th0 の縁を、そのぶん下げる"""
    T = np.radians(np.linspace(th0, th1, nt))
    P = np.radians(np.linspace(-phi, phi, np_))
    low = np.zeros(np_) if drop is None else np.radians(drop(np.degrees(P)))
    v = np.array([[r * np.sin(p), r * np.cos(p) * np.sin(t), r * np.cos(p) * np.cos(t)] for i, t0 in enumerate(T) for p, t in zip(P, t0 - low * (1 - i / (nt - 1)))])
    f = []
    for i in range(nt - 1):
        for k in range(np_ - 1):
            a, b = i * np_ + k, i * np_ + k + 1
            f += [(a, b, a + np_), (b, b + np_, a + np_)]
    return v, v / r, np.array(f)


def ball(r, open_, rings=12, seg=30):
    """目玉の、見える側だけ（まぶたの奥まで少し余分に）"""
    T = np.radians(np.linspace(0, open_ + 12, rings + 1))[1:]
    P = 2 * np.pi * np.arange(seg) / seg
    v = [(0, 0, r)] + [(r * np.sin(t) * np.cos(p), r * np.sin(t) * np.sin(p), r * np.cos(t)) for t in T for p in P]
    f = [(0, 1 + k, 1 + (k + 1) % seg) for k in range(seg)]
    for i in range(rings - 1):
        for k in range(seg):
            a, b = 1 + i * seg + k, 1 + i * seg + (k + 1) % seg
            f += [(a, a + seg, b), (b, a + seg, b + seg)]
    v = np.array(v)
    return v, v / r, np.array(f)


LID = 1.022  # まぶたの高さ（眼球の半径に対して）


def lids(sp):
    """[(頂点, 法線, 面, 骨)] まぶたと、目のまわりの輪。毛と同じ材質で塗る"""
    out = []
    for m, d in SIDES:
        c, R, r = eye_fit(sp, d)
        for bone, a, b in ((f'lidU_{m}', 0, 95), (f'lidD_{m}', -95, 0)):
            if sp['eye']['arch'] and b > 0:    # 反った上まぶた。閉じたとき下まぶたに重なるので、わずかに外を通す
                v, n, f = lid_shell(r * (LID + 0.004), a, b, 80, 8, 21, lambda p, d=d: lid_drop(sp, p, d))
            else:
                v, n, f = lid_shell(r * LID, a, b, 80, 8, 13)
            out.append((v @ R.T + c, n @ R.T, f, bone))
        # まぶたの縁: 眼球に沿う輪。濃い線は、まぶたの開きに合わせて実行時に描く（src/characters/fur.ts）
        prof = ((-2.0, 0.998), (0.2, 1.026), (1.8, 1.050), (4.5, 1.066), (8.0, 1.074), (13.0, 1.066), (19.0, 1.030), (25.0, 0.970))
        P = np.linspace(0, 2 * np.pi, 73 if sp['eye']['corner'] else 49)[:-1]
        o = eye_open(sp, P, d)
        V = []
        for a, q in prof:
            t = np.radians(o + a)
            u = np.stack([np.sin(P) * np.sin(t), np.cos(P) * np.sin(t), np.cos(t)], 1)
            if sp['eye']['lap'] and a > 3:
                q = lap(sp, c, u @ R.T, r, a, q)[:, None]
            V.append(u * r * q)
        v = np.concatenate(V)
        f = H.grid_faces(len(prof), len(P), True)
        n = H.normals(v, f)
        if np.sum(n[len(P) * 3:len(P) * 4] @ np.array([0, 0, 1.0])) < 0:
            f, n = f[:, ::-1], -n
        out.append((v @ R.T + c, n @ R.T, f, 'head'))
    return out


def lap(sp, c, u, r, a, q):
    """目のまわりの輪の外側を、顔の皮に重ねる。u: 眼球の中心からの向き, a: 開きの縁からの角度, q: ふだんの輪の高さ。返すのは、眼球の半径に対する高さ"""
    from implicit import Shape
    from sculpt import head
    S = Shape()
    head(S, sp, 0, no_eyes=True, no_mouth=True)
    for _, d in SIDES:
        S.ell('head', eye_fit(sp, d)[0], (r * 1.075,) * 3, 0.014, part='head')
    t = np.full(len(u), 1.45 * r)
    for _ in range(60):
        t -= S.eval(c + u * t[:, None]) * 0.7
    h = np.clip(t / r, 1.0, 1.30) + (sp['eye']['lap'] if a < 24 else -0.05)
    return h if a > 6 else q + (h - q) * 0.6


def sculpt_solid(sp, rig):
    from rig import Pose
    from sculpt import build as shape
    return shape(sp, rig, Pose(rig), parts=('head',), solid=True)


def lip_ink(C, sp, rig):
    """閉じた口の線を、上くちびるの縁にそった細い1本の線で描く。鼻づらの細い犬は、皮のすき間と塗りだけでは、線がとぎれる。
    lip.ink = dict(w=太さの半分(上下), t=厚みの半分, out=皮から浮かせる量, cz=線を探す軸の前後, deg=正面から左右へ何度まで（口角）, up=皮を探す高さ。縁の丸みをよけて、線より少し上で測る)。w t out は身長=1、ほかは頭の座標"""
    from rig import Pose
    from sculpt import build as shape
    q, k = sp['lip']['ink'], sp['HS']
    o = Pose(rig)
    o.rot('jaw', sp['jaw_open'])        # あごを離した形の、上くちびるの面にのせる。閉じた形では、あごとのなじみでふくらんで、線が浮く
    skin_ = shape(sp, rig, o, parts=('head',))
    phi = np.radians(np.linspace(0, q['deg'], 17))
    side = []
    for a in phi:       # 口の中ほどの軸から外へ、口の線の高さで皮の外に出る所
        r = np.linspace(0.0, 0.19, 400)
        X, Z = np.sin(a) * r, q['cz'] + np.cos(a) * r
        Y = lip_surface(sp, X, Z) + q['up']
        D = skin_.eval(np.array(sp['HC']) + np.stack([X, Y, Z], 1) * k)
        i = int(np.flatnonzero(D < 0)[-1])
        side.append((X[i], Y[i], Z[i]))
    side = np.array(side)
    for _ in range(3):
        side[1:-1] = (side[:-2] + 2 * side[1:-1] + side[2:]) / 4
    L = np.concatenate([side[:0:-1] * np.array([-1, 1, 1]), side])
    P = np.array(sp['HC']) + L * k
    n = skin_.grad(P)
    P = skin_.snap(P - n * skin_.eval(P)[:, None] - np.array([0, q['up'] * k, 0]), 8, 0.8)
    for _ in range(3):
        P[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
    n = skin_.grad(P)
    P = P + n * q['out']
    s = np.linspace(-1, 1, len(P))
    thin = np.sqrt(np.clip((1 - np.abs(s)) / 0.16, 0.0, 1)) * 0.92 + 0.08
    v, m, f = ribbon(P, q['w'] * thin, q['t'] * thin, n, 4)
    h = (v - np.array(sp['HC'])) / k
    g = []
    for d in (1, -1):       # 口角の骨の効き方は、皮（skin.weights）と同じ
        e = h - np.array([d * sp['lip_corner'][0], *sp['lip_corner'][1:]])
        r = np.linalg.norm(e / np.stack([0 * e[:, 0] + 0.034, np.where(e[:, 1] > 0, sp['lip_reach'], 0.034), 0 * e[:, 0] + 0.042], 1), axis=1)
        g.append(0.85 * np.exp(-r * r))
    C.add(v, m, (*srgb(sp['coat']['lip']), 0.05), f, None, np.stack([1 - g[0] - g[1], g[0], g[1]], 1), ['head', 'lip_L', 'lip_R'])


def build(sp, rig, bind, names, cord, cord_w, cord_b, ring):
    C = Collect(rig, bind, names)
    k = sp['HS']
    h = lambda x, y, z: hp(sp, x, y, z)  # noqa: E731
    # 鼻
    N = nose_shape(sp)
    c = h(*sp['nose'])
    v, f = polygonize(N, c - 0.062, c + 0.062, 0.0016)
    v, f = decimate(v, f, 1000)
    v = N.snap(v, 3)
    keep = v[f].mean(1)[:, 2] > c[2] - 0.017
    f = f[keep]
    n = N.grad(v)
    dark = np.clip(1 - N.carve(v, 'nostril') / 0.004, 0, 1)
    lit = np.clip(0.5 + 0.5 * n[:, 1], 0, 1)[:, None]
    base, top = (srgb(x) for x in sp['coat']['nose'])
    col = np.concatenate([(base + (top - base) * lit ** 1.5) * (1 - 0.88 * dark)[:, None], (0.26 * (1 - dark))[:, None]], 1)
    C.add(v, n, col, f, 'head')
    # 舌: まんなかに溝。先は tongue2 で、下くちびるの上から前へ垂れる。口の中にある間は、先を縮めておく（src/characters/furDog.ts）
    # 奥は、上あごに届く厚い山にする。山の上は tongueB に付け、舌を出すときは上あごに残して縦に伸ばす。薄い板だと、真横から口の向こう側が透けて見える
    T = sp['tongue']
    z0, zj, z1 = T[0][2] - 0.035, T[1][2], T[1][2] + sp['tongue_tip']
    tj = (zj - z0) / (z1 - z0)
    ts = [*np.linspace(0, 0.72, 11), *(0.72 + 0.28 * np.sin(np.linspace(0, np.pi / 2, 8)[1:]))]   # 先の丸みに合わせて、先ほど細かく刻む
    nz, nx = len(ts), 11
    top, bot, high = [], [], []
    for t in ts:
        z = z0 + (z1 - z0) * t
        wid = 0.0375 * sp['tongue_w'] * np.sqrt(max(0.0, 1 - max(0.0, (t - 0.72) / 0.28) ** 2.2)) * (0.86 + 0.14 * np.sin(np.pi * min(1.0, t / 0.85) * 0.5 + 0.0))
        y = np.interp(z, (T[0][2], zj), (T[0][1], T[1][1]))
        thin = np.sqrt(max(0.0, 1 - max(0.0, (t - 0.80) / 0.20) ** 2))      # 先は厚みもまるめる
        hill = ss(T[1][2] + 0.016, T[1][2] - 0.022, z)
        for q in np.linspace(-1, 1, nx):
            e = np.sqrt(max(0.0, 1 - q * q)) * thin
            g = 0.0042 * np.exp(-(q / 0.13) ** 2) * min(1, 3.0 * (1 - t))
            hi = hill * (1 - abs(q) ** 2.0)
            ya = y + 0.0078 * e ** 0.8 - g * thin
            top.append((q * wid, ya + (-0.027 - ya) * hi, z)); bot.append((q * wid, y - (0.0055 + 0.0090 * hill) * e, z)); high.append(hi)
    V = np.array(top + bot)
    f = []
    o = nz * nx
    for i in range(nz - 1):
        for q in range(nx - 1):
            a, b = i * nx + q, i * nx + q + 1
            f += [(a, a + nx, b), (b, a + nx, b + nx), (o + a, o + b, o + a + nx), (o + b, o + b + nx, o + a + nx)]
    for q in range(nx - 1):
        a = (nz - 1) * nx + q
        f += [(a, o + a, a + 1), (a + 1, o + a, o + a + 1)]
    f = np.array(f)
    V = np.array(sp['HC']) + V * k
    n = H.normals(V, f)
    high = np.array(high + [0.0] * o)
    # 上下の合わせ目はなめらかに
    for i in range(nz):
        for q in (0, nx - 1):
            a = i * nx + q
            n[a] = n[o + a] = np.array([np.sign(q - 1), 0, 0.2])
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    t = (V[:, 2] - V[:, 2].min()) / np.ptp(V[:, 2])
    w2 = np.clip((t - tj + 0.16) / 0.30, 0, 1)
    w2 = w2 * w2 * (3 - 2 * w2)
    groove = np.exp(-(V[:, 0] / (0.0040 * k)) ** 2) * (np.arange(len(V)) < o) * np.clip(4 * (1 - t), 0, 1)
    edge = np.clip(np.abs(V[:, 0]) / (0.0375 * k), 0, 1) ** 3
    base = srgb('#F28C80') + (srgb('#C4504A') - srgb('#F28C80')) * np.clip(1 - 1.6 * t + 0.50 * groove + 0.30 * edge, 0, 1)[:, None]
    base = base + (srgb('#5E211C') - base) * ss(0.06, 0.80, high)[:, None]
    wh = 0.90 * high
    C.add(V, n, np.concatenate([base, (0.30 * (1 - high))[:, None]], 1), f, None, np.stack([(1 - w2) * (1 - wh), w2 * (1 - wh), wh], 1), ['tongue', 'tongue2', 'tongueB'])
    # 歯: 閉じた口の外側の面から、少し内側に並べる
    solid = sculpt_solid(sp, rig)
    white = (*srgb('#F6E9D6'), 0.35)
    row = sp['teeth'] or (((36, 0.0040, 0.0070),), ((32, 0.0040, 0.0095), (42, 0.0036, 0.0105), (51, 0.0038, 0.0110)))
    for up, angs in zip((1, -1), row):
        if sp['teeth_row']:
            angs = ()
        for a, rad, hgt, *deep in angs:
            for s in (1, -1):
                u = np.array([s * np.sin(np.radians(a)), np.cos(np.radians(a))])
                rho = np.linspace(0.02, 0.16, 90)
                X, Z = u[0] * rho, 0.080 + u[1] * rho
                Y = lip_surface(sp, X, Z)
                D = solid.eval(np.array(sp['HC']) + np.stack([X, Y, Z], 1) * k)
                i = int(np.argmax(D > -(0.0105 if up > 0 else 0.0165) * (deep[0] if deep else sp['teeth_in'])))
                y = Y[i] + up * 0.0055
                prof = [(rad * 1.0, 0.0), (rad * 0.96, hgt * 0.40), (rad * 0.66, hgt * 0.80), (0.0, hgt)]
                v, n, f, _ = H.lathe([(r * k, y2 * k) for r, y2 in prof], h(X[i], y, Z[i]), axis=(0, -up, 0.05), seg=6)
                C.add(v, n, white, f, 'teethU' if up > 0 else 'teethD')
    if sp['teeth_row']:
        teeth_row(C, sp, solid, white)
    if sp['lip'].get('ink'):
        lip_ink(C, sp, rig)
    # まつ毛の線: まぶたの縁に沿う。まぶたの輪より低くして、輪の外では隠れるようにする
    for m, d in SIDES:
        cc, R, r = eye_fit(sp, d)
        wu, wl = (w * r for w in sp['eye']['liner']) if sp['eye']['liner'] else (0.0040, 0.0017)
        for bone, wd, th, ph in ((f'lidU_{m}', wu, 0.0012, 60), (f'lidD_{m}', wl, 0.0010, 60)):
            P = np.radians(np.linspace(-ph, ph, 29 if sp['eye']['arch'] and bone[3] == 'U' else 17))
            rr = r * (LID + 0.002)
            L = np.stack([rr * np.sin(P), np.zeros_like(P), rr * np.cos(P)], 1)
            if bone[3] == 'U' and sp['eye']['arch']:     # 反った縁にそわせる
                E = np.radians(lid_drop(sp, np.degrees(P), d))
                L = rr * np.stack([np.sin(P), -np.cos(P) * np.sin(E), np.cos(P) * np.cos(E)], 1)
            taper = np.clip(1.10 - (np.abs(P) / np.radians(ph)) ** 3, 0.25, 1)
            v, n, f = ribbon(L, wd * taper, np.full(len(P), th), L / np.linalg.norm(L, axis=1, keepdims=True), 6)
            C.add(v @ R.T + cc, n @ R.T, (*srgb(sp['coat']['lash']), 0.03), f, bone)
    # 目尻のまつ毛の束。上まぶたに付けるので、まばたきと一緒に動く。形は、上まぶたを open だけ上げたときの向きで書く
    if sp['lashes']:
        from implicit import rx
        q = sp['lashes']
        for m, d in SIDES:
            cc, R, r = eye_fit(sp, d)
            back = R @ rx(q['open'])        # 開いた向き → まぶたを下ろした、作図の向き
            for a, ln, out, up, wd in q['hairs']:
                P, O, U = np.radians(a), np.radians(out), np.radians(up)
                E = q['open'] - float(lid_drop(sp, np.degrees(P)))
                o_ = np.array([np.sin(P), np.cos(P) * np.sin(np.radians(E)), np.cos(P) * np.cos(np.radians(E))]) * q['r']
                w0 = np.array([np.sin(O) * np.cos(U), np.sin(U), np.cos(O) * np.cos(U)])
                t = np.linspace(0, 1, 7)
                L = o_ + w0 * (ln * t)[:, None] + np.array([0, 1.0, 0]) * (q['curl'] * ln * t ** 2)[:, None]
                L = (L * r * np.array([d, 1, 1])) @ back.T + cc
                w_ = np.maximum(wd * r * (1 - t ** 1.6), 0.0001)
                v, n, f = ribbon(L, w_, w_ * 0.45, np.tile(R[:, 2], (len(t), 1)), 6)
                C.add(v, n, (*srgb(sp['coat']['lash']), 0.03), f, f'lidU_{m}')
    # 足の爪: 指の先の、前の下に1本ずつ
    if sp['claw']:
        from implicit import rx
        from sculpt import FOOT_X
        q, u = sp['claw'], sp['limb']['foot']
        w = 0.0235 * u * sp['limb']['toe']
        for m, d in SIDES:
            for dx in FOOT_X:
                e = np.array([d * sp['limb']['foot_x'] + dx * u, 0.0240 * u + w - 0.0235 * u, (0.103 - abs(dx) * 0.55) * u + sp['limb']['foot_z']])
                a = np.radians(q['down'])
                v, n, f = H.ellipsoid(e + np.array([0, -np.sin(a), np.cos(a)]) * (w + q['out']), np.array([0.40, 1.0, 0.46]) * q['size'], R=rx(q['down'] - 12), seg=8, rings=7)
                C.add(v, n, (*srgb(q['color']), 0.45), f, f'foot_{m}')
    # ひげ: 鼻づらの横から2本ずつ。背景があるときだけ見えるくらい細く、白い毛の上では消えるよう上向きの法線で明るくする
    for s in (1, -1):
        for x, y, z, a, b, ln in sp['whisker']:
            t = np.linspace(0, 1, 6)
            e, g = np.radians(a), np.radians(b)
            dr = np.array([s * np.cos(e) * np.cos(g), np.sin(e), -np.cos(e) * np.sin(g)])
            o_ = np.array([s * x, y, z])
            L = o_ + dr * (ln * t)[:, None] + np.array([0, -1.0, 0]) * (0.018 * t ** 2)[:, None]
            wd = (0.00055 * (1 - 0.85 * t)) * k
            v, n, f = ribbon(np.array([h(*q) for q in L]), wd, wd, np.tile([0.0, 1.0, 0.1], (6, 1)), 3)
            C.add(v, n * 0.05 + np.array([0, 0.75, 0.65]), (*srgb('#FFF9F2'), 0.0), f, 'head')
    # 革ひも
    seg = 6
    v, n, f = H.tube(cord, sp['cord']['r'], seg)
    a = C.k
    C.add(v, n, (*srgb('#5E3820'), 0.20), f, None, np.repeat(cord_w, seg, 0), cord_b)
    C.span['cord'] = (a, C.k, seg)
    pendant.hang(C, ring, sp['charm'])
    return C
