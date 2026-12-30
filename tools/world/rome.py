"""第0章ローマ: 兄弟の庭と騎士の路地。ほかの場所は areas/<名前>.py にある（町割りは plan.py）。
   python rome.py look <cam,cam…> [w h spp]     … 焼き込む前の見え方を確かめる
   python rome.py look walk:<範囲>:<x>:<y>,…    … フランクがそこに立ったときの、ゲームと同じ構図
座標: x=東, y=北, z=上 (m)。身長1mの犬に合わせ、建物は少し小さめ。
"""
from __future__ import annotations
import importlib
import math
import os
import sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import bl  # noqa: E402
from bl import (Wall, box, lathe, tube, sphere, mesh, facade, window, shutter, coppi, cornice, balustrade, pedestal, pot, URN,  # noqa: E402
                material, lin)
from foliage import Foliage, Cloth  # noqa: E402
import plan  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
PAINT = os.path.join(HERE, '.cache/paint')
HOME = ('garden', 'alley') if plan.ROME else ()   # 形をこのファイルに持つ場所
TEX = os.path.abspath(os.path.join(HERE, '../../public/assets/textures'))

SUN = np.array(plan.sun('day'))
os.makedirs(plan.CACHE, exist_ok=True)

# 当たり判定と立ち位置。場所ごとに分けて持つ（いま作っている場所の分へ足される）
COLLIDERS: dict[str, list[dict]] = {}   # {t:'box',a:[x,y],b:[x,y]} / {t:'cyl',c:[x,y],r}
POINTS: dict[str, dict[str, list]] = {}
_area = ['']


def point(name, *p):
    POINTS[_area[0]][name] = [round(float(v), 3) for v in p]


def cbox(a, b, **k):
    COLLIDERS[_area[0]].append(dict(t='box', a=[round(min(a[0], b[0]), 3), round(min(a[1], b[1]), 3)], b=[round(max(a[0], b[0]), 3), round(max(a[1], b[1]), 3)], **k))


def ccyl(c, r, **k):
    COLLIDERS[_area[0]].append(dict(t='cyl', c=[round(c[0], 3), round(c[1], 3)], r=round(r, 3), **k))


def img(name):
    p = os.path.join(PAINT, name + '.png')
    return bpy.data.images.get(name + '.png') or bpy.data.images.load(p)


def mats():
    M = {}
    M['plaster'] = material('plaster', '#E2A677', '#D18F62', 1.1, stain=0.55, grain=0.05, wear='#C9A78C', wear_amt=0.55, bump=0.25)
    M['plaster_low'] = material('plaster_low', '#C08056', '#A8683F', 1.5, stain=0.65, grain=0.07, wear='#B39A86', wear_amt=0.6, bump=0.3)
    M['ochre'] = material('ochre', '#EBC78F', '#DFB376', 1.2, stain=0.5, grain=0.05, wear='#D8BE97', wear_amt=0.5, bump=0.25)
    M['ochre_low'] = material('ochre_low', '#BF8E54', '#A97B46', 1.4, stain=0.6, grain=0.07, wear='#BBA48A', wear_amt=0.5, bump=0.3)
    M['rose'] = material('rose', '#DB8C78', '#C97762', 1.2, stain=0.5, grain=0.05, wear='#D8B39F', wear_amt=0.5, bump=0.25)
    M['rose_low'] = material('rose_low', '#B87464', '#A46453', 1.4, stain=0.6, grain=0.07, wear='#BFA08F', wear_amt=0.5, bump=0.3)
    M['cream'] = material('cream', '#EBD9B4', '#DDC596', 1.2, stain=0.5, grain=0.05, wear='#CDB594', wear_amt=0.5, bump=0.25)
    M['garden_wall'] = material('garden_wall', '#D9A878', '#C68F62', 1.0, stain=0.7, grain=0.07, wear='#B58C6A', wear_amt=0.7, bump=0.35)
    M['stone'] = material('stone', '#E8DAC0', '#D3C1A2', 2.4, stain=0.45, grain=0.07, bump=0.2)
    M['stone_d'] = material('stone_d', '#C2B093', '#A89678', 2.2, stain=0.5, grain=0.08, bump=0.25)
    M['terra'] = material('terra', '#CF7C50', '#B9643C', 2.6, stain=0.5, grain=0.07, bump=0.15)
    M['terra_l'] = material('terra_l', '#E09468', '#C97B50', 3.0, stain=0.35, grain=0.06)
    M['roof'] = material('roof', '#C8714A', '#A65438', 3.2, stain=0.55, grain=0.12)
    M['soil'] = material('soil', '#5A4030', '#46301F', 6.0, stain=0.2, grain=0.2)
    M['wood'] = material('wood', '#9A6A42', '#7C5231', 3.0, stretch=(1, 1, 0.3), stain=0.3, grain=0.10)
    M['wood_d'] = material('wood_d', '#6B4629', '#54351F', 3.0, stretch=(1, 1, 0.3), stain=0.3, grain=0.10)
    M['door'] = material('door', '#3F6B58', '#335A4A', 3.0, stretch=(1, 1, 0.25), stain=0.3, grain=0.08)
    M['door2'] = material('door2', '#8C3F2E', '#763324', 3.0, stretch=(1, 1, 0.25), stain=0.3, grain=0.08)
    M['shutter'] = material('shutter', '#52715A', '#43604B', 4.0, stain=0.3, grain=0.05)
    M['frame'] = material('frame', '#F1E8D5', '#E3D6BC', 4.0, stain=0.25, grain=0.03)
    M['iron'] = material('iron', '#4A4643', '#383432', 5.0, stain=0.2, grain=0.06)
    M['brass'] = material('brass', '#D8A648', '#BC8A34', 5.0, stain=0.2, grain=0.05)
    M['chalk'] = material('chalk', '#FAF5EA', '#EFE6D6', 20.0, stain=0.0, grain=0.12)
    M['white'] = material('white', '#F6EFE2', '#EADFCB', 4.0, stain=0.2, grain=0.04)
    M['cloth_w'] = material('cloth_w', '#FBF4E6', '#F1E6D2', 4.0, stain=0.1, grain=0.03)
    M['blue'] = material('blue', '#4E7FA8', '#3F6D96', 4.0, stain=0.2, grain=0.05)
    M['red'] = material('red', '#C8463A', '#B03A30', 4.0, stain=0.2, grain=0.05)
    M['water'] = material('water', '#7FB7C4', '#5E9CB0', 3.0, stain=0.0, grain=0.04)
    M['ivory'] = material('ivory', '#F4E6C6', '#E8D5AE', 5.0, stain=0.15, grain=0.03)
    M['black'] = material('black', '#3A3238', '#2D272C', 5.0, stain=0.15, grain=0.04)
    for i in range(3):
        M[f'glass{i}'] = material(f'glass{i}', '#888899', image=img(f'glass{i}'), stain=0, grain=0)
    M['glass'] = M['glass0']
    M['glass_lit'] = M['glass1']
    for n in ('bar', 'menu', 'stazione', 'via0', 'via1', 'poster0', 'poster1', 'poster2', 'awning', 'table'):
        M['i_' + n] = material('i_' + n, '#ffffff', image=img(n), stain=0.0 if n in ('table',) else 0.12, grain=0.03)
    return M


UVQ = [(0, 0), (1, 0), (1, 1), (0, 1)]


def picture(W, u, v, w, h, mat, group, d=0.02, frame=None, tilt=0.0):
    c, s = math.cos(tilt), math.sin(tilt)
    pts = [(-w / 2, 0), (w / 2, 0), (w / 2, h), (-w / 2, h)]
    P = [W.p(u + x * c - y * s, v + x * s + y * c, d) for x, y in pts]
    if frame:
        W.box((u - w / 2 - .03, u + w / 2 + .03), (v - .03, v + h + .03), (0, d - 0.004), frame, group, bevel=0.008)
    return mesh('pic', P, [(0, 1, 2, 3)], mat, group, uvs=UVQ)


def glazed(W, u, v, w, h, M, group, arch=0.0, k=0, **kw):
    """window() のガラス面へ、カーテンの絵を貼る。"""
    m = dict(M)
    m['glass'] = M['wood_d']
    o = window(W, u, v, w, h, m, group, arch=arch, **kw)
    d = -o['depth'] + 0.024
    P = [W.p(u - w / 2, v, d), W.p(u + w / 2, v, d), W.p(u + w / 2, v + h, d), W.p(u - w / 2, v + h, d)]
    mesh('glass', P, [(0, 1, 2, 3)], M[f'glass{k % 3}'], group, uvs=UVQ)
    return o


