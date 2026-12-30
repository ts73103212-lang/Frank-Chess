"""革ひもに下げる駒。1匹にひとつ。種類・大きさ・色は、設計書の charm に書く。

足すときは、輪郭を (半径, 高さ, 色番号) で並べ、KINDS に入れる。色番号 0=本体 1=金。高さ 0 が駒の底、いちばん上が金具につながる。
"""
from __future__ import annotations
import numpy as np
import hard as H
from groom import srgb

GOLD = (*srgb('#E6B04A'), 0.95)


def metal(q):
    """金具・帯の色。charm の metal に書かなければ金。つや 1 は、みがいた金属の映りこみ（src/characters/materials.ts）"""
    return (*srgb(q['metal']), 1.0) if 'metal' in q else GOLD


def pawn(C, o, q):
    """o: 金具につながる点。頭のてっぺんに小さな金の輪。trim=True なら、台のふちと首の輪も金"""
    s = q['size']
    if q.get('trim'):
        prof = [(a * s * 1.16, b * s, c) for a, b, c in H.PAWN_TRIM]
        v, n, f, ci = H.lathe(prof, o - np.array([0, max(b for _, b, _ in prof), 0]), seg=18)
        C.add(v, n, np.where(ci[:, None] == 1, np.array(metal(q)), np.array((*srgb(q['color']), q['shine']))), f, 'pendant')
        v, n, f = H.torus(o + np.array([0, 0.0055, -0.001]), (0, 0, 1), 0.0070, 0.0026, seg=12, side=6)
        return C.add(v, n, metal(q), f, 'pendant')
    prof = [(a * s * 1.16, b * s) for a, b, *_ in H.PAWN]
    top = max(b for _, b in prof)
    v, n, f, _ = H.lathe(prof, o - np.array([0, top, 0]), seg=16)
    C.add(v, n, (*srgb(q['color']), q['shine']), f, 'pendant')
    v, n, f = H.torus(o + np.array([0, 0.0055, -0.001]), (0, 0, 1), 0.0070, 0.0026, seg=12, side=6)
    C.add(v, n, GOLD, f, 'pendant')


def cross(c, a, t):
    """先の広がった十字の板。a: 半分の大きさ, t: 半分の厚み。面ごとに向きを持たせて、縁を立てる"""
    p = []
    for i in range(4):
        s, o = np.sin(np.pi / 2 * i), np.cos(np.pi / 2 * i)
        p += [(x * o - y * s, x * s + y * o) for x, y in ((0.24, -0.24), (1.0, -0.52), (1.0, 0.52))]
    p = np.array(p) * a
    m = len(p)
    v, n = [], []

    def face(*q):
        q = np.array(q)
        g = np.cross(q[1] - q[0], q[2] - q[0])
        v.extend(q)
        n.extend([g / np.linalg.norm(g)] * 3)
    at = lambda i, z: np.array([*p[i % m], z])  # noqa: E731
    for i in range(m):
        for z in (t, -t):       # 表と裏は、まんなかを少しふくらませる
            q = (np.array([0, 0, z * 1.7]), at(i, z), at(i + 1, z))
            face(*(q if z > 0 else q[::-1]))
        face(at(i, -t), at(i + 1, -t), at(i + 1, t))
        face(at(i, -t), at(i + 1, t), at(i, t))
    return np.array(v) + c, np.array(n), np.arange(len(v)).reshape(-1, 3)


def king(C, o, q):
    """王冠の上の金の十字が、そのまま金具の輪につながる。王冠・胴・台の帯も金。cross: 十字の半分の大きさ"""
    s, a = q['size'], q['cross']
    o = o + np.array([0, 0.0080, 0])        # 十字の上の端を、輪の中へ入れる
    v, n, f = cross(o - np.array([0, a, 0]), a, 0.0040)
    C.add(v, n, GOLD, f, 'pendant')
    prof = [(r * s, y * s, c) for r, y, c in H.KING]
    v, n, f, ci = H.lathe(prof, o - np.array([0, 2 * a - 0.0015 + max(y for _, y, _ in prof), 0]), seg=16)
    C.add(v, n, np.where(ci[:, None] == 1, np.array(GOLD), np.array((*srgb(q['color']), q['shine']))), f, 'pendant')


