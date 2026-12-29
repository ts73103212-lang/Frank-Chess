"""チェスの駒。1マス=1.0 の寸法で距離関数から彫り、軽いメッシュと、真上表示用の平らな絵を書き出す。

  python build.py            → public/assets/models/pieces.glb, public/assets/ui/pieces.webp

頂点色: R=陰り, G=金の飾りの割合, B=縁の立ち具合
"""
import os
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'characters'))
from sdf import F, Ellipsoid, Prim, RoundCone, Shape, grad_grid, rot, sample_grid, smin  # noqa: E402
from mesh import decimate, keep_large_components, polygonize, sdf_ao, snap  # noqa: E402
from glb import Glb  # noqa: E402

OUT = os.path.join(HERE, '..', '..', 'public', 'assets')


def quad(a, c, b, n=7):
    t = np.linspace(0, 1, n)[1:, None]
    a, b, c = map(np.array, (a, b, c))
    return [tuple(x) for x in (1 - t) ** 2 * a + 2 * t * (1 - t) * c + t * t * b]


class Lathe(Prim):
    """(半径, 高さ) の折れ線を軸のまわりに回した形。round だけ角を丸める"""

    def __init__(self, prof, r=0.0, **kw):
        super().__init__(**kw)
        P = [(0.0, prof[0][1])] + [tuple(p) for p in prof] + [(0.0, prof[-1][1])]
        P = np.array(P, F)
        self.a, self.b, self.r = P[:-1], P[1:], r
        R, y0, y1 = P[:, 0].max() + r, P[:, 1].min() - r, P[:, 1].max() + r
        self.center = np.array([0, (y0 + y1) / 2, 0], F)
        self.half = np.array([R, (y1 - y0) / 2, R], F)

    def d(self, p):
        x, y = np.hypot(p[..., 0], p[..., 2]), p[..., 1]
        d2 = np.full(x.shape, 1e9, F)
        ins = np.zeros(x.shape, bool)
        for (ax, ay), (bx, by) in zip(self.a, self.b):
            ex, ey = bx - ax, by - ay
            L = max(ex * ex + ey * ey, 1e-12)
            t = np.clip(((x - ax) * ex + (y - ay) * ey) / L, 0, 1)
            if not (ax < 1e-6 and bx < 1e-6):
                d2 = np.minimum(d2, (x - ax - t * ex) ** 2 + (y - ay - t * ey) ** 2)
            c = (ay > y) != (by > y)
            with np.errstate(divide='ignore', invalid='ignore'):
                ins ^= c & (x < ax + (y - ay) * ex / (ey if abs(ey) > 1e-9 else 1e-9))
        # 軸の上（半径0）も中身として扱う
        y0, y1 = self.a[0][1], self.b[-1][1]
        ins |= (x < 1e-6) & (y > y0) & (y < y1)
        d = np.sqrt(d2)
        return np.where(ins, -d, d) - self.r


class Ring(Prim):
    def __init__(self, y, R, r, **kw):
        super().__init__(**kw)
        self.y, self.R, self.r = y, R, r
        self.center = np.array([0, y, 0], F)
        self.half = np.array([R + r, r, R + r], F)

    def d(self, p):
        q = np.hypot(p[..., 0], p[..., 2]) - self.R
        return np.sqrt(q * q + (p[..., 1] - self.y) ** 2) - self.r


class Box(Prim):
    def __init__(self, c, h, r=0.0, R=None, **kw):
        super().__init__(**kw)
        self.c, self.h, self.r = np.array(c, F), np.array(h, F), r
        self.R = None if R is None else np.asarray(R, F)
        self.center = self.c
        self.half = self.h + r if R is None else np.full(3, float(np.linalg.norm(self.h)) + r, F)

    def d(self, p):
        q = p - self.c
        if self.R is not None:
            q = q @ self.R
        q = np.abs(q) - self.h
        return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - self.r


def base(s, R):
    s.add(Lathe([(R - .02, .02)] + quad((R - .02, .02), (R + .008, .055), (R - .035, .092)) + [(R - .075, .108)], .018), 0)
    return [s.add(Ring(.122, R - .083, .026), .006)]


def stem(s, r0, r1, y1, bulge=.30):
    s.add(Lathe([(r0, .10)] + quad((r0, .13), (r1 + (r0 - r1) * bulge * .4, .13 + (y1 - .13) * .42), (r1, y1), 10) + [(r1, y1 + .02)]), .012)


def pawn(s):
    g = base(s, .305)
    stem(s, .215, .108, .36)
    g.append(s.add(Ring(.385, .122, .034), .008))
    s.add(Ellipsoid((0, .535, 0), (.158, .158, .158)), .014)
    return g


