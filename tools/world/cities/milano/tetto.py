"""大聖堂の屋上。白い石の塔の間を、段と坂で登る。てっぺんの塔の先に、金のクイーン。
夜明けの屋上（alba.py）も、ここの cima() で同じ形を作る。"""
import math
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade

K = plan.load('comune')
P = plan.load('plan')
G = 'tetto'
X = P.TX
CAMS = {'t_wide': ((X, P.TY - 9, 5.0), (X, P.TY + 12, 5.0), 60, 0)}


def sponda(M, g, x, y0, y1, z, passo=2.4, alte=True, seed=0):
    """屋上のふち。すかしの手すりと、とがった塔のならび。s は外がわの向き"""
    s = 1 if x > X else -1
    L = K.Lump(); W = Wall((x, y0 if s < 0 else y1, z), (-s, 0, 0))
    if s < 0:
        W = Wall((x, y0, z), (1, 0, 0))
    K.traforo(M, L, W, 0, y1 - y0, 0, .74, .48)
    r = np.random.default_rng(seed); n = max(1, round((y1 - y0) / passo))
    for i in range(n + 1):
        y = y0 + (y1 - y0) * i / n
        h = r.uniform(3.4, 4.6) if alte else 2.2
        L.box((x + s * .02 - .30, y - .30, z - .1), (x + s * .02 + .30, y + .30, z + 1.05), M['candoglia'], skip='-z')
        K.guglia(M, L, x + s * .02, y, z + 1.05, h, .50, ricca=2)
        # 外がわの、とぶ梁と、もう1列の塔
        if alte and i < n:
            ym = y + (y1 - y0) / n / 2; x2 = x + s * 3.0
            q = [(x + s * (.2 + 2.8 * t), z + .9 + .9 * t - 1.5 * t * t) for t in np.linspace(0, 1, 6)]
            for (xa, za), (xb, zb) in zip(q[:-1], q[1:]):
                L.add([(xa, ym - .10, za), (xb, ym - .10, zb), (xb, ym - .10, zb + .24), (xa, ym - .10, za + .24), (xa, ym + .1, za + .24), (xb, ym + .1, zb + .24)], [(0, 1, 2, 3), (3, 2, 5, 4)] if s > 0 else [(3, 2, 1, 0), (4, 5, 2, 3)], M['candoglia'])
            L.box((x2 - .32, ym - .32, z - 3), (x2 + .32, ym + .32, z + .7), M['candoglia'], skip='-z')
            K.guglia(M, L, x2, ym, z + .7, r.uniform(4.4, 5.8), .58, ricca=1)
    L.done('sponda')
    rome.cbox((min(x, x + s * 3), y0), (max(x, x + s * 3), y1))


def cima(M, F, C, g, y0, z, gug, watt=1.0, faro=(1.0, .82, .60)):
    """てっぺんの段と、金のクイーンの塔。y0 は段の南のはし。alba でも使う"""
    K.R.G = g
    y1 = y0 + (P.TN - P.F1)
    for x in (X - 6.4, X + 6.4):
        sponda(M, g, x, y0 + .3, y1, z, 2.5, seed=int(x))
    L = K.Lump()
    for a, b in ((X - 6.4, X - 2.6), (X + 2.6, X + 6.4)):              # 北の手すり
        K.traforo(M, L, Wall((a, y1, z), (0, -1, 0)), 0, b - a, 0, .74, .48)
    gx, gy = gug
    for r, h in ((2.6, .35), (2.1, .70)):                              # 塔の台。八角
        lathe([(r, 0), (r, h), (0, h)], (gx, gy, z), M['candoglia'], g, 8, smooth=False)
    L.box((gx - 1.05, gy - 1.05, z), (gx + 1.05, gy + 1.05, z + 4.4), M['candoglia'], skip='-z')
    S = Wall((gx - 1.05, gy - 1.05, z), (0, -1, 0))
    K.finestrone(M, L, S, 1.05, 1.0, 1.15, 2.9, luci=2, fondo='vetri', d=.03); K.ghimberga(M, L, S, .12, 1.98, 4.0, 1.3, .14)
    for sx in (-1, 1):
        for sy in (-1, 1):
            L.box((gx + sx * 1.35 - .24, gy + sy * 1.35 - .24, z), (gx + sx * 1.35 + .24, gy + sy * 1.35 + .24, z + 3.2), M['candoglia'], skip='-z')
            K.guglia(M, L, gx + sx * 1.35, gy + sy * 1.35, z + 3.2, 3.0, .42, ricca=2)
    K.guglia(M, L, gx, gy, z + 4.4, 5.6, 1.35, ricca=2, cima='')
    L.done('guglia')
    kit.piece('q', (gx, gy, z + 9.55), 1.5, M, g, 'oro', tris=700)
    rome.cbox((gx - 2.4, y1 - .1), (gx + 2.4, gy + 3)); rome.cbox((X - 8, y1 - .15), (X + 8, y1 + 1))
    for sx in (-1, 1):                                                 # 手すりの上で街を見おろす、石の犬
        L = K.Lump(); L.box((X + sx * 3.6 - .28, y1 - .28, z), (X + sx * 3.6 + .28, y1 + .28, z + 1.0), M['candoglia'], skip='-z'); L.done('piede')
        kit.dog_statue((X + sx * 3.6, y1, z + 1.0), math.pi + sx * .5, .95, M, g, 'candoglia', who=('ale', 'gianluigi')[sx > 0], clip='sit_idle', tris=900, wings=False)
    if watt:
        kit.lamp_light((gx, gy - 2.6, z + 1.0), 150 * watt, faro, .3); kit.lamp_light((gx - 2.4, gy, z + 6.5), 160 * watt, faro, .3); kit.lamp_light((gx + 2.4, gy, z + 6.5), 160 * watt, faro, .3)


