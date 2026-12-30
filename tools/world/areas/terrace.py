"""城の屋上テラス。旅の終わりに、兄が待っている場所。いつも夕焼け。
見せ場は遠くの空と街なので、手前は低い胸壁と、かがり火・鐘・階段の小塔・望遠鏡だけにして、広い床をあける。

まん中は (0, 200)。胸壁は、北が半円で、東西はまっすぐ南へのびる。まん中の南（カメラの立つ側）には、形も影も作らない。
方位は「北が 0、東まわり」。日は西北西 (285度) に低く、影は東南東へ、高さの5倍のびる。
"""
from __future__ import annotations
import math
import numpy as np
import bpy
from mathutils import Vector, Matrix, noise
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, material
from rome import ccyl, point

G = 'terrace'
CX, CY = 0.0, 200.0
SUN = plan.sun('sunset')

# 胸壁の割りふり（方位）。兄が街をながめる -26..+11 だけは、歯も火も置かない静かな低い壁にする
R0, R1 = 8.16, 8.76           # 胸壁の内がわと外がわの半径
LOW = .72                     # 低い所の高さ（笠石の上）
WEST, EAST = -164.0, 164.0    # 端。±90 から先は、まっすぐ南へのびる（P を見る）
FIRES = (-29.5, 14.0)         # かがり火の台
BELL, BELL_R = -58.0, .84      # 鐘の台（円い基壇）の向きと半径
BELL_C = (CX + math.sin(math.radians(BELL)) * 8.46, CY + math.cos(math.radians(BELL)) * 8.46)
TOR, TOR_R, TOR_AZ = (7.34, 204.95), 1.15, -137.0   # 階段の小塔: まん中・半径・戸口の向き
MERLI = ((-161.5, -152.0), (-145.0, -135.5), (-128.5, -119.0), (-112.0, -102.5), (-95.0, -85.5), (-79.0, -69.5), (-46.5, -36.5),
         (21.5, 30.0), (37.5, 46.0), (70.5, 80.0), (87.0, 95.5), (103.5, 113.0), (120.0, 129.5), (136.5, 146.0), (153.0, 162.5))
ROTTO = 6                     # くずれた歯の番号