def door(W, u, w, h, M, group, mat='door', arch=0.0, steps=2, stone=True, depth=0.24):
    u0, u1 = u - w / 2, u + w / 2
    W.quad((u0, u1), (0, h), -depth + 0.01, M[mat], group, 'door')
    for a, b in ((u0 + 0.03, u - 0.02), (u + 0.02, u1 - 0.03)):
        W.box((a, b), (0.02, h - arch * 0.55), (-depth + 0.01, -depth + 0.045), M[mat], group, bevel=0.006)
        for y0, y1 in ((0.16, 0.62), (0.74, h - arch - 0.12)):
            W.box((a + 0.08, b - 0.08), (y0, y1), (-depth + 0.03, -depth + 0.07), M[mat], group, bevel=0.018)
    for s in (-1, 1):
        sphere(tuple(W.p(u + s * 0.09, 0.92, -depth + 0.10)), 0.032, M['brass'], group, 8, 6)
    if stone:
        s = 0.16
        W.box((u0 - s, u0), (0, h - arch), (-0.02, 0.05), M['stone'], group, bevel=0.01)
        W.box((u1, u1 + s), (0, h - arch), (-0.02, 0.05), M['stone'], group, bevel=0.01)
        if arch:
            pi, po = bl.arch_pts(u0, u1, h - arch, arch, 10), bl.arch_pts(u0 - s, u1 + s, h - arch, arch + s, 10)
            v, f = [], []
            for q, r in zip(pi, po):
                v += [W.p(*q, 0.05), W.p(*r, 0.05), W.p(*r, -0.02), W.p(*q, -0.02)]
            for i in range(10):
                a, b = i * 4, i * 4 + 4
                f += [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1), (a + 3, a, b, b + 3)]
            mesh('arch', v, f, M['stone'], group)
            W.box((u - 0.08, u + 0.08), (h - 0.02, h + s + 0.05), (0, 0.09), M['stone'], group, bevel=0.012)
        else:
            W.box((u0 - s, u1 + s), (h, h + s), (-0.02, 0.07), M['stone'], group, bevel=0.012)
    for i in range(steps):
        k = steps - 1 - i
        W.box((u0 - 0.2 - 0.10 * k, u1 + 0.2 + 0.10 * k), (0, 0.075 * (i + 1)), (-0.05, 0.28 + 0.26 * k), M['stone_d'], group, bevel=0.012)
    return dict(u0=u0, u1=u1, v0=0, v1=h, arch=arch, depth=depth)


def lantern(W, u, v, M, group, d=0.34):
    p = [W.p(u, v, 0), W.p(u, v + 0.10, d * 0.45), W.p(u, v + 0.06, d)]
    tube(p, 0.013, M['iron'], group, 6)
    c = W.p(u, v - 0.10, d)
    lathe([(0.0, -0.17), (0.045, -0.16), (0.05, -0.14)], c, M['iron'], group, 6, smooth=False)
    lathe([(0.052, -0.14), (0.085, 0.06)], c, M['ivory'], group, 6, smooth=False)
    lathe([(0.11, 0.055), (0.10, 0.075), (0.03, 0.15), (0.0, 0.17)], c, M['iron'], group, 6, smooth=False)