def rook(C, o, q):
    """塔。上のふちは、へこみのある壁。首と胴の帯、台のふちが金。上に金の小さな輪"""
    s = q['size']
    o = o + np.array([0, 0.0040, 0])
    v, n, f = H.torus(o + np.array([0, -0.0010, 0]), (0, 0, 1), 0.0078, 0.0028, seg=12, side=6)
    C.add(v, n, metal(q), f, 'pendant')
    wall, high = 0.0150 * s, max(y for _, y, _ in H.ROOK)
    o = o - np.array([0, 0.0085 + high * s, 0])
    red = np.array((*srgb(q['color']), q['shine']))
    v, n, f, ci = H.lathe([(r * s, y * s, c) for r, y, c in H.ROOK], o, seg=18)
    C.add(v, n, np.where(ci[:, None] == 1, np.array(metal(q)), red), f, 'pendant')
    top, m = o + np.array([0, high * s, 0]), 6
    for i in range(m):          # 壁: ひとつずつ、面ごとに向きを持たせた箱
        a = 2 * np.pi * (i + np.array([0.0, 0.34, 0.68])) / m
        p = [np.array([[r * s * np.sin(t), y, r * s * np.cos(t)] for t in a]) for r, y in ((0.0262, 0.0), (0.0268, wall), (0.0170, wall), (0.0170, 0.0))]
        V, N = [], []
        for j in range(3):      # 外・上・内
            for k in range(2):
                V += [p[j][k], p[j][k + 1], p[j + 1][k + 1], p[j + 1][k]]
        for k in (0, 2):        # 横
            V += [p[0][k], p[1][k], p[2][k], p[3][k]]
        V = np.array(V)
        for k in range(0, len(V), 4):
            g = np.cross(V[k + 1] - V[k], V[k + 2] - V[k])
            N += [g / np.linalg.norm(g)] * 4
        N, c = np.array(N), np.concatenate([x for x in p]).mean(0)
        N = np.where(np.sum((V - c) * N, 1)[:, None] < 0, -N, N)
        F = np.array([(k, k + 1, k + 2) for k in range(0, len(V), 4)] + [(k, k + 2, k + 3) for k in range(0, len(V), 4)])
        C.add(V + top, N, red, F, 'pendant')


def bishop(C, o, q):
    """司教の帽子。丸い頭の前に、ななめの切れ込み。首と胴の帯、台のふちが金。cut: 切れ込みの (まん中の外・上, 傾き(度), 長さの半分, 太さの半分)"""
    s, red = q['size'], np.array((*srgb(q['color']), q['shine']))
    o = o + np.array([0, 0.0040, 0])
    v, n, f = H.torus(o + np.array([0, -0.0010, 0]), (0, 0, 1), 0.0078, 0.0028, seg=12, side=6)
    C.add(v, n, metal(q), f, 'pendant')
    o = o - np.array([0, 0.0085 + max(y for _, y, _ in H.BISHOP) * s, 0])
    v, n, f, ci = H.lathe([(r * s, y * s, c) for r, y, c in H.BISHOP], o, seg=18)
    C.add(v, n, np.where(ci[:, None] == 1, np.array(metal(q)), red), f, 'pendant')
    x0, y0, deg, a, b = q.get('cut', (0.004, 0.0945, 48, 0.0135, 0.0034))
    t = np.linspace(-1, 1, 7)
    c_, s_ = np.cos(np.radians(deg)), np.sin(np.radians(deg))
    prof = np.array([(y, r) for r, y, c in H.BISHOP[21:]])
    V, N = [], []
    for k in (1, -1):       # 頭の丸みにそわせた、暗い細い帯
        w = k * b * np.sqrt(np.maximum(0, 1 - t ** 4))
        x, y = x0 + a * t * c_ - w * s_, y0 + a * t * s_ + w * c_
        z = np.sqrt(np.maximum(np.interp(y, prof[:, 0], prof[:, 1]) ** 2 - x ** 2, 1e-6)) + 0.0006
        V.append(np.stack([x, y, z], 1) * s + o)
        N.append(np.stack([x, y - 0.0945, z], 1))
    N = np.concatenate(N)
    C.add(np.concatenate(V), N / np.linalg.norm(N, axis=1, keepdims=True), (*srgb('#2A0608'), 0.1), H.grid_faces(2, len(t), False), 'pendant')