# ================================================================ 素材
class Paint:
    """bl.material の色の上へ、石の目地・雨だれ・苔を描き足す筆。面を増やさずに、近くで見る壁を豊かにする"""

    def __init__(self, m):
        self.N = N = bl.Nodes(m.node_tree)
        self.bs = next(n for n in m.node_tree.nodes if n.type == 'BSDF_DIFFUSE')
        self.col = self.bs.inputs[0].links[0].from_socket
        g, q, r = N.new('ShaderNodeNewGeometry'), N.new('ShaderNodeSeparateXYZ'), N.new('ShaderNodeSeparateXYZ')
        self.pos = g.outputs['Position']; N.link(self.pos, q.inputs[0]); N.link(g.outputs['Normal'], r.inputs[0]); self.nor = g.outputs['Normal']
        self.x, self.y, self.z, self.nz = q.outputs[0], q.outputs[1], q.outputs[2], r.outputs[2]

    def put(self, sock, v):
        if hasattr(v, 'links'):
            self.N.link(v, sock)
        else:
            sock.default_value = v

    def op(self, kind, *a):
        n = self.N.new('ShaderNodeMath', operation=kind)
        for s, v in zip(n.inputs, a):
            self.put(s, v)
        return n.outputs[0]

    def noise(self, scale, stretch=(1, 1, 1), detail=4.0, off=(0, 0, 0)):
        mp = self.N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; mp.inputs['Location'].default_value = off
        self.N.link(self.pos, mp.inputs[0])
        n = self.N.new('ShaderNodeTexNoise', i_Scale=scale, i_Detail=detail, i_Roughness=.62)
        self.N.link(mp.outputs[0], n.inputs[0])
        return n.outputs[0]

    def ramp(self, v, a, b, c=0.0, d=1.0):
        r = self.N.new('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        for s, q in zip(r.inputs, (v, a, b, c, d)):
            self.put(s, q)
        return r.outputs[0]

    def mul(self, fac, rgb):
        self.col = bl._mix(self.N, fac, self.col, bl._mix(self.N, 1.0, self.col, rgb, 'MULTIPLY'))

    def lay(self, fac, rgb):
        self.col = bl._mix(self.N, fac, self.col, bl.lin(rgb) if isinstance(rgb, str) else rgb)

    def az(self, c=(CX, CY)):
        """まん中から見た方位（ラジアン）。継ぎ目は、何も無い南へ回す"""
        return self.op('ARCTAN2', self.op('SUBTRACT', self.x, c[0]), self.op('SUBTRACT', self.y, c[1]))

    def giro(self, r):
        """胸壁に沿った長さ（P と同じ道すじ）"""
        q = self.op('LESS_THAN', self.y, CY)
        s = self.op('MULTIPLY', self.op('SIGN', self.op('SUBTRACT', self.x, CX)), self.op('ADD', math.pi / 2 * r, self.op('SUBTRACT', CY, self.y)))
        return self.op('ADD', self.op('MULTIPLY', self.op('MULTIPLY', self.az(), r), self.op('SUBTRACT', 1.0, q)), self.op('MULTIPLY', s, q))

    def rad(self, c=(CX, CY)):
        a, b = self.op('SUBTRACT', self.x, c[0]), self.op('SUBTRACT', self.y, c[1])
        return self.op('SQRT', self.op('ADD', self.op('MULTIPLY', a, a), self.op('MULTIPLY', b, b)))

    def blocks(self, u, v, w, h, tone=.12, size=.018, warp=.03, seed=0.0, offset=.5):
        """石積み。戻り値は (石ごとの色, 目地)。線を少しふるわせて、手で描いたようにする"""
        q = self.op('MULTIPLY', self.op('SUBTRACT', self.noise(1.6, off=(seed, 3, 1)), .5), warp * 2)
        c = self.N.new('ShaderNodeCombineXYZ')
        self.put(c.inputs[0], self.op('ADD', u, q)); self.put(c.inputs[1], self.op('ADD', v, q)); c.inputs[2].default_value = seed
        b = self.N.new('ShaderNodeTexBrick', offset=offset, squash=1.0)
        self.N.link(c.outputs[0], b.inputs['Vector'])
        for k, val in (('Color1', (1 + tone * .55, 1 + tone * .48, 1 + tone * .36, 1)), ('Color2', (1 - tone, 1 - tone * 1.1, 1 - tone * 1.2, 1)), ('Mortar', (1, 1, 1, 1)), ('Scale', 1.0),
                       ('Mortar Size', size), ('Mortar Smooth', .35), ('Bias', -.05), ('Brick Width', w), ('Row Height', h)):
            b.inputs[k].default_value = val
        return b.outputs[0], b.outputs[1]

    def lines(self, cf, fade=(.30, .62), joint=(.60, .52, .45), depth=.5, keep=.35):
        """石積みを色へのせる。目地はところどころ薄れて、壁にとけ込む"""
        col, f = cf
        self.col = bl._mix(self.N, 1.0, self.col, col, 'MULTIPLY')
        self.mul(self.op('MULTIPLY', f, self.ramp(self.noise(.55, off=(5, 1, 9)), fade[0], fade[1], keep, 1.0)), joint)
        if depth:
            b = self.N.new('ShaderNodeBump', i_Strength=depth, i_Distance=.03, invert=True)
            old = self.bs.inputs['Normal'].links
            if old:
                self.N.link(old[0].from_socket, b.inputs['Normal'])
            self.N.link(f, b.inputs['Height']); self.N.link(b.outputs[0], self.bs.inputs['Normal'])

    def drip(self, z0, length, amt=.5, rgb=(.66, .58, .50)):
        """z0 の縁から垂れた雨だれ"""
        n = self.ramp(self.noise(1.0, (2.3, 2.3, .13), 5, (z0, 0, 0)), .48, .70)
        self.mul(self.op('MULTIPLY', self.op('MULTIPLY', n, self.ramp(self.z, z0 - length, z0 - .02)), self.op('MULTIPLY', amt, self.op('LESS_THAN', self.z, z0))), rgb)

    def damp(self, z0, z1, amt=.6, moss=.35):
        """足もとの湿りと苔。z1 まで上がるにつれて消える"""
        z = self.op('ADD', self.z, self.op('MULTIPLY', self.op('SUBTRACT', self.noise(1.1, off=(2, 8, 4)), .5), (z1 - z0) * 1.5))
        self.mul(self.op('MULTIPLY', self.ramp(z, z1, z0), amt), (.60, .56, .50))
        if moss:
            self.lay(self.op('MULTIPLY', self.op('MULTIPLY', self.ramp(z, z1 * .8, z0), self.ramp(self.noise(2.6, off=(9, 2, 6)), .46, .64)), moss), '#8A9258')

    def lichen(self, amt=.5):
        """上を向いた面に付く、金色と灰緑の地衣"""
        up = self.ramp(self.nz, .45, .85)
        self.lay(self.op('MULTIPLY', self.op('MULTIPLY', up, self.ramp(self.noise(3.4, off=(4, 9, 2)), .57, .64)), amt), '#C39A4A')
        self.lay(self.op('MULTIPLY', self.op('MULTIPLY', up, self.ramp(self.noise(2.3, off=(14, 3, 8)), .56, .66)), amt * .8), '#97987A')

    def pores(self, amt=.45):
        """石灰石の、横にのびた小さな穴"""
        n = self.noise(9.0, (1, 1, 5.5), 3, (3, 3, 3))
        self.mul(self.op('MULTIPLY', self.ramp(n, .60, .68), amt), (.62, .52, .42))

    def shine(self, d, lo, hi, a=.25, b=1.0):
        """みがいた金物。d の方向を向いた面ほど明るく塗り、つやがあるように見せる"""
        n = self.N.new('ShaderNodeVectorMath', operation='DOT_PRODUCT'); self.N.link(self.nor, n.inputs[0]); n.inputs[1].default_value = Vector(d).normalized()
        self.col = bl._mix(self.N, self.ramp(n.outputs['Value'], a, b), bl._mix(self.N, 1.0, self.col, lo, 'MULTIPLY'), bl._mix(self.N, 1.0, self.col, hi, 'MULTIPLY'))

    def done(self):
        self.N.link(self.col, self.bs.inputs[0])


def painted(name, base, var, f, **k):
    """素材を1つ作り、f(筆) で描き足す"""
    if name in bl._mats:
        return bl._mats[name]
    m = material(name, base, var, **k)
    p = Paint(m); f(p); p.done()
    return m


def mats(M):
    brk = dict(scale=.7, stain=.45, stain_scale=.35, grain=.08, bump=.25)
    stn = dict(scale=.9, stain=.40, stain_scale=.45, grain=.05, bump=.22)

    def muro(p):
        u = p.giro(8.2)
        p.lines(p.blocks(u, p.z, .36, .118, .19, .011, .012, 2.0), keep=.45, joint=(.62, .52, .44))
        old = p.ramp(p.noise(.55, (1, 1, 1.4), 6, (1, 15, 7)), .60, .64)      # はげ残った漆喰
        p.lay(p.op('MULTIPLY', old, .55), '#E8CFA8')
        for deg, k in ((-49.0, .5), (26.6, 1.7)):                              # ひび割れ。草の生える所
            d = p.op('ABSOLUTE', p.op('SUBTRACT', p.op('SUBTRACT', u, math.radians(deg) * 8.2), p.op('MULTIPLY', p.op('SUBTRACT', p.noise(2.2, off=(k, k, k), detail=5), .5), .55)))
            p.mul(p.op('MULTIPLY', p.ramp(d, .030, .006), .85), (.22, .17, .15))
        p.drip(.60, .50, .45); p.damp(.05, .42, .50, .45)

    def torre(p):
        p.lines(p.blocks(p.op('MULTIPLY', p.az(TOR), 1.15), p.z, .36, .118, .19, .011, .012, 5.0), keep=.45, joint=(.62, .52, .44))
        p.lay(p.op('MULTIPLY', p.ramp(p.noise(.6, (1, 1, 1.4), 6, (8, 1, 3)), .60, .64), .55), '#E8CFA8')
        p.drip(2.42, 1.3, .50); p.damp(.05, .60, .50, .45)

    def muretto(p, u, z0, z1, seed):       # 鐘の台と柱のれんが
        p.lines(p.blocks(u, p.z, .36, .118, .19, .011, .012, seed), keep=.45, joint=(.62, .52, .44))
        p.lay(p.op('MULTIPLY', p.ramp(p.noise(.7, (1, 1, 1.4), 6, (4, 11, 3)), .60, .64), .5), '#E8CFA8')
        p.drip(z1, .6, .45); p.damp(z0 + .04, z0 + .40, .45, .45)

    def orlo(p):
        p.lines(p.blocks(p.giro(7.9), p.op('ADD', p.rad(), 40), .93, 60.0, .12, .014, .006, 1.0, 0.0), keep=.55, depth=.6)
        p.pores(.35); p.lichen(.35)

    def pietra(p):
        p.pores(.45); p.lichen(.55)
    M['t_muro'] = painted('t_muro', '#D99B6A', '#BE7D4E', muro, **brk)
    M['t_torre'] = painted('t_torre', '#D99B6A', '#C08050', torre, **brk)
    M['t_tamburo'] = painted('t_tamburo', '#D99B6A', '#BE7D4E', lambda p: muretto(p, p.op('MULTIPLY', p.az(BELL_C), BELL_R), .0, .84, 9.0), **brk)
    M['t_pila'] = painted('t_pila', '#D99B6A', '#BE7D4E', lambda p: muretto(p, p.op('ADD', p.x, p.y), .97, 1.77, 4.0), **brk)
    M['t_orlo'] = painted('t_orlo', '#E2D0AC', '#C9B48C', orlo, **stn)
    M['t_pietra'] = painted('t_pietra', '#EBDBBB', '#D3BF98', pietra, **stn)
    M['t_cotto'] = painted('t_cotto', '#C4875B', '#A9683F', lambda p: p.lines(p.blocks(p.giro(8.2), p.z, .22, .07, .2, .010, .01, 3.0), keep=.5), **brk)   # くずれた所に出た、中のれんが
    left = (SUN[0], SUN[1] - .55, .55)
    M['t_bronzo'] = painted('t_bronzo', '#A8783F', '#857A56', lambda p: p.shine(left, (.66, .56, .56), (2.1, 1.75, 1.25)), scale=2.6, stain=.30, stain_scale=1.4, grain=.06)
    M['t_ottone'] = painted('t_ottone', '#BC8B48', '#9C6F38', lambda p: p.shine(left, (.42, .36, .36), (1.75, 1.6, 1.4)), scale=3.0, stain=.20, stain_scale=2.0, grain=.04)
    M['t_ferro'] = painted('t_ferro', '#4A4450', '#3A353F', lambda p: p.shine(left, (.75, .72, .80), (1.7, 1.45, 1.25)), scale=3.0, stain=.25, stain_scale=2.0, grain=.08)
    M['t_vimini'] = painted('t_vimini', '#D2A263', '#A87840', lambda p: p.lines(p.blocks(p.op('MULTIPLY', p.az((-2.72, 205.95)), .19), p.z, .044, .022, .30, .006, .0, 6.0), keep=.9, joint=(.42, .32, .24), depth=.8), scale=5, stain=.15, grain=.05)
    M['t_lana'] = material('t_lana', '#39496F', '#2D3B5E', 9, stain=.15, grain=.10)          # 兄の色の毛布
    M['t_lana2'] = material('t_lana2', '#DAD5CB', '#C5BFB6', 9, stain=.12, grain=.08)
    M['t_lana3'] = material('t_lana3', '#B5503A', '#9A3F2E', 9, stain=.12, grain=.08)
    M['t_arancia'] = material('t_arancia', '#FF9A2C', '#F08218', 6, stain=.1, grain=.06)
    M['t_legno'] = material('t_legno', '#8E5B3C', '#6E4530', 3.0, stretch=(1, 1, .25), stain=.35, stain_scale=.9, grain=.10, bump=.2)
    M['t_scuro'] = material('t_scuro', '#4B3D38', '#392E2B', 1.0, stain=.3, grain=.08)
    return M


# ================================================================ 形の道具
def P(az, r, z=0.0):
    """方位(度)と、まん中からの距離で決めた点。±90度から先は円をはなれて、まっすぐ南へのびる（胸壁の切れ目を、横長の画面に入れないため）"""
    a = math.radians(az)
    if abs(az) > 90:
        return Vector((CX + math.copysign(r, az), CY - (abs(a) - math.pi / 2) * R0, z))
    return Vector((CX + math.sin(a) * r, CY + math.cos(a) * r, z))


class Tondo(Wall):
    """円い壁の座標系。bl.Wall と同じ使い方で、u は「壁を正面から見て右」。inside なら、輪の内がわを正面にする"""

    def __init__(self, c, r, az, inside=False):
        self.c, self.r, self.a0, self.s = Vector((*c, 0)), r, math.radians(az), 1 if inside else -1

    def p(self, u, v, d=0.0):
        a, r = self.a0 + self.s * u / self.r, self.r - self.s * d
        return self.c + Vector((math.sin(a) * r, math.cos(a) * r, v))


def arc(prof, a0, a1, n, mat, name='arc', smooth=True):
    """胸壁に沿った帯。prof は (半径, 高さ) の折れ線で、内がわの下から上へ、そして外へ。内を向いた面と上の面ができる"""
    v, f, m = [], [], len(prof)
    n = 1 if a0 * a1 > 0 and min(abs(a0), abs(a1)) >= 90 else n                 # まっすぐな所は割らない
    for i in range(n + 1):
        v += [P(a0 + (a1 - a0) * i / n, r, z) for r, z in prof]
    for i in range(n):
        for j in range(m - 1):
            p = i * m + j
            f.append((p, p + m, p + m + 1, p + 1))
    o = mesh(name, v, f, mat, G, smooth=smooth)
    if smooth:
        bl.sharp(o, 30)
    return o


def worn(o, amp=.010, k=2.6, chip=None, seed=0.0):
    """長い年月で丸くなった石。全体をわずかにゆらし、chip=(点, 半径, 深さ) の所を欠けさせる"""
    c = Vector((0, 0, 0))
    for v in o.data.vertices:
        c += v.co
    c /= max(1, len(o.data.vertices))
    for v in o.data.vertices:
        q = noise.noise_vector(v.co * k + Vector((seed, seed * .7, 0)))
        v.co += Vector((q.x, q.y, q.z * .8)) * amp
        for p, r, d in chip or ():
            e = (v.co - Vector(p)).length
            if e < r:
                v.co += (c - Vector(p)).normalized() * d * (1 - e / r) ** .6
    return o


def stone(a0, a1, r0, r1, z0, z1, mat, bevel=.022, n=2, wear=.010, chip=None, name='stone'):
    """輪に沿って置く石。a は方位、r は内と外の半径"""
    v, f = [], []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        v += [P(a, r0, z0), P(a, r0, z1), P(a, r1, z1), P(a, r1, z0)]
    for i in range(n):
        b = 4 * i
        f += [(b, b + 4, b + 5, b + 1), (b + 1, b + 5, b + 6, b + 2), (b + 2, b + 6, b + 7, b + 3), (b + 3, b + 7, b + 4, b)]
    f += [(0, 1, 2, 3), (4 * n + 3, 4 * n + 2, 4 * n + 1, 4 * n)]
    return worn(mesh(name, v, f, mat, G, bevel=bevel, seg=1), wear, chip=chip, seed=a0)


def plate(W, pts, d0, d1, mat, bevel=0.0, name='plate', wear=0.0):
    """壁に付く厚みのある形。裏の面は作らない。pts は正面から見て左回り"""
    n = len(pts)
    v = [W.p(u, z, d1) for u, z in pts] + [W.p(u, z, d0) for u, z in pts]
    o = mesh(name, v, [tuple(range(n))] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)], mat, G, bevel=bevel, seg=1)
    return worn(o, wear) if wear else o


def slab(W, us, vs, ds, mat, bevel=0.0, name='plate', wear=0.0):
    return plate(W, [(us[0], vs[0]), (us[1], vs[0]), (us[1], vs[1]), (us[0], vs[1])], ds[0], ds[1], mat, bevel, name, wear)


def band(W, inner, outer, d0, d1, mat, name='band'):
    """2本の折れ線のあいだの帯（ふち石）。正面と、外と内の厚み"""
    v, f = [], []
    for a, b in zip(inner, outer):
        v += [W.p(*a, d1), W.p(*b, d1), W.p(*b, d0), W.p(*a, d0)]
    for i in range(len(inner) - 1):
        a, b = 4 * i, 4 * i + 4
        f += [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1), (a + 3, a, b, b + 3)]
    o = mesh(name, v, f, mat, G)
    n = (W.p(*inner[0], d1) - W.p(*inner[0], d0))
    if (W.p(*outer[0], 0) - W.p(*inner[0], 0)).cross(W.p(*inner[1], 0) - W.p(*inner[0], 0)).dot(n) < 0:
        o.data.flip_normals()
    return o


