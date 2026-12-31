"""フィレンツェの3か所で共に使う、素材と部品。黄土色のしっくい、灰色の石（ピエトラ・セレーナ）のふち、緑のよろい戸、素焼きの瓦、糸杉。
窓・家・鉢などの作り方は、バーリの部品（cities/bari/comune.py）を、素材だけ替えて借りる。
"""
from __future__ import annotations
import contextlib
import math
import numpy as np
import bl
import kit
import plan
import rome
from areas import river as R
from bl import Wall, box, lathe, tube, sphere, mesh, facade, material
from cities.bari import comune as B
from mathutils import Matrix, Vector

P = plan.load('plan')
Lump, put, slab, wslab, bench = R.Lump, R.put, R.slab, R.wslab, R.bench
lungo, finestra, porta, casa, vaso, cassa, tenda, imposta = B.lungo, B.finestra, B.porta, B.casa, B.vaso, B.cassa, B.tenda, B.imposta
SU = hasattr(bl, 'raised')                         # 高さのしくみがあるか。無ければ、町はまだ平ら


def alto(x, y=0.0):
    """その場の地面の高さ"""
    if not SU:
        return 0.0
    for g in P.GROUND:
        x0, x1, y0, y1 = g['rect']
        if x0 - 1e-6 <= x <= x1 + 1e-6 and y0 - 1e-6 <= y <= y1 + 1e-6:
            q = np.array(g['h'])
            return float(np.interp(x if g['axis'] == 'x' else y, q[:, 0], q[:, 1]))
    return 0.0


@contextlib.contextmanager
def su(h, F, C):
    """h だけ持ち上げて作る（しくみが無ければ、そのまま）"""
    if SU:
        with bl.raised(h, F, C):
            yield
    else:
        yield


def begin(M, g):
    B.begin(M, g)
    m = material
    M['calce'] = m('fi_giallo', '#F0D6A0', '#E2BF80', .8, stain=.42, stain_scale=.28, grain=.05, wear='#F6E6C4', wear_amt=.5, bump=.3, bump_scale=5)     # 黄土色のしっくい
    M['calce2'] = m('fi_crema', '#F5E7CB', '#E9D4AC', .8, stain=.40, stain_scale=.28, grain=.04, wear='#D9C096', wear_amt=.45, bump=.3, bump_scale=5)
    M['calce3'] = m('fi_rosa', '#E8BE98', '#D9A67E', .8, stain=.42, stain_scale=.28, grain=.05, wear='#F0D6B4', wear_amt=.5, bump=.3, bump_scale=5)
    M['ocra'] = m('fi_ocra', '#DFAE62', '#CB9448', .8, stain=.42, stain_scale=.28, grain=.05, wear='#EBCB92', wear_amt=.5, bump=.3, bump_scale=5)
    M['chianca'] = m('fi_serena', '#A9ACA6', '#8F938E', 1.5, stain=.35, grain=.05, bump=.2)                                                             # 灰色の石のふち
    M['serena2'] = m('fi_serena2', '#8C908C', '#777B78', 1.5, stain=.35, grain=.05, bump=.2)
    M['zoc'] = m('fi_zoc', '#BBA98C', '#A28F72', 1.3, stain=.5, grain=.07, bump=.3)
    M['forte'] = R.masonry('fi_forte', '#DBBF92', '#C5A473', .82, .36, .17, (.55, .47, .38), .012, warp=.03, scale=.8, stain=.45, stain_scale=.28, grain=.07, bump=.3)     # 茶色の石積み
    M['bugna'] = R.masonry('fi_bugna', '#C9AD84', '#AC8E65', 1.15, .56, .20, (.42, .36, .30), .022, warp=.03, scale=.8, stain=.5, stain_scale=.3, grain=.09, bump=.4)     # 門の、大きな石
    M['pietra'] = M['forte']
    M['verde'] = m('fi_verde', '#55806A', '#446B58', 3.0, stretch=(1, 1, .3), stain=.25, grain=.07)
    M['azzurro'] = M['verde']                                                            # 借りた窓の、よろい戸の色
    M['legno'] = m('fi_legno', '#8C5B3A', '#6E452C', 2.4, stretch=(1, 1, .3), stain=.3, grain=.10)
    M['tetto'] = m('fi_tetto', '#C4734C', '#A9583A', .9, stain=.45, stain_scale=.4, grain=.10)
    M['oro'] = m('fi_oro', '#F2C350', '#D29A33', 4.0, stain=.2, grain=.05)
    M['bronzo'] = m('fi_bronzo', '#6FA08C', '#4E7C6B', 1.6, stain=.4, grain=.06)
    M['bronzo2'] = m('fi_bronzo2', '#6E5B44', '#54442F', 2.0, stain=.3, grain=.05)
    M['acqua'] = m('fi_acqua', '#6D8A63', '#577552', .25, stretch=(1, 2.2, 1), stain=.2, stain_scale=.1, grain=.03)
    M['velluto'] = m('fi_velluto', '#8E3438', '#742A30', 3.0, stain=.2, grain=.04)
    return M


