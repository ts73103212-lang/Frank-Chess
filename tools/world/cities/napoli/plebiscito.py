"""馬の広場。まるい柱の列が腕をひろげ、まん中に丸屋根の教会、その手前に青銅の馬が2頭。石だたみの上でリフティング。"""
import math
import os
import bpy
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade
from mathutils import Matrix, Vector

K = plan.load('comune')
P = plan.load('plan')
G = 'plebiscito'
C0, R0 = (0.0, 35.0), 14.5                          # 柱の列の円
YC = 45.0                                          # 教会の柱の前
CAMS = {'p_wide': ((0, 14, 6.0), (0, 40, 4.4), 56, 0)}


def polo(r, a, s=1):
    q = math.radians(a)
    return s * r * math.cos(q) + C0[0], C0[1] + r * math.sin(q)


def arco_giro(M, r0, r1, z0, z1, s, a0, a1, mat, n=14, faces='ito'):
    """円にそったはり。i=内側の面、t=上、b=下"""
    v, f = [], []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        for r, z in ((r0, z0), (r0, z1), (r1, z1), (r1, z0)):
            v.append((*polo(r, a, s), z))
    for i in range(n):
        k, m = i * 4, i * 4 + 4
        for c, q in (('i', (k, m, m + 1, k + 1)), ('t', (k + 1, m + 1, m + 2, k + 2)), ('b', (k + 3, m + 3, m, k))):
            if c in faces:
                f.append(q if s < 0 else q[::-1])
    mesh('giro', v, f, M[mat], G)


def colonna(M, x, y, h, r, mat='crema_p', seg=10, z=0.0):
    lathe([(r * 1.35, 0), (r * 1.38, .12), (r * 1.15, .20), (r, .28), (r * .98, h * .4), (r * .84, h - .34), (r * .95, h - .30), (r * .92, h - .24), (r * 1.25, h - .10)], (x, y, z), M[mat], G, seg)
    box((x - r * 1.3, y - r * 1.3, z + h - .10), (x + r * 1.3, y + r * 1.3, z + h), M[mat], G)


def portici(M, F):
    """左右の、半円の柱の列"""
    h = 4.7
    for s in (-1, 1):
        a0, a1 = 6, 64
        arco_giro(M, R0 + 2.7, R0 + 2.8, 0, h, s, a0, a1, 'rosa_n', faces='i')               # 奥の壁
        arco_giro(M, R0 + 2.66, R0 + 2.7, 0, .8, s, a0, a1, 'zoc', faces='it')
        arco_giro(M, R0 - .45, R0 + 2.8, h, h + .02, s, a0, a1, 'crema_n', faces='b')
        arco_giro(M, R0 - .45, R0 + 2.8, h, h + .85, s, a0, a1, 'crema_p', faces='it')
        arco_giro(M, R0 - .70, R0 - .45, h + .85, h + 1.05, s, a0, a1, 'chianca', faces='itb')
        arco_giro(M, R0 - .45, R0 + 2.8, h + 1.05, h + 1.06, s, a0, a1, 'chianca', faces='t')
        arco_giro(M, R0 - .62, R0 - .25, 0, .16, s, a0, a1, 'piperno', faces='it')
        for a, e in ((a0, 1), (a1, -1)):                   # はしを、厚い壁でとじる
            q = [polo(r_, a, s) for r_ in (R0 + .75, R0 + 2.8)]; e_ = [polo(r_, a + e * 1.2, s) for r_ in (R0 + .75, R0 + 2.8)]
            v = [(*p, z) for z in (0, h + 1.05) for p in (q[0], q[1], e_[1], e_[0])]
            f = [(0, 1, 5, 4), (3, 7, 6, 2), (0, 4, 7, 3), (1, 2, 6, 5)]
            mesh('testa', v, f if s * e > 0 else [t[::-1] for t in f], M['crema_p'], G)
            for r_, z0, z1, mm in ((R0 - .45, h, h + .85, 'crema_p'), (R0 - .70, h + .85, h + 1.05, 'chianca')):
                p, t = polo(r_, a, s), polo(R0 + 2.8, a, s)
                w = [(*p, z0), (*t, z0), (*t, z1), (*p, z1)]
                mesh('testa2', w, [(0, 1, 2, 3) if s * e > 0 else (3, 2, 1, 0)], M[mm], G)
        n = 9
        for i in range(n):
            a = a0 + 2 + (a1 - a0 - 4) * i / (n - 1)
            x, y = polo(R0, a, s)
            colonna(M, x, y, h, .33)
            if i < n - 1:                                      # 奥の壁の、店の戸
                b = a + (a1 - a0 - 4) / (n - 1) / 2
                q = polo(R0 + 2.69, b, s); nn = (C0[0] - q[0], C0[1] - q[1]); L = math.hypot(*nn)
                W = Wall((*q, 0), (nn[0] / L, nn[1] / L, 0))
                W.quad((-.62, .62), (0, 2.5), .02, M['door' if i % 2 else 'door2'], G)
                W.box((-.76, .76), (2.5, 2.66), (0, .10), M['piperno'], G)
                W.quad((-.5, .5), (2.95, 3.8), .02, M[f'glass{i % 3}'], G)
        # 屋根の上にも、チェスの駒の飾り
        for k, a in (('b', 20), ('r', 35), ('b', 50)):
            x, y = polo(R0 - .2, a, s)
            kit.piece(k, (x, y, h + 1.05), 1.0, M, G, 'crema_p', tris=160)


