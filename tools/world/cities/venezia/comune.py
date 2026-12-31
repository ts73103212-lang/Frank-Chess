"""ヴェネツィアの3か所で共に使う、素材と部品。はげたしっくいとれんが、白い石のふち、とがった窓、じょうごの形のえんとつ、しま模様の杭、ゴンドラ、つみ上げた本。
窓・戸・屋台・洗たく物の作り方は、バーリの部品（cities/bari/comune.py）を借り、色と形をこの街の物に替える。
"""
from __future__ import annotations
import importlib.util
import math
import os
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade, material
from mathutils import Matrix, Vector

_s = importlib.util.spec_from_file_location('venezia_da_bari', os.path.join(plan.HERE, 'cities', 'bari', 'comune.py'))
B = importlib.util.module_from_spec(_s); _s.loader.exec_module(B)
R = B.R
P = plan.load('plan')
Lump, put, slab, wslab, rowboat = B.Lump, B.put, B.slab, B.wslab, B.rowboat
finestra, porta, balcone, stesa, vaso, tenda, lungo, cassa, botte = B.finestra, B.porta, B.balcone, B.stesa, B.vaso, B.tenda, B.lungo, B.cassa, B.botte
Z = P.ACQUA
B.CLOTH = ('#FBF6EA', '#F2D9C0', '#8FC2C4', '#FBF6EA', '#D9705A', '#F4E3A6')
DORSI = ('lib_r', 'lib_b', 'lib_v', 'lib_o', 'lib_c', 'lib_m')          # 本の背の色


def begin(M, g):
    """場所を作りはじめる前に1回"""
    B.begin(M, g)
    m = material
    w = dict(stain=.60, stain_scale=.26, grain=.06, wear_amt=.85, bump=.35, bump_scale=5)     # wear は、しっくいがはげて見えるれんが
    M['rosso_v'] = m('ve_rosso', '#C65F49', '#AF4C3A', .9, wear='#A8654A', **w)
    M['ocra_v'] = m('ve_ocra', '#E6B267', '#D79C4F', .9, wear='#B97553', **w)
    M['rosa_v'] = m('ve_rosa', '#E5A48C', '#D58E76', .9, wear='#B56F55', **w)
    M['crema_v'] = m('ve_crema', '#EFDDBB', '#DFC799', .9, wear='#BE8263', **w)
    M['verde_v'] = m('ve_salvia', '#A9BBA0', '#93A78C', .9, wear='#B88468', **w)
    M['istria'] = m('ve_istria', '#F1EADC', '#DCD1BC', 1.6, stain=.42, grain=.04, bump=.15)      # 白いイストリアの石
    M['istria_d'] = m('ve_istria_d', '#D6CCB9', '#BDB19B', 1.6, stain=.5, grain=.06, bump=.2)
    M['chianca'] = M['pietra'] = M['istria']
    M['mattone'] = R.masonry('ve_mattone', '#C07A5A', '#A8634A', .46, .15, .24, (.80, .72, .64), .012, warp=.015, scale=.8, stain=.6, stain_scale=.25, grain=.09, bump=.3)
    M['zoc'] = R.masonry('ve_zoc', '#B0735A', '#95604A', .46, .15, .26, (.74, .68, .62), .012, warp=.015, scale=.8, stain=.75, stain_scale=.3, grain=.10, bump=.3)      # 壁のすそ。しおで、しっくいが落ちた所
    M['alga'] = m('ve_alga', '#3F5B3A', '#2E4430', 3.0, stain=.4, grain=.16)                     # 水ぎわの藻
    M['verde'] = m('ve_verde', '#2F6B55', '#255746', 3.0, stretch=(1, 1, .3), stain=.25, grain=.07)
    M['bruno'] = m('ve_bruno', '#6E4630', '#573624', 3.0, stretch=(1, 1, .3), stain=.25, grain=.07)
    M['azzurro'] = m('ve_azzurro', '#3E7F96', '#30697F', 3.0, stretch=(1, 1, .3), stain=.25, grain=.07)
    M['nero'] = m('ve_nero', '#26252B', '#1A191E', 4.0, stain=.10, grain=.04)                    # ゴンドラの黒
    M['oro'] = m('ve_oro', '#E8BC52', '#CE9C36', 5.0, stain=.1, grain=.04)
    M['ferro'] = m('ve_ferro', '#D9DEE2', '#B4BCC3', 5.0, stain=.1, grain=.04)                   # へさきの銀色の飾り
    M['velluto'] = m('ve_velluto', '#B5262E', '#961C24', 6.0, stain=.12, grain=.05)
    M['carta'] = m('ve_carta', '#F6EBD2', '#E6D5B2', 14.0, stretch=(.2, .2, 6), stain=.1, grain=.08)   # 本の小口
    for k, (a, b) in dict(lib_r=('#B7402F', '#9C3427'), lib_b=('#33608C', '#284E75'), lib_v=('#3F7B57', '#326648'), lib_o=('#DDA03C', '#C5882C'), lib_c=('#EADBB8', '#D8C598'), lib_m=('#7A4A33', '#633A27')).items():
        M[k] = m('ve_' + k, a, b, 5.0, stain=.15, grain=.06)
    M['legno'] = m('ve_legno', '#A87B50', '#8A6040', 2.6, stretch=(.4, .4, 1), stain=.4, grain=.12)
    M['fritto'] = m('ve_fritto', '#D9923F', '#B9702A', 9.0, stain=.2, grain=.12)
    M['pane'] = m('ve_pane', '#E5B56C', '#C98F48', 7.0, stain=.2, grain=.08)
    M['bacca'] = m('ve_bacca', '#FBF3E0', '#F0E2C4', 8.0, stain=.05, grain=.05)
    M['cacao'] = m('ve_cacao', '#6B4128', '#53301C', 14.0, stain=.1, grain=.16)
    M['polenta'] = m('ve_polenta', '#F0C24E', '#DDA936', 7.0, stain=.1, grain=.05)
    M['oliva'] = m('ve_oliva', '#7F8F3C', '#66752E', 7.0, stain=.1, grain=.05)
    M['gambero'] = m('ve_gambero', '#EE8F6E', '#DD7450', 7.0, stain=.1, grain=.05)
    M['acqua'] = m('ve_acqua', '#2F7F78', '#1F625E', .25, stretch=(1, 2.2, 1), stain=.2, stain_scale=.1, grain=.03)      # 下見用の水
    M['mare'] = M['flood'] = M['acqua']
    return M


