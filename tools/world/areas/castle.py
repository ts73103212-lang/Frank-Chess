"""カステル・サンタンジェロの正面と前庭、それと庭から見える城の遠景。
旅のはじめから見えている目標で、兄が屋上で待っている。遠くでは小さく、近づくほど大きく、門の前では見上げる高さになるように、
白い石の土台 → れんがの円い本体 → 上の館 → 青銅の像、と細くなりながら積み上がる形にしてある。

正面の壁は y=53、まん中は x=-12。カメラはいつも南にいるので、北向きの面は作らない。
日ざしは東南東から低くかすめるので、壁の小さなでっぱりにも長い影が落ちる。目地や石の色むらは絵（素材）、影を落とす物だけを形にする。
"""
from __future__ import annotations
import math
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, material
from rome import cbox, ccyl, point

G = 'castle'
CX, CY, R = -12.0, 69.0, 12.4      # 円い本体のまん中と半径
FRONT, HALF = 53.0, 16.0           # 四角い土台: 正面の y と、幅の半分
BZ, TZ = 4.6, 12.3                 # 土台の上と、円い本体の上
CROWN = 10.85                      # 冠の小さなアーチの付け根
GATE_Y, SLAB_Y = 52.62, 53.60      # 門構えの正面と、石の扉の表
TOWER_E, TOWER_W = (4.0, 53.0), (-28.0, 53.0)
# 肉球: 横, 縦, 半径2つ。光る形を重ねるので、指どうしが離れて見えるようにしてある
PAW = ((0, 0, .52, .44), (-.635, .48, .195, .255), (-.24, .83, .19, .275), (.24, .83, .19, .275), (.635, .48, .195, .255))


# ================================================================ 素材
class Paint:
    """bl.material の色の上へ、石の目地・雨だれ・苔を描き足す筆。面を増やさずに、近くで見る壁を豊かにする"""

    def __init__(self, m):
        self.N = N = bl.Nodes(m.node_tree)
        self.bs = next(n for n in m.node_tree.nodes if n.type == 'BSDF_DIFFUSE')
        self.col = self.bs.inputs[0].links[0].from_socket
        g, q = N.new('ShaderNodeNewGeometry'), N.new('ShaderNodeSeparateXYZ')
        self.pos = g.outputs['Position']; N.link(self.pos, q.inputs[0])
        self.x, self.y, self.z = q.outputs[0], q.outputs[1], q.outputs[2]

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

    def around(self, c, r):
        """円い壁の横の目盛り。継ぎ目は北（見えない側）へ回す"""
        a = self.op('ARCTAN2', self.op('SUBTRACT', self.x, c[0]), self.op('SUBTRACT', c[1], self.y))
        return self.op('MULTIPLY', a, r)

    def blocks(self, u, w, h, tone=.12, size=.018, warp=.03, seed=0.0):
        """石積み。戻り値は (石ごとの色, 目地)。線を少しふるわせて、手で描いたようにする"""
        q = self.op('MULTIPLY', self.op('SUBTRACT', self.noise(1.6, off=(seed, 3, 1)), .5), warp * 2)
        c = self.N.new('ShaderNodeCombineXYZ')
        self.put(c.inputs[0], self.op('ADD', u, q)); self.put(c.inputs[1], self.op('ADD', self.z, q)); c.inputs[2].default_value = seed
        b = self.N.new('ShaderNodeTexBrick', offset=.5, squash=1.0)
        self.N.link(c.outputs[0], b.inputs['Vector'])
        for k, v in (('Color1', (1 + tone * .55, 1 + tone * .48, 1 + tone * .36, 1)), ('Color2', (1 - tone, 1 - tone * 1.1, 1 - tone * 1.2, 1)), ('Mortar', (1, 1, 1, 1)), ('Scale', 1.0),
                     ('Mortar Size', size), ('Mortar Smooth', .35), ('Bias', -.05), ('Brick Width', w), ('Row Height', h)):
            b.inputs[k].default_value = v
        return b.outputs[0], b.outputs[1]

    def lines(self, cf, fade=(.30, .62), joint=(.60, .52, .45), amt=1.0, depth=.5, keep=.35):
        """石積みを色へのせる。目地はところどころ薄れて、壁にとけ込む"""
        col, f = cf
        self.col = bl._mix(self.N, amt, self.col, bl._mix(self.N, 1.0, self.col, col, 'MULTIPLY'))
        k = self.op('MULTIPLY', f, self.ramp(self.noise(.55, off=(5, 1, 9)), fade[0], fade[1], keep, 1.0))
        self.mul(self.op('MULTIPLY', k, amt), joint)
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

    def holes(self, u, v, w, h, a, b, z0, z1, amt=.72):
        """足場を差した四角い穴の列。ところどころ、ふさがれている"""
        i, j = self.op('DIVIDE', u, w), self.op('DIVIDE', v, h)
        c = self.N.new('ShaderNodeCombineXYZ'); self.put(c.inputs[0], self.op('FLOOR', i)); self.put(c.inputs[1], self.op('FLOOR', j))
        q = self.N.new('ShaderNodeTexWhiteNoise', noise_dimensions='2D'); self.N.link(c.outputs[0], q.inputs['Vector'])
        k = self.op('GREATER_THAN', q.outputs[0], .30)
        for e in (self.op('LESS_THAN', self.op('FRACT', i), a / w), self.op('LESS_THAN', self.op('FRACT', j), b / h), self.op('GREATER_THAN', v, z0), self.op('LESS_THAN', v, z1)):
            k = self.op('MULTIPLY', k, e)
        self.mul(self.op('MULTIPLY', k, amt), (.22, .17, .16))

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
    trav = dict(scale=.7, stain=.42, stain_scale=.28, grain=.05, bump=.22)

    def wall(p):
        p.lines(p.blocks(p.op('ADD', p.x, p.y), .92, .46, .13), keep=.40)
        p.drip(3.95, 2.6, .55); p.drip(2.34, 1.5, .35); p.damp(.05, 1.25, .62, .40)

    def tower(c):
        def f(p):
            p.lines(p.blocks(p.around(c, 3.3), .80, .46, .13, seed=c[0]), keep=.40)
            p.drip(4.2, 2.8, .55); p.damp(.05, 1.2, .60, .45)
        return f

    def gatehouse(p):
        p.lines(p.blocks(p.op('ADD', p.x, p.y), .70, .42, .08), keep=.30, depth=.35)
        p.drip(4.62, 1.6, .40); p.damp(.0, .8, .45, .25)

    def drum(p):
        u = p.around((CX, CY), R)
        # 下は古い凝灰岩の大きな石、上はれんが。境目は波打たせて、直し直ししてきた壁に見せる
        edge = p.op('ADD', p.z, p.op('MULTIPLY', p.op('SUBTRACT', p.noise(.33, (1, 1, .5), 5, (4, 4, 4)), .5), 5.2))
        low = p.ramp(edge, 7.55, 7.25)
        tufo, brick = p.blocks(u, .98, .54, .20, .030, .05, 3.0), p.blocks(u, .64, .215, .16, .020, .02, 7.0)
        p.lay(p.op('MULTIPLY', low, .72), '#C9A67C')
        p.lines((bl._mix(p.N, low, brick[0], tufo[0]), p.op('ADD', p.op('MULTIPLY', tufo[1], low), p.op('MULTIPLY', brick[1], p.op('SUBTRACT', 1.0, low)))), fade=(.36, .60), keep=.30, joint=(.66, .56, .47))
        # 直した所: 明るい新しいれんがと、はげ残った漆喰
        new = p.ramp(p.noise(.30, (1, 1, 1.7), 3, (11, 5, 2)), .615, .635)
        p.lay(p.op('MULTIPLY', p.op('MULTIPLY', new, p.op('SUBTRACT', 1.0, low)), .42), '#E9BC8C')
        old = p.ramp(p.noise(.42, (1, 1, 1.2), 7, (1, 15, 7)), .635, .66)
        p.lay(p.op('MULTIPLY', old, .50), '#EAD3AC')
        p.holes(u, p.z, 2.45, 1.29, .15, .17, 7.55, 10.1)
        p.drip(CROWN - .4, 4.2, .62, (.60, .49, .42)); p.drip(7.4, 2.0, .35)
        p.mul(p.op('MULTIPLY', p.ramp(p.noise(.12, (1, 1, .6), 3, (7, 7, 0)), .52, .68), .30), (.80, .66, .58))

    def crown(p):
        p.lines(p.blocks(p.around((CX, CY), R + .8), .64, .215, .14, .020, .02, 2.0), keep=.35, joint=(.66, .56, .47))
        p.drip(CROWN + 2.4, 1.6, .35)

    def rose(p):
        p.drip(16.8, 2.6, .35); p.damp(12.3, 14.0, .30, 0)

    def porfido(p):
        n = p.noise(24, detail=2)
        p.lay(p.op('MULTIPLY', p.ramp(n, .60, .72), .38), '#C79A8E')
        p.damp(.0, .7, .45, .15)
    brk = dict(scale=.5, stain=.50, stain_scale=.22, grain=.09, bump=.3)
    M['c_wall'] = painted('c_wall', '#EADABA', '#D6C29A', wall, **trav)
    M['c_gate'] = painted('c_gate', '#F1E5CC', '#E2D1AE', gatehouse, **{**trav, 'stain': .30})
    M['c_te'] = painted('c_te', '#EADABA', '#D6C29A', tower(TOWER_E), **trav)
    M['c_tw'] = painted('c_tw', '#EADABA', '#D6C29A', tower(TOWER_W), **trav)
    M['c_pass'] = painted('c_pass', '#D9A273', '#C28658', lambda p: (p.lines(p.blocks(p.op('ADD', p.x, p.y), .46, .17, .15, .012, .02, 4.0), joint=(.72, .62, .52), keep=.45), p.drip(3.1, 1.8, .45), p.damp(.05, 1.0, .5, .30)), scale=.8, stain=.45, stain_scale=.3, grain=.08, bump=.25)
    M['c_foot'] = painted('c_foot', '#D3BF9A', '#BBA47E', lambda p: p.damp(.0, .95, .60, .60), scale=1.6, stain=.5, stain_scale=.5, grain=.08, bump=.35)
    M['c_drum'] = painted('c_drum', '#DB9C68', '#C5814F', drum, **brk)
    M['c_crown'] = painted('c_crown', '#E0A673', '#CB8A59', crown, **brk)
    M['c_rose'] = painted('c_rose', '#E3AC82', '#D49469', rose, scale=.9, stain=.5, grain=.05, wear='#EBCFA8', wear_amt=.45, bump=.25)
    M['c_slab'] = painted('c_slab', '#8A5348', '#74433C', porfido, scale=1.3, stain=.35, stain_scale=.8, grain=.10, bump=.2)
    M['c_gold'] = material('c_gold', '#D9A552', '#B9812F', 2.5, stain=.35, stain_scale=1.2, grain=.07)
    M['c_verd'] = material('c_verd', '#7FB59B', '#5E9A82', 2.2, stain=.45, stain_scale=.8, grain=.08)
    M['c_wing'] = material('c_wing', '#5E9B84', '#478570', 2.2, stain=.45, stain_scale=.8, grain=.08)
    M['c_azure'] = material('c_azure', '#55799A', '#446587', 1.4, stain=.35, stain_scale=.9, grain=.06, wear='#9FB1BC', wear_amt=.35)
    M['c_dark'] = material('c_dark', '#4B3D38', '#392E2B', 1.0, stain=.3, grain=.08)
    return M


# ================================================================ 形の道具
def turn(c, prof, a0, a1, n, mat, g, smooth=True, slope=None, name='turn'):
    """円い壁の、見える側だけ。角度は南が0で東回り。prof は下から上への (半径, 高さ)。slope(角度) を足すと坂になる"""
    v, f, m = [], [], len(prof)
    for i in range(n + 1):
        d = a0 + (a1 - a0) * i / n
        a, dz = math.radians(d), slope(d) if slope else 0.0
        v += [(c[0] + math.sin(a) * r, c[1] - math.cos(a) * r, z + dz) for r, z in prof]
    for i in range(n):
        for j in range(m - 1):
            p = i * m + j
            f.append((p, p + m, p + m + 1, p + 1))
    o = mesh(name, v, f, mat, g, smooth=smooth)
    if smooth:
        bl.sharp(o, 30)
    return o


def tan(c, r, deg, z=0.0):
    """円い壁に接する平らな座標系。u=0 がその角度、d が外向き"""
    a = math.radians(deg)
    n = (math.sin(a), -math.cos(a), 0)
    return Wall((c[0] + n[0] * r, c[1] + n[1] * r, z), n)


def plate(W, pts, d0, d1, mat, g, bevel=0.0, name='plate'):
    """壁に付く厚みのある形。裏の面は作らない。pts は正面から見て左回り"""
    n = len(pts)
    v = [W.p(u, z, d1) for u, z in pts] + [W.p(u, z, d0) for u, z in pts]
    return mesh(name, v, [tuple(range(n))] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)], mat, g, bevel=bevel, seg=1)