def stroke(W, pts, w, mat, group, d=0.004, seed=0):
    """壁のチョーク線。少しふるえた帯。"""
    r = np.random.default_rng(seed)
    P = []
    for (a, b), (c, e) in zip(pts[:-1], pts[1:]):
        n = max(2, int(math.hypot(c - a, e - b) / 0.10))
        for i in range(n):
            P.append((a + (c - a) * i / n, b + (e - b) * i / n))
    P.append(pts[-1])
    v, f = [], []
    for i, (x, y) in enumerate(P):
        a, b = P[max(0, i - 1)], P[min(len(P) - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        l = math.hypot(dx, dy) or 1
        j = r.normal(0, 0.006, 2)
        ww = w * r.uniform(0.75, 1.2) / 2
        v += [W.p(x + j[0] - dy / l * ww, y + j[1] + dx / l * ww, d), W.p(x + j[0] + dy / l * ww, y + j[1] - dx / l * ww, d)]
    for i in range(len(P) - 1):
        f.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    mesh('chalk', v, f, mat, group)


def tubpot(x, y, r, h, M, group, relief=False, mat='terra'):
    pot(x, y, 0, r, h, M[mat], M['soil'], group, seg=20)
    if relief:  # 鉢の花づな
        for k in range(8):
            a = 2 * math.pi * k / 8
            pts = []
            for i in range(7):
                b = a + (i / 6) * 2 * math.pi / 8
                z = h * (0.60 - 0.16 * math.sin(math.pi * i / 6))
                rr = r * (0.70 + 0.20 * (z / h - 0.05) / 0.67) + 0.004
                pts.append((x + math.cos(b) * rr, y + math.sin(b) * rr, z))
            tube(pts, 0.022, M[mat], group, 5)
            sphere((x + math.cos(a) * r * 0.875, y + math.sin(a) * r * 0.875, h * 0.62), 0.045, M[mat], group, 8, 6)


# ================================================================ 庭
def chess_table(*a, **k):
    from kit import chess_table as f
    f(*a, **k)


def garden(M, F: Foliage, C: Cloth):
    g = 'garden'
    r = np.random.default_rng(4)
    # ---- 西の家
    y0, y1, H = -4.6, 8.4, 6.0
    W = Wall((-8, y0, 0), (1, 0, 0))   # u = 北へ
    U = lambda y: y - y0  # noqa: E731
    op = [door(W, U(1.35), 1.16, 2.12, M, g, arch=0.42, steps=2),
          glazed(W, U(-1.3), 0.95, 0.92, 1.25, M, g, k=0),
          glazed(W, U(4.05), 0.95, 0.98, 1.40, M, g, arch=0.34, k=1),
          glazed(W, U(6.75), 0.95, 0.80, 1.25, M, g, k=2),
          glazed(W, U(-1.3), 3.62, 0.92, 1.35, M, g, k=1, shutters='half'),
          glazed(W, U(1.35), 3.30, 1.02, 1.85, M, g, k=0, sill=False, arch=0.30),
          glazed(W, U(4.05), 3.62, 0.92, 1.35, M, g, k=2),
          glazed(W, U(6.75), 3.62, 0.80, 1.35, M, g, k=0, shutters='closed')]
    facade(W, y1 - y0, H, op, M['plaster'], g, base=0.62)
    facade(W, y1 - y0, 0.62, [o for o in op if o['v0'] < 0.1], M['plaster_low'], g, plain=True)
    W.box((0, y1 - y0), (0.60, 0.68), (-0.02, 0.035), M['stone'], g, bevel=0.008)
    W.box((0, y1 - y0), (3.00, 3.12), (-0.02, 0.05), M['stone'], g, bevel=0.012)
    cornice(W, 0, y1 - y0 + 0.2, 5.62, M['stone'], g)
    coppi(W, -0.2, y1 - y0 + 0.35, 5.90, 0.52, M['roof'], g)
    for v in np.arange(0.68, 5.6, 0.36):  # 北の角石
        k = int(round((v - 0.68) / 0.36)) % 2
        W.box((y1 - y0 - (0.42 if k else 0.28), y1 - y0 + 0.02), (v + 0.015, v + 0.345), (-0.02, 0.03), M['stone'], g, bevel=0.012)
    # 北の妻壁
    Wn = Wall((-8, y1, 0), (0, 1, 0))
    mesh('gable', [(-8, y1, 0), (-14, y1, 0), (-14, y1, 5.9), (-11, y1, 7.9), (-8, y1, 5.9)], [(0, 1, 2, 3, 4)], M['plaster'], g)
    mesh('roofW', [(-7.45, y0, 5.9), (-7.45, y1 + .35, 5.9), (-11, y1 + .35, 7.95), (-11, y0, 7.95)], [(0, 1, 2, 3)], M['roof'], g)
    # バルコニー
    b0, b1 = U(1.35) - 1.0, U(1.35) + 1.0
    W.box((b0, b1), (3.10, 3.24), (0, 0.72), M['stone'], g, bevel=0.03)
    for u in (b0 + 0.22, b1 - 0.22):
        mesh('bracket', [W.p(u + s, v, d) for s in (-.06, .06) for d, v in ((0, 3.10), (0.55, 3.10), (0.50, 2.98), (0.12, 2.86), (0, 2.66))],
             [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5), (1, 6, 7, 2), (2, 7, 8, 3), (3, 8, 9, 4)], M['stone'], g)
    rail = 3.24
    W.box((b0 + .02, b1 - .02), (rail + 0.62, rail + 0.655), (0.65, 0.695), M['iron'], g)
    W.box((b0 + .02, b1 - .02), (rail + 0.05, rail + 0.075), (0.66, 0.685), M['iron'], g)
    for u in np.linspace(b0 + .03, b1 - .03, 15):
        W.box((u - .009, u + .009), (rail, rail + .63), (.664, .682), M['iron'], g)
    for u in (b0 + .03, b1 - .03):
        W.box((u - .012, u + .012), (rail + .62, rail + .65), (0, .69), M['iron'], g)
        for dd in np.linspace(.12, .56, 4):
            W.box((u - .009, u + .009), (rail, rail + .63), (dd - .009, dd + .009), M['iron'], g)
    lantern(W, U(1.35) + 0.92, 2.05, M, g)
    picture(W, U(2.72), 1.75, 0.44, 0.26, M['i_via1'], g, 0.022)
    # 玄関まわり: 兄弟のボウル・じょうろ・ほうき・長ぐつ代わりの鉢
    for (x, y, rr, m) in ((-7.05, 2.55, 0.17, 'red'), (-6.98, 2.98, 0.21, 'blue')):
        lathe([(0, 0.0), (rr, 0.0), (rr * 0.93, 0.03), (rr * 0.80, 0.105), (rr * 0.70, 0.105), (rr * 0.62, 0.045), (0, 0.04)], (x, y, 0), M[m], g, 18)
        lathe([(rr * 0.68, 0.075), (0, 0.10)], (x, y, 0), M['wood'], g, 14)
    ccyl((-7.05, 2.76), 0.36)
    W.box((U(2.05), U(2.09)), (0.0, 1.05), (0.10, 0.14), M['wood'], g)
    lathe([(0.02, 0.30), (0.07, 0.22), (0.10, 0.0), (0, 0.0)], (-7.88, 2.07, 0), M['brass'], g, 8, sx=0.6)
    lathe([(0, 0), (0.115, 0), (0.115, 0.21), (0.06, 0.25), (0.0, 0.25)], (-7.35, -0.25, 0), M['blue'], g, 14)
    tube([(-7.25, -0.25, .08), (-7.08, -0.25, .20), (-7.00, -0.25, .27)], .018, M['blue'], g, 6)
    tube([(-7.35, -0.25, .25), (-7.38, -0.25, .34), (-7.48, -0.25, .26), (-7.47, -0.25, .10)], .012, M['blue'], g, 6)
    ccyl((-7.3, -0.25), 0.25)
    for x, y, rr, h, kind in ((-7.35, 0.30, .24, .36, 'bush'), (-7.35, 3.45, .24, .38, 'white'), (-7.42, -2.25, .30, .46, 'olive'), (-7.45, 4.85, .22, .32, 'geranium'),
                              (-7.45, 7.45, .28, .42, 'bush'), (-7.40, -3.55, .26, .40, 'lavender')):
        tubpot(x, y, rr, h, M, g)
        ccyl((x, y), rr + 0.04)
        if kind == 'lavender':
            F.tuft((x, y, h * .9), rr * 1.0, 0.55, 'lavender', 7)
        elif kind == 'olive':
            F.bush((x, y, h + .36), (.40, .40, .44), ['olive_a'], 20, .50, core=.55)
        elif kind == 'geranium':
            F.bush((x, y, h + .16), (.28, .28, .22), ['geranium'], 11, .40)
        elif kind == 'white':
            F.bush((x, y, h + .20), (.31, .31, .27), ['white_a', 'white_b'], 14, .42)
        else:
            F.bush((x, y, h + .24), (.32, .32, .33), ['bush_a', 'bush_b'], 20, .42)
    cbox((-9, y0), (-7.98, y1)); cbox((-8, 0.45), (-7.42, 2.25), low=True)
    # 窓辺の花・バルコニーのブーゲンビリア
    for y, z, w in ((-1.3, 0.95, 1.0), (4.05, 0.95, 1.05), (4.05, 3.62, 1.0), (-1.3, 3.62, 1.0)):
        W.box((U(y) - w / 2, U(y) + w / 2), (z - .02, z + .13), (.06, .26), M['terra'], g, bevel=.012)
        for k in range(5):
            F.card(W.p(U(y) + (k - 2) * w * .21, z + .24 + r.uniform(-.02, .04), .20), Vector((1, r.normal(0, .3), .45)), .36, 'geranium', ref=W.p(U(y), z, 0), sway=.25)
    for k in range(46):
        t = r.uniform()
        yy = 0.30 + 2.1 * t
        zz = 3.35 + r.uniform(-.42, .42) * (1 - .3 * abs(t - .5))
        F.card(W.p(U(yy), zz - .10, .66 + r.uniform(-.05, .14)), Vector((1, r.normal(0, .4), .3 + r.normal(0, .3))), r.uniform(.42, .60), ['boug_a', 'boug_b'][k % 2], ref=W.p(U(1.35), 3.2, .1), sway=.35)
    for k in range(64):  # 壁をはい上がる枝（南側）
        t = k / 63
        yy = -0.05 - 0.42 * math.sin(t * 5.0) - .35 * t + r.normal(0, .17 + .34 * t)
        zz = .5 + t * 4.7 + r.normal(0, .10)
        F.card(W.p(U(yy), zz, .10 + r.uniform(0, .15)), Vector((1, r.normal(0, .35), .25)), r.uniform(.40, .62), ['boug_a', 'boug_b', 'boug_a', 'bush_a'][k % 4], ref=W.p(U(yy), zz, -.6), sway=.22)
    tube([W.p(U(0.05), .3, .05), W.p(U(-.10), 1.3, .06), W.p(U(-.42), 2.6, .06), W.p(U(-.30), 4.2, .05)], .035, M['wood_d'], g, 6, taper=(1, .4))
    # ---- 北の手すりと眺め
    yb = 8.0
    ped = (-7.35, -2.65, 2.75, 7.70)
    for a, b in zip(ped[:-1], ped[1:]):
        balustrade((a + .24, yb), (b - .24, yb), 0, M['stone'], g, int(round((b - a - .48) / .33)), seg=9)
    for i, x in enumerate(ped):
        pedestal(x, yb, 0, M['stone'], g, .29, .86)
        if i in (1, 2):
            lathe(URN, (x, yb, .86), M['stone'], g, 20)
            F.bush((x, yb, 1.52), (.42, .40, .30), ['white_a', 'white_b', 'white_a'], 24, .46, core=.6)
            for k in range(7):  # 鉢からこぼれる枝
                a = r.uniform(math.pi * 1.0, math.pi * 2.0)
                F.card((x + math.cos(a) * .36, yb + math.sin(a) * .34, 1.20 - r.uniform(0, .18)), Vector((math.cos(a), math.sin(a), .1)), .40, 'vine_b' if k % 2 else 'white_b', ref=(x, yb, 1.3), sway=.5)
    cbox((-8, yb - .20), (8.3, yb + .4))
    for x0, n in ((-1.9, 15), (1.7, 13), (3.6, 12), (-6.6, 9), (6.7, 10)):  # からむジャスミン
        for k in range(n):
            q = r.normal(0, .42)
            F.card((x0 + q, yb - .22 - r.uniform(0, .06), .74 - abs(q) * .55 + r.uniform(-.55, .10) * (1 - abs(q))), Vector((q * .4, -1, .35)), r.uniform(.30, .44), ['white_b', 'vine_a', 'bush_a'][k % 3], ref=(x0, yb + .3, .4), sway=.25)
    # ---- オレンジの木
    ox, oy = -5.35, 5.75
    tubpot(ox, oy, .66, .80, M, g, relief=True)
    ccyl((ox, oy), .72)
    trunk = [(ox, oy, .7), (ox + .05, oy - .02, 1.25), (ox - .02, oy + .03, 1.80), (ox + .05, oy, 2.30)]
    tube(trunk, .105, M['wood'], g, 8, taper=(1.15, .72))
    cx, cy, cz = ox + .10, oy - .10, 3.15
    for a, l, z in ((.4, 1.0, 3.25), (1.9, .95, 3.35), (3.3, 1.05, 3.05), (4.6, .90, 3.15), (5.5, 1.0, 3.0)):
        tube([(ox + .03, oy, 2.12), (ox + math.cos(a) * l * .45, oy + math.sin(a) * l * .45, 2.62), (ox + math.cos(a) * l, oy + math.sin(a) * l, z)], .058, M['wood'], g, 6, taper=(1, .35))
    F.crown((cx, cy, cz), (1.62, 1.50, 1.18), ['orange_a', 'orange_b'], 210, .80, seed=3, core=.62, lobes=7)
    point('orange_tree', ox, oy)
    F.oranges(24, seed=5)
    # ---- 東北のパーゴラと対局の卓
    px0, px1, py0, py1, ph = 3.45, 7.35, 2.55, 6.55, 2.62
    for x in (px0, px1):
        for y in (py0, py1):
            box((x - .17, y - .17, 0), (x + .17, y + .17, .16), M['stone'], g, bevel=.02)
            box((x - .125, y - .125, .16), (x + .125, y + .125, ph - .12), M['white'], g, bevel=.02)
            box((x - .17, y - .17, ph - .14), (x + .17, y + .17, ph), M['stone'], g, bevel=.02)
            cbox((x - .17, y - .17), (x + .17, y + .17))
    for x in (px0, px1):
        box((x - .07, py0 - .45, ph), (x + .07, py1 + .45, ph + .17), M['wood'], g, bevel=.012)
    for y in np.linspace(py0 - .25, py1 + .25, 9):
        box((px0 - .50, y - .04, ph + .15), (px1 + .50, y + .04, ph + .28), M['wood'], g, bevel=.010)
    for x in np.linspace(px0 - .1, px1 + .1, 5):
        box((x - .022, py0 - .4, ph + .28), (x + .022, py1 + .4, ph + .32), M['wood'], g)
    for x, y in ((px0, py0), (px1, py1), (px1, py0)):
        pts = [(x + .15 * math.cos(t * 9), y + .15 * math.sin(t * 9), t * (ph + .3)) for t in np.linspace(0, 1, 16)]
        tube(pts, .028, M['wood_d'], g, 5, taper=(1, .5))
        for k in range(18):
            t = r.uniform(.12, 1)
            a = r.uniform(0, 6.28)
            F.card((x + .20 * math.cos(a), y + .20 * math.sin(a), t * ph), Vector((math.cos(a), math.sin(a), .3)), r.uniform(.30, .46), 'vine_a', ref=(x, y, t * ph), sway=.2)
    for k in range(120):  # ぶどう棚
        x, y = r.uniform(px0 - .55, px1 + .55), r.uniform(py0 - .55, py1 + .55)
        dens = .5 + .5 * math.sin(x * 1.7 + 1) * math.cos(y * 1.9)
        if r.uniform() > .45 + .55 * dens:
            continue
        F.card((x, y, ph + .36 + r.uniform(-.05, .14)), Vector((r.normal(0, .55), -.55 + r.normal(0, .5), .8)), r.uniform(.55, .85), 'vine_a', ref=(x, y + .4, ph - .4), sway=.18)
    for k in range(34):  # 縁から垂れる
        side = k % 3
        x = r.uniform(px0 - .4, px1 + .4) if side < 2 else (px0 - .5)
        y = (py0 - .45) if side < 2 else r.uniform(py0, py1)
        F.card((x, y, ph + .10 - r.uniform(0, .20)), Vector((-.9 if side == 2 else r.normal(0, .3), -1 if side < 2 else -.3, .15)), r.uniform(.50, .74), ['vine_b', 'vine_a', 'vine_b'][k % 3], ref=(x + (.5 if side == 2 else 0), y + .5, ph), sway=.55)
    for k in range(17):
        x, y = r.uniform(px0 + .1, px1 - .1), r.uniform(py0 - .3, py1 - .4)
        F.card((x, y, ph - .06 - r.uniform(0, .10)), Vector((r.normal(0, .25), -1, .05)), r.uniform(.36, .46), 'grapes', ref=(x, y + .5, ph), sway=.35)
    tx, ty = 5.40, 4.45
    point('table', tx, ty)
    lathe([(0, 0), (.34, 0), (.34, .05), (.26, .09), (.13, .16), (.10, .28), (.12, .38), (.22, .46), (.36, .50), (0, .50)], (tx, ty, 0), M['stone'], g, 18)
    box((tx - .60, ty - .60, .50), (tx + .60, ty + .60, .575), M['stone'], g, bevel=.022)
    mesh('tabletop', [(tx - .47, ty - .47, .577), (tx + .47, ty - .47, .577), (tx + .47, ty + .47, .577), (tx - .47, ty + .47, .577)], [(0, 1, 2, 3)], M['i_table'], g, uvs=UVQ)
    ccyl((tx, ty), .74)
    for sy in (-1, 1):
        y = ty + sy * 1.06
        lathe([(0, 0), (.17, 0), (.18, .03), (.15, .06), (.13, .24), (.20, .29), (.225, .31), (.225, .335), (.20, .35), (0, .35)], (tx, y, 0), M['wood'], g, 16)
        lathe([(.20, .35), (.205, .375), (.17, .395), (0, .40)], (tx, y, 0), M['red' if sy < 0 else 'blue'], g, 16)
        ccyl((tx, y), .24)
    point('seat_s', tx, ty - 1.06, .40)
    point('seat_n', tx, ty + 1.06, .40)
    # 棚の下のランタンと、駒の入ったかご
    tube([(tx, ty + .5, ph + .1), (tx, ty + .5, ph - .32)], .008, M['iron'], g, 5)
    lathe([(0, 0), (.09, .02), (.11, .16), (.09, .28), (.03, .32), (0, .33)], (tx, ty + .5, ph - .64), M['ivory'], g, 10)
    bx, by = 7.35, 4.55  # 壁ぎわの長いす
    box((bx - .22, by - .85, .30), (bx + .24, by + .85, .37), M['wood'], g, bevel=.014)
    for s in (-1, 1):
        box((bx - .16, by + s * .62 - .06, 0), (bx + .20, by + s * .62 + .06, .30), M['stone'], g, bevel=.014)
    cbox((bx - .24, by - .87), (8, by + .87))
    box((bx - .10, by + .42, .37), (bx + .16, by + .72, .52), M['wood_d'], g, bevel=.012)  # 駒箱
    for k, (dx, dy, m) in enumerate(((-.02, .50, 'ivory'), (.05, .58, 'black'), (.02, .66, 'ivory'), (.09, .50, 'black'))):
        chess_pawn((bx + dx, by + dy, .50), .15, M[m], g)
    # ---- 東の塀と門
    Wt = Wall((8, 8.0, 0), (-1, 0, 0))  # u = 南へ
    V = lambda y: 8.0 - y  # noqa: E731
    gate = dict(u0=V(-0.75), u1=V(-2.45), v0=0, v1=2.18, arch=.55, depth=.36)
    ye = -2.98  # 門の南は低い塀。カメラが南にいるので、通り抜ける犬を隠さない
    facade(Wt, V(ye), 2.62, [gate], M['garden_wall'], g, base=0, reveal=M['stone'])
    Wb = Wall((8.36, ye, 0), (1, 0, 0))
    facade(Wb, .45 - ye, 2.62, [dict(u0=-2.45 - ye, u1=-.75 - ye, v0=0, v1=2.18, arch=.55, depth=.02)], M['garden_wall'], g, base=0, reveal=M['stone'])
    mesh('wend', [(8, ye, 0), (8.36, ye, 0), (8.36, ye, 2.62), (8, ye, 2.62)], [(0, 1, 2, 3)], M['garden_wall'], g)
    box((8.0, -5.0, 0), (8.36, ye, .50), M['garden_wall'], g)
    box((7.95, -5.05, .50), (8.41, ye, .60), M['stone'], g, bevel=.015)
    for a, b in ((0, V(ye)),):
        Wt.box((a, b), (2.62, 2.72), (-.42, .07), M['stone'], g, bevel=.015)
        coppi(Wt, a, b, 2.74, .16, M['roof'], g, pitch=.19, length=.34, slope=.55, rows=1)
        coppi(Wall((8.36, ye, 0), (1, 0, 0)), 0, 8 - ye, 2.74, .16, M['roof'], g, pitch=.19, length=.34, slope=.55, rows=1)
    s = .17
    pi, po = bl.arch_pts(gate['u0'], gate['u1'], 1.63, .55, 12), bl.arch_pts(gate['u0'] - s, gate['u1'] + s, 1.63, .55 + s, 12)
    pi, po = [(gate['u0'], 0)] + pi + [(gate['u1'], 0)], [(gate['u0'] - s, 0)] + po + [(gate['u1'] + s, 0)]
    for sgn, d in ((1, .05), (-1, -.41)):
        v, f = [], []
        for q, w in zip(pi, po):
            v += [Wt.p(*q, d), Wt.p(*w, d), Wt.p(*w, d - .05 * sgn)]
        for i in range(len(pi) - 1):
            a, b = i * 3, i * 3 + 3
            q = [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1)]
            f += q if sgn > 0 else [z[::-1] for z in q]
        mesh('gatearch', v, f, M['stone'], g)
    Wt.box((V(-1.6) - .09, V(-1.6) + .09), (2.14, 2.46), (0, .10), M['stone'], g, bevel=.014)
    lantern(Wt, V(-.36), 1.98, M, g)
    picture(Wt, V(.02), 1.42, .56, .32, M['i_via0'], g, .024)
    picture(Wb, .02 - ye, 1.62, .56, .32, M['i_via0'], g, .024)
    for sd, a0 in ((0, -62), (1, 58)):  # 開いた木の門扉
        hy = -0.79 if sd == 0 else -2.41
        ang = math.radians(90 + (18 if sd == 0 else -18))
        for k in range(4):
            c0, c1 = .20 * k + .01, .20 * k + .195
            q = [(8.36 + math.sin(ang) * c0, hy + math.cos(ang) * c0 * (1 if sd == 0 else 1)), (8.36 + math.sin(ang) * c1, hy + math.cos(ang) * c1)]
            n = Vector((math.cos(ang), -math.sin(ang), 0)) * .02
            zt = 1.62 + .30 * math.sin(min(1, (k + .5) / 4) * math.pi / 2)
            vs = [(q[0][0] + e * n.x, q[0][1] + e * n.y, z) for z in (.04, zt) for e in (-1, 1)] + [(q[1][0] + e * n.x, q[1][1] + e * n.y, z) for z in (.04, zt) for e in (-1, 1)]
            mesh('leaf', vs, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 2, 6, 4), (1, 5, 7, 3), (2, 3, 7, 6)], M['door'], g)
    cbox((7.98, -.60), (8.36, 8.4)); cbox((7.98, -5.2), (8.36, -2.60))
    ccyl((8.9, -.78), .10); ccyl((8.9, -2.42), .10)
    # チョークのゴール（兄弟の練習場）
    G0, G1 = V(2.35), V(0.55)
    stroke(Wt, [(G0, .04), (G0, 1.18), (G1, 1.22), (G1, .04)], .050, M['chalk'], g, seed=1)
    for k in range(6):
        t = (k + 1) / 7
        stroke(Wt, [(G0 + (G1 - G0) * t, 1.18), (G0 + (G1 - G0) * t + .02, .06)], .014, M['chalk'], g, seed=10 + k)
    for k in range(4):
        z = .25 + k * .24
        stroke(Wt, [(G0, z), (G1, z + .02)], .014, M['chalk'], g, seed=20 + k)
    stroke(Wt, [(G0 + .72 + .11 * math.cos(a), 1.62 + .11 * math.sin(a)) for a in np.linspace(0, 6.4, 14)], .020, M['chalk'], g, seed=31)
    stroke(Wt, [(G0 + 1.05, 1.52), (G0 + 1.12, 1.74)], .022, M['chalk'], g, seed=32)
    stroke(Wt, [(G0 + 1.22, 1.56), (G0 + 1.36, 1.72), (G0 + 1.30, 1.50), (G0 + 1.48, 1.66)], .022, M['chalk'], g, seed=33)
    for x, y, rr, h, kind in ((7.45, 2.45, .27, .42, 'white'), (7.45, -3.55, .30, .46, 'olive'), (7.45, 7.15, .30, .44, 'bush'), (3.30, 7.35, .24, .36, 'geranium'),
                              (-2.75, 7.35, .22, .34, 'lavender'), (0.0, 7.45, .26, .30, 'bush')):
        tubpot(x, y, rr, h, M, g)
        ccyl((x, y), rr + .04)
        if kind == 'olive':
            F.bush((x, y, h + .42), (.42, .42, .50), ['olive_a'], 24, .52, core=.55)
        elif kind == 'geranium':
            F.bush((x, y, h + .16), (.30, .30, .24), ['geranium'], 12, .42)
        elif kind == 'white':
            F.bush((x, y, h + .22), (.36, .36, .30), ['white_a', 'white_b'], 16, .44)
        elif kind == 'lavender':
            F.tuft((x, y, h * .9), rr, .55, 'lavender', 7)
        else:
            F.bush((x, y, h + .26), (.36, .36, .36), ['bush_a', 'bush_b'], 22, .44)
    # ---- 南の花壇（低く、足もとを隠さない）
    box((-8, -5.62, 0), (8, -5.50, .13), M['stone'], g, bevel=.02)
    box((-8, -5.12, 0), (8, -5.00, .13), M['stone'], g, bevel=.02)
    mesh('bed', [(-8, -5.5, .09), (8, -5.5, .09), (8, -5.12, .09), (-8, -5.12, .09)], [(0, 1, 2, 3)], M['soil'], g)
    for k in range(92):
        x = -7.9 + 15.8 * (k + r.uniform(-.4, .4)) / 91
        F.card((x, -5.31 + r.uniform(-.13, .13), .20 + r.uniform(-.02, .03)), Vector((r.normal(0, .3), -1, .3)), r.uniform(.24, .32), ['daisy', 'grass', 'white_b', 'daisy', 'geranium'][int(r.integers(5))], ref=(x, -5.3, -.2), sway=.30)
    cbox((-8.3, -5.7), (8.3, -4.98))
    # ---- 旗
    def line(a, b, sag, n, w=.27, h=.33, start=0):
        a, b = np.array(a, float), np.array(b, float)
        P = [a + (b - a) * t + np.array([0, 0, -4 * sag * t * (1 - t)]) for t in np.linspace(0, 1, n * 2 + 1)]
        C.string(P)
        for i in range(n):
            C.pennant(P[2 * i], P[2 * i + 2], h, ['#3E9457', '#FBF6EA', '#D3453B'][(i + start) % 3])
    line((-7.95, 2.95, 5.35), (px0 - .1, py0 - .4, ph + 1.75), .42, 27, h=.29)
    line((px0 - .1, py0 - .4, ph + 1.75), (8.34, .45, 4.6), .25, 12, h=.29, start=2)
    box((px0 - .13, py0 - .43, ph), (px0 - .07, py0 - .37, ph + 1.80), M['wood_d'], g)
    for y, tilt in ((0.42, -1), (2.28, 1)):  # バルコニーの大きな旗
        p0 = W.p(U(y), 3.35, .70); p1 = W.p(U(y) + tilt * .10, 4.28, 1.42)
        tube([p0, p1], .017, M['wood'], g, 6)
        C.flag(np.array(p0) * .45 + np.array(p1) * .55 + 0, np.array(p1), .95, ['#3E9457', '#FBF6EA', '#D3453B'], drop=True)