def ang(p, c=(CX, CY)):
    """点の方位（度）"""
    return math.degrees(math.atan2(p[0] - c[0], p[1] - c[1]))


# ================================================================ 胸壁
def muro(M, F, C):
    """れんがの低い胸壁と、足もとの石のふち。笠石は1つずつ置いて、角のすり減りをそれぞれ変える"""
    m, s = M['t_muro'], M['t_pietra']
    r = np.random.default_rng(5)
    tor, L = ang(TOR), math.hypot(TOR[0] - CX, TOR[1] - CY)                    # 小塔に当たって止まる所（壁の内がわの面が、円い壁にちょうど届く角度）
    gap = math.degrees(math.acos((R0 ** 2 + L ** 2 - TOR_R ** 2) / (2 * R0 * L))) - .12
    for a0, a1 in ((WEST, tor - gap), (tor + gap, EAST)):
        n = round((a1 - a0) / 25)
        for i in range(n):                                                     # 東西の2枚の絵に分けられるように、短く切っておく
            arc([(R0 + .02, 0), (R0, .60), (R1, .60), (R1, 0)], a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n, 5, m, 'muro')
    j = math.degrees(.93 / 7.9) * 2                                              # 足もとのふち石。目地の所で2石ずつに切る（1枚の大きな輪のままだと、焼き込みの絵がすかすかになる）
    for i in range(math.floor(WEST / j), math.ceil(EAST / j)):
        arc([(7.60, 0), (7.615, .060), (7.65, .078), (R0 + .03, .084)], max(WEST, i * j), min(EAST, (i + 1) * j), 3, M['t_orlo'], 'orlo')
    # 笠石のとぎれる所: 歯・火の台・鐘・小塔
    busy = sorted([*MERLI, *[(a - 3.4, a + 3.4) for a in FIRES], (BELL - 5.3, BELL + 5.3), (tor - gap + .25, tor + gap - .25)])
    a = WEST
    for b0, b1 in busy + [(EAST, EAST)]:
        L = b0 - a
        if L > .8:
            n = max(1, round(L / 6.6)); q = np.cumsum([0, *(1 + r.uniform(-.16, .16, n))]); q = a + q / q[-1] * L
            for i in range(n):
                chip = [(P(q[i] + r.uniform(.2, .8) * (q[i + 1] - q[i]), R0 - .07, LOW), r.uniform(.10, .20), r.uniform(.03, .06))] if r.uniform() < .45 and not -26 < q[i] < 10 else None
                stone(q[i] + .07, q[i + 1] - .07, R0 - .075 + r.uniform(-.012, .012), R1 + .03, .585, LOW + r.uniform(-.008, .008), s, .020, 3, .010, chip, 'copr')
        a = max(a, b1)


def merli(M, F, C):
    """幅の広い歯（メルロン）。ひとつはくずれ、笠石が足もとに落ちている"""
    m, s = M['t_muro'], M['t_pietra']
    for i, (a0, a1) in enumerate(MERLI):
        if i == ROTTO:
            continue
        stone(a0, a1, R0 + .005, R1, .56, .87, m, .024, 3, .010, None, 'merlo')
        stone(a0 - .5, a1 + .5, R0 - .075, R1 + .06, .865, .975, s, .024, 3, .012, [(P(a0 if i % 2 else a1, R0 - .07, .975), .22, .06)], 'copr')
    a0, a1 = MERLI[ROTTO]; am = (a0 + a1) / 2
    W = Tondo((CX, CY), R0, am, True); h = math.radians(a1 - a0) * R0 / 2
    top = [(h, .56), (h, .61), (h - .10, .63), (h - .20, .70), (h - .36, .71), (h - .47, .80), (h - .62, .815), (h - .70, .87), (-h, .87), (-h, .56)]
    plate(W, top, -.56, -.005, m, .012, 'merlo', .012)
    stone(a0 - .5, a0 + 3.1, R0 - .075, R1 + .06, .865, .975, s, .024, 2, .014, [(P(a0 + 3.1, R0 - .07, .97), .30, .09)], 'copr')
    r = np.random.default_rng(11)
    for u, z, k in ((h - .13, .655, .10), (h - .30, .735, .09), (h - .42, .745, .08), (h - .56, .84, .08)):   # くずれ口に残った、れんが
        o = box((-k, -.055, -.035), (k, .055, .035), M['t_cotto'], G, bevel=.008, seg=1)
        o.matrix_world = Matrix.Translation(W.p(u, z, -r.uniform(.06, .30))) @ Matrix.Rotation(-math.radians(am) + r.uniform(-.5, .5), 4, 'Z') @ Matrix.Rotation(r.uniform(-.12, .12), 4, 'Y')
    # 落ちた笠石。ふちにもたれている
    q = P(am + 4.6, 7.42); yaw = -math.radians(am + 4.6)
    o = worn(box((-.40, -.29, -.055), (.40, .29, .055), s, G, bevel=.024, seg=1), .018, 3.0, [((.40, -.29, .05), .30, .09)])
    o.matrix_world = Matrix.Translation(q + Vector((0, 0, .155))) @ Matrix.Rotation(yaw + .22, 4, 'Z') @ Matrix.Rotation(math.radians(19), 4, 'X') @ Matrix.Rotation(math.radians(-6), 4, 'Y')
    for az, rr, k, mt in ((am - .5, 7.36, .10, 't_pietra'), (am + 1.2, 7.10, .07, 't_cotto'), (am + 8.6, 7.30, .08, 't_cotto'), (am + 7.6, 6.98, .055, 't_pietra')):
        o = worn(box((-k, -k * .66, 0), (k, k * .66, k * .62), M[mt], G, bevel=k * .24, seg=1), .034, 6, seed=az)
        o.matrix_world = Matrix.Translation(P(az, rr, -.01)) @ Matrix.Rotation(r.uniform(0, 6), 4, 'Z') @ Matrix.Rotation(r.uniform(-.2, .2), 4, 'X')
    ccyl((q.x, q.y), .36)


def fuochi(M, F, C):
    """かがり火の台が2つ。兄の立つ低い壁を、左右からはさむ。炎はゲームの側でゆらす"""
    s, fe = M['t_pietra'], M['t_ferro']
    for k, az in enumerate(FIRES):
        stone(az - 3.5, az + 3.5, R0 - .15, R1 + .04, 0, .20, s, .026, 2, .010, None, 'base')
        stone(az - 2.9, az + 2.9, R0 - .06, R1 - .02, .19, .93, s, .020, 2, .008, None, 'fusto')
        stone(az - 3.6, az + 3.6, R0 - .16, R1 + .06, .92, 1.05, s, .030, 2, .010, None, 'capo')
        W = Tondo((CX, CY), R0 - .06, az, True)
        band(W, [(-.24, .32), (.24, .32), (.24, .80), (-.24, .80), (-.24, .32)], [(-.29, .27), (.29, .27), (.29, .85), (-.29, .85), (-.29, .27)], -.01, .022, s, 'riquadro')
        c = P(az, 8.42, 1.05)
        lathe([(.18, 0), (.18, .03), (.08, .06), (.065, .12), (.20, .165), (.31, .24), (.345, .30), (.33, .315), (.295, .285), (.19, .205), (0, .20)], c, fe, G, 18)
        for i in range(3):                                                        # 皿をささえる足
            a = math.radians(az) + i * 2.0944 + .5; d = Vector((math.cos(a), math.sin(a), 0))
            tube([c + d * .15 + Vector((0, 0, .02)), c + d * .235 + Vector((0, 0, .10)), c + d * .30 + Vector((0, 0, .235))], .013, fe, G, 5)
        lathe([(.27, .252), (.16, .275), (0, .285)], c, M['flame'], G, 12)                 # おき火
        for i, (u, v, t) in enumerate(((-.05, .02, .35), (.06, -.03, -.5), (0, .06, 1.6))):
            d = Vector((math.cos(t + k), math.sin(t + k), 0)) * .20; o = c + Vector((u, v, .315 + .02 * i))
            tube([o - d, o + d * .2 + Vector((0, 0, .02)), o + d + Vector((0, 0, .05))], .040, M['t_scuro'], G, 6, taper=(1, .8))
        point(f'fire{3 + k}', round(c.x, 3), round(c.y, 3), 1.34)
        kit.lamp_light(tuple(c + Vector((0, 0, .72))), 34, (1.0, .50, .20), .16)


# ================================================================ 鐘
def campana(M, F, C):
    """北西の胸壁に立つ、小さな鐘の門。円い台にのせて、門だけを南へ向ける。
    ゲームは鐘を東西の軸でゆらすので、鐘の軸も（ほぼ）東西にそろえてある"""
    s, m = M['t_pietra'], M['t_tamburo']
    c0 = Vector((*BELL_C, 0)); r = BELL_R
    for pr, mt, k in (([(r + .06, 0), (r + .06, .13), (r + .03, .165), (r, .17)], s, .006), ([(r, .16), (r, .85)], m, 0), ([(r - .02, .835), (r + .055, .85), (r + .085, .875), (r + .085, .945), (r + .06, .97), (0, .975)], s, .008)):
        o = lathe(pr, c0, mt, G, 36)
        if k:
            worn(o, k, 3.0)
    n = Vector((math.sin(math.radians(172)), math.cos(math.radians(172)), 0)); W = Wall(c0 + n * .20, n)
    d0, d1, zi, a, b = -.40, 0.0, 1.86, .43, .68
    for k in (-1, 1):
        us = sorted((k * a, k * b))
        plate(W, [(us[0], .96), (us[1], .96), (us[1], zi - .08), (us[0], zi - .08)], d0, d1, M['t_pila'], .016, 'pila', .007)
        for z in (.96, 1.36):                                                      # れんがの間に、石を1段ずつ
            slab(W, (us[0] - .012, us[1] + .012), (z, z + .13), (d0, d1 + .014), s, .012, 'pila', .006)
        slab(W, (us[0] - .045, us[1] + .045), (zi - .09, zi), (d0 - .03, d1 + .045), s, .016, 'imposta', .006)
    for i in range(9):                                                              # 9つの迫り石。まん中だけ大きい
        t0, t1 = math.pi * i / 9 + .012, math.pi * (i + 1) / 9 - .012
        o_ = b + (.05 if i == 4 else .0); T = np.linspace(t0, t1, 3)
        pts = [(math.cos(t) * o_, zi + math.sin(t) * o_) for t in T] + [(math.cos(t) * a, zi + math.sin(t) * a) for t in T[::-1]]
        plate(W, pts, d0, d1 + (.03 if i == 4 else 0), s, .010, 'arco', .005)
    # 鐘: 木の腕木から下がる青銅。ふちのふくらみで、鐘とわかる形にする
    c = W.p(0, 1.98, -.20); q = W.u
    prof = [(0, -.05), (.07, -.055), (.125, -.075), (.155, -.12), (.168, -.20), (.180, -.30), (.205, -.40), (.245, -.475), (.285, -.52), (.292, -.545), (.280, -.56), (.250, -.55), (.20, -.46), (.0, -.42)][::-1]          # 内がわの天井から、ふちを回って、上へ
    ob = [lathe(prof, c, M['t_bronzo'], G, 20)]
    for z, r_ in ((-.145, .164), (-.415, .214)):                                    # 帯の飾り
        ob.append(lathe([(r_ - .004, z - .018), (r_ + .010, z - .010), (r_ + .010, z + .004), (r_ - .010, z + .012)], c, M['t_bronzo'], G, 20))
    y = math.atan2(q.y, q.x)
    o = box((-.36, -.055, -.055), (.36, .055, .065), M['wood_d'], G, bevel=.014, seg=1); o.matrix_world = Matrix.Translation(c) @ Matrix.Rotation(y, 4, 'Z'); ob.append(o)
    for u in (-.20, .20):
        o = box((u - .022, -.062, -.07), (u + .022, .062, .072), M['t_ferro'], G); o.matrix_world = Matrix.Translation(c) @ Matrix.Rotation(y, 4, 'Z'); ob.append(o)
    ob.append(tube([c - q * .47, c + q * .47], .017, M['t_ferro'], G, 6))
    ob.append(tube([c + Vector((0, 0, -.40)), c + Vector((0, 0, -.56))], .014, M['t_ferro'], G, 5)); ob.append(sphere(c + Vector((0, 0, -.595)), .048, M['t_ferro'], G, 10, 6))
    ob.append(tube([c + Vector((0, 0, -.63)), c + Vector((.006, .004, -.78)), c + Vector((0, 0, -.90))], .009, M['cream'], G, 4)); ob.append(sphere(c + Vector((0, 0, -.91)), .022, M['cream'], G, 6, 4))
    bl.part(ob, 'bell', c)
    ccyl(BELL_C, r + .10); point('bell', -5.95, 203.35)