def slabp(W, us, vs, ds, mat, g, bevel=0.0, name='plate'):
    return plate(W, [(us[0], vs[0]), (us[1], vs[0]), (us[1], vs[1]), (us[0], vs[1])], ds[0], ds[1], mat, g, bevel, name)


def band(W, inner, outer, d0, d1, mat, g, close=False, outside=False, name='band'):
    """2本の折れ線のあいだの帯（ふち石・輪）。正面と、外と内の厚み（outside なら内がわは作らない）"""
    n, v, f = len(inner), [], []
    for a, b in zip(inner, outer):
        v += [W.p(*a, d1), W.p(*b, d1), W.p(*b, d0), W.p(*a, d0)]
    for i in range(n if close else n - 1):
        a, b = 4 * i, 4 * ((i + 1) % n)
        f += [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1)] + ([] if outside else [(a + 3, a, b, b + 3)])
    o = mesh(name, v, f, mat, g)
    if (W.p(*outer[0], 0) - W.p(*inner[0], 0)).cross(W.p(*inner[1], 0) - W.p(*inner[0], 0)).dot(W.n) < 0:
        o.data.flip_normals()
    return o


def ring(u, v, a, b, n, off=0.0):
    return [(u + math.cos(2 * math.pi * i / n) * (a + off), v + math.sin(2 * math.pi * i / n) * (b + off)) for i in range(n)]


def trim(o, test):
    """世界の座標で test(面の中心) が真になる面を消す（埋まって見えない側を、動く物からも落とすため）"""
    me, w = o.data, o.matrix_world
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if test(w @ f.calc_center_median())], context='FACES')
    bm.to_mesh(me); bm.free()
    return o


def tooth(W, u, v, w, h, t, mat, cap, g, bevel=.035, slit=None):
    """城の歯（メルロン）と笠石。slit に暗い素材を渡すと、矢を射る細いすきまを付ける"""
    slabp(W, (u - w / 2, u + w / 2), (v, v + h), (-t, 0), mat, g, bevel, 'tooth')
    slabp(W, (u - w / 2 - .06, u + w / 2 + .06), (v + h - .02, v + h + .11), (-t - .05, .06), cap, g, bevel * .7, 'cap')
    if slit:
        W.quad((u - .055, u + .055), (v + h * .22, v + h * .72), .004, slit, g)


def corbels(c, r, out, z, h, a0, a1, bays, mat, fascia, g, slope=None, w=.26, rise=.42, n=5, plain=False):
    """持ち送りと小さなアーチの列。r の壁から out だけ張り出す。z はアーチの付け根、h はその下の持ち送りの高さ"""
    v, f = [], []
    ro = r + out
    step = (a1 - a0) / bays
    half = math.degrees(w / 2 / ro)
    P = lambda a, rr, zz: (c[0] + math.sin(math.radians(a)) * rr, c[1] - math.cos(math.radians(a)) * rr, zz + (slope(a) if slope else 0))  # noqa: E731
    top = z + rise + .20
    for i in range(bays):
        b0, b1 = a0 + i * step + half, a0 + (i + 1) * step - half
        A = [b0 + (b1 - b0) * k / n for k in range(n + 1)]
        Z = [z + rise * math.sqrt(max(0, 1 - (2 * k / n - 1) ** 2)) for k in range(n + 1)]
        k0 = len(v)
        for a, zz in zip(A, Z):
            v += [P(a, ro, zz), P(a, ro, top), P(a, r - .02, zz)]
        for k in range(n):
            q, s = k0 + 3 * k, k0 + 3 * k + 3
            f += [(q, s, s + 1, q + 1), (q + 2, s + 2, s, q)]
    mesh('arches', v, f, fascia, g)
    prof = [(0, -h), (.20, -h * .82), (.48, -h * .66), (.58, -h * .34), (1.0, -h * .10), (1.0, rise + .20), (0, rise + .20)]
    if plain:
        prof = [(0, -h), (.45, -h * .72), (1.0, -h * .12), (1.0, rise + .20), (0, rise + .20)]
    for i in range(bays + 1):
        a = a0 + i * step
        W = tan(c, r - .02, a)
        dz = slope(a) if slope else 0
        m, vv = len(prof), []
        for s in (-w / 2, w / 2):
            vv += [W.p(s, z + dz + q, d * (out + .02) + (.012 if d == 1.0 else 0)) for d, q in prof]
        ff = [(k, m + k, m + k + 1, k + 1) for k in range(m - 2)] + [tuple(range(m)), tuple(range(2 * m - 1, m - 1, -1))]
        mesh('corbel', vv, ff, mat, g)


def figure(who, clip, t, p, yaw, h, mat, g, tris=1300):
    """犬の像。kit の固めた形を借りる（羽は、ここで別に作る）"""
    v, f = kit._freeze(who, clip, t, tris)
    return kit.place([mesh('statue', v, f, mat, g, smooth=True)], p, yaw, h)[0]


def facing(W, u, v, d):
    """壁に立てる回転体（鋲・渦巻き）の向き。z 軸が壁の外を向く"""
    return Matrix.Translation(W.p(u, v, d)) @ Vector(W.n).to_track_quat('Z', 'Y').to_matrix().to_4x4()


def relief(W, u, v, d, h, kind, M, g, mat='marble', yaw=0.0, tris=900, flat=.34):
    """駒を平たくつぶした、壁の浮き彫り"""
    o = kit.piece(kind, (0, 0, 0), h, M, g, mat, yaw, tris)
    F = Matrix((W.u, -W.n, Vector((0, 0, 1)))).transposed().to_4x4()
    p = W.p(u, v, d)
    o.matrix_world = Matrix.Translation(p) @ F @ Matrix.Diagonal((1, flat, 1, 1)) @ o.matrix_world
    return trim(o, lambda q: (q - p).dot(W.n) < -.01)


def dog_head(W, u, v, d, h, M, g):
    """水のみ場の、石の犬の顔。遠くからでも犬とわかるように、耳・ほお・鼻づらだけで作る。戻り値は口の先"""
    m = M['marble']
    P = lambda a, b, c: tuple(W.p(u + a * h, v + b * h, d + c * h))  # noqa: E731
    sphere(P(0, .06, .02), .30 * h, m, g, 14, 8, (1, .62, .92))                # 頭
    for s in (-1, 1):
        sphere(P(s * .17, -.09, .05), .19 * h, m, g, 10, 6, (1, .72, .95))      # ほお
        o = mesh('ear', [(-.13, 0, 0), (.13, 0, 0), (.05, 0, .30), (-.02, 0, .34), (0, -.08, .02), (.02, -.05, .22)], [(0, 4, 5, 3), (4, 1, 2, 5), (5, 2, 3)], m, g)      # 耳
        o.matrix_world = Matrix.Translation(P(s * .19, .22, .05)) @ Matrix.Rotation(s * .30, 4, 'Y') @ Matrix.Diagonal((s * h, h, h, 1))
        if s < 0:
            o.data.flip_normals()
        sphere(P(s * .115, .085, .185), .032 * h, M['c_dark'], g, 8, 6)          # 目
        sphere(P(s * .115, .150, .165), .050 * h, m, g, 8, 6, (1.2, .8, .5))     # まゆ
    sphere(P(0, -.08, .22), .135 * h, m, g, 12, 8, (1, 1.15, .82))               # 鼻づら
    sphere(P(0, -.015, .355), .045 * h, M['c_dark'], g, 8, 6, (1.25, .8, .8))    # 鼻
    sphere(P(0, -.205, .20), .075 * h, m, g, 10, 6, (1, 1.2, .55))               # あご
    a = W.p(u, v - .165 * h, d + .24 * h); b = W.p(u, v - .185 * h, d + .44 * h)
    tube([a, b], .034 * h, M['c_gold'], g, 8)                                    # 水の口
    return b


def paw_sign(W, u, v, s, d, mat, g):
    """平たい肉球のしるし"""
    vv, f = [], []
    for x, y, a, b in PAW:
        k = len(vv)
        vv += [W.p(q, r, d) for q, r in ring(u + x * s, v + y * s, a * s, b * s, 10)]
        f.append(tuple(range(k, k + 10)))
    mesh('paw', vv, f, mat, g)


# ================================================================ 正面の壁
CELL_W, CELL_H = .92, .46                                       # 絵の目地と同じ割り


def front_wall(M, g, fine=True):
    W = Wall((0, FRONT, 0), (0, -1, 0))      # u = x
    r = np.random.default_rng(6)
    slots = [(-22.9, 2.55), (-.9, 2.55)] if fine else []
    for x0, x1 in ((-25.3, -14.4), (-9.6, 1.4)):
        op = [dict(u0=x - .30 - x0, u1=x + .30 - x0, v0=z, v1=z + .82, depth=.34) for x, z in slots if x0 < x < x1]
        bl.facade(Wall((x0, FRONT, 0), (0, -1, 0)), x1 - x0, 4.40, op, M['c_wall'], g)
    for x, z in slots:      # 格子のはまった小窓
        W.quad((x - .30, x + .30), (z, z + .82), -.33, M['c_dark'], g)
        for k in (-.14, .0, .14):
            W.box((x + k - .014, x + k + .014), (z, z + .82), (-.12, -.09), M['iron'], g)
        for k in (.27, .55):
            W.box((x - .30, x + .30), (z + k - .013, z + k + .013), (-.115, -.095), M['iron'], g)
        for a, b, p, q, d in ((-.44, .44, -.13, 0, .10), (-.42, .42, .82, 1.0, .08), (-.42, -.30, 0, .82, .05), (.30, .42, 0, .82, .05)):
            slabp(W, (x + a, x + b), (z + p, z + q), (-.02, d), M['trav'], g, .012)
    # 上の張り出し: 帯・小さな持ち送り・手すり壁・歯
    for x0, x1 in ((-25.3, -14.75), (-9.25, 1.4)):
        slabp(W, (x0, x1), (3.94, 4.10), (-.02, .13), M['trav'], g, .025)
        slabp(W, (x0, x1), (4.30, 4.72), (-.3, .17), M['c_wall'], g)
        slabp(W, (x0, x1), (4.70, 4.80), (-.3, .24), M['trav'], g, .02)
        n = round((x1 - x0) / (.58 if fine else 1.2))
        for i in range(n):
            x = x0 + (i + .5) * (x1 - x0) / n
            plate(W, [(x - .09, 4.10), (x + .09, 4.10), (x + .09, 4.31), (x - .09, 4.31)], -.02, .15, M['trav'], g)
        n = round((x1 - x0) / 1.46)
        for i in range(n):
            tooth(W, x0 + (i + .5) * (x1 - x0) / n, 4.80, .84, .74, .46, M['c_wall'], M['trav'], g, .03 if fine else 0, M['c_dark'] if i % 2 else None)
    # 細い控え壁
    for x in (-21.4, -18.1, -2.6):
        slabp(W, (x - .31, x + .31), (0, 3.30), (-.02, .26), M['c_wall'], g, .03)
        v = [W.p(x - .36, 3.30, .32), W.p(x + .36, 3.30, .32), W.p(x + .36, 3.74, 0), W.p(x - .36, 3.74, 0), W.p(x - .36, 3.22, .32), W.p(x + .36, 3.22, .32), W.p(x - .36, 3.22, 0), W.p(x + .36, 3.22, 0)]
        mesh('butt', v, [(0, 1, 2, 3), (4, 5, 1, 0), (5, 7, 2, 1), (6, 4, 0, 3), (6, 7, 5, 4)], M['trav'], g)
    # 絵の目地に合わせて、いくつかの石だけを少し出す
    if fine:
        k = 0
        while k < 28:
            j = int(r.integers(2, 8)); i = int(r.integers(0, 40))
            x = -25.76 + i * CELL_W + (0 if j % 2 else -CELL_W / 2) + .30
            z = j * CELL_H
            if not (-24.4 < x < -15.9 or -8.6 < x < .2) or any(abs(x + .46 - q) < .80 for q in (-21.4, -18.1, -2.6)) or any(abs(x + .46 - q) < .95 and abs(z + .2 - w - .4) < .85 for q, w in slots) or -7.3 < x < -4.4 or -2.2 < x < .2 and z < 2:
                k += .2; continue
            slabp(W, (x + .02, x + CELL_W - .02), (z + .02, z + CELL_H - .02), (-.02, r.uniform(.025, .055)), M['c_wall'], g, .018)
            k += 1
    # 水たまりで角の取れた、足もとの荒い石
    x = -24.9
    while x < 1.1:
        w = r.uniform(.75, 1.45)
        if not (x + w > -14.9 and x < -9.1):
            h, d = r.uniform(.40, .64), r.uniform(.17, .32)
            P = [(x + .015, 0), (x + w - .015, 0), (x + w - .02, h * r.uniform(.90, 1)), (x + .02, h)]
            plate(W, P, -.02, d, M['c_foot'], g, .06 if fine else 0, 'foot')
        x += w


# ================================================================ 門構えと、石の扉
def arch(u, spring, r, n, a0=180, a1=0):
    return [(u + math.cos(math.radians(a0 + (a1 - a0) * i / n)) * r, spring + math.sin(math.radians(a0 + (a1 - a0) * i / n)) * r) for i in range(n + 1)]


