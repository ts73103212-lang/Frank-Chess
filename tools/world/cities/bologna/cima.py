"""高い塔のてっぺん。れんがの手すりのむこうに、赤い屋根の街。"""
import math
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade

K = plan.load('comune')
G = 'cima'
CAMS = {'c_wide': ((48, 108, 4.0), (48, 128, 1.6), 52, 0)}
XW, XE, YN = 44.2, 51.8, 126.9
HB = .45


def merli(M, a, b, asse, q, z0):
    """ギザギザの低い壁。asse='x' なら東西にのびる"""
    L = K.Lump()
    n = max(2, round((b - a) / 1.25))
    p = (b - a) / n

    def bx(u0, u1, d0, d1, z, zz, m, s=''):
        L.box(*(((u0, q + d0, z), (u1, q + d1, zz)) if asse == 'x' else ((q + d0, u0, z), (q + d1, u1, zz))), M[m], skip=s)
    bx(a, b, -.16, .16, z0, z0 + .62, 'mattone', '-z'); bx(a, b, -.20, .20, z0 + .62, z0 + .70, 'chianca')
    for i in range(n):
        c = a + (i + .5) * p
        bx(c - .27, c + .27, -.15, .15, z0 + .70, z0 + 1.06, 'mattone', '-z'); bx(c - .31, c + .31, -.19, .19, z0 + 1.06, z0 + 1.13, 'chianca')
    L.done('merli')


def build(M, F, C):
    K.begin(M, G)
    hb = HB if K.HIGH else 0
    merli(M, XW, XE, 'x', YN, hb)
    for x in (XW, XE):
        merli(M, 115.8, 123.0, 'y', x, 0); merli(M, 124.2, YN - .16, 'y', x, hb)
        box((x - .18, 123.0, 0), (x + .18, 124.2, .95 + hb), M['mattone'], G); box((x - .22, 122.96, .95 + hb), (x + .22, 124.24, 1.03 + hb), M['chianca'], G)
    if K.HIGH:
        for i in range(3):
            y = 123.0 + .4 * i; K.slab((44.5, y, HB * (i + 1) / 3 - .17), (51.5, y + .05, HB * (i + 1) / 3 - .002), M['chianca'], .01)
    rome.cbox((XW - 1, YN - .3), (XE + 1, YN + 1)); rome.cbox((XW - 1, 112), (XW + .2, YN)); rome.cbox((XE - .2, 112), (XE + 1, YN))
    rome.point('vista', 48, YN - .4)
    # 階段の小屋（下りる口）
    x0, x1, y0, y1 = 44.3, 46.3, 119.4, 121.6
    W = Wall((x0, y0, 0), (0, -1, 0)); d = K.porta(W, 1.0, .95, 1.85, M, G, 'bordo', arch=.35, steps=1)
    facade(W, 2.0, 2.5, [d], M['mattone'], G); Wall((x1, y0, 0), (1, 0, 0)).quad((0, 2.2), (0, 2.5), 0, M['mattone'], G)
    K.slab((x0 - .1, y0 - .15, 2.5), (x1 + .15, y1 + .1, 2.64), M['chianca'], .03, under=True)
    v = [(x0 - .1, y0 - .1, 2.64), (x1 + .1, y0 - .1, 2.64), (x1 + .1, y1, 2.64), (x0 - .1, y1, 2.64), ((x0 + x1) / 2, (y0 + y1) / 2, 3.35)]
    mesh('tetto', v, [(0, 1, 4), (1, 2, 4), (3, 0, 4)], M['roof'], G)
    rome.cbox((x0 - .5, y0), (x1, y1)); rome.point('scala', (x0 + x1) / 2, y0)
    # 鐘
    bx, by = 50.6, 120.6
    for s in (-.55, .55):
        box((bx + s - .07, by - .07, 0), (bx + s + .07, by + .07, 2.0), M['trave'], G, bevel=.01)
    box((bx - .78, by - .09, 2.0), (bx + .78, by + .09, 2.16), M['trave'], G, bevel=.01)
    lathe([(.33, .95), (.30, 1.05), (.22, 1.25), (.19, 1.52), (.10, 1.66), (0, 1.68)], (bx, by, 0), M['brass'], G, 16); lathe([(.31, .97), (.20, 1.25), (0, 1.5)][::-1], (bx, by, 0), M['buio'], G, 14)
    sphere((bx, by, .95), .06, M['iron'], G, 7, 5); tube([(bx, by, 1.66), (bx, by, 2.0)], .03, M['iron'], G, 5)
    rome.cbox((bx - .65, by - .2), (bx + .65, by + .2))


def far(pan, M, layer):
    plan.load('orizzonte').cima(pan, M)