# ================================================================ 階段の小塔
def torretta(M, F, C):
    """城の中へおりる、らせん階段の上がり口。戸は開いていて、中に暖かい灯りがともる"""
    m, s, ri, H = M['t_torre'], M['t_pietra'], .93, 2.42
    W = Tondo(TOR, TOR_R, TOR_AZ)
    w, sp = .45, 1.32                                                              # 戸口の半分の幅と、アーチの付け根
    N = 44; half = math.pi * TOR_R * .86                                           # 北がわの、見えない所は作らない
    door = [(-w + 2 * w * i / 10) for i in range(11)]
    us = sorted(set([round(u, 4) for u in np.linspace(-half, half, N) if abs(u) > w + .04] + [round(u, 4) for u in door]))
    low = lambda u: sp + math.sqrt(max(0, w * w - u * u)) if abs(u) < w - 1e-4 else (sp if abs(abs(u) - w) < 1e-4 else 0.0)  # noqa: E731
    v, f = [], []
    for a, b in zip(us[:-1], us[1:]):
        inn = abs((a + b) / 2) < w; k = len(v)
        v += [W.p(a, low(a) if inn else 0), W.p(b, low(b) if inn else 0), W.p(b, H), W.p(a, H)]; f.append((k, k + 1, k + 2, k + 3))
    o = mesh('torre', v, f, m, G, smooth=True); bl.sharp(o, 25)
    # 戸口の厚みと、ふちの石
    e = [(-w, 0), (-w, sp)] + [(-w * math.cos(t), sp + w * math.sin(t)) for t in np.linspace(0, math.pi, 11)[1:-1]] + [(w, sp), (w, 0)]
    k = [(-w - .15, 0), (-w - .15, sp)] + [(-(w + .15) * math.cos(t), sp + (w + .15) * math.sin(t)) for t in np.linspace(0, math.pi, 11)[1:-1]] + [(w + .15, sp), (w + .15, 0)]
    band(W, e, k, -.22, .045, s, 'stipite')
    slab(W, (-.10, .10), (sp + w - .03, sp + w + .24), (0, .085), s, .015, 'chiave', .005)
    slab(W, (-w - .22, w + .22), (0, .085), (-.30, .20), s, .018, 'soglia', .006)
    # 中: 灯りに照らされた壁と、まん中の柱、下へおりる段
    Wi = Tondo(TOR, ri, TOR_AZ + 180, True)
    n = 18; v = [Wi.p(u, z) for u in np.linspace(-ri * 2.5, ri * 2.5, n + 1) for z in (-1.4, 2.3)]
    o = mesh('dentro', v, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)], M['t_dentro'], G, smooth=True)
    c = Vector((*TOR, 0)); lathe([(.12, -1.4), (.12, 2.3)], c, s, G, 10)
    for i in range(9):
        a0, a1, z = math.radians(TOR_AZ + 62 + i * 26), math.radians(TOR_AZ + 62 + (i + 1) * 26), .075 - .15 * i
        d0, d1 = Vector((math.sin(a0), math.cos(a0), 0)), Vector((math.sin(a1), math.cos(a1), 0)); u = Vector((0, 0, z)); g = Vector((0, 0, -.16))
        mesh('gradino', [c + d0 * .10 + u, c + d0 * ri + u, c + d1 * ri + u, c + d1 * .10 + u, c + d0 * .10 + u + g, c + d0 * ri + u + g, c + d1 * ri + u + g, c + d1 * .10 + u + g], [(0, 3, 2, 1), (0, 1, 5, 4), (3, 7, 6, 2)], s, G)
    kit.lamp_light(tuple(c + Vector((math.sin(math.radians(TOR_AZ)) * .30, math.cos(math.radians(TOR_AZ)) * .30, 1.95))), 34, (1.0, .52, .22), .12)
    kit.lamp_light(tuple(c + Vector((-math.sin(math.radians(TOR_AZ)) * .35, -math.cos(math.radians(TOR_AZ)) * .35, -.70))), 22, (1.0, .46, .17), .12)
    # 軒と、丸瓦のとんがり屋根
    arc_ = [(TOR_R - .02, H - .05), (TOR_R + .05, H - .02), (TOR_R + .07, H + .05), (TOR_R + .15, H + .09), (TOR_R + .15, H + .15), (TOR_R + .02, H + .16)]
    lathe(arc_, c, s, G, 30)
    n = 28; v, f = [], []
    rows = [(TOR_R + .24, H + .125), (1.02, H + .315), (1.05, H + .345), (.70, H + .505), (.73, H + .535), (.37, H + .690), (.40, H + .720), (.07, H + .84)]   # 丸瓦の4段。段ごとに少し重なる
    for j, (r_, z) in enumerate(rows):
        for i in range(2 * n):
            a = math.pi * i / n; up = (.026 if i % 2 == 0 else -.010) * min(1, r_ / .8)
            v.append(c + Vector((math.cos(a) * r_, math.sin(a) * r_, z + up)))
    for j in range(len(rows) - 1):
        for i in range(2 * n):
            a, b = j * 2 * n + i, j * 2 * n + (i + 1) % (2 * n); f.append((a, b, b + 2 * n, a + 2 * n))
    mesh('roof_t', v, f, M['roof'], G)
    lathe([(TOR_R + .02, H + .14), (TOR_R + .24, H + .115)], c, M['wood_d'], G, 30)
    lathe([(.10, H + .81), (.085, H + .85), (.05, H + .87), (.075, H + .91), (.075, H + .94), (.03, H + .97), (0, H + .975)], c, s, G, 12)
    # 開けはなした板戸。東のたて枠に付いて、外へ 142 度。戸口の中をかくさない
    hp = W.p(w - .02, 0, .02); fx = (W.p(-w, 0, 0) - W.p(w, 0, 0)).normalized(); nn = Vector((math.sin(math.radians(TOR_AZ)), math.cos(math.radians(TOR_AZ)), 0))
    t = math.radians(142); dx = fx * math.cos(t) + nn * math.sin(t); dn = Vector((-dx.y, dx.x, 0))
    WL = Wall(hp + Vector((0, 0, .10)), dn)
    if WL.u.dot(dx) < 0:
        WL = Wall(hp + Vector((0, 0, .10)), -dn)
    lw = 2 * w - .05
    for i in range(5):
        a, b = lw * i / 5, lw * (i + 1) / 5; h = lambda u: sp - .10 + math.sqrt(max(0, w * w - (u - w) ** 2)) * .98  # noqa: E731
        pts = [(a + .006, 0), (b - .006, 0), (b - .006, max(sp - .1, h(b))), (a + .006, max(sp - .1, h(a)))]
        v = [WL.p(u, z, d) for d in (-.022, .022) for u, z in pts]
        mesh('anta', v, [(4, 5, 6, 7), (3, 2, 1, 0), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], M['t_legno'], G)
    for z in (.26, 1.08):
        for d in (1, -1):
            plate(WL, [(0, z), (lw - .10, z + .018), (lw - .04, z + .035), (lw - .10, z + .052), (0, z + .07)][::1 if d > 0 else -1], d * .022, d * .034, M['t_ferro'], 0, 'bandella')
    o = lathe([(.040, -.012), (.040, .012), (.022, .012), (.022, -.012), (.040, -.012)], (0, 0, 0), M['t_ottone'], G, 12); o.matrix_world = Matrix.Translation(WL.p(lw - .13, .72, .045)) @ Vector(WL.n).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    # 灯り: 戸口の左の壁のカンテラ
    L = W.p(-w - .34, 1.62, .0); nL = (W.p(-w - .34, 0, 1) - W.p(-w - .34, 0, 0)).normalized()
    tube([L, L + nL * .14 + Vector((0, 0, .06)), L + nL * .20 + Vector((0, 0, .02))], .012, M['t_ferro'], G, 5)
    q = L + nL * .20 + Vector((0, 0, -.27))
    lathe([(.045, 0), (.060, .02), (.075, .20), (.075, .21)], q, kit.glow('t_luce', (1.0, .52, .18), 1.55), G, 6, smooth=False); lathe([(.09, .205), (.055, .27), (.015, .31), (0, .32)], q, M['t_ferro'], G, 6, smooth=False); lathe([(0, -.02), (.055, -.015), (.05, .01)], q, M['t_ferro'], G, 6, smooth=False)
    kit.lamp_light(tuple(q + nL * .10 + Vector((0, 0, .10))), 6, (1.0, .60, .30), .06)
    ccyl(TOR, TOR_R + .12); e = WL.p(lw * .55, 0, 0); ccyl((e.x, e.y), .42)
    a = math.radians(TOR_AZ); point('stairs', round(TOR[0] + math.sin(a) * 2.02, 2), round(TOR[1] + math.cos(a) * 2.02, 2))