def chiesa(M):
    w, hc = 6.3, 6.0
    for i in range(4):
        K.slab((-w - .7 + .0, YC - 1.7 + i * .36, -.05), (w + .7, YC + .2 if i == 3 else YC - 1.7 + (i + 1) * .36 + .02, .13 * (i + 1)), M['chianca'], .02)
    z = .52
    box((-w - .3, YC + .2, z - .1), (w + .3, YC + 2.4, z), M['chianca'], G, skip='-z')
    for i in range(6):
        colonna(M, -5.35 + i * 2.14, YC + .25, hc, .43, seg=14, z=z)
    B = Wall((-w, YC + 2.4, 0), (0, -1, 0))                                                     # 柱の奥の壁
    d = [dict(u0=w - 1.0, u1=w + 1.0, v0=z, v1=z + 4.2, depth=.4), dict(u0=1.5, u1=2.8, v0=z, v1=z + 3.0, depth=.4), dict(u0=2 * w - 2.8, u1=2 * w - 1.5, v0=z, v1=z + 3.0, depth=.4)]
    facade(B, 2 * w, z + hc, d, M['crema_p'], G, base=z)
    for q in d:
        B.quad((q['u0'], q['u1']), (q['v0'], q['v1']), -.38, M['verde'], G)
    for s in (-1, 1):                                                                           # 両わきの柱の壁
        x0, x1 = sorted((s * (w - .15), s * (w + .75)))
        box((x0, YC - .25, 0), (x1, YC + 4.5, z + hc), M['crema_p'], G, skip='-z')
    top = z + hc
    box((-w - .75, YC - .35, top), (w + .75, YC + 4.5, top + .85), M['crema_p'], G)
    box((-w - 1.0, YC - .6, top + .85), (w + 1.0, YC + 4.5, top + 1.05), M['chianca'], G, bevel=.03)
    t0, ap, W = top + 1.05, 2.05, w + 1.0                                                       # 三角の破風
    mesh('timpano', [(-W + .35, YC - .30, t0), (W - .35, YC - .30, t0), (0, YC - .30, t0 + ap - .1)], [(0, 1, 2)], M['crema_n'], G)
    for s in (-1, 1):
        a, b = Vector((s * W, 0, t0)), Vector((0, 0, t0 + ap))
        v = [(a.x, YC - .6, a.z), (b.x, YC - .6, b.z), (b.x, YC - .6, b.z + .30), (a.x, YC - .6, a.z + .24), (a.x, YC + 4.5, a.z), (b.x, YC + 4.5, b.z), (b.x, YC + 4.5, b.z + .30), (a.x, YC + 4.5, a.z + .24)]
        f = [(0, 1, 2, 3), (3, 2, 6, 7), (0, 4, 5, 1)]
        mesh('spiovente', v, f if s < 0 else [q[::-1] for q in f], M['chianca'], G)
    o = kit.piece('n', (0, YC - .45, t0 + .10), 1.25, M, G, 'crema_p', tris=300)               # 破風のまん中に、騎士の駒
    kit.piece('k', (0, YC - .2, t0 + ap + .2), 1.5, M, G, 'crema_p', tris=260)
    for s in (-1, 1):
        kit.piece('q', (s * (W - .5), YC - .2, t0 + .2), 1.3, M, G, 'crema_p', tris=220)
    # 丸屋根。パンテオンのような、低くて大きい形
    cx, cy, r = 0, 55.0, 6.3
    lathe([(r + .5, 5.5), (r + .5, 8.0), (r + .7, 8.1), (r + .7, 8.35), (r + .1, 8.4), (r + .1, 11.4), (r + .45, 11.5), (r + .45, 11.85), (r, 11.9)], (cx, cy, 0), M['crema_p'], G, 28)
    prof = [(r * math.cos(t), 11.9 + 5.4 * math.sin(t)) for t in np.linspace(0, 1.36, 9)]
    lathe(prof, (cx, cy, 0), M['piombo'], G, 28)
    for i in range(14):                                 # 南から見える側だけ、骨とまど
        a = math.pi + math.pi * (i + .5) / 14
        tube([(cx + math.cos(a) * (q + .04), cy + math.sin(a) * (q + .04), z_) for q, z_ in prof], .11, M['chianca'], G, 4)
        if i % 2 == 0:
            n = (math.cos(a), math.sin(a)); W_ = Wall((cx + n[0] * (r + .1), cy + n[1] * (r + .1), 0), (*n, 0))
            W_.quad((-.42, .42), (9.0, 10.8), .03, M['glass1'], G); W_.box((-.55, .55), (10.8, 10.95), (-.1, .12), M['chianca'], G)
    lathe([(1.45, 17.1), (1.45, 17.35), (1.05, 17.4), (1.05, 18.7), (1.35, 18.8), (1.30, 18.95), (.9, 19.5), (0, 19.9)], (cx, cy, 0), M['crema_p'], G, 14)
    for s in (-1, 1):
        x, y, q = s * 9.3, 52.5, 2.6
        lathe([(q + .25, 0), (q + .25, 7.8), (q + .45, 7.9), (q + .45, 8.1), (q, 8.15)] + [(q * math.cos(t), 8.15 + 2.3 * math.sin(t)) for t in np.linspace(.05, 1.4, 6)] + [(.35, 10.5), (.35, 11.1), (0, 11.5)], (x, y, 0), M['piombo'], G, 18)
    rome.cbox((-9, YC - 1.8), (9, YC + 5))
    rome.point('chiesa', 0, 40.6)