def tegole(W, u0, u1, v, mat='tetto', M=None, g=None, d0=.42, giu=.0):
    """瓦の軒。下から見える先だけ"""
    bl.coppi(W, u0, u1, v, d0, M[mat], g, pitch=.30, length=.8, slope=.36, rows=1)
    W.box((u0, u1), (v - .10, v - .0), (0, d0 - .16), M['legno'], g)


def palazzo(M, g, o, n, w, h, holes, mat='calce', gronda=True, zoc=.6, base=0.0):
    """しっくいの家の1面。灰色の石の帯と、張り出した瓦の軒"""
    W = Wall((*o, 0), (*n, 0))
    facade(W, w, h, holes, M[mat], g, base=max(base, zoc))
    if zoc > base:
        facade(W, w, zoc, [q for q in holes if q['v0'] < zoc - .01], M['zoc'], g, plain=True, base=base)
    if gronda:
        tegole(W, -.05, w + .05, h, 'tetto', M, g)
    return W


def lontano(M, g, x, y0, y1, h, verso, mat='calce', z=0.0, seed=0, tetto=True, step=6.5):
    """川ぞいの、遠くの家。x の面が、東(verso=1)か西(-1)を向く。窓は色の板だけ"""
    r = np.random.default_rng(seed)
    L = y1 - y0
    W = Wall((x, y0 if verso > 0 else y1, 0), (verso, 0, 0))
    n = max(1, round(L / step))
    for i in range(n):
        W.quad((L * i / n, L * (i + 1) / n), (z, h), 0, M[mat], g)
    Q = Lump()
    k = max(2, round(L / 2.4))
    for j in range(int((h - .6) // 2.7)):
        for i in range(k):
            u, v = L * (i + .5) / k, z + 1.0 + j * 2.7
            if r.random() < .08:
                continue
            Q.quad([W.p(u - .38, v, .02), W.p(u + .38, v, .02), W.p(u + .38, v + 1.35, .02), W.p(u - .38, v + 1.35, .02)], M['buio'])
            for s in (-1, 1):
                a, b = sorted((u + s * .40, u + s * .74))
                Q.quad([W.p(a, v, .03), W.p(b, v, .03), W.p(b, v + 1.35, .03), W.p(a, v + 1.35, .03)], M['verde'])
    Q.done('finestre')
    # 南の面と屋根
    ya, D = y0, 7.0
    a, b = (x - D, x) if verso > 0 else (x, x + D)
    mesh('lato', [(a, ya, z), (b, ya, z), (b, ya, h), (a, ya, h)], [(0, 1, 2, 3)], M[mat], g)
    if tetto:
        e = .5
        mesh('tetto', [(x + verso * e, y0 - e, h - .1), (x + verso * e, y1 + e, h - .1), (x - verso * D / 2, y1 + e, h + 1.6), (x - verso * D / 2, y0 - e, h + 1.6)], [(0, 1, 2, 3) if verso > 0 else (3, 2, 1, 0)], M['tetto'], g)
        mesh('timpano', [(a, ya, h), (b, ya, h), ((a + b) / 2, ya, h + 1.6)], [(0, 1, 2)], M[mat], g)


def quadro(M, g, W, u, v, w, h, mat, pic=None):
    """金の額ぶちの絵。pic は絵の素材"""
    t = .20
    L = Lump()
    for a, b, c, e in ((u - w / 2 - t, u - w / 2, v - t, v + h + t), (u + w / 2, u + w / 2 + t, v - t, v + h + t), (u - w / 2, u + w / 2, v - t, v), (u - w / 2, u + w / 2, v + h, v + h + t)):
        L.box(W.p(a, c, 0), W.p(b, e, .13), M[mat])
    for a, b, c, e in ((u - w / 2 - .05, u - w / 2, v - .05, v + h + .05), (u + w / 2, u + w / 2 + .05, v - .05, v + h + .05), (u - w / 2, u + w / 2, v - .05, v), (u - w / 2, u + w / 2, v + h, v + h + .05)):
        L.box(W.p(a, c, .13), W.p(b, e, .17), M[mat])
    L.done('cornice')
    mesh('quadro', [W.p(u - w / 2, v, .05), W.p(u + w / 2, v, .05), W.p(u + w / 2, v + h, .05), W.p(u - w / 2, v + h, .05)], [(0, 1, 2, 3)], pic or M['ivory'], g, uvs=rome.UVQ)


def lampione(M, g, x, y, h=3.0, lit=False, collide=True):
    kit.street_lamp(x, y, M, g, h=h, collide=collide, lit=lit)


def cavalletto(M, g, x, y, yaw, pic=None, w=1.0, h=.72, scatola=True):
    """画家のイーゼルと、腰かけの上のパレット"""
    with put((x, y, 0), yaw):
        for a, b in (((-.36, -.14, 0), (-.05, .10, 1.66)), ((.36, -.14, 0), (.05, .10, 1.66)), ((0, .54, 0), (0, .12, 1.56))):
            tube([a, b], .024, M['legno'], g, 5)
        L = Lump()
        T = Matrix.Translation((0, -.125, .58)) @ Matrix.Rotation(math.radians(-8.4), 4, 'X')
        L.box((-.42, -.06, -.05), (.42, .10, -.01), M['legno'], T=T)
        L.box((-w / 2, 0, 0), (w / 2, .035, h), M['ivory'], T=T)
        L.box((-.05, -.03, h), (.05, .05, h + .06), M['legno'], T=T)
        if scatola:
            K = Matrix.Translation((.72, -.10, 0)) @ Matrix.Rotation(-.35, 4, 'Z')
            L.box((-.20, -.14, 0), (.20, .14, .10), M['wood'], T=K)
            for i, c in enumerate(('red', 'oro', 'blue', 'verde', 'white', 'terra')):
                L.box((-.15 + i * .055, -.09, .100), (-.115 + i * .055, .08, .120), M[c], T=K, skip='-z')
        L.done('cavalletto')
        q = w / 2 - .02
        mesh('tela', [T @ Vector(p) for p in ((-q, -.004, .02), (q, -.004, .02), (q, -.004, h - .02), (-q, -.004, h - .02))], [(0, 1, 2, 3)], pic or M['ivory'], g, uvs=rome.UVQ)


def dipinto(nome):
    """pittura.py の描いた絵の素材"""
    import os
    import bpy
    p = os.path.join(rome.PAINT, f'firenze_{nome}.png')
    if not os.path.exists(p):
        plan.load('pittura').tutto()
    return material('fi_d_' + nome, '#ffffff', image=bpy.data.images.load(p, check_existing=True), stain=0, grain=.03)