def quota(x, y=0.0):
    return plan.ground(x, y)


# ================================================================ 窓と家
def ogiva(W, u, v, w, h, M, g, k=0, trim=True, sill=True, lit=False, mat='istria'):
    """先のとがった、ゴシックの窓。白い石のふちが、上でくるりと反って、とがる。戻り値は、壁にあける口"""
    u0, u1, ar, d = u - w / 2, u + w / 2, w * .62, -.18
    P_ = [W.p(u0 + w * i / 2, v + h * j / 2, d) for j in range(3) for i in range(3)]
    mesh('glass', P_, [(j * 3 + i, j * 3 + i + 1, (j + 1) * 3 + i + 1, (j + 1) * 3 + i) for j in range(2) for i in range(2)], M['glass_lit' if lit else f'glass{k % 3}'], g, uvs=[(i / 2, j / 2) for j in range(3) for i in range(3)])
    L = Lump()
    for a, b, c, e in ((u - .022, u + .022, v, v + h), (u0, u1, v + h * .5, v + h * .5 + .04)):
        L.box(W.p(a, c, d), W.p(b, e, d + .045), M['frame'])
    if sill:
        L.box(W.p(u0 - .13, v - .10, -.02), W.p(u1 + .13, v, .10), M[mat])
    if trim:
        for a, b in ((u0 - .11, u0), (u1, u1 + .11)):
            L.box(W.p(a, v, -.02), W.p(b, v + h - ar, .05), M[mat])
        for a in (u0 - .15, u1 - .01):                 # 小さな柱頭
            L.box(W.p(a, v + h - ar - .07, -.02), W.p(a + .16, v + h - ar + .02, .075), M[mat])
        n = 6
        sp = v + h - ar
        pin = bl.arch_pts(u0, u1, sp, ar, 2 * n)
        out = []
        for i in range(2 * n + 1):                     # 外のふち。下はふくらみ、上は反って、とがる
            t = i / n - 1; s = abs(t)
            out.append((u + math.copysign((w / 2 + .11) * min(1, s ** .75 * 1.0), t) if t else u, sp + (ar + .10) * math.sqrt(max(0, 1 - s ** 2.2)) + .30 * max(0, 1 - s * 2.4) ** 1.6))
        V, F = [], []
        for a, b in zip(pin, out):
            V += [W.p(*a, .05), W.p(*b, .05), W.p(*b, -.01)]
        for i in range(2 * n):
            a = i * 3
            F += [(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)]
        mesh('ogiva', V, F, M[mat], g)
        L.box(W.p(u - .035, sp + ar + .36, 0), W.p(u + .035, sp + ar + .52, .05), M[mat])
    L.done('telaio')
    return dict(u0=u0, u1=u1, v0=v, v1=v + h, arch=ar, depth=.2)


def polifora(W, u, v, n, w, h, M, g, F=None, gap=.20, k=0, balc=True, lit=False, seed=0):
    """とがった窓を n 個ならべた、館の大窓。白い石のバルコニー付き"""
    p = w + gap
    out = [ogiva(W, u + (i - (n - 1) / 2) * p, v, w, h, M, g, k=k + i, sill=False, lit=lit) for i in range(n)]
    L = n * p + .30
    if balc:
        wslab(W, (u - L / 2, u + L / 2), (v - .16, v), (0, .50), M['istria'], .03, under=True)
        Q = Lump()
        for i in range(max(3, round(L / .26))):
            a = u - L / 2 + .10 + (L - .20) * i / (max(3, round(L / .26)) - 1)
            Q.box(W.p(a - .035, v, .38), W.p(a + .035, v + .44, .45), M['istria'], skip='-z +z')
        Q.box(W.p(u - L / 2, v + .44, .33), W.p(u + L / 2, v + .54, .50), M['istria'])
        for s in (-1, 1):
            a = u + s * (L / 2 - .05)
            Q.box(W.p(a - .05, v, .0), W.p(a + .05, v + .44, .45), M['istria'], skip='-z +z')
            Q.box(W.p(u + s * L * .34 - .07, v - .42, 0), W.p(u + s * L * .34 + .07, v - .16, .32), M['istria'])
        Q.done('poggiolo')
        if F is not None:
            r = np.random.default_rng(seed)
            for i in range(int(L / .30)):
                q = W.p(u - L / 2 + .2 + i * .30, v + .50 + r.uniform(-.05, .06), .52)
                F.card(q, Vector(W.n) + Vector((r.normal(0, .3), 0, .4)), .40, ('geranium', 'boug_a')[seed % 2], ref=W.p(u, v, 0), sway=.3)
    return out