def portal(M, g, fine=True):
    W = Wall((CX, GATE_Y, 0), (0, -1, 0))    # u = 門のまん中から右へ
    w, top, s = 2.85, 4.62, 2.0
    A = arch(0, s, 1.7, 22)
    v, f = [], []

    def quad(*q):
        k = len(v); v.extend(W.p(*p) for p in q); f.append((k, k + 1, k + 2, k + 3))
    quad((-w, 0), (-1.7, 0), (-1.7, top), (-w, top)); quad((1.7, 0), (w, 0), (w, top), (1.7, top))
    for a, b in zip(A[:-1], A[1:]):
        quad(a, b, (b[0], top), (a[0], top))
    E = [(-1.7, 0)] + A + [(1.7, 0)]
    for a, b in zip(E[:-1], E[1:]):          # 口の奥行き
        quad((*a, 0), (*b, 0), (*b, -1.36), (*a, -1.36))
    for u, k in ((-w, 1), (w, -1)):          # 横の面
        q = [(u, 0, -.5), (u, 0, 0), (u, top, 0), (u, top, -.5)]
        quad(*(q if k > 0 else q[::-1]))
    mesh('portal', v, f, M['c_gate'], g)
    # 迫り石と柱がわの石。長短を交互にして、かすめる日ざしで縁を光らせる
    n = 13
    for k in range(n):
        a, b = 180 - 180 * k / n, 180 - 180 * (k + 1) / n
        ro = 1.7 + (.62 if k == n // 2 else (.50 if k % 2 == 0 else .38))
        P = arch(0, s, 1.7, 2, b, a) + arch(0, s, ro, 2, a, b)
        plate(W, P[::-1], -.02, .20 if k == n // 2 else (.13 if k % 2 == 0 else .09), M['trav'], g, .022 if fine else 0, 'vous')
    for sd in (-1, 1):
        for k in range(5):
            u0, u1 = 1.7, 1.7 + (.50 if k % 2 else .36)
            slabp(W, sorted((sd * u0, sd * u1)), (.40 * k + .01, .40 * k + .39), (-.02, .13 if k % 2 else .09), M['trav'], g, .022 if fine else 0)
        for k in range(11):                  # 外の角の石
            u0 = w - (.52 if k % 2 else .34)
            slabp(W, sorted((sd * u0, sd * (w + .05))), (.42 * k + .01, .42 * k + .41 if k < 10 else top), (-.35, .12), M['c_gate'], g, .025 if fine else 0)
    # 軒
    slabp(W, (-w - .10, w + .10), (top, top + .12), (-.4, .20), M['trav'], g, .02)
    m = 17 if fine else 9
    for i in range(m):
        x = -w + (i + .5) * 2 * w / m
        slabp(W, (x - .09, x + .09), (top + .12, top + .25), (-.4, .24), M['trav'], g)
    slabp(W, (-w - .22, w + .22), (top + .25, top + .40), (-.5, .38), M['trav'], g, .035)
    crest(M, g, W, top + .40, fine)


def crest(M, g, W, z, fine=True):
    """門の上の紋章。青い盾に騎士、両わきに渦巻き、端に石のポーン"""
    half = [(0, 0), (.27, .13), (.52, .44), (.64, .86), (.68, 1.32), (.70, 1.60), (.34, 1.50), (0, 1.62)]
    P = [(u, z + .06 + q) for u, q in half] + [(-u, z + .06 + q) for u, q in half[-2:0:-1]]
    c = (0, z + .95)
    Q = [(c[0] + (u - c[0]) * .84, c[1] + (q - c[1]) * .86) for u, q in P]
    plate(W, P, -.24, .04, M['trav'], g, .03, 'shield')
    band(W, Q, P, .02, .12, M['trav'], g, True, 'shield')
    mesh('shield', [W.p(*q, .05) for q in Q], [tuple(range(len(Q)))], M['c_azure'], g)
    relief(W, 0, z + .42, .06, 1.02, 'n', M, g, 'marble', math.radians(-90), 640 if fine else 400)      # 横を向いた騎士
    for s in (-1, 1):
        C = [(1.98, .0), (1.98, .18), (1.60, .24), (1.24, .42), (1.00, .74), (.86, 1.16), (.62, 1.16), (.55, 0)]
        P = [(s * u, z + q) for u, q in C]
        plate(W, P if s > 0 else P[::-1], -.20, .02, M['trav'], g, .02, 'scroll')
        for u, q, rr in ((1.86, .22, .22), (.80, 1.20, .15)):       # 渦巻きの芯
            o = lathe([(rr, 0), (rr, .30), (rr * .74, .33), (rr * .70, .28), (rr * .34, .28), (rr * .30, .34), (0, .35)], (0, 0, 0), M['trav'], g, 11)
            o.matrix_world = facing(W, s * u, z + q, -.24)
        b = W.p(s * 2.52, z, -.06)
        box((b.x - .25, b.y - .25, z), (b.x + .25, b.y + .25, z + .24), M['trav'], g, bevel=.025, seg=1, skip='-z +y')
        kit.piece('p', (b.x, b.y, z + .24), .92, M, g, 'trav', 0, 280 if fine else 200)


# 駒の横顔。右半分の輪郭（高さ1）。騎士だけは、ぐるりと一周
HALVES = {
    'p': [(.31, 0), (.31, .11), (.21, .19), (.12, .48), (.20, .53), (.14, .59), (.22, .70), (.21, .84), (.12, .95), (0, .99)],
    'r': [(.33, 0), (.33, .11), (.25, .19), (.19, .60), (.29, .70), (.29, .98), (.17, .98), (.17, .85), (.075, .85), (.075, .98), (0, .98)],
    'b': [(.31, 0), (.31, .11), (.21, .18), (.11, .48), (.20, .54), (.13, .60), (.20, .73), (.15, .89), (.06, .98), (0, 1.07)],
    'q': [(.33, 0), (.33, .11), (.23, .18), (.12, .56), (.21, .62), (.15, .68), (.32, 1.00), (.19, .87), (.15, 1.06), (.07, .88), (0, 1.10)],
    'k': [(.33, 0), (.33, .11), (.23, .18), (.13, .56), (.22, .62), (.16, .68), (.25, .88), (.055, .91), (.055, .99), (.13, .99), (.13, 1.06), (.055, 1.06), (.055, 1.14), (0, 1.14)],
}
KNIGHT = [(-.31, 0), (.31, 0), (.31, .11), (.24, .18), (.25, .42), (.22, .66), (.12, .84), (.04, .91), (.03, 1.03), (-.06, .93), (-.17, .85), (-.32, .62), (-.34, .52), (-.25, .46), (-.15, .54), (-.03, .57), (-.13, .42), (-.20, .29), (-.23, .18), (-.31, .11)]
# 門の七つのくぼみに入る駒。旅で会う順に、右上から時計まわり。金のクイーンが、てっぺんに来る
SOCKETS = 'rrnbpkq'


def hollow(W, kind, u, z, h, M, g):
    """駒のかたちのくぼみ。暗い底と、金のふち"""
    P = KNIGHT if kind == 'n' else HALVES[kind] + [(-a, b) for a, b in HALVES[kind][-2::-1]]
    if kind != 'n':
        P = P[::-1]                          # 左まわりにそろえる
    if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1])) < 0:
        P = P[::-1]
    P = [(u + a * h, z + (b - .5) * h) for a, b in P]
    n, out = len(P), []
    for i in range(n):                       # 折れ線を、外へ同じ幅だけ広げる
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]
        e = [((q[1] - p[1]) / math.dist(p, q), -(q[0] - p[0]) / math.dist(p, q)) for p, q in ((a, b), (b, c))]
        m = (e[0][0] + e[1][0], e[0][1] + e[1][1])
        k = .022 / max(.45, (m[0] * e[0][0] + m[1] * e[0][1]))
        out.append((b[0] + m[0] * k, b[1] + m[1] * k))
    mesh('hollow', [W.p(*q, .004) for q in P], [tuple(range(n))], M['c_dark'], g)
    band(W, P, out, .002, .034, M['c_gold'], g, True)


def slab(M, g, moving=True):
    """門をふさぐ石の扉。赤い斑岩の一枚石に、金の輪と肉球、そのまわりに七つの駒のくぼみ。肉球は足あとの数だけ光り、七つの駒がそろうと地面へ沈む"""
    n0 = len(bl.GROUPS.get(g, []))
    W = Wall((CX, SLAB_Y, 0), (0, -1, 0))
    v = [W.p(-1.76, -.05, 0), W.p(1.76, -.05, 0), W.p(1.76, 3.78, 0), W.p(-1.76, 3.78, 0), W.p(1.76, 3.78, -.34), W.p(-1.76, 3.78, -.34)]
    mesh('slab', v, [(0, 1, 2, 3), (3, 2, 4, 5)], M['c_slab'], g)
    s = 2.0                                  # 口の形に沿った、彫りのふち
    band(W, [(-1.44, .30)] + arch(0, s, 1.44, 20) + [(1.44, .30)], [(-1.60, .30)] + arch(0, s, 1.60, 20) + [(1.60, .30)], -.02, .06, M['c_slab'], g)
    slabp(W, (-1.60, 1.60), (.06, .30), (-.02, .075), M['c_gold'], g, .012)
    zc, rr, ri = 1.80, 1.30, .60             # くぼみを囲む大きな輪と、肉球を囲む小さな輪
    band(W, ring(0, zc, rr, rr, 36), ring(0, zc, rr + .09, rr + .09, 36), -.02, .075, M['c_gold'], g, True)
    band(W, ring(0, zc, ri, ri, 28), ring(0, zc, ri + .055, ri + .055, 28), -.02, .05, M['c_gold'], g, True)
    for i, kind in enumerate(SOCKETS):
        a = math.pi / 2 - 2 * math.pi * (i + 1) / len(SOCKETS)
        u, q, h = math.cos(a) * .975, zc + math.sin(a) * .975, .50
        hollow(W, kind, u, q, h, M, g)
        if moving:                           # 駒をはめる所と、その半分の大きさ
            c = W.p(u, q, .01)
            point(f'sock{i}', c.x, c.y, c.z, .33 * h, .05, .5 * h)

    def stud(u, z):
        o = lathe([(.050, 0), (.038, .030), (0, .042)], (0, 0, 0), M['c_gold'], g, 6)
        o.matrix_world = facing(W, u, z, .07)
    for k in range(12):
        a = 2 * math.pi * (k + .5) / 12
        stud(math.cos(a) * (rr + .045), zc + math.sin(a) * (rr + .045))
    for k in range(7):
        stud(-1.44 + .48 * k, .18)
    z, k = 1.585, .64
    for i, (x, y, a, b) in enumerate(PAW):
        o = lathe([(1.0, 0), (.97, .30), (.84, .62), (.55, .88), (0, 1.0)], (0, 0, 0), M['basalt'], g, 18)      # まるくふくらんだ石
        o.matrix_world = facing(W, x * k, z + y * k, 0) @ Matrix.Diagonal((a * k, b * k, .075, 1))
        band(W, ring(x * k, z + y * k, a * k, b * k, 20, -.012), ring(x * k, z + y * k, a * k, b * k, 20, .022), -.02, .028, M['c_gold'], g, True, True)
        if moving:                           # 光る形を重ねるための、まん中の点と半分の大きさ
            q = W.p(x * k, z + y * k, .035)
            point(f'pad{i}', q.x, q.y, q.z, a * k, .07, b * k)
    if moving:
        bl.part(bl.GROUPS[g][n0:], 'gate', (CX, 54, 0))


