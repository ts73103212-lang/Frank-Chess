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


KINDS = {'pawn': pawn, 'king': king}


def hang(C, ring, q):
    """ring: 革ひもの下端に通した、金具の輪の中心"""
    v, n, f = H.torus(ring + np.array([0, 0, 0.002]), (1, 0, 0), 0.0135, 0.0034, seg=16, side=6)
    C.add(v, n, GOLD, f, 'pendant')
    KINDS[q['kind']](C, ring + np.array([0, -0.0205, 0.004]), q)