# ================================================================ 小物
def cannocchiale(M, F, C):
    """真ちゅうの望遠鏡。夕日とドームのあいだの空へ向けてある"""
    b, wd = M['t_ottone'], M['wood']
    c = Vector((3.6, 205.6, .80))
    for i in range(3):
        a = i * 2.0944 + .35; d = Vector((math.cos(a), math.sin(a), 0))
        tube([c + d * .045 + Vector((0, 0, -.02)), c + d * .36 + Vector((0, 0, -.79))], .020, wd, G, 6, taper=(1.05, .8))
        tube([c + d * .335 + Vector((0, 0, -.73)), c + d * .365 + Vector((0, 0, -.80))], .024, b, G, 6, taper=(1, .5))
        e = c + d * .20 + Vector((0, 0, -.40)); tube([e, c + Vector((0, 0, -.44))], .008, b, G, 4)
    lathe([(0, -.05), (.050, -.05), (.055, -.02), (.055, .03), (.030, .045), (.022, .10), (.030, .11), (0, .115)], c, b, G, 12)
    az, el = math.radians(-46), math.radians(9)
    d = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))); o_ = c + Vector((0, 0, .165))
    ro = Vector(d).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    # 太い筒から、手もとへ細くなる
    prof = [(0, -.47), (.030, -.47), (.034, -.45), (.026, -.43), (.026, -.40), (.034, -.395), (.034, -.24), (.044, -.235), (.044, -.21), (.040, -.20), (.043, .02), (.054, .03), (.054, .055), (.050, .06), (.056, .42), (.070, .43), (.072, .50), (.062, .505), (.056, .47), (0, .46)]
    o = lathe(prof, (0, 0, 0), b, G, 14); o.matrix_world = Matrix.Translation(o_) @ ro
    o = lathe([(0, .4605), (.058, .4605)], (0, 0, .005), M['blue'], G, 14); o.matrix_world = Matrix.Translation(o_) @ ro
    o = lathe([(.0575, -.10), (.0575, .0), (.050, .0)], (0, 0, 0), M['t_scuro'], G, 14); o.matrix_world = Matrix.Translation(o_) @ ro @ Matrix.Scale(.80, 4, (1, 0, 0)) @ Matrix.Scale(.80, 4, (0, 1, 0))   # 手でにぎる革
    ccyl((3.6, 205.6), .36)
    e = o_ - d * .62; point('scope', round(e.x + .30, 2), round(e.y - .28, 2))


def cose(M, F, C):
    """兄が一日じゅう待っていた所。たたんだ毛布と、オレンジが2つのかご。ほかには何も置かない"""
    c = Vector((-2.72, 205.95, 0))
    yaw = math.radians(17)
    S = [(-.31, 't_lana'), (-.225, 't_lana2'), (-.195, 't_lana'), (-.12, 't_lana2'), (-.075, 't_lana3'), (-.055, 't_lana2'), (-.01, 't_lana'), (.10, 't_lana2'), (.145, 't_lana3'), (.165, 't_lana2'), (.21, 't_lana'), (.31, None)]
    names = ['t_lana', 't_lana2', 't_lana3']; ob = []
    for k in range(4):                                                              # 四つにたたんだ毛布。前は折り目でまるい
        z0, h, dy = .034 * k, .036, .006 * ((k * 7) % 3 - 1)
        pr = [(.20 + dy, z0), (-.17 + dy, z0), (-.205 + dy, z0 + h * .25), (-.205 + dy, z0 + h * .75), (-.17 + dy, z0 + h), (.20 + dy, z0 + h)]
        v = [(x + .004 * math.sin(k * 2 + x * 9), y, z + .004 * math.sin(x * 11 + k)) for x, _ in S for y, z in pr]; n = len(pr)
        f = [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j)[::-1] for i in range(len(S) - 1) for j in range(n - 1)]
        ids = [names.index(S[i][1]) for i in range(len(S) - 1) for j in range(n - 1)]
        f += [tuple(range(n)), tuple(range(len(v) - 1, len(v) - n - 1, -1))]; ids += [0, 0]
        ob.append(mesh('coperta', v, f, [M[q] for q in names], G, mat_ids=ids))
    kit.place(ob, tuple(c + Vector((.62, .22, .0))), yaw)
    v = M['t_vimini']                                                               # 編みかご
    lathe([(0, .012), (.135, .0), (.150, .02), (.185, .11), (.192, .165), (.200, .172), (.200, .190), (.178, .192), (.170, .16), (.135, .05), (0, .045)], c, v, G, 18)
    H = [(c.x + math.cos(t) * .185, c.y + math.cos(t) * .05, .18 + math.sin(t) * .20) for t in np.linspace(0, math.pi, 11)]
    tube(H, .013, v, G, 6)
    for x, y, z, r_ in ((-.055, -.035, .135, .074), (.070, .025, .128, .070)):
        sphere(c + Vector((x, y, z)), r_, M['t_arancia'], G, 14, 9)
    ccyl((c.x + .30, c.y + .10), .48)
    point('basket', round(c.x, 2), round(c.y - .10, 2), .16); point('lookout', -1.2, 205.2); point('arrive', .6, 195.6)


def vasi(M, F, C):
    """素焼きの鉢が少しと、壁のひびから垂れるフウチョウボクとつた"""
    t, so = M['terra'], M['soil']
    for az, r_, rr, h, kind in ((19.6, 7.36, .20, .34, 'lav'), (23.6, 7.44, .145, .25, 'ger'), (-70.8, 7.40, .19, .33, 'oliva'), (-75.8, 7.46, .14, .24, 'lav'), (33.4, 7.46, .15, .26, 'ger')):
        q = P(az, r_); bl.pot(q.x, q.y, .0 if r_ < 7.5 else .08, rr, h, t, so, G, 14); ccyl((q.x, q.y), rr + .06)
        if kind == 'lav':
            F.tuft((q.x, q.y, h * .86), rr, .40, 'lavender', 7)
        elif kind == 'ger':
            F.bush((q.x, q.y, h + .10), (rr * 1.15, rr * 1.15, .15), ['geranium', 'bush_a'], 9, .24, core=.55)
        else:                                                                       # 小さなオリーブの木
            tube([(q.x, q.y, h * .85), (q.x + .03, q.y, h + .28), (q.x - .01, q.y + .01, h + .52)], .020, M['trunk'], G, 6, taper=(1.2, .7))
            F.bush((q.x, q.y, h + .66), (.27, .26, .25), ['olive_a', 'bush_b', 'olive_a'], 22, .30, core=.50, tint=(.86, .92, .84))
    r = np.random.default_rng(4)

    def falls(az, z0, n, wide, drop, cells, s=.30, rr=R0 - .09):
        """ひびから、壁の内がわへ垂れる葉"""
        for i in range(n):
            t_ = (i + .5) / n; a = az + r.normal(0, wide) * (1 - .45 * t_); z = z0 - drop * t_ ** .9
            q = P(a, rr - r.uniform(.0, .07) - (.05 if z > .60 else 0), z); nn = (Vector((CX, CY, 0)) - Vector((q.x, q.y, 0))).normalized() + Vector((r.normal(0, .25), r.normal(0, .25), .25))
            F.card(q, nn, s * r.uniform(.75, 1.15), cells[i % len(cells)], ref=q - nn * .4 + Vector((0, 0, -.1)), sway=.25 + .45 * t_, tint=(.92, .98, .86), occ=.80 + .2 * (1 - t_))
    falls(-49.0, .80, 20, 2.6, .52, ['vine_a', 'white_b', 'vine_b', 'vine_a', 'bush_b'])
    falls(26.8, .60, 12, 1.0, .42, ['vine_a', 'vine_b', 'vine_a', 'white_a'], .27)
    falls(-99.0, .74, 12, 1.6, .50, ['vine_a', 'vine_b'], .30)
    # 小塔の右がわを登るつた
    for i in range(26):
        t_ = (i + .5) / 26; a = math.radians(TOR_AZ - 62 - 16 * math.sin(t_ * 5) * (1 - t_ * .5) + r.normal(0, 7)); z = .15 + 2.15 * t_
        d = Vector((math.sin(a), math.cos(a), 0)); q = Vector((*TOR, z)) + d * (TOR_R + .05)
        F.card(q, d + Vector((0, 0, .2)), r.uniform(.26, .40) * (1.1 - .4 * t_), ('vine_a', 'vine_b', 'vine_a')[i % 3], ref=q - d * .4, sway=.20, tint=(.88, .96, .82), occ=.85)


def festoni(M, F, C):
    """色のあせた小さな三角旗。小塔の軒から、となりの歯の鉄の輪へ、ななめに下ろす。広い空には何も掛けない"""
    e = P(41.0, 8.42, .98)
    o = lathe([(.040, -.008), (.048, 0), (.040, .008), (.032, 0), (.040, -.008)], (0, 0, 0), M['t_ferro'], G, 10); o.matrix_world = Matrix.Translation(e + Vector((0, 0, .045))) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    d = Vector((e.x - TOR[0], e.y - TOR[1], 0)).normalized()
    a, b = np.array([e.x, e.y, 1.03]), np.array([TOR[0] + d.x * 1.30, TOR[1] + d.y * 1.30, 2.50])
    PT = [a + (b - a) * t - np.array([0, 0, 4 * .16 * t * (1 - t)]) for t in np.linspace(0, 1, 15)]
    C.string(PT, .006)
    for i in range(7):                                                              # 日にさらされて、うすくなった色
        C.pennant(PT[2 * i], PT[2 * i + 2], .19, ('#86A98A', '#EFE6D4', '#C98474')[i % 3])


# ================================================================ 組み立て
STEPS = [muro, merli, fuochi, campana, torretta, cannocchiale, cose, vasi, festoni]


def build(M, F, C):
    mats(M)
    M['t_dentro'] = painted('t_dentro', '#EFC896', '#DDAE78', lambda p: p.lines(p.blocks(p.op('MULTIPLY', p.az(TOR), .93), p.z, .36, .118, .16, .011, .012, 8.0), keep=.5), scale=.9, stain=.3, grain=.06)
    kit.chess_table(0, 200, M, G)
    for f in STEPS:
        f(M, F, C)
    for o in bl.GROUPS[G]:                                                          # 低い日ざしは、円い壁の明暗の境を多角形に見せてしまう。影の線をなめらかな面に合わせる
        o.cycles.shadow_terminator_geometry_offset = .7; o.cycles.shadow_terminator_offset = .10


