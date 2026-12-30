"""川べりの遊歩道・テヴェレ川・羽の犬の橋、それと川の遠景。
東の広場から来たフランクが、並木の下を西へ歩き、橋を渡って城へ向かう。どこに立っても、川と橋の向こうに城が見えるようにする。

岸のふちは y=23.1。カメラは低い（3.35m）ので、岸が川の方へ張り出すほど水面が隠れる。そこで、店や木を置く所だけを
台（y=25.9 まで）にして、あいだは岸を切り、水と向こう岸がよく見える「窓」にしてある。
"""
from __future__ import annotations
import math
from contextlib import contextmanager
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, material
from foliage import Foliage

G = 'river'
BX = -12.0                    # 橋のまん中
WZ = -2.6                     # 水面
YS, YN = 25.9, 42.5           # 南の岸（台のふち）と北の岸
EDGE = 23.1                   # 台のない所の、岸のふち
XE = 8.0                      # 東の岸（道の下を川がくぐる）
XW = -23.1                    # 城へつづく通路の東の面
PADS = ((4.6, XE), (-4.7, -1.1), (-23.1, -19.4))   # 台: 花の車、古本の屋台、西のすみ
HEAD = (-17.0, -7.0)          # 橋のたもと
ARCH = ((25.9, 29.25, .72), (30.55, 36.25, .42), (37.55, 40.9, .72))   # 橋の3つの口（南, 北, 口のてっぺんから床までの厚み）
STAIR = (-1.55, -5.60)        # 北の岸の石段: 上の口（東）から、舟着き場へ（西）
STAT = (26.4, 29.9, 33.4, 36.9, 40.4)             # 像の並び。2つめと4つめは橋脚の真上、3つめは大きな口の要石の上


# ================================================================ 素材
def masonry(name, base, var, w=.86, h=.40, tone=.13, joint=(.56, .49, .43), size=.012, wet=False, drip=.0, warp=.030, **k):
    """石積み。目地と石ごとの色のちがいを、形ではなく絵として入れる（面を増やさずに済む）。
    壁は x か y のどちらかが一定なので、x+y をそのまま横の目盛りにすれば、どちらを向いた壁にも使える"""
    m = material(name, base, var, **k)
    if m.get('ms'):
        return m
    m['ms'] = 1
    t = m.node_tree
    N = bl.Nodes(t)
    bs = next(n for n in t.nodes if n.type == 'BSDF_DIFFUSE')
    col = bs.inputs[0].links[0].from_socket
    geo, sp = N.new('ShaderNodeNewGeometry'), N.new('ShaderNodeSeparateXYZ')
    N.link(geo.outputs['Position'], sp.inputs[0])

    def op(kind, a, b=None, c=None):
        n = N.new('ShaderNodeMath', operation=kind)
        for s, v in zip(n.inputs, (a, b, c)):
            if v is None:
                continue
            if hasattr(v, 'links'):
                N.link(v, s)
            else:
                s.default_value = v
        return n.outputs[0]

    def noise(scale, stretch=(1, 1, 1), detail=4.0):
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch
        N.link(geo.outputs['Position'], mp.inputs[0])
        n = N.new('ShaderNodeTexNoise', i_Scale=scale, i_Detail=detail, i_Roughness=.62)
        N.link(mp.outputs[0], n.inputs[0])
        return n.outputs[0]

    def ramp(v, a, b, c=0.0, d=1.0):
        r = N.new('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        for s, q in zip(r.inputs, (v, a, b, c, d)):
            if hasattr(q, 'links'):
                N.link(q, s)
            else:
                s.default_value = q
        return r.outputs[0]
    wob = noise(1.7)
    u = op('ADD', op('ADD', sp.outputs[0], sp.outputs[1]), op('MULTIPLY', op('SUBTRACT', wob, .5), warp * 3))
    v = op('ADD', sp.outputs[2], op('MULTIPLY', op('SUBTRACT', noise(1.3), .5), warp * 2))
    cv = N.new('ShaderNodeCombineXYZ'); N.link(u, cv.inputs[0]); N.link(v, cv.inputs[1])
    br = N.new('ShaderNodeTexBrick', offset=.5, squash=1.0)
    N.link(cv.outputs[0], br.inputs['Vector'])
    for q, val in (('Color1', (1.06, 1.04, 1.0, 1)), ('Color2', (1 - tone, 1 - tone * 1.1, 1 - tone * 1.2, 1)), ('Mortar', (*joint, 1)), ('Scale', 1.0), ('Mortar Size', size),
                   ('Mortar Smooth', .5), ('Bias', -.1), ('Brick Width', w), ('Row Height', h)):
        br.inputs[q].default_value = val
    col = bl._mix(N, 1.0, col, br.outputs[0], 'MULTIPLY')
    if drip:  # 上の縁から垂れた雨だれ
        s = op('MULTIPLY', ramp(noise(1.0, (2.6, 2.6, .16), 5), .50, .72), drip)
        col = bl._mix(N, s, col, bl._mix(N, 1.0, col, (.60, .54, .48), 'MULTIPLY'))
    if wet:  # 水ぎわ: ぬれた黒い帯と、その上の苔
        z = op('ADD', sp.outputs[2], op('MULTIPLY', op('SUBTRACT', noise(2.2), .5), .42))
        moss = op('MULTIPLY', ramp(z, WZ + 1.15, WZ + .55), ramp(noise(3.1), .42, .60))
        col = bl._mix(N, op('MULTIPLY', moss, .75), col, bl.lin('#7E8A52'))
        col = bl._mix(N, ramp(z, WZ + .62, WZ + .38), col, bl._mix(N, 1.0, col, (.40, .46, .38), 'MULTIPLY'))
    N.link(col, bs.inputs[0])
    return m


def mats(M):
    m = material
    M['bank'] = masonry('rv_bank', '#DCC9A6', '#C3AB82', 1.05, .46, .17, wet=True, drip=.55, scale=.8, stain=.5, stain_scale=.35, grain=.07, bump=.3)      # 岸の石積み
    M['pier'] = masonry('rv_pier', '#EBDCC0', '#D9C5A0', .92, .40, .13, wet=True, drip=.40, scale=.8, stain=.40, stain_scale=.3, grain=.05, bump=.2)      # 橋の側面
    M['pass'] = masonry('rv_pass', '#D9A273', '#C28658', .46, .17, .20, (.72, .62, .52), .010, drip=.35, warp=.02, scale=.7, stain=.55, stain_scale=.25, grain=.09, wear='#E6CBA4', wear_amt=.55, bump=.3)
    M['pass_w'] = masonry('rv_pass_w', '#D9A273', '#C28658', .46, .17, .20, (.72, .62, .52), .010, wet=True, drip=.35, warp=.02, scale=.7, stain=.55, stain_scale=.25, grain=.09, wear='#E6CBA4', wear_amt=.55, bump=.3)
    M['plank'] = m('rv_plank', '#C79E6C', '#A87E50', 2.6, stretch=(1, 1, .4), stain=.35, grain=.10)      # 舟と桟橋の、日に焼けた板
    M['straw'] = m('rv_straw', '#E7C883', '#CFA962', 7.0, stain=.2, grain=.12)
    M['gilt'] = m('rv_gilt', '#EDB94E', '#CB9433', 3.0, stain=.22, grain=.05)     # 像の持ち物の金
    M['pupil'] = m('rv_pupil', '#6F6257', '#5B5048', 6.0, stain=.1, grain=.04)       # 像のひとみ（彫りこんだ影の色）
    M['flood'] = m('rv_flood', '#58A09A', '#3F8488', .25, stretch=(1, 2.2, 1), stain=.2, stain_scale=.1, grain=.03)   # 下見用の水（ゲームでは別に描く）
    M['pass_d'] = m('rv_pass_d', '#B98058', '#9F6843', .6, stain=.55, stain_scale=.25, grain=.10)
    M['deep'] = m('rv_deep', '#3B3630', '#2C2824', 1.0, stain=.3, grain=.08)                                        # 口の奥の暗がり
    return M


# ================================================================ 小道具
@contextmanager
def put(p, yaw=0.0, s=1.0):
    """この中で原点に作った物を、まとめて p へ置く（葉のカードは動かないので、街の座標で置くこと）"""
    n = len(bl.GROUPS.get(G, []))
    yield
    kit.place(bl.GROUPS[G][n:], p, yaw, s)


def slab(a, b, mat, ch=.03, under=False, name='slab'):
    """上の角だけを面取りした石。ふつうの丸め（box の bevel）の5分の1の面で済む。under=True は、下の角も落とす。底は作らない"""
    (x0, y0, z0), (x1, y1, z1) = np.minimum(a, b), np.maximum(a, b)
    R = ([(ch, z0), (0, z0 + ch)] if under else [(0, z0)]) + [(0, z1 - ch), (ch, z1)]
    v = [(x, y, z) for e, z in R for x, y in ((x0 + e, y0 + e), (x1 - e, y0 + e), (x1 - e, y1 - e), (x0 + e, y1 - e))]
    f = [(i * 4 + k, i * 4 + (k + 1) % 4, i * 4 + 4 + (k + 1) % 4, i * 4 + 4 + k) for i in range(len(R) - 1) for k in range(4)]
    f.append(tuple(range(len(v) - 4, len(v))))
    return mesh(name, v, f, mat, G)


def wslab(W, us, vs, ds, mat, ch=.03, under=False):
    """slab を、壁の座標で"""
    return slab(W.p(us[0], vs[0], ds[0]), W.p(us[1], vs[1], ds[1]), mat, ch, under)


def low_wall(a, b, M, h=.46, t=.32, foot=-.05, ends=(1, 1)):
    """低い石の手すり壁（x か y に平行なもの）。ends は、笠の石を両はしで少しはり出すか（つなげて並べるときは 0。重なると黒く焼ける）"""
    (x0, y0), (x1, y1) = np.minimum(a, b), np.maximum(a, b)
    along = x1 - x0 > y1 - y0
    e0, e1 = .05 * ends[0], .05 * ends[1]
    k = t / 2 + .05
    if along:
        box((x0, y0 - t / 2, foot), (x1, y1 + t / 2, h + .01), M['trav'], G, skip='-z +z')
        slab((x0 - e0, y0 - k, h), (x1 + e1, y1 + k, h + .13), M['trav'], .035, under=True)
    else:
        box((x0 - t / 2, y0, foot), (x1 + t / 2, y1, h + .01), M['trav'], G, skip='-z +z')
        slab((x0 - k, y0 - e0, h), (x1 + k, y1 + e1, h + .13), M['trav'], .035, under=True)


def long_wall(a, b, step, M, **k):
    """low_wall を、つなげて長く"""
    a, b = np.array(a, float), np.array(b, float)
    n = max(1, round(float(np.linalg.norm(b - a)) / step))
    for i in range(n):
        low_wall(tuple(a + (b - a) * i / n), tuple(a + (b - a) * (i + 1) / n), M, ends=(i == 0, i == n - 1), **k)


class Lump:
    """小さな箱や板をたくさん集めて、1つの形にする（本・木枠・花びん台など）"""

    def __init__(self):
        self.v, self.f, self.i, self.m = [], [], [], []

    def add(self, pts, faces, m):
        k = len(self.v)
        if m not in self.m:
            self.m.append(m)
        self.v += [tuple(p) for p in pts]
        self.f += [tuple(k + i for i in q) for q in faces]
        self.i += [self.m.index(m)] * len(faces)

    def box(self, a, b, m, skip='', T=None):
        (x0, y0, z0), (x1, y1, z1) = np.minimum(a, b), np.maximum(a, b)
        P = [Vector((x, y, z)) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)]
        q = {'-z': (0, 2, 3, 1), '+z': (4, 5, 7, 6), '-y': (0, 1, 5, 4), '+y': (2, 6, 7, 3), '-x': (0, 4, 6, 2), '+x': (1, 3, 7, 5)}
        self.add([T @ p for p in P] if T else P, [f for k, f in q.items() if k not in skip.split()], m)

    def quad(self, pts, m):
        self.add(pts, [(0, 1, 2, 3)], m)

    def done(self, name):
        return mesh(name, self.v, self.f, self.m, G, mat_ids=self.i)


def ring(c, r, w, n, mat, axis='y', k=4, name='ring'):
    """輪（車輪・もやいの輪・鍵の頭）。axis は輪の軸"""
    P = []
    for i in range(n):
        a = 2 * math.pi * i / n
        d = Vector((math.cos(a), 0, math.sin(a))) if axis == 'y' else Vector((math.cos(a), math.sin(a), 0))
        P.append(Vector(c) + d * r)
    return outward(tube(P, w, mat, G, k, closed=True, name=name))


def outward(o):
    """閉じた形の面を、すべて外向きにそろえる"""
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free()
    return o


def pot(M, x, y, z, r, h, mat='terra', seg=9):
    """鉢と花おけ。中は、葉の下の土だけ"""
    lathe([(r * .70, 0), (r * .92, h * .80), (r * 1.06, h * .82), (r * 1.06, h), (r * .84, h), (0, h * .90)], (x, y, z), M[mat], G, seg)


def bucket(M, x, y, z, r, h, mat, seg=6):
    lathe([(r * .72, 0), (r, h), (0, h * .80)], (x, y, z), M[mat], G, seg)


