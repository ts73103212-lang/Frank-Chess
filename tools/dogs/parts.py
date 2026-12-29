"""毛ではない部品: 鼻・歯・舌・まつ毛・肉球・革ひも・ペンダント。作図の姿勢で作り、皮を張る姿勢へ移す。"""
from __future__ import annotations
import numpy as np
import hard as H
from groom import srgb
from implicit import polygonize
from mesh import decimate
from rig import SIDES
from sculpt import eye_fit, hand_frame, hp, nose_shape
from skin import lip_surface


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


def lid_shell(r, th0, th1, phi, nt, np_):
    """目の横軸まわりの、球の一部。th=縁の仰角"""
    T = np.radians(np.linspace(th0, th1, nt))
    P = np.radians(np.linspace(-phi, phi, np_))
    v = np.array([[r * np.sin(p), r * np.cos(p) * np.sin(t), r * np.cos(p) * np.cos(t)] for t in T for p in P])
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
            v, n, f = lid_shell(r * LID, a, b, 80, 8, 13)
            out.append((v @ R.T + c, n @ R.T, f, bone))
        # まぶたの縁: 眼球に沿う輪。濃い線は、まぶたの開きに合わせて実行時に描く（src/characters/fur.ts）
        o = sp['eye']['open']
        prof = ((-2.0, 0.998), (0.2, 1.026), (1.8, 1.050), (4.5, 1.066), (8.0, 1.074), (13.0, 1.066), (19.0, 1.030), (25.0, 0.970))
        P = np.linspace(0, 2 * np.pi, 49)[:-1]
        V = []
        for a, q in prof:
            t = np.radians(np.full(len(P), o + a))
            V.append(np.stack([np.sin(P) * np.sin(t), np.cos(P) * np.sin(t), np.cos(t)], 1) * r * q)
        v = np.concatenate(V)
        f = H.grid_faces(len(prof), len(P), True)
        n = H.normals(v, f)
        if np.sum(n[len(P) * 3:len(P) * 4] @ np.array([0, 0, 1.0])) < 0:
            f, n = f[:, ::-1], -n
        out.append((v @ R.T + c, n @ R.T, f, 'head'))
    return out


def sculpt_solid(sp, rig):
    from rig import Pose
    from sculpt import build as shape
    return shape(sp, rig, Pose(rig), parts=('head',), solid=True)