CAMS = {   # 席の構図（縦・横）、語らい（縦・横）、横長の街歩き
    'te_seat': ((1.1, 197.27, 1.5), (-.4, 200.25, .84), 58, 1),
    'te_seat_w': ((1.55, 197.05, 1.45), (-.1, 200.05, .84), 44, 0),
    'te_talk': ((-.65, 199.10, 1.5), (-.65, 204.4, .36), 39, 1),
    'te_talk_w': ((-.65, 199.80, 1.3), (-.65, 204.4, .42), 33, 0),
}
EYES = [(x, y, z) for x in (-6, -3, 0, 3, 6) for y in (190.5, 194.0, 197.5) for z in (2.4, 3.0)]


# ================================================================ 遠景
BASE = -27.0            # 街の地面。屋上の目より 27m 低い
DOME = (-22.5, 760.0, 60.0)   # 大きなドーム: 向き・距離・大きさ
FIUME = ((62, 84), (48, 104), (36, 132), (24, 190), (14.5, 300), (8, 440), (2.5, 620), (-3, 860), (-8, 1150))   # 川のまん中（向き, 距離）。右の手前から、奥の光の中へ


def clouds(w=3072, h=951, az=-75.0):
    """夕焼けの長い雲。日の沈む左の地平から、右の空へ扇のように広がる。ドームのまわりは、すいた空にしておく。
    戻り値は (色×濃さ, 濃さ)。地平の明るみ・高いすじ雲・厚い帯・低い雲の順に重ねる"""
    from paint import fbm
    q = plan.LIGHTS['sunset']
    mauve, haze = np.array(q['cloud'][1]), np.array(q['haze'][0])
    lon = np.broadcast_to(np.linspace(-84, 84, w)[None], (h, w)); lat = np.broadcast_to(np.linspace(34, -18, h)[:, None], (h, w))
    soft, fine, mid = fbm(1024, 2048, 2.2, 41, 3), fbm(1024, 2048, 1.7, 42, 8), fbm(1024, 2048, 2.0, 43, 4)

    def get(n, u, v):
        """くり返しのある雑音を、なめらかに引く"""
        H, W = n.shape
        u, v = u * W, v * H
        i, j = np.floor(u).astype(int), np.floor(v).astype(int)
        a, b = u - i, v - j
        g = lambda y, x: n[y % H, x % W]  # noqa: E731
        return (g(j, i) * (1 - a) + g(j, i + 1) * a) * (1 - b) + (g(j + 1, i) * (1 - a) + g(j + 1, i + 1) * a) * b
    ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))  # noqa: E731
    side = np.exp(-((lon - az) / 78) ** 2)                                        # 日のある側
    rgb, al = np.array([1.25, .46, .10]) * (side * np.exp(-((lat - 1) / 8.5) ** 2))[..., None], np.zeros((h, w))   # 地平に沿って伸びる金色（足すだけの光）

    def over(c, a):
        nonlocal rgb, al
        a = np.clip(a, 0, 1)
        rgb, al = c * a[..., None] + rgb * (1 - a[..., None]), a + al * (1 - a)
    near = np.exp(-((lon - az) / 70) ** 2 - (np.maximum(lat, 0) / 27) ** 2)      # 日に近いほど金色、遠いほどばら色
    gold, rose = np.array([2.6, 1.15, .36]), np.array([1.30, .46, .40])
    lit = rose + (gold - rose) * np.clip(near * 1.3, 0, 1)[..., None]
    t = 1 / (np.sin(np.radians(np.maximum(lat, .4))) + .06)                    # 雲の天井までの、横の距離
    X, Y = t * np.sin(np.radians(lon)), t * np.cos(np.radians(lon))

    def roof(vane, n, long, wide, off, lo, hi, warp, frill):
        """vane の向きの地平へ集まる長い雲。戻り値は (濃さ, 日の当たり 0..1)"""
        a, b = math.radians(vane), math.radians(az)
        ca, sa = math.cos(a), math.sin(a)

        def f(e):
            x, y = X + math.sin(b) * e, Y + math.cos(b) * e
            U, V = x * sa + y * ca, x * ca - y * sa
            V = V + (get(soft, U * .016 + off, V * .016 + .3) - .5) * warp
            return get(n, U / long + off, V / wide + off * .37) + frill * (get(fine, U / long * 4.1 + .1, V / wide * 2.3 + .6) - .5)
        d = f(0.0)
        return ss(lo, hi, d), np.clip(.5 + (d - f(.40)) * 6.0, 0, 1)
    fade = ss(3.0, 10.0, lat) * ss(34.0, 22.0, lat) ** .7
    calm = 1 - .80 * np.exp(-((lon + 21) / 15) ** 2 - ((lat - 8) / 10) ** 2)      # ドームのうしろは静かに
    big = ss(.40, .62, get(soft, lon / 330 + .15, lat / 130 + .42))
    d, s = roof(-66, fine, 120.0, 9.5, .23, .52, .82, .9, .26)
    over(lit * (.72 + .30 * s)[..., None], d * fade * (.10 + .90 * big) * calm * .62)
    patch = ss(.46, .60, get(soft, lon / 300 + .62, lat / 95 + .10))
    d, s = roof(-66, mid, 150.0, 10.0, .61, .54, .69, 1.1, .20)
    k = np.clip(.22 + s * 1.0 - d * .55, 0, 1)[..., None]
    over(mauve * 1.05 + (lit - mauve * 1.05) * k, d * fade * patch * calm * .90)
    # 地平の低い雲: 横に長い棒。下のふちだけが燃える
    for lat0, thick, off, amt in ((9.8, 1.15, .12, .74), (7.0, .80, .47, .84), (4.9, .55, .81, .86), (3.3, .36, .33, .80)):
        c = lat0 + (get(soft, lon / 210 + off, lon * 0 + off) - .5) * 3.0
        th = thick * np.clip((get(mid, lon / 260 + off * 2.3, lon * 0 + .5 + off) - .46) * 9.0, 0, 1.8)
        e = (lat - c) / np.maximum(th, .02) + (get(fine, lon / 90 + off, lat / 9 + off) - .5) * 1.8
        a = ss(1.0, .30, np.abs(e)) * ss(.42, .85, th / thick)             # 小さすぎるちぎれ雲は、ごみに見えるので消す
        k = np.clip(ss(.10, -.90, e) * (.42 + .80 * near), 0, 1)[..., None]
        body = mauve * 1.0 + (haze - mauve) * .16
        over(body + (lit * 1.1 - body) * k, a * amt)
    return rgb, al