def lamp(M, x, y, h=2.75, z=0.0):
    """川べりの街灯。四角い灯りの、ローマふう"""
    lathe([(.17, 0), (.16, .10), (.10, .17), (.085, .46), (.05, .56), (.040, h - .62), (.085, h - .55), (.055, h - .50)], (x, y, z), M['iron'], G, 7)
    L = Lump()
    q = lambda r, zz: [(x + sx * r, y + sy * r, z + zz) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]  # noqa: E731
    F_ = [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)]
    L.add(q(.085, h - .50) + q(.135, h - .06), F_, M['ivory'])
    L.add(q(.175, h - .06) + q(.055, h + .10), F_, M['iron']); L.add(q(.060, h + .10) + q(.0, h + .24), F_, M['iron'])
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        a, b = Vector((x + sx * .088, y + sy * .088, z + h - .50)), Vector((x + sx * .140, y + sy * .140, z + h - .06))
        w = Vector((.020 * -sx, 0, 0)); d = Vector((0, .020 * -sy, 0))
        L.add([a, a + w, b + w, b], [(0, 1, 2, 3) if sy < 0 and sx < 0 or sy > 0 and sx > 0 else (3, 2, 1, 0)], M['iron'])
        L.add([a, a + d, b + d, b], [(3, 2, 1, 0) if sy < 0 and sx < 0 or sy > 0 and sx > 0 else (0, 1, 2, 3)], M['iron'])
    L.done('lantern')


