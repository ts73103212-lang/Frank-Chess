"""革ひもに下げる駒。1匹にひとつ。種類・大きさ・色は、設計書の charm に書く。

足すときは、輪郭を (半径, 高さ, 色番号) で並べ、KINDS に入れる。色番号 0=本体 1=金。高さ 0 が駒の底、いちばん上が金具につながる。
"""
from __future__ import annotations
import numpy as np
import hard as H
from groom import srgb

GOLD = (*srgb('#E6B04A'), 0.95)


def pawn(C, o, q):
    """o: 金具につながる点。頭のてっぺんに小さな金の輪"""
    s = q['size']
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
    C.add(v, n, GOLD, f, 'pendant')
    wall, high = 0.0150 * s, max(y for _, y, _ in H.ROOK)
    o = o - np.array([0, 0.0085 + high * s, 0])
    red = np.array((*srgb(q['color']), q['shine']))
    v, n, f, ci = H.lathe([(r * s, y * s, c) for r, y, c in H.ROOK], o, seg=18)
    C.add(v, n, np.where(ci[:, None] == 1, np.array(GOLD), red), f, 'pendant')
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


KINDS = {'pawn': pawn, 'king': king, 'rook': rook}


def hang(C, ring, q):
    """ring: 革ひもの下端に通した、金具の輪の中心"""
    v, n, f = H.torus(ring + np.array([0, 0, 0.002]), (1, 0, 0), 0.0135, 0.0034, seg=16, side=6)
    C.add(v, n, GOLD, f, 'pendant')
    KINDS[q['kind']](C, ring + np.array([0, -0.0205, 0.004]), q)