_cav = []


def cavallo_mesh():
    """歩く馬。球と管をかさねて、ひとつの なめらかな形にまとめる（高さ1が背、+x が前）"""
    if _cav:
        return _cav[0]
    g = '_cav'
    M0 = bl.material('na_cav', '#888888')
    S = lambda c, r, sc=(1, 1, 1): sphere(c, r, M0, g, 16, 12, sc)  # noqa: E731
    T = lambda pts, r, tp=None: tube(pts, r, M0, g, 10, taper=tp)  # noqa: E731
    S((-.34, 0, .84), .215, (1.12, .92, 1.02)); S((-.06, 0, .80), .20, (1.5, .95, 1.0)); S((.27, 0, .82), .205, (1.0, .88, 1.10))      # しり、胴、肩
    T([(.30, 0, .92), (.42, 0, 1.08), (.52, 0, 1.24), (.56, 0, 1.36)], .150, (1.15, .62))                                         # 首
    T([(.50, 0, 1.36), (.62, 0, 1.31), (.76, 0, 1.17), (.81, 0, 1.10)], .092, (1.05, .66)); S((.60, 0, 1.30), .098, (1.1, .74, 1.0))   # 頭
    S((.80, 0, 1.105), .062, (1, .86, .9))
    for s in (-1, 1):
        T([(.50, s * .05, 1.40), (.505, s * .065, 1.53)], .030, (1.1, .25))                                                       # 耳
    for x, y in ((0, 0),):
        T([(.50, 0, 1.44), (.40, 0, 1.36), (.32, 0, 1.22), (.22, 0, 1.06), (.14, 0, .99)], .050, (.8, .8))                      # たてがみ
    legs = (([(.30, .105, .78), (.36, .11, .56), (.50, .11, .44), (.46, .11, .25), (.43, .11, .16)], .072, True),
            ([(.28, -.105, .76), (.26, -.11, .46), (.255, -.11, .24), (.25, -.11, .06)], .072, False),
            ([(-.36, .11, .78), (-.36, .12, .56), (-.52, .12, .42), (-.50, .12, .20), (-.46, .12, .06)], .092, False),
            ([(-.34, -.11, .78), (-.24, -.12, .56), (-.32, -.12, .42), (-.24, -.12, .22), (-.18, -.12, .06)], .092, False))
    for pts, r, up in legs:
        T(pts, r, (1.25, .50)); a, b = Vector(pts[-2]), Vector(pts[-1]); d = (b - a).normalized()
        T([tuple(b - d * .01), tuple(b + d * .06)], .054, (.85, 1.15))
        S(pts[2], .046); S(pts[1], .085 if r > .08 else .066, (1, .8, 1.1))
    T([(-.52, 0, .95), (-.64, 0, .92), (-.70, 0, .74), (-.70, 0, .52), (-.66, 0, .36)], .058, (.8, .55))                             # 尾
    obs = bl.GROUPS.pop(g)
    dg = bpy.context.evaluated_depsgraph_get()
    V, Fc = [], []
    for o in obs:
        k = len(V); V += [tuple(o.matrix_world @ q.co) for q in o.data.vertices]; Fc += [tuple(k + i for i in p.vertices) for p in o.data.polygons]
        bpy.data.objects.remove(o)
    o = mesh('cav', V, Fc, M0, g)
    r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = .017
    s = o.modifiers.new('s', 'SMOOTH'); s.factor = .5; s.iterations = 5
    bl.apply_mods(o)
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, 1500 / max(1, 2 * len(o.data.polygons)))
    bl.apply_mods(o)
    out = ([tuple(q.co) for q in o.data.vertices], [tuple(p.vertices) for p in o.data.polygons])
    bl.GROUPS.pop(g); bpy.data.objects.remove(o)
    _cav.append(out)
    return out