def queen(C, o, q):
    """女王。外へ開いた冠に、とがった先が8つ。冠の中の丸い山が、金具の輪につながる。色は1色（全部が金）"""
    s, body = q['size'], np.array((*srgb(q['color']), q['shine']))
    v, n, f = H.torus(o + np.array([0, 0.0030, 0]), (0, 0, 1), 0.0070, 0.0026, seg=12, side=6)
    C.add(v, n, body, f, 'pendant')
    o = o - np.array([0, 0.0045 + 0.1270 * s, 0])
    v, n, f, _ = H.lathe([(r * s, y * s, 0) for r, y in H.QUEEN], o, seg=18)
    C.add(v, n, body, f, 'pendant')
    v, n, f, _ = H.lathe([(r * s, y * s, 0) for r, y in ((0.0195, 0.1165), (0.0130, 0.1215), (0.0060, 0.1265), (0.0, 0.1275))], o, seg=12)
    C.add(v, n, body, f, 'pendant')
    m = 8                       # 冠のとがり: 外と内の、三角の板
    t = 2 * np.pi * np.arange(2 * m) / (2 * m)
    r, y = np.where(np.arange(2 * m) % 2, 0.0208, 0.0262) * s, np.where(np.arange(2 * m) % 2, 0.1190, 0.1345) * s
    top = np.stack([r * np.sin(t), y, r * np.cos(t)], 1) + o
    low = np.stack([0.0200 * s * np.sin(t), np.full(2 * m, 0.1150 * s), 0.0200 * s * np.cos(t)], 1) + o
    side = np.stack([np.sin(t), np.full(2 * m, -0.35), np.cos(t)], 1) / np.hypot(1, 0.35)
    f = H.grid_faces(2, 2 * m, True)
    C.add(np.r_[low, top], np.r_[side, side], body, f, 'pendant')
    C.add(np.r_[low, top] - np.r_[side, side] * 0.0008, -np.r_[side, side], body, f[:, ::-1], 'pendant')


_horse = {}