def rook(s):
    g = base(s, .335)
    stem(s, .245, .178, .45)
    g.append(s.add(Ring(.475, .178, .030), .008))
    s.add(Lathe([(.178, .47)] + quad((.19, .50), (.215, .56), (.238, .60)) + [(.238, .735)], .014), .01)
    s.sub(Lathe([(.150, .665), (.150, .90)], .012), .006)
    for i in range(3):
        s.sub(Box((0, .745, 0), (.040, .070, .5), .008, rot(0, 60 * i + 30, 0)), .006)
    return g


def bishop(s):
    g = base(s, .325)
    stem(s, .23, .108, .46)
    g.append(s.add(Ring(.487, .125, .033), .008))
    s.add(Lathe([(.095, .51)] + quad((.10, .51), (.215, .60), (.150, .73)) + quad((.150, .73), (.085, .83), (.03, .865)), .012), .012)
    s.sub(Box((0, .775, .135), (.020, .125, .16), .004, rot(-38, 0, 0) @ rot(0, 0, 0)), .004)
    g.append(s.add(Ellipsoid((0, .912, 0), (.050, .050, .050)), .008))
    return g


def queen(s):
    g = base(s, .345)
    stem(s, .25, .120, .60)
    g.append(s.add(Ring(.632, .140, .036), .008))
    s.add(Lathe([(.110, .65)] + quad((.115, .66), (.128, .80), (.236, .925)) + [(.200, .945)] + quad((.200, .945), (.12, .84), (.06, .905), 5), .010), .012)
    for i in range(8):
        a = np.pi * 2 * (i + .5) / 8
        s.sub(Ellipsoid((np.sin(a) * .232, .962, np.cos(a) * .232), (.074, .092, .074)), .006)
    g.append(s.add(Ellipsoid((0, .975, 0), (.072, .072, .072)), .010))
    return g


def king(s):
    g = base(s, .355)
    stem(s, .26, .130, .64)
    g.append(s.add(Ring(.672, .150, .038), .008))
    s.add(Lathe([(.120, .69)] + quad((.125, .70), (.135, .82), (.212, .925)) + quad((.212, .925), (.19, .965), (.06, 1.0)), .012), .012)
    for i in range(6):
        a = np.pi * 2 * i / 6
        s.sub(RoundCone((np.sin(a) * .19, .78, np.cos(a) * .19), (np.sin(a) * .262, .93, np.cos(a) * .262), .022, .034), .012)
    g.append(s.add(Box((0, 1.085, 0), (.020, .098, .016), .012), .008))
    g.append(s.add(Box((0, 1.112, 0), (.074, .020, .016), .012), .008))
    return g


def knight(s):
    g = base(s, .335)
    # z+ が顔の向き
    s.add(Ellipsoid((0, .17, 0), (.245, .10, .245)), .02)
    s.add(RoundCone((0, .26, .015), (0, .52, -.055), .205, .165, .86), .04)
    s.add(RoundCone((0, .52, -.055), (0, .745, .005), .165, .150, .86), .05)
    s.add(RoundCone((0, .775, .015), (0, .640, .235), .150, .098, 1.0), .05)      # 頭から鼻先
    s.add(Ellipsoid((0, .615, .275), (.098, .080, .070)), .035)
    s.add(Ellipsoid((0, .655, .085), (.120, .110, .110)), .04)                     # ほほ
    for sx in (-1, 1):
        s.add(RoundCone((sx * .075, .860, -.030), (sx * .098, .985, -.018), .047, .016, .62), .018)
        s.sub(Ellipsoid((sx * .088, .905, .010), (.018, .050, .018), rot(0, 0, -sx * 10)), .010)
        s.sub(Ellipsoid((sx * .150, .765, .108), (.030, .034, .040)), .012)
        s.add(Ellipsoid((sx * .122, .762, .110), (.024, .027, .029)), .004)
        s.sub(Ellipsoid((sx * .058, .628, .338), (.018, .015, .018)), .010)
    s.sub(Box((0, .585, .300), (.14, .006, .075), .003, rot(-24, 0, 0)), .008)      # 口
    # たてがみ: 首の後ろへ流れる房
    P = [(0, .925, .045), (0, .905, -.085), (0, .800, -.175), (0, .670, -.215), (0, .535, -.225), (0, .400, -.215), (0, .285, -.200)]
    for i, (a, b) in enumerate(zip(P[:-1], P[1:])):
        s.add(RoundCone(a, (0, b[1] - .02, b[2] - .012), .050, .062, .62 if i else .8, up=(1, 0, 0)), .012)
        if i:
            m = (np.array(a) + np.array(b)) / 2
            for sx in (-1, 1):
                s.sub(RoundCone((sx * .058, m[1] + .035, m[2] + .02), (sx * .050, m[1] - .035, m[2] - .075), .010, .006), .012)
    return g