def passage(M, g):
    """扉の奥。みじかい通路と石のアーチの先で、左の太い柱を回って、坂が右奥へのぼっていく。灯りの暖かさで、入ってみたくなるようにする"""
    y0, y1, c, r = SLAB_Y + .38, 55.7, (CX - .75, 58.0), 2.75
    lo = -.06                                # 床とのすきまから光がもれないよう、壁の足もとは床の下まで
    E = [(-1.95, lo)] + arch(0, 2.05, 1.95, 12) + [(1.95, lo)]
    v = []
    for u, z in E:
        v += [(CX + u, y0, z), (CX + u, y1, z)]
    mesh('vault', v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(E) - 1)], M['c_pass'], g, smooth=True)
    I = [(-1.42, lo)] + arch(0, 1.72, 1.42, 12) + [(1.42, lo)]
    W = Wall((CX, y1, 0), (0, -1, 0))
    band(W, I, E, -.55, 0, M['trav'], g, name='vault_arch')
    # 円い吹き抜け（内向き）と天井
    N, a0, a1, v = 22, 50, 344, []
    for i in range(N + 1):
        a = math.radians(a0 + (a1 - a0) * i / N)
        v += [(c[0] + math.sin(a) * r, c[1] - math.cos(a) * r, lo), (c[0] + math.sin(a) * r, c[1] - math.cos(a) * r, 4.7)]
    mesh('well', v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(N)], M['c_pass'], g, smooth=True)
    mesh('well_top', [(c[0] + x, c[1] + y, 4.7) for x, y in ((-3, -2.4), (-3, 3), (3.2, 3), (3.2, -2.4))], [(0, 1, 2, 3)], M['c_pass'], g)
    lathe([(.92, lo), (.92, .30), (.80, .36), (.78, 3.1), (.92, 3.3), (1.0, 4.7)], (*c, 0), M['trav'], g, 18, smooth=True)
    # 坂: 右の柱のかげから奥を回って、左の上へ。はじまりは床の下から出して、角を見せない
    n, v, f = 26, [], []
    for i in range(n + 1):
        t = i / n
        a = math.radians(19 + 325 * t); z = -.34 + 3.85 * t
        for rr, dz in ((.78, 0), (r, 0), (r, -.24), (.78, -.24)):
            v.append((c[0] + math.sin(a) * rr, c[1] - math.cos(a) * rr, z + dz))
    for i in range(n):
        a, b = 4 * i, 4 * i + 4
        f += [(a, a + 1, b + 1, b), (a + 3, b + 3, b + 2, a + 2)]
    mesh('ramp_in', v, f, M['c_gate'], g)
    for s in (-1, 1):                        # 通路の壁の灯り
        rome.lantern(Wall((CX + s * 1.95, 54.85, 0), (-s, 0, 0)), 0, 1.95, M, g, .24)
        kit.lamp_light((CX + s * 1.35, 54.85, 1.72), 20)
    b = math.radians(128)                    # 坂の奥の灯り
    p = (c[0] + math.sin(b) * r, c[1] - math.cos(b) * r)
    rome.lantern(Wall((*p, 0), (-math.sin(b), math.cos(b), 0)), 0, 2.75, M, g, .30)
    kit.lamp_light((p[0] - math.sin(b) * .75, p[1] + math.cos(b) * .75, 2.55), 95, size=.22)
    kit.lamp_light((c[0] - 1.5, c[1] + 1.2, 2.2), 45, size=.3)      # 柱の向こうから回りこむ光


# ================================================================ 角の塔
def tower(M, g, c, mat, a0, a1, fine=True, r=3.3):
    n = max(6, round((a1 - a0) / (9.5 if fine else 18)))
    turn(c, [(r + .30, 0), (r + .26, .55), (r + .08, .68), (r - .12, 4.15)], a0, a1, n, mat, g, name='tower')
    turn(c, [(r - .12, 4.12), (r + .05, 4.17), (r + .05, 4.31), (r - .12, 4.36)], a0, a1, n, M['trav'], g, name='tower')
    turn(c, [(r - .12, 4.36), (r - .12, 5.9)], a0, a1, n, mat, g, name='tower')
    b = max(5, round((a1 - a0) / 16.5))
    corbels(c, r - .12, .42, 5.22, .42, a0, a1, b, M['trav'], mat, g, w=.20, rise=.30, n=5 if fine else 3, plain=True)
    turn(c, [(r + .30, 5.70), (r + .37, 5.72), (r + .37, 5.84), (r + .30, 5.86), (r + .30, 6.42), (r + .37, 6.44), (r + .37, 6.52), (r - .1, 6.54)], a0, a1, n, mat if fine else M['trav'], g, name='tower')
    k = round((a1 - a0) / 24)
    for i in range(k):
        tooth(tan(c, r + .30, a0 + (i + .5) * (a1 - a0) / k), 0, 6.50, .86, .72, .44, mat, M['trav'], g, .03 if fine else 0, M['c_dark'] if i % 2 else None)


# ================================================================ 円い本体
SPAN = 112       # 南からこの角度までを作る。その先は、どこからも見えない


def drum(M, g, fine=True):
    c = (CX, CY)
    for a0, a1, n in ((-SPAN, -50, 13), (-50, 50, 26), (50, SPAN, 13)):       # まん中と両わきを分けて、絵の細かさを変える
        # 門の飾りと柱廊のすき間からのぞく所も残るよう、高さを分けておく（bake.py は、見えない面を消す）
        up = [(R + .05 - .22 * i / 6, 5.6 + (CROWN - 4.94) * i / 6) for i in range(7)]
        turn(c, [(R + .42, BZ), (R + .42, 5.25), (R + .12, 5.55)] + up, a0, a1, n, M['c_drum'], g, name='drum')
    r = np.random.default_rng(12)
    if fine:
        # 凝灰岩の、出っぱった石
        for k in range(26):
            a, z = r.uniform(-55, 55), r.uniform(5.7, 7.4)
            j = int(z / .54)
            if abs(a) < 9 and z > 6.4:
                continue
            slabp(tan(c, R + .02 - (z - 5.6) * .037, a), (-.45, .45), (j * .54 + .02, j * .54 + .52), (-.04, r.uniform(.05, .11)), M['c_drum'], g)
    # 小さな窓。1つだけ、だれかの部屋らしく、よろい戸と花がある
    for a, z, w, h, kind in ((-62, 8.3, .50, .90, 0), (-41, 7.7, .50, .95, 0), (-23, 8.5, .72, 1.10, 1), (24, 9.0, .50, .90, 0), (43, 9.2, .50, .80, 0), (-52, 9.6, .34, .5, 0), (-30, 9.7, .34, .5, 0), (62, 9.6, .4, .5, 0)):
        W = tan(c, R + .02 - (z + h / 2 - 5.6) * .037, a)
        W.quad((-w / 2, w / 2), (z, z + h), .05, M['c_dark'] if not kind else M['wood_d'], g)
        t = .11
        for p, q, s, e in ((-w / 2 - t, w / 2 + t, z - t, z), (-w / 2 - t, w / 2 + t, z + h, z + h + t * 1.2), (-w / 2 - t, -w / 2, z, z + h), (w / 2, w / 2 + t, z, z + h)):
            slabp(W, (p, q), (s, e), (-.05, .15 if s >= z else .20), M['trav'], g)
        if kind:
            mesh('glass', [W.p(-w / 2, z, .055), W.p(w / 2, z, .055), W.p(w / 2, z + h, .055), W.p(-w / 2, z + h, .055)], [(0, 1, 2, 3)], M['glass0'], g, uvs=rome.UVQ)
            W.box((-.025, .025), (z, z + h), (.05, .09), M['frame'], g); W.box((-w / 2, w / 2), (z + h * .52, z + h * .52 + .05), (.05, .088), M['frame'], g)
            bl.shutter(W, -w - .12, -w / 2 - .12, z, z + h, .16, M['shutter'], g, 8, 'r', 5); bl.shutter(W, w / 2 + .12, w + .12, z, z + h, .16, M['shutter'], g, 14, 'l', 5)
            slabp(W, (-w / 2 - .06, w / 2 + .06), (z - .02, z + .16), (.14, .36), M['terra'], g)
        elif fine and w > .45:
            for k in (-.12, .06):
                W.quad((k - .012, k + .036), (z, z + h), .07, M['iron'], g)
            W.quad((-w / 2, w / 2), (z + h * .5, z + h * .5 + .035), .075, M['iron'], g)


def crown(M, g, fine=True):
    """城の冠。持ち送りの上に、張り出した手すり壁と歯がならぶ"""
    c, z = (CX, CY), CROWN
    ro, gap = R + .76, 13.2                   # まん中は、柱廊（loggia）のために空ける
    k = 5 if fine else 3
    for a0, a1, b in ((-SPAN, -49, 10), (-49, -gap, 6), (gap, 49, 6), (49, SPAN, 10)):
        corbels(c, R - .16, .92, z, .78, a0, a1, b, M['trav'], M['c_crown'], g, n=k, plain=abs(a0 + a1) > 120)
    for a0, a1, n in ((-SPAN, -50, 13), (-50, 50, 26), (50, SPAN, 13)):
        turn(c, [(ro, z + .60), (ro + .13, z + .67), (ro + .11, z + .85), (ro, z + .88)], a0, a1, n, M['trav'], g, name='crown')
        turn(c, [(ro, z + .87), (ro, z + 1.75)], a0, a1, n, M['c_crown'], g, name='crown')
        turn(c, [(ro, z + 1.73), (ro + .08, z + 1.75), (ro + .08, z + 1.87), (ro - .5, z + 1.89)], a0, a1, n, M['trav'], g, name='crown')
    n = 29
    for i in range(n):
        tooth(tan(c, ro, -SPAN + (i + .5) * 2 * SPAN / n), 0, z + 1.87, 1.02, .86, .50, M['c_crown'], M['trav'], g, 0, M['c_dark'] if i % 2 else None)


def loggia(M, g, C=None, fine=True):
    """まん中の白い柱廊。橋の上からいちばんよく見える所で、兄が顔を出しそうな場所"""
    y0, z0 = CY - R - .62, CROWN - 2.19       # 正面と、床の高さ
    W = Wall((CX, y0, z0), (0, -1, 0))
    h = 2.75
    for u in (-2.45, -.82, .82, 2.45):        # 大きな持ち送り
        P = [(0, -1.31), (.30, -1.16), (.40, -.84), (.74, -.70), (.84, -.38), (.84, -.20), (0, -.20)]
        vv, m = [], len(P)
        for s in (-.17, .17):
            vv += [W.p(u + s, z, d * 1.16 - .95) for d, z in P]
        mesh('mensola', vv, [(k, m + k, m + k + 1, k + 1) for k in range(m - 1)] + [tuple(range(m)), tuple(range(2 * m - 1, m - 1, -1))], M['trav'], g)
    slabp(W, (-h - .10, h + .10), (-.22, -.12), (-1.3, .10), M['trav'], g, .02)
    slabp(W, (-h - .18, h + .18), (-.12, 0), (-1.3, .20), M['marble'], g, .03)
    # 手すり
    for u in (-2.62, -.92, .92, 2.62):
        slabp(W, (u - .20, u + .20), (0, .76), (-.3, .06), M['marble'], g, .02)
    for a, b in ((-2.42, -1.12), (-.72, .72), (1.12, 2.42)):
        k = 5 if a < 0 < b else 4
        for i in range(k):
            u = a + (i + .5) * (b - a) / k
            lathe([(.07, 0), (.045, .10), (.095, .27), (.05, .56)], W.p(u, .06, -.10), M['marble'], g, 6)
        slabp(W, (a, b), (0, .07), (-.26, .02), M['marble'], g)
    slabp(W, (-h - .06, h + .06), (.64, .77), (-.34, .11), M['marble'], g, .02)
    # 柱と、のせた梁
    for u in (-2.62, -.92, .92, 2.62):
        lathe([(.18, .77), (.18, .83), (.14, .88), (.12, 2.28), (.19, 2.38), (.20, 2.48)], W.p(u, 0, -.12), M['marble'], g, 8)
    slabp(W, (-h - .02, h + .02), (2.48, 2.74), (-1.0, .02), M['marble'], g, .015)
    slabp(W, (-h - .12, h + .12), (2.74, 2.86), (-1.0, .14), M['marble'], g, .02)
    slabp(W, (-h - .24, h + .24), (2.86, 3.02), (-1.0, .28), M['marble'], g, .03)
    # 奥の壁。まん中の両開きの戸だけが、開いている
    W.quad((-h, h), (0, 2.54), -.62, M['c_rose'], g)
    for a, b, v in ((-.46, .46, 0), (-2.12, -1.48, .62), (1.48, 2.12, .62)):
        W.quad((a, b), (v, 2.10), -.605, M['c_dark'], g)
        band(W, [(a, v), (b, v), (b, 2.10), (a, 2.10)], [(a - .10, v - .10), (b + .10, v - .10), (b + .10, 2.21), (a - .10, 2.21)], -.63, -.55, M['trav'], g, True)
    for s in (-1, 1):
        q = [W.p(s * .46, .02, -.56), W.p(s * .82, .02, -.22), W.p(s * .82, 2.08, -.22), W.p(s * .46, 2.08, -.56)]
        mesh('leaf', q, [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], M['shutter'], g)
        for v0, v1 in ((.16, .92), (1.04, 1.94)):      # 戸の鏡板
            e = [W.p(s * (.46 + .36 * t), z, -.56 + .34 * t + .012) for t, z in ((.18, v0), (.82, v0), (.82, v1), (.18, v1))]
            mesh('leaf', e, [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], M['door'], g)
        mesh('lside', [W.p(s * h, 0, 0), W.p(s * h, 0, -1.3), W.p(s * h, 2.6, -1.3), W.p(s * h, 2.6, 0)], [(0, 1, 2, 3)], M['trav_d'], g)
    v = [W.p(-.44 + .07 * i + .02 * (i % 2), z, -.55 + .035 * (i % 2)) for i in range(6) for z in (.03, 2.08)]      # 白いカーテン
    mesh('curtain', v, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(5)], M['cloth_w'], g, smooth=True)
    if g == G:
        point('loggia', CX, y0 + .40, z0)
    if C:
        C.flag(W.p(-.78, .80, .14), W.p(.78, .80, .14), 1.55, FLAG)


