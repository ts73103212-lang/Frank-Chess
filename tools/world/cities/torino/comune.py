"""トリノの4か所で共に使う、素材と部品。黄土色と白い石の、きちんとならんだ窓。灰色の石の屋根、鉄の細工、緑の牛の水飲み場。
壁・窓・鉢などの作り方は、バーリの部品（cities/bari/comune.py）を、素材だけ替えて借りる。
"""
from __future__ import annotations
import math
import os
import numpy as np
import bpy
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
lungo, finestra, porta, vaso, cassa, tenda = B.lungo, B.finestra, B.porta, B.vaso, B.cassa, B.tenda
alto = plan.ground


def begin(M, g):
    B.begin(M, g)
    m = material
    M['calce'] = m('to_giallo', '#EBD09A', '#DCBC80', .8, stain=.36, stain_scale=.28, grain=.045, wear='#F2E2BE', wear_amt=.4, bump=.25, bump_scale=5)       # トリノの黄土色
    M['calce2'] = m('to_bianco', '#F3EDE0', '#E4DAC7', .8, stain=.30, stain_scale=.25, grain=.035, wear='#D9CDB6', wear_amt=.35, bump=.2, bump_scale=5)        # 王宮の白
    M['calce3'] = m('to_rosato', '#DDB79A', '#CDA283', .8, stain=.36, stain_scale=.28, grain=.045, wear='#EBD0B8', wear_amt=.4, bump=.25, bump_scale=5)
    M['grigio'] = m('to_grigio', '#CFCBC1', '#B9B4A9', .8, stain=.36, stain_scale=.28, grain=.045, bump=.2)
    M['chianca'] = m('to_pietra', '#DAD5CA', '#C3BDB0', 1.5, stain=.35, grain=.05, bump=.2)                                              # 石のふち
    M['zoc'] = m('to_zoc', '#B5B0A6', '#9D978C', 1.3, stain=.5, grain=.07, bump=.3)
    M['forte'] = R.masonry('to_muro', '#C6BDAE', '#ADA393', .82, .36, .17, (.50, .47, .42), .012, warp=.03, scale=.8, stain=.5, stain_scale=.28, grain=.08, bump=.3)    # 岸と丘の石垣
    M['pietra'] = M['forte']
    M['mattone'] = R.masonry('to_mattone', '#C07E5E', '#A8664A', .46, .17, .22, (.72, .62, .52), .010, warp=.02, scale=.7, stain=.5, stain_scale=.25, grain=.09, bump=.3)
    M['verde'] = m('to_verde', '#4F7060', '#3F5D4F', 3.0, stretch=(1, 1, .3), stain=.25, grain=.07)
    M['azzurro'] = M['verde']                                                                                  # 借りた窓の、よろい戸の色
    M['toret'] = m('to_toret', '#3C7A55', '#2C6042', 4.0, stain=.25, grain=.06)
    M['ferro'] = m('to_ferro', '#3F4A4A', '#313A3B', 4.0, stain=.15, grain=.05)
    M['ferro_v'] = m('to_ferro_v', '#6E8F86', '#58786F', 3.0, stain=.2, grain=.05)                             # ガラス屋根の、うす緑の鉄
    M['noce'] = m('to_noce', '#7B4C30', '#5E3722', 2.6, stretch=(1, 1, .3), stain=.3, grain=.09)                # くるみの木
    M['noce_c'] = m('to_noce_c', '#9A6540', '#7E4E30', 2.6, stretch=(1, 1, .3), stain=.3, grain=.09)
    M['ardesia'] = m('to_ardesia', '#7C838B', '#656C75', 1.2, stain=.4, stain_scale=.4, grain=.10)              # 灰色の石の屋根
    M['oro'] = m('to_oro', '#F0C356', '#D09B38', 4.0, stain=.2, grain=.05)
    M['bronzo'] = m('to_bronzo', '#6B8B7B', '#4F6E60', 1.6, stain=.4, grain=.06)
    M['velluto'] = m('to_velluto', '#94323A', '#7A2730', 3.0, stain=.2, grain=.04)
    M['cioc'] = m('to_cioc', '#6A3F29', '#54301E', 6.0, stain=.2, grain=.05)
    M['crema'] = m('to_crema', '#FBF1DC', '#EFE0C2', 6.0, stain=.1, grain=.03)
    M['pane'] = m('to_pane', '#E2B26C', '#C98F4A', 9.0, stain=.2, grain=.08)
    M['acqua'] = m('to_acqua', '#5E8C84', '#4B7670', .25, stretch=(1, 2.2, 1), stain=.2, stain_scale=.1, grain=.03)
    M['mare'] = M['flood'] = M['acqua']
    M['spruzzo'] = m('to_spruzzo', '#DCEFF2', '#C2DEE6', 5.0, stain=.1, grain=.04)
    M['prato'] = m('to_prato', '#7F9C48', '#6C883C', 2.0, stain=.35, grain=.12)
    return M