def cavalli(M):
    """2頭の青銅の馬。まん中を通りぬけられるかは、目かくしの遊びで"""
    v, f = cavallo_mesh()
    for s in (-1, 1):
        x, y = s * 4.7, 37.6
        K.slab((x - 1.45, y - .95, -.02), (x + 1.45, y + .95, .22), M['piperno'], .04)
        box((x - 1.15, y - .68, .22), (x + 1.15, y + .68, 1.45), M['crema_p'], G, bevel=.03, skip='-z')
        K.slab((x - 1.30, y - .82, 1.45), (x + 1.30, y + .82, 1.64), M['chianca'], .04, under=True)
        o = mesh('cavallo', v, f, M['bronzo_n'], G, smooth=True)
        kit.place(o, (x, y, 1.62), math.radians(-90 + s * -38) if s > 0 else math.radians(-90 + 38), 1.55)
        W = Wall((x - 1.15, y - .68, 0), (0, -1, 0)); W.box((.3, 2.0), (.55, 1.15), (0, .03), M['bronzo_n'], G, bevel=.01)
        rome.cbox((x - 1.5, y - 1.0), (x + 1.5, y + 1.0))
        for q in (-1, 1):
            K.vaso.__globals__['R'].pot(M, x + q * 1.75, y - .85, 0, .2, .34, 'terra')
    rome.point('cavalli', 0, 36.0)


def bab(M, x, y, z, s=.075):
    """きのこの形の、シロップのしみたお菓子"""
    lathe([(s * .62, 0), (s * .70, s * 1.1), (s * 1.05, s * 1.25), (s * 1.12, s * 1.6), (s * .8, s * 2.1), (0, s * 2.3)], (x, y, z), M['sciroppo'], G, 8)