def camino(M, g, x, y, z, h=1.5, s=1.0, mat='rosso_v'):
    """じょうごの形の、ヴェネツィアのえんとつ"""
    box((x - .22 * s, y - .22 * s, z), (x + .22 * s, y + .22 * s, z + h * .62), M[mat], g, skip='-z +z')
    lathe([(.20 * s, h * .60), (.24 * s, h * .62), (.50 * s, h * .98), (.52 * s, h * 1.04), (.40 * s, h * 1.04)], (x, y, z), M['istria' if mat != 'istria' else mat], g, 8, smooth=False)


def coppi(W, u0, u1, v, d0, mat, g, pitch=.46, seg=4, length=.62, slope=.42):
    """軒先の丸瓦を1列。遠くの家は、数と丸みをへらす"""
    v_, f_ = [], []
    n = max(1, round((u1 - u0) / pitch)); p = (u1 - u0) / n
    for i in range(n):
        up = i % 2 == 0; k = len(v_)
        for e, (dy, off) in enumerate(((0, 0), (length * slope, -length))):
            for j in range(seg + 1):
                a = math.pi * j / seg; rr = p * .60 * (1 - .10 * e)
                v_.append(W.p(u0 + (i + .5) * p - math.cos(a) * rr, v + dy + (.045 if up else 0) + math.sin(a) * rr * (.75 if up else -.45), d0 + off))
        for j in range(seg):
            q = (k + j, k + j + 1, k + seg + 2 + j, k + seg + 1 + j); f_.append(q if up else q[::-1])
        if up:
            f_.append(tuple(k + j for j in range(seg + 1)))
    mesh('coppi', v_, f_, mat, g, smooth=False)


def tetto(M, g, W, u0, u1, h, fine=True):
    """軒。白い歯の形の石と、赤い丸瓦"""
    if fine:
        bl.cornice(W, u0, u1, h - .14, M['istria'], g, out=.20)
    else:
        W.box((u0, u1), (h - .14, h + .08), (0, .18), M['istria'], g)
    L = Lump()
    n = max(2, round((u1 - u0) / (.52 if fine else .9)))
    for i in range(n):
        a = u0 + (i + .5) * (u1 - u0) / n
        L.box(W.p(a - (.08 if fine else .12), h - .30, 0), W.p(a + (.08 if fine else .12), h - .13, .13), M['istria'], skip='+z')
    L.done('dentelli')
    coppi(W, u0, u1, h + .10, .34, M['roof'], g, *((.46, 4) if fine else (.66, 3)))
    mesh('roof', [W.p(u0, h + .26, -.12), W.p(u1, h + .26, -.12), W.p(u1, h + 1.05, -2.2), W.p(u0, h + 1.05, -2.2)], [(0, 1, 2, 3)], M['roof'], g)
    for u, s in ((u0, 0), (u1, 1)):                    # 屋根のはしの三角。横から見たときに、うすい板に見えない
        q = [W.p(u, h - .1, 0), W.p(u, h + .26, -.12), W.p(u, h + 1.05, -2.2), W.p(u, h - .1, -2.2)]
        mesh('timpano', q, [(0, 1, 2, 3) if s else (3, 2, 1, 0)], M['zoc'], g)


def casa(M, g, o, n, w, h, holes, mat='rosso_v', top=True, zoc=.62, base=0.0, corner=True, fine=True):
    """家の1面。すそは、しっくいの落ちたれんが。base を水面より下にすると、水から立つ家になる"""
    W = Wall((*o, 0), (*n, 0))
    zt = base + zoc if base > -.2 else .35
    facade(W, w, h, holes, M[mat], g, base=zt)
    hol = [q for q in holes if q['v0'] < zt - .01]
    facade(W, w, zt, hol, M['zoc'], g, plain=True, base=base)
    if base < -.2:
        W.quad((0, w), (base, Z + .16), .008, M['alga'], g)
        W.quad((0, w), (zt - .10, zt), .012, M['istria'], g)
    if corner:                                         # 角石
        L = Lump()
        for i in range(int((h - zt - .4) / .44)):
            for a, s in ((0, 1), (w, -1)):
                q = .30 if i % 2 else .18
                L.box(W.p(a, zt + .05 + i * .44, -.01), W.p(a + s * q, zt + .42 + i * .44, .022), M['istria'], skip='-z')
        L.done('cantonali')
    if top:
        tetto(M, g, W, 0, w, h, fine)
    return W


def portale(W, u, w, h, M, g, mat='verde', arch=.35):
    """白い石でふちどった戸"""
    return rome.door(W, u, w, h, M, g, mat, arch=arch, steps=1)