def trim():
    """本当の画面に、決して写らない面を捨てる。
    bake.py の cull はカメラの場所だけを見て、向きと画角を見ない（城の広場からふり返った面まで残ってしまう）。
    街歩きのカメラは向きが決まっているので、ここで先に落とす。左右44度は、横長の画面（最大36度）に、動きのおくれの分を足した広さ"""
    E, D = [], []
    for zid in plan.AREAS[G]['seen']:
        for x, y in plan._grid(plan.zone(zid), 2.0):
            for d, h in ((7.9, 3.35), (6.6, 2.6), (8.6, 3.0)):
                e, a = plan.follow(zid, x, y, d, h)
                q = math.atan2(a[0] - e[0], a[1] - e[1])
                E.append(e); D.append((math.sin(q), math.cos(q)))
    E, D, A = np.array(E, np.float32), np.array(D, np.float32), np.array(plan.eyes(G) + EYES, np.float32)
    top = A[A[:, 2] > 4]                            # 橋の盤を見おろす、対局のカメラ
    axis = np.array((BX, 34.6, 0), np.float32) - top; axis /= np.linalg.norm(axis, axis=1)[:, None]
    tw, tu, td = math.tan(math.radians(44)), math.tan(math.radians(27)), math.tan(math.radians(36))
    w = lambda d: min(1.5, max(.42, 6 / max(d, 1)))  # noqa: E731
    away, big = {}, []
    for o in bl.GROUPS[G]:
        me, m = o.data, o.matrix_world
        if 'part' in o or not len(me.polygons):
            continue
        n = np.empty(len(me.polygons) * 3, np.float32); me.polygons.foreach_get('normal', n); n = n.reshape(-1, 3)
        c = np.empty(len(me.polygons) * 3, np.float32); me.polygons.foreach_get('center', c); c = c.reshape(-1, 3)
        R = np.array(m.to_3x3(), np.float32); k = abs(np.linalg.det(R)) ** (1 / 3)
        if o.name.startswith('facade_rv'):          # 口の奥行きの面は、裏向きに作られている
            me.flip_normals(); n = -n
        n, c = n @ (R / k).T, c @ R.T + np.array(m.translation, np.float32)
        P, own, rad = [], [], []                    # 面の上の点。大きな面は、ふちの点でも確かめる
        for q in me.polygons:
            co = [me.vertices[v].co for v in q.vertices]
            r = max((v - q.center).length for v in co) * k
            t = [q.center]
            if r > .35:
                t += [u.lerp(v, f) for u, v in zip(co, co[1:] + co[:1]) for f in (0, .25, .5, .75)]
                r = .12
            P += [(m @ v)[:] for v in t]; own.append(len(t)); rad += [r] * len(t)
        at, g = np.r_[0, np.cumsum(own)[:-1]], np.array(rad, np.float32)[:, None]
        d = np.array(P, np.float32)[:, None] - E[None]
        fw = d[..., 0] * D[:, 0] + d[..., 1] * D[:, 1]
        sd = np.abs(d[..., 0] * D[:, 1] - d[..., 1] * D[:, 0])
        see = (fw + g > 0) & (sd < (fw + g) * tw + g) & (d[..., 2] < (fw + g) * tu + g) & (d[..., 2] > -(fw + g) * td - g)
        mid = (sd < fw * .30 + g) & (d[..., 2] > -fw * .42 - g)
        r = np.minimum.reduceat(np.where(see, np.linalg.norm(d, axis=2) * np.where(mid, 1, 1.6), 1e3), at, 0)      # 画面のはしにしか写らない物は、遠いのと同じに見る
        r = np.where(np.einsum('ijk,ik->ij', c[:, None] - E[None], n) < 0, r, 1e3)              # 表がこちらを向いているときだけ
        q = c[:, None] - top[None]
        duel = (c[:, 2] > -.4) & ((np.einsum('ijk,ik->ij', q, n) < 0) & (np.einsum('ijk,jk->ij', q, axis) > .72 * np.linalg.norm(q, axis=2))).any(1)
        ok = (r.min(1) < 900) | duel
        away[o] = set(np.nonzero(~ok)[0].tolist())
        for i, q in enumerate(me.polygons):
            if ok[i] and not duel[i] and q.area * k * k > .2:
                big.append((o, i, [Vector(c[i]).lerp(Vector(P[j]), .9) for j in range(at[i], at[i] + own[i])], Vector(n[i]), r[i]))
        # 絵の細かさは「いちばん近いカメラ」で決まる（bake.py）。だが、そのカメラに写らない物も多い。
        # 本当に写るときの遠さとくらべて、もらいすぎの物は、名前を roof_ にして細かさを下げる（bake.py は roof を .55 倍にする）
        far = float(np.sort(r.min(1))[len(r) // 20])
        q = c[:, None] - A[None]
        if not o.name.startswith(('stall', 'cart', 'easel')) and w(far) < .74 * w(np.where(np.einsum('ijk,ik->ij', q, n) < 0, np.linalg.norm(q, axis=2), 99).min()):
            o.name = 'roof_' + o.name
    # 大きな面だけは、ほかの物にかくれていないかも確かめる（橋の西がわなど）。床も目かくしになる
    V, Fc = [], []
    for o in bl.GROUPS[G]:
        if 'part' not in o:
            k = len(V)
            V += [o.matrix_world @ v.co for v in o.data.vertices]; Fc += [[k + i for i in q.vertices] for q in o.data.polygons]
    for q in plan.AREAS[G]['floors']:
        x0, x1, y0, y1 = q['rect']
        k = len(V)
        V += [Vector(p) for p in ((x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0))]; Fc.append([k, k + 1, k + 2, k + 3])
    tree = BVHTree.FromPolygons(V, Fc)
    Ev = [Vector(e) for e in E]

    def shown(pts, n, r):
        od = np.argsort(r)[:int((r < 900).sum())]
        for j in np.r_[od[:16], od[16:][::max(1, len(od) // 60)]]:
            for p in pts:
                p = p + n * .004
                d = Ev[j] - p
                if tree.ray_cast(p, d.normalized(), d.length - .01)[0] is None:
                    return True
        return False
    for o, i, pts, n, r in big:
        if not shown(pts, n, r):
            away[o].add(i)
    for o, bad in away.items():
        if bad:
            bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[bm.faces[i] for i in bad], context='FACES')
            bm.to_mesh(o.data); bm.free()


# ================================================================ 川と岸
def water():
    """水面は形だけ。色と波はゲームの側で描く"""
    xs, ys = np.linspace(-40, XE + .1, 33), np.linspace(YS - .3, YN + .1, 12)
    v = [(x, y, WZ) for y in ys for x in xs]
    n = len(xs)
    f = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(len(ys) - 1) for i in range(n - 1)]
    mesh('water', v, f, bl._mats['rv_flood'], G + '_water')


def chunks(a, b, step):
    """長い物は切り分ける。近い所だけ、細かい絵になる"""
    n = max(1, round((b - a) / step))
    q = np.linspace(a, b, n + 1)
    return list(zip(q[:-1], q[1:]))


def north_bank(M):
    """北の岸。城の足もとを支える、少し傾いた石積み。上は低い手すり壁（城の広場を歩くフランクを隠さない高さ）"""
    wall = lambda P: mesh('bank', [(x, YN - .06 - .24 * (-.30 - z) / 2.4, z) for x, z in P], [tuple(range(len(P)))], M['bank'], G)  # noqa: E731
    zb, w0 = WZ - .1, XW - 1.5
    for a, b in ((w0, BX - 3.6), (BX + 3.6, XE)):
        for x0, x1 in chunks(a, b, 4.1):
            slab((x0, YN - .22, -.25), (x1, YN + .36, -.02), M['trav'], .04, under=True)         # 笠の石
    # 石積み。(左, 右, 下の高さ) 舟着き場のうしろは、見える上のほうだけ。ボート小屋のうしろは、斜めから見えるので下まで
    for x0, x1, z in ((w0, -20.1, zb), (-20.1, BX - 3.6, zb), (BX + 3.6, STAIR[1], -2.2), (STAIR[0], 1.0, zb), (1.0, 3.3, zb), (3.3, 4.7, zb), (4.7, XE, zb)):
        wall([(x0, z), (x1, z), (x1, -.30), (x0, -.30)])
        if z == zb and x1 < 1:                      # 水ぎわの段と、石積みを区切るうすい控え壁
            slab((x0, YN - .52, zb), (x1, YN - .22, WZ + .26), M['bank'], .05)
            for x in (x1 - .8, (x0 + x1) / 2 - .5)[:1 if x0 < -23 else 2]:
                mesh('butt', [(x + e * .40, y, h) for e in (-1, 1) for y, h in ((YN - .68, WZ + .23), (YN - .38, -.42), (YN - .10, -.30), (YN - .25, WZ + .23))],
                     [(0, 4, 5, 1), (1, 5, 6, 2), (0, 1, 2, 3), (4, 7, 6, 5)], M['bank'], G)
    slab((STAIR[0], YN - .52, zb), (.7, YN - .22, WZ + .26), M['bank'], .05)
    xa, xb = STAIR[1], STAIR[0]
    zq = -.30 - .8 * 1.9 / (xb - xa)
    wall([(xa, -2.2), (xb - .8, zq), (xb, -.30), (xa, -.30)])                                       # 石段の上の三角
    wall([(xb - .8, zb), (xb, zb), (xb, -.30), (xb - .8, zq)])                                     # 段の東のわきから、斜めに見える所
    for x in (-21.0, -17.2, -7.0):                                                             # もやいの輪
        sphere((x, YN - .20, -1.02), .07, M['iron'], G, 5, 3)
        ring((x, YN - .30, -1.20), .17, .030, 9, M['iron'], k=3)
    for a, b in ((w0, BX - 3.9), (BX + 3.9, STAIR[0] - .05), (STAIR[0] + 1.15, XE)):
        long_wall((a, 43.0), (b, 43.0), 4.1, M, h=.36, t=.36, foot=-.14)


def landing(M):
    """石段と舟着き場。橋を見あげる、小さな船だまり"""
    x0, x1 = STAIR
    n = 12
    dx, dz = (x0 - x1) / n, 2.16 / n
    ya, yb = 41.25, YN - .1
    v, f, m = [], [], []
    for i in range(n):          # 南から見える面だけ: 踏み面と、水までおりる南の面、けあげ
        a, b, z = x0 - i * dx, x0 - (i + 1) * dx, -.02 - (i + 1) * dz
        k = len(v)
        v += [(b, ya, -2.35), (a, ya, -2.35), (a, ya, z), (b, ya, z), (b, yb, z), (a, yb, z), (b, ya, z - dz), (b, yb, z - dz)]
        f += [(k, k + 1, k + 2, k + 3), (k + 3, k + 2, k + 5, k + 4), (k + 3, k + 4, k + 7, k + 6)]; m += [0, 1, 1]
    mesh('stair', v, f, [M['bank'], M['trav']], G, mat_ids=m)
    # 手すり（細い鉄。段の形を隠さない）
    P = lambda t, h: (x0 + .1 + (x1 - x0 - .1) * t, ya + .07, h - .02 - 2.16 * t)  # noqa: E731
    tube([(x0 + .75, ya + .07, .84), P(0, .84), P(1, .84), (x1 - .5, ya + .07, -1.34)], .028, M['iron'], G, 4)
    for t in (0, .25, .5, .75, 1):
        tube([P(t, 0), P(t, .84)], .020, M['iron'], G, 3)
    slab((x0 - .05, YN - .27, -.10), (x0 + 1.15, 43.2, 0), M['trav'], .01)     # 上の口の敷居
    for x in (x0 - .05, x0 + 1.15):
        pedestal(M, x, 43.0, w=.21, h=.66)
        sphere((x, 43.0, .80), .16, M['trav'], G, 8, 5)
    # 石の台と、木の桟橋
    X0 = BX + 3.72
    box((X0, 40.75, WZ - .1), (x1, YN - .1, -2.26), M['bank'], G, skip='-z +y +z')
    slab((X0, 40.68, -2.26), (x1 + .02, YN - .1, -2.12), M['trav'], .03)
    L = Lump()
    for i in range(15):         # 桟橋の板は、1枚ずつ少し不ぞろい
        x = x1 + .10 + i * .367
        L.box((x, 40.42 + .03 * math.sin(i * 2.3), -2.26), (x + .335, 41.24, -2.20 + .008 * (i % 3)), M['wood_d' if i % 4 == 1 else 'plank'], skip='-z +y')
    L.box((x1, 40.46, -2.40), (x1 + 5.6, 40.52, -2.26), M['wood_d'], skip='-z +y +z')
    L.done('jetty')
    for x in (x1 + .2, x1 + 1.9, x1 + 3.6, x1 + 5.35):
        lathe([(.085, WZ - .1), (.08, -1.86), (0, -1.78)], (x, 40.38, 0), M['wood_d'], G, 6)
    for x in (X0 + .45, x1 - .35):
        lathe([(.13, 0), (.09, .06), (.09, .22), (.15, .27), (.14, .34), (0, .37)], (x, 40.98, -2.12), M['iron'], G, 7)
    lamp(M, X0 + .55, 42.0, h=2.45, z=-.02)
    drain(M, -18.9)


def drain(M, x):
    """石積みにあいた古い水ぬきの口。鉄ごうしと、水の流れたあと"""
    y = YN - .32
    pi, po = bl.arch_pts(x - .55, x + .55, -1.75, .55, 8), bl.arch_pts(x - .83, x + .83, -1.75, .83, 8)
    pi, po = [(x - .55, WZ), *pi, (x + .55, WZ)], [(x - .83, WZ), *po, (x + .83, WZ)]
    v, f = [], []
    for a, b in zip(pi, po):
        v += [(a[0], y - .12, a[1]), (b[0], y - .12, b[1]), (b[0], y + .1, b[1]), (a[0], y + .1, a[1])]
    for i in range(len(pi) - 1):
        a, b = i * 4, i * 4 + 4
        f += [(a, b, b + 1, a + 1), (a + 1, b + 1, b + 2, a + 2), (a, a + 3, b + 3, b)]
    mesh('drain', v, f, M['trav'], G)
    mesh('drain_in', [(p[0], y - .02, p[1]) for p in pi], [tuple(range(len(pi)))[::-1]], M['deep'], G)
    L = Lump()
    for u in (-.33, -.11, .11, .33):
        L.box((x + u - .024, y - .09, WZ), (x + u + .024, y - .05, -1.75 + math.sqrt(max(0, .55 ** 2 - u * u))), M['iron'], skip='-z +z +y')
    L.box((x - .55, y - .10, -1.80), (x + .55, y - .06, -1.75), M['iron'], skip='+y')
    L.done('grille')


def south_edge(M):
    """南の岸。台のふちは低い石の壁、切った所は石の柱と鎖（すきまから水が見える）"""
    for a, b in PADS:
        low_wall((a, YS - .15), (b, YS - .15), M, h=.46, foot=0)
    for s in (-1, 1):       # 橋のたもと。床の切れ目（y=25.4）の真上に立てる
        low_wall((BX + s * 5.0, 25.55), (BX + s * 3.40, 25.55), M, h=.62, foot=0)
    y0 = EDGE + .09

    def post(x, y):
        lathe([(.15, -.02), (.115, .08), (.10, .44), (.145, .49), (.13, .57), (0, .65)], (x, y, 0), M['trav'], G, 7)

    def chain(a, b):
        a, b = Vector((*a, .47)), Vector((*b, .47))
        tube([a.lerp(b, t) + Vector((0, 0, -.62 * t * (1 - t))) for t in np.linspace(0, 1, 7)], .022, M['iron'], G, 3)
    for a, b in ((-1.1, 4.6), (-7.0, -4.7), (-19.4, -17.0)):
        n = max(1, round((b - a) / 2.2))
        q = np.linspace(a + .10, b - .10, n + 1)
        for x in q:
            post(x, y0)
        for c, d in zip(q[:-1], q[1:]):         # つぎ目は柱の足の下。石どうしは重ねない（同じ高さの面が重なると、黒く焼ける）
            slab((c - .1 * (c == q[0]), EDGE - .06, -.02), (d + .1 * (d == q[-1]), EDGE + .24, .11), M['trav'], .03)
            chain((c, y0), (d, y0))
        for x, s in ((a, -1), (b, 1)):          # 台のわき。水ぎわの石の面は、上のほうしか見えない
            mesh('quay', [(x, EDGE, -.15), (x, YS, -1.05), (x, YS, 0), (x, EDGE, 0)], [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], M['bank'], G)
            slab((x + s * .25, EDGE + .24, -.02), (x - s * .03, YS - .3, .11), M['trav'], .03)
            chain((x + s * .10, y0), (x + s * .10, YS - .3))


def east_bank(M):
    """東の岸。道の下を、川が大きな口でくぐっていく"""
    W = Wall((XE, YN, WZ - .1), (-1, 0, 0))     # u = 南へ
    L, H = YN - YS, -WZ + .1
    bl.facade(W, L, H - .04, [dict(u0=L / 2 - 2.7, u1=L / 2 + 2.7, v0=0, v1=H - .60, arch=1.5, depth=1.0, sill=False)], M['bank'], G)
    pts = [(L / 2 - 2.7, 0), *bl.arch_pts(L / 2 - 2.7, L / 2 + 2.7, H - .60 - 1.5, 1.5), (L / 2 + 2.7, 0)]
    mesh('deep', [W.p(*p, -1.0) for p in pts], [tuple(range(len(pts)))[::-1]], M['deep'], G)
    long_wall((XE + .20, YS - .3), (XE + .20, 43.0), 5.0, M, h=.46)


# ================================================================ 舟
def rowboat(M, hull, band, L=3.0, B=.58, oars=True):
    """手こぎの舟。原点は水面、へさきは +x"""
    T = (0, .13, .32, .55, .78, .92, 1)                      # とも → へさき
    W_ = (.62, .82, 1, 1, .72, .36, .03)
    S = (.44, .40, .36, .37, .45, .55, .63)
    K = (-.06, -.10, -.12, -.12, -.10, -.02, .14)

    def sec(i, o):
        x, b, s, k = (T[i] - .5) * L, max(.004, W_[i] * B - o), S[i], K[i] + o
        h = [(x, b, s), (x, b * .985, s - .13), (x, b * .80, k + (s - k) * .26), (x, 0, k)]
        return [(p[0], -p[1], p[2]) for p in h] + h[:-1][::-1]
    v, f, m = [], [], []
    n = 7
    for o, c in ((0, (1, 0, 0, 0, 0, 1)), (.035, (2,) * 6)):
        k = len(v)
        for i in range(len(T)):
            v += sec(i, o)
        for i in range(len(T) - 1):
            for j in range(n - 1):
                if not o and j in (2, 3) and 0 < i < 5:      # 水の下は作らない
                    continue
                a = k + i * n + j
                q = (a, a + n, a + n + 1, a + 1)
                f.append(q if o else q[::-1]); m.append(c[j])
    k = n * len(T)
    f += [tuple(range(n))[::-1], tuple(range(k, k + n))]; m += [0, 2]          # ともの板
    for i in range(len(T) - 1):                                              # 舟べり
        for a in (i * n, i * n + n - 1):
            q = (a, a + n, k + a + n, k + a)
            f.append(q if a % n == 0 else q[::-1]); m.append(3)
    f.append((0, n - 1, k + n - 1, k)[::-1]); m.append(3)
    mesh('hull', v, f, [M[hull], M[band], M['plank'], M['wood_d']], G, mat_ids=m)
    Lp = Lump()
    for t, w in ((.12, .155), (.42, .10), (.68, .10)):       # 腰かけ板
        x, b = (t - .5) * L, float(np.interp(t, T, W_)) * B - .03
        Lp.box((x - w, -b, .215), (x + w, b, .25), M['wood'], skip='-z +y -x +x')
    if oars:
        for s in (-1, 1):
            R = Matrix.Translation((-.10, s * .20, .275)) @ Matrix.Rotation(s * .10, 4, 'Z')
            Lp.box((-1.0, -.016, 0), (.62, .016, .032), M['wood'], T=R, skip='-z -x +x')
            Lp.box((.62, -.062, .006), (1.05, .062, .026), M[band], T=R, skip='-z')
    Lp.done('boat_in')


def houseboat(M, F, C):
    """ボート小屋。川に浮かぶ、こぎ手たちのたまり場"""
    x0, x1, y0, y1 = .55, 7.05, 38.75, 41.55
    zd = -2.16          # 甲板
    box((x0, y0, WZ - .12), (x1, y1, zd - .10), M['door'], G, skip='-z +y +z')
    box((x0 - .03, y0 - .03, zd - .26), (x1 + .03, y1, zd - .16), M['white'], G, skip='-z +z +y')
    a, b, yc, zt = x0 + 1.35, x1 - .45, y0 + 1.15, -.62
    slab((x0 - .06, y0 - .06, zd - .10), (x1 + .06, yc, zd), M['plank'], .02)
    for p, q in ((x0 - .06, a), (b, x1 + .06)):
        slab((p, yc, zd - .10), (q, y1, zd), M['plank'], .0)
    w = b - a
    L = Lump()
    L.box((a, yc, zd), (b, y1, zt), M['cream'], skip='-z +y +z')
    for i in range(1, 12):      # 羽目板のすじ
        L.quad([(a + w * i / 12 - .009, yc - .006, zd), (a + w * i / 12 + .009, yc - .006, zd), (a + w * i / 12 + .009, yc - .006, zt), (a + w * i / 12 - .009, yc - .006, zt)], M['stone_d'])
    for u, k, mt in ((.42, .62, 'door2'), (1.62, .78, None), (2.86, .78, None), (4.02, .62, 'shutter')):
        if mt:
            L.box((a + u - k / 2, yc - .05, zd), (a + u + k / 2, yc, zd + 1.22), M[mt], skip='-z +y')
            L.box((a + u - k / 2 + .10, yc - .058, zd + .68), (a + u + k / 2 - .10, yc - .05, zd + 1.12), M['glass1'], skip='+y -x +x -z +z')
        else:
            L.box((a + u - k / 2 - .05, yc - .045, zd + .55), (a + u + k / 2 + .05, yc, zd + 1.20), M['frame'], skip='+y')
            for s in (-1, 1):
                L.box((a + u + s * k * .26 - k * .22, yc - .052, zd + .60), (a + u + s * k * .26 + k * .22, yc - .045, zd + 1.15), M['glass0'], skip='+y -x +x -z +z')
            L.box((a + u - k / 2, yc - .20, zd + .40), (a + u + k / 2, yc - .02, zd + .53), M['terra'], skip='+y')
            for q in range(4):
                F.card((a + u - .28 + q * .19, yc - .15, zd + .60), (0, -1, .5), .30, 'geranium', ref=(a + u, yc + .3, zd + .3), sway=.2)
    L.box((a - .18, yc - .10, zt), (b + .18, y1, zt + .07), M['door'], skip='-z +y')
    L.done('cabin')
    # 縞の日よけ
    v, f, m = [], [], []
    n = 16
    for i in range(n):
        p, q = a - .10 + (w + .2) * i / n, a - .10 + (w + .2) * (i + 1) / n
        k = len(v)
        v += [(p, yc - .02, zt + .02), (q, yc - .02, zt + .02), (q, yc - .98, zt - .26), (p, yc - .98, zt - .26), (q, yc - .99, zt - .42), (p, yc - .99, zt - .42)]
        f += [(k + 3, k + 2, k + 1, k), (k + 5, k + 4, k + 2, k + 3)]; m += [i % 2] * 2
    mesh('awning', v, f, [M['cloth_w'], M['door2']], G, mat_ids=m)
    for x in (a, b):
        tube([(x, yc - .95, zd), (x, yc - .95, zt - .28)], .022, M['white'], G, 4)
    # 屋根の上: ふせた細長い競技用の舟
    for y, c, t in ((yc + .30, 'door2', 'white'), (yc + .92, 'white', 'blue')):
        v, f, m = [], [], []
        for q in np.linspace(0, 1, 9):
            r = .17 * (math.sin(math.pi * min(1, max(0, .04 + q * .92))) ** .55)
            v += [(a - .15 + (w + .3) * q, y + r * math.cos(e), zt + .17 + r * .95 * math.sin(e)) for e in np.linspace(math.pi, 0, 6)]
        for i in range(8):
            for j in range(5):
                k = i * 6 + j
                f.append((k, k + 6, k + 7, k + 1)); m.append(1 if j == 2 else 0)
        mesh('shell', v, f, [M[c], M[t]], G, smooth=True, mat_ids=m)
    for x in (a + .8, b - .8):
        box((x - .04, yc + .05, zt + .07), (x + .04, yc + 1.2, zt + .19), M['wood_d'], G, skip='-z +y')
    # 手すり・浮き輪・いす・旗ざお
    tube([(x0, y1 - .3, zd + .55), (x0, y0, zd + .55), (x1, y0, zd + .55), (x1, y1 - .3, zd + .55)], .022, M['white'], G, 4)
    for x in np.linspace(x0, x1, 6):
        tube([(x, y0, zd), (x, y0, zd + .55)], .018, M['white'], G, 3)
    for x in (x0 + 2.0, x1 - 1.3):
        buoy(M, (x, y0 - .05, zd + .30))
    s = Lump()
    for x, c in ((x0 + .55, 'red'), (x0 + 1.15, 'door')):   # 甲板のいす
        T = Matrix.Translation((x, y0 + .62, zd))
        s.box((-.20, -.20, .24), (.20, .20, .28), M[c], T=T)
        s.box((-.20, .18, .28), (.20, .22, .66), M[c], T=T, skip='-z +y')
        for i in (-1, 1):
            s.box((i * .19 - .015, -.20, 0), (i * .19 + .015, -.17, .24), M['wood_d'], T=T, skip='-z +z +y')
    s.done('chair')
    tube([(x0 + .12, y0 + .12, zd), (x0 + .12, y0 + .12, .95)], .032, M['white'], G, 5, taper=(1.1, .7))
    C.flag((x0 + .15, y0 + .12, .88), (x0 + 1.05, y0 + .02, .84), .56, ['#3E9457', '#FBF6EA', '#D3453B'], ny=3)
    kit.bunting(C, (x0 + .12, y0 + .12, .30), (b + .1, yc - .95, zt - .16), sag=.16, n=13, h=.24)
    rome.point('houseboat', (x0 + x1) / 2, y0, zd)


def buoy(M, c, r=.17, w=.050):
    """赤白の浮き輪（見える手前の半分だけ）"""
    n, p = 12, 4
    v, f, m = [], [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        for k in range(p):
            b = math.pi * k / (p - 1)
            q = r + w * math.cos(b)
            v.append((c[0] + math.cos(a) * q, c[1] - w * math.sin(b), c[2] + math.sin(a) * q))
    for i in range(n):
        for k in range(p - 1):
            a, b = i * p + k, (i + 1) % n * p + k
            f.append((a, b, b + 1, a + 1)[::-1]); m.append(1 if i % 3 == 0 else 0)
    mesh('buoy', v, f, [M['white'], M['red']], G, smooth=True, mat_ids=m)


def boats(M):
    for p, yaw, h, t, L in (((-6.55, 40.02, WZ), .10, 'white', 'blue', 2.7), ((-3.25, 39.78, WZ), math.pi - .14, 'door', 'white', 2.9), ((-17.0, 40.75, WZ), -.12, 'door2', 'ochre', 2.6)):
        with put(p, yaw):
            rowboat(M, h, t, L)
    tube([(-5.35, 40.30, -2.12), (-5.05, 40.38, -1.98), (-4.9, 40.38, -1.9)], .018, M['cloth_w'], G, 3)
    # ただようボート（ゲームの中で、ゆれながら動く）
    n = len(bl.GROUPS[G])
    x, y = -19.4, 35.4
    with put((x, y, WZ), .42):
        rowboat(M, 'white', 'red', 3.1, .62)
        # つりざおと、かご、麦わらぼうし
        tube([(-.95, .15, .28), (-.2, .38, .62), (1.15, .85, 1.18)], .014, M['wood_d'], G, 3, taper=(1.2, .4))
        lathe([(.13, 0), (.17, .20), (.12, .10), (0, .08)], (.62, -.05, .02), M['wood'], G, 7)
        straw_hat(M, Matrix.Translation((-1.10, 0, .25)))
    bl.part(bl.GROUPS[G][n:], 'boat', (x, y, WZ))
    rome.point('boat', x, y, WZ)


def straw_hat(M, T):
    for o in (lathe([(.21, 0), (.20, .02), (.112, .03), (.100, .11), (0, .14)], (0, 0, 0), M['straw'], G, 9), lathe([(.116, .028), (.110, .060)], (0, 0, 0), M['door2'], G, 9)):
        o.matrix_world = T


# ================================================================ 羽の犬の像
def wing(M, H, k, root, spread=34, mat='marble'):
    """羽の1枚。先のまるい羽根を1枚ずつ、扇のように重ねる。羽根は、まん中にうねのある薄い葉の形。k=1 が本人の左（+x）"""
    out = Vector((math.cos(math.radians(spread)), math.sin(math.radians(spread)), 0))
    nor = Vector((-out.y, out.x, 0))        # 羽の面の向き（うしろ側）
    V, Fc = [], []

    def feather(a, l, w, r0, d0, bow):
        """a: 向き, l: 長さ, w: はばの半分, d0: 手前へ出す量"""
        k0 = len(V)
        for t, e in ((0, .55), (.50, 1), (.90, .76), (1, 0)):
            q = math.radians(a - bow * t * t)
            c = out * (math.cos(q) * (r0 + l * t)) + Vector((0, 0, math.sin(q) * (r0 + l * t)))
            u = out * -math.sin(q) + Vector((0, 0, math.cos(q)))
            for b, h in ((-1, -.008), (0, .017 * e), (1, .010)) if e else ((0, 0),):      # 上のふちを手前へ起こして、となりの羽根へかぶせる
                V.append(c + u * (b * e * w) - nor * (d0 + h))
        for i in (0, 3):
            Fc.extend([(k0 + i + j, k0 + i + j + 3, k0 + i + j + 4, k0 + i + j + 1) for j in (0, 1)])
        Fc.extend([(k0 + 6, k0 + 9, k0 + 7), (k0 + 7, k0 + 9, k0 + 8), (k0, k0 + 2, k0 + 5, k0 + 8, k0 + 9, k0 + 6, k0 + 3)])
    for i, (a, l, w) in enumerate(((86, .60, .058), (73, .70, .066), (60, .72, .068), (47, .66, .066), (34, .57, .062), (21, .47, .056), (8, .36, .048))):
        feather(a, l, w, .07, .003 * i, 8)              # 長い風切り羽
    for i, (a, l, w) in enumerate(((80, .34, .058), (63, .37, .064), (46, .35, .062), (29, .30, .056), (12, .23, .048))):
        feather(a, l, w, .05, .030 + .003 * i, 5)       # 手前にかさなる短い羽
    P = [Vector((p.x * k + root[0] * k, p.y + root[1], p.z + root[2])) * H for p in V]
    o = mesh('wing', P, Fc if k > 0 else [f[::-1] for f in Fc], M[mat], G, smooth=True)
    bl.sharp(o, 28)
    return o


SIZE, WING = 1.52, 1.10     # 像の大きさ（モデルの 1m を何mに彫るか）と、羽の大きさ


def carve(o, M):
    """1色の石では見えない小さな部品（まつげの線・首かざりの輪）を捨てる。像の面の2割が、そこに使われている。
    まつげは目のまん中にあるので、そこへ、彫りこんだひとみを置く（白い目のままだと、おこって見える）"""
    bm = bmesh.new(); bm.from_mesh(o.data)
    left, eyes = set(bm.faces), []
    while left:
        part, todo = set(), [left.pop()]
        while todo:
            f = todo.pop(); part.add(f)
            for v in f.verts:
                for g in v.link_faces:
                    if g in left:
                        left.discard(g); todo.append(g)
        if sum(f.calc_area() for f in part) < .0027:
            if len(part) > 40:
                P = {v for f in part for v in f.verts}
                eyes.append((sum((v.co for v in P), Vector()) / len(P), sum((f.normal * f.calc_area() for f in part), Vector()).normalized()))
            bmesh.ops.delete(bm, geom=list(part), context='FACES')
    bm.to_mesh(o.data); bm.free()
    out = [o]
    for c, n in eyes:
        u = n.cross(Vector((0, 0, 1))).normalized(); w = u.cross(n)
        V = [c + n * .017] + [c + n * .008 + (u * math.cos(a) * .021 + w * math.sin(a) * .025) for a in np.linspace(0, 2 * math.pi, 9)[:-1]]
        out.append(outward_to(mesh('pupil', V, [(0, i + 1, (i + 1) % 8 + 1) for i in range(8)], M['pupil'], G), n))
    return out


def outward_to(o, n):
    """面の向きを n の側にそろえる"""
    if o.data.polygons[0].normal.dot(n) < 0:
        o.data.flip_normals()
    return o


def angel(M, x, y, z, yaw, who, clip, t, h, back, attr, tris=860):
    """羽の生えた犬の像。h はその姿勢の高さ（モデルの寸法）、attr は持ち物を作る関数（高さ1の座標で書く）"""
    H = SIZE * h
    with put((x, y, z), yaw):
        o = kit.dog_statue((0, 0, 0), 0, 1.0, M, G, who=who, clip=clip, t=t, tris=tris, wings=False)[0]
        for q in carve(o, M):
            q.matrix_world = Matrix.Scale(H, 4)
        for k in (-1, 1):
            wing(M, SIZE * WING, k, (.055, back * h / WING - .02, .50 * h / WING))
        attr(M, H)


# ---- 十の持ち物（金色）。座標は、像の高さを1とした比。x+ が像の左手側、y- が正面
def a_pawn(M, H):
    lathe([(r * H, z * H) for r, z in ((.118, 0), (.118, .035), (.084, .065), (.050, .140), (.044, .215), (.078, .238), (.044, .262), (.070, .298), (.077, .336), (.055, .380), (0, .402))], (-.27 * H, -.13 * H, 0), M['gilt'], G, 9)


def a_bone(M, H):
    y, z = -.190 * H, .420 * H
    tube([(-.150 * H, y, z), (.150 * H, y, z)], .036 * H, M['gilt'], G, 6)
    for e in (-1, 1):
        for k in (-1, 1):
            sphere((e * .172 * H, y, z + k * .042 * H), .058 * H, M['gilt'], G, 7, 4)


def a_ball(M, H):
    sphere((-.115 * H, -.335 * H, .345 * H), .115 * H, M['gilt'], G, 10, 7)


def a_crown(M, H):
    n, r, z = 12, .118 * H, .845 * H
    v, f = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        d = Vector((math.cos(a), math.sin(a), 0))
        for rr, zz in ((r * .96, 0), (r * (1.18 if i % 2 else 1.02), (.165 if i % 2 else .070) * H), (r * .84, .03 * H)):
            v.append(d * rr + Vector((0, 0, z + zz)))
    for i in range(n):
        a, b = i * 3, (i + 1) % n * 3
        f += [(a, b, b + 1, a + 1), (a + 1, b + 1, b + 2, a + 2)]
    mesh('crown', v, f, M['gilt'], G)
    for i in range(1, n, 2):
        a = 2 * math.pi * i / n
        sphere((math.cos(a) * r * 1.18, math.sin(a) * r * 1.18, z + .172 * H), .020 * H, M['gilt'], G, 5, 3)


def a_lance(M, H):
    x, y = -.262 * H, -.115 * H
    tube([(x, y, .01 * H), (x, y, 1.16 * H)], .013 * H, M['gilt'], G, 5)
    v, f = [], []       # 羽ペンの形の穂先
    for i, (w, z) in enumerate(((.006, 1.06), (.052, 1.15), (.062, 1.25), (.044, 1.36), (0, 1.47))):
        b = .035 * math.sin(i * .8)
        v += [(x - w * H + b * H, y, z * H), (x + b * H, y - .014 * H, z * H), (x + w * H + b * H, y, z * H), (x + b * H, y + .014 * H, z * H)]
    for i in range(4):
        for j in range(4):
            a, b = i * 4 + j, i * 4 + (j + 1) % 4
            f.append((a, b, b + 4, a + 4))
    mesh('quill', v, f, M['gilt'], G)
    lathe([(.026 * H, 0), (.030 * H, .012 * H), (.026 * H, .024 * H)], (x, y, 1.04 * H), M['gilt'], G, 6)


def a_trumpet(M, H):
    o = lathe([(.018, 0), (.014, .34), (.024, .43), (.052, .50), (.088, .54), (.02, .45)], (0, 0, 0), M['gilt'], G, 9)
    o.matrix_world = Matrix.Translation((.008 * H, -.185 * H, .585 * H)) @ Matrix.Rotation(math.radians(74), 4, 'X') @ Matrix.Scale(H, 4)


def a_wreath(M, H):
    n, R, c = 13, .150 * H, Vector((0, -.205 * H, .575 * H))
    v, f = [], []
    for i in range(n):          # 月桂の輪。葉は、両面のひし形
        a = math.pi * (.5 + (i + .7) / n * 2)
        t = Vector((-math.sin(a), 0, math.cos(a))) * (1 if i < n / 2 else -1)
        o = Vector((math.cos(a), 0, math.sin(a)))
        for s in (-1, 1):
            p, d = c + o * R, (t * .9 + o * s * .55).normalized()
            k, e = len(v), d.cross(Vector((0, 1, 0)))
            v += [p - d * .02 * H, p + d * .035 * H + e * .022 * H, p + d * .095 * H, p + d * .035 * H - e * .022 * H, p + d * .035 * H + Vector((0, -.018 * H, 0))]
            f += [(k + 4, k, k + 1), (k + 4, k + 1, k + 2), (k + 4, k + 2, k + 3), (k + 4, k + 3, k), (k, k + 3, k + 2, k + 1)]
    q = Vector(v[4]) - Vector(v[0])
    flip = (Vector(v[0]) - Vector(v[4])).cross(Vector(v[1]) - Vector(v[4])).y > 0     # 手前の面を南へ
    del q
    mesh('wreath', v, [w[::-1] for w in f] if flip else f, M['gilt'], G)
    ring(c, R, .012 * H, 12, M['gilt'], k=3)


def a_key(M, H):
    x, y = -.215 * H, -.09 * H
    ring((x, y, .505 * H), .062 * H, .018 * H, 10, M['gilt'])
    tube([(x, y, .45 * H), (x, y, .02 * H)], .017 * H, M['gilt'], G, 5)
    L = Lump()
    for z, w in ((.05, .095), (.105, .070)):
        L.box((x, y - .012 * H, z * H), (x - w * H, y + .012 * H, (z + .034) * H), M['gilt'])
    L.done('bit')


def a_star(M, H):
    x, y, z = -.262 * H, -.115 * H, 1.20 * H
    tube([(x, y, .01 * H), (x, y, 1.13 * H)], .013 * H, M['gilt'], G, 5)
    v = [(x, y - .035 * H, z), (x, y + .035 * H, z)]
    for i in range(10):
        a, r = math.pi * (.5 + i / 5), (.125 if i % 2 == 0 else .052) * H
        v.append((x + math.cos(a) * r, y, z + math.sin(a) * r))
    f = []
    for i in range(10):
        a, b = 2 + i, 2 + (i + 1) % 10
        f += [(0, b, a), (1, a, b)]
    outward(mesh('star', v, f, M['gilt'], G))


def a_book(M, H):
    L = Lump()          # ひざの上の、開いた本
    for s in (-1, 1):
        T = Matrix.Translation((0, -.215 * H, .375 * H)) @ Matrix.Rotation(math.radians(38), 4, 'X') @ Matrix.Rotation(math.radians(s * 12), 4, 'Y')
        L.box((0, -.105 * H, -.012 * H), (s * .165 * H, .105 * H, .012 * H), M['gilt'], T=T)
        L.box((s * .006 * H, -.095 * H, .012 * H), (s * .152 * H, .095 * H, .030 * H), M['marble'], T=T, skip='-z')
    L.done('book')


# (だれ, 動き, こま, 高さ, 背中の奥行き, 持ち物) 南から北へ。どの組も、2匹が向かい合う
WEST = (('frank', 'think', 1.0, 1.145, .073, a_pawn), ('daniele', 'surprise', .4, 1.221, .11, a_wreath), ('frank', 'surprise', .4, 1.059, .097, a_trumpet),
        ('daniele', 'talk', .5, 1.284, .092, a_bone), ('frank', 'cheer', .7, 1.118, .067, a_crown))
EAST = (('daniele', 'sit_happy', .4, 1.141, .111, a_book), ('frank', 'idle', 0, 1.123, .075, a_key), ('daniele', 'wave', .8, 1.284, .102, a_star),
        ('frank', 'kick_R', .2, 1.111, .15, a_ball), ('daniele', 'wave', .8, 1.284, .102, a_lance))


# ================================================================ 橋
BALU = [(.088, 0), (.045, .10), (.098, .22), (.048, .39), (.085, .50)]


def balusters(M, x, y0, y1):
    """橋の手すり。円柱は粗く、数で見せる"""
    n = round((y1 - y0) / .36)
    slab((x - .145, y0, -.02), (x + .145, y1, .12), M['trav'], .02)
    for i in range(n):
        lathe(BALU, (x, y0 + (y1 - y0) * (i + .5) / n, .12), M['trav'], G, seg=6)
    slab((x - .165, y0, .62), (x + .165, y1, .75), M['trav'], .03, under=True)


def pedestal(M, x, y, w=.38, h=1.25, mat='trav'):
    slab((x - w * 1.18, y - w * 1.18, -.02), (x + w * 1.18, y + w * 1.18, .17), M[mat], .04)
    box((x - w, y - w, .16), (x + w, y + w, h - .13), M[mat], G, skip='-z +z')
    slab((x - w * 1.20, y - w * 1.20, h - .14), (x + w * 1.20, y + w * 1.20, h), M[mat], .04, under=True)


def bridge(M):
    y0, y1, zb = YS, YN, WZ - .1
    L, H = y1 - y0, -zb
    for s in (-1, 1):
        W = Wall((BX + s * 3.6, y0 if s > 0 else y1, zb), (s, 0, 0))
        U = (lambda y: y - y0) if s > 0 else (lambda y: y1 - y)  # noqa: E731
        op = []
        for a, b, t in ARCH:
            u0, u1 = sorted((U(a), U(b)))
            op.append(dict(u0=u0, u1=u1, v0=0, v1=H - t, arch=min(1.55, (u1 - u0) * .36), depth=3.6 if s > 0 else 1.6, sill=False))
        bl.facade(W, L, H - .1, op, M['pier'], G)
        for o in op:   # ふち石
            n = 9 if o['u1'] - o['u0'] < 4 else 13
            sp = o['v1'] - o['arch']
            pi, po = bl.arch_pts(o['u0'], o['u1'], sp, o['arch'], n), bl.arch_pts(o['u0'] - .32, o['u1'] + .32, sp, o['arch'] + .27, n)
            v, f = [], []
            for i in range(n):
                k, d = len(v), .05 + .035 * (i % 2) + (.06 if i == n // 2 else 0)
                for q in (pi[i], pi[i + 1], po[i + 1], po[i]):
                    v.append(W.p(*q, d))
                for q in (pi[i], pi[i + 1], po[i + 1], po[i]):
                    v.append(W.p(*q, -.01))
                f += [(k, k + 1, k + 2, k + 3), (k + 1, k, k + 4, k + 5), (k + 3, k + 2, k + 6, k + 7), (k, k + 3, k + 7, k + 4), (k + 2, k + 1, k + 5, k + 6)]
            mesh('vouss', v, f, M['trav'], G)
        for a, b in chunks(0 if s > 0 else .25, L - .25 if s > 0 else L, 5.6):      # 北のはしは、岸の笠の石の手前まで
            wslab(W, (a, b), (H - .16, H - .02), (-.02, .26), M['trav'], .03, under=True)
            W.box((a, b), (H - .25, H - .16), (0, .13), M['trav_d'], G)
        for y in (STAT[1], STAT[3]):   # 橋脚の水切りと、像を支える柱
            lathe([(.70, 0), (.70, 1.12), (.79, 1.18), (.79, 1.27), (.40, 1.60), (0, 1.76)], (BX + s * 3.6, y, zb), M['pier'], G, 10)
            box(W.p(U(y) - .40, 1.3, 0), W.p(U(y) + .40, H - .16, .52), M['pier'], G)
        for y in (STAT[0], STAT[2], STAT[4]):   # 持ち送り
            u = U(y)
            mesh('corbel', [W.p(u + e * w, q, d) for e in (-1, 1) for w, d, q in ((.36, -.01, H - .80), (.36, .10, H - .80), (.40, .54, H - .34), (.40, .54, H - .16), (.40, -.01, H - .16))],
                 [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5), (0, 5, 6, 1), (1, 6, 7, 2), (2, 7, 8, 3)], M['trav'], G)
        for y in STAT:
            wslab(W, (U(y) - .48, U(y) + .48), (H - .17, H - .01), (-.03, .70), M['trav'], .03, under=True)
        x = BX + s * 3.80
        for a, b in [*[(a + .45, b - .45) for a, b in zip(STAT[:-1], STAT[1:])], (STAT[4] + .45, 42.70)]:
            balusters(M, BX + s * 3.52, a, b)
        pedestal(M, BX + s * 3.62, 42.92, w=.24, h=.86)
        sphere((BX + s * 3.62, 42.92, 1.03), .19, M['trav'], G, 9, 6)
        for y, q in zip(STAT, EAST if s > 0 else WEST):
            pedestal(M, x, y)
            angel(M, x, y, 1.25, -s * math.radians(42), *q)


# ================================================================ 絵（画家のキャンバスと、屋台の古い版画）
PICS = dict(canvas=(0, .5, .667, 1), horse=(.667, .5, 1, 1), city=(0, 0, .333, .5), ball=(.333, 0, .667, .5), orange=(.667, 0, 1, .5))


def pictures():
    """小さな絵を1枚の画像にまとめて描く。画家は、いま見えている城と橋を描いているところ"""
    from PIL import Image, ImageDraw, ImageFilter
    S = 3
    im = Image.new('RGB', (384 * S, 256 * S), '#EFE3C8')
    d = ImageDraw.Draw(im)

    def P(x0, y0, w, h, pts):
        return [((x0 + x * w) * S, (y0 + y * h) * S) for x, y in pts]
    r = np.random.default_rng(4)
    # ---- キャンバス（256×128、左上）
    x0, y0, w, h = 0, 0, 256, 128

    def dab(cx, cy, L, W, col, a=0.0, j=.03):
        c = np.clip(np.array([int(col[i:i + 2], 16) for i in (1, 3, 5)]) * (1 + r.normal(0, j)) + r.normal(0, 4, 3), 0, 255).astype(int)
        u = np.array([math.cos(a), math.sin(a)]) * L / 2; n = np.array([-math.sin(a), math.cos(a)]) * W / 2
        q = [(cx - u[0] - n[0], cy - u[1] - n[1]), (cx + u[0] - n[0] * .7, cy + u[1] - n[1] * .7), (cx + u[0] * 1.1, cy + u[1] * 1.1), (cx + u[0] + n[0] * .7, cy + u[1] + n[1] * .7), (cx - u[0] + n[0], cy - u[1] + n[1])]
        d.polygon([(px * S, py * S) for px, py in q], fill=tuple(c))
    lerp = lambda a, b, t: '#%02x%02x%02x' % tuple(int(int(a[i:i + 2], 16) * (1 - t) + int(b[i:i + 2], 16) * t) for i in (1, 3, 5))  # noqa: E731
    for _ in range(620):        # 空と水。筆のあとを重ねる
        cx, cy = r.uniform(6, 250), r.uniform(5, 122)
        if cx > 196 + 22 * math.sin(cy * .09) and cy > 66:
            continue            # 右下は、まだ塗っていない
        t = cy / 78
        dab(cx, cy, r.uniform(12, 24), r.uniform(4, 7), lerp('#7FB4DE', '#F6DDBE', min(1, t)) if cy < 78 else lerp('#6FB0A8', '#3F8A8C', (cy - 78) / 44), r.normal(0, .12))
    for cx, cy, k in ((40, 24, 16), (58, 20, 13), (206, 32, 15), (222, 28, 11)):
        for _ in range(9):
            dab(cx + r.normal(0, k * .6), cy + r.normal(0, 3), 14, 6, '#FFF4E2', r.normal(0, .3))
    for i in range(46):         # 城の太い塔
        u = r.uniform(-1, 1)
        dab(128 + u * 40, r.uniform(34, 70), 9, 7, lerp('#EDBE86', '#A8663F', .5 - .5 * u), 1.57 + r.normal(0, .1))
    for i in range(20):
        dab(128 + (i - 9.5) * 4.2, 31, 3, 4, '#D99A62')
    for u in range(16):
        dab(66 + u * 8.2, 72, 9, 9, '#E2B27C', r.normal(0, .06))
    for _ in range(8):
        dab(128 + r.uniform(-13, 13), r.uniform(18, 29), 8, 7, '#DDA772')
    dab(128, 12, 11, 4, '#4E7E6C', 1.5); dab(123, 9, 9, 3, '#5E8C7B', .5); dab(133, 9, 9, 3, '#5E8C7B', -.5)
    for i in range(24):         # 橋と、白い像
        dab(20 + i * 7.0, 82, 9, 7, '#F1E2C4', r.normal(0, .05))
    for cx in (46, 88, 130):
        d.pieslice([(cx - 15) * S, 84 * S, (cx + 15) * S, 112 * S], 180, 360, fill='#2F6A70')
        dab(cx + 21, 92, 16, 9, '#E3CFA8', 1.57)
    for i in range(8):
        dab(28 + i * 18, 75, 8, 4, '#FFFDF6', 1.57); dab(25 + i * 18, 72, 6, 2.4, '#FFFDF6', .7); dab(31 + i * 18, 72, 6, 2.4, '#FFFDF6', -.7)
    for _ in range(26):
        dab(r.uniform(16, 180), r.uniform(104, 122), r.uniform(8, 18), 2.4, '#F4D9A8' if r.uniform() < .5 else '#A9D6CC')
    # ---- 版画
    def frame(x0, y0, w, h, paper, ink):
        d.rectangle([x0 * S, y0 * S, (x0 + w) * S - 1, (y0 + h) * S - 1], fill=paper)
        d.rectangle([(x0 + 7) * S, (y0 + 7) * S, (x0 + w - 7) * S, (y0 + h - 7) * S], outline=ink, width=2 * S)
    frame(256, 0, 128, 128, '#F3E3BF', '#8C3F2E')            # チェスの馬
    d.polygon(P(256, 0, 128, 128, [(.30, .82), (.34, .66), (.44, .55), (.45, .46), (.34, .52), (.25, .50), (.24, .42), (.36, .28), (.42, .17), (.48, .24), (.60, .25), (.71, .38), (.75, .56), (.72, .70), (.74, .82)]), fill='#8C3F2E')
    d.ellipse([(256 + 53) * S, 40 * S, (256 + 58) * S, 45 * S], fill='#F3E3BF')
    d.rectangle([(256 + 33) * S, 108 * S, (256 + 99) * S, 115 * S], fill='#8C3F2E')
    frame(0, 128, 128, 128, '#EADBB8', '#5B4A3C')            # 橋のある街
    for i in range(3):
        d.pieslice([(20 + i * 31) * S, 196 * S, (46 + i * 31) * S, 236 * S], 180, 360, fill='#5B4A3C')
    d.rectangle([14 * S, 186 * S, 114 * S, 194 * S], fill='#A9793F')
    d.pieslice([44 * S, 146 * S, 84 * S, 194 * S], 180, 360, fill='#C06B45'); d.rectangle([40 * S, 170 * S, 88 * S, 186 * S], fill='#D9A273')
    d.rectangle([62 * S, 140 * S, 66 * S, 148 * S], fill='#5B4A3C')
    frame(128, 128, 128, 128, '#E9E4CF', '#2F6E54')          # まり
    d.ellipse([156 * S, 156 * S, 228 * S, 228 * S], fill='#FBF8EF', outline='#2C3A34', width=2 * S)
    for a in [None] + [math.pi * (.5 + .4 * i) for i in range(5)]:
        cx, cy, q = (192, 192, 12) if a is None else (192 + 32 * math.cos(a), 192 - 32 * math.sin(a), 9)
        d.polygon([((cx + q * math.cos(b)) * S, (cy - q * math.sin(b)) * S) for b in [math.pi * (.5 + .4 * k) for k in range(5)]], fill='#2C3A34')
        if a is not None:
            d.line([192 * S, 192 * S, cx * S, cy * S], fill='#2C3A34', width=2 * S)
    frame(256, 128, 128, 128, '#F1E6CC', '#3F6B58')          # オレンジの植物画
    d.ellipse([294 * S, 170 * S, 338 * S, 214 * S], fill='#EE8A2A')
    for a in (.5, 1.1, 2.0, 2.7):
        c = (316 + 26 * math.cos(a), 172 - 22 * math.sin(a))
        d.ellipse([(c[0] - 13) * S, (c[1] - 7) * S, (c[0] + 13) * S, (c[1] + 7) * S], fill='#4C7A45')
    im = im.filter(ImageFilter.GaussianBlur(1.0)).resize((384, 256), Image.LANCZOS)
    a = np.asarray(im, np.float32) / 255
    B = bpy.data.images.new('rv_pics', 384, 256)
    B.pixels.foreach_set(np.concatenate([a[::-1], np.ones((256, 384, 1), np.float32)], 2).ravel())
    B.pack()
    return B


def pic(name, P):
    """絵の1枚を、4つの角 P（左下から左まわり）に張る"""
    a, b, c, d = PICS[name]
    e = .004
    mesh('pic', P, [(0, 1, 2, 3)], bl._mats['rv_pics'], G, uvs=[(a + e, b + e), (c - e, b + e), (c - e, d - e), (a + e, d - e)])


# ================================================================ 遊歩道の小物
def flower_cart(M, F, C, x, y):
    """花売りの車。縞の日よけと、段々にならべた花おけ"""
    q = np.random.default_rng(12)
    with put((x, y, 0)):
        L = Lump()
        L.box((-.92, -.40, .46), (.92, .40, .54), M['wood'])
        L.box((-.92, -.43, .54), (.92, -.38, .68), M['door'])
        for s in (-1, 1):
            L.box((s * .92, -.43, .46), (s * .97, .43, .68), M['door'])
            for a, b, z in ((-.42, -.36, 1.96), (.36, .42, 2.26)):      # 日よけの柱
                L.box((s * .90, a, .54), (s * .84, b, z), M['wood'], skip='-z +z')
            L.box((s * .30, -.05, 0), (s * .36, .05, .46), M['wood_d'])
        L.box((-.88, -.10, .54), (.88, .16, .74), M['wood'], skip='-z +y')
        L.box((-.88, .16, .54), (.88, .42, .98), M['wood'], skip='-z +y')
        L.box((.97, -.30, .56), (1.42, -.25, .61), M['wood_d']); L.box((.97, .25, .56), (1.42, .30, .61), M['wood_d']); L.box((1.38, -.30, .55), (1.43, .30, .62), M['wood_d'])
        for i in range(4):      # 車輪の矢
            L.box((-.29, -.012, -.02), (.29, .012, .02), M['wood_d'], T=Matrix.Translation((-.50, -.47, .33)) @ Matrix.Rotation(math.pi * i / 4 + .2, 4, 'Y'))
        L.done('cart')
        ring((-.50, -.47, .33), .30, .034, 16, M['wood_d'], k=4)
        sphere((-.50, -.49, .33), .055, M['iron'], G, 6, 3)
        # 日よけ: 前へかたむく布と、波形のたれ
        v, f, m = [], [], []
        n = 10
        for i in range(n):
            a, b = -1.08 + 2.16 * i / n, -1.08 + 2.16 * (i + 1) / n
            k = len(v)
            v += [(a, .52, 2.32), (b, .52, 2.32), (b, -.62, 1.98), (a, -.62, 1.98)]
            v += [(a, -.63, 1.86), (a * .8 + b * .2, -.63, 1.80), ((a + b) / 2, -.63, 1.775), (a * .2 + b * .8, -.63, 1.80), (b, -.63, 1.86)]
            f += [(k + 3, k + 2, k + 1, k), (k + 3, k + 4, k + 5, k + 6, k + 7, k + 8, k + 2)]; m += [i % 2] * 2
        mesh('awning', v, f, [M['cloth_w'], M['shutter']], G, mat_ids=m)
        rows = ((-.26, .54, ('geranium', 'daisy', 'geranium', 'white_a', 'geranium', 'lavender')), (.03, .74, ('lavender', 'white_b', 'boug_a', 'daisy', 'lavender', 'boug_b')), (.29, .98, ('boug_a', 'olive_a', 'white_a', 'geranium', 'daisy', 'olive_a')))
        for yy, z, cells in rows:
            for i, c in enumerate(cells):
                xx = -.72 + i * .288 + q.normal(0, .012)
                bucket(M, xx, yy, z, .092, .17, ('terra', 'blue', 'white', 'terra_l', 'iron', 'white')[(i * 5 + int(z * 7)) % 6])
                s = .42 if c in ('lavender', 'olive_a') else .37
                for k in range(2):          # 葉のカードは put では動かないので、街の座標で置く
                    F.card((x + xx + q.normal(0, .03), y + yy - .03 + .07 * k, z + .13 + s * .36), (q.normal(0, .3), -1, .3), s, c, ref=(x + xx, y + yy + .1, z), sway=.25)
    # 足もとの花おけと、木箱、じょうろ
    for bx, by, r, h, c, mt, s in ((-1.20, -.30, .13, .27, 'lavender', 'iron', .52), (-1.36, .10, .15, .32, 'boug_b', 'terra', .56), (.30, -.66, .12, .22, 'daisy', 'blue', .40), (.62, -.70, .13, .25, 'geranium', 'terra_l', .44), (1.36, .26, .14, .30, 'white_a', 'iron', .52)):
        bucket(M, x + bx, y + by, 0, r, h, mt, 9)
        for k in range(3):
            F.card((x + bx + (k - 1) * r * .7, y + by - .04 + .05 * (k % 2), h + s * .34), ((k - 1) * .5, -1, .35), s, c, ref=(x + bx, y + by + .1, 0), sway=.3)
    rome.point('flowers', x, y - .5, .6)


def bookstall(M, x, y):
    """古本の屋台。川岸の壁ぎわにならぶ、緑の箱"""
    q = np.random.default_rng(7)
    cols = ('red', 'blue', 'door', 'ochre', 'wood', 'door2', 'rose', 'shutter', 'terra', 'ivory')
    with put((x, y, 0)):
        L = Lump()
        for c in (-.54, .54):
            a, b = c - .51, c + .51
            L.box((a + .004, -.303, .60), (b - .004, -.26, .92), M['door']); L.box((a + .004, .26, .60), (b - .004, .30, 1.02), M['door'], skip='+y')
            for s, xx in ((1, a), (-1, b)):
                L.add([(xx, -.30, .60), (xx, .30, .60), (xx, .30, 1.02), (xx, -.30, .92), (xx + s * .035, -.30, .60), (xx + s * .035, .30, .60), (xx + s * .035, .30, 1.02), (xx + s * .035, -.30, .92)],
                      [(0, 3, 2, 1) if s > 0 else (0, 1, 2, 3), (4, 5, 6, 7) if s > 0 else (7, 6, 5, 4), (3, 7, 6, 2) if s > 0 else (2, 6, 7, 3)], M['door'])
            L.box((a + .03, -.28, .72), (b - .03, .28, .74), M['wood_d'], skip='-z -x +x')
            # ふた（奥へ立てて、版画をはさんである）
            T = Matrix.Translation((c, .30, 1.02)) @ Matrix.Rotation(math.radians(-14), 4, 'X')
            L.box((-.51, 0, 0), (.51, .035, .66), M['shutter'], T=T)
            for e in (-1, 1):
                L.box((e * .51, -.02, 0), (e * .47, 0, .66), M['door'], T=T, skip='+y')
            L.box((-.51, -.02, .62), (.51, 0, .66), M['door'], T=T, skip='+y'); L.box((-.51, -.10, .665), (.51, .05, .69), M['door'], T=T)
            for yy, z, hh in ((-.17, .74, .22), (.08, .84, .24)):       # 本の列
                xx = a + .05
                while xx < b - .08:
                    w, h, d = q.uniform(.026, .058), hh * q.uniform(.80, 1.08), q.uniform(.13, .16)
                    if q.uniform() < .07:
                        xx += .05; continue
                    mt = M[cols[int(q.integers(len(cols)))]]
                    L.box((xx, yy - d / 2, z), (xx + w, yy + d / 2, z + h), mt, skip='-z +z +y')
                    L.quad([(xx + .004, yy - d / 2 + .01, z + h - .004), (xx + w - .004, yy - d / 2 + .01, z + h - .004), (xx + w - .004, yy + d / 2, z + h - .004), (xx + .004, yy + d / 2, z + h - .004)], M['ivory'])
                    xx += w + .004
            for s in (-1, 1):
                L.box((c + s * .44 - .03, -.24, 0), (c + s * .44 + .03, -.18, .60), M['wood_d'], skip='-z +z'); L.box((c + s * .44 - .03, .18, 0), (c + s * .44 + .03, .24, .60), M['wood_d'], skip='-z +z')
            L.box((c - .44, -.23, .20), (c + .44, -.20, .25), M['wood_d'])
            for k, n in enumerate(('horse', 'city') if c < 0 else ('ball', 'orange')):
                u = -.24 + .46 * k
                pic(n, [T @ Vector(p) for p in ((u - .19, -.012, .13), (u + .19, -.012, .12 + .02 * k), (u + .19, -.012, .52), (u - .19, -.012, .53))])
        # 足もとの木箱と、つみ上げた本
        L.box((-.98, -.62, 0), (-.52, -.34, .26), M['wood'], skip='-z +z'); L.box((-.95, -.59, .10), (-.55, -.37, .19), M['ivory'], skip='-z')
        for i in range(6):
            w, d = .15 + .02 * math.sin(i * 2.1), .20 + .02 * math.cos(i * 1.7)
            L.box((-w, -d / 2, .0), (w, d / 2, .050), M[cols[(i * 3) % 9]], T=Matrix.Translation((.52, -.50, i * .052)) @ Matrix.Rotation(.25 * math.sin(i * 1.9), 4, 'Z'), skip='-z')
        L.done('stall')
    rome.point('stall', x, y - .4, .9)


def easel(M, x, y, yaw):
    """画家の置いていったイーゼル。城と橋の絵は、もうすこしで仕上がる"""
    with put((x, y, 0), yaw):
        for a, b in (((-.34, -.14, 0), (-.05, .10, 1.62)), ((.34, -.14, 0), (.05, .10, 1.62)), ((0, .52, 0), (0, .12, 1.52))):
            tube([a, b], .022, M['wood'], G, 5)
        L = Lump()
        T = Matrix.Translation((0, -.125, .62)) @ Matrix.Rotation(math.radians(-8.4), 4, 'X')
        L.box((-.40, -.06, -.05), (.40, .10, -.01), M['wood'], T=T)
        L.box((-.50, 0, 0), (.50, .035, .56), M['ivory'], T=T)
        L.box((-.05, -.03, .56), (.05, .05, .62), M['wood'], T=T)
        # 足もとの絵の具箱
        B = Matrix.Translation((.62, -.18, 0)) @ Matrix.Rotation(-.35, 4, 'Z')
        L.box((-.20, -.14, 0), (.20, .14, .10), M['wood'], T=B); L.box((-.18, -.12, .10), (.18, .12, .104), M['ivory'], T=B, skip='-z')
        L.box((-.20, .14, .08), (.20, .165, .36), M['wood_d'], T=B)
        for i, c in enumerate(('red', 'gilt', 'blue', 'door', 'white', 'terra')):
            L.box((-.15 + i * .055, -.09, .104), (-.115 + i * .055, .08, .122), M[c], T=B, skip='-z')
        # 腰かけ
        S = Matrix.Translation((-.55, -.55, 0)) @ Matrix.Rotation(.3, 4, 'Z')
        for s in (-1, 1):
            for e in (-1, 1):
                L.add([S @ Vector(p) for p in ((s * .18, e * .15 - .015, 0), (s * .18 + .03, e * .15 - .015, 0), (-s * .18 + .03, e * .15 - .015, .36), (-s * .18, e * .15 - .015, .36))], [(0, 1, 2, 3)], M['wood_d'])
        L.box((-.21, -.19, .355), (.21, .19, .375), M['red'], T=S)
        L.done('easel')
        pic('canvas', [T @ Vector(p) for p in ((-.485, -.004, .015), (.485, -.004, .015), (.485, -.004, .545), (-.485, -.004, .545))])
        # 腰かけの上のパレットと、イーゼルの角にかけた麦わらぼうし
        lathe([(.15, 0), (.15, .012), (0, .012)], S @ Vector((.02, 0, .376)), M['wood'], G, 10, sx=1.25)
        for i, c in enumerate(('red', 'gilt', 'blue', 'white', 'shutter')):
            sphere(S @ Vector((.02 + .11 * math.cos(i * 1.0 + .4), .09 * math.sin(i * 1.0 + .4), .390)), .024, M[c], G, 5, 3, (1, 1, .5))
        straw_hat(M, Matrix.Translation((.47, -.16, 1.17)) @ Matrix.Rotation(math.radians(14), 4, 'Y') @ Matrix.Rotation(math.radians(72), 4, 'X'))
    rome.point('easel', x, y, .9)


def bicycle(M, x, y, yaw, lean=.12):
    """赤い自転車。前かごに、まりが1つ"""
    n = len(bl.GROUPS[G])
    r = .30
    for wx in (-.47, .47):
        ring((wx, 0, r), r - .02, .022, 16, M['black'], k=3)
        L = Lump()
        for i in range(5):
            L.box((-r + .05, -.003, -.004), (r - .05, .003, .004), M['iron'], T=Matrix.Translation((wx, 0, r)) @ Matrix.Rotation(math.pi * i / 5, 4, 'Y'), skip='-y')
        L.done('spoke')
    A, B, S, H = (-.47, 0, r), (-.06, 0, .27), (-.17, 0, .60), (.30, 0, .64)
    for p in ((A, B, H, S, B), (A, S, (-.19, 0, .68))):
        tube(p, .019, M['red'], G, 5)
    tube([(.47, 0, r), (.33, 0, .56), (.28, 0, .76)], .018, M['red'], G, 5)
    tube([(.18, -.23, .76), (.26, -.18, .79), (.28, 0, .77), (.26, .18, .79), (.18, .23, .76)], .014, M['iron'], G, 4)
    box((-.32, -.065, .67), (-.08, .065, .72), M['wood_d'], G, bevel=.025, seg=1)
    lathe([(.085, 0), (.085, .012), (0, .012)], (-.06, -.03, .27), M['iron'], G, 8).matrix_world = Matrix.Translation((-.06, -.03, .27)) @ Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Translation((.06, .03, -.27))
    L = Lump()                  # かご
    for a, b in (((.36, -.14, .62), (.62, -.13, .82)), ((.36, .13, .62), (.62, .14, .82)), ((.36, -.14, .62), (.37, .14, .82)), ((.61, -.14, .62), (.62, .14, .82)), ((.36, -.14, .61), (.62, .14, .62))):
        L.box(a, b, M['straw'])
    L.done('basket')
    ball(M, (.49, 0, .80), .115)
    kit.place(bl.GROUPS[G][n:], (x, y, 0), 0)
    R = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(-lean, 4, 'X') @ Matrix.Translation((-x, -y, 0))
    for o in bl.GROUPS[G][n:]:
        o.matrix_world = R @ o.matrix_world
    rome.point('bike', x, y, .5)


def ball(M, c, r):
    """白と黒のまり"""
    sphere(c, r, M['white'], G, 10, 7)
    g = (1 + 5 ** .5) / 2
    v, f = [], []
    for d in [Vector(p).normalized() for a in (-1, 1) for b in (-g, g) for p in ((0, a, b), (a, b, 0), (b, 0, a))]:
        u = d.orthogonal().normalized(); w = d.cross(u); k = len(v)
        v += [Vector(c) + (d * .96 + (u * math.cos(t) + w * math.sin(t)) * .34).normalized() * r * 1.03 for t in np.linspace(0, 2 * math.pi, 6)[:-1]]
        f.append(tuple(range(k, k + 5)))
    mesh('ball_p', v, f, M['black'], G)


def bench(M, x, y, yaw=0.0):
    """木の長いす"""
    with put((x, y, 0), yaw):
        L = Lump()
        for yy in (-.20, -.07, .06):
            L.box((-.72, yy, .36), (.72, yy + .105, .395), M['wood'])
        for z in (.50, .64):
            L.box((-.72, .20, z), (.72, .235, z + .105), M['wood'], T=Matrix.Rotation(math.radians(-9), 4, 'X'))
        for s in (-1, 1):
            L.box((s * .56 - .02, -.18, 0), (s * .56 + .02, -.14, .36), M['iron'], skip='-z +z'); L.box((s * .56 - .02, .12, 0), (s * .56 + .02, .16, .74), M['iron'], skip='-z', T=Matrix.Rotation(math.radians(-5), 4, 'X'))
            L.box((s * .56 - .02, -.18, .33), (s * .56 + .02, .16, .36), M['iron'])
        L.done('bench')


def street_tree(F, M, x, y, seed, h=4.0, r=1.02, n=78, cells=('orange_a', 'orange_b'), fruit=7, trunk=.085, tint=(.94, 1, .92)):
    """並木。葉は 2.3m より上だけ（下から川と橋が見える高さ）。根もとに石の輪"""
    tube([(x, y, -.05), (x + .04, y, h * .34), (x - .03, y + .02, h * .62)], trunk, M['trunk'], G, 7, taper=(1.25, .7))
    for k in range(3):
        a = seed + k * 2.1
        tube([(x, y, h * .54), (x + math.cos(a) * r * .5, y + math.sin(a) * r * .5, h - r * .95)], trunk * .5, M['trunk'], G, 4, taper=(1, .5))
    F.crown((x, y, h - r * .80), (r, r * .95, r * .80), list(cells), n, .42 + .24 * r, seed=seed, core=.70, tint=tint, lobes=6)
    if fruit:
        F.oranges(fruit, seed)
    lathe([(.47, 0), (.45, .07), (.38, .07), (.36, .03), (0, .06)], (x, y, 0), M['trav'], G, 10)
    lathe([(.375, .062), (0, .075)], (x, y, 0), M['soil'], G, 10)


def planter(M, F, x, y, cell, n=12, s=.42, r=.30, h=.46, up=.20, seed=0):
    """素焼きの大きな鉢"""
    pot(M, x, y, 0, r, h)
    F.bush((x, y, h + up), (r * 1.05, r * 1.0, .30), [cell] if isinstance(cell, str) else list(cell), n, s, core=.55)


def strip(M, F, C):
    M['pics'] = bl.material('rv_pics', '#ffffff', image=pictures(), stain=0, grain=.03)
    # 東の台: 花の車
    flower_cart(M, F, C, 6.10, 24.75)
    street_tree(F, M, 7.62, 24.95, 3)
    lamp(M, 4.72, 23.55)
    # まん中の台: 古本の屋台
    bookstall(M, -3.55, 24.95)
    street_tree(F, M, -1.85, 25.0, 8, 5.9, 1.26, 90, ('bush_a', 'bush_b'), 0, .11, (1, 1, 1))       # すずかけ。葉の下に門と川が、上に城の屋上が見える高さ
    lamp(M, -1.22, 23.55)
    # 橋のたもと: チェスの馬の石像、街灯、鉢
    for s in (-1, 1):
        x = BX + s * 4.42
        pedestal(M, x, 25.05, w=.42, h=1.30)
        kit.piece('n', (x, 25.05, 1.30), 1.25, M, G, 'marble' if s < 0 else 'basalt', yaw=math.radians(-s * 34), tris=440)      # 西は白、東は黒
        lamp(M, BX + s * 4.88, 23.55)
        planter(M, F, BX + s * 3.72, 23.75, ('olive_a',), 14, .44, seed=s)
    # 西の台: 画家と自転車
    easel(M, -20.55, 24.15, .12)
    bicycle(M, -21.85, 25.38, math.pi + .03, -.16)
    street_tree(F, M, -22.45, 24.55, 5)
    lamp(M, -19.62, 23.55)
    # 東のすみ（広場から来る道のわき）: 長いすと鉢
    bench(M, 8.95, 23.75, 0)
    planter(M, F, 8.40, 23.30, ('geranium',), 12, .36, r=.26, h=.40, up=.12)
    kit.bunting(C, (-23.0, 22.4, 3.05), (-19.62, 23.55, 2.62), sag=.35, n=13)
    kit.bunting(C, (-19.62, 23.55, 2.62), (BX - 4.88, 23.55, 2.62), sag=.30, n=11, start=1)


# ================================================================ 城へつづく通路
def ivy(F, W, us, vs, n, cells, s=.46, seed=0, d=.07, tint=(1, 1, 1), shape=None):
    """壁をはうつる草。shape(u,v)→0..1 で、こみぐあいを変える"""
    r = np.random.default_rng(seed)
    k = 0
    while k < n:
        u, v = r.uniform(*us), r.uniform(*vs)
        if shape and r.uniform() > shape((u - us[0]) / (us[1] - us[0]), (v - vs[0]) / (vs[1] - vs[0])):
            continue
        p = W.p(u, v, d + r.uniform(0, .06))
        F.card(p, Vector(W.n) + Vector(r.normal(0, .28, 3)) + Vector((0, -.25, .12)), s * r.uniform(.8, 1.2), cells[k % len(cells)], ref=W.p(u, v, -.6), sway=.12, tint=tint, occ=.80 + .2 * r.uniform())
        k += 1


def passage(M, F):
    """城へつづく高い通路。kit.viaduct と同じ寸法（北は、城の側のつづきとつながる）で、見える東の面だけを作る"""
    y0, top = 8.5, 3.2
    # 陸の口（奥はふさがっている）と、川の上の吹き抜けの口（水まで足をおろす）
    for a, b, foot, n, r, crown, dep, mat in ((y0, YS, -.1, 4, 1.28, 2.35, .7, 'pass'), (YS, YN + .5, WZ - .1, 4, 1.42, 1.65, .85, 'pass_w')):
        W, land = Wall((XW, a, foot), (1, 0, 0)), foot > -1
        L = b - a
        s = L / n
        for i in range(n):
            if land and not i:          # いちばん南は、画面のはしにかすかに入るだけ。生けがきで閉じる（greens）
                continue
            o = dict(u0=s / 2 - r, u1=s / 2 + r, v0=0, v1=crown - foot, arch=r, depth=dep, sill=False)
            bl.facade(Wall((XW, a + i * s, foot), (1, 0, 0)), s, top - foot, [o], M[mat], G)
            if land:
                pts = [(s / 2 - r, 0), *bl.arch_pts(s / 2 - r, s / 2 + r, crown - foot - r, r), (s / 2 + r, 0)]
                mesh('q', [Vector((XW - dep, a + i * s + p[0], foot + p[1])) for p in pts], [tuple(range(len(pts)))[::-1]], M['pass_d'], G)
            wslab(W, (i * s, i * s + s), (top - foot - .30, top - foot - .14), (-.02, .10), M['trav'], .02, under=True)
            if not land and i:      # 水を切る足
                wslab(W, (i * s - .62, i * s + .62), (0, 1.05), (0, .34), M['bank'], .10)
        k = int(L / 1.5)
        for i in range(k):
            y = a + (i + .5) * L / k
            if y < y0 + 4.35:
                continue
            slab((XW - .30, y - .40, top), (XW, y + .40, top + .64), M['pass'], .04)
    W = Wall((XW, y0, 0), (1, 0, 0))
    # 小さな木戸・猫の通る穴・たいまつ受け
    bay = (YS - y0) / 4
    u = 2.5 * bay + .30
    D = Lump()
    a, b = u - .56, u + .56
    pts = bl.arch_pts(a, b, 1.18, .56, 8)
    D.add([W.p(p[0], p[1], -.62) for p in [(a, 0), *pts, (b, 0)]], [tuple(range(11))[::-1]], M['door2'])
    for i in range(1, 6):
        q = a + 1.12 * i / 6
        z = 1.18 + math.sqrt(max(0, .56 ** 2 - (q - u) ** 2))
        D.quad([W.p(q - .011, 0, -.614), W.p(q + .011, 0, -.614), W.p(q + .011, z, -.614), W.p(q - .011, z, -.614)], M['wood_d'])
    for z in (.36, 1.12):
        D.quad([W.p(a, z, -.608), W.p(b, z, -.608), W.p(b, z + .10, -.608), W.p(a, z + .10, -.608)], M['iron'])
    D.done('door')

    def rim(pi, po, d0, d1, name):
        """口のまわりの石"""
        v, f = [], []
        for p, q in zip(pi, po):
            v += [W.p(*p, d0), W.p(*q, d0), W.p(*q, d1), W.p(*p, d1)]
        for i in range(len(pi) - 1):
            c, d = i * 4, i * 4 + 4
            f += [(c, c + 1, d + 1, d), (c + 1, c + 2, d + 2, d + 1), (c, d, d + 3, c + 3)]
        mesh(name, v, [q[::-1] for q in f], M['trav'], G)
    rim([(a, 0), *pts, (b, 0)], [(a - .20, 0), *bl.arch_pts(a - .20, b + .20, 1.18, .76, 8), (b + .20, 0)], -.52, -.68, 'door_rim')
    rome.point('passdoor', XW + .5, y0 + u, .9)
    u = 3.5 * bay + .10
    pi = [(u - .20, .02), *bl.arch_pts(u - .20, u + .20, .30, .20, 8), (u + .20, .02)]
    rim(pi, [(u - .33, .02), *bl.arch_pts(u - .33, u + .33, .30, .33, 8), (u + .33, .02)], -.60, -.69, 'cat_rim')
    mesh('cat_hole', [W.p(p[0], p[1], -.665) for p in pi], [tuple(range(11))[::-1]], M['deep'], G)
    rome.point('cathole', XW + .3, y0 + u, .2)
    for u in (2 * bay, 3 * bay):
        tube([W.p(u, 1.72, 0), W.p(u, 1.66, .16), W.p(u, 1.86, .26)], .020, M['iron'], G, 4)
        lathe([(.04, 0), (.10, .20), (.03, .12)], W.p(u, 1.86, .26), M['iron'], G, 7)
        lathe([(.045, .10), (.055, .24), (0, .28)], W.p(u, 1.86, .26), M['wood_d'], G, 5)
    rome.point('torchwall', XW + .3, y0 + 2 * bay, 2.1)
    # つた と、角からあふれるブーゲンビリア
    ivy(F, W, (3.2, 6.9), (.1, 3.1), 38, ('vine_a', 'vine_a', 'vine_b'), .52, 3, shape=lambda a, b: (1 - abs(a - .5) * 1.7) * (1.15 - b * .75))
    ivy(F, W, (YS - y0 - 2.5, YS - y0 + .5), (1.5, 4.0), 44, ('boug_a', 'boug_b', 'boug_a'), .52, 5, d=.10, shape=lambda a, b: min(1, .15 + a * 1.1) * (.25 + b * .9))


def beyond(M, F):
    """通路のむこうの木。壁の上にこんもりのぞく。北西（方位 -38〜-25度）は、遠くの聖堂のためにあけておく"""
    kit.round_tree(F, -26.7, 19.4, M, G, h=6.8, r=2.1, seed=11, cards=74, collide=False, tint=(.92, .98, .90))
    kit.cypress(F, -26.2, 15.9, M, G, h=7.4, r=.70, seed=3, cards=56, collide=False)


def greens(M, F):
    """岸の石のすきまから生えた草と木、南の芝生のへりの花"""
    W = Wall((-40, YN - .30, 0), (0, -1, 0))
    hang = lambda a, b: (1 - abs(a - .5) * 1.6) * (.2 + b)  # noqa: E731
    for x, w, h, n, s in ((-20.9, 2.4, 1.7, 26, 1), (-.35, 1.5, 1.2, 0, 2), (7.35, 1.3, 1.5, 12, 4), (-7.6, 1.4, 1.1, 12, 7)):
        if n:
            ivy(F, W, (x + 40 - w / 2, x + 40 + w / 2), (-h, .10), n, ('vine_a', 'vine_b', 'vine_a'), .62, s, d=.10, shape=hang)
    # 通路のむこうの岸は、口をとおしてちらりと見えるだけ。壁は作らず、しげみで閉じる
    r = np.random.default_rng(11)
    for i in range(26):
        x, z = -24.4 - i * .33, WZ + .35 + 1.5 * r.uniform() * (1 - i / 40)
        F.card((x, YN + .1 + .5 * r.uniform(), z), (r.normal(0, .3), -1, .35), r.uniform(1.25, 1.75), ('bush_b', 'vine_a', 'bush_a')[i % 3], ref=(x, YN + 2, WZ), sway=.15, tint=(.80, .92, .78), occ=.70 + .1 * z)
    for i in range(16):         # 通路の南のはし（横長の画面の、左のすみ）
        F.card((XW - .15 + .3 * r.uniform(), 11.3 + 1.7 * r.uniform(), .35 + 2.5 * r.uniform()), (1, -.45, .25), r.uniform(.8, 1.1), ('vine_a', 'bush_a', 'vine_b')[i % 3], ref=(XW - 1, 12.4, .6), sway=.12, tint=(.88, .96, .84), occ=.70 + .3 * r.uniform())
    # 石積みから生えたいちじく
    x, y, z = -17.0, YN - .28, -1.15
    r = np.random.default_rng(5)
    for a, L in ((-.9, .9), (-.2, 1.15), (.6, .95), (1.2, .7)):
        e = (x + math.sin(a) * L, y - .42 * L, z + math.cos(a) * L)
        tube([(x, y + .1, z), (x + math.sin(a) * L * .4, y - .30 * L, z + .25 * L), e], .035, M['trunk'], G, 4, taper=(1.2, .5))
        for _ in range(5):
            F.card(Vector(e) + Vector(r.normal(0, .20, 3)), (r.normal(0, .4), -1, .4), r.uniform(.50, .66), 'bush_b', ref=(x, y + .5, z - .2), sway=.3, tint=(1.05, 1.08, .86))
    for x in (-21.8, -18.1, -19.7, 1.0 - 8.9):        # 水ぎわのあし
        for k in range(3):
            F.card((x + r.normal(0, .22), YN - .74, WZ + .42), (r.normal(0, .2), -1, .1), r.uniform(.8, 1.05), 'grass', ref=(x, YN, WZ - .4), sway=.5, tint=(.86, .92, .72))
    # 南の芝生との境の縁石と、低い花
    for a, b in chunks(XW, XE, 4.7):
        slab((a, 16.36, -.02), (b, 16.59, .10), M['trav'])
    slab((XE + .02, 16.36, -.02), (XE + .26, 18.90, .10), M['trav'])      # 東の広場の草地とのさかい（歩ける所の外）。角からは、広場の縁石が続ける
    slab((XE + .02, 18.92, -.02), (XE + .38, 19.23, .11), M['trav'])
    kit.verge(F, XE + .45, 9.5, 16.6, 18.5, 14, seed=6, cells=('geranium', 'daisy', 'grass', 'lavender'), h=(.24, .32))
    for x0, x1, cells, n, h in ((-22.6, -15.5, ('daisy', 'grass'), 12, (.22, .30)), (-14.5, -9.5, ('geranium', 'daisy', 'white_a'), 14, (.24, .32)), (-7.5, -1.0, ('grass', 'daisy', 'lavender'), 14, (.22, .32)), (.5, 7.6, ('geranium', 'lavender', 'white_b'), 16, (.24, .32))):
        kit.verge(F, x0, x1, 15.72, 16.22, n, seed=int(x0 * 3) % 97, cells=cells, h=h)


def shade():
    """画面の手前（南）に立っているはずの並木のかげ。木そのものは描かず、石だたみに木もれ日だけを落とす"""
    sh = Foliage()
    for i, (x, y, z, r) in enumerate(((8.2, 13.6, 6.4, 2.6), (.6, 13.2, 6.2, 2.7), (-8.4, 13.4, 6.4, 2.4), (-16.2, 13.2, 6.2, 2.6))):
        sh.crown((x, y, z), (r, r * .9, .95), ['bush_a'], 110, 1.0, seed=60 + i, core=.40, lobes=7)
    sh.vis = lambda p: 1.0
    n0 = set(bpy.data.objects)
    sh.occluder('occ_river_front')
    for o in set(bpy.data.objects) - n0:
        o.visible_camera = False


def build(M, F, C):
    mats(M)
    water()
    north_bank(M)
    landing(M)
    houseboat(M, F, C)
    boats(M)
    south_edge(M)
    east_bank(M)
    bridge(M)
    passage(M, F)
    beyond(M, F)
    strip(M, F, C)
    greens(M, F)
    trim()
    shade()


CAMS = {
    'r_axis': ((-12, 14, 3), (-12, 40, 3.4), 44, 0),
    'r_east': ((4, 14, 3), (-1.5, 34, 2.6), 44, 0),
}
EYES = [(-3.55, 19.8, 1.5), (6.1, 19.6, 1.5), (-20.6, 19.1, 1.5)]      # 屋台・花の車・絵は、立ち止まって見る物。すこし近くから見たことにして、絵を細かくする


# ================================================================ 遠景
def far(pan, M, layer):
    """川べりと城の広場から見える、朝の街。目は街の (-10,28,2.5)。
    本当の画面に写るのは、左右 -64〜+35度の、地平から 4度より上だけ（下は城と土手がかくす）。だから、家並みは遠く低くおき、
    高く出るもの（聖堂の丸屋根・丘のかさ松・鐘楼）で形を作る。まん中（-20〜+15度）は城のうしろなので、静かな丘だけにする"""
    if layer != 'far':
        return
    r = np.random.default_rng(21)
    base, pol = -4.0, pan.pol
    H = lambda n, a, b, D, s=.10: pan.hazy(bl.material(n, a, b, s, stain=.3, stain_scale=.05, grain=0), D)  # noqa: E731
    pan.hills(M, -6, ((6500, 430, 1.1), (4200, 250, 3.0), (2500, 110, .6)))
    mesh('ground', [tuple(pol(a, 3000, base)) for a in range(-95, 96, 10)] + [(60, -10, base), (-60, -10, base)], [tuple(range(22))], M['street'], 'far')

    def ridge(a0, a1, d, h, seed, pines, trees, big=(21, 29), skew=.5):
        """街の中の緑の丘。上に、かさ松の並ぶ道"""
        n, v, f = 60, [], []

        def top(t):
            t = min(1, max(0, t)) ** (math.log(.5) / math.log(skew))         # 頂を左右へよせる
            return h * math.sin(math.pi * t) ** .6 * (.88 + .08 * math.sin(t * 9 + seed) + .04 * math.sin(t * 23 + seed * 2))
        for i in range(n + 1):
            t = i / n
            az = a0 + (a1 - a0) * t
            v += [tuple(pol(az, d - 190, base)), tuple(pol(az, d - 80, base + top(t) * .62)), tuple(pol(az, d, base + top(t))), tuple(pol(az, d + 120, base))]
        for i in range(n):
            for j in range(3):
                a = i * 4 + j
                f.append((a, a + 4, a + 5, a + 1))
        mesh('ridge', v, f, M['grass'], 'far', smooth=True)
        for i in range(trees):
            t, q = r.uniform(.02, .98), r.uniform(0, 1) ** .7
            z = top(t) * (.62 * q / .58 if q < .58 else .62 + .38 * (q - .58) / .42)
            pan.blob(pol(a0 + (a1 - a0) * t, d - 185 + 183 * q, base + z + 2), r.uniform(6, 12), M[('tree', 'pine', 'tree', 'cyp')[i % 4]], .30, 3, (1.25, 1.1, .85), 2)
        for i in range(pines):
            t = .08 + .84 * (i + r.uniform(-.35, .35)) / max(1, pines - 1)
            pan.pine(pol(a0 + (a1 - a0) * t, d - 6 + r.uniform(-14, 8), base + top(t) - 2), r.uniform(*big), r.uniform(9, 13.5), M, 9)
    ridge(-88, -40, 540, 80, 1.0, 17, 130, skew=.56)
    ridge(-25, 23, 980, 92, 3.1, 15, 70, (22, 30))
    ridge(27, 70, 620, 66, 2.4, 13, 90, skew=.42)
    pan.city(M, 175, 900, 1500, base, gap=((-32, 10.5, 330), (-32, 6.5, 235), (-64, 23, 350), (-1, 21, 620), (49, 21, 430)), trees=230)
    # 川ぞいのすずかけの並木（家なみの足もとをかくす）
    for a0, a1, d in ((-88, -14, 128), (12, 88, 140)):
        az = a0
        while az < a1:
            az += math.degrees(r.uniform(8.5, 12) / d)
            pan.tree(pol(az, d + r.uniform(-5, 5), base + r.uniform(2.0, 3.6)), r.uniform(5.2, 7.0), M, 6, 'tree' if r.uniform() < .8 else 'pine')
    # 大きな聖堂。西のはしに立つと、通路のむこうに、丸屋根が大きく見える。朝の空気に、少しとけている
    B = dict(M, travert=H('rf_tr', '#F3E3C6', '#DDC8A4', 2100), lead=H('rf_le', '#8FA6B2', '#768F9C', 2100), dark=H('rf_dk', '#6F6962', '#605A54', 1900))
    pan.basilica(pol(-32, 450, base + 19), 25.5, B)

    def dome(az, d, s, z, wall='w3'):
        """教会。三角の破風と、窓のある丸屋根"""
        q = pol(az, d, base + z)
        bl.box((q.x - 1.3 * s, q.y - s, q.z - 30), (q.x + 1.3 * s, q.y + s, q.z + 1.1 * s), M[wall], 'far')
        mesh('ped', [(q.x - 1.3 * s, q.y - s - .1, q.z + 1.1 * s), (q.x + 1.3 * s, q.y - s - .1, q.z + 1.1 * s), (q.x, q.y - s - .1, q.z + 1.62 * s)], [(0, 1, 2)], B['travert'], 'far')
        lathe([(.84 * s, 1.0 * s), (.84 * s, 1.12 * s), (.76 * s, 1.14 * s), (.76 * s, 1.72 * s), (.90 * s, 1.76 * s), (.90 * s, 1.84 * s)], q, B['travert'], 'far', 24)
        lathe([(.80 * math.cos(t) * s, (1.84 + .92 * math.sin(t)) * s) for t in np.linspace(0, 1.38, 10)], q, B['lead'], 'far', 24)
        lathe([(.17 * s, 2.72 * s), (.17 * s, 3.04 * s), (.21 * s, 3.06 * s), (.05 * s, 3.26 * s), (0, 3.36 * s)], q, B['travert'], 'far', 12)
        for k in range(10):
            a = -math.pi * (k + .5) / 10
            w = Vector((math.cos(a), math.sin(a), 0)); t = Vector((-w.y, w.x, 0)); o = q + w * .775 * s
            mesh('dw', [o - t * .08 * s + Vector((0, 0, 1.24 * s)), o + t * .08 * s + Vector((0, 0, 1.24 * s)), o + t * .08 * s + Vector((0, 0, 1.60 * s)), o - t * .08 * s + Vector((0, 0, 1.60 * s))], [(0, 1, 2, 3)], B['dark'], 'far')
    for az, d, s, z, w in ((25.5, 330, 13.5, 11, 'w3'), (32.6, 300, 8.0, 12, 'w1'), (-51.5, 330, 9.5, 12, 'w5'), (-17.5, 520, 13.0, 14, 'w0'), (63, 380, 9.5, 12, 'w0')):
        dome(az, d, s, z, w)
    for az, d, s, h in ((19.6, 240, 2.7, 39), (29.6, 270, 2.9, 41), (56, 250, 2.6, 34), (-42.2, 270, 2.8, 42), (-22.4, 260, 2.7, 41), (-58.5, 300, 2.8, 40)):      # 鐘楼
        q = pol(az, d, base)
        bl.box((q.x - s, q.y - s, q.z - 10), (q.x + s, q.y + s, q.z + h), M['roof1' if s < 2.75 else 'w4'], 'far')
        for k in range(4):
            z = q.z + h - 24 + k * 6
            bl.box((q.x - s * 1.09, q.y - s * 1.09, z - 1.3), (q.x + s * 1.09, q.y + s * 1.09, z - .7), B['travert'], 'far')
            for u in (-.45, .45):
                mesh('bw', [(q.x + (u - .24) * s, q.y - s - .05, z), (q.x + (u + .24) * s, q.y - s - .05, z), (q.x + (u + .24) * s, q.y - s - .05, z + 3.6), (q.x + (u - .24) * s, q.y - s - .05, z + 3.6)], [(0, 1, 2, 3)], B['dark'], 'far')
        k = s * 1.14
        mesh('sp', [(q.x - k, q.y - k, q.z + h), (q.x + k, q.y - k, q.z + h), (q.x + k, q.y + k, q.z + h), (q.x - k, q.y + k, q.z + h), (q.x, q.y, q.z + h + 5.5)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], M['roof0'], 'far')
    for i in range(60):         # 屋根のあいだの松と糸杉
        az, d = r.uniform(-84, 84), r.uniform(185, 520)
        if -19 < az < 17 or abs(az + 32) < 9:
            continue
        q = pol(az, d, base + d * .014)
        if i % 3 == 0:
            pan.pine(q, r.uniform(20, 26), r.uniform(8, 11), M, 9)
        elif i % 3 == 1:
            pan.cypress(q, r.uniform(17, 25), r.uniform(2.0, 3.0), M)
        else:
            pan.tree(q + Vector((0, 0, 4)), r.uniform(6, 10), M)
    for az, d, h, w in ((-41.3, 300, 31, 12), (-24.6, 330, 29, 11.5), (-38.6, 350, 27, 10), (21.9, 300, 29, 11), (36, 280, 30, 12)):   # 丸屋根の額ぶちになる松
        pan.pine(pol(az, d, base + d * .014), h, w, M, 12)