def sheet(name, rgb, al, r=15000.0):
    """空へ重ねる絵。色×濃さと濃さを、そのまま持つ膜として、いちばん遠くに張る"""
    h, w = al.shape
    im = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(np.concatenate([rgb, al[..., None]], -1)[::-1].astype(np.float32).ravel()); im.update(); im.pack()
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N = bl.Nodes(t)
    tx = N.new('ShaderNodeTexImage', image=im, extension='EXTEND'); uv = N.new('ShaderNodeUVMap', uv_map='src'); N.link(uv.outputs[0], tx.inputs[0])
    e, tr, ad, out = N.new('ShaderNodeEmission'), N.new('ShaderNodeBsdfTransparent'), N.new('ShaderNodeAddShader'), N.new('ShaderNodeOutputMaterial')
    iv = N.new('ShaderNodeMath', operation='SUBTRACT'); iv.inputs[0].default_value = 1.0
    N.link(tx.outputs[0], e.inputs[0]); N.link(tx.outputs[1], iv.inputs[1]); N.link(iv.outputs[0], tr.inputs[0])
    N.link(e.outputs[0], ad.inputs[0]); N.link(tr.outputs[0], ad.inputs[1]); N.link(ad.outputs[0], out.inputs[0])
    nx, ny = 84, 26; v, f, q = [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            lo, la = math.radians(-84 + 168 * i / nx), math.radians(-18 + 52 * j / ny)
            v.append((math.sin(lo) * math.cos(la) * r, math.cos(lo) * math.cos(la) * r, math.sin(la) * r)); q.append((i / nx, j / ny))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i; f.append((a, a + 1, a + nx + 2, a + nx + 1))
    o = mesh(name, v, f, m, 'far', uvs=q)
    for k in ('visible_diffuse', 'visible_glossy', 'visible_shadow'):
        setattr(o, k, False)
    return o


def far(pan, M, layer):
    """屋上から見わたす夕焼けの街。目は地面から 27m。左に大きなドーム、右に光る川、まわりを松の丘がかこむ"""
    if layer != 'far':
        return
    q = plan.LIGHTS['sunset']; pol, rng = pan.pol, np.random.default_rng(23)
    gold, mist = np.array(q['haze'][0]), np.array(q['haze'][1])
    warm = tuple(gold * .72 + mist * .28)
    img = pan.winimg()
    for i, c in enumerate(('#D9A57C', '#DDBE93', '#CB8F78', '#DCCBB0', '#CB9A66', '#D2AD98')):
        M[f't{i}'] = pan.hazy(pan.wallmat(f'tw{i}', c, img), 1150, warm)
    M['tr0'] = pan.hazy(material('tr0', '#B5694A', '#97533B', .5, stain=.4, stain_scale=.1, grain=.12), 1150, warm)
    M['tr1'] = pan.hazy(material('tr1', '#A66049', '#874B3A', .5, stain=.4, stain_scale=.1, grain=.12), 1150, warm)
    viola = (.60, .27, .36)
    for k, c, v in (('ts', '#D9C0A0', '#BFA280'), ('tl', '#8C93A8', '#767E96'), ('td', '#4A3F4C', '#3E3442')):   # ドームの石・鉛・窓。すみれ色の影になり、左だけ金にふちどられる
        M[k] = pan.hazy(material(k, c, v, .06, stain=.25, stain_scale=.03, grain=0), 1150, viola)
    for k, c, v in (('ks', '#E6D2B4', '#CDB48F'), ('kl', '#8E9AAA', '#7A869A'), ('kd', '#5B5058', '#4C424C')):   # 小さな教会
        M[k] = pan.hazy(material(k, c, v, .06, stain=.25, stain_scale=.03, grain=0), 1150, tuple(np.array(warm) * .6 + np.array(viola) * .4))
    for k, c, v in (('tp', '#3F5A3A', '#2F4630'), ('tt', '#5E7A40', '#465F34')):
        M[k] = pan.hazy(material(k, c, v, .5, stain=.25, stain_scale=.2, grain=.35), 1250, warm)
    M['tk'] = pan.hazy(material('tk', '#7A5644', '#5E4236', 1, stain=.2, grain=.1), 1250, warm)
    M['tg'] = pan.hazy(material('tg', '#A98E72', '#7F8455', .02, stain=.4, stain_scale=.02, grain=.12), 1150, warm)

    def rim(m, k, a=.16, b=.80, col=(1.0, .43, .13)):
        """日の当たる側だけ、金色にふちどる。かすみの上から足すので、遠くてもにごらない"""
        t = m.node_tree; N = bl.Nodes(t); out = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL'); src = out.inputs[0].links[0].from_socket
        g, dt, mr, e, ad = N.new('ShaderNodeNewGeometry'), N.new('ShaderNodeVectorMath', operation='DOT_PRODUCT'), N.new('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP'), N.new('ShaderNodeEmission'), N.new('ShaderNodeAddShader')
        dt.inputs[1].default_value = SUN; mr.inputs[1].default_value, mr.inputs[2].default_value, mr.inputs[4].default_value = a, b, k; e.inputs[0].default_value = (*col, 1)
        N.link(g.outputs['Normal'], dt.inputs[0]); N.link(dt.outputs['Value'], mr.inputs[0]); N.link(mr.outputs[0], e.inputs[1])
        N.link(src, ad.inputs[0]); N.link(e.outputs[0], ad.inputs[1]); N.link(ad.outputs[0], out.inputs[0])
    for k, a in (('ts', 2.6), ('tl', 2.5), ('ks', .9), ('kl', .9), ('t2', .60), ('tr0', .50), ('tr1', .50)):
        rim(M[k], a)
    for k, D_, c in (('th0', 2600, mist * .55 + gold * .45), ('th1', 2100, mist * .88), ('th2', 1700, np.array([.62, .29, .40]))):    # 山なみ。奥ほど金色、手前ほどすみれ色
        M[k] = pan.hazy(material(k, '#6F7F5C', '#5E6E50', .006, stain=.3, stain_scale=.002, grain=0), D_, tuple(c))
    M['tm'] = pan.hazy(material('tm', '#DCC8A6', '#C4AC86', .10, stain=.4, stain_scale=.05, grain=.05), 1150, warm)

    def light(name, col, k):
        """灯り。遠くても、かすみに負けずに光る"""
        m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N = bl.Nodes(t)
        e, out = N.new('ShaderNodeEmission'), N.new('ShaderNodeOutputMaterial'); e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = k
        N.link(e.outputs[0], out.inputs[0]); return m
    M['lit'] = light('lit', (1.0, .29, .06), 1.5)
    M['lit2'] = light('lit2', (1.0, .38, .12), 1.5)

    ease = lambda a, b, x: float(np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1)))  # noqa: E731
    colli = ((-58, 17, 62, 700, 1350), (-40, 8, 20, 800, 1500), (34, 15, 46, 620, 1150), (62, 16, 60, 520, 1050))    # 丘: 向き・幅(度)・高さ・ふもと・頂の距離
    alt = lambda az, d: BASE + max(0, d - 420) * .014 + sum(h * math.exp(-((az - a) / w) ** 2) * ease(d0, d1, d) for a, w, h, d0, d1 in colli)  # noqa: E731

    def at(az, d, up=0.0):
        p = pol(az, d); return Vector((p.x, p.y, alt(az, d) + up))
    for k, h in (('th0', (7600, 600, .4)), ('th1', (5200, 330, 2.0)), ('th2', (3300, 135, 4.1))):
        pan.hills({'hill': M[k]}, -30, (h,))
    D = [30, 60, 100, 160, 240, 340, 460, 600, 760, 920, 1080, 1240, 1400, 1700, 2600]; A = list(range(-96, 97, 3))
    mesh('ground', [tuple(at(a, d)) for d in D for a in A], [(j * len(A) + i, j * len(A) + i + 1, (j + 1) * len(A) + i + 1, (j + 1) * len(A) + i) for j in range(len(D) - 1) for i in range(len(A) - 1)], M['tg'], 'far', smooth=True)

    # ---- 川。まん中の線をなめらかにつなぎ、幅を付ける
    P = np.array([pol(a, d)[:2] for a, d in FIUME]); s = np.linspace(0, len(P) - 1, 90)
    P = np.stack([np.interp(s, range(len(P)), P[:, i]) for i in (0, 1)], 1)
    for _ in range(40):
        P[1:-1] = (P[:-2] + P[2:]) / 4 + P[1:-1] / 2
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; S = np.stack([T[:, 1], -T[:, 0]], 1)
    half = 25.0
    band = lambda a, b, z0, z1, m, name: mesh(name, [(*(P[i] + S[i] * w), z + max(0, math.hypot(*P[i]) - 420) * .0140) for i in range(len(P)) for w, z in ((a, z0), (b, z1))], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(P) - 1)], M[m], 'far')  # noqa: E731
    m = bpy.data.materials.new('acqua'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N = bl.Nodes(t)   # 空を映す水
    gl, em, ad, out = N.new('ShaderNodeBsdfGlossy'), N.new('ShaderNodeEmission'), N.new('ShaderNodeAddShader'), N.new('ShaderNodeOutputMaterial')
    gl.inputs['Roughness'].default_value = .10; gl.inputs[0].default_value = (.74, .66, .72, 1)
    g_, mp, nz, bp = N.new('ShaderNodeNewGeometry'), N.new('ShaderNodeMapping'), N.new('ShaderNodeTexNoise', i_Scale=.22, i_Detail=3.0), N.new('ShaderNodeBump', i_Strength=.10, i_Distance=1.0)
    N.link(g_.outputs['Position'], mp.inputs[0]); N.link(mp.outputs[0], nz.inputs[0]); N.link(nz.outputs[0], bp.inputs['Height']); N.link(bp.outputs[0], gl.inputs['Normal'])
    cd, mr, cr = N.new('ShaderNodeCameraData'), N.new('ShaderNodeMapRange'), N.new('ShaderNodeMix', data_type='RGBA')
    mr.inputs[1].default_value, mr.inputs[2].default_value = 90, 620; N.link(cd.outputs['View Distance'], mr.inputs[0]); N.link(mr.outputs[0], cr.inputs[0])
    cr.inputs[6].default_value = (.20, .075, .10, 1); cr.inputs[7].default_value = (1.25, .56, .20, 1); N.link(cr.outputs[2], em.inputs[0]); em.inputs[1].default_value = 1.0
    N.link(gl.outputs[0], ad.inputs[0]); N.link(em.outputs[0], ad.inputs[1]); N.link(ad.outputs[0], out.inputs[0])
    M['acqua'] = m
    band(-half, half, BASE + .5, BASE + .5, 'acqua', 'river')
    for k, u in ((-1, 1.2), (1, 5.0)):      # 岸の石垣と、その上の道。手前（西）の岸は低くして、水の光をかくさない
        band(k * half, k * half, BASE - 1, BASE + u, 'tm', 'bank'); band(k * half, k * (half + 11), BASE + u, BASE + u, 'tg', 'quay')
        band(k * (half + 11), k * (half + 16), BASE + u, BASE, 'tg', 'quay')
    Pd = np.linalg.norm(P, axis=1); Pa = np.degrees(np.arctan2(P[:, 0], P[:, 1]))

    def wet(p, m_=0.0):
        """川と土手の上か"""
        return np.hypot(P[:, 0] - p[0], P[:, 1] - p[1]).min() < half + 17 + m_

    def view(az, d, top):
        """手前の家が、川の光をかくさないか"""
        k = np.abs(Pa - az) < 5
        r = Pd[k & (Pd > d)]
        return not len(r) or top / d < BASE / r.min() - .004
    # 橋。5つのアーチが水に映る
    for i0, n, h in ((38, 5, 9.5), (58, 5, 10.0)):
        c, u = P[i0], S[i0]; L = 2 * half + 12; z = BASE + .5 + max(0, math.hypot(*c) - 420) * .014
        W = Wall((c[0] - u[0] * L / 2, c[1] - u[1] * L / 2, z), (u[1], -u[0], 0)); a = L / n
        op = [dict(u0=(i + .5) * a - a * .40, u1=(i + .5) * a + a * .40, v0=0, v1=h - 1.8, arch=a * .40, depth=8, sill=False) for i in range(n)]
        bl.facade(W, L, h, op, M['tm'], 'far')
        mesh('deck', [W.p(0, h, .4), W.p(L, h, .4), W.p(L, h, -8), W.p(0, h, -8)], [(0, 1, 2, 3)], M['tg'], 'far')
        for i in range(n + 1):
            W2 = W.p(i * a, h, .2); lathe([(.5, 0), (.5, 3.0), (.8, 3.4), (0, 4.6)], W2, M['tm'], 'far', 6)

    # ---- 大きなドーム
    az, d, k = DOME
    pan.basilica(pol(az, d, d * math.tan(math.radians(.7)) - .98 * k), k, dict(travert=M['ts'], lead=M['tl'], dark=M['td']))

    # ---- 家並み。窓には、ひとつふたつ灯りがともる
    Q, n = np.zeros((0, 3)), 0

    def casa(p, w, dp, h, rz, d):
        i = int(rng.integers(6))
        pan.house(tuple(p), w, dp, h, rz, M[f't{i}'], M[f'tr{int(rng.integers(2))}'])
        c, s_ = math.cos(rz), math.sin(rz); home = rng.uniform() < (.46 if d < 420 else .26)
        if d < 430:                                                    # 近い屋根には、煙突と屋根の上の小部屋
            H = p[2] + h; e = min(w, dp)
            for _ in range(int(rng.integers(1, 4))):
                a, b = rng.uniform(-.7, .7) * w, rng.uniform(-.6, .6) * dp
                bl.box((p[0] + a * c - b * s_ - .55, p[1] + a * s_ + b * c - .45, H), (p[0] + a * c - b * s_ + .55, p[1] + a * s_ + b * c + .45, H + e * .45 + rng.uniform(.9, 1.7)), M[f't{int(rng.integers(6))}'], 'far', rz=rz)
            if rng.uniform() < .34:
                a = rng.uniform(-.45, .45) * w
                pan.house((p[0] + a * c, p[1] + a * s_, H - .5), e * .42, e * .36, e * .45 + 2.6, rz, M[f't{int(rng.integers(6))}'], M[f'tr{int(rng.integers(2))}'])
        for nx, ny, L, off in ((0, -1, 2 * w, dp), (-1, 0, 2 * dp, w), (1, 0, 2 * dp, w), (0, 1, 2 * w, dp)):
            wn = Vector((nx * c - ny * s_, nx * s_ + ny * c, 0))
            if wn.dot(-Vector((p[0], p[1], 0)).normalized()) < .5:
                continue
            nn = max(1, round(L / 3.4)); W = Wall(Vector(p) + wn * (off + .12), wn)
            for iu in range(nn):
                for iv in range(int(h / 3.6)):
                    if rng.uniform() < (.19 if home else .025):
                        u, v = (iu + .5) / nn * L - L / 2, (iv + .5) * 3.6
                        g = 1 + max(0, d - 260) / 420           # 遠い窓は、にじむぶんだけ大きく
                        W.quad((u - .62 * g, u + .62 * g), (v - .80 * g, v + .80 * g), 0, M['lit' if rng.uniform() < .7 else 'lit2'], 'far', 'lit')
    for i in range(16000):
        if n >= 1250:
            break
        az, d = rng.uniform(-88, 88), 74 + 1150 * rng.uniform() ** 1.05
        if abs(az - DOME[0]) < 13.5 and d > DOME[1] - 120:
            continue
        w, dp, h = rng.uniform(5, 11.5), rng.uniform(4.5, 8.5), rng.uniform(8, 17)
        p = at(az, d); s_ = (w + dp) * .52
        if wet(p, s_ * .8) or (d > 660 and alt(az, d) > BASE + 24 and rng.uniform() < .80) or not view(az, d, p.z + h + 3):
            continue
        if len(Q) and (np.hypot(Q[:, 0] - p.x, Q[:, 1] - p.y) < Q[:, 2] + s_).any():
            continue
        Q = np.vstack([Q, [p.x, p.y, s_]]); n += 1
        casa(p, w, dp, h, math.radians(-az) + rng.choice([0, math.pi / 2]) + rng.normal(0, .16), d)
    print('houses', n)
    # 教会の丸屋根と鐘楼。地平に小さなリズムを付ける
    for az, d, k in ((-9.5, 640, 9.5), (5.5, 760, 11.0), (21, 560, 9.0), (-47, 560, 10.5), (44, 640, 11.0), (-68, 620, 10.0), (69, 520, 9.0)):
        c = at(az, d, 9)
        bl.box((c.x - 1.35 * k, c.y - k, c.z - 40), (c.x + 1.35 * k, c.y + k, c.z + 1.15 * k), M['ks'], 'far')
        lathe([(.80 * k, 1.1 * k), (.80 * k, 1.85 * k), (.90 * k, 1.9 * k)] + [(.80 * math.cos(t) * k, (1.9 + 1.0 * math.sin(t)) * k) for t in np.linspace(0, 1.4, 9)] + [(.15 * k, 3.0 * k), (.15 * k, 3.35 * k), (0, 3.75 * k)], c, M['kl'], 'far', 24)
        for a in range(8):
            b = (a + .5) * math.pi / 4; mesh('w', [(c.x + math.cos(b + e) * .82 * k, c.y + math.sin(b + e) * .82 * k, c.z + z * k) for e, z in ((-.13, 1.25), (.13, 1.25), (.13, 1.70), (-.13, 1.70))], [(0, 1, 2, 3)], M['kd'], 'far')
    for az, d, k, H in ((-12.5, 430, 2.9, 38), (1.2, 520, 3.1, 40), (11.5, 420, 2.7, 34), (-38, 470, 3.0, 38), (29, 400, 2.8, 35), (-60, 400, 3.0, 36), (52, 420, 2.9, 36)):
        c = at(az, d); r = math.radians(-az)
        bl.box((c.x - k, c.y - k, c.z - 10), (c.x + k, c.y + k, c.z + H), M['t2'], 'far', rz=r)
        W = Wall(c - Vector((math.sin(math.radians(az)), math.cos(math.radians(az)), 0)) * (k + .06), (-math.sin(math.radians(az)), -math.cos(math.radians(az)), 0))
        for j in range(3):
            for u in (-.46, .46):
                W.quad(((u - .24) * k, (u + .24) * k), (H - 5 - j * 6.2, H - 1.4 - j * 6.2), 0, M['kd'], 'far')
        c2 = Vector((c.x, c.y, c.z + H)); lathe([(1.62 * k, 0), (1.50 * k, .5), (0, 7.0)], c2, M['tr0'], 'far', 4, smooth=False)
    # ---- かさ松と糸杉。丘の上では、空にすける影になる
    M['tp2'] = pan.hazy(material('tp2', '#4A4A3C', '#3C3C34', .3, stain=.2, grain=.2), 1900, (.47, .22, .27))
    for (a, w, h, d0, d1), n_ in zip(colli, (5, 3, 4, 4)):              # 尾根の松は、数本ずつの群れ。遠くても読めるように幹は太く
        for g in range(n_):
            a0 = a + ((g + .5) / n_ - .5) * w * 1.9 + rng.normal(0, 1.0)
            for _ in range(int(rng.integers(2, 5))):
                az, d = a0 + rng.normal(0, .95), d1 * rng.uniform(.955, 1.0)
                if abs(az) > 87:
                    continue
                c = at(az, d, -2); k = d / 1200; h_, r = rng.uniform(25, 37) * k, rng.uniform(9.5, 14) * k
                tube([c, c + Vector((r * .06, 0, h_ * .45)), c + Vector((-r * .03, 0, h_ * .85))], r * .115, M['tp2'], 'far', 6, taper=(1.25, .7))
                pan.pine(c, h_, r, dict(pine=M['tp2'], trunk=M['tp2']), 7)
    for i in range(62, 120):
        az, d = rng.uniform(-86, 86), rng.uniform(150, 620)
        c = at(az, d)
        if wet(c, 3) or (abs(az - DOME[0]) < 12 and d > 300) or not view(az, d, c.z + 21):
            continue
        k = i % 5
        if k in (0, 2):
            pan.pine(c, rng.uniform(18, 25), rng.uniform(7, 10), dict(pine=M['tp'], trunk=M['tk']), 9)
        elif k == 1:
            pan.cypress(c, rng.uniform(17, 25), rng.uniform(2.0, 2.8), dict(cyp=M['tp']))
        else:
            pan.tree(c + Vector((0, 0, 3)), rng.uniform(5.5, 8.5), M, 6, ('tt', 'tp')[i % 2])
    for az, d, h, r in ((30.5, 236, 29, 11.5), (33.2, 214, 32, 13), (36.4, 232, 27, 10.5), (-49.0, 250, 30, 12.5)):   # 近くに大きなかさ松を少し。遠近の物さしになる
        pan.pine(at(az, d), h, r, dict(pine=M['tp'], trunk=M['tk']), 12)
    # 川ぞいの並木と、街灯の点
    for i in range(6, len(P) - 14, 1):
        for k in (-1, 1):
            c = P[i] + S[i] * k * (half + 8); d = math.hypot(*c)
            if d < 90 or d > 760 or abs(i - 38) < 2 + k or abs(i - 58) < 2:
                continue
            z = BASE + (5.0 if k > 0 else 1.2) + max(0, d - 420) * .014
            if (i + (k > 0)) % 2:
                if k < 0:
                    continue
                pan.tree(Vector((*c, z + 1)), rng.uniform(4.2, 5.6), M, 4, ('tt', 'tp')[int(rng.integers(2))])
            else:
                e = P[i] + S[i] * k * (half + 1.6); g = 1 + max(0, d - 200) / 300
                sphere((*e, z + 4.0), .42 * g, M['lit2'], 'far', 6, 4)
    for i in range(420):
        az, d = rng.uniform(-6, 88), 88 + 420 * rng.uniform() ** 1.2; c = at(az, d); r = rng.uniform(3.2, 5.6)
        if wet(c, 2) or len(Q) and (np.hypot(Q[:, 0] - c.x, Q[:, 1] - c.y) < Q[:, 2] * .8 + r).any() or not view(az, d, c.z + r * 1.3):
            continue
        pan.tree(c + Vector((0, 0, .5)), r, M, 4, ('tt', 'tp')[i % 2])
    # 足もとの城の庭の木立
    for i in range(44):
        az = -88 + 176 * (i + rng.uniform(0, .9)) / 44; d = rng.uniform(46, 70)
        if not wet(at(az, d)):
            pan.tree(at(az, d, 2.5), rng.uniform(5, 7.5), M, 6, ('tt', 'tp')[i % 2])

    # ---- 煙。夕げの支度の細いすじが、風に寄せられながら立ちのぼる。屋根の前では明るく、空の前では暗く見える色にする
    from paint import fbm
    for az, d, H, lean, w in ((-34.5, 262, 58, 17, 4.6), (-7.6, 300, 66, 20, 5.4), (9.6, 330, 70, 22, 5.6), (-53, 290, 62, 18, 5.0)):
        c = at(az, d, 15); v, f, uv = [], [], []
        r_ = Vector((math.cos(math.radians(az)), -math.sin(math.radians(az)), 0))
        for i in range(49):
            t = i / 48; z = H * t; o = lean * t ** 1.5 + math.sin(t * 6.4 + az) * 3.4 * t ** .8 * (1 - .4 * t); ww = w * (.13 + 1.15 * t ** .8)
            v += [tuple(c + r_ * (o - ww) + Vector((0, 0, z))), tuple(c + r_ * (o + ww) + Vector((0, 0, z)))]; uv += [(0, t), (1, t)]
        f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(48)]
        hh, ww = 256, 32; x = np.linspace(-1, 1, ww)[None]; y = np.linspace(0, 1, hh)[:, None]
        nz = fbm(hh, ww, 1.6, int(abs(az) * 7) + 3, 3)
        a = np.exp(-(x / .48) ** 2) * (1 - y) ** 1.35 * np.clip(y / .03, 0, 1) * np.clip(.50 + .9 * nz, 0, 1.1) * .88
        k = np.clip((y - .08) / .24, 0, 1)[..., None] * np.ones((hh, ww, 1)); g_ = (np.clip(.5 - x * .9, 0, 1) * .30)[..., None]
        col = (np.array([.80, .50, .46]) * (1 - k) + np.array([.34, .19, .33]) * k) * (1 - g_) + gold * .9 * g_                       # 日の側だけ金色
        o = sheet(f'fumo{az}', (col * a[..., None])[::-1], a[::-1], 1.0)
        me = mesh('fumo', v, f, o.data.materials[0], 'far', uvs=uv)
        bl.GROUPS['far'].remove(o); bpy.data.objects.remove(o)
        for k in ('visible_diffuse', 'visible_glossy', 'visible_shadow'):
            setattr(me, k, False)
    la = np.broadcast_to(np.linspace(34, -18, 260)[:, None], (260, 64)); t = np.clip((-13.2 - la) / 4.2, 0, 1); t = t * t * (3 - 2 * t)
    sheet('ombra', np.array([.235, .125, .130]) * t[..., None], t, 24.0)       # 城の足もとは夕やみ。絵の下のふちは引きのばされて見えることがあるので、むらのない色で終わらせる
    sheet('nuvole', *clouds())