def dipinto(nome):
    """pittura.py の描いた看板の素材"""
    p = os.path.join(rome.PAINT, f'torino_{nome}.png')
    if not os.path.exists(p):
        plan.load('pittura').tutto()
    return material('to_d_' + nome, '#ffffff', image=bpy.data.images.load(p, check_existing=True), stain=0, grain=.02)


def insegna(M, g, W, u, v, w, h, nome, d=.05, frame='oro'):
    return rome.picture(W, u, v, w, h, dipinto(nome), g, d, frame=M[frame])


# ================================================================ 家
def vetro(W, L, M, g, u, v, w, h, k=0, depth=.16, tondo=0.0, cornice='chianca', cappello=0, stipite=.10, largo=0.0):
    """軽い窓。ガラスの絵、十字のわく、石のふち。cappello は上のかざり（1=ひさし、2=三角）。largo はガラスを壁のうしろまで広げる長さ。戻り値は、壁にあける口"""
    u0, u1, d = u - w / 2, u + w / 2, -depth + .01
    mesh('glass', [W.p(u0 - largo, v, d), W.p(u1 + largo, v, d), W.p(u1 + largo, v + h, d), W.p(u0 - largo, v + h, d)], [(0, 1, 2, 3)], M[f'glass{k % 3}'], g, uvs=rome.UVQ)
    q = lambda a, b, c, e, t, m: L.quad([W.p(a, c, t), W.p(b, c, t), W.p(b, e, t), W.p(a, e, t)], M[m])  # noqa: E731
    q(u - .025, u + .025, v, v + h, d + .02, 'frame'); q(u0, u1, v + h * .62, v + h * .62 + .045, d + .02, 'frame')
    s = stipite
    if s:
        q(u0 - s, u0, v, v + h - tondo, .025, cornice); q(u1, u1 + s, v, v + h - tondo, .025, cornice)
        if not tondo:
            q(u0 - s, u1 + s, v + h, v + h + s, .025, cornice)
        L.box(W.p(u0 - s - .05, v - .09, -.02), W.p(u1 + s + .05, v, .11), M[cornice])
    if cappello:
        z = v + h + s + .04
        L.box(W.p(u0 - s - .08, z, -.02), W.p(u1 + s + .08, z + .09, .16), M[cornice])
        if cappello == 2:
            a, b, c = W.p(u0 - s - .08, z + .09, .10), W.p(u1 + s + .08, z + .09, .10), W.p(u, z + .09 + w * .34, .10)
            L.add([a, b, c, a - W.n * .12, b - W.n * .12, c - W.n * .12], [(0, 1, 2), (0, 2, 5, 3), (2, 1, 4, 5)], M[cornice])
    return dict(u0=u0, u1=u1, v0=v, v1=v + h, arch=tondo, depth=depth)


def fascia(M, g, W, u0, u1, v, h=.20, d=.10, mat='chianca', step=6.0):
    """横に長い石の帯。長い面を1枚にしない"""
    lungo(lambda a, b: W.box((a, b), (v, v + h), (-.02, d), M[mat], g), u0, u1, step)