def horse(tris=1000):
    """馬の頭と首。高さ 1、台の底が 0。鼻先は -X（正面から見て左）、厚みは z。形はどの犬でも同じなので、1度だけ彫る"""
    if not _horse:
        from implicit import Shape, polygonize
        from mesh import decimate
        S = Shape()
        S.cone('', (0.020, 0.250, 0), (0.075, 0.520, 0), 0.215, 0.160, 0, flat=0.80)            # 首
        S.cone('', (0.075, 0.520, 0), (0.030, 0.800, 0), 0.160, 0.135, 0.05, flat=0.78)
        S.cone('', (0.000, 0.810, 0), (-0.235, 0.660, 0), 0.128, 0.078, 0.05, flat=0.80)        # 頭から鼻先
        S.ell('', (-0.268, 0.638, 0), (0.082, 0.072, 0.064), 0.03)
        S.ell('', (-0.040, 0.735, 0), (0.115, 0.105, 0.112), 0.03)                              # ほほ
        S.ell('', (-0.120, 0.500, 0), (0.090, 0.120, 0.200), 0.05, sign=-1)                     # のどのくびれ
        back = [(-0.005, 0.925), (0.085, 0.915), (0.160, 0.865), (0.212, 0.790), (0.240, 0.705), (0.252, 0.615), (0.255, 0.525), (0.252, 0.435), (0.242, 0.350)]
        for x, y in back:                                                                       # たてがみ: 首のうしろに並ぶ房
            S.ell('', (x, y, 0), (0.050, 0.050, 0.062), 0.006)
        for z in (1, -1):
            S.cone('', (-0.040, 0.880, 0.050 * z), (-0.078, 0.995, 0.058 * z), 0.040, 0.010, 0.02, flat=0.7)     # 耳
            S.ell('', (-0.112, 0.790, 0.106 * z), (0.036, 0.024, 0.018), 0.008, sign=-1, part='eye')             # 目
            S.ell('', (-0.112, 0.788, 0.094 * z), (0.020, 0.017, 0.014), 0.002)
            S.ell('', (-0.318, 0.662, 0.040 * z), (0.016, 0.013, 0.018), 0.006, sign=-1, part='eye')             # 鼻の穴
            S.cone('', (-0.370, 0.600, 0.050 * z), (-0.215, 0.628, 0.088 * z), 0.009, 0.007, 0.004, sign=-1, part='eye')       # 口
        v, f = polygonize(S, (-0.45, 0.24, -0.28), (0.40, 1.03, 0.28), 0.014)
        v, f = decimate(v, f, tris)
        v = S.snap(v, 3)
        _horse['it'] = (v, S.grad(v, 0.004), f, np.clip(1 - S.carve(v, 'eye') / 0.012, 0, 1))
    return _horse['it']


def knight(C, o, q):
    """馬。正面から見て、鼻先が左を向く。台の上下の帯と、頭の上の小さな輪が金"""
    s, body = q['size'] * 0.118, np.array((*srgb(q['color']), q['shine']))
    v, n, f = H.torus(o + np.array([0, 0.0030, 0]), (0, 0, 1), 0.0072, 0.0026, seg=12, side=6)
    C.add(v, n, metal(q), f, 'pendant')
    o = o + np.array([0.070 * s, -0.0045 - 0.945 * s, 0])       # 輪は、耳のすぐうしろに通す
    v, n, f, dark = horse(q.get('tris', 1000))
    c = np.tile(body, (len(v), 1))
    c[:, :3] *= (1 - 0.72 * dark)[:, None]
    C.add(v * s + o, n, c, f, 'pendant')
    prof = [(0.0, 0.0, 0), (0.280, 0.0, 1), (0.296, 0.016, 1), (0.296, 0.044, 1), (0.284, 0.056, 1), (0.284, 0.056, 0), (0.298, 0.095, 0), (0.286, 0.145, 0), (0.246, 0.190, 0), (0.226, 0.212, 0),
            (0.226, 0.212, 1), (0.246, 0.226, 1), (0.246, 0.246, 1), (0.226, 0.260, 1), (0.226, 0.260, 0), (0.205, 0.290, 0), (0.0, 0.300, 0)]
    v, n, f, ci = H.lathe([(r * s, y * s, k) for r, y, k in prof], o, seg=18)
    C.add(v, n, np.where(ci[:, None] == 1, np.array(metal(q)), body), f, 'pendant')


KINDS = {'pawn': pawn, 'king': king, 'rook': rook, 'bishop': bishop, 'knight': knight, 'queen': queen}


def hang(C, ring, q):
    """ring: 革ひもの下端に通した、金具の輪の中心"""
    g = q.get('ring', 1)        # 金具の輪の大きさ（倍率）。小さくすると、駒もそのぶん上がる
    if g != 1:
        ring = ring + np.array([0, 0.0098 * (1 - g), 0])
    v, n, f = H.torus(ring + np.array([0, 0, 0.002]), (1, 0, 0), 0.0135 * g, 0.0034 * g ** 0.7, seg=16, side=6)
    C.add(v, n, metal(q), f, 'pendant')
    KINDS[q['kind']](C, ring + np.array([0, -0.0205 * g, 0.004]), q)
