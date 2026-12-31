"""ミラノで共に使う、素材と部品。白とうすもも色の大理石、とがった塔、黄土色の家、鉄の手すり。
壁・窓・街灯などの作り方は、トリノの部品（cities/torino/comune.py）を、素材だけ替えて借りる。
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
from cities.torino import comune as T
from mathutils import Matrix, Vector

P = plan.load('plan')
Lump, put, slab, wslab, bench = R.Lump, R.put, R.slab, R.wslab, R.bench
lungo, finestra, porta, vaso, cassa, stesa, balcone, botte = B.lungo, B.finestra, B.porta, B.vaso, B.cassa, B.stesa, B.balcone, B.botte
vetro, fascia, muro, tetto, ringhiera, tavolino, lampione, binari = T.vetro, T.fascia, T.muro, T.tetto, T.ringhiera, T.tavolino, T.lampione, T.binari
alto = plan.ground


def begin(M, g):
    B.begin(M, g)
    m = material
    M['calce'] = m('mi_giallo', '#E6BE7C', '#D6A964', .8, stain=.40, stain_scale=.28, grain=.045, wear='#EED9AE', wear_amt=.4, bump=.25, bump_scale=5)      # ミラノの黄
    M['calce2'] = m('mi_avorio', '#F2E6D0', '#E2D2B6', .8, stain=.32, stain_scale=.25, grain=.035, wear='#D3C09E', wear_amt=.35, bump=.2, bump_scale=5)     # アーケードの、象牙色
    M['calce3'] = m('mi_rosso', '#C98468', '#B47056', .8, stain=.40, stain_scale=.28, grain=.045, wear='#DDB79C', wear_amt=.4, bump=.25, bump_scale=5)
    M['grigio'] = m('mi_grigio', '#BDB6B6', '#A69E9F', .8, stain=.36, stain_scale=.28, grain=.045, bump=.2)
    M['buia'] = m('mi_buia', '#8D7F84', '#776A70', .8, stain=.40, stain_scale=.28, grain=.05, bump=.25)                                  # 暗い通りの壁
    M['chianca'] = m('mi_pietra', '#DDD2C2', '#C7BAA7', 1.5, stain=.35, grain=.05, bump=.2)
    M['zoc'] = m('mi_zoc', '#A9A0A0', '#918889', 1.3, stain=.5, grain=.07, bump=.3)
    M['forte'] = R.masonry('mi_muro', '#A99E98', '#8F8480', .82, .36, .17, (.40, .37, .36), .012, warp=.03, scale=.8, stain=.5, stain_scale=.28, grain=.08, bump=.3)
    M['candoglia'] = m('mi_candoglia', '#F3EAE2', '#E3D3CB', .9, stain=.16, stain_scale=.30, grain=.05, wear='#E8CFC4', wear_amt=.30, bump=.25, bump_scale=5)  # 大聖堂の石
    M['candoglia_o'] = m('mi_candoglia_o', '#C9BDBB', '#B3A6A6', .9, stain=.20, stain_scale=.30, grain=.05, bump=.25)
    M['pilastro'] = m('mi_pilastro', '#B9A897', '#A08E7E', .6, stain=.45, stain_scale=.3, grain=.06, bump=.3)                          # 中の柱
    M['volta_i'] = m('mi_volta_i', '#7F7068', '#6A5C56', .5, stain=.40, stain_scale=.25, grain=.06, bump=.25)
    M['verde'] = m('mi_verde', '#4B6B58', '#3B5747', 3.0, stretch=(1, 1, .3), stain=.25, grain=.07)
    M['azzurro'] = M['verde']
    M['nero'] = m('mi_nero', '#33303A', '#28262F', 3.0, stain=.2, grain=.05)                       # アーケードの店の、黒いガラス
    M['ferro'] = m('mi_ferro', '#3B3F48', '#2E323A', 4.0, stain=.15, grain=.05)
    M['ferro_v'] = m('mi_ferro_v', '#8D8F96', '#74777F', 3.0, stain=.2, grain=.05)                  # ガラス屋根の、灰色の鉄
    M['noce'] = m('mi_noce', '#74492F', '#583522', 2.6, stretch=(1, 1, .3), stain=.3, grain=.09)
    M['noce_c'] = m('mi_noce_c', '#96613D', '#7A4A2D', 2.6, stretch=(1, 1, .3), stain=.3, grain=.09)
    M['ardesia'] = m('mi_coppo', '#8D5B49', '#74483A', 1.2, stain=.4, stain_scale=.4, grain=.12)
    M['oro'] = m('mi_oro', '#F2C657', '#D39E3A', 4.0, stain=.2, grain=.05)
    M['velluto'] = m('mi_velluto', '#8C2F3A', '#722430', 3.0, stain=.2, grain=.04)
    M['tram_g'] = m('mi_tram_g', '#EFB52F', '#DC9F20', 2.0, stain=.2, grain=.04)                     # 路面電車の黄
    M['tram_c'] = m('mi_tram_c', '#F4E8CE', '#E6D6B6', 2.0, stain=.2, grain=.04)
    M['crema'] = m('mi_crema', '#FBF1DC', '#EFE0C2', 6.0, stain=.1, grain=.03)
    M['pane'] = m('mi_pane', '#D9964C', '#B97434', 9.0, stain=.2, grain=.10)
    M['riso'] = m('mi_riso', '#F3C02F', '#E0A520', 14.0, stain=.1, grain=.16)
    M['carne'] = m('mi_carne', '#A9663C', '#8A4E2C', 9.0, stain=.2, grain=.10)
    M['bronzo'] = m('mi_bronzo', '#8A6440', '#6A4A30', 1.6, stain=.4, grain=.06)
    M['tela'] = m('mi_tela', '#F1E8D8', '#E0D3BD', 2.0, stain=.2, grain=.03)                         # 食卓の白い布
    M['ombra_f'] = m('mi_ombra_f', '#3A3A52', '#2C2C42', 2.0, stain=.2, grain=.05)                   # 画面を見あげる、みんなの影
    M['cera'] = m('mi_cera', '#F6EBD2', '#E9D8B4', 5.0, stain=.1, grain=.03)
    M['mare'] = M['flood'] = m('mi_acqua', '#2B3B58', '#22304A', .25, stretch=(1, 2.2, 1), stain=.2, stain_scale=.1, grain=.03)
    M['prato'] = m('mi_prato', '#5F7C48', '#4E683C', 2.0, stain=.35, grain=.12)
    M['lume'] = kit.glow('mi_lume', (1.0, .66, .30), 1.05)           # 灯りのついた窓
    M['lume_b'] = kit.glow('mi_lume_b', (.36, .56, 1.0), .60)        # 画面の明かりが映る窓
    M['faro'] = kit.glow('mi_faro', (1.0, .84, .60), 1.6)
    M['vetri'] = vetri()
    M['schermo'] = kit.glow('mi_schermo', (.16, .34, .78), .55)
    for i, (c, k) in enumerate((((.95, .30, .16), .75), ((.18, .36, .95), .75), ((.95, .68, .20), .85), ((.20, .62, .42), .65))):
        M[f'vetrata{i}'] = kit.glow(f'mi_vetrata{i}', c, k)
    return M


def vetri():
    """中の明かりで光る、色ガラス。小さなかけらごとに、色がちがう"""
    m = kit.glow('mi_vetri', (1.0, .62, .30), 1.0)
    if m.get('fatto'):
        return m
    m['fatto'] = 1; t = m.node_tree; e = next(n for n in t.nodes if n.type == 'EMISSION')
    g, mp, v, ed = (t.nodes.new(k) for k in ('ShaderNodeNewGeometry', 'ShaderNodeMapping', 'ShaderNodeTexVoronoi', 'ShaderNodeTexVoronoi'))
    mp.inputs['Scale'].default_value = (1, 1, .72); t.links.new(g.outputs['Position'], mp.inputs[0])
    v.inputs['Scale'].default_value = ed.inputs['Scale'].default_value = 4.2; ed.feature = 'DISTANCE_TO_EDGE'
    for k in (v, ed):
        t.links.new(mp.outputs[0], k.inputs['Vector'])
    s, r = t.nodes.new('ShaderNodeSeparateColor'), t.nodes.new('ShaderNodeValToRGB'); t.links.new(v.outputs['Color'], s.inputs[0]); t.links.new(s.outputs[0], r.inputs[0])
    r.color_ramp.interpolation = 'CONSTANT'; c = r.color_ramp.elements
    c[0].color = (1.0, .56, .16, 1); c[1].position = .34; c[1].color = (1.0, .78, .40, 1)
    for p_, q in ((.54, (.95, .20, .08, 1)), (.70, (.16, .34, 1.0, 1)), (.84, (1.0, .42, .10, 1)), (.93, (.12, .62, .36, 1))):
        c.new(p_).color = q
    a = t.nodes.new('ShaderNodeMapRange'); a.inputs[1].default_value, a.inputs[2].default_value = .02, .07; a.inputs[3].default_value, a.inputs[4].default_value = .10, 1.0
    t.links.new(ed.outputs['Distance'], a.inputs[0]); t.links.new(r.outputs[0], e.inputs[0]); t.links.new(a.outputs[0], e.inputs[1])
    return m


def dipinto(nome):
    """pittura.py の描いた看板の素材"""
    p = os.path.join(rome.PAINT, f'milano_{nome}.png')
    if not os.path.exists(p):
        plan.load('pittura').tutto()
    return material('mi_d_' + nome, '#ffffff', image=bpy.data.images.load(p, check_existing=True), stain=0, grain=.02)


def insegna(M, g, W, u, v, w, h, nome, d=.05, frame='oro'):
    return rome.picture(W, u, v, w, h, dipinto(nome), g, d, frame=M[frame])


def accesa(W, L, M, g, u, v, w, h, k=0, col='lume', **kw):
    """灯りのついた窓。わくは vetro と同じ"""
    q = dict(M); q['glass0'] = q['glass1'] = q['glass2'] = M[col]
    return vetro(W, L, q, g, u, v, w, h, k, **kw)


# ================================================================ とがった石の部品
def piramide(L, x, y, z, r, h, m, n=4, rot=math.pi / 4):
    P_ = [(x + math.cos(rot + 2 * math.pi * i / n) * r, y + math.sin(rot + 2 * math.pi * i / n) * r, z) for i in range(n)] + [(x, y, z + h)]
    L.add(P_, [(i, (i + 1) % n, n) for i in range(n)], m)


def guglia(M, L, x, y, z, h, w=.5, mat='candoglia', ricca=1, cima='palla'):
    """とがった塔。四角い柱 → 4つの小さな破風 → 細い八角の先。ricca=0 は遠くの物（面が少ない）"""
    m = M[mat]; a, b = w / 2, h * .40
    L.box((x - a, y - a, z), (x + a, y + a, z + b), m, skip='-z +z')
    L.box((x - a * 1.22, y - a * 1.22, z + b * .94), (x + a * 1.22, y + a * 1.22, z + b * 1.02), m, skip='-z')
    if ricca:
        for dx, dy in ((0, -1), (1, 0), (-1, 0)):               # 破風（南と東西）
            c = (x + dx * a * 1.18, y + dy * a * 1.18)
            tx, ty = -dy, dx; e = .55 if dx else 1.15               # 東西の破風は低く（正面から、四角い板に見えないように）
            L.add([(c[0] - tx * a * .95, c[1] - ty * a * .95, z + b), (c[0] + tx * a * .95, c[1] + ty * a * .95, z + b), (c[0], c[1], z + b + w * e), (x, y, z + b + w * 1.15)],
                  [(0, 1, 2), (1, 3, 2), (3, 0, 2)], m)
        if ricca > 1:
            for dx, dy in ((0, -1), (1, 0), (-1, 0)):           # くぼんだ細い窓の影
                c = (x + dx * (a + .004), y + dy * (a + .004)); tx, ty = -dy, dx
                q = [(-.22, .14), (.22, .14), (.22, .72), (0, .86), (-.22, .72)]
                L.add([(c[0] + tx * u * w, c[1] + ty * u * w, z + b * v) for u, v in q], [(0, 1, 2, 3, 4)], M['candoglia_o'])
    n = 8 if ricca > 1 else 6 if ricca else 4
    r0 = a * .92
    P_ = [(x + math.cos(math.pi / n + 2 * math.pi * i / n) * r0, y + math.sin(math.pi / n + 2 * math.pi * i / n) * r0, z + b * 1.02) for i in range(n)] + [(x, y, z + h)]
    L.add(P_, [(i, (i + 1) % n, n) for i in range(n)], m)
    if ricca:                                                   # 芽のかざり
        for j, t in enumerate((.26, .46, .64) if ricca > 1 else (.34, .60)):
            zz = z + b + (h - b) * t; rr = r0 * (1 - t) + .008
            for i in range(4):
                q = math.pi / 4 + i * math.pi / 2
                e = w * (.17 - .035 * j)
                piramide(L, x + math.cos(q) * rr, y + math.sin(q) * rr, zz - e * .3, e, e * 1.5, m, 3, q)
    if cima == 'palla':
        L.box((x - w * .10, y - w * .10, z + h * .965), (x + w * .10, y + w * .10, z + h * .965 + w * .20), m)


def ogiva(u0, u1, v0, spring, k=1.0, n=6):
    """とがったアーチの輪郭（左下から、上を通って右下へ）"""
    c, r = (u0 + u1) / 2, (u1 - u0) / 2
    R_ = r * (1 + k); a1 = math.acos((R_ - r) / R_)
    l = [(u0 + R_ - R_ * math.cos(a1 * i / n), spring + R_ * math.sin(a1 * i / n)) for i in range(n + 1)]
    return [(u0, v0), *l, *[(2 * c - a, b) for a, b in l[::-1][1:]], (u1, v0)]


def finestrone(M, L, W, u, v, w, h, mat='candoglia', luci=2, fondo='buio', d=.02, stipite=.14, k=1.0):
    """大聖堂の、とがった高い窓。奥の面と、石のわくと、細い桟と、上の花の輪"""
    sp = v + h - w * .5 * math.sqrt((1 + k) ** 2 - k ** 2)
    q = ogiva(u - w / 2, u + w / 2, v, sp, k)
    n = len(q); top = max(range(n), key=lambda i: q[i][1])
    L.add([W.p(a, b, d) for a, b in q], [tuple(range(n))[::-1]], M[fondo])
    s = stipite; o = ogiva(u - w / 2 - s, u + w / 2 + s, v - .02, sp, k)
    pts = [W.p(a, b, d + .10) for a, b in q] + [W.p(a, b, d + .10) for a, b in o] + [W.p(a, b, d - .02) for a, b in q] + [W.p(a, b, -.02) for a, b in o]
    f = []
    for i in range(n - 1):
        f += [(i, n + i, n + i + 1, i + 1), (2 * n + i, i, i + 1, 2 * n + i + 1), (n + i, 3 * n + i, 3 * n + i + 1, n + i + 1)]
    L.add(pts, [t[::-1] for t in f], M[mat])
    t = .035
    for i in range(1, luci):
        x = u - w / 2 + w * i / luci
        L.box(W.p(x - t, v, d), W.p(x + t, sp + w * .22, d + .06), M[mat])
    L.box(W.p(u - w / 2, sp - .03, d), W.p(u + w / 2, sp + .03, d + .05), M[mat])
    L.box(W.p(u - w / 2 - s - .05, v - .16, -.02), W.p(u + w / 2 + s + .05, v, d + .16), M[mat])
    return dict(sp=sp, top=q[top][1])


def ghimberga(M, L, W, u0, u1, v, h, d=.16, mat='candoglia'):
    """窓や戸口の上の、とがった三角のかざり"""
    c = (u0 + u1) / 2; s = .13
    a, b, t = W.p(u0, v, d), W.p(u1, v, d), W.p(c, v + h, d)
    ai, bi, ti = W.p(u0 + s * 1.9, v + s * .8, d), W.p(u1 - s * 1.9, v + s * .8, d), W.p(c, v + h - s * 2.6, d)
    k = lambda p: p - W.n * (d + .02)  # noqa: E731
    L.add([a, b, t, ai, bi, ti, k(a), k(b), k(t)], [(0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5), (0, 2, 8, 6), (2, 1, 7, 8)], M[mat])


def traforo(M, L, W, u0, u1, v, h=.62, passo=.42, mat='candoglia', d=.06, denti=True):
    """すかし彫りの手すり。上に小さな三角がならぶ"""
    n = max(1, round((u1 - u0) / passo)); p = (u1 - u0) / n; m = M[mat]
    lungo(lambda a, b: L.box(W.p(a, v, -d), W.p(b, v + .10, d), m), u0, u1, 6.0)
    lungo(lambda a, b: L.box(W.p(a, v + h - .10, -d), W.p(b, v + h, d), m), u0, u1, 6.0)
    for i in range(n + 1):
        u = u0 + p * i
        L.box(W.p(u - .035, v + .10, -d * .8), W.p(u + .035, v + h - .10, d * .8), m, skip='-z +z')
    if denti:
        for i in range(n):
            u = u0 + p * (i + .5)
            L.add([W.p(u - p * .42, v + h, d * .7), W.p(u + p * .42, v + h, d * .7), W.p(u, v + h + p * .85, 0), W.p(u - p * .42, v + h, -d * .7), W.p(u + p * .42, v + h, -d * .7)],
                  [(0, 1, 2), (4, 3, 2), (1, 4, 2), (3, 0, 2)], m)


# ================================================================ 夜のみんな
def ombra_di_cane(M, g, x, y, yaw, h, razza, mat='ombra_f'):
    """うしろから見た、すわった犬の影。面はごく少なく（1匹 190ほど）。razza で耳としっぽが変わる"""
    n = len(bl.GROUPS.get(g, [])); m = M[mat]
    lathe([(.0, 0), (.27, .02), (.30, .16), (.25, .36), (.16, .54), (.12, .60)], (0, .02, 0), m, g, 9, sy=.92)
    sphere((0, -.05, .76), .185, m, g, 9, 6, (1.06, 1.05, .95)); sphere((0, -.22, .70), .10, m, g, 6, 4, (.9, 1.1, .8))
    for k in (-1, 1):
        if razza % 3 == 0:                          # 立ち耳
            mesh('or', [(k * .06, -.02, .90), (k * .19, -.02, .84), (k * .15, .04, .86), (k * .155, -.02, 1.02)], [(0, 1, 3), (1, 2, 3), (2, 0, 3)] if k > 0 else [(1, 0, 3), (2, 1, 3), (0, 2, 3)], m, g)
        else:                                       # たれ耳
            sphere((k * .19, 0, .74 if razza % 3 == 1 else .80), .075, m, g, 6, 4, (.55, .9, 1.7 if razza % 3 == 1 else 1.1))
    tube([(0, .24, .08), (.10, .38, .10), (.16, .44, .22 + .1 * (razza % 2))], .045, m, g, 4, taper=(1, .4))
    kit.place(bl.GROUPS[g][n:], (x, y, 0), yaw, h)


def folla(M, g, posti, h=(.62, .92), mat='ombra_f', seed=0, guarda=None):
    """画面を見あげる、みんなの影。guarda は見ている点"""
    r = np.random.default_rng(seed)
    for x, y in posti:
        yaw = math.atan2(guarda[0] - x, -(guarda[1] - y)) if guarda else r.normal(0, .2)
        ombra_di_cane(M, g, x, y, yaw + r.normal(0, .08), r.uniform(*h), int(r.integers(6)), mat)


# ================================================================ 屋根のある暗い通り（時刻のちがう場所をつなぐ）
def passaggio(M, F, C, g, V, yest, mat='buia', facciata='calce', manifesti=('manifesto', 'manifesto'), watt=24):
    """東西にのびる通り。V=dict(x0,x1,ys,yn,z,h)。yest は、東の場所の北の壁の y。南は作らない（カメラが横から見る）"""
    x0, x1, ys, yn, zt, h = V['x0'], V['x1'], V['ys'], V['yn'], V['z'], V['h']
    L = x1 - x0; q = Lump()
    N = Wall((x0, yn, 0), (0, -1, 0))
    d = porta(N, L / 2, 1.3, 2.4, M, g, 'verde', arch=.5)
    facade(N, L, zt, [d], M[mat], g, base=.6); facade(N, L, .6, [d], M['zoc'], g, plain=True)
    n = 3
    for i in range(n + 1):                         # アーチの骨
        x = x0 + .22 + (L - .44) * i / n
        box((x - .20, yn - .20, 0), (x + .20, yn, zt - 1.0), M['chianca'], g)
        Q = [(yn - .10 - (yn - .10 - ys) * t, zt - 1.0 + .90 * math.sin(math.pi * min(1, t * 1.7) / 2)) for t in np.linspace(0, 1, 9)]
        v, f = [], []
        for y, z in Q:
            v += [(x - .19, y, z), (x + .19, y, z), (x + .19, y, zt), (x - .19, y, zt)]
        for k in range(8):
            a, b = k * 4, k * 4 + 4
            f += [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1), (a + 3, a, b, b + 3)]
        mesh('costola', v, f, M['chianca'], g)
    mesh('soffitto', [(x0, ys, zt), (x1, ys, zt), (x1, yn, zt), (x0, yn, zt)], [(3, 2, 1, 0)], M[mat], g)
    S = Wall((x0, ys, 0), (0, -1, 0))
    muro(M, g, S, L, h, [accesa(S, q, M, g, u, 4.75, .85, 1.1, i) if i != 1 else vetro(S, q, M, g, u, 4.75, .85, 1.1, i) for i, u in enumerate((1.7, 5.0, 8.3))], facciata, zoc=0, base=zt)
    S.box((0, L), (zt - .02, zt + .24), (-.02, .07), M['chianca'], g)
    tetto(M, g, S, 0, L, h)
    for x, nx, m in ((x1, 1, 'calce3'), (x0, -1, 'calce2')):         # 口の上の壁
        E = Wall((x, ys if nx > 0 else yn, 0), (nx, 0, 0)); w = yn - ys
        muro(M, g, E, w, h, [vetro(E, q, M, g, u, 4.75, .85, 1.1, i) for i, u in enumerate((1.8, 4.6))], m, zoc=0, base=zt)
        E.box((0, w), (zt - .02, zt + .24), (-.04, .07), M['chianca'], g)
    if yest > yn + .3:
        D = Wall((x1, yn, 0), (1, 0, 0)); muro(M, g, D, yest - yn, h, [], 'calce3')
    q.done('passaggio')
    for u in (1.4, L - 1.4):
        rome.lantern(N, u, 2.6, M, g)
        lathe([(.040, -.12), (.070, .04)], N.p(u, 2.50, .34), M['glow'], g, 6, smooth=False)
        kit.lamp_light((x0 + u, yn - .55, 2.4), watt)
    for u, nome in zip((2.55, L - 2.55), manifesti):
        rome.picture(N, u, .95, .72, .99, dipinto(nome), g, .03, frame=M['noce'])
    rome.cbox((x0, yn), (x1, yn + 6)); rome.cbox((x1, yn - .05), (x1 + .25, max(yest, yn + .2)))


def fermata_m(M, g, x, y):
    """路面電車の停留所。黄色い札"""
    lathe([(.16, 0), (.16, .08), (.07, .14), (.045, .30), (.040, 2.45), (.07, 2.50), (0, 2.58)], (x, y, 0), M['ferro'], g, 9)
    rome.picture(Wall((x, y - .05, 0), (0, -1, 0)), 0, 1.62, .66, .66, dipinto('tram'), g, .03, frame=M['tram_g'])
    rome.ccyl((x, y), .22)