def muro(M, g, W, w, h, holes, mat='calce', zoc=.6, base=0.0, step=6.0, cima=True, giunti=()):
    """壁の1面。横に長い壁は step ごとに分ける（口をまたがない所で切る）"""
    cuts = [0.0]
    while w - cuts[-1] > step * 1.45:
        t = cuts[-1] + step
        for _ in range(8):
            hit = next((q for q in holes if q['u0'] - .02 < t < q['u1'] + .02), None)
            if not hit:
                break
            t = hit['u1'] + .12
        if w - t < .5:
            break
        cuts.append(t)
    cuts.append(w)
    for a, b in zip(cuts[:-1], cuts[1:]):
        Q = Wall(W.p(a, 0), tuple(W.n))
        hs = [dict(q, u0=q['u0'] - a, u1=q['u1'] - a) for q in holes if q['u0'] >= a - 1e-6 and q['u1'] <= b + 1e-6]
        lo = max(base, zoc) if zoc else base
        facade(Q, b - a, h, [q for q in hs if q['v1'] > lo], M[mat], g, base=lo)
        if zoc and zoc > base:
            facade(Q, b - a, zoc, [q for q in hs if q['v0'] < zoc - .01], M['zoc'], g, plain=True, base=base)
    if cima:
        fascia(M, g, W, -.05, w + .05, h - .10, .24, .22)
        fascia(M, g, W, 0, w, h - .24, .14, .10)


def tetto(M, g, W, u0, u1, v, su=1.3, giu=2.2):
    """灰色の石の屋根。手前の斜面だけ"""
    lungo(lambda a, b: mesh('tetto', [W.p(a, v, .22), W.p(b, v, .22), W.p(b, v + su, -giu), W.p(a, v + su, -giu)], [(0, 1, 2, 3)], M['ardesia'], g), u0, u1, 6.0)


def bandiere(M, g, C, W, us, v, h=1.05, w=.62, sporge=.75):
    """窓から出た竿と、緑・白・赤の旗。大会の日のしるし"""
    L = Lump()
    for i, u in enumerate(us):
        a, b = W.p(u, v, .02), W.p(u, v + .28, sporge)
        tube([a, b], .018, M['noce'], g, 4)
        C.flag(tuple(W.p(u - w / 2, v + .24, sporge * .86)), tuple(W.p(u + w / 2, v + .24, sporge * .86)), h, ['#3E9457', '#FBF6EA', '#D3453B'], ny=3)
        L.box(W.p(u - w / 2 - .03, v + .23, sporge * .86 - .015), W.p(u + w / 2 + .03, v + .26, sporge * .86 + .015), M['noce'])
    L.done('aste')


def ringhiera(M, g, W, u0, u1, v, h=.72, d=.0, passo=.17, mat='ferro', oro=True):
    """鉄の手すり。たての棒と、まん中の輪"""
    L = Lump()
    for y, t in ((.05, .03), (h - .05, .05)):
        for a in np.arange(u0, u1 - .01, 6.0):
            L.box(W.p(a, v + y, d - .02), W.p(min(u1, a + 6.0), v + y + t, d + .02), M[mat])
    n = max(2, round((u1 - u0) / passo))
    for i in range(n + 1):
        u = u0 + (u1 - u0) * i / n
        p = W.p(u, v + .05, d); q = W.p(u, v + h - .04, d)
        L.box((p.x - .009, p.y - .009, p.z), (q.x + .009, q.y + .009, q.z), M[mat], skip='-z +z')
        if oro and i % 4 == 2:
            c = W.p(u, v + h * .52, d)
            L.box((c.x - .035, c.y - .035, c.z - .06), (c.x + .035, c.y + .035, c.z + .06), M['oro'])
    L.done('ringhiera')