def chess_pawn(p, h, mat, g):
    pr = [(0, 0), (.30, 0), (.30, .08), (.20, .13), (.12, .30), (.10, .55), (.17, .60), (.10, .64), (.155, .72), (.165, .82), (.12, .93), (0, .98)]
    lathe([(a * h, b * h) for a, b in pr], p, mat, g, 10)


# ================================================================ 路地と小広場
def alley(M, F: Foliage, C: Cloth):
    g = 'alley'
    r = np.random.default_rng(14)
    yb = 0.45
    # ---- バール（黄土色）
    W = Wall((8.36, yb, 0), (0, -1, 0))   # u = 東へ
    w, H = 6.4, 6.1
    op = [door(W, 1.25, .98, 2.02, M, g, 'door2', steps=1),
          glazed(W, 3.55, .55, 2.15, 1.45, M, g, k=1, shutters='none'),
          glazed(W, 5.55, .95, .78, 1.22, M, g, k=2),
          glazed(W, 1.25, 3.55, .86, 1.35, M, g, k=0), glazed(W, 3.40, 3.55, .86, 1.35, M, g, k=2, shutters='half'), glazed(W, 5.45, 3.55, .86, 1.35, M, g, k=1)]
    facade(W, w, H, op, M['ochre'], g, base=.55)
    facade(W, w, .55, [o for o in op if o['v0'] < .1], M['ochre_low'], g, plain=True)
    W.box((0, w), (.53, .60), (-.02, .035), M['stone'], g, bevel=.008)
    W.box((0, w), (2.98, 3.10), (-.02, .05), M['stone'], g, bevel=.012)
    cornice(W, 0, w, 5.72, M['stone'], g); coppi(W, -.1, w + .1, 6.0, .52, M['roof'], g)
    # 日よけ
    a0, a1, zt, zb, dd = 2.2, 4.95, 2.62, 2.16, 1.15
    v = [W.p(a0, zt, .03), W.p(a1, zt, .03), W.p(a1, zb, dd), W.p(a0, zb, dd)]
    mesh('awning', v, [(3, 2, 1, 0), (0, 1, 2, 3)][:1], M['i_awning'], g, uvs=[(0, 1), (1, 1), (1, 0), (0, 0)])
    mesh('awningU', [Vector(q) - Vector((0, 0, .012)) for q in v], [(0, 1, 2, 3)], M['cloth_w'], g)
    n = 22
    vs, fs, uv = [], [], []
    for i in range(n):
        u0, u1 = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n
        k = len(vs)
        for (uu, vv) in ((u0, zb), (u1, zb), (u1, zb - .12), ((u0 + u1) / 2, zb - .17), (u0, zb - .12)):
            vs.append(W.p(uu, vv, dd)); uv.append(((i + .5) / 16 % 1, .5))
        fs.append((k + 4, k + 3, k + 2, k + 1, k))
    mesh('awningF', vs, fs, M['i_awning'], g, uvs=uv)
    for u in (a0 + .04, a1 - .04):
        tube([W.p(u, 1.78, .03), W.p(u, zb, dd - .03)], .014, M['iron'], g, 5)
    picture(W, 3.55, 2.68, 2.5, .27 * 2.5 / 1.6, M['i_bar'], g, .07, frame=M['wood_d']) if False else None
    W.box((2.10, 5.05), (2.66, 2.96), (0, .06), M['wood_d'], g, bevel=.01)
    picture(W, 3.575, 2.68, 2.86, .26 * 1.9 / 1.9 + .0, M['i_bar'], g, .064)
    # 店先: 窓台のラジオ・黒板・丸テーブル
    W.box((3.98, 4.38), (.57, .82), (.02, .15), M['red'], g, bevel=.03)
    W.box((4.02, 4.34), (.60, .79), (.15, .156), M['ivory'], g)
    lathe([(0, 0), (.055, 0), (.055, .012), (0, .012)], W.p(4.11, .69, .16), M['black'], g, 12)
    tube([W.p(4.34, .82, .06), W.p(4.52, 1.12, .06)], .005, M['iron'], g, 4)
    point('radio', 8.36 + 4.18, yb)
    for x, y, a in ((9.05 + 1.35, yb - .62, 0.0),):  # 立て看板
        p = Wall((x - .21 * math.cos(a), y + .21 * math.sin(a), 0), (-math.sin(a), -math.cos(a), 0))
        picture(p, .24, .08, .46, .64, M['i_menu'], g, .03, frame=M['wood'])
        p.box((-.02, .02), (0, .74), (-.03, .02), M['wood'], g); p.box((.46, .50), (0, .74), (-.03, .02), M['wood'], g)
        p.box((-.02, .50), (.72, .78), (-.03, .03), M['wood'], g)
        ccyl((x, y), .30)
    chess_table(*plan.VENUES['cafe']['at'], M, g, top='white', legs='iron')  # 1問目の盤がのる卓
    for x, y in ((13.05, -.95),):
        lathe([(0, 0), (.20, 0), (.20, .02), (.03, .05), (.028, .54), (.12, .57), (0, .57)], (x, y, 0), M['iron'], g, 12)
        lathe([(0, .565), (.33, .565), (.34, .58), (.33, .60), (0, .60)], (x, y, 0), M['white'], g, 20)
        lathe([(0, .60), (.055, .60), (.055, .61), (.035, .625), (.042, .68), (.034, .68), (.03, .64), (0, .635)], (x + .10, y - .08, 0), M['ivory'], g, 10)
        lathe([(0, .60), (.10, .605), (.105, .62), (0, .612)], (x - .10, y + .06, 0), M['blue'], g, 14)
        sphere((x - .12, y + .06, .65), .045, M['terra_l'], g, 8, 6, (1.3, 1, .75)); sphere((x - .06, y + .08, .64), .036, M['white'], g, 8, 6)
        ccyl((x, y), .36)
        for sx in (-1, 1):
            chair((x + sx * .62, y + .02), 0 if sx > 0 else math.pi, M, g)
            ccyl((x + sx * .60, y + .02), .20)
    # ---- 西側の側壁（庭から塀ごしに見える）
    Ws = Wall((8.36, yb + 7.4, 0), (-1, 0, 0))
    facade(Ws, 7.4, 6.0, [glazed(Ws, 2.2, 3.55, .84, 1.3, M, g, k=0), glazed(Ws, 5.0, 3.55, .84, 1.3, M, g, k=1, shutters='half')], M['ochre'], g, base=2.7)
    cornice(Ws, 0, 7.4, 5.72, M['stone'], g); coppi(Ws, 0, 7.5, 6.0, .52, M['roof'], g)
    mesh('roofA', [(7.85, yb - .5, 6.0), (15, yb - .5, 6.0), (15, yb + 7.6, 7.9), (7.85, yb + 7.6, 6.0)], [(0, 1, 2, 3)], M['roof'], g)
    # ---- 薔薇色の家
    W2 = Wall((8.36 + w, yb, 0), (0, -1, 0))
    w2, H2 = 5.4, 6.9
    op = [door(W2, 3.75, 1.04, 2.10, M, g, 'door', arch=.40, steps=2),
          glazed(W2, 1.35, .95, .90, 1.30, M, g, k=0),
          glazed(W2, 1.35, 3.50, .86, 1.35, M, g, k=2), glazed(W2, 3.75, 3.50, .86, 1.35, M, g, k=1, shutters='half'),
          glazed(W2, 1.35, 5.45, .70, .80, M, g, k=0), glazed(W2, 3.75, 5.45, .70, .80, M, g, k=1)]
    facade(W2, w2, H2, op, M['rose'], g, base=.55)
    facade(W2, w2, .55, [o for o in op if o['v0'] < .1], M['rose_low'], g, plain=True)
    W2.box((0, w2), (.53, .60), (-.02, .035), M['stone'], g, bevel=.008)
    W2.box((0, w2), (2.98, 3.10), (-.02, .05), M['stone'], g, bevel=.012)
    cornice(W2, 0, w2, 6.52, M['stone'], g); coppi(W2, -.1, w2 + .2, 6.8, .52, M['roof'], g)
    lantern(W2, 2.62, 2.15, M, g, .42)
    for u, k, tl in ((.42, 0, .02), (2.42, 1, -.03), (4.82, 2, .02)):
        picture(W2, u, .98, .42, .58, M[f'i_poster{k}'], g, .012, tilt=tl)
    for u, z, ww in ((1.35, .95, 1.0), (1.35, 3.5, .95), (3.75, 3.5, .95)):
        W2.box((u - ww / 2, u + ww / 2), (z - .02, z + .13), (.06, .26), M['terra'], g, bevel=.012)
        for k in range(5):
            F.card(W2.p(u + (k - 2) * ww * .21, z + .24 + r.uniform(-.02, .04), .20), Vector((r.normal(0, .3), -1, .45)), .36, 'geranium' if z < 3.4 or u < 2 else 'boug_a', ref=W2.p(u, z, 0), sway=.25)
    for x, y, rr, h, kind in ((8.95, yb - .38, .22, .34, 'bush'), (14.62, yb - .40, .27, .42, 'olive'), (17.25, yb - .42, .24, .36, 'white'), (19.45, yb - .42, .24, .36, 'geranium')):
        tubpot(x, y, rr, h, M, g); ccyl((x, y), rr + .04)
        if kind == 'olive':
            F.bush((x, y, h + .42), (.40, .40, .50), ['olive_a'], 22, .52, core=.55)
        elif kind == 'white':
            F.bush((x, y, h + .20), (.32, .32, .27), ['white_a', 'white_b'], 14, .42)
        elif kind == 'geranium':
            F.bush((x, y, h + .16), (.30, .30, .24), ['geranium'], 12, .42)
        else:
            F.bush((x, y, h + .22), (.30, .30, .32), ['bush_a', 'bush_b'], 18, .42)
    cbox((8.3, yb - .02), (8.36 + w + w2, 8)); cbox((8.36 + w + 3.05, yb - .60), (8.36 + w + 4.45, yb), low=True)
    # 東の側壁（小広場から見える）
    xe = 8.36 + w + w2
    We = Wall((xe, yb, 0), (1, 0, 0))
    facade(We, 6.6, H2, [glazed(We, 1.7, .95, .84, 1.25, M, g, k=1), glazed(We, 4.6, .95, .84, 1.25, M, g, k=0, shutters='closed'), glazed(We, 1.7, 3.5, .84, 1.35, M, g, k=2),
                         glazed(We, 4.6, 3.5, .84, 1.35, M, g, k=0, shutters='half')], M['rose'], g, base=.55)
    facade(We, 6.6, .55, [], M['rose_low'], g)
    We.box((0, 6.6), (.53, .60), (-.02, .035), M['stone'], g, bevel=.008)
    cornice(We, 0, 6.6, 6.52, M['stone'], g); coppi(We, -.1, 6.8, 6.8, .52, M['roof'], g)
    picture(We, 3.1, 1.80, .56, .32, M['i_via1'], g, .024)
    mesh('roofB', [(8.36 + w, yb - .5, 6.8), (xe + .5, yb - .5, 6.8), (xe + .5, yb + 6.9, 6.8), (8.36 + w, yb + 6.9, 8.6)], [(0, 1, 2, 3)], M['roof'], g)
    # 洗濯物と旗
    def rope(a, b, sag, items):
        a, b = np.array(a, float), np.array(b, float)
        f = lambda t: a + (b - a) * t + np.array([0, 0, -4 * sag * t * (1 - t)])  # noqa: E731
        C.string([f(t) for t in np.linspace(0, 1, 13)])
        for t, ww, hh, col in items:
            C.sheet(f(t - ww / 2 / np.linalg.norm(b - a)), f(t + ww / 2 / np.linalg.norm(b - a)), hh, col)
    rope((8.36 + w + .35, yb - .50, 3.36), (8.36 + w + w2 - .35, yb - .50, 3.40), .10,
         [(.10, .40, .50, '#FBF3E4'), (.21, .30, .40, '#8FB7CE'), (.335, .46, .54, '#F2C9A6'), (.60, .44, .50, '#FBF3E4'), (.72, .30, .36, '#D86A58'), (.86, .42, .52, '#CFE0D2')])
    for u in (.35, w2 - .35):
        W2.box((u - .012, u + .012), (3.36, 3.39), (0, .52), M['iron'], g)
    def line(a, b, sag, n, start=0):
        a, b = np.array(a, float), np.array(b, float)
        P = [a + (b - a) * t + np.array([0, 0, -4 * sag * t * (1 - t)]) for t in np.linspace(0, 1, n * 2 + 1)]
        C.string(P)
        for i in range(n):
            C.pennant(P[2 * i], P[2 * i + 2], .33, ['#3E9457', '#FBF6EA', '#D3453B'][(i + start) % 3])
    line((8.36 + .4, yb - .05, 5.2), (8.36 + w - .3, yb - .9, 5.35), .5, 14)
    line((8.36 + w - .3, yb - .05, 5.0), (xe - .1, yb - 1.0, 5.2), .45, 11, 1)
    line((xe + .06, yb + 1.0, 5.3), (30.8, 5.3, 4.4), .8, 24, 2)
    # ---- 小広場
    px, py = 24.6, 2.3
    nasone((px, py), M, g)
    point('nasone', px, py)
    # 北: 遺跡を見晴らす低い手すり。まん中は開いていて、凱旋門の道へ出られる
    yn = 6.6
    pd = (xe + .45, 24.4, 28.2, 31.6)
    for i, (a, b) in enumerate(zip(pd[:-1], pd[1:])):
        if i != 1:
            balustrade((a + .24, yn), (b - .24, yn), 0, M['stone'], g, int(round((b - a - .48) / .34)), seg=8)
    for i, x in enumerate(pd):
        pedestal(x, yn, 0, M['stone'], g, .29, .86)
        if i in (1, 2):
            lathe(URN, (x, yn, .86), M['stone'], g, 18)
            F.bush((x, yn, 1.50), (.40, .38, .28), ['geranium', 'white_a', 'geranium'], 20, .44, core=.6)
    cbox((xe - .1, yn - .2), (pd[1] + .29, yn + .4)); cbox((pd[2] - .29, yn - .2), (32.3, yn + .4))
    # 東: 駅への門と壁
    We2 = Wall((31.8, yn + .3, 0), (-1, 0, 0))  # u = 南へ
    V = lambda y: yn + .3 - y  # noqa: E731
    gt = dict(u0=V(-.6), u1=V(-2.8), v0=0, v1=2.7, arch=.95, depth=.5)
    facade(We2, V(-7), 3.5, [gt], M['cream'], g, reveal=M['stone'], base=0)
    We2.box((0, V(-7)), (3.5, 3.62), (-.5, .08), M['stone'], g, bevel=.015)
    coppi(We2, 0, V(-7), 3.64, .18, M['roof'], g, pitch=.19, length=.36, slope=.55, rows=1)
    mesh('beyond', [We2.p(gt['u0'] - .5, 0, -3), We2.p(gt['u1'] + .5, 0, -3), We2.p(gt['u1'] + .5, 3, -3), We2.p(gt['u0'] - .5, 3, -3)], [(0, 1, 2, 3)], M['ochre_low'], g)
    We2.box((V(-1.7) - .75, V(-1.7) + .75), (2.86, 3.24), (0, .07), M['wood_d'], g, bevel=.012)
    picture(We2, V(-1.7), 2.89, 1.36, .32, M['i_stazione'], g, .074)
    lantern(We2, V(.1), 2.05, M, g); lantern(We2, V(-3.5), 2.05, M, g)
    cbox((31.7, -.6), (32.4, 7)); cbox((31.7, -7), (32.4, -2.8))
    point('station', 31.4, -1.7)
    for y, k in ((2.0, 0), (3.6, 2)):
        picture(We2, V(y), 1.0, .46, .63, M[f'i_poster{k}'], g, .012, tilt=.02 * (k - 1))
    # かさ松と長いす
    tx, ty = 28.6, 4.2
    lathe([(.95, 0), (.95, .30), (.88, .36), (.74, .36), (.74, .28), (0, .30)], (tx, ty, 0), M['stone'], g, 22)
    mesh('soilp', [(tx + .74 * math.cos(a), ty + .74 * math.sin(a), .30) for a in np.linspace(0, 2 * math.pi, 16, endpoint=False)], [tuple(range(16))], M['soil'], g)
    tube([(tx, ty, .2), (tx + .06, ty, 1.4), (tx - .10, ty + .04, 2.9), (tx + .06, ty, 4.1)], .19, M['wood_d'], g, 9, taper=(1.2, .7))
    for a in (.3, 1.6, 2.9, 4.2, 5.4):
        tube([(tx + .02, ty, 3.75), (tx + math.cos(a) * .7, ty + math.sin(a) * .7, 4.45), (tx + math.cos(a) * 1.6, ty + math.sin(a) * 1.6, 4.95)], .075, M['wood_d'], g, 6, taper=(1, .4))
    F.crown((tx, ty, 5.15), (2.7, 2.6, .80), ['bush_a', 'bush_b', 'olive_a'], 200, 1.05, seed=8, core=.70, tint=(.80, .92, .78), lobes=9)
    F.tuft((tx, ty, .30), .55, .35, 'grass', 9); ccyl((tx, ty), 1.0)
    for x, y, a in ((29.9, 5.75, 0), (30.7, 2.9, math.pi / 2)):
        c, s = math.cos(a), math.sin(a)
        box((x - .8, y - .2, .30), (x + .8, y + .2, .37), M['stone'], g, bevel=.02, rz=a)
        for k in (-.55, .55):
            box((x + c * k - .09, y + s * k - .16, 0), (x + c * k + .09, y + s * k + .16, .30), M['stone_d'], g, bevel=.014, rz=a)
        hx, hy = (.82, .22) if a == 0 else (.22, .82)
        cbox((x - hx, y - hy), (x + hx, y + hy))
    # 南側の縁石と見えない柵がわりの低い鉢
    for x in np.arange(9.6, 31.5, 3.1):
        lathe([(0, 0), (.13, 0), (.13, .05), (.10, .09), (.09, .30), (.12, .34), (.10, .40), (0, .43)], (x, -5.15, 0), M['stone_d'], g, 10)
        ccyl((x, -5.15), .16)
    for a, b in zip(np.arange(9.6, 31.0, 3.1)[:-1], np.arange(9.6, 31.0, 3.1)[1:]):
        P = [(a + (b - a) * t, -5.15, .33 - .5 * t * (1 - t)) for t in np.linspace(0, 1, 8)]
        tube(P, .014, M['iron'], g, 4)
    cbox((8.3, -5.6), (32.3, -5.05))