def ramp(M, g, fine=True):
    """円い壁を回って屋上へ上がる坂。門の右上から東へのぼり、裏へ消える"""
    c, a0, a1 = (CX, CY), 15.0, 118.0
    zz = lambda a: 5.35 + 4.9 * (a - a0) / (a1 - a0)  # noqa: E731
    ro = R + 1.35
    corbels(c, R - .05, 1.40, -.62, .55, a0 + 1, a1, 17, M['trav'], M['c_wall'], g, slope=zz, w=.24, rise=.40, n=4, plain=True)
    turn(c, [(ro, -.04), (ro + .06, 0), (ro + .06, .09), (ro, .11), (ro, .64), (ro + .07, .67), (ro + .07, .78), (ro - .24, .80)], a0, 60, 14, M['trav'], g, slope=zz, name='ramp')
    turn(c, [(ro + .03, -.04), (ro + .03, .66), (ro + .07, .67), (ro + .07, .78), (ro - .24, .80)], 60, a1, 14, M['trav'], g, slope=zz, name='ramp')
    W = tan(c, R, a0)
    mesh('ramp_end', [W.p(0, zz(a0) - .62, 0), W.p(0, zz(a0) - .62, 1.35), W.p(0, zz(a0) + .77, 1.41), W.p(0, zz(a0) + .77, 0)], [(3, 2, 1, 0)], M['trav'], g)


# ================================================================ 上の館と、てっぺんの像
FLAG = ['#3E9457', '#FBF6EA', '#D3453B']
STATUE = (CX, 65.6, 18.55)


def palace(M, g, C=None, fine=True):
    W = Wall((CX, 63.6, 0), (0, -1, 0))
    h, t, D = 5.4, 16.9, -8.4                 # 幅の半分、屋根の高さ、奥行き
    mesh('house', [W.p(-h, TZ, 0), W.p(h, TZ, 0), W.p(h, t, 0), W.p(-h, t, 0), W.p(h, TZ, D), W.p(h, t, D), W.p(-h, TZ, D), W.p(-h, t, D)], [(0, 1, 2, 3), (1, 4, 5, 2), (6, 0, 3, 7)], M['c_rose'], g)
    for u in (-h, h):                         # 角の石
        for k in range(7):
            w = .46 if k % 2 else .30
            slabp(W, sorted((u, u - math.copysign(w, u))), (13.2 + k * .52, 13.2 + k * .52 + .48), (-.02, .05), M['trav'], g)
    slabp(W, (-h - .06, h + .06), (14.50, 14.64), (D, .10), M['trav'], g)
    for u in (-3.95, -2.05, 2.05, 3.95):
        z0, z1 = t - 1.92, t - .72
        W.quad((u - .42, u + .42), (z0, z1), .02, M['c_dark'], g)
        for a, b, p, q, d in ((-.56, .56, z1, z1 + .15, .16), (-.56, .56, z0 - .13, z0, .18), (-.54, -.42, z0, z1, .08), (.42, .54, z0, z1, .08)):
            slabp(W, (u + a, u + b), (p, q), (-.02, d), M['trav'], g)
    s = t - 1.18                              # まん中の大窓
    A = arch(0, s, .60, 10)
    P = [(-.60, t - 2.2), (.60, t - 2.2)] + A[::-1]
    mesh('hw', [W.p(*q, .02) for q in P], [tuple(range(len(P)))], M['c_dark'], g)
    band(W, [(-.60, t - 2.2)] + A + [(.60, t - 2.2)], [(-.78, t - 2.2)] + arch(0, s, .78, 10) + [(.78, t - 2.2)], -.02, .12, M['trav'], g)
    slabp(W, (-h - .16, h + .16), (t - .06, t + .10), (D, .16), M['trav'], g); slabp(W, (-h - .34, h + .34), (t + .10, t + .28), (D, .34), M['trav'], g, .03)
    for i in range(9):
        u = -h - .1 + (i + .5) * (2 * h + .2) / 9
        if abs(u) > 1.6:
            tooth(W, u, t + .28, .72, .50, .36, M['c_rose'], M['trav'], g, 0)
    # 像の台。下から順に細く
    x, y, z = STATUE
    for a, b, z0, z1 in ((2.0, 1.5, t + .2, 17.72), (2.25, 1.75, 17.72, 17.92), (1.25, 1.0, 17.92, z - .22), (1.48, 1.22, z - .22, z)):
        box((x - a, y - b, z0), (x + a, y + b, z1), M['trav'], g, bevel=.05, seg=1, skip='-z +y')
    angel(M, g)
    for s in (-1, 1):                         # 館の両はしの旗
        p = W.p(s * (h - .35), 0, -.35)
        tube([(p.x, p.y, t + .2), (p.x, p.y, t + 3.9)], .055, M['iron'], g, 6)
        sphere((p.x, p.y, t + 3.95), .13, M['c_gold'], g, 8, 6)
        waving(M, g, C, (p.x + .05, p.y, t + 3.8), 2.3, 1.45, s)