def rio(M, g, x0, x1, y0, y1, water=True):
    """水路。水面と、両岸の下のほうの石"""
    if water:
        n = max(1, round((y1 - y0) / 8))
        for i in range(n):
            a, b = y0 + (y1 - y0) * i / n, y0 + (y1 - y0) * (i + 1) / n
            mesh('acqua', [(x0, a, Z), (x1, a, Z), (x1, b, Z), (x0, b, Z)], [(0, 1, 2, 3)], M['acqua'], g + '_water')


def riva_ns(M, g, x, n, y0, y1):
    """南北にのびる岸の石垣。n は水のほうを向く（1=東）。上は、白いふち石"""
    W = Wall((x, y0 if n > 0 else y1, 0), (n, 0, 0)); L = y1 - y0
    k = max(1, round(L / 6))
    for i in range(k):
        a, b = L * i / k, L * (i + 1) / k
        W.quad((a, b), (Z - .1, -.02), 0, M['zoc'], g)
        W.quad((a, b), (Z - .1, Z + .16), .008, M['alga'], g)
    slab((x - (.34 if n > 0 else -.04), y0, -.04), (x + (.04 if n > 0 else .34), y1, .06), M['istria'], .02)


def riva_ew(M, g, x0, x1, y, h=.10):
    """北に水のある岸のふち石。石垣は南から見えないので、ふちだけ"""
    lungo(lambda a, b: slab((a, y - .30, -.05), (b, y + .05, h), M['istria'], .025), x0, x1, 3.0)


def gradini(M, g, p):
    """段の、白い石のふちとけこみ。床は上の面だけなので、けこみが無いと、すき間から下の水が見える。
    角を落として、上と前を1枚につなぐ（別々の細い面だと、焼いた光のつぎ目が点線に見える）"""
    T = plan._treads(P.arco(p)); z = [0.0, *[t[2] for t in T], 0.0]; xs = [T[0][0], *[t[1] for t in T]]
    for x, lo, hi in zip(xs, z[:-1], z[1:]):
        k = 1 if hi > lo else -1; lo, hi = min(lo, hi), max(lo, hi)
        pr = [(x - .03 * k, lo - .03), (x - .03 * k, hi + .006), (x - .008 * k, hi + .028), (x + .095 * k, hi + .028)]
        v = [(u, y, w) for y in (P.YS + .01, P.YN - .01) for u, w in pr]
        mesh('gradino', v, [(i, i + 1, i + 5, i + 4) if k > 0 else (i + 4, i + 5, i + 1, i) for i in range(3)], M['istria'], g)


def ponte(M, g, p):
    """太鼓橋。れんがのアーチ、白い石のふち、南は低い石のへり、北は手すり壁"""
    a, d, w, e, YS, YN = p['a'], p['d'], p['w'], p['e'], P.YS, P.YN
    alto = lambda x: quota(x, 0)  # noqa: E731
    c, r = (w + e) / 2, (e - w) / 2 - .35
    giu = lambda x: Z + (p['h'] - .42 - Z) * math.sqrt(max(0, 1 - ((x - c) / r) ** 2)) if abs(x - c) < r else Z - .1  # noqa: E731
    xs = sorted({*np.linspace(w, e, 17), p['b'], p['c'], c - r + .01, c + r - .01})
    gradini(M, g, p)
    for y, s in ((YS - .035, 1), (YN + .035, 0)):      # 段のふちの切り口と、同じ面に重ねない
        v = []
        for x in xs:
            v += [(x, y, giu(x)), (x, y, min(giu(x) + .30, alto(x) - .02)), (x, y, alto(x) + .09)]
        n = len(xs)
        q = lambda i, k: (3 * i + k, 3 * i + 3 + k, 3 * i + 4 + k, 3 * i + 1 + k) if s else (3 * i + 1 + k, 3 * i + 4 + k, 3 * i + 3 + k, 3 * i + k)  # noqa: E731
        mesh('ghiera', v, [q(i, 0) for i in range(n - 1)], M['istria'], g)
        mesh('fianco', v, [q(i, 1) for i in range(n - 1)], M['mattone'], g)
    for a0, b0 in ((a, w), (e, d)):                    # 陸の上の、段の横
        xs2 = [a0, *[t for t in (p['b'], p['c']) if a0 < t < b0], b0]
        v = [q for x in xs2 for q in ((x, YS - .035, -.02), (x, YS - .035, alto(x) + .09))]
        mesh('fianco2', v, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(len(xs2) - 1)], M['mattone'], g)
    kit.rail((a + .1, YS + .13), (d - .1, YS + .13), M, g, h=.13, t=.26, mat='istria', cap=.09)       # 南。足もとをかくさない、低いへり
    kit.rail((w - .02, YN - .13), (e + .02, YN - .13), M, g, h=.52, t=.24, mat='mattone', cap=.01)
    kit.rail((w - .02, YN - .13), (e + .02, YN - .13), M, g, h=.53, t=.30, mat='istria', cap=.12)
    for x in (w - .16, e + .16):
        with bl.raised(quota(x, YN - .2)):
            slab((x - .18, YN - .36, -.1), (x + .18, YN + .02, .78), M['istria'], .04)
    for x in (a, d):
        slab((x - .16, YS - .06, -.05), (x + .16, YS + .30, .40), M['istria'], .04)
    rome.cbox((a, YS - .5), (d, YS + .3)); rome.cbox((w - .4, YN - .32), (e + .4, YN + .3))
    for x, n in ((w, 1), (e, -1)):
        riva_ns(M, g, x, n, P.S - 1.5, YS - .02)
        rome.cbox((x - .3, P.S), (x + .3, YS))