def caffe(M, F, C):
    """ババの屋台。車輪つきの台と、しまの屋根"""
    x0, x1, y0, y1 = 10.0, 12.5, 36.9, 37.9
    L = K.Lump()
    L.box((x0, y0, .30), (x1, y1, .98), M['azzurro']); L.box((x0 - .06, y0 - .08, .98), (x1 + .06, y1 + .05, 1.05), M['marble'])
    for u in (x0 + .12, x0 + .92, x0 + 1.72):
        L.box((u, y0 - .02, .42), (u + .66, y0, .86), M['white'])
    for x in (x0 + .05, x1 - .05):
        for y in (y0 + .02, y1 - .04):
            L.box((x - .03, y - .03, 1.05), (x + .03, y + .03, 2.45), M['white'])
    L.done('carretto')
    for x in (x0 + .45, x1 - .45):
        o = lathe([(.0, -.03), (.30, -.03), (.33, 0), (.30, .03), (0, .03)], (0, 0, 0), M['wood_d'], G, 14)
        o.matrix_world = Matrix.Translation((x, y0 - .05, .32)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    K.tenda(M, G, x0 - .25, x1 + .25, y0 - .55, y1 + .2, 2.30, 2.72, b='azzurro', n=9)
    W = Wall((x0, y0, 0), (0, -1, 0))
    rome.picture(W, 1.25, 2.02, 1.5, .34, K.insegna('BABA\'', '#FBF3DF', '#2F6F9C', 260, 60), G, .02, frame=M['azzurro'])
    for i in range(6):                                  # 皿の上のババ
        a = i * 1.047
        bab(M, x0 + .55 + math.cos(a) * .17, y0 + .28 + math.sin(a) * .15, 1.09)
    bab(M, x0 + .55, y0 + .28, 1.20, .085)
    lathe([(.30, 1.055), (.32, 1.085), (0, 1.08)], (x0 + .55, y0 + .28, 0), M['white'], G, 14)
    lathe([(.13, 0), (.15, .04), (.11, .10), (.13, .30), (.08, .38), (.03, .46), (0, .48)], (x0 + 1.95, y0 + .42, 1.05), M['brass'], G, 12)      # コーヒーのポット
    for i in range(3):
        lathe([(.03, 0), (.05, .06), (.042, .06), (0, .02)], (x0 + 1.25 + i * .16, y0 + .22, 1.05), M['white'], G, 8)
    rome.cbox((x0 - .1, y0 - .15), (x1 + .1, y1 + .2))
    rome.point('baba', (x0 + x1) / 2, y0 - .2)
    for x, y in ((9.2, 38.6),):
        K.vaso(M, F, x, y, ('orange_a', 'orange_b'), r=.34, h=.55, n=18, s=.6, up=.8, seed=4)
        tube([(x, y, .5), (x, y, 1.35)], .05, M['trunk'], G, 6)


def ovest(M, F, C):
    """西の、赤い宮殿の面"""
    x, y0, y1, h = -17.6, 27.5, 46.8, 9.6
    W = Wall((x, y0, 0), (1, 0, 0)); L = y1 - y0
    hole = []
    for i in range(8):
        u = 1.25 + i * 2.4
        hole.append(dict(u0=u - .75, u1=u + .75, v0=0, v1=3.1, arch=.7, depth=.4, sill=False)); W.quad((u - .75, u + .75), (0, 3.1), -.39, M['buio'], G)
        hole += K.piani(W, (u,), (4.3, 7.0), M, G, F, balc=((0, 0),) if i % 2 else (), seed=70 + i, w=.9)
    K.casa(M, G, (x, y0), (1, 0), L, h, hole, 'rosso_n')
    for i in range(9):
        u = .05 + i * 2.4
        W.box((u, min(L, u + .34)), (0, h - .35), (0, .10), M['piperno'], G)


def est(M, F, C):
    """東のはし。城の門の下の通りの口（西へ向く面だけ）"""
    A = P.ARCO
    x, h, n = A['x0'], A['h'], 36.6
    O = Wall((x, n, 0), (-1, 0, 0))
    L, q = n - A['ys'], n - A['yn'] + .05
    K.casa(M, G, (x, n), (-1, 0), q, h, [], 'tufo', zoc=0)
    B = Wall((x, A['yn'] - .05, 0), (-1, 0, 0))
    K.slab((x - .36, A['ys'], -.03), (x, A['yn'], .012), M['piperno'], .01)
    K.portico(M, G, O, q, L, A['z'], h, [K.finestra(B, u, 4.5, .8, 1.15, M, G, k=k, mat='verde') for k, u in ((1, 1.7), (2, 4.7))], jamb=q, mat='giallo_n')


def arredo(M, F, C):
    kit.chess_table(8.3, 33.4, M, G, top='chianca')
    for s in (-1, 1):
        for y in (36.3,):
            x = s * 9.6
            if s > 0 and y > 33:
                x = 7.6
            kit.street_lamp(x, y + (1.6 if s > 0 and y > 33 else 0), M, G, h=3.3)
    kit.bunting(C, (-9.6, 36.3, 3.2), (-6.0, 45, 5.4), sag=.6, n=18, start=1)
    kit.bunting(C, (7.6, 37.9, 3.2), (6.0, 45, 5.4), sag=.6, n=16, start=2)


def build(M, F, C):
    K.begin(M, G)
    M['crema_p'] = bl.material('na_pietra_c', '#EEE3CD', '#D9CBB0', 1.0, stain=.42, stain_scale=.24, grain=.05, bump=.2)
    portici(M, F); chiesa(M); cavalli(M); caffe(M, F, C); ovest(M, F, C); est(M, F, C); arredo(M, F, C)


def far(pan, M, layer):
    plan.load('orizzonte').giorno(pan, M)