def chair(p, a, M, g):
    x, y = p
    c, s = math.cos(a), math.sin(a)
    T = lambda u, v: (x + u * c - v * s, y + u * s + v * c)  # noqa: E731
    lathe([(0, .30), (.17, .30), (.18, .315), (.17, .335), (0, .34)], (x, y, 0), M['wood'], g, 14)
    for u, v in ((-.12, -.12), (-.12, .12), (.13, -.13), (.13, .13)):
        q = T(u, v)
        tube([(q[0], q[1], 0), (*T(u * .85, v * .85), .30)], .013, M['iron'], g, 5)
    pts = [(*T(.15, -.14), .30), (*T(.21, -.15), .58), (*T(.235, -.08), .70), (*T(.24, 0), .73), (*T(.235, .08), .70), (*T(.21, .15), .58), (*T(.15, .14), .30)]
    tube(pts, .013, M['iron'], g, 5)
    tube([(*T(.21, -.14), .54), (*T(.235, 0), .56), (*T(.21, .14), .54)], .012, M['iron'], g, 5)


def nasone(p, M, g):
    """ローマの水飲み場。鋳鉄の円柱と、鼻のような蛇口。"""
    x, y = p
    lathe([(0, 0), (.62, 0), (.62, .06), (.55, .10), (0, .10)], (x, y, 0), M['stone_d'], g, 22)
    lathe([(0, .10), (.24, .10), (.24, .16), (.21, .19), (.195, .24), (.185, .86), (.205, .89), (.205, .93), (.185, .96), (.17, 1.00), (.12, 1.09), (.05, 1.14), (.035, 1.19), (0, 1.20)],
          (x, y, 0), M['iron'], g, 20)
    for z in (.32, .78):
        lathe([(.198, z), (.206, z + .012), (.198, z + .024)], (x, y, 0), M['iron'], g, 20)
    tube([(x, y - .17, .74), (x, y - .27, .755), (x, y - .34, .73), (x, y - .375, .66)], .030, M['brass'], g, 9)
    lathe([(0, 0), (.115, 0), (.115, .025), (.09, .025), (.08, .010), (0, .008)], (x, y - .375, .10), M['iron'], g, 16)
    ccyl(p, .52)