SCALE = {'k': .72, 'q': .78, 'r': .92, 'b': .86, 'n': .84, 'p': .92}  # 平らな絵での大きさ
PIECES = {'p': (pawn, 560), 'r': (rook, 860), 'n': (knight, 1500), 'b': (bishop, 760), 'q': (queen, 1050), 'k': (king, 950)}


def volume(v, f):
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    return float(np.einsum('ij,ij->i', a, np.cross(b, c)).sum() / 6)


def make(name):
    fn, target = PIECES[name]
    s = Shape()
    gold = fn(s)
    v, f, field = polygonize(s, .0105)
    v, f = keep_large_components(v, f)
    hv, hf = v, f
    # 左右対称すぎる形は間引きの順番が決まらず崩れるので、髪の毛ほど揺らしてから渡し、後で形に戻す
    full = volume(v, f)
    v = v + np.random.default_rng(3).normal(0, .0012, v.shape).astype(v.dtype)
    v, f = decimate(v, f, target)
    v = snap(v, field, 2, .9)
    v[:, 1] = np.maximum(v[:, 1], 0)
    lost = 1 - volume(v, f) / full
    assert abs(lost) < .06, f'{name}: 間引きで形が崩れた ({lost:.1%})'
    # 底は見えないので捨てる
    f = f[~(v[f][:, :, 1].max(1) < .008)]
    n = grad_grid(*field, v, .012)
    ao = sdf_ao(field, v, n, 7, .22)
    ao = np.clip(ao * 1.12, 0, 1) ** 1.15 * (.58 + .42 * np.clip(v[:, 1] / .22, 0, 1) ** .7)
    dg = np.min([g.d(v) for g in gold], 0)
    trim = np.clip(1 - np.abs(dg) / .010, 0, 1) ** .5
    # 縁: 法線の広がり（凸の角）だけを拾う
    g2 = sample_grid(*field, v - n * .03) + .03
    edge = np.clip(g2 / .03 * 1.6, 0, 1)
    print(name, 'tris', len(f), 'verts', len(v), 'h', round(float(v[:, 1].max()), 3), 'r', round(float(np.hypot(v[:, 0], v[:, 2]).max()), 3), flush=True)
    # 絵のほうは間引く前の形を使う
    hn = grad_grid(*field, hv, .012)
    hao = np.clip(sdf_ao(field, hv, hn, 7, .22) * 1.12, 0, 1)
    ht = np.clip(1.4 - np.abs(np.min([g.d(hv) for g in gold], 0)) / .007, 0, 1)
    return dict(v=v, f=f, n=n, c=np.stack([ao, trim, edge, np.ones(len(v))], 1), hi=(hv, hf, hn, hao, ht))