# ================================================================ 小物
def toret(M, x, y, g, yaw=0.0, collide=True):
    """牛の水飲み場トレット。緑の鉄の箱から、牛の頭が水を出す"""
    with put((x, y, 0), yaw):
        t = M['toret']
        slab((-.34, -.62, 0), (.34, .24, .07), M['chianca'], .02)
        box((-.23, -.16, .07), (.23, .20, .17), t, g, bevel=.02, seg=1)
        # 胴: 上がまるい、うすい箱
        n, w, z0, z1 = 8, .19, .17, .86
        prof = [(-w, z0), (w, z0), (w, z1)] + [(w * math.cos(math.pi * i / n), z1 + w * math.sin(math.pi * i / n)) for i in range(1, n)] + [(-w, z1)]
        k = len(prof)
        v = [(a, -.12, b) for a, b in prof] + [(a, .17, b) for a, b in prof]
        mesh('corpo', v, [tuple(range(k))] + [(i, i + k, (i + 1) % k + k, (i + 1) % k) for i in range(1, k)], t, g)
        L = Lump()
        for a, b, c, e in ((-.15, -.13, .24, .56), (.13, .15, .24, .56), (-.15, .15, .24, .26), (-.15, .15, .54, .56)):
            L.box((a, -.135, c), (b, -.12, e), t)
        # 牛の頭（鼻づら、耳、角）
        L.done('riquadro')
        sphere((0, -.17, .80), .10, t, g, 10, 7, (1, .95, 1.12)); sphere((0, -.255, .745), .068, t, g, 9, 6, (1.05, 1, .85))
        for s in (-1, 1):
            tube([(s * .07, -.17, .87), (s * .15, -.18, .90), (s * .175, -.19, .97), (s * .15, -.20, 1.01)], .022, M['crema'], g, 6, taper=(1, .3))
            sphere((s * .125, -.155, .825), .038, t, g, 6, 4, (1.35, .6, .7))
            sphere((s * .042, -.262, .822), .013, M['black'], g, 5, 4); sphere((s * .028, -.318, .752), .010, M['black'], g, 5, 4)
        tube([(0, -.315, .725), (0, -.36, .70), (0, -.385, .60), (0, -.395, .40), (0, -.40, .13)], .015, M['spruzzo'], g, 5)
        lathe([(.17, .07), (.19, .13), (.16, .13), (.15, .10), (0, .10)], (0, -.40, 0), t, g, 12)
        lathe([(.15, .115), (0, .118)], (0, -.40, 0), M['spruzzo'], g, 12)
    if collide:
        rome.ccyl((x, y), .42)


def lampione(M, g, x, y, h=3.1, lit=False, bracci=2, collide=True):
    """鋳鉄の街灯。左右に灯りが1つずつと、まん中に1つ"""
    n = len(bl.GROUPS.get(g, []))
    lathe([(.20, 0), (.20, .10), (.13, .18), (.11, .60), (.14, .66), (.055, .78), (.042, h - .30), (.07, h - .24), (.03, h - .16), (.03, h)], (0, 0, 0), M['ferro'], g, 9)
    tops = [(0, h)] + ([(-.42, h - .34), (.42, h - .34)] if bracci else [])
    for a, z in tops:
        if a:
            tube([(0, 0, h - .55), (a * .55, 0, h - .66), (a, 0, h - .52), (a, 0, z)], .018, M['ferro'], g, 5)
        lathe([(.05, 0), (.10, .03), (.13, .28), (.13, .30)], (a, 0, z), M['glow' if lit else 'ivory'], g, 6, smooth=False)
        lathe([(.16, .30), (.13, .35), (.04, .44), (0, .52)], (a, 0, z), M['ferro'], g, 6, smooth=False)
    kit.place(bl.GROUPS[g][n:], (x, y, 0))
    if collide:
        rome.ccyl((x, y), .24)