def waving(M, g, C, p, w, h, seed=0):
    """竿から風になびく、緑・白・赤の旗。C が無ければ（遠景の絵）形として作る"""
    n = 3
    for k, col in enumerate(FLAG):
        v, s = [], []
        for i in range(n + 1):
            u = (k + i / n) / 3
            dy = math.sin(u * 5.2 + seed) * .22 * u ** .7
            v += [np.array([p[0] + w * u, p[1] + dy, p[2] - .16 * u ** 2 * w * .5 - h * q + .05 * math.sin(u * 6 + seed)]) for q in (0, .5, 1)]
            s += [u] * 3
        f = [(3 * i + j, 3 * i + j + 1, 3 * i + j + 4, 3 * i + j + 3) for i in range(n) for j in range(2)]
        if C:
            c = [C.shade(col, .72 + .5 * math.cos((k + (i // 3) / n) / 3 * 5.2 + seed)) for i in range(len(v))]
            C._add(v, c, s, [t for q in f for t in ((q[0], q[1], q[2]), (q[0], q[2], q[3]))])
        else:
            mesh('flag', v, f, material('c_flag%d' % k, col, stain=0, grain=0), g, smooth=True)


def angel(M, g):
    """羽のある犬の青銅像。戦いを終えて、剣を鞘へおさめるところ。体は明るく、羽は濃く、剣は金色にして、遠くからでも形がわかるようにする"""
    x, y, z = STATUE
    h = 3.7
    figure('daniele', 'wave', .3, (x, y, z), 0, h, M['c_verd'], g)
    B = Matrix.Translation((x, y, z)) @ Matrix.Scale(h, 4)
    for k in (-1, 1):                         # 羽: 1枚ずつの羽根を、扇のように上へ広げる。根もとは短い羽根でおおう
        for i, (a, L, w, d0) in enumerate(((76, .90, 1, .16), (63, .97, 1, .172), (50, .93, 1, .184), (37, .83, 1, .196), (24, .69, 1, .208), (10, .54, 1, .22), (68, .52, 1.25, .12), (47, .55, 1.25, .13), (26, .46, 1.25, .14))):
            q = math.radians(a)
            r0, d = Vector((k * .09, d0, .56)), Vector((k * math.cos(q), .10, math.sin(q))).normalized()
            s = Vector((-k * d.z, 0, abs(d.x))).normalized() * w
            P = [(0, -.045), (.35, -.085), (.80, -.080), (.95, -.045), (1.0, .0), (.95, .045), (.80, .080), (.35, .085), (0, .045)]
            v = [r0 + d * p * L + s * t for p, t in P]
            n = len(v)
            mesh('wing', v + [q2 + Vector((0, .03, 0)) for q2 in v], [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(j, n + j, n + (j + 1) % n, (j + 1) % n) for j in range(1, n - 1)], M['bronze'] if i < 6 else M['c_wing'], g).matrix_world = B
    a, b = Vector((-.235, -.16, .665)), Vector((.22, -.17, .20))      # 剣: 右手から、左の腰の鞘へ
    d = (b - a).normalized(); s = d.cross(Vector((0, 1, 0))).normalized()

    def bar(p, q, w0, w1, t, m):
        v = [p - s * w0 + Vector((0, -t, 0)), p + s * w0 + Vector((0, -t, 0)), q + s * w1 + Vector((0, -t, 0)), q - s * w1 + Vector((0, -t, 0))]
        v += [e + Vector((0, 2 * t, 0)) for e in v]
        mesh('sword', v, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], m, g).matrix_world = B
    bar(a - d * .13, a + d * .02, .016, .016, .014, M['c_gold']); bar(a + d * .02, a + d * .05, .095, .095, .018, M['c_gold'])
    bar(a + d * .05, a + d * .40, .028, .025, .010, M['c_gold']); bar(a + d * .36, b + d * .16, .038, .030, .018, M['c_dark'])


# ================================================================ 城の横と裏の角
def flanks(M, g):
    """遊歩道の東と広場から見える、土台の東の壁と、向こうの角の塔"""
    W, L, k = Wall((CX + HALF, FRONT, 0), (1, 0, 0)), 2 * HALF, 13
    W.quad((0, L), (0, BZ + .2), 0, M['c_wall'], g, 'flank')
    slabp(W, (0, L), (4.0, 4.14), (-.02, .13), M['trav'], g)
    for i in range(k):
        tooth(W, (i + .5) * L / k, BZ + .2, 1.1, .74, .46, M['c_wall'], M['trav'], g, 0)
    tower(M, g, (CX + HALF, CY + HALF), M['c_te'], -90, 120, False)


def castle(M, g, C=None, fine=True):
    """城そのもの。遠景の絵も、これを同じ形のまま描く"""
    front_wall(M, g, fine); portal(M, g, fine)
    tower(M, g, TOWER_E, M['c_te'], -92, 118, fine); tower(M, g, TOWER_W, M['c_tw'], -118, 92, fine)
    drum(M, g, fine); crown(M, g, fine); loggia(M, g, C, fine); ramp(M, g, fine); palace(M, g, C, fine); flanks(M, g)


# ================================================================ 前庭
def fire_bowl(x, y, M, g):
    """門の両わきの、大きなかがり火。炎はゲームの側でゆらす"""
    bl.pedestal(x, y, 0, M['c_gate'], g, .44, .66)
    lathe([(.24, 0), (.24, .05), (.09, .15), (.10, .32), (.075, .40), (.36, .60), (.47, .78), (.50, .84), (.45, .85), (.34, .72), (0, .66)], (x, y, .66), M['iron'], g, 14)
    for k in range(5):                        # たきぎ
        a = k * 1.257
        tube([(x + math.cos(a) * .30, y + math.sin(a) * .30, 1.42), (x - math.cos(a) * .10, y - math.sin(a) * .10, 1.62)], .035, M['wood_d'], g, 5)
    kit.lamp_light((x, y - .22, 2.0), 15, size=.2)
    return x, y, 1.50


def cannon(x, y, yaw, M, g):
    """もう撃たない、小さな青銅の大砲"""
    T = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(yaw, 4, 'Z')
    pr = [(0, -.10), (.07, -.07), (.05, -.02), (.185, .03), (.20, .10), (.175, .14), (.17, .42), (.19, .45), (.155, .50), (.135, .98), (.15, 1.02), (.13, 1.06), (.120, 1.42), (.165, 1.52), (.165, 1.58), (.09, 1.56), (0, 1.40)]
    o = lathe(pr, (0, 0, 0), M['bronze'], g, 10)
    o.matrix_world = T @ Matrix.Translation((-.62, 0, .56)) @ Matrix.Rotation(math.radians(84), 4, 'Y')
    for s in (-1, 1):                         # 段のついた砲架
        P = [(-.78, .10), (.62, .10), (.62, .58), (.30, .58), (.30, .46), (-.02, .46), (-.02, .34), (-.36, .34), (-.36, .24), (-.78, .24)]
        v = [(p, s * .25 - .045, z) for p, z in P] + [(p, s * .25 + .045, z) for p, z in P]
        n = len(P)
        mesh('cheek', v, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(j, n + j, n + (j + 1) % n, (j + 1) % n) for j in range(n)], M['wood_d'], g).matrix_world = T
        for q, rr in ((-.55, .15), (.38, .19)):
            o = lathe([(rr, 0), (rr, .09), (rr * .35, .11), (0, .11)], (0, 0, 0), M['wood'], g, 14)
            o.matrix_world = T @ Matrix.Translation((q, s * .30, rr)) @ Matrix.Rotation(-s * math.pi / 2, 4, 'X')
    box((-.60, -.24, .16), (.50, .24, .24), M['wood_d'], g, skip='-z').matrix_world = T @ Matrix.Translation((-.05, 0, .20))


def balls(x, y, M, g, r=.165):
    """砲弾の山。てっぺんを、ポーンがちゃっかり取っている"""
    for k, n in enumerate((3, 2)):
        for i in range(n):
            for j in range(n if k else 2):    # いちばん奥の列は見えない
                sphere((x + (i - (n - 1) / 2) * 2 * r, y + (j - (n - 1) / 2) * 2 * r, r + k * r * 1.41), r * .99, M['iron'], g, 9, 6)
    kit.piece('p', (x, y, 2 * r * 1.41 + r * .55), .52, M, g, 'ivory', 0, 260)


def hut(M, F, g, x=-19.75, y=52.35):
    """門番アドリアーノの小屋。猫の大きさの戸口と、皿と、灯り"""
    w, d, h = .92, .60, 1.72
    W = Wall((x - w, y - d, 0), (0, -1, 0))
    box((x - w - .05, y - d - .05, 0), (x + w + .05, FRONT, .26), M['c_foot'], g, bevel=.03, seg=1, skip='-z +y')
    bl.facade(W, 2 * w, h, [dict(u0=.24, u1=.86, v0=.24, v1=1.06, arch=.31, depth=.30), dict(u0=1.18, u1=1.62, v0=.86, v1=1.30, depth=.10)], M['cream'], g, base=.24)
    L, e = FRONT - y + d, .78
    for s in (-1, 1):
        ww = Wall((x + s * w, y - d if s > 0 else FRONT, 0), (s, 0, 0))
        a, b = ((0, h), (L, h + e)) if s > 0 else ((0, h + e), (L, h))
        mesh('hside', [ww.p(0, .24), ww.p(L, .24), ww.p(*b), ww.p(*a)], [(0, 1, 2, 3)], M['cream'], g)
    W.quad((.24, .86), (.24, 1.06), -.29, M['c_dark'], g)
    band(W, [(.24, .24)] + arch(.55, .75, .31, 10) + [(.86, .24)], [(.14, .24)] + arch(.55, .75, .41, 10) + [(.96, .24)], -.02, .05, M['wood'], g)
    v = [W.p(.27, .27, -.04), W.p(.83, .27, -.16), W.p(.83, .75, -.16)] + [W.p(.55 + math.cos(a) * .28, .75 + math.sin(a) * .28, -.10 - math.cos(a) * .06) for a in np.linspace(.3, math.pi - .3, 6)] + [W.p(.27, .75, -.04)]
    mesh('flap', v, [tuple(range(len(v)))], M['door'], g)          # 少しあいた猫の戸
    paw_sign(W, .55, .62, .17, -.02, M['c_gold'], g)
    W.quad((1.18, 1.62), (.86, 1.30), -.09, M['glow'], g)
    W.box((1.385, 1.415), (.86, 1.30), (-.09, -.05), M['wood'], g); W.box((1.18, 1.62), (1.065, 1.095), (-.09, -.05), M['wood'], g)
    band(W, [(1.18, .86), (1.62, .86), (1.62, 1.30), (1.18, 1.30)], [(1.10, .78), (1.70, .78), (1.70, 1.38), (1.10, 1.38)], -.02, .04, M['wood'], g, True)
    slabp(W, (1.08, 1.72), (.70, .78), (-.02, .16), M['wood'], g, .012)
    # 壁へ寄せかけた瓦屋根
    v = [(x - w - .16, y - d - .20, h - .06), (x + w + .16, y - d - .20, h - .06), (x + w + .16, FRONT, h + e + .06), (x - w - .16, FRONT, h + e + .06)]
    mesh('roof_h', v, [(0, 1, 2, 3)], M['roof'], g)
    bl.coppi(W, -.16, 2 * w + .16, h - .04, .22, M['roof'], g, pitch=.20, length=.52, slope=e / L, rows=3)
    slabp(W, (-.12, 2 * w + .12), (h - .12, h - .03), (-.02, .16), M['wood_d'], g)
    rome.lantern(W, 1.02, 1.56, M, g, .26)
    # 前のものたち: 魚の皿と、座ぶとん
    q = (x + 1.32, y - .22)
    lathe([(0, 0), (.17, 0), (.16, .03), (.135, .085), (.115, .085), (.10, .04), (0, .035)], (*q, 0), M['blue'], g, 14)
    sphere((q[0], q[1], .075), .06, M['terra_l'], g, 8, 5, (1.5, .8, .6))
    lathe([(0, 0), (.20, 0), (.22, .10), (.20, .20), (0, .22)], (x - 1.30, y - .10, 0), M['red'], g, 14, sx=1.15)
    cbox((x - w - .1, y - d - .06), (x + w + .1, FRONT)); ccyl(q, .20)
    point('hut', x - .37, y - d - .5)


def stair(M, F, g, x0=-8.75, n=8):
    """壁ぞいに上がる石段と、通用口。植木鉢がならび、踊り場の下は小さな酒蔵"""
    W = Wall((0, FRONT, 0), (0, -1, 0))
    run, rise, d = .33, .205, .92
    x1, z1 = x0 + n * run, n * rise
    for i in range(n):
        a = x0 + i * run
        slabp(W, (a, x1 + 1.25), (i * rise, (i + 1) * rise), (-.02, d - .012 * i), M['trav'], g, .018)
    slabp(W, (x1 - .02, x1 + 1.32), (z1 - .10, z1), (.80, d + .06), M['trav'], g, .02)
    c = x1 + .62                              # 酒蔵の戸
    P = [(c - .34, .0)] + arch(c, .78, .34, 10) + [(c + .34, .0)]
    mesh('cellar', [W.p(*q, d + .006) for q in P[::-1]], [tuple(range(len(P)))], M['door2'], g)
    band(W, P, [(c - .46, .0)] + arch(c, .78, .46, 10) + [(c + .46, .0)], d - .02, d + .07, M['trav'], g)
    for q in (.30, .78):
        slabp(W, (c - .32, c + .16), (q, q + .05), (d, d + .03), M['iron'], g)
    for k in (-.11, .11):
        slabp(W, (c + k - .008, c + k + .008), (.02, 1.06), (d, d + .012), M['c_dark'], g)
    A = arch(x1 + .66, z1 + 1.20, .42, 10)          # 通用口
    P = [(x1 + .24, z1)] + A + [(x1 + 1.08, z1)]
    mesh('postern', [W.p(*q, .015) for q in P[::-1]], [tuple(range(len(P)))], M['door'], g)
    band(W, P, [(x1 + .08, z1)] + arch(x1 + .66, z1 + 1.20, .58, 10) + [(x1 + 1.24, z1)], -.02, .09, M['trav'], g)
    for q in (.42, 1.02):
        slabp(W, (x1 + .24, x1 + .80), (z1 + q, z1 + q + .05), (.01, .035), M['iron'], g)
    for k in (.45, .66, .87):
        slabp(W, (x1 + k - .008, x1 + k + .008), (z1 + .02, z1 + 1.55), (.01, .024), M['c_dark'], g)
    sphere(tuple(W.p(x1 + .96, z1 + .78, .05)), .035, M['brass'], g, 8, 6)
    rome.lantern(W, x1 + 1.36, z1 + 1.40, M, g, .30)
    y, H = FRONT - .11, lambda q: .86 + (q - x0) * rise / run      # 壁ぎわの鉄の手すり
    tube([(x0 + .22, FRONT, H(x0 + .1)), (x0 + .2, y, H(x0 + .1)), (x0 + .32, y, H(x0 + .32)), (x1 - .12, y, H(x1 - .12)), (x1 - .02, y, H(x1 - .10)), (x1 - .02, FRONT, H(x1 - .10))], .019, M['iron'], g, 6)
    for q in (x0 + .95, x1 - .85):
        tube([(q, FRONT, H(q) - .07), (q, y, H(q) - .06), (q, y, H(q))], .013, M['iron'], g, 5)
    for k, i in enumerate((1, 3, 5, 7)):
        x, y, z = x0 + (i + .45) * run, FRONT - d + .17, (i + 1) * rise
        bl.pot(x, y, z, .125, .20, M['terra'], M['soil'], g, 9)
        if k == 2:
            F.tuft((x, y, z + .18), .12, .36, 'lavender', 4)
        else:
            F.bush((x, y, z + .29), (.17, .17, .14), ['white_a', 'white_b'] if k == 1 else ['geranium'], 7, .27, core=.6)
    cbox((x0, FRONT - d), (x1 + 1.3, FRONT))


def trough(M, F, g, x=-.75):
    """古い石の棺を使った水のみ場。壁の犬の口から水が落ちる（動く水はゲームの側で描く）"""
    y = FRONT - .56
    W = Wall((x - 1.0, y - .38, 0), (0, -1, 0))
    slabp(W, (-.06, 2.06), (0, .13), (-.76, .06), M['trav_d'], g, .03)
    slabp(W, (0, 2.0), (.13, .66), (-.76, 0), M['marble'], g, .03)
    band(W, [(.12, .56), (1.88, .56)], [(-.03, .68), (2.03, .68)], -.10, .05, M['marble'], g)
    for a, b in ((.10, .74), (1.26, 1.90)):   # 額ぶちと、まん中のポーン
        band(W, [(a + .05, .23), (b - .05, .23), (b - .05, .49), (a + .05, .49)], [(a, .18), (b, .18), (b, .54), (a, .54)], -.01, .035, M['marble'], g, True)
    band(W, ring(1, .36, .15, .15, 18), ring(1, .36, .19, .19, 18), -.01, .04, M['marble'], g, True)
    relief(W, 1.0, .245, .0, .24, 'p', M, g, 'marble', 0, 220)
    mesh('trough_in', [(x - .92, y - .30, .60), (x + .92, y - .30, .60), (x + .92, y + .34, .60), (x - .92, y + .34, .60)], [(0, 1, 2, 3)], M['water'], g)
    Wb = Wall((x, FRONT - .02, 0), (0, -1, 0))
    P = [(-.66, .4), (.66, .4)] + arch(0, 1.42, .66, 12, 0, 180)
    plate(Wb, P, -.02, .13, M['trav'], g, .03)
    mesh('niche', [Wb.p(*q, .135) for q in ring(0, 1.42, .50, .50, 24)], [tuple(range(24))], M['c_azure'], g)
    band(Wb, ring(0, 1.42, .49, .49, 24), ring(0, 1.42, .58, .58, 24), .12, .18, M['c_gold'], g, True)
    q = dog_head(Wb, 0, 1.40, .14, .98, M, g)
    point('spout', q.x, q.y, q.z); point('water', x, y + .02, .60, .92, .32, 0)
    lathe([(0, 0), (.14, 0), (.17, .26), (.18, .27), (.16, .27), (.13, .05), (0, .05)], (x - 1.42, y - .10, 0), M['wood'], g, 12)      # 手おけ
    cbox((x - 1.08, y - .44), (x + 1.08, FRONT)); ccyl((x - 1.42, y - .1), .18)
    point('trough', x, y - .9)


def west(M, F, g):
    """西のはし。庭へもどる抜け道の戸"""
    kit.viaduct(-24.6, 43.2, 53, M, g, mat='c_pass')
    W = Wall((-23.1, 43.2, 0), (1, 0, 0))     # u = 北へ
    u = 47.95 - 43.2
    door = [(u - .50, 0)] + arch(u, 1.28, .50, 12) + [(u + .50, 0)]
    mesh('short', [W.p(*q, .02) for q in door[::-1]], [tuple(range(len(door)))], M['wood'], g)
    for k in range(4):                        # 板のすじ
        W.box((u - .30 + k * .20 - .008, u - .30 + k * .20 + .008), (.02, 1.6), (.02, .024), M['wood_d'], g)
    for q in (.42, 1.22):
        slabp(W, (u - .50, u + .30), (q, q + .07), (.02, .05), M['iron'], g)
    band(W, door, [(u - .68, 0)] + arch(u, 1.28, .68, 12) + [(u + .68, 0)], -.02, .11, M['trav'], g)
    slabp(W, (u - .24, u + .24), (2.06, 2.50), (-.02, .06), M['marble'], g, .02)
    paw_sign(W, u, 2.20, .20, .065, M['c_dark'], g)
    rome.lantern(W, u + .92, 1.95, M, g, .34)
    sphere(tuple(W.p(u + .34, .80, .06)), .04, M['brass'], g, 8, 6)
    point('shortcut', -22.35, 47.95)
    for y, rr, h, kind in ((46.95, .24, .36, 'olive'), (49.05, .22, .34, 'geranium')):
        bl.pot(-22.78, y, 0, rr, h, M['terra'], M['soil'], g, 14); ccyl((-22.78, y), rr + .03)
        if kind == 'olive':
            F.bush((-22.78, y, h + .36), (.32, .32, .42), ['olive_a'], 16, .46, core=.55)
        else:
            F.bush((-22.78, y, h + .16), (.27, .27, .22), ['geranium'], 11, .38)


def east(M, F, g):
    """東のはし。塔には白いルークの円盤と石のベンチ。低い塀の向こうに、糸杉とかさ松"""
    c, r = TOWER_E, 3.3
    W = tan(c, r - .03, -9)                   # 塔だから、ルーク
    p = [(math.cos(t) * .74, 2.62 + math.sin(t) * .74) for t in np.linspace(0, 2 * math.pi, 25)[:-1]]
    plate(W, p, -.3, .10, M['trav'], g, .03)
    band(W, ring(0, 2.62, .56, .56, 28), ring(0, 2.62, .68, .68, 28), .08, .16, M['marble'], g, True)
    mesh('medal', [W.p(*q, .105) for q in ring(0, 2.62, .565, .565, 28)], [tuple(range(28))], M['c_azure'], g)
    relief(W, 0, 2.62 - .43, .11, .84, 'r', M, g, 'marble', 0, 520)
    a0, a1 = -25, 9                           # 塔に沿って曲がるベンチ
    turn(c, [(3.4, .36), (4.02, .36), (4.06, .38), (4.06, .46), (4.02, .48), (3.3, .48)], a0, a1, 8, M['marble'], g)
    for a in (a0 + 4, (a0 + a1) / 2, a1 - 4):
        q = tan(c, 3.4, a)
        slabp(q, (-.17, .17), (0, .37), (0, .48), M['trav'], g, .02)
    for a, e in ((a0, 1), (a1, -1)):
        q = tan(c, 0, a)
        mesh('bench_e', [q.p(0, .36, 3.4), q.p(0, .36, 4.04), q.p(0, .48, 4.04), q.p(0, .48, 3.4)], [(0, 1, 2, 3) if e < 0 else (3, 2, 1, 0)], M['marble'], g)
    q = tan(c, 3.78, -18).p(0, 0)
    kit.piece('n', (q.x, q.y, .48), .30, M, g, 'ivory', math.radians(-70), 300)      # だれかが置き忘れた駒
    q = tan(c, 3.80, 15).p(0, 0)
    bl.pot(q.x, q.y, 0, .25, .38, M['terra'], M['soil'], g, 12); F.bush((q.x, q.y, .68), (.33, .33, .32), ['white_a', 'bush_a', 'white_b'], 15, .42, core=.55); ccyl((q.x, q.y), .30)
    cbox((2.55, 48.95), (4.65, 50.2))
    kit.parapet((7.3, 43.25), (7.3, 50.1), M, g, h=.52, t=.36)
    for y in (43.45, 50.1):
        bl.pedestal(7.3, y, 0, M['trav'], g, .28, .92)
        lathe([(.15, 0), (.15, .05), (.07, .12), (.07, .17), (.20, .28), (.27, .42), (.27, .50), (.34, .55), (.34, .60), (.27, .60), (.22, .50)], (7.3, y, .92), M['trav'], g, 10)
        F.bush((7.3, y, 1.50), (.34, .34, .26), ['geranium', 'white_a'], 13, .40, core=.6)
    Wb = Wall((7.0, 55.4, 0), (0, -1, 0))     # 奥の古い塀（床の絵が切れる先をかくす）
    Wb.quad((0, 22), (0, 2.5), 0, M['c_wall'], g, 'flank')
    slabp(Wb, (0, 22), (2.5, 2.66), (-.3, .10), M['trav'], g)
    F.bush((8.0, 54.9, 2.3), (1.0, .42, .85), ['boug_a', 'boug_b', 'vine_a'], 30, .62, core=.5); F.bush((8.5, 54.7, .8), (.8, .4, .8), ['vine_a', 'boug_a'], 12, .6, core=.5)
    kit.cypress(F, 9.9, 54.3, M, g, h=7.2, r=.72, seed=3, cards=60, collide=False)
    kit.stone_pine(F, 9.6, 57.6, M, g, h=11.6, r=3.5, seed=2, cards=120, lean=.6, collide=False)


def greens(M, F, g):
    """西の角のつた、壁のすきまの草、本体の壁の茂み、西のかさ松"""
    r = np.random.default_rng(8)
    for k in range(120):                      # 角から広がるつた。すそは濃く、先はまばら
        t = r.uniform()
        x = -24.5 + 4.6 * t ** 1.5 + r.normal(0, .12)
        z = r.uniform(.15, 4.2 - 2.6 * t) + .55 * math.sin(x * 2.3)
        if z < .1 or z > 4.9 or abs(x + 22.9) < .55 and 2.4 < z < 3.5:
            continue
        F.card((x, FRONT - .10 - r.uniform(0, .16), z), (r.normal(0, .35), -1, .25), r.uniform(.44, .72), ['vine_a', 'vine_b', 'bush_a'][k % 3], ref=(x, FRONT + .6, z - .1), sway=.16, tint=(.78, .90, .74))
    for k in range(46):                       # 通路の壁へも、角から低く広がり、上からは垂れ下がる
        t = r.uniform() ** 1.7
        y = 52.9 - 3.1 * t
        z = r.uniform(.15, 3.5 - 2.0 * t) if k % 3 else 3.55 - r.uniform(0, .9) * (1 - t)
        F.card((-23.02 + r.uniform(0, .10), y, z), (1, r.normal(0, .3), .2), r.uniform(.44, .70), ['vine_a', 'vine_b', 'bush_a'][k % 3], ref=(-23.8, y, z), sway=.16, tint=(.78, .90, .74))
    for x in np.linspace(-24.2, .4, 40):      # 石のすきまの草
        if -15.1 < x < -8.6 or r.uniform() < .30:
            continue
        s = r.uniform(.20, .34)
        F.card((x + r.normal(0, .15), FRONT - .36 - r.uniform(0, .08), s * .42), (r.normal(0, .3), -1, .15), s, ['grass', 'grass', 'daisy'][int(r.integers(3))], ref=(x, FRONT, -.2), sway=.5)
    for a, z, n in ((-17, 7.3, 6), (28, 6.9, 5), (-47, 6.8, 6), (9, 6.2, 5), (-66, 7.5, 5), (52, 10.9, 4)):      # 本体の壁に根を下ろした、ケッパーの茂み
        W = tan((CX, CY), R + .02, a)
        for k in range(n):
            F.card(W.p(r.normal(0, .28), z - r.uniform(0, .5), .12 + r.uniform(0, .2)), W.n + Vector((r.normal(0, .3), 0, .2)), r.uniform(.5, .8), ['bush_a', 'vine_b', 'white_b'][k % 3], ref=W.p(0, z, -.5), sway=.3, tint=(.86, .94, .80))
    kit.stone_pine(F, -28.6, 47.4, M, g, h=10.2, r=3.3, seed=4, cards=130, lean=.5, collide=False)
    kit.stone_pine(F, -32.4, 51.5, M, g, h=11.8, r=3.6, seed=9, cards=120, lean=-.4, collide=False)


def banner(C, x, y, z, w, h):
    """青い長旗。金の縁と、白いキングのしるし。兄の色なので、門のそばにだけ掛ける"""
    P = lambda u, v, d=0.0: np.array([x + u, y - d - .05 * math.sin(v / h * 5 + u * 2.4 + x) * (v / h), z - v])  # noqa: E731
    C.string([(x - w / 2 - .10, y, z + .02), (x + w / 2 + .10, y, z + .02)], .030)

    n, a = 5, w / 2
    for col, e, d in (('#C2913A', 0.0, 0.0), ('#2C5074', .055, .008)):
        v, c, s, f = [], [], [], []
        b = a - e
        for i in range(n + 1):
            q = e + (h - .42 - e) * i / n
            for u in (-b, 0, b):
                v.append(P(u, q, d)); c.append(C.shade(col, .90 + .12 * math.sin(q * 2.6 + u * 3 + x))); s.append(.35 * q / h)
        for i in range(n):
            for j in range(2):
                k = 3 * i + j; f += [(k, k + 1, k + 4), (k, k + 4, k + 3)]
        k = 3 * n; m = len(v)                 # 燕の尾
        for u in (-b, b):
            v.append(P(u, h - e * 1.9, d)); c.append(C.shade(col, .9)); s.append(.35)
        f += [(k, k + 1, m), (k + 1, k + 2, m + 1)]
        C._add(v, c, s, f)
    K = [[(-.21, 1.56), (.21, 1.56), (.21, 1.46), (-.21, 1.46)], [(-.16, 1.46), (.16, 1.46), (.09, 1.30), (-.09, 1.30)], [(-.085, 1.30), (.085, 1.30), (.13, .93), (-.13, .93)],
         [(-.17, .95), (.17, .95), (.17, .89), (-.17, .89)], [(-.12, .89), (.12, .89), (.19, .66), (-.19, .66)], [(-.19, .66), (.19, .66), (0, .57), (0, .57)],
         [(-.032, .60), (.032, .60), (.032, .36), (-.032, .36)], [(-.095, .50), (.095, .50), (.095, .44), (-.095, .44)]]
    for q in K:                               # キング
        k = 1.18
        v = [P(u * k, .10 + t * k, .016) for u, t in q]
        C._add(v, [C.shade('#FBF4E2', 1.0)] * 4, [.35 * (.1 + t * k) / h for u, t in q], [(0, 1, 2), (0, 2, 3)])


def flags(C):
    """塔から門の紋章へ渡した三角旗と、門の両わきに垂らした青い長旗"""
    kit.bunting(C, (1.6, 50.75, 6.55), (-9.35, GATE_Y - .15, 5.35), .85, 22, 0, .34)
    kit.bunting(C, (-24.6, 52.6, 6.3), (-14.65, GATE_Y - .15, 5.35), .80, 20, 1, .34)
    for x in (-16.05, -7.95):
        banner(C, x, FRONT - .27, 3.98, .92, 2.55)


def thrift():
    """広場からも橋からも遠い形は、絵の場所を近くの物へゆずる（bake.py は、roof で始まる名前の絵を小さくする）"""
    for o in bl.GROUPS[G]:
        if 'part' in o or not o.data.vertices:
            continue
        w = o.matrix_world
        d = min(math.dist(p, (min(max(p.x, -22.6), 6.6), min(p.y, 44.0), 3.35)) for p in (w @ q.co for q in o.data.vertices))
        if d > 15.5 or o.name.startswith(('well', 'vault', 'ramp_in', 'viaduct_top', 'flank')):
            o.name = 'roof_' + o.name


def build(M, F, C):
    mats(M)
    castle(M, G, C)
    slab(M, G); passage(M, G)
    kit.chess_table(*plan.VENUES['gate']['at'], M, G, seats=('stool', None))
    for i, s in enumerate((-1, 1)):
        point(f'fire{i + 1}', *fire_bowl(CX + s * 2.42, 52.16, M, G))
        cbox((CX + s * 1.95, 51.70), (CX + s * 2.95, 53))
    cannon(-16.75, 52.25, math.radians(196), M, G); balls(-15.30, 52.28, M, G)
    cbox((-17.7, 51.95), (-14.9, FRONT))
    hut(M, F, G); stair(M, F, G); trough(M, F, G)
    west(M, F, G); east(M, F, G); greens(M, F, G); flags(C)
    ccyl(TOWER_E, 3.62)
    thrift()
    point('gate', CX, 51.2); point('cat', CX, 49.26)


# ================================================================ 確認用のカメラ
CAMS = {
    'c_table': ((-12, 45.47, 1.5), (-12, 48.8, .85), 58, 1),
    'c_hole': ((-12, 42, 2.4), (-14.2, 53.5, 6.4), 24, 0),
    'c_wide': ((-12, 36, 3), (-12, 60, 7), 46, 0),
    'c_all': ((-4, 8, 3.2), (-10, 60, 9.5), 36, 0),
    'c_low': ((-12, 46.6, 1.3), (-12, 53, 2.6), 60, 1),
}
EYES = [(-9.4, 46.8, 1.5), (-14.6, 46.8, 1.5), (-12, 44.6, 2.2), (-19, 46.8, 1.6), (-4, 46.8, 1.6)]


# ================================================================ 庭から見える遠景
def garden_far(pan, M):
    """庭の遠景の絵に、城・川・橋・並木と、庭の下の家なみを描き足す（panorama.py から呼ぶ）。戻り値は絵を描く目の位置。
    石の目地や雨だれは街の座標で決まるので、城は動かさずに、目と、先に描いた街のほうを動かす。
    本当の距離(72m)では城が大きすぎて、像が画面の上に切れる。1.4倍はなれた高台から見た絵にして、
    庭の旗飾りの上に像と旗、すぐ下に円い胴が来るようにした。歩いて近づくほど大きくなる"""
    from foliage import Cloth
    E, g, r = Vector((-.6, -34.3, 6.9)), 'far', np.random.default_rng(21)
    rome._area[0] = 'castle'; rome.COLLIDERS['castle'], rome.POINTS['castle'] = [], {}   # 部品が当たりを登録しようとするので、受け皿だけ用意する
    for o in bl.GROUPS[g]:
        o.matrix_world = Matrix.Translation(E) @ o.matrix_world
    n0, K, C = len(bl.GROUPS[g]), rome.mats(), Cloth('day')
    kit.mats(K); kit.reset(); mats(K)
    cob = material('far_cob', '#B5A596', '#9C8C82', 1.2, stain=.4, stain_scale=.2, grain=.12)
    wat = material('far_wat', '#4FA39C', '#3A8A8C', .35, (.6, 3, 1), stain=.2, stain_scale=.1, grain=.04)
    t = wat.node_tree; N = bl.Nodes(t)                                    # さざ波に、城壁と空がゆれて映る
    out = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL'); src = out.inputs[0].links[0].from_socket
    pos, mp = N.new('ShaderNodeNewGeometry'), N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.5, 1.7, 1); N.link(pos.outputs['Position'], mp.inputs[0])
    nz = N.new('ShaderNodeTexNoise', i_Scale=1.5, i_Detail=3.0); N.link(mp.outputs[0], nz.inputs[0])
    bp = N.new('ShaderNodeBump', i_Strength=.35, i_Distance=.08); N.link(nz.outputs[0], bp.inputs['Height'])
    gl = N.new('ShaderNodeBsdfGlossy', i_Roughness=.05); N.link(bp.outputs[0], gl.inputs['Normal'])
    mx = N.new('ShaderNodeMixShader', i_Fac=.46); N.link(src, mx.inputs[1]); N.link(gl.outputs[0], mx.inputs[2]); N.link(mx.outputs[0], out.inputs[0])
    red = material('far_red', '#C9473A', '#B33C32', 1, stain=0, grain=.04)
    LOW, WATER = -.65, -.8      # 遊歩道をすこし下げ、水を上げて、川を帯に見せる（本当の高さだと、岸のかげで水が見えない）

    def P(az, d, z=0.0):
        a = math.radians(az)
        return Vector((E.x + math.sin(a) * d, E.y + math.cos(a) * d, z))

    def up(e, d):
        """d 離れた所で、見上げ角 e 度に見える高さ"""
        return E.z + d * math.tan(math.radians(e))

    def flat(pts, z, mat, name='flat'):
        mesh(name, [(x, y, z) for x, y in pts], [tuple(range(len(pts)))], mat, g)

    def crown(p, R, mat, n=14):
        """まるい木のてっぺん。小さなかたまりを半球にならべる"""
        for i in range(n):
            t = (i + .5) / n; a = i * 2.4 + r.uniform(0, .6); q = R * .74 * math.sqrt(t)
            pan.blob(p + Vector((math.cos(a) * q, math.sin(a) * q, R * .62 * math.cos(t * 1.35))), R * r.uniform(.30, .46), M[mat], .46, 3, (1, 1, .86), 2.6)

    def tiles(k):
        """瓦のならびが見える屋根。目は屋根の上の横と縦（UV）でひく"""
        m = material(f'far_tile{k}', ('#CF8159', '#C07250')[k], ('#B0603F', '#A2583D')[k], .8, stain=.35, stain_scale=.4, grain=.08)
        if not m.get('tiled'):
            m['tiled'] = 1
            p = Paint(m)
            q = p.N.new('ShaderNodeSeparateXYZ'); p.N.link(p.N.new('ShaderNodeUVMap', uv_map='src').outputs[0], q.inputs[0])
            p.z = q.outputs[1]
            p.lines(p.blocks(q.outputs[0], .27, .46, .24, .035, .02, k + 1.0), fade=(.2, .5), joint=(.50, .40, .38), keep=.65, depth=.6)
            p.done()
        return m

    def roofed(az, d, w, dp, ridge, turn_, k):
        """棟の高さで置く家。庭のすぐ下の家は、瓦まで描く"""
        eave = ridge - min(w + .6, dp + .6) * .448
        p = P(az, d, eave - 7.2)
        pan.house(p, w, dp, 7.2, math.radians(turn_ - az), M[f'w{k % 6}'], M[f'roof{k % 2}'])
        if d < 60:
            me = bl.GROUPS[g][-1].data
            me.materials.clear(); me.materials.append(tiles(k % 2))
            uv = me.uv_layers.new(name='src')
            for f in me.polygons:
                a = Vector((0, 0, 1)).cross(f.normal).normalized(); b = f.normal.cross(a)
                for i in f.loop_indices:
                    c = me.vertices[me.loops[i].vertex_index].co
                    uv.data[i].uv = (c.dot(a), c.dot(b))
        return p.x, p.y, max(w, dp), az, d, math.degrees(math.atan2(eave - E.z, d))

    castle(K, g, C, False); slab(K, g, False); flags(C)
    # 台地・川・遊歩道
    L = [(-85, 43.1), (75, 43.1), (80, 125), (-90, 125)]
    flat(L, -.02, M['grass'], 'spur')
    mesh('skirt', [(x, y, z) for x, y in L for z in (0, -40)], [(2 * i, 2 * i + 1, (2 * i + 3) % 8, (2 * i + 2) % 8) for i in range(4)], M['grass'], g)
    flat([(-37, 43.1), (13, 43.1), (13, 60), (-37, 60)], .02, cob)
    flat([(-70, 23.2), (60, 23.2), (60, 43.2), (-70, 43.2)], WATER, wat, 'river')
    flat([(-60, 12), (50, 12), (50, 23.2), (-60, 23.2)], LOW, cob)
    box((-60, 23.0, LOW - 1), (50, 23.35, LOW + .13), K['trav'], g); box((-60, 11.6, -5), (50, 12.1, LOW + .5), K['trav'], g)
    for x0, x1 in ((-70, -15.4), (-8.6, 60)):
        box((x0, 43.0, -3), (x1, 43.35, .42), K['trav'], g)
    kit.viaduct(-24.6, 12, 53, K, g, mat='c_pass')                       # 庭の家からつづく秘密の通路。川の左のはしも、これで閉じる
    # 羽の犬の橋
    box((-15.4, 24, -3), (-8.6, 43.2, .06), K['trav'], g)
    mesh('ramp', [(-15.4, 18, LOW), (-8.6, 18, LOW), (-8.6, 24, .06), (-15.4, 24, .06)], [(0, 1, 2, 3)], K['c_gate'], g)
    mesh('ramp', [(-8.6, 18, LOW), (-8.6, 24, LOW), (-8.6, 24, .06)], [(0, 1, 2)], K['trav'], g)
    for y0, y1 in ((25.9, 29.25), (30.55, 36.25), (37.55, 40.9)):
        a = np.linspace(0, math.pi, 9)
        mesh('arch', [(-8.58, (y0 + y1) / 2 - math.cos(t) * (y1 - y0) / 2, WATER + math.sin(t) * .5) for t in a], [tuple(range(9))], M['dark'], g)
    for x in (-15.2, -8.8):
        box((x - .15, 25.2, 0), (x + .15, 42.8, .80), K['trav'], g); box((x - .23, 25.2, .80), (x + .23, 42.8, .95), K['marble'], g)
        for i, y in enumerate((26.4, 29.9, 33.4, 36.9, 40.4)):
            box((x - .42, y - .42, 0), (x + .42, y + .42, 1.35), K['trav'], g)
            kit.dog_statue((x, y, 1.35), 0, 1.62, K, g, 'marble', ('frank', 'daniele')[(i + (x < -12)) % 2], tris=900)
    for x, y, a, s, m in ((1.5, 31.0, 12, 3.4, red), (-4.2, 38.0, -14, 3.0, K['marble'])):      # 小舟
        T = Matrix.Translation((x, y, WATER)) @ Matrix.Rotation(math.radians(a), 4, 'Z')
        o = [(-.5, -.16), (-.15, -.27), (.25, -.23), (.5, 0), (.25, .23), (-.15, .27), (-.5, .16)]
        mesh('boat', [T @ Vector((u * s * q, w * s * q, z)) for q, z in ((.82, 0), (1, .55)) for u, w in o], [(i, (i + 1) % 7, 7 + (i + 1) % 7, 7 + i) for i in range(7)], m, g)
        mesh('boat_in', [T @ Vector((u * s * .9, w * s * .84, .46)) for u, w in o], [tuple(range(7))], K['wood_d'], g)
    for x in (-21.5, -17.2, -6.8, -2.4, 2.0):
        kit.street_lamp(x, 22.2, K, g)
        for o in bl.GROUPS[g][-2:]:
            o.matrix_world = Matrix.Translation((0, 0, LOW)) @ o.matrix_world

    for x, y, a, b in ((-3.0, 20.4, red, K['marble']), (4.6, 20.8, M['pine'], K['marble'])):      # 本の屋台と花の車の、しまの日がさ
        o = [Vector((x + 1.35 * math.cos(k * math.pi / 5), y + 1.35 * math.sin(k * math.pi / 5), LOW + 2.0)) for k in range(10)]
        for k in range(10):
            mesh('sunshade', [o[k], o[(k + 1) % 10], (x, y, LOW + 2.65)], [(0, 1, 2)], (a, b)[k % 2], g)
        tube([(x, y, LOW), (x, y, LOW + 2.6)], .05, K['wood_d'], g, 5); box((x - .9, y - .45, LOW + .3), (x + .9, y + .45, LOW + .85), K['wood'], g)

    def plane(x, y, h, R):
        """並木の1本"""
        tube([(x, y, LOW - .2), (x + .1, y, h * .45), (x, y, h * .7)], .16, M['trunk'], g, 6)
        crown(Vector((x, y, LOW + h - R)), R, 'tree', 13)
    for x, y, h, R in ((-20.4, 17.6, 5.2, 1.9), (-29, 19, 6.2, 2.3), (6.9, 18.6, 5.6, 2.1), (12.4, 17.6, 6.0, 2.3), (18, 19, 5.6, 2.2), (24.5, 18, 6.2, 2.4), (31, 19, 5.8, 2.3)):
        plane(x, y, h, R)
    # 城の両わき: かさ松と糸杉、台地の家なみ
    for az, d, h, R in ((7.6, 106, 13.0, 4.4), (11.0, 97, 10.6, 4.0), (-22.8, 110, 13.4, 4.6), (-26.4, 101, 11.0, 4.2)):
        pan.pine(P(az, d), h, R, M, 13)
    for az, d, h, R in ((6.2, 99, 10.4, 1.0), (7.0, 96, 8.2, .9), (-20.7, 98, 10.2, 1.0), (-21.6, 93, 8.2, .9)):
        pan.cypress(P(az, d, -.2), h, R, M)
    for i, (az, d, w, dp, top, a) in enumerate(((9.4, 88, 4.2, 3.2, 6.9, 8), (14.6, 98, 5.0, 3.6, 8.6, -12), (19.6, 92, 4.4, 3.4, 7.8, 10), (25.0, 103, 5.2, 3.8, 9.6, -8), (12.4, 118, 5.4, 4.0, 11.4, 6), (31, 96, 4.8, 3.6, 8.4, 14), (37, 104, 5.4, 4.0, 9.6, -10),
                                                (-24.4, 90, 4.2, 3.2, 6.8, -10), (-29.8, 97, 5.0, 3.6, 7.9, 12), (-35.6, 92, 4.6, 3.4, 7.2, -8), (-41, 101, 5.4, 3.8, 8.6, 10), (-47, 95, 5.0, 3.6, 7.6, -14))):
        roofed(az, d, w, dp, top, a, i)
    for i in range(44):
        s = i % 2
        az = r.uniform(6.4, 42) if s else -r.uniform(19.4, 48); d = r.uniform(78.5, 86)
        crown(P(az, d, r.uniform(.6, 1.8)), r.uniform(1.5, 2.5), ('tree', 'pine', 'tree')[i % 3], 9)
    for x, y, R in ((-25.4, 50.6, .8), (-22.9, 51.6, .7), (-17.6, 52.0, .55), (-6.2, 52.0, .55), (-1.6, 51.6, .7), (.4, 50.4, .8)):      # 城壁の足もとのしげみ
        crown(Vector((x, y, .15)), R, 'tree', 6)
    # 庭の下の斜面: 木のこずえと、かわら屋根。川と橋にはかぶせず、左右だけ高くする
    mesh('slope', [tuple(P(az, d, up(e, d))) for az in range(-56, 51, 6) for d, e in ((10, -30), (50, -12.5))], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(17)], M['pine'], g)
    H = [roofed(az, d, w, dp, up(e, d), a, i) for i, (az, d, w, dp, e, a) in enumerate((
        (-19.6, 43, 3.3, 2.5, -8.7, 16), (-14.2, 34, 3.0, 2.3, -10.3, -14), (-3.4, 30, 3.0, 2.3, -11.4, 9), (2.8, 42, 3.5, 2.5, -9.0, -12), (8.8, 35, 3.6, 2.7, -8.9, 14),
        (14.4, 44, 4.0, 3.0, -6.6, -18), (20.4, 37, 4.0, 3.0, -7.0, 10), (27, 44, 4.2, 3.1, -5.6, -10), (34, 38, 4.0, 3.0, -6.4, 16),
        (-27.4, 37, 3.7, 2.7, -7.6, 10), (-34, 43, 4.0, 3.0, -6.0, -18), (-41, 38, 4.2, 3.0, -6.4, 14)))]
    for d, gap in ((21, 7.6), (26, 6.4), (32, 5.4), (39, 4.6), (46.5, 3.9)):
        for az in np.arange(-54, 48, gap):
            az = az + r.uniform(-.35, .35) * gap; q = d + r.uniform(-2, 2); R = r.uniform(1.45, 2.15)
            side = min(1.35, max(0, (-az - 23.5) / 8, (az - 8.5) / 7))
            e = -8.6 - (48 - q) * .10 - r.uniform(0, .6) + side * 3.0
            for _, _, w, a, dh, eave in H:        # 家の前の木は低くして、窓のある壁を見せる
                if q < dh and abs(az - a) < math.degrees(w / dh + R * .6 / q):
                    e = min(e, eave - 2.0)
            p = P(az, q, up(e, q) - R)
            if all(math.hypot(p.x - x, p.y - y) > w + R * .55 for x, y, w, *_ in H):
                crown(p, R, ('tree', 'pine', 'tree', 'tree')[int(r.integers(4))])
    C.to_blender('far_cloth')
    for o in bl.GROUPS[g][n0:]:
        for m in o.data.materials:
            pan.hazy(m, 2100)
    return E