# ================================================================ 組み立て
_mods = {}


def module(name):
    """場所を作る関数と、確認用のカメラを持つもの。庭と路地はこのファイル、ローマのほかの場所は areas/、ほかの街は cities/<街>/ にある"""
    if name in HOME:
        return sys.modules[__name__]
    if plan.ROME:
        return importlib.import_module('areas.' + name)
    if name not in _mods:
        _mods[name] = plan.load(name)
    return _mods[name]


def build(names):
    """names の場所を作る。戻り値は 材質, {場所: 葉}, {場所: 布}"""
    bl.reset()
    COLLIDERS.clear(); POINTS.clear()
    M = mats()
    import kit
    kit.mats(M); kit.reset()
    F, C = {}, {}
    for name in names:
        _area[0] = name
        COLLIDERS[name], POINTS[name] = [], {}
        F[name], C[name] = Foliage(plan.AREAS[name]['light']), Cloth(plan.AREAS[name]['light'])
        m = module(name)
        (getattr(m, name) if name in HOME else m.build)(M, F[name], C[name])
        for g in (name, name + '_water'):
            bl.settle(g)
    return M, F, C


def around(name):
    """その場所と、影を落とし合う隣。SOLO=1 なら隣は庭と路地だけ（隣が作りかけのとき用）"""
    return [name] + [n for n in plan.AREAS[name]['near'] if has(n) and (n in HOME or not os.environ.get('SOLO'))]