def tavolino(M, g, x, y, r=.36, h=.60, sedie=(), sedia='velluto', collide=True):
    """大理石の丸い卓と、鉄の足。sedie は、いすの向き(度)"""
    lathe([(0, 0), (.20, 0), (.20, .03), (.04, .08), (.032, h - .06), (.12, h - .03), (0, h - .03)], (x, y, 0), M['ferro'], g, 9)
    lathe([(0, h - .03), (r - .01, h - .03), (r, h - .015), (r, h), (0, h)], (x, y, 0), M['marble'], g, 16)
    for a in sedie:
        t = math.radians(a)
        q = (x + math.cos(t) * (r + .28), y + math.sin(t) * (r + .28), 0)
        n = len(bl.GROUPS[g])
        L = Lump()
        for u in (-.15, .15):
            for v in (-.14, .14):
                L.box((u - .014, v - .014, 0), (u + .014, v + .014, .36 if v < 0 else .80), M['noce'], skip='-z +z')
        L.box((-.18, -.17, .35), (.18, .17, .385), M['noce']); L.box((-.16, -.15, .385), (.16, .15, .42), M[sedia], skip='-z')
        L.box((-.16, .125, .60), (.16, .150, .80), M['noce'])
        L.done('sedia')
        kit.place(bl.GROUPS[g][n:], q, t - math.pi / 2)
    if collide:
        rome.ccyl((x, y), r + (.35 if sedie else .05))


def lontano(M, g, x0, x1, y, z0, h, mat='calce', seed=0, piani=3, passo=1.55, su=1.3):
    """川向こうの家の、南の面。窓は色の板だけ"""
    r = np.random.default_rng(seed)
    W = Wall((x0, y, 0), (0, -1, 0)); w = x1 - x0
    W.quad((0, w), (z0, h), 0, M[mat], g)
    n = max(2, round(w / passo)); ph = (h - z0 - .6) / piani
    L = Lump()
    q = lambda a, b, c, e, d, m: L.quad([W.p(a, c, d), W.p(b, c, d), W.p(b, e, d), W.p(a, e, d)], M[m])  # noqa: E731
    for j in range(piani):
        for i in range(n):
            u, v = w * (i + .5) / n, z0 + .55 + ph * j
            t = ph * .58
            q(u - .26, u + .26, v, v + t, .02, 'buio')
            if r.random() < .75:
                q(u - .50, u - .28, v, v + t, .03, 'verde'); q(u + .28, u + .50, v, v + t, .03, 'verde')
    q(0, w, h - .16, h, .03, 'chianca')
    L.done('finestre')
    mesh('tetto', [W.p(-.15, h, .25), W.p(w + .15, h, .25), W.p(w + .15 - .6, h + su, -2), W.p(-.15 + .6, h + su, -2)], [(0, 1, 2, 3)], M['ardesia'], g)


def cespuglio(F, x, y, z=0.0, r=.6, h=.8, n=26, cells=('bush_a', 'bush_b'), s=.5, tint=(1, 1, 1)):
    """低い植えこみ"""
    F.bush((x, y, z + h * .5), (r, r * .9, h * .55), list(cells), n, s, core=.70, tint=tint)


def fermata(M, g, x, y):
    """路面電車の停留所。緑の柱と、札"""
    lathe([(.16, 0), (.16, .08), (.07, .14), (.045, .30), (.040, 2.45), (.07, 2.50), (0, 2.58)], (x, y, 0), M['toret'], g, 9)
    W = Wall((x, y - .05, 0), (0, -1, 0))
    rome.picture(W, 0, 1.62, .66, .66, dipinto('tram'), g, .03, frame=M['oro'])
    rome.ccyl((x, y), .22)


def binari(M, g, x0, x1, y, z=.004):
    """路面電車のレール。床すれすれの細い鉄"""
    L = Lump()
    for dy in (-.36, .36):
        for a in np.arange(x0, x1 - .01, 6.0):
            L.quad([(a, y + dy - .035, z), (min(x1, a + 6), y + dy - .035, z), (min(x1, a + 6), y + dy + .035, z), (a, y + dy + .035, z)], M['ferro'])
    L.done('binari')


def toret_z(M, x, y, g, z):
    with bl.raised(z):
        toret(M, x, y, g)