def build(M, F, C):
    K.begin(M, G)
    T1, T2, S0, S1, F0, F1 = P.T1, P.T2, P.S0, P.S1, P.F0, P.F1
    # 下の段
    for x in (X - 6.6, X + 6.6):
        sponda(M, G, x, P.TY - .2, S0, 0, 2.4, seed=int(x) + 1)
        sponda(M, G, x, S1, F0, T1, 2.0, seed=int(x) + 2)
    for s in (-1, 1):                                                  # 石段の両わきの壁
        x = X + s * 2.8
        W = Wall((X - 8, S0, 0), (0, -1, 0)) if s < 0 else Wall((x, S0, 0), (0, -1, 0)); w = 5.2
        K.muro(M, G, W, w, T1, [], 'candoglia', zoc=0, cima=False); L = K.Lump()
        for j in range(4):
            K.finestrone(M, L, W, w * (j + .5) / 4, .25, .62, 1.05, luci=1, fondo='vetri' if j % 2 else 'buio', stipite=.09)
        K.traforo(M, L, Wall(W.p(0, T1), tuple(W.n)), 0, w, 0, .66, .46)
        K.guglia(M, L, x + s * .1, S0 - .05, 0, 4.3, .56, ricca=2)
        L.done('muro')
        kit.rail((x + s * .12, S0 + .1), (x + s * .12, S1), M, G, h=.50, t=.24, mat='candoglia')
        rome.cbox((min(x, X + s * 8), S0 - .1), (max(x, X + s * 8), S1))
        # 屋根の坂の両わき。白い石の瓦の斜面
        x = X + s * 3.2; y0, y1 = F0, F1
        v = [(x, y0, T1), (x, y1, T2), (X + s * 6.6, y1, T2 - .2), (X + s * 6.6, y0, T1 - .2)]
        mesh('falda', v, [(0, 3, 2, 1) if s > 0 else (0, 1, 2, 3)], M['candoglia'], G)
        kit.rail((x, y0 + .1), (x, y1), M, G, h=.42, t=.22, mat='candoglia')
        L = K.Lump()
        for j in range(3):
            y = y0 + 1.2 + j * 2.3; z = K.alto(X, y)
            K.guglia(M, L, X + s * 4.3, y, z, 3.6 + .5 * j, .54, ricca=2)
            K.guglia(M, L, X + s * 6.4, y + .9, z - .3, 4.6, .60, ricca=1)
        L.done('guglie')
        rome.cbox((min(x, X + s * 8), y0), (max(x, X + s * 8), y1))
        W = Wall((X - 8, F1, T1), (0, -1, 0)) if s < 0 else Wall((X + 3.2, F1, T1), (0, -1, 0))
        K.muro(M, G, W, 4.8, T2 - T1, [], 'candoglia', zoc=0, cima=False)
        kit.lamp_light((X + s * 4.6, S0 - 1.4, 1.2), 60, (1.0, .80, .56)); kit.lamp_light((X + s * 4.2, F0 + 2.0, T1 + 1.6), 60, (1.0, .80, .56))
    kit.steps(M, G, mat='candoglia', which=[3])
    cima(M, F, C, G, F1, T2, P.GUGLIA)
    rome.point('scala_giu', X - 3.6, P.TY + .2); rome.point('duomo', X + 4.6, S1 + 1.9); rome.point('finestrella', X + 2.6, P.TN - .5); rome.point('regina', *P.GUGLIA)
    # 足もとの小窓。中のろうそくの明かりがもれる
    with bl.raised(T2):
        x, y = X + 2.6, P.TN - .5
        lathe([(.62, 0), (.62, .12), (.46, .16), (.44, .06)], (x, y, 0), M['candoglia'], G, 12); lathe([(.45, .07), (0, .075)], (x, y, 0), M['lume'], G, 12)
        kit.lamp_light((x, y - .1, .6), 18, (1.0, .62, .28)); rome.ccyl((x, y), .55)
    # 下りる口の小屋
    x, y = X - 4.6, P.TY + 1.0
    W = Wall((x - .9, y, 0), (0, -1, 0))


def far(pan, M, layer):
    plan.load('orizzonte').tetto(pan, M)
