"""大聖堂の絵の、13びきの頭と手。だれでもない犬とねこ。座標は tools/dogs と同じ（Y が上、Z が鼻の向き、X が本人の左）。
形は距離関数で作り、毛は、見る人の方へ向けた細い帯で植える。"""
import os
import sys
import numpy as np
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(D, '../../../dogs'))
from implicit import Shape, polygonize, rx, ry, rz  # noqa: E402
from noise import fbm3  # noqa: E402

V = np.array


def hexc(s):
    c = V([int(s[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * np.asarray(t)[..., None]


# ---------------------------------------------------------------- 頭
def cranio(r):
    """犬の頭。r: 種ごとの数字。戻り値は (皮, 動くあごの回転)"""
    S = Shape(); L, w = r.get('muso', .118), r.get('largo', 1.0); st = r.get('stop', .0); fl = r.get('labbra', .0)
    j = np.radians(r.get('bocca', 0)); J = rx(np.degrees(j)); h = V([0, -.040, .020])
    q = lambda p: h + J @ (V(p, float) - h)  # noqa: E731
    S.ell('t', (0, .020, -.022), (.080 * w, .078, .092), .03, part='testa')
    S.ell('t', (0, -.030, -.040), (.074 * w, .066, .076), .04, part='testa')
    for s in (1, -1):
        S.ell('t', (s * .034 * w, .050 - st, .046), (.031 * w, .020 + st, .030), .026, part='testa')
        S.ell('t', (s * .052 * w, -.028, .018), (.034 * w, .046, .056), .03, part='testa')
    S.cone('t', (0, .006 - st, .062), (0, -.022, .068 + L), .036 * w, .0235 * w, .030, part='muso')
    for s in (1, -1):
        S.cone('t', (s * .021 * w, -.030, .078), (s * .0165 * w, -.037, .060 + L), .0255 * w, .0205 * w, .016, part='muso')
        if fl:
            S.ell('t', (s * .025 * w, -.050 - fl * .5, .062 + L * .45), (.0165 * w, .024 + fl, .040), .014, part='muso')
    S.cone('t', q((0, -.056, .038)), q((0, -.060, .040 + L * .93)), .030 * w, .0165 * w, .014 if j < .05 else .006, part='mento')
    if j > .05:                                                          # 開いた口の中
        S.cone('t', (0, -.050, .070), q((0, -.036, .055 + L * .8)), .013, .012, .006, sign=-1, part='gola')
    e = r['occhio']
    for s in (1, -1):
        S.ell('t', (s * e[0] * w, e[1], e[2]), (e[3] * 1.10,) * 3, .008, sign=-1, part='orbita')
    k = r.get('orecchie', 'giu')
    for s in (1, -1):
        if k == 'giu':                                                   # たれ耳
            a, b = V([s * .070 * w, .052, -.018]), V([s * (.098 * w + r.get('apre', 0)), .052 - r.get('lungo', .15), .006])
            S.cone('t', a, a + (b - a) * .45 + V([s * .016, 0, 0]), .020, .040, .016, flat=.34, up=(s, .25, 0), part='orecchio')
            S.cone('t', a + (b - a) * .45 + V([s * .016, 0, 0]), b, .040, .024, .020, flat=.30, up=(s, .1, 0), part='orecchio')
        elif k == 'piega':                                               # 立って、先が折れる
            a, b = V([s * .056 * w, .078, -.018]), V([s * .086 * w, .132, -.022]); c = b + V([s * .030, -.052, .034])
            S.cone('t', a, b, .032, .020, .016, flat=.36, up=(0, .1, 1), part='orecchio'); S.cone('t', b, c, .022, .007, .010, flat=.42, up=(0, .3, 1), part='orecchio')
        elif k == 'su':                                                  # 立ち耳
            a = V([s * .052 * w, .070, -.018]); S.cone('t', a, a + V([s * .034, r.get('lungo', .115), -.010]), .036, .006, .014, flat=.36, up=(0, .1, 1), part='orecchio')
    return S, q


def cranio_gatto(r):
    S = Shape(); w = r.get('largo', 1.0); j = np.radians(r.get('bocca', 0)); J = rx(np.degrees(j)); h = V([0, -.030, .020]); q = lambda p: h + J @ (V(p, float) - h)  # noqa: E731
    S.ell('t', (0, .012, -.010), (.092 * w, .080, .084), .03, part='testa')
    for s in (1, -1):
        S.ell('t', (s * .056 * w, -.026, .020), (.040, .040, .046), .03, part='testa')
        S.ell('t', (s * .020, -.026, .078), (.027, .022, .024), .010, part='muso')
        a = V([s * .058 * w, .068, -.010]); S.cone('t', a, a + V([s * .026, .088, -.004]), .040, .005, .014, flat=.34, up=(0, .1, 1), part='orecchio')
    S.cone('t', (0, .012, .058), (0, -.006, .090), .026, .016, .02, part='muso')
    S.cone('t', q((0, -.046, .030)), q((0, -.050, .070)), .026, .018, .010, part='mento')
    if j > .05:
        S.cone('t', (0, -.044, .060), q((0, -.040, .078)), .012, .012, .006, sign=-1, part='gola')
    e = r['occhio']
    for s in (1, -1):
        S.ell('t', (s * e[0] * w, e[1], e[2]), (e[3] * 1.08,) * 3, .008, sign=-1, part='orbita')
    return S, q


def sfera(c, r, R=np.eye(3), n=18, m=11):
    t, p = np.meshgrid(np.linspace(0, np.pi, m), np.linspace(0, 2 * np.pi, n, endpoint=False), indexing='ij')
    u = np.stack([np.sin(t) * np.cos(p), np.cos(t), np.sin(t) * np.sin(p)], -1).reshape(-1, 3); f = []
    for i in range(m - 1):
        for k in range(n):
            a, b = i * n + k, i * n + (k + 1) % n; f += [(a, b, a + n), (b, b + n, a + n)]
    return u * r @ R.T + V(c), V(f), u @ R.T


class Pezzo:
    """色つきの三角形の集まり。硬い物(duro) と 毛(pelo) と 皮(pelle)"""
    def __init__(s):
        s.v, s.f, s.n, s.c, s.k, s.t = [], [], [], [], [], 0

    def add(s, v, f, n, c, mat):
        v = np.asarray(v, float); s.v.append(v); s.f.append(np.asarray(f) + s.t); s.n.append(np.asarray(n, float)); s.c.append(np.broadcast_to(np.asarray(c, float), (len(v), 3)))
        s.k.append(np.full(len(f), mat)); s.t += len(v)

    def out(s, R=np.eye(3), t=(0, 0, 0), g=1.0):
        v, n = np.concatenate(s.v) * g @ R.T + V(t), np.concatenate(s.n) @ R.T
        return v, np.concatenate(s.f), n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9), np.concatenate(s.c), np.concatenate(s.k)


PELLE, PELO, LUCIDO = 0, 1, 2


def pelo(P, v, f, n, col, L, comb, N, w=.0016, alza=.45, grav=(0, 0, 0), onda=0., vista=(0, 0, 1), seed=0, seg=4, lum=.30):
    """皮 (v, f, n) に、N 本の毛の帯を植える。col, L, comb は、点ごとの色・長さ・流れ"""
    r = np.random.default_rng(seed); a = v[f[:, 1]] - v[f[:, 0]]; b = v[f[:, 2]] - v[f[:, 0]]; A = np.linalg.norm(np.cross(a, b), axis=1)
    Lf = L[f].mean(1); A = A * np.clip(Lf / .010, 0, 1.6)
    if A.sum() <= 0:
        return
    i = r.choice(len(f), N, p=A / A.sum()); u = r.random((N, 2)); u[u.sum(1) > 1] = 1 - u[u.sum(1) > 1]; B = np.stack([1 - u.sum(1), u[:, 0], u[:, 1]], 1)
    g = lambda x: np.einsum('ij,ijk->ik', B, x[f[i]])  # noqa: E731
    p, m, c, l, d = g(v), g(n), g(col), g(L[:, None])[:, 0], g(comb); m /= np.linalg.norm(m, axis=1, keepdims=True)
    d = d - m * np.sum(d * m, 1, keepdims=True); d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    l = l * r.uniform(.65, 1.2, N); d = d * (1 - alza) + m * alza + r.normal(size=(N, 3)) * .13; gr = V(grav, float); vs = V(vista, float)
    ph = fbm3(p.astype(np.float32), 26., 2, 5. + seed)[:, None] * 12; pts = [p - m * .002]; k = r.uniform(.80, 1.18, (N, 1))
    for q in range(seg):
        d = d + gr * (.5 + .5 * q) + onda * np.concatenate([np.sin(ph + q * 1.9), np.zeros((N, 1)), np.cos(ph * 1.3 + q * 1.9)], 1); d /= np.linalg.norm(d, axis=1, keepdims=True)
        pts.append(pts[-1] + d * (l / seg)[:, None])
    side = np.cross(d, vs); side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-6); W = (w * r.uniform(.7, 1.4, N))[:, None]
    vv, cc = [], []
    for q, x in enumerate(pts):
        t = q / seg; e = side * W * (1 - t ** 1.7 * .92); vv += [x - e, x + e]; cc += [c * k * (1 - lum + lum * 1.55 * t)] * 2
    vv, cc = np.stack(vv, 1).reshape(-1, 3), np.stack(cc, 1).reshape(-1, 3); s = 2 * (seg + 1); base = (np.arange(N) * s)[:, None]; F = []
    for q in range(seg):
        F += [base + V([2 * q, 2 * q + 1, 2 * q + 3]), base + V([2 * q, 2 * q + 3, 2 * q + 2])]
    P.add(vv, np.concatenate(F), np.repeat(m + r.normal(size=(N, 3)) * .16, s, 0), np.clip(cc, 0, 1), PELO)


def occhi(P, r, guarda=(0, 0)):
    """目玉・ひとみ・まぶた。apre: 0 閉じる .. 1 ふつう .. 1.4 見開く。guarda: 見る向き（左右, 上下 の度）"""
    e = r['occhio']; w = r.get('largo', 1.0); a = r.get('apre_occhi', 1.0); gatto = r.get('gatto'); iris = hexc(r.get('iride', '#6a3f18')); pal = hexc(r.get('palpebra', '#2a1c14'))
    for s in (1, -1):
        c, q = V([s * e[0] * w, e[1], e[2]]), e[3]; R = ry(s * r.get('strab', 16)) @ rx(-4)
        v, f, n = sfera(c, q, R, 22, 15); G = R @ ry(guarda[0] - s * 8) @ rx(guarda[1]); d = np.degrees(np.arccos(np.clip(n @ G[:, 2], -1, 1)))
        x = n @ G; pup = 19. if not gatto else np.where(np.abs(x[:, 0]) < .13, 40, 6)
        col = np.where((d < pup)[:, None], .004, np.where((d < 45)[:, None], iris * (1.7 - .019 * d)[:, None], np.where((d < 49)[:, None], .02, V([.56, .48, .37])))); P.add(v, f, n, col, LUCIDO)
        lv, lf, ln = sfera(c, q * 1.10, R, 22, 21); loc = ln @ R; el = np.degrees(np.arctan2(loc[:, 1], loc[:, 2])); up = 34 * a - 6; lo = -30 * min(a, 1.15) + (18 if a < .3 else 0)
        for keep in (el > up, el < lo):                                 # 上と下のまぶた
            g = keep[lf].all(1); P.add(lv, lf[g], ln, pal, PELLE)


def testa(r, guarda=(0, 0), n=9000, grav=(0, -.25, 0), vista=(0, 0, 1), seed=0, h=.0052):
    """頭ひとつ。r['pelo'](x, y, z, parti) → (色, 長さ)"""
    S, q = (cranio_gatto if r.get('gatto') else cranio)(r); v, f = polygonize(S, V([-.24, -.24, -.16]), V([.24, .24, .28]), h); nn = S.grad(v); P = Pezzo()
    names, dist = S.nearest(v, 5); near = {k: np.exp(-np.maximum(dist[:, i], 0) / .010) for i, k in enumerate(names)}; z = S.carve(v, 'orbita'); buio = ss(.0035, .0, np.abs(z))
    gola = ss(.006, .0, np.abs(S.carve(v, 'gola'))) if r.get('bocca', 0) > 3 else 0 * z
    col, L = r['pelo'](v, near); L = L * (1 - np.maximum(buio, gola)); pelle = mix(mix(col * .62, hexc('#1c120c'), buio), hexc('#5a1a14'), gola); P.add(v, f, nn, pelle, PELLE)
    M = .068 + r.get('muso', .118)
    if r.get('gatto'):
        nv, nf, nnn = sfera((0, -.004, .101), V([.0105, .0075, .0075])); P.add(nv, nf, nnn, hexc(r.get('naso', '#9a5a50')), LUCIDO); M = .10
    else:
        w = r.get('largo', 1.0); N = Shape(); N.ell('n', (0, -.010, M + .012), (.0225 * w, .0165, .0155), 0, part='n'); N.ell('n', (0, -.022, M + .008), (.0125 * w, .012, .013), .01, part='n')
        for s in (1, -1):
            N.ell('n', (s * .0115 * w, -.0125, M + .0265), (.0056, .0048, .0075), .003, sign=-1, part='b')
        nv, nf = polygonize(N, V([-.035, -.045, M - .015]), V([.035, .020, M + .04]), .0028); P.add(nv, nf, N.grad(nv), hexc(r.get('naso', '#17110f')), LUCIDO)
    if r.get('bocca', 0) > 3:                                            # 舌と歯
        a, b = q((0, -.044, .050)), q((0, -.046, .036 + r.get('muso', .05) * .88)); T = Shape(); T.cone('l', a, b, .017, .0145, 0, flat=.42, up=(0, 1, 0), part='l'); lo, hi = np.minimum(a, b) - .03, np.maximum(a, b) + .03
        tv, tf = polygonize(T, lo, hi, .004); P.add(tv, tf, T.grad(tv), hexc('#b4564c'), LUCIDO)
        for s in (1, -1):
            for (x, y, z0), up, H in (((.0165, -.046, M - .016), 1, .018), ((.0140, -.045, .036 + r.get('muso', .05) * .86), -1, .015)):
                if r.get('gatto'):
                    x, z0, H = .0095, .078 if up > 0 else .062, .011
                p0 = V([s * x, y, z0]); p1 = p0 + V([0, -H * up, 0]);
                if up < 0:
                    p0, p1 = q(p0), q(p1)
                C = Shape(); C.cone('d', p0, p1, .0042, .0010, 0, part='d'); cv, cf = polygonize(C, np.minimum(p0, p1) - .008, np.maximum(p0, p1) + .008, .0022); P.add(cv, cf, C.grad(cv), hexc('#efe3c4'), LUCIDO)
    occhi(P, r, guarda)
    o = V([0, -.02, .10 + r.get('muso', .05)]); comb = v - o; comb /= np.linalg.norm(comb, axis=1, keepdims=True); comb = comb + V([0, -.55, 0]) * ss(-.02, -.10, v[:, 1])[:, None] + V([0, -1.6, 0]) * near['orecchio'][:, None] * (r.get('orecchie', 'giu') == 'giu')
    pelo(P, v, f, nn, col, L, comb, n, w=r.get('ciocca', .0017), alza=r.get('alza', .34), grav=grav, onda=r.get('onda', .10), vista=vista, seed=seed)
    if r.get('gatto'):                                                   # ひげ
        g = np.random.default_rng(seed)
        for s in (1, -1):
            for k in range(6):
                a = V([s * .034, -.020 - .006 * (k % 3), .086]); b = a + V([s * (.085 + .02 * g.random()), .016 * (1 - k % 3) - .006, -.012 - .02 * (k > 2)]); m = V([0, .0007, 0]); P.add([a - m, a + m, b], [(0, 1, 2)], [(0, .3, 1)] * 3, hexc('#e9dfc8'), PELO)
    return P


# ---------------------------------------------------------------- 手（前足）
def mano(col, d=1, gesto='aperta', seed=0, vista=(0, 0, 1), lungo=.010, su=False):
    """Y が指先、Z が手の甲。su: 手のひらが上（肉球が横から見えるので、うすく、毛の色に近く）。gesto: aperta 開く / giu 机に置く / pugno にぎる / conca 手のひらを上へ / artiglio 指を曲げる"""
    S = Shape(); k = dict(aperta=(24, 0, 1), giu=(11, 8, .9), pugno=(3, 95, .72), conca=(15, 26, .95), artiglio=(17, 44, .95))[gesto]
    S.ell('m', (0, .034, 0), (.0345, .040, .0205), .01); S.cone('m', (0, -.045, 0), (0, .010, 0), .026, .027, .02, flat=.85)
    for i in range(4):
        a = np.radians((i - 1.5) * k[0] * .8); p = V([(i - 1.5) * .0168, .060 - abs(i - 1.5) * .006, .002]); c, s = np.cos(np.radians(k[1])), np.sin(np.radians(k[1])); u = V([np.sin(a) * c, np.cos(a) * c, -s]); q = p + u * .021 * k[2]
        S.cone('m', p, q, .0125, .0125, .005); u2 = V([np.sin(a) * np.cos(np.radians(k[1] * 1.9)), np.cos(a) * np.cos(np.radians(k[1] * 1.9)), -np.sin(np.radians(k[1] * 1.9))]); S.cone('m', q, q + u2 * .017 * k[2], .0125, .0095, .004)
    S.cone('m', (d * .026, .018, -.004), (d * (.050 if gesto != 'pugno' else .030), .046, -.012), .0125, .0100, .006)
    v, f = polygonize(S, V([-.09, -.09, -.075]), V([.09, .125, .05]), .0045); n = S.grad(v); P = Pezzo(); c = np.broadcast_to(V(col, float), v.shape); pol = ss(-.004, -.012, v[:, 2]) * ss(-.02, .01, v[:, 1]); palmo = mix(hexc('#7a4a40'), V(col, float) * .8, .55 if su else 0); P.add(v, f, n, mix(c * .6, palmo, pol), PELLE)
    pelo(P, v, f, n, c, lungo * (1 - .85 * pol) * ss(.13, .09, v[:, 1]), np.tile(V([0, 1., 0]), (len(v), 1)), 1500, w=.0015, alza=.22, vista=vista, seed=seed)
    for x, y, a, b in ((0, .030, .017, .013), (-.024, .070, .008, .009), (-.008, .078, .008, .009), (.008, .078, .008, .009), (.024, .070, .008, .009)):
        if gesto in ('aperta', 'conca', 'artiglio'):
            z = -.0205 if y < .05 else -.012 - .02 * np.sin(np.radians(k[1])); pv, pf, pn = sfera((x, y, z), V([a, b, .003 if su else .006]), n=12, m=7); P.add(pv, pf, pn, mix(hexc('#4a2620'), palmo, .55 if su else 0), PELLE)
    return P