def build(sp, rig, bind, names, cord, cord_w, cord_b, ring):
    C = Collect(rig, bind, names)
    k = sp['HS']
    h = lambda x, y, z: hp(sp, x, y, z)  # noqa: E731
    # 鼻
    N = nose_shape(sp)
    c = h(*sp['nose'])
    v, f = polygonize(N, c - 0.062, c + 0.062, 0.0016)
    v, f = decimate(v, f, 620)
    v = N.snap(v, 3)
    keep = v[f].mean(1)[:, 2] > c[2] - 0.017
    f = f[keep]
    n = N.grad(v)
    dark = np.clip(1 - N.carve(v, 'nostril') / 0.004, 0, 1)
    col = np.concatenate([np.outer(1 - 0.9 * dark, srgb('#2A2422')), (0.52 * (1 - dark))[:, None]], 1)
    C.add(v, n, col, f, 'head')
    # 舌: まんなかに溝。先は tongue2
    T = sp['tongue']
    z0, z1 = T[0][2] - 0.035, T[1][2] + 0.012
    ts = [*np.linspace(0, 0.60, 7), *(0.60 + 0.40 * np.sin(np.linspace(0, np.pi / 2, 8)[1:]))]   # 先の丸みに合わせて、先ほど細かく刻む
    nz, nx = len(ts), 9
    top, bot = [], []
    for t in ts:
        z = z0 + (z1 - z0) * t
        wid = 0.0360 * np.sqrt(max(0.0, 1 - max(0.0, (t - 0.60) / 0.40) ** 2.4)) * (0.84 + 0.16 * t)
        y = T[0][1] + 0.004 * np.sin(np.pi * t) - 0.003 * t
        for q in np.linspace(-1, 1, nx):
            e = np.sqrt(max(0.0, 1 - q * q))
            g = 0.0034 * np.exp(-(q / 0.16) ** 2) * min(1, 3.0 * (1 - t))
            top.append((q * wid, y + 0.0075 * e - g, z)); bot.append((q * wid, y - 0.0060 * e, z))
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
    # 上下の合わせ目はなめらかに
    for i in range(nz):
        for q in (0, nx - 1):
            a = i * nx + q
            n[a] = n[o + a] = np.array([np.sign(q - 1), 0, 0.2])
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    t = (V[:, 2] - V[:, 2].min()) / np.ptp(V[:, 2])
    w2 = np.clip((t - 0.36) / 0.36, 0, 1)
    w2 = w2 * w2 * (3 - 2 * w2)
    groove = np.exp(-(V[:, 0] / (0.0045 * k)) ** 2) * (np.arange(len(V)) < o)
    base = srgb('#EE7F78') + (srgb('#C9544F') - srgb('#EE7F78')) * np.clip(1 - 1.5 * t + 0.55 * groove, 0, 1)[:, None]
    C.add(V, n, np.concatenate([base, np.full((len(V), 1), 0.55)], 1), f, None, np.stack([1 - w2, w2], 1), ['tongue', 'tongue2'])
    # 歯: 閉じた口の外側の面から、少し内側に並べる
    solid = sculpt_solid(sp, rig)
    white = (*srgb('#FFF9EC'), 0.7)
    for up, angs in ((1, ((20, 0.0036, 0.0065), (34, 0.0050, 0.0140), (47, 0.0042, 0.0080), (59, 0.0044, 0.0085), (70, 0.0040, 0.0075))),
                     (-1, ((13, 0.0030, 0.0045), (26, 0.0040, 0.0095), (40, 0.0034, 0.0050), (54, 0.0034, 0.0050)))):
        for a, rad, hgt in angs:
            for s in (1, -1):
                u = np.array([s * np.sin(np.radians(a)), np.cos(np.radians(a))])
                rho = np.linspace(0.02, 0.16, 90)
                X, Z = u[0] * rho, 0.080 + u[1] * rho
                Y = lip_surface(sp, X, Z)
                D = solid.eval(np.array(sp['HC']) + np.stack([X, Y, Z], 1) * k)
                i = int(np.argmax(D > -(0.0105 if up > 0 else 0.0165)))
                y = Y[i] + up * 0.0055
                prof = [(rad * 1.0, 0.0), (rad * 0.92, hgt * 0.42), (rad * 0.52, hgt * 0.82), (0.0, hgt)]
                v, n, f, _ = H.lathe([(r * k, y2 * k) for r, y2 in prof], h(X[i], y, Z[i]), axis=(0, -up, 0.05), seg=6)
                C.add(v, n, white, f, 'teethU' if up > 0 else 'teethD')
    # まつ毛の線: まぶたの縁に沿う。まぶたの輪より低くして、輪の外では隠れるようにする
    for m, d in SIDES:
        cc, R, r = eye_fit(sp, d)
        for bone, wd, th, ph in ((f'lidU_{m}', 0.0040, 0.0012, 60), (f'lidD_{m}', 0.0017, 0.0010, 60)):
            P = np.radians(np.linspace(-ph, ph, 17))
            rr = r * (LID + 0.002)
            L = np.stack([rr * np.sin(P), np.zeros_like(P), rr * np.cos(P)], 1)
            taper = np.clip(1.10 - (np.abs(P) / np.radians(ph)) ** 3, 0.25, 1)
            v, n, f = ribbon(L, wd * taper, np.full(len(P), th), L / np.linalg.norm(L, axis=1, keepdims=True), 6)
            C.add(v @ R.T + cc, n @ R.T, (*srgb('#1C100D'), 0.03), f, bone)
    # ひげ
    for s in (1, -1):
        for y, z, a, b, ln in ((-0.020, 0.150, 8, 20, 0.115), (-0.030, 0.146, -6, 26, 0.125), (-0.040, 0.140, -20, 32, 0.105), (-0.024, 0.132, 2, 44, 0.095)):
            t = np.linspace(0, 1, 6)
            e, g = np.radians(a), np.radians(b)
            dr = np.array([s * np.cos(e) * np.cos(g), np.sin(e), -np.cos(e) * np.sin(g)])
            o_ = np.array([s * 0.0500, y, z])
            L = o_ + dr * (ln * t)[:, None] + np.array([0, -1.0, 0]) * (0.026 * t ** 2)[:, None]
            wd = (0.00085 * (1 - 0.8 * t)) * k
            v, n, f = ribbon(np.array([h(*q) for q in L]), wd, wd, np.tile([0.0, 1.0, 0.1], (6, 1)), 3)
            C.add(v, n, (*srgb('#FFF6E6'), 0.2), f, 'head')
    # 肉球
    pad = (*srgb(sp['coat'].get('pad', '#4A2E26')), 0.35)
    for m, d in SIDES:
        W, R = rig.pos[f'hand_{m}'], hand_frame(rig, m)
        items = [((0, 0.024, -0.0445), (0.0245, 0.0190, 0.0080)), ((0.012, 0.016, -0.0430), (0.0130, 0.0130, 0.0070)), ((-0.012, 0.016, -0.0430), (0.0130, 0.0130, 0.0070))]
        items += [((dx, 0.0700 - abs(dx) * 0.55, -0.0290), (0.0104, 0.0120, 0.0066)) for dx in (-0.0400, -0.0137, 0.0137, 0.0400)]
        for o_, r_ in items:
            v, n, f = H.ellipsoid(W + R @ np.array(o_), r_, R, seg=9, rings=6)
            f = f[(n[f].mean(1) @ R[:, 2]) < 0.35]
            C.add(v, n, pad, f, f'hand_{m}')
        x = d * 0.122
        items = [((x, 0.0035, 0.022), (0.030, 0.0060, 0.024))] + [((x + dx, 0.0050, 0.0830 - abs(dx) * 0.52), (0.0105, 0.0052, 0.0120)) for dx in (-0.041, -0.0142, 0.0142, 0.041)]
        for o_, r_ in items:
            v, n, f = H.ellipsoid(o_, r_, None, seg=9, rings=6)
            f = f[n[f].mean(1)[:, 1] < 0.35]
            v[:, 1] = np.maximum(v[:, 1], 0.0004)
            C.add(v, n, pad, f, f'foot_{m}')
    # 革ひも
    seg = 6
    v, n, f = H.tube(cord, sp.get('cord', 0.0062), seg)
    a = C.k
    C.add(v, n, (*srgb('#5A3722'), 0.35), f, None, np.repeat(cord_w, seg, 0), cord_b)
    C.span['cord'] = (a, C.k, seg)
    # 金具とペンダント
    gold = (*srgb('#E6B04A'), 0.95)
    v, n, f = H.torus(ring + np.array([0, 0, 0.002]), (1, 0, 0), 0.0135, 0.0034, seg=16, side=6)
    C.add(v, n, gold, f, 'pendant')
    s = sp.get('pawn', 1.06)
    prof = [(a * s, b * s) for a, b, *_ in H.PAWN]
    top = max(b for _, b in prof)
    base_ = ring + np.array([0, -0.0205, 0.004])
    v, n, f, _ = H.lathe(prof, base_ - np.array([0, top, 0]), seg=16)
    C.add(v, n, (*srgb('#F8EBCB'), 0.8), f, 'pendant')
    v, n, f = H.torus(base_ + np.array([0, 0.0055, -0.001]), (0, 0, 1), 0.0070, 0.0026, seg=12, side=6)
    C.add(v, n, gold, f, 'pendant')
    return C