def has(name):
    return name in HOME or os.path.exists(os.path.join(os.path.join(HERE, 'areas') if plan.ROME else plan.CITY_DIR, name + '.py'))


def objects(names):
    """形のもと。水のように、別の材質で描くものは <場所>_water に分けてある"""
    return [o for n in names for g in (n, n + '_water') for o in bl.GROUPS.get(g, [])]


def world_light(sc, light='day', sun=True):
    L_ = plan.LIGHTS[light]
    w = bpy.data.worlds.new('sky'); sc.world = w; w.use_nodes = True
    t = w.node_tree
    bg = t.nodes['Background']
    tc = t.nodes.new('ShaderNodeTexCoord'); sp = t.nodes.new('ShaderNodeSeparateXYZ'); mr = t.nodes.new('ShaderNodeMapRange')
    mr.inputs[1].default_value, mr.inputs[2].default_value = -0.02, 0.62
    mx = t.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'
    mx.inputs[6].default_value = (*L_['hor'], 1); mx.inputs[7].default_value = (*L_['top'], 1)
    t.links.new(tc.outputs['Generated'], sp.inputs[0]); t.links.new(sp.outputs[2], mr.inputs[0]); t.links.new(mr.outputs[0], mx.inputs[0]); t.links.new(mx.outputs[2], bg.inputs[0])
    bg.inputs[1].default_value = L_['sky']
    if sun:
        L = bpy.data.lights.new('sun', 'SUN'); L.energy = L_['power']; L.color = L_['color']; L.angle = math.radians(1.6)
        o = bpy.data.objects.new('sun', L); o.rotation_euler = Vector(plan.sun(light)).to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(o)
    if sun and light == 'day' and plan.ROME:
        # ぶどう棚の下は隣家の影になるので、葉ごしの木もれ日を足す
        L = bpy.data.lights.new('leak', 'SPOT'); L.energy = 5200; L.color = L_['color']; L.spot_size = math.radians(38); L.spot_blend = .35; L.shadow_soft_size = .10
        o = bpy.data.objects.new('leak', L); p = Vector((7.2, -1.5, 7.6)); o.location = p; o.rotation_euler = (p - Vector((5.4, 4.6, .4))).to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(o)


FLOOR_STAND_IN = dict(grass=('#7C9B42', '#6A8A38', 3), cobble=('#8D8078', '#746A66', 5), travertine=('#E4D6BA', '#D3C19E', 1.2), cotto=('#C98A64', '#B4734E', 1.6))


def grounds(M, names, paint=False):
    """床。焼き込みでは光だけを別の絵にするので、ここでは色だけを合わせる。paint なら確認用に本物の絵を貼る。
    床の光は高さ .002 の板で受ける（bake.floor_light）。床がその板に届くと、そこが真っ黒になるので、必ず 0 より下に置く。"""
    for n in names:
        for k, f in enumerate(plan.AREAS[n]['floors']):
            file, z = os.path.join(TEX, f['tex'] + '.jpg'), min(-.010 + .003 * k, -.001)
            if f.get('fit') or (paint and os.path.exists(file)):
                m = material('fl_' + f['tex'], '#ffffff', image=bpy.data.images.load(file, check_existing=True), stain=0, grain=0)
            else:
                a, b, c = {**FLOOR_STAND_IN, **plan.FLOORS}[f['tex']]
                m = material('fs_' + f['tex'], a, b, c, stain=.3, grain=.2)
            if 'disc' in f:
                cx, cy, r = f['disc']
                P = [(cx + math.cos(2 * math.pi * i / 64) * r, cy + math.sin(2 * math.pi * i / 64) * r) for i in range(64)]
            else:
                x0, x1, y0, y1 = f['rect']
                P = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
            t = f.get('tile', 1)
            uv = UVQ if f.get('fit') else [(x / t, y / t) for x, y in P]
            mesh('floor_' + n, [(x, y, 0 if f.get('fit') else z) for x, y in P], [tuple(range(len(P)))], m, 'floor', uvs=uv)


CAMS = {  # 名前: (目, 注視点, 画角(縦), 縦長か)
    'g_center': ((-1, -7.6, 3.3), (-1, 1.0, 1.1), 54, 1),
    'g_west': ((-2.2, -5.6, 3.3), (-6.4, 2.4, 1.6), 54, 1),
    'g_tree': ((-2.6, -1.8, 3.2), (-4.6, 6.2, 1.7), 54, 1),
    'g_east': ((2.4, -4.6, 3.3), (6.0, 3.4, 1.3), 54, 1),
    'g_gate': ((3.2, -7.2, 3.2), (7.2, -.6, 1.2), 54, 1),
    'match': ((5.40, 2.05, 2.30), (5.40, 4.95, .72), 50, 1),
    'lift': ((-3.4, -3.6, 2.3), (.4, 4.4, 1.0), 54, 1),
    'wide': ((0, -13, 6.5), (0, 3, 1.2), 44, 0),
    'a_bar': ((11.4, -8.6, 3.2), (11.4, 0, 1.4), 54, 1),
    'a_rose': ((17.4, -8.6, 3.2), (17.6, 0, 1.6), 54, 1),
    'a_piazza': ((25, -4.2, 3.2), (25, 4.4, 1.3), 54, 1),
    'a_station': ((26.5, -8.2, 3.2), (30.2, -1, 1.4), 54, 1),
    'a_wide': ((20, -17, 7), (20, 1, 1.5), 44, 0),
}