# ================================================================ 水の上
def palo(M, x, y, h=2.6, a='white', b='blu', z=None, lean=(0, 0), g=None, r=.075, collide=False):
    """もやい杭。らせんのしま模様と、金の玉"""
    g = g or R.G
    z = Z - .3 if z is None else z
    n, k, H = 8, 14, h - z
    v, f, m = [], [], []
    for i in range(k + 1):
        t = i / k
        for j in range(n):
            q = 2 * math.pi * j / n
            v.append((x + math.cos(q) * r + lean[0] * t, y + math.sin(q) * r + lean[1] * t, z + H * t))
    for i in range(k):
        for j in range(n):
            f.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)); m.append(((i + j) // 2) % 2 if n % 4 == 0 else 0)
    mesh('palo', v, f, [M[a], M[b]], g, smooth=True, mat_ids=m)
    lathe([(r * 1.25, 0), (r * 1.25, .06), (r * .5, .08), (r * 1.0, .16), (r * .6, .25), (0, .28)], (x + lean[0], y + lean[1], h), M['oro'], g, 8)
    if collide:
        rome.ccyl((x, y), .14)


def bricola(M, x, y, h=1.5, g=None):
    """3本を組んだ、太い木の杭"""
    g = g or R.G
    for k in range(3):
        a = k * 2.09 + .4
        tube([(x + math.cos(a) * .30, y + math.sin(a) * .30, Z - .4), (x + math.cos(a) * .10, y + math.sin(a) * .10, h)], .11, M['legno'], g, 7)
    lathe([(.24, h - .34), (.25, h - .28), (.24, h - .22)], (x, y, 0), M['iron'], g, 10)


def gondola(M, L=6.0, W=.56, seat='velluto', cover=False, sedili=True, forcola=True):
    """ゴンドラ。へさきは +x、原点は水面。黒い舟体は、左右が少しちがい、両はしが大きく反り上がる。へさきに、銀色の飾り"""
    g = R.G
    n = 15
    T = np.linspace(0, 1, n)
    half = lambda t: W * max(.03, math.sin(math.pi * min(1, max(0, t * .94 + .03))) ** .62)  # noqa: E731
    keel = lambda t: -.12 + 1.05 * max(0, (t - .72) / .28) ** 2.1 + .90 * max(0, (.24 - t) / .24) ** 2.0  # noqa: E731
    gun = lambda t: .30 + .95 * max(0, (t - .62) / .38) ** 2.0 + .78 * max(0, (.32 - t) / .32) ** 1.9  # noqa: E731
    skew = lambda t: .05 * math.sin(math.pi * t)  # noqa: E731    左にふくらむ
    v, f, m = [], [], []
    for t in T:
        x, b, k, s, q = (t - .5) * L, half(t), keel(t), gun(t), skew(t)
        v += [(x, b + q, s), (x, b * .80 + q, k + (s - k) * .30), (x, q * .4, k), (x, -b * .80 + q, k + (s - k) * .30), (x, -b + q, s),
              (x, -b + .05 * (b > .1) + q, s), (x, -b * .80 + .06 * (b > .1) + q, k + (s - k) * .5), (x, b * .80 - .06 * (b > .1) + q, k + (s - k) * .5), (x, b - .05 * (b > .1) + q, s)]
    c = 9
    for i in range(n - 1):
        for j in range(c):
            a, b = i * c + j, i * c + (j + 1) % c
            f.append((a, b, b + c, a + c)[::-1]); m.append(1 if j in (4, 8) else 2 if j in (5, 6, 7) else 0)
    f += [tuple(range(c)), tuple(range((n - 1) * c, n * c))[::-1]]; m += [0, 0]
    R.outward(mesh('gondola', v, f, [M['nero'], M['oro'], M['bruno']], g, smooth=False, mat_ids=m))
    # へさきの飾り。首をもたげた板と、6つの歯
    x0, z0 = L / 2, gun(1)
    Q = Lump()
    pr = [(-.05, -.34), (.06, -.32), (.14, -.12), (.10, .13), (.02, .34), (.10, .54), (.30, .52), (.26, .32), (.16, .14), (.22, -.08), (.14, -.34), (-.03, -.46)]
    k = len(pr) // 2
    V = [(x0 + a, s * .022, z0 + b) for s in (-1, 1) for a, b in pr]
    Q.add(V, [(i, i + 1, 10 - i, 11 - i) for i in range(5)] + [(12 + 11 - i, 12 + 10 - i, 12 + i + 1, 12 + i) for i in range(5)] + [(i, 12 + i, 12 + (i + 1) % 12, (i + 1) % 12) for i in range(12)], M['ferro'])
    for i in range(6):
        z = z0 - .30 + i * .080
        Q.box((x0 + .14, -.02, z), (x0 + .34, .02, z + .045), M['ferro'])
    Q.box((x0 - .16, -.02, z0 - .14), (x0 + .10, .02, z0 - .08), M['ferro'])
    Q.done('ferro')
    lathe([(.05, 0), (.035, .10), (.06, .16), (.0, .22)], (-L / 2 + .04, 0, gun(0) - .02), M['ferro'], g, 7)      # ともの飾り
    D = Lump()                                         # 前後のふた板と、金のふちどり
    for a, b in ((.70, .90), (.10, .26)):
        for t0, t1 in zip(np.linspace(a, b, 4)[:-1], np.linspace(a, b, 4)[1:]):
            p = [((t - .5) * L, s * (half(t) - .05) + skew(t), gun(t) + .02 + .05 * (s == 0)) for t in (t0, t1) for s in (-1, 0, 1)]
            D.add(p, [(0, 3, 4, 1), (1, 4, 5, 2)], M['nero'])
    D.done('coperta')
    if sedili:
        S = Lump()
        S.box((-.55, -.36, .10), (-.05, .42, .34), M[seat]); S.box((-.72, -.40, .10), (-.55, .46, .74), M[seat])
        S.box((-.75, -.42, .72), (-.52, .48, .78), M['oro'])
        for s in (-.25, .30):
            S.box((.45, s - .12, .08), (.72, s + .13, .27), M[seat])
        S.done('sedili')
        for s in (-1, 1):                              # 金の馬のような飾りは、玉で
            sphere((.15, s * .47 + .04, .40), .06, M['oro'], g, 7, 5)
    if forcola:
        tube([(-L * .24, -W * .82, .34), (-L * .24 + .04, -W * .86, .62), (-L * .24 - .03, -W * .92, .74)], .035, M['legno'], g, 6, taper=(1.2, .8))
        tube([(-L * .24 + .6, -W * 1.0 - 1.3, .02), (-L * .24, -W * .90, .72), (-L * .24 - .75, -W * .55, 1.35)], .022, M['legno'], g, 5)
    if cover:                                          # 青い雨よけ
        v = []
        for t in np.linspace(.24, .74, 6):
            b, x = half(t) + .05, (t - .5) * L
            v += [(x, b + skew(t), gun(t) - .06), (x, b * .6, gun(t) + .22), (x, -b * .6, gun(t) + .22), (x, -b + skew(t), gun(t) - .06)]
        mesh('telo', v, [(i * 4 + j, i * 4 + j + 1, i * 4 + j + 5, i * 4 + j + 4) for i in range(5) for j in range(3)], M['blu'], g, smooth=True)


# ================================================================ 本
def libro(L, M, T, w, d, h, c):
    """ねかせた本1冊。表紙2枚と背（手前）、紙の束"""
    L.box((-w / 2, -d / 2, 0), (w / 2, d / 2, h * .14), M[c], T=T, skip='-z'); L.box((-w / 2, -d / 2, h * .86), (w / 2, d / 2, h), M[c], T=T)
    L.box((-w / 2, -d / 2, h * .14), (w / 2, -d / 2 + .02, h * .86), M[c], T=T, skip='-z +z')
    L.box((-w / 2 + .012, -d / 2 + .02, h * .14), (w / 2 - .012, d / 2 - .012, h * .86), M['carta'], T=T, skip='-z +z -y')


def pila(M, L, x, y, z, n, r, w=.34, d=.26, hs=(.045, .09), yaw=0.0):
    """本の山。n 冊。少しずつずれてつみ重なる。戻り値は、てっぺんの高さ"""
    for i in range(n):
        h = r.uniform(*hs); s = r.uniform(.78, 1.1)
        T = Matrix.Translation((x + r.normal(0, .012), y + r.normal(0, .010), z)) @ Matrix.Rotation(yaw + r.normal(0, .10), 4, 'Z')
        libro(L, M, T, w * s, d * s, h, DORSI[int(r.integers(6))]); z += h
    return z


def fila(M, L, T, w, r, h=(.20, .30), d=.18):
    """立てた本の列。T の原点から +x へ、幅 w"""
    x = 0.0
    while x < w - .02:
        a, b = r.uniform(.045, .095), r.uniform(*h)
        L.box((x, 0, 0), (min(w, x + a) - .003, d, b), M[DORSI[int(r.integers(6))]], T=T, skip='-z')
        x += a


# ================================================================ 灯りと旗
def fanale(M, g, x, y, h=2.6, lit=False, z=0.0, watt=0, collide=True):
    """3つの灯りの、ばら色のガラスの街灯。白い石の台"""
    slab((x - .20, y - .20, z - .02), (x + .20, y + .20, z + .22), M['istria'], .03)
    lathe([(.11, .22), (.08, .30), (.055, .42), (.040, h - .55), (.07, h - .50), (.035, h - .44), (.03, h - .10)], (x, y, z), M['verde'], g, 8)
    for s in (-1, 0, 1):
        a, b = x + s * .30, h - .42 + (.30 if s == 0 else 0)
        if s:
            tube([(x, y, z + h - .62), (x + s * .20, y, z + h - .66), (a, y, z + b)], .016, M['verde'], g, 5)
        lathe([(.03, 0), (.075, .04), (.105, .26), (.115, .27)], (a, y, z + b), M['glow' if lit else 'ivory'], g, 6, smooth=False)
        lathe([(.13, .27), (.09, .34), (.02, .42), (0, .46)], (a, y, z + b), M['verde'], g, 6, smooth=False)
    if watt:
        kit.lamp_light((x, y - .1, z + h - .1), watt)
    if collide:
        rome.ccyl((x, y), .24)


def lanterna(M, g, x, y, z, lit=True, watt=0, s=1.0):
    """さげるランタン"""
    lathe([(0, -.20), (.07, -.19), (.095, -.02), (.10, 0)], (x, y, z), M['glow' if lit else 'ivory'], g, 6, smooth=False, sx=s, sy=s)
    lathe([(.12, 0), (.09, .06), (.02, .12), (0, .16)], (x, y, z), M['iron'], g, 6, smooth=False, sx=s, sy=s)
    if watt:
        kit.lamp_light((x, y - .12, z - .12), watt)


def bandiere(C, W, u, v, w=.95, h=1.4, cols=('#2F8F5B', '#FBF6EA', '#C8362F'), d=0):
    """壁から横へつき出した竿の、たて長の旗"""
    C.flag(W.p(u, v, .1 + d), W.p(u, v, .1 + d + w), h, cols)


def pic(name, w, h, draw, stain=.10):
    """看板の絵。draw(ImageDraw, w, h, Image) に描く。3倍で描いて縮める"""
    import bpy
    from PIL import Image, ImageDraw
    key = 've_' + name
    if key + '_m' in bl._mats:
        return bl._mats[key + '_m']
    im = Image.new('RGB', (w * 3, h * 3), '#FBF3DF')
    draw(ImageDraw.Draw(im), w * 3, h * 3, im)
    a = np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255
    b = bpy.data.images.new(key, w, h)
    b.pixels.foreach_set(np.concatenate([a[::-1], np.ones((h, w, 1), np.float32)], 2).ravel()); b.pack()
    return material(key + '_m', '#ffffff', image=b, stain=stain, grain=.03)


def font(px):
    from PIL import ImageFont
    for r, _, fs in os.walk('/usr/share/fonts'):
        for f in sorted(fs):
            if f in ('DejaVuSerif-Bold.ttf', 'LiberationSerif-Bold.ttf', 'LiberationSans-Bold.ttf', 'DejaVuSans-Bold.ttf'):
                return ImageFont.truetype(os.path.join(r, f), px)
    return ImageFont.load_default(px)


def insegna(text, bg='#FBF6EA', fg='#7A1F1A', w=320, h=72, edge=None):
    """白い地に黒いわくの、通りの名札（ニツィオレート）や看板"""
    def f(d, W, H, im):
        d.rectangle([0, 0, W, H], fill=bg)
        d.rectangle([12, 12, W - 12, H - 12], outline=edge or fg, width=8)
        q = font(int(H * .56)); b = d.textbbox((0, 0), text, font=q)
        q = font(int(H * .56 * min(1, (W - 90) / (b[2] - b[0])))); b = d.textbbox((0, 0), text, font=q)
        d.text(((W - b[2] - b[0]) / 2, (H - b[3] - b[1]) / 2), text, font=q, fill=fg)
    return pic('ins_' + text.replace(' ', '_'), w, h, f)


# ================================================================ 水路の家
def lontana(W, u, v, w, h, M, g, k=0, shut='verde', arch=0.0):
    """水路ぞいの、かんたんな窓。ガラスと白いふち、開いたよろい戸"""
    d = -.12
    mesh('glass', [W.p(u - w / 2, v, d), W.p(u + w / 2, v, d), W.p(u + w / 2, v + h, d), W.p(u - w / 2, v + h, d)], [(0, 1, 2, 3)], M[f'glass{k % 3}'], g, uvs=rome.UVQ)
    L = Lump()
    L.box(W.p(u - w / 2 - .10, v - .10, -.02), W.p(u + w / 2 + .10, v, .08), M['istria'])
    if arch:
        for a in (u - w / 2 - .09, u + w / 2):
            L.box(W.p(a, v, -.02), W.p(a + .09, v + h - arch, .03), M['istria'])
    else:
        L.box(W.p(u - w / 2 - .10, v + h, -.02), W.p(u + w / 2 + .10, v + h + .11, .04), M['istria'])
    if shut:
        for s in (-1, 1):
            a = u + s * (w / 2 + .03); L.box(W.p(a, v + .01, .03), W.p(a + s * w * .48, v + h - arch * .5, .07), M[shut])
    L.done('finestra')
    return dict(u0=u - w / 2, u1=u + w / 2, v0=v, v1=v + h, arch=arch, depth=.14)


def sponda(M, F, g, x, n, y0, case, seed=0):
    """水路の片がわの家なみ。x は岸、n は水のほう（1=東）。case=[(長さ, 高さ, 壁の色), …] を南から"""
    r = np.random.default_rng(seed)
    y = y0
    for i, (w, h, mat) in enumerate(case):
        o = (x, y) if n > 0 else (x, y + w)
        W = Wall((*o, 0), (n, 0, 0))
        k = max(1, round(w / 2.5)); us = [(j + .5) * w / k for j in range(k)]
        hs = [lontana(W, u, .75, .72, 1.15, M, g, k=i + j, shut=('verde', 'bruno', 'azzurro')[(i + seed) % 3]) for j, u in enumerate(us) if (j + i) % 3 != 1]
        hs += [lontana(W, u, 3.35, .80, 1.45, M, g, k=i + j + 1, shut=None if i % 2 else ('verde', 'bruno', 'azzurro')[(i + seed) % 3], arch=.36 if i % 2 else 0) for j, u in enumerate(us)]
        for j, u in enumerate(us):                     # 水からじかに入る戸
            if (j + i) % 3 == 1:
                mesh('buio', [W.p(u - .55, Z, -.3), W.p(u + .55, Z, -.3), W.p(u + .55, 1.55, -.3), W.p(u - .55, 1.55, -.3)], [(0, 1, 2, 3)], M['bruno'], g)
                hs.append(dict(u0=u - .55, u1=u + .55, v0=Z - .1, v1=1.55, arch=.5, depth=.32, sill=False))
                L = Lump()
                for a in (u - .68, u + .55):
                    L.box(W.p(a, Z - .1, -.02), W.p(a + .13, 1.05, .05), M['istria'])
                L.box(W.p(u - .72, Z - .1, 0), W.p(u + .72, Z + .12, .34), M['istria']); L.done('portacqua')
        casa(M, g, o, (n, 0), w, h, hs, mat, base=Z - .1, corner=False, fine=False)
        for u in us[:: 2]:                              # 窓辺の花
            for j in range(3):
                q = W.p(u - .28 + j * .28, 3.30 + r.uniform(0, .1), .14)
                F.card(q, Vector((n, -.9, .45)), .42, ('geranium', 'boug_a')[(i + seed) % 2], ref=W.p(u, 3.2, -.2), sway=.25)
        y += w
    return y


def ponticello(M, g, x0, x1, y, h=.75, t=1.0, mat='mattone'):
    """水路の奥の、小さな橋（渡れない）"""
    n = 12; c, r = (x0 + x1) / 2, (x1 - x0) / 2
    top = lambda x: .25 + h * (1 - ((x - c) / r) ** 2)  # noqa: E731
    giu = lambda x: Z + (h - .02 - Z) * math.sqrt(max(0, 1 - ((x - c) / (r - .3)) ** 2)) if abs(x - c) < r - .3 else Z - .1  # noqa: E731
    v = []
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        v += [(x, y, giu(x)), (x, y, giu(x) * .75 + top(x) * .25), (x, y, top(x)), (x, y - .05, top(x)), (x, y - .05, top(x) + .10), (x, y + t, top(x) + .10)]
    q = lambda k: [(i * 6 + k, i * 6 + 6 + k, i * 6 + 7 + k, i * 6 + 1 + k) for i in range(n)]  # noqa: E731
    mesh('pt', v, q(0) + q(3) + q(4), M['istria'], g); mesh('pt', v, q(1), M[mat], g)
    L = Lump()
    for i in range(n + 1):                             # 鉄の手すり
        x = x0 + (x1 - x0) * i / n
        L.box((x - .015, y + .02, top(x) + .1), (x + .015, y + .05, top(x) + .72), M['iron'], skip='-z +z')
    L.done('ringhiera')
    tube([(x0 + (x1 - x0) * i / n, y + .035, top(x0 + (x1 - x0) * i / n) + .74) for i in range(n + 1)], .025, M['iron'], g, 5)


def scrostato(W, u, v, r, M, g, seed=0):
    """しっくいがはげて、れんがの見える所"""
    q = np.random.default_rng(seed); n = 13
    rr = [r * (1 + .32 * math.sin(k * 1.9 + seed) + q.uniform(-.14, .14)) for k in range(n)]
    for k, d, m in ((1.10, .004, 'istria_d'), (1.0, .008, 'zoc')):
        p = [W.p(u + math.cos(2 * math.pi * i / n) * rr[i] * k * 1.25, max(.02, v + math.sin(2 * math.pi * i / n) * rr[i] * k), d) for i in range(n)]
        mesh('scrostato', [W.p(u, v, d), *p], [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)], M[m], g)


def volta(M, g, x0, x1, ys, yn, zt, h, mat, lamp=True):
    """屋根の下の通り（ソトポルテゴ）。北は窓の無いれんがの壁、南はあいている。天井は太い木のはり"""
    L = x1 - x0
    N = Wall((x0, yn, 0), (0, -1, 0))
    lungo(lambda a, b: N.quad((a - x0, b - x0), (0, zt), 0, M['mattone'], g), x0, x1, 4.5)
    N.box((0, L), (0, .45), (0, .05), M['istria_d'], g)
    lungo(lambda a, b: mesh('soffitto', [(a, ys, zt), (b, ys, zt), (b, yn, zt), (a, yn, zt)], [(3, 2, 1, 0)], M['legno'], g), x0, x1, 4.5)
    T = Lump()
    for i in range(int(L / .62)):
        x = x0 + .35 + i * .62
        T.box((x - .07, ys, zt - .20), (x + .07, yn, zt), M['bruno'], skip='+z +y')
    T.box((x0, ys, zt - .10), (x1, ys + .14, zt + .02), M['bruno'])
    T.done('travi')
    for u in (L * .12, L * .5, L * .88):
        tube([(x0 + u, yn - .02, 2.95), (x0 + u, yn - .32, 3.02), (x0 + u, yn - .40, 2.92)], .016, M['iron'], g, 5)
        lanterna(M, g, x0 + u, yn - .40, 2.88, watt=30 if lamp else 0, s=1.25)
    rome.cbox((x0, yn), (x1, yn + 3))