def icon(p, white, S=176, ss=4):
    """やや見下ろした平行投影。輪郭を太くし、陰影は3段に絞る"""
    v, f, n, ao, trim = p['hi']
    yaw, pitch = p.get('yaw', 0), 16
    R = rot(pitch, 0, 0) @ rot(0, yaw, 0)
    q, m = v @ R.T, n @ R.T
    N = S * ss
    k = N * SCALE[p['name']]
    cx = (q[:, 0].min() + q[:, 0].max()) / 2
    lo = q[:, 1].min()
    X, Y = N / 2 + (q[:, 0] - cx) * k, N * .945 - (q[:, 1] - lo) * k
    Z = q[:, 2]
    zb = np.full((N, N), -9., F)
    at = np.zeros((N, N, 5), F)
    A = np.concatenate([m, ao[:, None], trim[:, None]], 1)
    T = f[(np.cross(q[f[:, 1]] - q[f[:, 0]], q[f[:, 2]] - q[f[:, 0]])[:, 2] > 0)]
    for a, b, c in T:
        x0, x1 = int(min(X[a], X[b], X[c])), int(max(X[a], X[b], X[c])) + 1
        y0, y1 = int(min(Y[a], Y[b], Y[c])), int(max(Y[a], Y[b], Y[c])) + 1
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        D = (Y[b] - Y[c]) * (X[a] - X[c]) + (X[c] - X[b]) * (Y[a] - Y[c])
        if abs(D) < 1e-9:
            continue
        w0 = ((Y[b] - Y[c]) * (gx - X[c]) + (X[c] - X[b]) * (gy - Y[c])) / D
        w1 = ((Y[c] - Y[a]) * (gx - X[c]) + (X[a] - X[c]) * (gy - Y[c])) / D
        w2 = 1 - w0 - w1
        ok = (w0 >= -1e-3) & (w1 >= -1e-3) & (w2 >= -1e-3)
        z = w0 * Z[a] + w1 * Z[b] + w2 * Z[c]
        sl = zb[y0:y1 + 1, x0:x1 + 1]
        ok &= z > sl
        sl[ok] = z[ok]
        at[y0:y1 + 1, x0:x1 + 1][ok] = (w0[ok, None] * A[a] + w1[ok, None] * A[b] + w2[ok, None] * A[c])
    mask = zb > -8
    nn = at[..., :3] / np.maximum(np.linalg.norm(at[..., :3], axis=-1, keepdims=True), 1e-6)
    L = np.array([-.52, .62, .58]); L /= np.linalg.norm(L)
    lam = (nn @ L) * .5 + .5
    sh = np.clip(lam * 1.15, 0, 1) * (.45 + .55 * at[..., 3])
    from scipy.ndimage import binary_dilation, gaussian_filter, distance_transform_edt
    sh = gaussian_filter(sh, 1.6)
    if white:
        ramp = [(.0, (196, 160, 112)), (.40, (221, 192, 145)), (.58, (246, 229, 196)), (.80, (255, 248, 230))]
        gold = [(.0, (176, 112, 32)), (.45, (214, 150, 48)), (.70, (246, 196, 92))]
        line = (74, 44, 34)
    else:
        ramp = [(.0, (24, 24, 44)), (.42, (38, 40, 68)), (.62, (60, 66, 104)), (.86, (112, 124, 168))]
        gold = [(.0, (150, 92, 34)), (.45, (196, 134, 50)), (.70, (236, 186, 92))]
        line = (16, 14, 30)

    def shade(r):
        out = np.zeros((N, N, 3), F)
        for i, (t, c) in enumerate(r):
            w = np.clip((sh - t) / .05 + .5, 0, 1)[..., None] if i else 1.0
            out = out * (1 - w) + np.array(c, F) * w
        return out
    col = shade(ramp)
    tr = np.clip(at[..., 4:5], 0, 1)
    col = col * (1 - tr) + shade(gold) * tr
    # 内側の線: 奥行きの段差
    gz = np.maximum(np.abs(np.diff(zb, axis=0, prepend=zb[:1])), np.abs(np.diff(zb, axis=1, prepend=zb[:, :1])))
    inner = binary_dilation((gz > .045) & mask, iterations=2)
    col[inner] = col[inner] * .35 + np.array(line, F) * .65
    d = distance_transform_edt(~mask)
    w1 = N * .017
    a1 = np.clip(w1 - d + .5, 0, 1)
    rgb = np.where(mask[..., None], col, np.array(line, F))
    alpha = np.maximum(mask, a1)
    # 暗い駒は、暗いマスの上でも形が読めるよう外側にもう一本明るい縁を足す
    w2 = w1 + N * (.012 if white else .015)
    a2 = np.clip(w2 - d + .5, 0, 1)
    halo = np.array((255, 247, 226) if not white else (255, 252, 240), F)
    k2 = (1 - alpha)[..., None]
    rgb = rgb * alpha[..., None] + halo * k2
    al = np.maximum(alpha, a2 * (.92 if not white else .55))
    img = np.concatenate([rgb * al[..., None], al[..., None] * 255], -1)
    img = img.reshape(S, ss, S, ss, 4).mean((1, 3))
    a = np.maximum(img[..., 3:], 1e-3) / 255
    return np.concatenate([img[..., :3] / a, img[..., 3:]], -1).clip(0, 255).astype(np.uint8)


def main():
    from PIL import Image
    g = Glb('frank-chess tools/pieces')
    mat = g.material(name='piece', pbrMetallicRoughness={'metallicFactor': 0, 'roughnessFactor': .6})
    sheet = np.zeros((176 * 2, 176 * 6, 4), np.uint8)
    kids = []
    for i, k in enumerate('kqrbnp'):
        p = make(k)
        p['name'] = k
        me = g.mesh(k, [g.prim(p['v'], p['f'], mat, normal=p['n'], color=p['c'])])
        kids.append(g.node(name=k, mesh=me))
        if k == 'n':
            p['yaw'] = -62
        if k == 'b':
            p['yaw'] = 32
        if k == 'r':
            p['yaw'] = 30
        for j, w in enumerate((True, False)):
            sheet[176 * j:176 * (j + 1), 176 * i:176 * (i + 1)] = icon(p, w)
    root = g.node(name='pieces', children=kids, extras={'unit': 'square=1', 'note': '頂点色 R=陰り G=金 B=縁'})
    g.j['scenes'][0]['nodes'] = [root]
    print('glb', g.save(os.path.join(OUT, 'models', 'pieces.glb')))
    im = Image.fromarray(sheet)
    im.save(os.path.join(OUT, 'ui', 'pieces.webp'), quality=90, method=6, alpha_quality=95)
    im.save(sys.argv[1] if len(sys.argv) > 1 else '/tmp/pieces.png')


main()