def grade(x):
    """焼き込みと実行時で共通の色調。x はリニア。"""
    x = np.maximum(x, 0) * 0.92
    x = x * (1 + x / 6.0) / (1 + x)  # ゆるい肩
    x = np.clip(x * 1.62, 0, 1)
    l = (x * np.array([.2126, .7152, .0722])).sum(-1, keepdims=True)
    x = np.clip(l + (x - l) * 1.16, 0, 1)
    return np.where(x <= .0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-6), 1 / 2.4) - .055)


def shot(cam):
    """確認用のカメラ → (場所, 目, 注視点, 画角, 縦長か, フランクの立ち位置)"""
    if cam.startswith('walk:'):
        _, zid, x, y = cam.split(':')
        x, y = float(x), float(y)
        e, a = plan.follow(zid, x, y)
        return plan.zone(zid)['area'], e, a, plan.FOV, 1, (x, y)
    if cam.startswith('at:'):                # at:<場所>:目の x:y:z:注視点の x:y:z:画角。気になる所へ、じかに寄る
        _, n, *q = cam.split(':'); q = [float(v) for v in q]
        return n, tuple(q[:3]), tuple(q[3:6]), q[6], 1, None
    for n in plan.AREAS:
        if has(n):
            q = getattr(module(n), 'CAMS', {}).get(cam)
            if q:
                return ('garden' if n in HOME and not cam.startswith('a_') else 'alley' if n in HOME else n), *q, None
    raise SystemExit(f'カメラ {cam} がありません')


def stand_in(p, g='look'):
    """大きさの目安に立たせる、フランクのかわり（高さ1m）"""
    m = material('frank_o', '#E8914A', stain=0, grain=0); w = material('frank_w', '#FBF3E6', stain=0, grain=0)
    x, y = p
    sphere((x, y, .30), .22, w, g, 16, 10, (1, .85, 1.3)); sphere((x, y + .06, .34), .23, m, g, 16, 10, (1, .85, 1.25)); sphere((x, y, .74), .22, m, g, 16, 10, (1.05, .95, .95))
    sphere((x, y - .17, .68), .11, w, g, 12, 8, (1, 1, .8))
    for k in (-1, 1):
        lathe([(.075, 0), (.045, .13), (0, .20)], (x + k * .13, y, .86), m, g, 6)


def look(cams, w=390, h=844, spp=24, tag=''):
    """焼き込む前の見え方。場所ごとに、隣まで含めて作り直す"""
    todo = {}
    for c in cams:
        q = shot(c)
        todo.setdefault(q[0], []).append((c, q))
    for area, L in todo.items():
        _look(area, L, w, h, spp, tag)


def props(area, M):
    """確認のためだけに、ゲームの側で描く床の大きな盤と駒を仮に置く"""
    import kit
    for v in plan.VENUES.values():
        if v['area'] != area or v['kind'] != 'floor':
            continue
        (cx, cy), s_ = v['at'], v['sq']
        V, Fc, I = [], [], []
        for r in range(8):
            for c in range(8):
                x, y, k = cx + (c - 4) * s_, cy + (r - 4) * s_, len(V)
                V += [(x, y, .012), (x + s_, y, .012), (x + s_, y + s_, .012), (x, y + s_, .012)]; Fc.append((k, k + 1, k + 2, k + 3)); I.append((c + r) % 2)
        mesh('board', V, Fc, [M['basalt'], M['marble']], 'look', mat_ids=I)
        k = s_ * 4.5
        mesh('frame', [(cx - k, cy - k, .008), (cx + k, cy - k, .008), (cx + k, cy + k, .008), (cx - k, cy + k, .008)], [(0, 1, 2, 3)], material('look_frame', '#8A4A34', '#763C28', 1.4), 'look')
        for t, q, m in (('k', 'g1', 'marble'), ('q', 'g3', 'marble'), ('b', 'c3', 'marble'), ('p', 'f2', 'marble'), ('p', 'g2', 'marble'), ('p', 'h2', 'marble'), ('k', 'g8', 'basalt'), ('r', 'f8', 'basalt'), ('p', 'f7', 'basalt'), ('p', 'g7', 'basalt'), ('p', 'h7', 'basalt')):
            kit.piece(t, (cx + (ord(q[0]) - 97 - 3.5) * s_, cy + (int(q[1]) - 4.5) * s_, .012), s_ * dict(k=1.12, q=1.05, r=.80, b=.92, n=.88, p=.70)[t], M, 'look', m)
        bl.settle('look')


def backdrop(eye, at, fov, w, h, pano):
    """遠景の絵を、カメラの向きに合わせて切り出す（色調はもう付いている）"""
    from PIL import Image
    p = os.path.join(TEX, f"pano_{plan.pano(pano['tex'])}_far.jpg")
    if not os.path.exists(p):
        return None
    a = np.asarray(Image.open(p).convert('RGB'), np.float32) / 255
    e, f = np.array(eye, float), np.array(at, float) - np.array(eye, float)
    f /= np.linalg.norm(f); r = np.cross(f, [0, 0, 1]); r /= np.linalg.norm(r); u = np.cross(r, f)
    t = math.tan(math.radians(fov) / 2)
    X, Y = np.meshgrid((np.arange(w) + .5) / w * 2 - 1, 1 - (np.arange(h) + .5) / h * 2)
    d = f + X[..., None] * t * w / h * r + Y[..., None] * t * u
    d /= np.linalg.norm(d, axis=-1, keepdims=True)
    d = d + (e - np.array(pano['at'], float)) / pano['far']   # 歩いた分のずれ
    lon, lat = np.degrees(np.arctan2(d[..., 0], d[..., 1])), np.degrees(np.arctan2(d[..., 2], np.hypot(d[..., 0], d[..., 1])))
    i = np.clip((lon + 84) / 168 * a.shape[1], 0, a.shape[1] - 1).astype(int); j = np.clip((34 - lat) / 52 * a.shape[0], 0, a.shape[0] - 1).astype(int)
    return a[j, i]


def _look(area, shots, w, h, spp, tag):
    from PIL import Image
    names = around(area)
    M, F, C = build(names)
    grounds(M, names, paint=True)
    sc = bpy.context.scene
    light = plan.AREAS[area]['light']
    world_light(sc, light)
    static = objects(names)
    for n in names:
        if F[n].cards:
            F[n].light(static, plan.sun(light))
            F[n].to_blender(os.path.join(HERE, 'src', 'foliage.png'), 'fol_' + n)
        if C[n].P:
            C[n].to_blender('cloth_' + n)
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = spp; sc.cycles.use_denoising = False
    if os.environ.get('THREADS'):
        sc.render.threads_mode = 'FIXED'; sc.render.threads = int(os.environ['THREADS'])
    sc.cycles.max_bounces = 4; sc.cycles.diffuse_bounces = 2; sc.cycles.transparent_max_bounces = 12; sc.cycles.caustics_reflective = False
    sc.view_settings.view_transform = 'Raw'; sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '32'
    cd = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cd); sc.collection.objects.link(co); sc.camera = co
    cd.sensor_fit = 'VERTICAL'; cd.clip_end = 2000
    for cam, (_, eye, at, fov, port, who) in shots:
        for o in bl.GROUPS.pop('look', []):
            bpy.data.objects.remove(o)
        if who:
            stand_in(who)
        for n in names:
            props(n, M)
        co.location = eye
        co.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
        cd.angle = math.radians(fov)
        sc.render.resolution_x, sc.render.resolution_y = (w, h) if port else (int(h * 1.5), int(h * .84))
        out = os.path.join(plan.CACHE, f"look_{cam.replace(':', '_')}{tag}")
        sc.render.filepath = out + '.exr'
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(out + '.exr'); im.colorspace_settings.name = 'Non-Color'
        a = np.empty(len(im.pixels), np.float32); im.pixels.foreach_get(a)
        a = a.reshape(im.size[1], im.size[0], 4)[::-1]
        al = np.clip(a[..., 3:4], 0, 1)
        o = np.clip(grade(np.where(al > .003, a[..., :3] / np.maximum(al, .003), 0)), 0, 1)
        b = backdrop(eye, at, fov, im.size[0], im.size[1], plan.AREAS[area]['pano'])
        o = o * al + (b if b is not None else np.array([.80, .86, .93])) * (1 - al)
        Image.fromarray((o * 255 + .5).astype(np.uint8)).save(out + '.png')
        bpy.data.images.remove(im); os.remove(out + '.exr')
        print('look', out + '.png', flush=True)


def stats():
    n = {}
    for g, obs in bl.GROUPS.items():
        n[g] = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs)
    return n


if __name__ == '__main__':
    sys.modules['rome'] = sys.modules[__name__]  # areas/ や foliage から見えるのも、このひとつだけにする
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'stats'
    if cmd == 'look':
        a = sys.argv[2].split(',')
        look(a, *(int(v) for v in sys.argv[3:6]))
    else:
        M, F, C = build([n for n in plan.AREAS if has(n)])
        print('tris', stats(), 'cards', {k: len(v.cards) for k, v in F.items()})
