"""コロッセオの前の広場と凱旋門。路地の小広場から門をくぐると、目の前に闘技場がひらける。
町割り（広さ・道・カメラ）は plan.py。ここは形だけを作る。座標は x=東, y=北, z=上 (m)。

門の軸 x=26.3 に闘技場の正面口をそろえてあり、門の口・正面口・その奥の日なたの砂場が、一直線に重なって見える。
"""
from __future__ import annotations
import hashlib
import inspect
import math
import os
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix, noise
from mathutils.geometry import tessellate_polygon, normal as face_normal
from PIL import Image
from scipy import ndimage
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, material
from foliage import Foliage

G = 'arena'
HERE = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- 闘技場の寸法
CX, CY, RA, RB = 30.0, 48.0, 19.0, 19.0 * .82   # だ円の中心と半径
BAYS = 46                                       # 1周の間口の数。1間 = 2.37m
_T = np.linspace(-math.pi, math.pi, 8001)       # 0=南、+が東まわり
_S = np.concatenate([[0], np.cumsum(np.hypot(RA * np.cos(_T[1:]), RB * np.sin(_T[1:])) * np.diff(_T))])
_S -= np.interp(0, _T, _S)
ROUND = float(_S[-1] - _S[0])
BW = ROUND / BAYS
S0 = -3.716                                     # 0番の間口のまん中（凱旋門の道の正面 x=26.3）
IN = -2.7                                       # 内側の輪の壁（外の壁からの奥行き）
LAST = -1                                       # 4階まで残っている、いちばん東の間口。ここから右へ、1間ごとに1階ずつくずれる


def ring(s, d=0.0):
    """外壁に沿った長さ s、外へ d の点 → 街の (x, y)"""
    t = float(np.interp((s + ROUND / 2) % ROUND - ROUND / 2, _S, _T))
    n = np.array([math.sin(t) / RA, -math.cos(t) / RB]); n /= np.linalg.norm(n)
    return CX + RA * math.sin(t) + n[0] * d, CY - RB * math.cos(t) + n[1] * d


def bay(k):
    return S0 + BW * k


# ---------------------------------------------------------------- 壁の座標と、面のまとめ
class Frame:
    """外壁に沿った座標。u=正面から見て右, z=上, d=手前へ出る量。
    内側の輪では1間が短くなるので、u はその場の実寸にそろえる（e は半間の長さ）"""
    flip = False

    def __init__(self, s, d=0.0):
        self.s, self.d = s, d
        a, b = ring(s - .5, d), ring(s + .5, d)
        self.q = math.hypot(a[0] - b[0], a[1] - b[1])
        self.e = BW * self.q / 2

    def p(self, u, z, d=0.0):
        return (*ring(self.s + u / self.q, self.d + d), z)


class Mirror:
    """左右をひっくり返した壁。面の向きも逆になるので、Heap.add の側で直す"""
    flip = True

    def __init__(self, fr):
        self.fr, self.s, self.e = fr, fr.s, getattr(fr, 'e', 0)

    def p(self, u, z, d=0.0):
        return self.fr.p(-u, z, d)


class Flat:
    """まっすぐな壁の座標。yaw=0 で正面は南。d は正面へ出る量なので、地面に置く物では d1 が手前の面になる"""
    flip = False

    def __init__(self, x, y, yaw=0.0, z=0.0, s=None):
        self.x, self.y, self.c, self.n, self.z = x, y, math.cos(yaw), math.sin(yaw), z
        self.s = (x * 1.7 + y * 2.3) % 7 if s is None else s      # 絵のずれ。物ごとに石の並びを変える

    def p(self, u, z, d=0.0):
        return self.x + u * self.c + d * self.n, self.y + u * self.n - d * self.c, z + self.z


class Far:
    """向こう側の壁を内から見た面。小さく近くに作って、遠くに見せる（同じ見え方で、面積は半分以下になる）"""
    flip, e = False, 1.185
    X, Y, A, B, K = 30.4, 41.6, 11.2, 5.2, .63
    _t = np.linspace(-1.6, 1.6, 801)            # 0=北、+が東まわり
    _s = np.concatenate([[0], np.cumsum(np.hypot(11.2 * np.cos(_t[1:]), 5.2 * np.sin(_t[1:])) * np.diff(_t))]); _s -= np.interp(0, _t, _s)

    def __init__(self, i):
        self.s = i * 2 * self.e

    def p(self, u, z, d=0.0):
        t = float(np.interp((self.s + u) * self.K, self._s, self._t))
        return self.X + (self.A - d * self.K) * math.sin(t), self.Y + (self.B - d * self.K) * math.cos(t), 3.35 + (z - 3.35) * self.K


class Heap:
    """面をためて、ひとつの形にまとめる。間口ごとに1つにすると、組み立ても展開も軽く、絵の細かさも場所ごとに決まる"""

    def __init__(self):
        self.v, self.f, self.i, self.uv, self.mats = [], [], [], [], []

    def add(self, fr, pts, faces, mat, uv=None):
        """pts は (u, z, d)。uv は 'src' の絵の座標（m）。なければ壁に沿った長さと高さ"""
        k = len(self.v)
        if mat not in self.mats:
            self.mats.append(mat)
        self.v += [fr.p(*p) for p in pts]
        self.uv += uv or [(fr.s + u + d * .7, z) for u, z, d in pts]
        self.f += [tuple(k + q for q in (f[::-1] if fr.flip else f)) for f in faces]
        self.i += [self.mats.index(mat)] * len(faces)

    def quad(self, fr, u0, u1, z0, z1, d, mat):
        self.add(fr, [(u0, z0, d), (u1, z0, d), (u1, z1, d), (u0, z1, d)], [(0, 1, 2, 3)], mat)

    def flatz(self, fr, u0, u1, z, d0, d1, mat, down=False):
        """水平な面。d0 が手前。down=True は下から見える天井"""
        self.add(fr, [(u0, z, d0), (u1, z, d0), (u1, z, d1), (u0, z, d1)], [(3, 2, 1, 0) if down else (0, 1, 2, 3)], mat, [(u + fr.s, d) for u, d in ((u0, d0), (u1, d0), (u1, d1), (u0, d1))])

    def slab(self, fr, line, d0, d1, mat, side=None, edges=None, face=True):
        """輪郭 line（正面から見て左まわりの (u,z)）の板。edges の辺には、厚みの面も張る"""
        n = len(line)
        if face:
            self.add(fr, [(u, z, d0) for u, z in line], [tuple(range(n))], mat)
        for i in range(n) if edges is None else edges:
            a, b = line[i], line[(i + 1) % n]
            self.add(fr, [(*a, d0), (*a, d1), (*b, d1), (*b, d0)], [(0, 1, 2, 3)], side or mat)

    def box(self, fr, u0, u1, z0, z1, d0, d1, mat, c=0.0, skip='b', jit=None):
        """手前の角を c だけ丸めた箱。skip: b=下 t=上 l=左 r=右 は張らない。jit は角のずれ（くずれた石）"""
        o = [(u0, z0, d1 - c), (u1, z0, d1 - c), (u1, z1, d1 - c), (u0, z1, d1 - c)]
        b0 = 0 if 'b' in skip else c
        i = [(u0 + c, z0 + b0, d1), (u1 - c, z0 + b0, d1), (u1 - c, z1 - c, d1), (u0 + c, z1 - c, d1)]
        b = [(u0, z0, d0), (u1, z0, d0), (u1, z1, d0), (u0, z1, d0)]
        P, F = o + i + b, [(4, 5, 6, 7)]
        for q, (m, n) in zip('brtl', ((0, 1), (1, 2), (2, 3), (3, 0))):
            if c and not (q == 'b' and 'b' in skip):
                F.append((m, n, 4 + n, 4 + m))
            if q not in skip:
                F.append((8 + m, 8 + n, n, m))
        if not c:
            P[4:8] = o
        if jit is not None:
            J = jit[0].uniform(-jit[1], jit[1], (4, 3))
            P = [(u + J[k % 4][0], max(z + J[k % 4][1] * (z > z0 + .02), 0), d + J[k % 4][2] * .6) for k, (u, z, d) in enumerate(P)]
        self.add(fr, P, F, mat)

    def run(self, fr, u0, u1, prof, mat, n=1, caps=''):
        """断面 prof（下から上へ (d,z)）を横へのばす。軒や帯に使う。caps に l r を入れると、切り口もふさぐ"""
        m = len(prof)
        L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.array(prof), axis=0).T))])
        P = [(u0 + (u1 - u0) * i / n, z, d) for i in range(n + 1) for d, z in prof]
        F = [(i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1) for i in range(n) for j in range(m - 1)]
        if 'l' in caps:
            F.append(tuple(range(m)))
        if 'r' in caps:
            F.append(tuple(range(n * m + m - 1, n * m - 1, -1)))
        self.add(fr, P, F, mat, [(fr.s + u, prof[0][1] + L[i % m]) for i, (u, _, _) in enumerate(P)])

    def shaft(self, fr, u, d, prof, mat, seg=6, a=100, uv=None):
        """壁から半分だけ出た柱。prof は下から (半径, z)。uv=(太さの基準, 絵の下の高さ, 高さの倍率) で、みぞや葉の絵を巻く"""
        P, U = [], []
        r0 = uv[0] if uv else max(r for r, _ in prof)
        for r, z in prof:
            for i in range(seg + 1):
                q = math.radians(-a + 2 * a * i / seg)
                P.append((u + r * math.sin(q), z, d + r * math.cos(q)))
                U.append((q * r0, (z - uv[1]) * uv[2]) if uv else (fr.s + u + q * r0, z))
        F = [(j * (seg + 1) + i, j * (seg + 1) + i + 1, (j + 1) * (seg + 1) + i + 1, (j + 1) * (seg + 1) + i) for j in range(len(prof) - 1) for i in range(seg)]
        self.add(fr, P, F, mat, U)

    def tile(self, fr, u0, u1, z0, z1, d, mat, nu=4, nz=2):
        """大きな壁を、板に分けて張る。アーチごしに一部だけ見える奥の壁に使う（見えない板は、あとで消える）"""
        g = [(u0 + (u1 - u0) * i / nu, z0 + (z1 - z0) * j / nz, d) for j in range(nz + 1) for i in range(nu + 1)]
        self.add(fr, g, [(k, k + 1, k + nu + 2, k + nu + 1) for j in range(nz) for i in range(nu) for k in (j * (nu + 1) + i,)], mat)

    def split(self):
        """角が5つより多い面を三角に分ける。わけは front と同じ。書き出すときには、どのみち三角になる"""
        F, I = [], []
        for f, i in zip(self.f, self.i):
            if len(f) < 5:
                F.append(f); I.append(i)
                continue
            P = [Vector(self.v[q]) for q in f]; n = face_normal(P)
            for a, b, c in tessellate_polygon([P]):
                t = (P[b] - P[a]).cross(P[c] - P[a])
                if t.length > 1e-7:
                    F.append((f[a], f[b], f[c]) if t.dot(n) > 0 else (f[a], f[c], f[b])); I.append(i)
        self.f, self.i = F, I

    def done(self, name, sharp=36, wob=.014):
        """形にする。wob は手で積んだようなゆがみ（m）"""
        if not self.f:
            return None
        self.split()
        v = [wobble(p, wob) for p in self.v] if wob else self.v
        o = mesh(name, v, self.f, self.mats, G, smooth=True, mat_ids=self.i, uvs=self.uv)
        bl.sharp(o, sharp)
        return o


def wobble(p, a, f=.9):
    """場所だけで決まる小さなずれ。隣の形とずれ方がそろうので、すきまは開かない"""
    q = noise.noise_vector(Vector(p) * f)
    return p[0] + q.x * a, p[1] + q.y * a, p[2] + q.z * a


def arc(r, z, n, a0=0.0, a1=180.0):
    """左から上を通って右へ回る半円"""
    return [(-r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), z + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def front(h, fr, a, b, z0, z1, c, r, zs, W, seg=8, d=0.0, rows=1):
    """アーチの口をあけた壁の表。a..b の幅、口の中心 c・半径 r・丸みの始まる高さ zs。rows は、口の両わきの壁を何段に分けるか"""
    q = [(c + u, z, d) for u, z in arc(r, zs, seg)]
    m = seg // 2
    if zs > z0:
        h.tile(fr, a, c - r, z0, zs, d, W, 1, rows); h.tile(fr, c + r, b, z0, zs, d, W, 1, rows)
    # 丸みのわきは、上の角からの扇形に分ける。へこんだ一枚の面にすると、調べる点がみな柱や石のかげに入り、
    # bake.cull が「見えない」と思って消してしまう（三角形の数は、一枚のときと同じ）
    n = m + 2
    h.add(fr, [(a, zs, d)] + q[:m + 1] + [(c, z1, d), (a, z1, d)], [(n + 1, i, i + 1) for i in range(n)], W)
    n = seg - m + 2
    h.add(fr, q[m:] + [(b, zs, d), (b, z1, d), (c, z1, d)], [(n, i, i + 1) for i in range(n - 1)] + [(n, n + 1, 0)], W)


def voussoir(h, fr, a, b, bd, dep, mat, c=0.0):
    """アーチのふち石（外の線 a、内の線 b）と、口の天井"""
    P = [(q[0] + c, *q[1:]) for x, y in zip(a, b) for q in ((*x, 0), (*x, bd), (*y, bd), (*y, -dep))]
    F = []
    for i in range(len(a) - 1):
        p, q = 4 * i, 4 * i + 4
        F += [(p, p + 1, q + 1, q), (p + 1, p + 2, q + 2, q + 1), (p + 2, p + 3, q + 3, q + 2)]
    h.add(fr, P, F, mat)


def jambs(h, fr, c, r, z0, zs, d0, d1, mat):
    """口の両わきの壁"""
    for k in (-1, 1):
        h.add(fr, [(c + k * r, z0, d0), (c + k * r, z0, d1), (c + k * r, zs, d1), (c + k * r, zs, d0)], [(0, 1, 2, 3) if k < 0 else (3, 2, 1, 0)], mat, [(fr.s + d0, z0), (fr.s + d1, z0), (fr.s + d1, zs), (fr.s + d0, zs)])


def crumble(a, b, r, step=.40):
    """こわれた石積みの縁。右下の点 a から左上の点 b まで、石の段にそって上る折れ線（両端を含む）"""
    n = max(1, round(abs(b[1] - a[1]) / step))
    L = [a]
    for i in range(n):
        z = a[1] + (b[1] - a[1]) * (i + 1) / n + (float(r.uniform(-.07, .07)) if i < n - 1 else 0)
        L.append((L[-1][0] + float(r.uniform(-.03, .03)), z))
        w = a[0] + (b[0] - a[0]) * (i + 1) / n + (float(r.uniform(-.13, .13)) if i < n - 1 else 0)
        L.append((w, z + float(r.uniform(-.03, .03))))
    return L[:-1] + [b] if n > 1 else L


def trim():
    """カメラはいつも北を向く。どの立ち位置からも画面に入らない面・裏しか見えない面（北向きの面など）は、はじめから捨てる"""
    E = []
    for z in plan.AREAS[G]['seen']:
        q = plan.zone(z)
        for x, y in plan._grid(q, 2.2):
            for d, h in ((7.9, 3.35), (6.6, 2.1)):
                E.append((*plan.follow(z, x, y, d, h)[0], plan.yaw(q, x), 40.0))
    n = len(E)
    E += [(*p, 0.0, 82.0) for p in plan.eyes(G)[n:]] + [(*c[0], 0.0, 60.0) for c in CAMS.values()]
    E = np.array(E, float)
    for o in list(bl.GROUPS.get(G, [])):
        me = o.data
        n, m = len(me.polygons), len(me.loops)
        if 'part' in o or not n:
            continue
        co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        vi = np.empty(m, int); me.loops.foreach_get('vertex_index', vi)
        st = np.empty(n, int); me.polygons.foreach_get('loop_start', st); lt = np.empty(n, int); me.polygons.foreach_get('loop_total', lt)
        nm = np.empty(n * 3); me.polygons.foreach_get('normal', nm); nm = nm.reshape(-1, 3)
        P, N = co[vi], np.repeat(nm, lt, 0)
        D = P[:, None] - E[None, :, :3]
        L = np.linalg.norm(D, axis=2)
        az = np.degrees(np.arctan2(D[..., 0], D[..., 1])) + E[None, :, 3]
        ok = ((np.abs((az + 180) % 360 - 180) < E[None, :, 4]) & (-(D * N[:, None]).sum(2) > .012 * L)).any(1)
        keep = np.logical_or.reduceat(ok, st)
        if keep.all():
            continue
        bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(~keep)[0]], context='FACES')
        bm.to_mesh(me); bm.free()


# ---------------------------------------------------------------- 素材
def _mix(t, a, b):
    """2つの色をかけ合わせる"""
    q = t.nodes.new('ShaderNodeMix'); q.data_type = 'RGBA'; q.blend_type = 'MULTIPLY'; q.inputs[0].default_value = 1
    t.links.new(a, q.inputs[6]); t.links.new(b, q.inputs[7])
    return q.outputs[2]


def _diffuse(m):
    """素材の、色の入口と、いま入っている色"""
    bs = next(n for n in m.node_tree.nodes if n.type == 'BSDF_DIFFUSE')
    return bs.inputs[0], bs.inputs[0].links[0].from_socket


def crevice(m, dist=.55, dark=(.60, .48, .40), k=.85):
    """すみやくぼみを、赤茶に沈ませる。日ざしが壁をかすめるだけなので、これがないと彫りが浅く見える"""
    if m.get('crev'):
        return m
    m['crev'] = 1
    t = m.node_tree; N, L = t.nodes.new, t.links.new
    into, src = _diffuse(m); src.node.label = 'plain'
    a = N('ShaderNodeAmbientOcclusion'); a.samples = 16; a.inputs['Distance'].default_value = dist     # 色の焼き込みは1点4回だけなので、ここで多めにとる
    q = N('ShaderNodeMapRange'); q.interpolation_type = 'SMOOTHSTEP'
    for i, w in enumerate((.25, .80, k, 0.0)):
        q.inputs[i + 1].default_value = w
    L(a.outputs['AO'], q.inputs[0])
    x = N('ShaderNodeMix'); x.data_type = 'RGBA'; x.inputs[6].default_value = (1, 1, 1, 1); x.inputs[7].default_value = (*dark, 1); L(q.outputs[0], x.inputs[0])
    L(_mix(t, src, x.outputs[2]), into)
    return m


def worn(m, r=.03, k=.45, tint=(1.32, 1.27, 1.16)):
    """角を、すれて明るくなった色にする。平らな面だけの石でも、手で彫ったように見える"""
    if m.get('worn'):
        return m
    m['worn'] = 1
    t = m.node_tree; N, L = t.nodes.new, t.links.new
    into, src = _diffuse(m)
    b = N('ShaderNodeBevel'); b.samples = 12; b.inputs['Radius'].default_value = r
    g = N('ShaderNodeNewGeometry')
    d = N('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'; L(b.outputs[0], d.inputs[0]); L(g.outputs['True Normal'], d.inputs[1])
    a = N('ShaderNodeAmbientOcclusion'); a.samples = 8; a.inputs['Distance'].default_value = r * 2.5   # 入りすみでは、明るくしない
    c = N('ShaderNodeMath'); c.operation = 'SUBTRACT'; c.inputs[1].default_value = .0; c.inputs[0].default_value = 1.0; L(d.outputs['Value'], c.inputs[1])
    q = N('ShaderNodeMapRange'); q.interpolation_type = 'SMOOTHSTEP'
    for i, w in enumerate((.01, .22, .0, k)):
        q.inputs[i + 1].default_value = w
    L(c.outputs[0], q.inputs[0])
    e = N('ShaderNodeMath'); e.operation = 'MULTIPLY'; L(q.outputs[0], e.inputs[0])
    o = N('ShaderNodeMapRange')
    for i, w in enumerate((.72, .95, .0, 1.0)):
        o.inputs[i + 1].default_value = w
    L(a.outputs['AO'], o.inputs[0]); L(o.outputs[0], e.inputs[1])
    x = N('ShaderNodeMix'); x.data_type = 'RGBA'; x.inputs[6].default_value = (1, 1, 1, 1); x.inputs[7].default_value = (*tint, 1); L(e.outputs[0], x.inputs[0])
    L(_mix(t, src, x.outputs[2]), into)
    return m


def handy(m):
    """くぼみと角の色は、近くへ何本も線を飛ばして調べるので重い。色を焼くとき（1点につき4回まで）だけ使い、
    光を焼くときと、はね返った光が当たるときは、それを省いた面を使う（光の明るさは面の色で割って取り出すので、見た目は変わらない）"""
    if m.get('handy'):
        return
    m['handy'] = 1
    t = m.node_tree; N, L = t.nodes.new, t.links.new
    a = next(n for n in t.nodes if n.type == 'BSDF_DIFFUSE'); src = next(n for n in t.nodes if n.label == 'plain')
    b = N('ShaderNodeBsdfDiffuse'); L(src.outputs[2] if src.type == 'MIX' else src.outputs[0], b.inputs[0])
    if a.inputs['Normal'].links:
        L(a.inputs['Normal'].links[0].from_socket, b.inputs['Normal'])
    k = N('ShaderNodeMath'); k.operation = 'MAXIMUM'; k.label = 'handy'; L(N('ShaderNodeLightPath').outputs['Is Diffuse Ray'], k.inputs[0])
    d = k.inputs[1].driver_add('default_value').driver; d.type = 'SCRIPTED'
    for q, path in (('s', 'cycles.samples'), ('g', 'render.bake.margin')):   # g が 0 なのは bake.setup のあとだけ。ふつうの下見では、いつも細かい面を使う
        v = d.variables.new(); v.name = q; v.targets[0].id_type = 'SCENE'; v.targets[0].id = bpy.context.scene; v.targets[0].data_path = path
    d.expression = 's > 4 and g < 1'
    x = N('ShaderNodeMixShader'); L(k.outputs[0], x.inputs[0]); L(a.outputs[0], x.inputs[1]); L(b.outputs[0], x.inputs[2])
    L(x.outputs[0], next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL').inputs[0])


def ashlar(name, base, var, bw=1.0, bh=.47, joint=.020, tone=.13, dark=.62, holes=.0, streak=0.0, tops=(), moss=.0, **k):
    """切り石を積んだ壁。石ごとの明るさのちがい・目地・金具を抜いた穴・軒の下の雨だれ・根もとのこけ。'src' の uv は (壁に沿った長さ, 高さ) m"""
    m = material(name, base, var, **k)
    if m.get('ash'):
        return m
    m['ash'] = 1
    t = m.node_tree
    N, L = t.nodes.new, t.links.new
    into, src = _diffuse(m)
    uv = N('ShaderNodeUVMap'); uv.uv_map = 'src'

    def gray(v):
        q = N('ShaderNodeCombineColor')
        for i in range(3):
            L(v, q.inputs[i])
        return q.outputs[0]

    def ramp(v, a, b, c, d):
        q = N('ShaderNodeMapRange'); q.interpolation_type = 'SMOOTHSTEP'
        for i, w in enumerate((a, b, c, d)):
            q.inputs[i + 1].default_value = w
        L(v, q.inputs[0])
        return q.outputs[0]

    def mul(a, b):
        q = N('ShaderNodeMath'); q.operation = 'MULTIPLY'; L(a, q.inputs[0])
        if isinstance(b, float):
            q.inputs[1].default_value = b
        else:
            L(b, q.inputs[1])
        return q.outputs[0]

    def cloud(scale, stretch=(1, 1, 1), detail=2.0):
        mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; L(uv.outputs[0], mp.inputs[0])
        q = N('ShaderNodeTexNoise'); q.inputs['Scale'].default_value = scale; q.inputs['Detail'].default_value = detail; L(mp.outputs[0], q.inputs[0])
        return q
    # 目地の線は、すこしゆらす
    of = N('ShaderNodeVectorMath'); of.operation = 'MULTIPLY_ADD'; of.inputs[1].default_value = (.05, .05, 0)
    L(cloud(1.7).outputs[1], of.inputs[0]); L(uv.outputs[0], of.inputs[2])
    br = N('ShaderNodeTexBrick'); br.offset = .5; br.squash = 1.0
    br.inputs['Color1'].default_value = (1 - tone, 1 - tone * 1.15, 1 - tone * 1.35, 1); br.inputs['Color2'].default_value = (1 + tone * .7, 1 + tone * .7, 1 + tone * .65, 1)
    br.inputs['Mortar'].default_value = (dark, dark * .90, dark * .80, 1)
    for a, b in (('Scale', 1.0), ('Mortar Size', joint), ('Mortar Smooth', .8), ('Brick Width', bw), ('Row Height', bh)):
        br.inputs[a].default_value = b
    L(of.outputs[0], br.inputs[0])
    col = _mix(t, src, br.outputs[0])
    if holes:
        vo = N('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 1.9
        L(uv.outputs[0], vo.inputs[0])
        w = N('ShaderNodeMath'); w.operation = 'SUBTRACT'; w.inputs[0].default_value = 1
        L(mul(ramp(vo.outputs[0], .045, .085, 1.0, 0.0), ramp(cloud(.55).outputs[0], .46, .56, 0.0, holes)), w.inputs[1])
        col = _mix(t, col, gray(w.outputs[0]))
    sp = N('ShaderNodeSeparateXYZ'); L(uv.outputs[0], sp.inputs[0])

    def tint(f, c):
        nonlocal col
        x = N('ShaderNodeMix'); x.data_type = 'RGBA'; x.inputs[6].default_value = (1, 1, 1, 1); x.inputs[7].default_value = (*c, 1); L(f, x.inputs[0])
        col = _mix(t, col, x.outputs[2])
    if streak:
        cr = N('ShaderNodeValToRGB'); e = cr.color_ramp; e.interpolation = 'EASE'
        zs = sorted(tops); top = zs[-1] + .01
        dv = N('ShaderNodeMath'); dv.operation = 'DIVIDE'; dv.inputs[1].default_value = top; L(sp.outputs[1], dv.inputs[0])
        L(dv.outputs[0], cr.inputs[0])
        e.elements[0].position = 0; e.elements[0].color = (.30, .30, .30, 1); e.elements[1].position = 1; e.elements[1].color = (0, 0, 0, 1)
        z0 = 0
        for z in zs:  # 軒の下が濃く、下へ向かって消える
            for y, v in ((max(z0 + .15, z - 1.5), .10), (z - .02, 1.0), (min(z + .05, top - .005), .0)):
                q = e.elements.new(y / top); q.color = (v, v, v, 1)
            z0 = z
        tint(mul(mul(ramp(cloud(1.0, (2.6, .22, 1), 4.0).outputs[0], .40, .66, .15, 1.0), cr.outputs[0]), streak), (.50, .42, .37))
    if moss:
        tint(mul(mul(ramp(cloud(2.4, detail=5.0).outputs[0], .42, .62, .0, 1.0), ramp(sp.outputs[1], .05, .95, 1.0, .0)), moss), (.56, .62, .40))
    L(col, into)
    return m


# ---------------------------------------------------------------- 浮き彫り
SUN = np.array(plan.sun('day'))


class Relief:
    """浮き彫りの絵。高さの絵（m）を作り、日なたの光で陰影をつけて、壁の色にかけ合わせる。
    メダルや行列のような細かい彫り物を、面を1つも増やさずに入れるため。座標は壁の左下からの (u, v) m"""

    def __init__(self, w, h, res=130):
        self.w, self.h, self.k = w, h, res * 2     # 2倍の細かさで描いて、あとで縮める
        self.z = np.zeros((round(h * self.k), round(w * self.k)), np.float32)
        self.r = np.random.default_rng(3)

    def _win(self, u0, u1, v0, v1):
        """その範囲だけを切り出す（まど, U, V）"""
        k, (H, W) = self.k, self.z.shape
        a, b, c, d = max(int(u0 * k) - 2, 0), max(min(int(u1 * k) + 3, W), 0), max(int(v0 * k) - 2, 0), max(min(int(v1 * k) + 3, H), 0)
        return self.z[c:d, a:b], (np.arange(a, max(a, b)) + .5)[None] / k, (np.arange(c, max(c, d)) + .5)[:, None] / k

    def disc(self, u, v, r, h, dome=.0):
        z, U, V = self._win(u - r, u + r, v - r, v + r)
        q = np.hypot(U - u, V - v) / r
        np.maximum(z, np.where(q < 1, h * (1 - dome + dome * np.sqrt(np.clip(1 - q * q, 0, 1))), -9), out=z)

    def ring(self, u, v, r, w, h):
        """丸ぶちの輪"""
        z, U, V = self._win(u - r - w, u + r + w, v - r - w, v + r + w)
        q = np.abs(np.hypot(U - u, V - v) - r) / w
        np.maximum(z, np.where(q < 1, h * np.sqrt(np.clip(1 - q * q, 0, 1)), -9), out=z)

    def sink(self, u, v, r, h):
        z, U, V = self._win(u - r, u + r, v - r, v + r)
        z[np.hypot(U - u, V - v) < r] = h

    def panel(self, u0, u1, v0, v1, h, w=.05, rim=.03):
        """ふちどりのある、すこし沈んだ四角"""
        z, U, V = self._win(u0 - w, u1 + w, v0 - w, v1 + w)
        q = np.maximum(np.maximum(u0 - U, U - u1), np.maximum(v0 - V, V - v1))   # 内側が負
        z[:] = np.where(q < 0, h, np.where(q < w, np.maximum(z, rim * np.sqrt(np.clip(1 - (2 * q / w - 1) ** 2, 0, 1))), z))

    def leaf(self, u, v, a, L, W, h, rib=True):
        """葉。a は向き(度)、根もとが (u,v)"""
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        z, U, V = self._win(u - L, u + L, v - L, v + L)
        t, n = ((U - u) * c + (V - v) * s) / L, (-(U - u) * s + (V - v) * c) / (W / 2)
        e = np.sin(np.pi * np.clip(t, 0, 1)) ** .8
        q = np.abs(n) / np.maximum(e, 1e-3)
        np.maximum(z, np.where((t > 0) & (t < 1) & (q < 1), h * (np.sqrt(np.clip(1 - q * q, 0, 1)) * (.75 + .25 * t) - (.25 * np.exp(-(n / .12) ** 2) if rib else 0)), -9), out=z)

    def branch(self, P, n, L, W, h, turn=(38, -38, 4)):
        """折れ線 P にそって葉をつける"""
        P = np.array(P, float); d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
        for i in range(n):
            t = d[-1] * (i + .3) / n
            u, v = np.interp(t, d, P[:, 0]), np.interp(t, d, P[:, 1]); u1, v1 = np.interp(t + .02, d, P[:, 0]), np.interp(t + .02, d, P[:, 1])
            a = math.degrees(math.atan2(v1 - v, u1 - u))
            for q in turn:
                self.leaf(u, v, a + q + self.r.uniform(-7, 7), L * self.r.uniform(.85, 1.1), W, h * self.r.uniform(.8, 1.05))

    def wreath(self, u, v, r, h=.04):
        """月桂の輪"""
        for k in (1, -1):
            self.branch([(u + k * r * math.sin(math.radians(q)), v - r * math.cos(math.radians(q))) for q in range(8, 166, 8)], 13, r * .42, r * .19, h)
        self.disc(u, v - r, r * .12, h * 1.1, .8)

    def swag(self, u0, u1, v, sag, h=.05):
        """花づな。両はしのリボンから、葉と実の綱がたれる"""
        P = [(u0 + (u1 - u0) * t, v - 4 * sag * t * (1 - t)) for t in np.linspace(0, 1, 14)]
        for Q in (P[:7], P[:6:-1]):
            self.branch(Q, 9, .13, .055, h, (46, -46, 14, -14))
        for i in range(2, 12, 3):
            self.disc(*P[i], .034, h * 1.15, .9)
        for u in (u0, u1):
            self.disc(u, v, .05, h * 1.2, .7)
            for a in (-100, -80):
                self.leaf(u, v, a, .24, .05, h * .6, False)

    def stamp(self, V, F, u, v, s, depth, yaw=0.0, base=0.0):
        """立体を正面から押しつけた浮き彫り。V は (x, y, z)・手前が -y。yaw で横顔にする"""
        V = np.array(V, float) * s; F = [(q[0], q[i], q[i + 1]) for q in F for i in range(1, len(q) - 1)]
        c, n = math.cos(yaw), math.sin(yaw)
        X, Y, Z = V[:, 0] * c - V[:, 1] * n, V[:, 0] * n + V[:, 1] * c, V[:, 2]
        Y = (Y - Y.min()) / max(np.ptp(Y), 1e-6)
        k = self.k
        P = np.stack([(X + u) * k, (Z + v) * k, base + depth * (1 - Y)], 1)[np.array(F)]
        d, e = P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]
        i = np.repeat(np.arange(len(P)), (np.abs(d[:, 0] * e[:, 1] - d[:, 1] * e[:, 0]) * 2.5).astype(int) + 4)
        a, b = self.r.random(len(i)), self.r.random(len(i)); w = a + b > 1; a[w], b[w] = 1 - a[w], 1 - b[w]
        Q = P[i, 0] + d[i] * a[:, None] + e[i] * b[:, None]
        z, U, _ = self._win(u + X.min(), u + X.max(), v + Z.min(), v + Z.max())
        y0 = max(int((v + Z.min()) * k) - 2, 0); x0 = max(int((u + X.min()) * k) - 2, 0)
        m = np.full_like(z, -9)
        ix, iy = Q[:, 0].astype(int) - x0, Q[:, 1].astype(int) - y0; ok = (ix >= 0) & (iy >= 0) & (ix < m.shape[1]) & (iy < m.shape[0])
        np.maximum.at(m, (iy[ok], ix[ok]), Q[ok, 2])
        np.maximum(z, ndimage.grey_closing(m, 3), out=z)

    def crack(self, u, v, a, L, d=.02, w=.011):
        """ひび。a の向きへ、よろけながら進む"""
        a = math.radians(a)
        for i in range(int(L / .012)):
            a += self.r.normal(0, .13); u += math.cos(a) * .012; v += math.sin(a) * .012
            z, U, V = self._win(u - .03, u + .03, v - .03, v + .03)
            if z.size:
                np.minimum(z, z.max() - d * np.clip(1.2 - np.hypot(U - u, V - v) / (w * (1.15 - i * .012 / L)), 0, 1), out=z, where=np.hypot(U - u, V - v) < w)

    def shade(self, flat=False):
        """南向きの壁としての陰影 → (高さ, 幅, 3)、1 が元の色。flat=True は、日の当たらない天井など（くぼみの暗さだけ）"""
        k = self.k
        z = ndimage.gaussian_filter(self.z, .8)
        s = np.array([SUN[0], SUN[2], -SUN[1]])
        ao = np.clip((ndimage.uniform_filter(z, int(.11 * k)) - z) / .05, 0, 1) * .5 + np.clip((ndimage.gaussian_filter(z, .012 * k) - z) / .012, 0, 1) * .25
        if flat:
            f = 1 - 1.15 * ao
        else:
            gv, gu = np.gradient(z, 1 / k)
            lam = np.clip((-gu * s[0] - gv * s[1] + s[2]) / np.sqrt(1 + gu * gu + gv * gv), 0, 1) / s[2]
            t = math.hypot(s[0], s[1]); top = float(self.z.max() - self.z.min()) + .01
            sh = np.full_like(z, -9)
            for i in range(2, int(top * k * t / s[2]) + 2, 3):   # 日ざしの来る側へずらして、かげになる所をさがす
                a, b = round(s[1] / t * i), round(s[0] / t * i)
                q = np.full_like(z, -9); q[:z.shape[0] - a, :z.shape[1] - b] = z[a:, b:]
                np.maximum(sh, q - i / k * s[2] / t, out=sh)
            lit = 1 - np.clip((sh - z) / .006, 0, 1)
            f = (1.35 * np.clip(lam, 0, 2.0) * lit + 1.05 * (1 - ao)) / 2.40
        f = f[:f.shape[0] // 2 * 2, :f.shape[1] // 2 * 2]; f = (f[::2, ::2] + f[1::2, ::2] + f[::2, 1::2] + f[1::2, 1::2]) / 4
        f = np.clip(f, .22, 1.7)
        return np.stack([f ** .88, f, f ** 1.12], -1)   # 影は、照り返しで赤みを帯びる


def carved(m, draw, w, h, flat=False, crop=None, res=130):
    """素材 m の色に、浮き彫り draw(Relief) の陰影をかけ合わせる。'src' の uv は m なので、絵の大きさで割って貼る。
    crop=(u0,u1) を渡すと、その幅だけを切り出して、横へくり返す"""
    if m.get('carved'):
        return m
    m['carved'] = 1
    key = hashlib.md5((inspect.getsource(Relief) + inspect.getsource(draw) + repr((w, h, flat, crop, res))).encode()).hexdigest()[:10]
    p = os.path.join(HERE, '../.cache/paint', f'arena_{draw.__name__}_{key}.png')
    if not os.path.exists(p):   # 描くのに数秒かかるので、下絵が変わったときだけ描き直す
        R = Relief(w, h, res); draw(R); a = R.shade(flat)
        if crop:
            a = a[:, round(crop[0] * res):round(crop[1] * res)]
        os.makedirs(os.path.dirname(p), exist_ok=True)
        Image.fromarray((np.clip(a[::-1] / 1.8, 0, 1) * 255 + .5).astype(np.uint8)).save(p + '.tmp.png'); os.replace(p + '.tmp.png', p)
    im = bpy.data.images.load(p); im.colorspace_settings.name = 'Non-Color'
    t = m.node_tree
    N, L = t.nodes.new, t.links.new
    into, src = _diffuse(m)
    uv = N('ShaderNodeUVMap'); uv.uv_map = 'src'
    mp = N('ShaderNodeMapping'); mp.vector_type = 'TEXTURE'; mp.inputs['Scale'].default_value = (crop[1] - crop[0] if crop else w, h, 1)
    L(uv.outputs[0], mp.inputs[0])
    tx = N('ShaderNodeTexImage'); tx.image = im; tx.extension = 'REPEAT' if crop else 'EXTEND'; L(mp.outputs[0], tx.inputs[0])
    q = N('ShaderNodeVectorMath'); q.operation = 'SCALE'; q.inputs['Scale'].default_value = 1.8; L(tx.outputs[0], q.inputs[0])
    L(_mix(t, src, q.outputs[0]), into)
    return m


def chessmen():
    """駒の形 {'k': (頂点, 面), …}。kit.piece が読みこんだものを使う（なければ1つ作って捨てる）"""
    if not kit._kit:
        kit.piece('p', (0, 0, 0), 1, {'marble': material('marble', '#ffffff')}, '_tmp')
        for q in bl.GROUPS.pop('_tmp'):
            bpy.data.objects.remove(q)
    out = {}
    for k, (v, f) in kit._kit.items():
        v = np.array(v, float); v = v - [0, 0, v[:, 2].min()]
        out[k] = (v / v[:, 2].max(), f)
    return out


def gate_front(R):
    """凱旋門の正面の彫り物: 駒の行列、向かい合う犬とボール、馬と歩兵のメダル、月桂の花づな"""
    P = chessmen(); dog = kit._freeze('frank', 'idle', 0.0, 6000)
    side = lambda k: math.pi / 2 * k  # noqa: E731
    R.panel(2.98, 6.62, 5.40, 6.18, -.03)
    for i, (k, h) in enumerate(zip('ppbnrqkrnbpp', (.42, .45, .60, .56, .52, .68, .75, .52, .56, .60, .45, .42))):
        R.stamp(*P[k], 3.12 + i * .305, 5.415, h, .10, side(1 if i > 5 else -1) if k == 'n' else 0, -.03)
    for u in (1.45, 8.15):
        R.panel(u - .70, u + .70, 5.40, 6.18, -.03)
        for k in (-1, 1):
            R.stamp(*dog, u + k * .42, 5.415, .72, .09, side(-k), -.03)
        R.disc(u, 5.55, .125, .075, .9)
        for a in range(0, 360, 60):
            R.leaf(u, 5.55, a, .11, .012, .082, False)
        R.wreath(u, 5.93, .15, .035)
    for u, k in ((1.45, 'n'), (8.15, 'p')):
        R.disc(u, 3.88, .52, .04); R.ring(u, 3.88, .46, .055, .10); R.sink(u, 3.88, .40, .0)
        R.stamp(*P[k], u, 3.54, .64, .10, side(-1) if k == 'n' else 0)
        R.swag(u - .62, u + .62, 4.68, .17)
    for k in (-1, 1):   # 口の両肩
        u = 4.8 + k * 1.62
        R.ring(u, 4.52, .15, .03, .05); R.disc(u, 4.52, .10, .05, .9)
        R.branch([(u - k * .16, 4.62), (u - k * .5, 4.72), (u - k * .85, 4.76)], 7, .13, .055, .045)
        R.branch([(u + k * .02, 4.34), (u + k * .12, 4.15), (u + k * .18, 3.92)], 6, .12, .05, .045)
    for q in ((.72, 5.2, -95, 1.0), (2.3, 3.3, 80, .8), (7.3, 5.36, -70, .9), (9.1, 2.4, 100, 1.2), (6.9, .8, 70, .9)):
        R.crack(*q)


def coffers(R):
    """門の天井の格間（ごうま）。まん中に花"""
    n, m = 9, 3
    for i in range(n):
        for j in range(m):
            u, v = (i + .5) * R.w / n, (j + .5) * R.h / m
            for q, d in ((.27, -.05), (.21, -.10), (.15, -.14)):
                z, U, V = R._win(u - q, u + q, v - q * .98, v + q * .98)
                z[(np.abs(U - u) < q) & (np.abs(V - v) < q)] = d
            for a in range(0, 360, 60):
                R.leaf(u, v, a + 30, .13, .10, .05)
            z, U, V = R._win(u - .2, u + .2, v - .2, v + .2)
            z[z > -.02] -= .12
            R.disc(u, v, .03, -.05)


def flutes(R, w=.10):
    """円柱のみぞ"""
    U = (np.arange(R.z.shape[1]) + .5) / R.k
    q = ((U / w) % 1 - .5) / .40
    R.z[:] = np.where(np.abs(q) < 1, -.24 * w * np.sqrt(np.clip(1 - q * q, 0, 1)), 0)[None]


def flutes_wide(R):
    """細い円柱の、太めのみぞ（焼いた絵でつぶれないように）"""
    flutes(R, .15)


def acanthus(R):
    """葉かざりの柱頭（1まわりの一部）。下に2段の葉、上にうずまき"""
    for i in range(-1, 9):
        for row, (v, L, h) in enumerate(((.22, .23, .05), (.02, .27, .07))):
            u = (i + (.5 if row == 0 else 0)) * .20
            for a in (28, 152, 50, 130, 70, 110, 90):
                R.leaf(u, v, a, L * (.62 + .38 * math.sin(math.radians(a)) ** 3), .085, h * (.8 + .2 * math.sin(math.radians(a))))
            R.disc(u, v + L * .96, .035, h * 1.25, .9)
        for k in (-1, 1):
            R.ring((i + .5) * .20 + k * .045, .455, .026, .014, .06); R.disc((i + .5) * .20 + k * .045, .455, .012, .06)


def lastra(R):
    """たおれていた石の板: 月桂の輪の中に王さま、両わきに歩兵"""
    P = chessmen(); w, h = R.w, R.h
    R.panel(.07, w - .07, .07, h - .07, -.03, .05, .02)
    R.stamp(*P['k'], w / 2, .27, .56, .10, 0, -.03)
    for k in (1, -1):
        R.branch([(w / 2 + k * .33 * math.sin(math.radians(q)), .53 - .37 * math.cos(math.radians(q))) for q in range(8, 160, 8)], 12, .15, .065, .035)
        R.stamp(*P['p'], w / 2 + k * .56, .16, .40, .08, 0, -.03)
    for q in ((.2, 1.0, -75, .7), (1.2, .05, 100, .5), (1.5, .6, 190, .35)):
        R.crack(*q, .03, .014)


def garlands(R):
    """神殿の軒の帯。花づなと牛…のかわりに、ボールとルーク"""
    P = chessmen()
    for i in range(6):
        u = .55 + i * 1.10
        R.swag(u - .42, u + .42, .33, .13, .045)
        if i % 2:
            R.stamp(*P['r'], u, .21, .20, .06)
        else:
            R.disc(u, .31, .075, .06, .9)


def mats(M):
    q = dict(stain=.42, stain_scale=.22, grain=.08, bump=.25)
    t = (2.76, 5.82, 8.78, 11.46)
    M['c_wall'] = ashlar('c_wall', '#EDCF9E', '#D6AE79', holes=.55, streak=.85, tops=t, moss=.35, tone=.15, scale=.5, **q)      # 外壁の石灰石
    M['c_trim'] = material('c_trim', '#F3DFB9', '#DFC094', .8, stain=.5, stain_scale=.35, grain=.08, bump=.25)                   # 柱・軒
    M['c_in'] = ashlar('c_in', '#DDB07F', '#C48F5E', bw=.55, bh=.24, joint=.014, tone=.17, holes=.35, streak=.6, tops=(2.8, 5.66, 8.9, 11.6), moss=.4, scale=.5, **q)  # 内側の輪（れんがまじり）
    M['c_brick'] = ashlar('c_brick', '#CD9D76', '#B17B56', bw=.50, bh=.19, joint=.016, tone=.20, dark=.80, streak=.7, tops=(4.25, 5.6), moss=.5, scale=.5, stain=.60, stain_scale=.30, grain=.08, bump=.3)
    M['c_core'] = material('c_core', '#C9A172', '#A67E52', 2.2, stain=.45, grain=.16, bump=.6, bump_scale=7)                      # くずれた断面
    M['c_dark'] = material('c_dark', '#7E5F46', '#644A35', .8, stain=.3, grain=.08)                                             # 廊下の奥
    M['c_black'] = material('c_black', '#47352A', '#392A22', .8, stain=.2, grain=.06)                                           # 奥の口の暗がり
    # 門は、金色の闘技場と見分けがつくように、白っぽい大理石にする
    g = dict(bw=1.25, bh=.55, joint=.014, tone=.07, dark=.72, streak=.8, tops=(3.05, 4.85, 6.30), moss=.4, scale=.6, stain=.40, stain_scale=.3, grain=.05, bump=.15)
    M['g_side'] = ashlar('g_side', '#F1E7D6', '#DFCDB2', **g)
    M['g_wall'] = carved(ashlar('g_wall', '#F1E7D6', '#DFCDB2', **g), gate_front, 9.6, 6.6)
    M['g_trim'] = material('g_trim', '#F6EEDF', '#E6D7BE', .9, stain=.5, stain_scale=.5, grain=.05, bump=.15)
    M['g_vault'] = carved(material('g_vault', '#EFE2CC', '#DCC9AA', .8, stain=.35, grain=.05), coffers, 5.97, 2.0, flat=True)
    M['g_shaft'] = carved(material('g_shaft', '#EBCB9B', '#D9AE78', 1.6, stretch=(1, 1, .5), stain=.4, grain=.06), flutes_wide, .9, .1, crop=(.3, .6))   # 蜂蜜色の大理石
    M['t_shaft'] = carved(material('t_shaft', '#F1E3CB', '#DCC5A0', .9, stain=.5, stain_scale=.5, grain=.07), flutes, .9, .1, crop=(.3, .6))
    M['t_cap'] = carved(material('t_cap', '#F4E8D2', '#E2CFAE', 1.2, stain=.4, stain_scale=.6, grain=.05), acanthus, 1.4, .5, crop=(.4, .8))
    M['c_st'] = material('c_st', '#EEDFC3', '#D6C09A', 1.1, stain=.50, stain_scale=.45, grain=.09, bump=.35, bump_scale=9)      # 転がっている石
    M['c_st_d'] = material('c_st_d', '#D3BE9B', '#B39C79', 1.2, stain=.50, stain_scale=.45, grain=.10, bump=.40, bump_scale=9)
    M['c_mar'] = material('c_mar', '#F7F1E6', '#E6DAC5', 1.6, stain=.35, grain=.04)
    M['c_old'] = material('c_old', '#EFE2CA', '#CBB491', 1.5, stain=.75, stain_scale=.9, grain=.12, bump=.5, bump_scale=7)      # 土から出てきた像
    for n in ('c_wall', 'c_trim', 'c_in', 'g_wall', 'g_side', 'g_trim', 'c_st', 'c_st_d', 'c_mar', 'c_old'):
        crevice(M[n], .55 if n in ('c_wall', 'c_trim', 'c_in') else .38, k=.85 if n[0] == 'c' else .6)
        worn(M[n], .045 if n in ('c_wall', 'c_trim', 'c_in') else .032, .30 if n[0] == 'g' else .45); handy(M[n])
    M['c_rel'] = carved(material('c_rel', '#EFE0C4', '#D8C29C', 1.1, stain=.45, stain_scale=.6, grain=.08), lastra, 1.55, 1.05)
    M['t_band'] = carved(material('t_band', '#F1E3CB', '#DEC8A4', .9, stain=.5, stain_scale=.5, grain=.07), garlands, 6.6, .5)
    return M


# ---------------------------------------------------------------- 闘技場
#         床    口の下  起拱   半径  軒の下  軒の上
STOREY = ((.28, .28, 1.86, .70, 2.76, 3.30),
          (3.30, 3.60, 4.86, .68, 5.82, 6.34),
          (6.34, 6.64, 7.86, .66, 8.78, 9.28))
INNER = ((0, 0, 1.78, .68, 2.80, 3.20),
         (3.20, 3.46, 4.70, .64, 5.66, 6.02))
ATTIC, TOP = 9.28, 12.0
DEP = (.90, .66, .56)   # 口の奥行き。上の階ほど、下からは奥が見えない
RAD = (.25, .23, .215)
WEST, EAST = -10, 11    # 作る間口の範囲（西は外壁、東は内側の輪）
END = (LAST + 3, LAST + 2, LAST + 1, LAST)   # 各階で、まるごと残っているいちばん東の間口


def entabl(h, fr, u0, u1, z0, z1, M, caps='', cut=1.0, mat='c_trim'):
    """軒の帯。cut<1 は、欠けて引っこんだ所"""
    H = z1 - z0
    c = lambda d: d if d < .24 else .23 + (d - .23) * cut  # noqa: E731
    h.run(fr, u0, u1, [(0, z0), (c(.28), z0), (c(.28), z0 + .34 * H), (c(.23), z0 + .39 * H), (c(.23), z0 + .62 * H), (c(.47), z0 + .83 * H), (c(.47), z1), (0, z1 + .02)], M[mat], caps=caps)


def pillar(h, fr, u, z0, z1, r, M, order=0, seg=6, low=False):
    """半円の柱と、その台・柱頭。low は、遠くてかすめるようにしか見えない所"""
    T = M['c_trim']
    if low:
        z = z0 + .30 * (order > 0)
        h.box(fr, u - r * 1.45, u + r * 1.45, z0, z + .13, 0, r * 1.5, T); h.box(fr, u - r * 1.35, u + r * 1.35, z1 - .10, z1, 0, r * 1.5, T, skip='bt')
        return h.shaft(fr, u, .05, [(r * 1.25, z + .13), (r, z + .32), (r * .88, z1 - .34), (r * 1.22, z1 - .10)], T, seg)
    if order:  # 2階から上は、腰の高さの台にのる。角の丸みは遠くて見えないので、1階だけにつける
        h.box(fr, u - r * 1.55, u + r * 1.55, z0, z0 + .30, 0, r * 1.62, T)
        z0 += .30
    b, t = z0 + .13, z1 - .10
    h.box(fr, u - r * 1.36, u + r * 1.36, z0, b, 0, r * 1.45, T, c=0 if order else .02)
    if order < 2:
        pr = [(r * 1.27, b), (r * 1.27, b + .07), (r * 1.02, b + .13), (r, b + .22), (r * .88, t - .24), (r * .97, t - .20), (r * .90, t - .16), (r * 1.22, t)]
    else:
        pr = [(r * 1.27, b), (r * 1.27, b + .06), (r * 1.02, b + .12), (r, b + .20), (r * .88, t - .36), (r * 1.02, t - .33), (r * 1.05, t - .16), (r * 1.34, t)]
    h.shaft(fr, u, .05, pr, T, seg)
    h.box(fr, u - r * 1.38, u + r * 1.38, t, z1, 0, r * 1.52, T, c=0 if order else .015, skip='t')


def arcade(h, fr, row, M, seg=10, wall='c_wall', trim_='c_trim', dep=.9, ba=.15, bd=.05, impost=True):
    """アーチのある1間分の壁（柱と軒は別）"""
    z0, zi, zs, r, zt, _ = row
    R, W, e = r + ba, M[wall], fr.e
    front(h, fr, -e, e, z0, zt + .035, 0, R, zs, W, seg, rows=2 if impost else 1)   # 軒の裏へ少し入れて、境目から空がもれないようにする
    # ふち石は口のすぐ外なので、起拱より下は壁の表をのばして口のきわまで埋める
    for a, b in ((-R, -r), (r, R)):
        h.quad(fr, a, b, z0, zs, 0, W)
    voussoir(h, fr, arc(R, zs, seg), arc(r, zs, seg), bd, dep, M[trim_])
    jambs(h, fr, 0, r, zi, zs, 0, -dep, W)
    if impost:   # 丸みの始まる高さの帯
        for u0, u1, s in ((-R - .03, -r + .045, 'l'), (r - .045, R + .03, 'r')):
            h.box(fr, u0, u1, zs - .13, zs + .005, -.30, .085, M[trim_], skip=s)
    if zi > z0:
        h.quad(fr, -r, r, z0, zi, 0, W); h.flatz(fr, -r, r, zi, 0, -dep, W)


def torn(h, fr, row, M, r, top, sweep=70, wall='c_wall', trim_='c_trim', dep=.9, ba=.15, bd=.05, flip=False):
    """こわれたアーチ。左の壁から、アーチの sweep 度までが残り、その先は石の段になってくずれている。flip=True は左右逆"""
    z0, zi, zs, rr, zt, _ = row
    e, W = fr.e, M[wall]
    g = Mirror(fr) if flip else fr
    a, b = arc(rr + ba, zs, 6, 0, sweep), arc(rr, zs, 6, 0, sweep)
    line = [(-e, z0), (-rr, z0), (-rr, zs)] + b[1:] + crumble((b[-1][0] + .02, b[-1][1] + .16), (-e, top), r)
    m = len(line)
    h.slab(g, line, 0, -dep, W, M['c_core'], range(8, m - 1), face=False)
    h.tile(g, -e, -rr, z0, zs, 0, W, 1, 4)   # 表は、口のわきと、丸みから上とに分ける
    up = [(-e, zs), (-rr - ba, zs)] + a[1:] + line[2 + len(b) - 1:]   # ふち石の外の線にそわせ、終わりだけ内の線まで
    h.add(g, [(u, z, 0) for u, z in up], [tuple(range(len(up)))], W)
    h.add(g, [(-rr, z0, 0), (-rr, z0, -dep), (-rr, zs, -dep), (-rr, zs, 0)], [(0, 1, 2, 3)], W)
    voussoir(h, g, a, b, bd, dep, M[trim_])
    h.add(g, [(*a[-1], 0), (*a[-1], bd), (*b[-1], bd), (*b[-1], -dep), (*a[-1], -dep)], [(0, 1, 2, 3, 4)], M['c_core'])
    h.box(g, -rr - ba - .03, -rr + .045, zs - .13, zs + .005, -.30, .085, M[trim_], skip='l')


def attic(h, fr, k, M):
    """最上階。小さな窓・日よけの柱を受けた石"""
    e, W, T = fr.e, M['c_wall'], M['c_trim']
    z0, z1 = ATTIC, TOP - .54
    if k % 2 == 0:
        a, b, c, d = -.25, .25, z0 + .85, z0 + 1.48
        P = [(-e, z0), (a, z0), (b, z0), (e, z0), (-e, c), (a, c), (b, c), (e, c), (-e, d), (a, d), (b, d), (e, d), (-e, z1), (a, z1), (b, z1), (e, z1)]
        h.add(fr, [(*p, 0) for p in P], [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (4, 5, 9, 8), (6, 7, 11, 10), (8, 9, 13, 12), (9, 10, 14, 13), (10, 11, 15, 14)], W)
        for p, q in (((a, c), (b, c)), ((b, c), (b, d)), ((b, d), (a, d)), ((a, d), (a, c))):
            h.add(fr, [(*p, 0), (*p, -.5), (*q, -.5), (*q, 0)], [(3, 2, 1, 0)], W)
    else:
        h.quad(fr, -e, e, z0, z1, 0, W)
        h.box(fr, -.32, .32, z0 + .75, z0 + 1.40, 0, .05, T, c=.03, skip='')
    for u in (-.62, 0, .62):
        h.box(fr, u - .085, u + .085, z0 + 1.72, z0 + 1.93, 0, .20, T, skip='t')


def pilaster(h, fr, u, z0, z1, M, w=.20, d=.10, mat='c_trim'):
    T = M[mat]; c = .02 if z0 < 3 else 0
    h.box(fr, u - w * 1.35, u + w * 1.35, z0, z0 + .26, 0, d * 1.6, T, c=c)
    h.box(fr, u - w, u + w, z0 + .26, z1 - .22, 0, d, T, skip='bt')
    h.box(fr, u - w * 1.3, u + w * 1.3, z1 - .22, z1, 0, d * 1.8, T, c=c, skip='t')


# 内側の輪の2階の残り方: f=残る l=左だけ r=右だけ -=ない。くずれた所から、奥の日なたの壁が見える
SKYLINE = {1: 'f', 2: 'f', 3: 'f', 4: 'f', 5: 'f', 6: 'l', 7: '-', 8: 'r', 9: 'f', 10: 'f', 11: 'l'}


def colosseo(M, F, C):
    r = np.random.default_rng(5)
    D, B = M['c_dark'], M['c_black']
    # ---- 左: 外壁。右へ行くほど、1階ずつくずれる
    for k in range(WEST, END[0] + 2):
        fr = Frame(bay(k)); e = fr.e
        side = k < -6   # 西の横腹は、かすめるようにしか見えない
        for j in range(3):
            if k > END[j] + 1:
                continue
            h = Heap()
            row = STOREY[j]
            z0, _, _, rr, zt, zc = row
            if k <= END[j]:
                arcade(h, fr, row, M, 6 if side else (10, 10, 8)[j], dep=DEP[j], impost=not side)
                last = 'r' if k == END[j] else ''
                if r.uniform() < .28 and not side:   # 軒の欠け
                    u, cut = float(r.uniform(-.7, .4)), float(r.uniform(.1, .6))
                    entabl(h, fr, -e, u, zt, zc, M, 'r'); entabl(h, fr, u, u + .5, zt, zc, M, cut=cut); entabl(h, fr, u + .5, e, zt, zc, M, 'l' + last)
                else:
                    entabl(h, fr, -e, e, zt, zc, M, last)
            else:
                torn(h, fr, row, M, r, zt - (.1, .0, .2)[j], (40, 78, 58)[j], dep=DEP[j])
            pillar(h, fr, -e, z0, zt, RAD[j], M, j, 4 if side else 6 - (j > 0), side)
            h.done('colosseo%d' % j)
            # 奥: 廊下の壁と、暗い口。いちばん下の正面口（k=0）だけは、砂場まで抜けている
            if j < 2 and k <= END[j]:
                h = Heap(); d, z1, c = (-2.2, -1.7)[j], zt - .1, .55
                if (k, j) != (0, 0):
                    h.tile(fr, -e, e, 0 if j == 0 else z0, z1, d, D, *((5, 3) if k > -6 else (3, 2)))
                    h.add(fr, [(-c, z0, d + .02), (c, z0, d + .02)] + [(u, z, d + .02) for u, z in reversed(arc(c, z0 + 1.5, 6))], [tuple(range(9))], B)
                h.done('roof_dark', wob=0)
            if j < 2 and k == END[j]:   # 廊下の切り口。丸天井の断面が見える
                h = Heap(); q = (-IN - DEP[j]) / 2; zs = zc - .30 - q; c = (IN - DEP[j]) / 2
                h.add(fr, [(e, zs + q * math.sin(math.pi * i / 8), c + q * math.cos(math.pi * i / 8)) for i in range(9)] + [(e, zc, IN), (e, zc, -DEP[j])], [tuple(range(11))], M['c_core'])
                h.done('roof_cut')
        if k <= END[3] + 1:
            h = Heap(); z0, z1 = ATTIC, TOP - .54
            if k <= END[3]:
                attic(h, fr, k, M); entabl(h, fr, -e, e, z1, TOP, M, 'r' if k == END[3] else '')
            else:
                line = [(-e, z0), (.25, z0)] + crumble((.22, z0 + .3), (-e, z1 + .2), r)
                h.slab(fr, line, 0, -.8, M['c_wall'], M['c_core'], range(1, len(line) - 1))
            pilaster(h, fr, -e, z0, z1, M)
            h.done('colosseo3')
    # ---- 右: 内側の輪
    for k in range(END[0] - 1, EAST + 1):
        fr = Frame(bay(k), IN); e = fr.e
        for j in range(2):
            h = Heap(); row, st = INNER[j], SKYLINE[k] if j else 'f'
            z0, _, _, rr, zt, zc = row
            if st == '-':
                continue
            if st == 'f':
                arcade(h, fr, row, M, (10, 8)[j], 'c_in', 'c_trim', .62, .13, .035)
                entabl(h, fr, -e, e, zt, zc, M, 'lr', .25)
            else:
                torn(h, fr, row, M, r, zc - .2, 62, 'c_in', 'c_trim', .62, .13, .035, flip=st == 'r')
            if st != 'r':
                pilaster(h, fr, -e, z0, zt, M, .19, .08)
            if j and SKYLINE.get(k + 1, '-') == '-':   # 右どなりの間が無い時だけ。あれば、となりの左の柱と重なる
                pilaster(h, fr, e, z0, zt, M, .19, .08)
            h.done('ring%d' % j)
            if j == 0:
                h = Heap(); h.tile(fr, -e * 1.1, e * 1.1, 0, zt, -1.7, D, *((6, 3) if k < 4 else (4, 2)))
                h.add(fr, [(-.5, 0, -1.68), (.5, 0, -1.68)] + [(u, z, -1.68) for u, z in reversed(arc(.5, 1.6, 6))], [tuple(range(9))], B); h.done('roof_dark', wob=0)
    # ---- 右の前: 外壁の柱の、根もとだけの残り。もとの壁の線が、だ円に沿って点々と続く
    for k, a, b, c in ((3, .75, 1.75, 1.15), (4, .50, .95, .62), (5, 1.45, .70, 1.0), (6, .40, .62, .5), (7, .95, 1.30, .9), (8, .55, .30, .4)):
        fr = Frame(bay(k) + BW / 2); h = Heap(); W = M['c_wall']; w = .50
        L = [(-w, 0), (w, 0)] + crumble((w - .02, min(a, b)), (-w, max(a, b)), r, .33)
        g = Mirror(fr) if b < a else fr
        h.slab(g, L, 0, -.85, W, M['c_core'], range(2, len(L) - 1))
        for q, z in ((-w, max(a, b)), (w, min(a, b))):
            h.add(g, [(q, 0, 0), (q, 0, -.85), (q, z, -.85), (q, z, 0)], [(3, 2, 1, 0) if q < 0 else (0, 1, 2, 3)], W)
        h.box(fr, -.35, .35, 0, .13, 0, .38, M['c_trim'], c=.02)
        h.shaft(fr, 0, .05, [(.32, .13), (.32, .20), (.255, .26), (.25, .36), (.243, c), (.13, c + .07), (0, c + .02)], M['c_trim'], 6)
        h.done('stump')
    # ---- 内側の輪の上に残った、3階のかけら
    row = (6.0, 6.28, 7.42, .62, 8.30, 8.62)
    for k, st in ((3, 'r'), (4, 'f'), (5, 'l')):
        fr = Frame(bay(k), IN); e = fr.e; h = Heap()
        if st == 'f':
            arcade(h, fr, row, M, 8, 'c_in', 'c_trim', .55, .13, .035); entabl(h, fr, -e, e, 8.30, 8.62, M, 'lr', .25)
        else:
            torn(h, fr, row, M, r, 8.45, 58 if k == 5 else 44, 'c_in', 'c_trim', .55, .13, .035, flip=st == 'r')
        if st != 'r':
            pilaster(h, fr, -e, 6.0, 8.30, M, .18, .08)
        h.done('frammento')
    # ---- 石段
    prof = [(.98, 0), (.98, .12), (.95, .14), (.54, .14), (.54, .26), (.51, .28), (-.02, .28)]
    for k in range(-8, END[0] + 1):
        h = Heap(); fr = Frame(bay(k)); h.run(fr, -fr.e, fr.e, prof, M['c_st_d'], caps='r' if k == END[0] else ''); h.done('krepis')
    h = Heap(); fr = Frame(bay(END[0] + 1)); e = fr.e
    h.run(fr, -e, -.30, prof[:3] + [(-.9, .14)], M['c_st_d'], caps='r'); h.run(fr, -.27, .62, [(.92, 0), (.92, .10), (.89, .12), (-.9, .12)], M['c_st_d'], caps='lr')
    h.run(fr, .66, 1.9, [(.80, 0), (.80, .11), (.77, .13), (-.9, .13)], M['c_st_d'], caps='lr'); h.done('krepis')
    passage(M); doors(M); inside(M)


def passage(M):
    """正面口の奥。暗い通路の先に、日なたの砂場が見える（門の口から、ここまで一直線）"""
    fr, h = Frame(bay(0)), Heap(); D = M['c_dark']; e = fr.e
    for a, b in ((-e, -.62), (.62, e)):
        h.tile(fr, a, b, 0, 2.66, -2.2, D, 2, 3)
    front(h, fr, -.62, .62, 1.72, 2.66, 0, .62, 1.72, D, 8, -2.2)
    jambs(h, fr, 0, .62, 0, 1.72, -2.2, -5.6, D)
    q = arc(.62, 1.72, 8)
    h.add(fr, [(u, z, d) for d in (-2.2, -5.6) for u, z in q], [(i + 9, i + 10, i + 1, i) for i in range(8)], D)
    h.done('roof_dark', wob=0)
    n = 9   # 口ごしに見える所だけが残るよう、板に分けておく
    P = [(20 + 13 * i / n, 38 + 9 * j / n, .02) for j in range(n + 1) for i in range(n + 1)]
    mesh('roof_sand', P, [(k, k + 1, k + n + 2, k + n + 1) for j in range(n) for i in range(n) for k in (j * (n + 1) + i,)], M['sand'], G)
    h = Heap(); f = Flat(23.5, 46.2)
    h.quad(f, 0, 6.5, 0, 3.4, 0, M['c_in'])
    for u in (1.0, 2.8, 4.6):
        h.add(f, [(u - .4, 0, .02), (u + .4, 0, .02)] + [(u + a, z, .02) for a, z in reversed(arc(.4, 1.1, 6))], [tuple(range(9))], M['c_black'])
    h.done('roof_podium')


def doors(M):
    """入れそうに見える口: 鉄の格子、木のさく、木の扉"""
    h = Heap(); fr = Frame(bay(-1)); r = .70
    for i in range(9):
        u = -r + .07 + i * (2 * r - .14) / 8
        h.quad(fr, u - .016, u + .016, .28, 1.86 + math.sqrt(max(r * r - u * u, 0)), -.42, M['iron'])
    for z in (.42, 1.30, 1.86):
        h.quad(fr, -r, r, z - .025, z + .025, -.41, M['iron'])
    h.done('grata', wob=0)
    h = Heap(); fr = Frame(bay(2))
    for i in range(6):
        h.quad(fr, -.68 + i * .23, -.48 + i * .23, .30, 1.16 + .05 * (i % 2), -.30, M['wood'])
    for z in (.45, .92):
        h.box(fr, -.70, .70, z, z + .13, -.30, -.25, M['wood_d'], skip='lr')
    h.done('steccato')
    h = Heap(); fr = Frame(bay(-3))
    for s in (-1, 1):
        h.quad(fr, *sorted((s * .02, s * .69)), .28, 1.86, -.55, M['door2'])
        for z in (.40, 1.14):
            h.box(fr, *sorted((s * .10, s * .60)), z, z + .58, -.55, -.52, M['door2'], c=.02)
    h.add(fr, [(-.7, 1.86, -.55), (.7, 1.86, -.55)] + [(u, z, -.55) for u, z in reversed(arc(.7, 1.86, 8))], [tuple(range(11))], M['wood_d'])
    h.done('porta')


def inside(M):
    """くずれた所から見える、向こう側の壁と客席の段（実物より近くに小さく作ってある）"""
    T, W, B = M['c_trim'], M['c_in'], M['c_core']
    r = np.random.default_rng(14); e = Far.e
    for i, kind in zip(range(-3, 9), 'aaaaaaaatsx-'):    # a=最上階まで t=最上階がくずれかけ s=3階まで x=3階もくずれかけ
        fr = Far(i); h = Heap()
        h.run(fr, -e, e, [(5.6, 3.0), (5.6, 4.0), (3.0, 4.9), (3.0, 5.5), (0, 6.2)], M['c_st_d'], caps='r' if kind == '-' else '')
        if kind in 'ats':
            front(h, fr, -e, e, 5.9, 8.935, 0, .66, 7.86, W, 6)
            q = arc(.66, 7.86, 6)
            h.add(fr, [(u, z, d) for d in (0, -.6) for u, z in q], [(k + 7, k + 8, k + 1, k) for k in range(6)], W); jambs(h, fr, 0, .66, 6.5, 7.86, 0, -.6, W)
            h.run(fr, -e, e, [(0, 8.9), (.20, 9.0), (.20, 9.28), (0, 9.30)], T, caps='r' if kind == 's' else '')
        if kind == 'a':
            a, c, d = .28, 10.1, 10.75
            h.quad(fr, -e, -a, 9.28, 11.6, 0, W); h.quad(fr, a, e, 9.28, 11.6, 0, W); h.quad(fr, -a, a, 9.28, c, 0, W); h.quad(fr, -a, a, d, 11.6, 0, W)
            h.run(fr, -e, e, [(0, 11.6), (.24, 11.75), (.24, 12.0)], T)
        if kind == 't':
            L = [(-e, 9.28), (.5, 9.28)] + crumble((.45, 9.6), (-e, 11.9), r, .5)
        if kind == 'x':
            L = [(-e, 6.0), (.7, 6.0)] + crumble((.6, 6.3), (-e, 9.0), r, .5)
        if kind in 'tx':
            h.slab(fr, L, 0, -.7, W, B, range(1, len(L) - 1))
        h.done('roof_far')


# ---------------------------------------------------------------- 凱旋門
def gate(M, F, C):
    """路地と広場のあいだの門。形は kit.arch_gate と同じで、K 倍に大きい（まん中の口の幅 5.3m）。南の面だけを、こまかく作る"""
    K, piv, was = 1.4, Vector((26.3, 9.6, 0)), set(bpy.data.objects)
    big = lambda p: tuple(piv + (Vector(p) - piv) * K)  # noqa: E731
    x0, y0, w, H, r, zs, c = 21.5, 9.6, 9.6, 6.6, 1.9, 2.9, 4.8
    fr = Flat(x0, y0, s=0.0)
    W, S, T = M['g_wall'], M['g_side'], M['g_trim']
    h = Heap()
    front(h, fr, 2.55, 7.05, 0, 5.24, c, 2.22, zs, W, 24)
    for a, b in ((c - 2.22, c - r), (c + r, c + 2.22)):
        h.quad(fr, a, b, 0, zs, 0, W)
    for a, b, q in ((0, 2.55, 1.45), (7.05, w, 8.15)):
        front(h, fr, a, b, 0, 5.24, q, .75, 2.35, W, 10)
    h.quad(fr, 0, w, 5.24, 6.3, 0, W)
    h.done('roof_gate')
    # まん中の口: 内がわの壁、格間の天井、ふち石
    h = Heap()
    jambs(h, fr, c, r, 0, zs, 0, -2.0, S)
    n = 24; q = arc(r, zs, n)
    h.add(fr, [(c + u, z, d) for d in (0, -2.0) for u, z in q], [(i + n + 1, i + n + 2, i + 1, i) for i in range(n)], M['g_vault'], [(5.97 * i / n, v) for v in (0, 2.0) for i in range(n + 1)])
    h.done('roof_arch')
    h = Heap()
    for r0, r1, d0, d1 in ((1.90, 2.06, .06, .06), (2.06, 2.22, .06, .10)):
        a, b = arc(r1, zs, n), arc(r0, zs, n)
        P = [(c + p[0], p[1], d) for o, i in zip(a, b) for p, d in ((o, 0 if r1 > 2.1 else d1), (o, d1), (i, d1), (i, d0 if r0 > 2 else -.02))]
        h.add(fr, P, [f for i in range(n) for k in (4 * i,) for f in ((k, k + 1, k + 5, k + 4), (k + 1, k + 2, k + 6, k + 5), (k + 2, k + 3, k + 7, k + 6))], T)
    for k in (-1, 1):   # 起拱の帯（口の中まで回りこむ）
        u0, u1 = (.66 + 1.62, c - r + .07) if k < 0 else (c + r - .07, w - 2.28)
        h.box(fr, u0, u1, zs - .24, zs - .05, -2.0, .12, T, c=.02, skip=''); h.box(fr, u0 + .02 * k, u1 + .02 * k, zs - .05, zs + .01, -2.0, .15, T, skip='')
    h.add(fr, [(c - .17, 4.62, .20), (c + .17, 4.62, .20), (c + .25, 5.00, .30), (c - .25, 5.00, .30), (c - .17, 4.62, 0), (c + .17, 4.62, 0), (c + .25, 5.0, 0), (c - .25, 5.0, 0)], [(0, 1, 2, 3), (4, 5, 1, 0), (1, 5, 6, 2), (4, 0, 3, 7)], T)
    h.done('roof_ring')
    # 両わきのくぼみと、駒の像
    for q, kind in ((1.45, 'b'), (8.15, 'q')):
        h = Heap(); n = arc(.75, 2.35, 10)
        h.quad(fr, q - .75, q + .75, 0, 2.35, -.55, S); h.add(fr, [(q + u, z, -.55) for u, z in reversed(n)], [tuple(range(11))], S)
        jambs(h, fr, q, .75, 0, 2.35, 0, -.55, S)
        h.add(fr, [(q + u, z, d) for d in (0, -.55) for u, z in n], [(i + 11, i + 12, i + 1, i) for i in range(10)], S)
        voussoir(h, fr, arc(.88, 2.35, 10), arc(.75, 2.35, 10), .05, .0, T, q)
        for k in (-1, 1):
            h.box(fr, q + k * .80 - .11, q + k * .80 + .11, 2.20, 2.35, 0, .08, T, skip='')
        h.box(fr, q - .46, q + .46, 0, .62, -.55, -.02, T, c=.03); h.box(fr, q - .52, q + .52, .62, .72, -.55, .03, T, c=.03, skip='')
        h.done('roof_nicchia')
        kit.piece(kind, (*fr.p(q, 0, -.27)[:2], .72), 1.72, M, G, 'c_mar', tris=280).name = 'roof_statua'
    # 円柱4本。台・みぞのある柱・葉かざりの柱頭・折れ出た軒・その上の歩兵
    mold = lambda o: [(o, 4.85), (.08 + o, 4.85), (.08 + o, 4.97), (.05 + o, 5.0), (.05 + o, 5.08), (.20 + o, 5.17), (.22 + o, 5.24), (-.02, 5.27)]  # noqa: E731
    h = Heap()
    h.run(fr, -.02, w + .02, mold(0), T, caps='lr')
    for a, b in ((-.08, .70), (2.20, 2.90), (6.70, 7.40), (8.90, w + .08)):
        h.run(fr, a, b, [(0, 0), (.07, 0), (.07, .34), (.03, .42), (0, .42)], T, caps='lr')
    h.done('roof_cornice')
    for u in (.35, 2.55, 7.05, 9.25):
        h = Heap(); d = .29
        h.box(fr, u - .27, u + .27, 0, .56, 0, .56, T, c=.03); h.box(fr, u - .31, u + .31, .56, .66, 0, .60, T, c=.03, skip='')
        h.shaft(fr, u, d, [(.24, .66), (.24, .72), (.195, .77), (.215, .82), (.178, .87)], T, 7)
        h.shaft(fr, u, d, [(.172, .86), (.176, 2.0), (.150, 4.32)], M['g_shaft'], 10, uv=(.19, 0, 1))
        h.shaft(fr, u, d, [(.158, 4.32), (.175, 4.50), (.235, 4.78)], M['t_cap'], 8, uv=(.2546, 4.32, 1.087))
        h.box(fr, u - .25, u + .25, 4.78, 4.86, 0, d + .25, T, c=.02, skip='')
        h.run(fr, u - .25, u + .25, [(a + (.44 if a > .0 else 0), z) for a, z in mold(0)], T, caps='lr')
        h.flatz(fr, u - .25, u + .25, 5.245, .66, 0, T)
        h.box(fr, u - .20, u + .20, 5.24, 6.32, 0, .10, T, c=.02, skip='bt')
        h.shaft(fr, u, .34, [(.215, 5.25), (.215, 5.32), (.14, 5.40), (.085, 5.62), (.085, 5.78), (.15, 5.83), (.10, 5.87)], M['c_mar'], 6)
        h.shaft(fr, u, .34, [(.10, 5.87), (.17, 5.97), (.155, 6.11), (.0, 6.20)], M['c_mar'], 7)
        h.done('roof_colonna')
    # てっぺん
    top = [(0, 6.30), (.10, 6.30), (.12, 6.38), (.26, 6.48), (.30, 6.60), (0, 6.64)]
    h = Heap()
    for a, b, k in ((-.05, .85, 1.0), (.85, 1.35, .35), (1.35, 7.7, 1.0), (7.7, 8.05, .5), (8.05, w + .05, 1.0)):   # ところどころ欠けている
        h.run(fr, a, b, [(d * k, z) for d, z in top], T, caps='lr')
    h.quad(fr, 0, w, 6.60, 6.62, 0, T); h.flatz(fr, 0, w, 6.62, 0, -2, T)
    h.box(fr, c - .85, c + .85, 6.62, 6.92, -1.5, -.25, T, c=.03); h.box(fr, 1.75, 2.75, 6.62, 6.82, -1.4, -.35, T, c=.03); h.box(fr, 6.85, 7.85, 6.62, 6.82, -1.4, -.35, T, c=.03)
    h.done('roof_top')
    for x, yaw in ((x0, -math.pi / 2), (x0 + w, math.pi / 2)):   # 両わき。遠くからしか見えないので、別の形にして絵を粗くする
        h = Heap(); h.quad(Flat(x, y0, yaw, s=2.0), *((-2.0, 0) if yaw < 0 else (0, 2.0)), 0, H, 0, S); h.done('roof_fianco')
    for kind, u, z, k, yaw in (('k', c, 6.90, 1.75, 0), ('n', 2.25, 6.80, 1.35, -1.15), ('n', 7.35, 6.80, 1.35, 1.15)):
        o = kit.piece(kind, (*fr.p(u, 0, -.85)[:2], z), k, M, G, 'bronze', yaw, tris=300); o.name = 'roof_statua'
    for o in set(bpy.data.objects) - was:
        o.matrix_world = Matrix.Translation(piv) @ Matrix.Scale(K, 4) @ Matrix.Translation(-piv) @ o.matrix_world
    for s in (-1, 1):
        rome.cbox((26.3 + s * 1.9 * K, 8.8), (26.3 + s * 4.9 * K, 12.9))
    # 東の柱にからんだつた
    q = np.random.default_rng(8)
    for i in range(34):
        t = q.uniform() ** .8
        u, z = w - .05 - q.uniform(0, .95) * (1 - .55 * t), .25 + 4.9 * t
        F.card(big(fr.p(u, z, .10 + .10 * q.uniform())), (q.normal(.2, .3), -1, .25), q.uniform(.56, .80), ('vine_a', 'vine_b')[i % 2], ref=big(fr.p(u, z, -.5)), sway=.15, tint=(.92, .98, .86))
    F.bush((*big(fr.p(9.5, 0, .75))[:2], .22), (.52, .42, .40), ['bush_a', 'vine_a'], 9, .48)


# ---------------------------------------------------------------- 遺跡の野原と、門へつづく道
def stone(h, x, y, w, d, z, M, r, mat='c_st', yaw=None, c=.03, jit=.03, at=0.0):
    """低い切り石。幅 w（東西）・奥行き d・高さ z"""
    h.box(Flat(x, y, float(r.uniform(-.25, .25)) if yaw is None else yaw, at), -w / 2, w / 2, 0, z, -d / 2, d / 2, M[mat], c, jit=(r, jit))


def chunk(h, x, y, w, d, z, M, r, mat='c_st', yaw=None, at=-.02, n=7):
    """欠けた石のかたまり。角のとれた不ぞろいの多角形で、上の面はかたむく"""
    yaw = float(r.uniform(-3, 3)) if yaw is None else yaw
    A = [2 * math.pi * (i + float(r.uniform(-.26, .26))) / n for i in range(n)]
    B = [(abs(math.cos(a)) ** 3 + abs(math.sin(a)) ** 3) ** (-1 / 3) * float(r.uniform(.86, 1.06)) * .5 for a in A]   # かどの丸い四角
    t = float(r.uniform(-.22, .22)), float(r.uniform(-.22, .10))
    P = []
    for k, f, j in ((0, 1.0, 0), (1, .97, .05), (2, .80, .02)):
        for a, b in zip(A, B):
            u, v = math.cos(a) * b * w * f, math.sin(a) * b * d * f
            P.append((u, (0, z * .74, z)[k] + (k > 0) * (u * t[0] + v * t[1]) + float(r.uniform(-j, j)) * z, v))
    F = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(2) for i in range(n)] + [tuple(range(2 * n, 3 * n))]
    # Flat の d は手前向きなので、上から見て左まわりにするには面を裏返す
    h.add(Flat(x, y, yaw, at), P, [q[::-1] for q in F], M[mat])


def footing(h, P, M, r, t=.38, lo=.10, hi=.28, mat='c_brick', gap=.12):
    """家の土台のあと。折れ線 P にそって、高さのちがう石が並ぶ"""
    for (x0, y0), (x1, y1) in zip(P[:-1], P[1:]):
        L, a = math.hypot(x1 - x0, y1 - y0), math.atan2(y1 - y0, x1 - x0); u = 0.0
        if math.cos(a) < -.01 or abs(a + math.pi / 2) < .01:   # 手前（南か東）が表になる向きにそろえる
            x0, y0, a = x1, y1, a + math.pi
        while u < L - .2:
            w = min(float(r.uniform(.8, 1.7)), L - u)
            if r.uniform() > gap:
                h.box(Flat(x0, y0, a, -.02), u, u + w - .01, 0, float(r.uniform(lo, hi)), -t / 2, t / 2, M[mat], .02, jit=(r, .02))
            u += w


def base(h, x, y, r0, M, z=0.0, H=.28, mat='c_st'):
    """柱の根もとだけの残り。低い台と、折れた口"""
    f = Flat(x, y, 0, z)
    h.box(f, -r0 * 1.45, r0 * 1.45, 0, .10, -r0 * 1.45, r0 * 1.45, M[mat], .02)
    h.shaft(f, 0, 0, [(r0 * 1.32, .10), (r0 * 1.30, .16), (r0 * 1.02, .20), (r0 * .97, H), (0, H - .02)], M[mat], 6, 125)


def forum(M, F, C):
    r = np.random.default_rng(12)
    # 道のふち石と、両わきの柱の並び（低いので、カメラのじゃまにならない）
    h = Heap()
    for x, s in ((23.60, -1), (29.00, 1)):
        y = 7.25
        while y < 19.0:
            L = float(r.uniform(.7, 1.3))
            if not 8.7 < y + L * .5 < 13.0 and r.uniform() > .10:
                h.box(Flat(x, y, math.pi / 2), 0, L - .015, 0, float(r.uniform(.09, .15)), -.13, .13, M['c_st_d'], .025, jit=(r, .012))
            y += L
    h.done('roof_cordolo')
    for i, y in enumerate((13.6, 15.3, 17.0, 18.7)):
        for x in (22.75, 29.85):
            h = Heap(); base(h, x + float(r.uniform(-.05, .05)), y, .27, M, H=float(r.uniform(.24, .30))); h.done('roof_base')
    # 西: 家のあととモザイクの床、円い神殿の土台
    h = Heap()
    footing(h, [(19.6, 16.2), (19.6, 14.0), (22.2, 14.0)], M, r); footing(h, [(19.6, 18.2), (22.2, 18.2), (22.2, 14.9)], M, r)
    footing(h, [(9.6, 15.6), (9.6, 11.4), (13.4, 11.4), (13.4, 14.8)], M, r)
    h.done('roof_fondamenta')
    mesh('roof_mosaico', [(20.05, 14.9, .015), (21.75, 14.9, .015), (21.75, 16.6, .015), (20.05, 16.6, .015)], [(0, 1, 2, 3)], M['i_table'], G, uvs=rome.UVQ)
    h = Heap()
    for i in range(14):
        a = 2 * math.pi * i / 14
        if i in (4, 9):
            continue
        x, y = 16.9 + 1.9 * math.cos(a), 15.4 + 1.9 * math.sin(a)
        h.box(Flat(x, y, a + math.pi / 2), -.42, .42, 0, float(r.uniform(.16, .24)), -.30, .30, M['c_st'], .025, jit=(r, .02))
    h.done('roof_tholos')
    # 東: 会堂の柱の並び
    h = Heap()
    footing(h, [(31.0, 18.3), (31.0, 12.8), (45.5, 12.8)], M, r, mat='c_brick'); footing(h, [(36.8, 18.3), (45.5, 18.3)], M, r, mat='c_st_d')
    h.done('roof_fondamenta')
    for i in range(5):
        h = Heap(); base(h, 33.2 + i * 2.6, 15.6, .30, M, H=float(r.uniform(.22, .30))); h.done('roof_base')
    # かけら
    for a, b, c, d, n in ((21.5, 23.2, 13.2, 19.0, 9), (29.4, 31.4, 13.2, 19.0, 9), (14.9, 19.4, 12.2, 18.8, 8), (31.5, 46.0, 12.4, 18.6, 12)):
        h = Heap()
        for _ in range(n):
            w = float(r.uniform(.18, .55))
            stone(h, float(r.uniform(a, b)), float(r.uniform(c, d)), w, w * float(r.uniform(.6, .9)), float(r.uniform(.10, .26)), M, r, ('c_st_d', 'c_st')[int(r.integers(2))], float(r.uniform(-1.2, 1.2)))
        h.done('roof_frammenti')
    # 広場との境のふち石
    h = Heap()
    for a, b, y in ((8.02, 14.6, 16.48), (14.8, 23.5, 19.08), (29.1, 47.0, 19.08)):
        x = a
        while x < b - .3:
            L = min(float(r.uniform(1.0, 2.0)), b - x)
            h.box(Flat(x, y), 0, L - .02, 0, float(r.uniform(.08, .13)), -.15, .15, M['c_st_d'], .025, jit=(r, .012)); x += L
    h.done('roof_cordolo')
    # 門の両わきに残る円柱と糸杉（カメラが通るのは、これより北か、まん中の道だけ）
    for x, y, H, c in ((18.45, 10.6, 4.4, 1), (16.9, 10.8, 2.4, 0), (34.2, 10.6, 4.4, 1), (36.0, 10.7, 3.3, 0)):
        colonna(M, Flat(x, y, s=0.0), 0, 0, 0, H, .31, c, 'roof_colonna')
    for x, y, H, s in ((18.3, 8.5, 6.4, 4), (34.5, 8.8, 6.8, 7)):
        cipresso(F, x, y, M, H, .62, s, 33)
    # 草と花。道のきわにはラベンダー、野原にはひなぎくとひなげし
    for x in (23.25, 29.36):
        for y in (13.4, 14.4, 15.6, 16.7, 17.9):
            F.tuft((x + float(r.uniform(-.1, .1)), y + float(r.uniform(-.2, .2)), 0), .2, .42, 'lavender' if r.uniform() < .6 else 'grass', 3)
    for x0, x1, n in ((20.4, 23.1, 13), (29.6, 32.0, 13), (15.0, 20.0, 9), (32.4, 46, 14)):
        kit.verge(F, x0, x1, 13.2, 18.9, n, int(x0), ('grass', 'daisy', 'daisy', 'grass'), (.24, .40))
    kit.verge(F, 8.2, 14.4, 15.7, 16.2, 13, 3, ('geranium', 'daisy', 'lavender', 'grass'), (.24, .32))   # 川辺の遊歩道から続く、南のへりの花
    for i in range(11):   # ひなげし
        x = float(r.uniform(21.3, 23.2) if i % 2 else r.uniform(29.4, 31.3))
        F.card((x, float(r.uniform(13.3, 18.9)), .17), (float(r.normal(0, .3)), -1, .3), float(r.uniform(.26, .36)), 'geranium', sway=.5, tint=(1.15, .80, .70), roll=float(r.normal(0, .2)))


# ---------------------------------------------------------------- 広場に置いてある物
def band(h, f, u0, u1, z0, z1, d, M):
    """花づなの帯。絵の下のはしを z0 に合わせる"""
    k = .5 / (z1 - z0)
    h.add(f, [(u0, z0, d), (u1, z0, d), (u1, z1, d), (u0, z1, d)], [(0, 1, 2, 3)], M['t_band'], [(0, 0), ((u1 - u0) * k, 0), ((u1 - u0) * k, .5), (0, .5)])


def colonna(M, f, u, d, z0, top, q, cap=True, name='colonna'):
    """みぞのある円柱。z0 から top まで。cap=False は、ななめに折れた残り"""
    T = M['c_st']; h = Heap()
    h.box(f, u - q * 1.4, u + q * 1.4, z0, z0 + q * .4, d - q * 1.4, d + q * 1.4, T, .02)
    h.shaft(f, u, d, [(q * a, z0 + q * b) for a, b in ((1.38, .4), (1.38, .68), (1.10, .86), (1.02, 1.2))], T, 9, 125)
    if cap:
        s = top - q * 2.33
        h.shaft(f, u, d, [(q, z0 + q * 1.2), (q, z0 + (s - z0) * .4), (q * .86, s)], M['t_shaft'], 11, 125, uv=(q, 0, 1))
        h.shaft(f, u, d, [(q * .90, s), (q, s + q * .87), (q * 1.38, s + q * 2)], M['t_cap'], 10, 125, uv=(.2546, s, .25 / q))
        h.box(f, u - q * 1.45, u + q * 1.45, top - q * .33, top, d - q * 1.45, d + q * 1.45, T, .02, '')
    else:
        k = len(h.v)
        h.shaft(f, u, d, [(q, z0 + q * 1.2), (q * .96, z0 + (top - z0) * .6), (q * .93, top)], M['t_shaft'], 11, 125, uv=(q, 0, 1))
        h.shaft(f, u, d, [(q * .93, top), (q * .5, top + .07), (0, top + .02)], M['c_core'], 11, 125)
        c = f.p(u, 0, d); a = (u * 7 + d * 3) % 6.28
        for i in range(k, len(h.v)):   # 折れ口はななめ
            x, y, z = h.v[i]
            if z > f.z + top - .01:
                h.v[i] = (x, y, z + .55 * ((x - c[0]) * math.cos(a) + (y - c[1]) * math.sin(a)) + .05 * math.sin(x * 23 + y * 31))
    h.done(name)


def bollards(M, C, P):
    """石のくいと、たるませた綱"""
    for x, y in P:
        h = Heap(); h.shaft(Flat(x, y), 0, 0, [(.17, 0), (.165, .11), (.105, .18), (.092, .49), (.135, .54), (.082, .59), (.13, .70), (0, .82)], M['c_st'], 6, 128); h.done('dissuasore')
    for a, b in zip(P[:-1], P[1:]):
        t = np.linspace(0, 1, 8)[:, None]
        C.string(list(np.array([*a, .57]) * (1 - t) + np.array([*b, .57]) * t - np.array([0, 0, 1]) * .22 * 4 * t * (1 - t)), .020)


def rocchio(M, p, L, r0, lying=None, roll=0.0, seg=13, mat='t_shaft'):
    """みぞのある円柱の輪切り。lying に向きを渡すと、横だおし"""
    P = [(0, 0), (r0 * .90, 0), (r0, .07), (r0 * .99, L - .07), (r0 * .88, L), (0, L)]
    h = Heap(); f = Flat(0, 0, s=0.0); n = len(P); q = Vector((p[0] * 3.1, p[1] * 1.7, p[2]))
    for a, b, m in ((0, 2, 'c_st'), (1, n - 1, mat), (n - 2, n, 'c_st')):
        h.shaft(f, 0, 0, P[a:b], M[m], seg, 180, uv=(r0, 0, 1))
    o = h.done('rocchio', wob=0)
    for v in o.data.vertices:   # 欠けた口。場所だけで決まるずれなので、重なった点が離れて、すきまが開くことはない
        if v.co.z < .05 or v.co.z > L - .05:
            v.co += noise.noise_vector(v.co * 7 + q) * (.045 if v.co.xy.length > .1 else .012)
    o.matrix_world = Matrix.Translation(p) @ (Matrix.Identity(4) if lying is None else Matrix.Rotation(lying, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'Y')) @ Matrix.Rotation(roll, 4, 'Z')
    return o


def fallen(M, x, y, yaw, n, r0=.42, L=.92, gap=.10, seed=1):
    """たおれて、輪切りにわかれた円柱"""
    r = np.random.default_rng(seed); u = 0.0
    for i in range(n):
        l = L * float(r.uniform(.85, 1.1))
        rocchio(M, (x + math.cos(yaw) * u, y + math.sin(yaw) * u, r0 * .96), l, r0, yaw + float(r.uniform(-.10, .10)), float(r.uniform(0, 6)))
        u += l + gap * float(r.uniform(.6, 1.8))


def cart(M, F, C, x, y):
    """レモネードの屋台。しまの日よけ、山もりのレモン、びんとコップ"""
    f = Flat(x, y); h = Heap(); r = np.random.default_rng(4)
    gr, wd, iv = M['door'], M['wood'], M['ivory']
    h.box(f, -.85, .85, .42, .98, -.36, .36, gr, .03, ''); h.box(f, -.93, .93, .98, 1.05, -.44, .44, wd, .02, '')
    for a, b in ((-.76, -.28), (-.24, .24), (.28, .76)):
        h.box(f, a, b, .50, .90, .36, .385, iv, .015, '')
    h.box(f, -.93, -.86, 0, .42, .20, .28, wd, skip='bt'); h.box(f, .86, .93, 0, .42, .20, .28, wd, skip='bt')
    for u in (-.88, .88):
        for d in (-.38, .38):
            h.box(f, u - .025, u + .025, 1.05, 2.12, d - .025, d + .025, iv, skip='bt')
    h.done('carretto', wob=0)
    for u in (-.50, .50):   # 車輪
        o = lathe([(.30, -.03), (.34, -.03), (.34, .03), (.30, .03), (.30, -.03)], (0, 0, 0), M['red'], G, 16, name='ruota'); o.matrix_world = Matrix.Translation(f.p(u, .34, .42)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
        for k in range(3):
            q = k * math.pi / 3; c = np.array([math.cos(q), 0, math.sin(q)]) * .30; p = np.array(f.p(u, .34, .42))
            tube([p - c, p + c], .016, M['red'], G, 4)
    # 日よけ: まん中が高い屋根と、ふちの波
    v, fc, uv = [], [], []
    for s in (1, -1):
        k = len(v); v += [f.p(-1.06, 2.46, 0), f.p(1.06, 2.46, 0), f.p(1.06, 2.14, .62 * s), f.p(-1.06, 2.14, .62 * s)]; uv += [(0, 1), (.75, 1), (.75, 0), (0, 0)]; fc.append((k, k + 1, k + 2, k + 3)[::-s])
    for i in range(12):
        a, b = -1.06 + i * 2.12 / 12, -1.06 + (i + 1) * 2.12 / 12; k = len(v)
        v += [f.p(a, 2.14, .62), f.p(b, 2.14, .62), f.p(b, 2.03, .63), f.p((a + b) / 2, 1.97, .63), f.p(a, 2.03, .63)]; uv += [((i + .5) / 16, .5)] * 5; fc.append((k + 4, k + 3, k + 2, k + 1, k))
    mesh('tenda', v, fc, M['i_awning'], G, uvs=uv)
    # レモンの山、びん、コップ、桶
    lathe([(0, 1.05), (.20, 1.05), (.26, 1.17), (.24, 1.18), (0, 1.12)], f.p(-.52, 0, .10), M['wood_d'], G, 10)
    for i in range(13):
        q, a = (.15 if i < 7 else .08) * (i < 12), i * 2.4
        sphere(f.p(-.52 + q * math.cos(a), 1.19 + (.085 if i >= 7 else 0) + (.07 if i == 12 else 0), .10 + q * math.sin(a)), .056, M['limone'], G, 6, 4, (1.25, .95, .95))
    for i, u in enumerate((-.10, .06, .22)):
        lathe([(0, 0), (.055, 0), (.06, .02), (.06, .17), (.025, .24), (.025, .30), (0, .30)], f.p(u, 1.05, .16), M[('limonata', 'vetro', 'limonata')[i]], G, 6)
    for i in range(3):
        lathe([(.035, 0), (.045, .11), (.04, .11), (0, .09)], f.p(.46 + .13 * i, 1.05, .20 + .05 * (i % 2)), M['limonata'], G, 6)
    h = Heap(); h.box(Flat(x + 1.35, y - .05, .2), -.28, .28, 0, .34, -.20, .20, M['wood'], .015)   # 木箱にも、いっぱいのレモン
    h.done('cassetta', wob=0)
    for i in range(11):
        sphere((x + 1.35 + float(r.uniform(-.20, .20)), y - .05 + float(r.uniform(-.12, .12)), .35 + float(r.uniform(0, .04))), .06, M['limone'], G, 6, 4, (1.2, .95, .95))
    rome.cbox((x - .95, y - .45), (x + 1.65, y + .45))


def gonfalon(C, a, b, h):
    """横木からたれる縦長の旗。3色のすそが、とがっている"""
    a, b = np.array(a), np.array(b); d = b - a; n = np.cross(d, [0, 0, 1]); n /= np.linalg.norm(n)
    for i, col in enumerate(('#3E9457', '#FBF6EA', '#D3453B')):
        v, c, sw, f = [], [], [], []
        for j in range(6):
            t = j / 5
            for k in range(3):
                u = (i + k / 2) / 3; q = math.sin(u * 9 + 1.2 + t * 1.5)
                v.append(a + d * u - np.array([0, 0, h * t]) + n * q * .05 * (t + .3)); c.append(C.shade(col, .80 + .22 * q) * (1 - .10 * t)); sw.append(t * .8)
        for j in range(5):
            for k in range(2):
                q = j * 3 + k; f += [(q, q + 3, q + 4), (q, q + 4, q + 1)]
        v.append(a + d * (i + .5) / 3 - np.array([0, 0, h * 1.14])); c.append(C.shade(col, .75) * .9); sw.append(1.0); f += [(15, 18, 16), (16, 18, 17)]
        C._add(v, c, sw, f)


def pallone(M, p, r):
    """だれかが忘れていったボール"""
    sphere(p, r, M['ivory'], G, 9, 6)
    t = (1 + 5 ** .5) / 2; I = [q for a in (-1, 1) for b in (-t, t) for q in ((0, a, b), (a, b, 0), (b, 0, a))]
    R = Matrix.Rotation(.5, 3, 'X') @ Matrix.Rotation(.9, 3, 'Z'); v, f = [], []
    for q in I:
        n = (R @ Vector(q)).normalized(); a = n.orthogonal().normalized(); b = n.cross(a); k = len(v)
        v.append(tuple(Vector(p) + n * r * 1.02)); v += [tuple(Vector(p) + (n + (a * math.cos(i * 1.2566) + b * math.sin(i * 1.2566)) * .40).normalized() * r * 1.02) for i in range(5)]
        f += [(k, k + 1 + i, k + 1 + (i + 1) % 5) for i in range(5)]
    mesh('pallone', v, f, M['iron'], G, smooth=True)


def piazza(M, F, C):
    r = np.random.default_rng(21)
    kit.chess_table(33, 26, M, G, seats=('stool', 'drum'))
    M['limone'] = material('limone', '#FFD94A', '#F2BE2E', 6, stain=.15, grain=.05); M['limonata'] = material('limonata', '#FBE88C', '#F3D661', 6, stain=0, grain=.03); M['vetro'] = material('vetro', '#A9D3C2', '#8FC0AE', 6, stain=0, grain=.03)
    # 盤の南東の、柱の輪切り（ねこの台）
    rocchio(M, (25.35, 22.75, 0), .54, .42); rome.ccyl((25.35, 22.75), .42); rome.point('cat1', 25.35, 22.75, .54)
    # 西の三日月: たおれた円柱・逆さの柱頭・軒の切れはし
    # 円柱は綱の列をやぶって倒れている。ねこの所へ手がとどくよう、歩ける所のすぐ外に置く
    fallen(M, 14.85, 31.98, .09, 3, seed=3); rome.point('cat2', 14.85 + math.cos(.09) * 1.45, 31.98 + math.sin(.09) * 1.45, .81); rome.cbox((14.8, 31.58), (17.8, 32.6))
    h = Heap(); f = Flat(18.9, 32.75, .35)
    h.box(f, -.42, .42, 0, .16, -.42, .42, M['c_st'], .03, 'b'); h.shaft(f, 0, 0, [(.42, .16), (.34, .40), (.27, .62), (.27, .70), (0, .70)], M['t_cap'], 10, 130, uv=(.38, .72, -.9))
    h.done('capitello')
    h = Heap(); f = Flat(12.9, 35.2, -.24, s=0.0)
    h.run(f, .1, 2.3, [(.34, 0), (.34, .10), (.30, .12), (.30, .22), (.34, .24)], M['c_st'], caps='lr'); band(h, f, .1, 2.3, .24, .68, .30, M)
    h.run(f, .02, 2.38, [(.30, .68), (.42, .76), (.56, .82), (.58, .94), (-.4, .97)], M['c_st'], caps='lr')
    for u, k in ((.1, -1), (2.3, 1)):
        h.add(f, [(u, 0, .30), (u, 0, -.4), (u, .9, -.4), (u, .9, .30)], [(0, 1, 2, 3) if k < 0 else (3, 2, 1, 0)], M['c_core'])
    h.done('cornicione')
    h = Heap()
    for x, y, w, d, z in ((16.3, 34.6, .85, .6, .46), (17.4, 33.9, .5, .45, .30), (20.7, 33.2, .7, .5, .36), (13.2, 32.5, .55, .45, .28), (21.5, 32.6, .36, .3, .2), (19.8, 34.1, .5, .4, .26), (11.4, 36.6, .6, .5, .34)):
        chunk(h, x, y, w, d, z, M, r)
    h.done('massi')
    # 東の三日月
    fallen(M, 36.2, 32.9, -.12, 2, seed=5)
    h = Heap()
    for x, y, w, d, z, m in ((40.2, 34.42, .95, .60, .62, 0), (39.2, 33.0, .5, .42, .26, 1), (42.0, 34.4, .8, .6, .40, 1), (44.2, 34.3, .7, .55, .42, 0), (34.9, 33.9, .55, .45, .30, 0), (38.3, 33.6, .6, .5, .34, 1), (44.5, 32.7, .42, .36, .22, 1), (32.95, 33.5, .6, .45, .32, 1), (42.1, 32.9, .34, .28, .17, 0)):
        chunk(h, x, y, w, d, z, M, r, ('c_st', 'c_st_d')[m])
    h.done('massi')
    # 立てかけた浮き彫りの板（月桂の輪と王さま）と、土に沈んだ大きなナイトの像
    a = math.radians(24); f = Flat(39.35, 33.45, .16, s=0.0); h = Heap(); n = len(h.v)
    h.quad(f, 0, 1.55, 0, 1.05, 0, M['c_rel'])
    h.box(f, 0, 1.55, 0, 1.05, -.17, -.001, M['c_st'], skip='b')
    for k, (u, z, d) in enumerate([(0, 0, 0), (1.55, 0, 0), (1.55, .95, 0), (0, 1.05, 0)]):
        h.v[n + k] = f.p(u, z, d)
    o = h.done('lastra', wob=0); q = Vector(f.p(0, 0, 0)); ax = Vector((math.cos(.16), math.sin(.16), 0))
    o.matrix_world = Matrix.Translation(q + Vector((0, 0, -.03))) @ Matrix.Rotation(-a, 4, ax) @ Matrix.Rotation(.05, 4, 'Y') @ Matrix.Translation(-q)
    o = kit.piece('n', (0, 0, 0), 1, M, G, 'c_old', tris=760); o.name = 'cavallo'; bl.sharp(o, 42)
    o.matrix_world = Matrix.Translation((43.0, 33.55, -.52)) @ Matrix.Rotation(-1.05, 4, 'Z') @ Matrix.Rotation(math.radians(17), 4, 'X') @ Matrix.Rotation(math.radians(-14), 4, 'Y') @ Matrix.Scale(2.15, 4)
    h = Heap(); f = Flat(34.05, 33.3, -.3)      # 柱頭
    h.box(f, -.40, .40, .66, .76, -.40, .40, M['c_st'], .03, ''); h.shaft(f, 0, 0, [(.27, -.02), (.28, .30), (.385, .66)], M['t_cap'], 10, 130, uv=(.2546, 0, .757)); h.done('capitello')
    pallone(M, (29.55, 31.34, .125), .125)
    # 石のくいと綱: 闘技場の前の、入れない所のしるし
    bollards(M, C, [(12.3, 33.2), (12.6, 31.7), (14.3, 31.75)]); bollards(M, C, [(18.4, 31.75), (20.2, 31.7), (22.0, 31.75)])
    bollards(M, C, [(35.0, 31.75), (38.0, 31.75), (41.0, 31.75), (44.1, 31.75), (47.2, 31.5), (47.3, 28.5), (47.3, 25.5), (47.3, 22.5), (47.3, 19.5)])
    # 石のベンチ
    for x, y in ((23.35, 31.6), (43.4, 31.0)):
        h = Heap(); f = Flat(x, y)
        h.box(f, -.95, .95, .36, .48, -.24, .24, M['c_st'], .03, '')
        for u in (-.65, .65):
            h.box(f, u - .16, u + .16, 0, .36, -.18, .18, M['c_st_d'], .02)
        h.done('panchina')
    rome.cbox((42.4, 30.7), (44.4, 31.3))
    cart(M, F, C, 37.3, 30.55)
    # 正面口の両わきの、レモンの鉢
    for k in (-1, 1):
        p = Frame(bay(0)).p(k * 1.18, .13, .80)
        bl.pot(p[0], p[1], p[2], .27, .42, M['terra'], M['soil'], G, 14)
        F.bush((p[0], p[1], p[2] + .82), (.40, .38, .42), ['orange_a', 'orange_b'], 15, .42, tint=(1, 1.02, .92))
        for i in range(5):
            a = i * 2.4 + k; F.fruit.append((np.array([p[0] + .36 * math.cos(a), p[1] - .10 - .28 * abs(math.sin(a)), p[2] + .66 + .07 * i]), .062))
    # 正面口の両わきの旗と、柱から柱への小旗
    for k in (-1, 1):
        fr = Frame(bay(0) + k * BW / 2)
        a, b = fr.p(-.36, 5.62, .72), fr.p(.36, 5.62, .72)
        tube([fr.p(-.44, 5.62, .72), fr.p(.44, 5.62, .72)], .022, M['wood_d'], G, 5); tube([fr.p(0, 5.66, .30), fr.p(0, 5.66, .74)], .018, M['iron'], G, 4)
        gonfalon(C, a, b, 1.85)
    pole = [(35.7, 32.2), (41.4, 32.3)]
    for x, y in pole:
        lathe([(.10, 0), (.10, .12), (.042, .20), (.034, 4.35), (.075, 4.40), (.085, 4.48), (.05, 4.56), (0, 4.60)], (x, y, 0), M['wood_d'], G, 7, name='palo')
    q = Frame(bay(END[1]) + BW / 2).p(0, 5.5, .35)
    kit.bunting(C, q, (*pole[0], 4.35), .45, 9, 0, .30); kit.bunting(C, (*pole[0], 4.35), (*pole[1], 4.35), .62, 14, 1, .30); kit.bunting(C, (*pole[1], 4.35), Frame(bay(10), IN).p(-1.0, 5.3, .12), .50, 11, 0, .30)
    p = Frame(bay(2)).p(.42, .28, -.05); rome.point('cat3', *p)
    # 石だたみと芝生の境のふち石
    h = Heap(); y = 19.4
    while y < 33.0:
        L = min(float(r.uniform(1.0, 1.9)), 33.1 - y); h.box(Flat(47.9, y, math.pi / 2), 0, L - .02, 0, float(r.uniform(.08, .13)), -.14, .14, M['c_st_d'], .025, jit=(r, .012)); y += L
    h.done('roof_cordolo')
    # 石だたみのすきまの草
    for x, y in ((13.6, 32.2), (14.62, 31.78), (18.05, 32.15), (20.9, 32.3), (17.0, 35.2), (36.4, 33.4), (39.6, 32.6), (43.4, 33.7), (33.9, 34.2), (45.0, 32.6)):
        F.tuft((x, y, 0), .28, float(r.uniform(.30, .44)), ('grass', 'daisy', 'grass')[int(r.integers(3))], 3)


# ---------------------------------------------------------------- 東: 神殿のあと、松、古い城壁
def temple(M, F, C):
    T = M['c_st']; r = np.random.default_rng(31)
    f = Flat(45.3, 33.9, -.10, s=0.0); w = 6.6; z0 = .84
    h = Heap()
    h.box(f, 0, w, 0, z0 - .14, -3.7, 0, M['c_wall'], .02); h.box(f, -.08, w + .08, z0 - .14, z0, -3.7, .08, T, .025, '')
    q = [(1.30 - .30 * i - k * .015, z) for i in range(4) for k, z in ((0, .165 * i), (0, .165 * i + .15), (1, .165 * i + .165))]
    h.run(f, 1.5, 5.1, q + [(.06, .66)], M['c_st_d'], caps='lr')
    h.done('podio')
    for i in range(6):
        colonna(M, f, .55 + i * 1.10, -.45, z0, (5.62, 5.62, 5.62, 5.62, 3.40, 1.95)[i], .30, i < 4)
    for u, d, H, c in ((.55, -1.75, 5.62, 1), (.55, -3.05, 2.6, 0), (6.05, -1.8, 1.6, 0)):
        colonna(M, f, u, d, z0, H, .30, c)
    # 軒: 4本の柱の上に残る。右はくずれている
    h = Heap(); prof = [(0, 5.62), (.0, 5.84), (.04, 5.86), (.04, 5.90)]
    h.run(f, .16, 4.12, [(a - .12, z) for a, z in prof], T, caps='lr'); band(h, f, .16, 3.92, 5.90, 6.32, -.12, M)
    h.run(f, .06, 3.80, [(-.12, 6.32), (.10, 6.42), (.16, 6.52), (.16, 6.60), (-.12, 6.64)], T, caps='lr')
    h.slab(f, [(3.80, 5.90), (4.10, 5.90), (4.04, 6.08), (3.90, 6.20), (3.80, 6.34)], -.121, -.75, T, M['c_core'])
    h.slab(f, [(.10, 6.62), (1.95, 6.62), (1.90, 6.88), (1.62, 6.92), (1.58, 7.04), (.10, 6.70)], -.10, -.45, T, M['c_core'])   # 三角の破風のはし
    h.done('trabeazione')
    g = Heap(); s = Flat(*f.p(.16, 0, -.12)[:2], math.pi / 2 * -1 - .10, s=0.0)     # 西へ折れてつづく軒
    g.quad(s, -1.95, 0, 5.62, 6.40, 0, T); g.done('trabeazione')
    fallen(M, *f.p(5.2, 0, 1.5)[:2], .35, 2, .30, .8, seed=9)


def verde(M, F, C):
    """木立と、世界のはしを閉じる古い城壁"""
    # 北西: 川ぞいの松と並木、うしろは低い古壁
    pino(F, 9.9, 34.2, M, 8.8, 3.0, 3, 118, .5)
    platano(F, 10.0, 41.2, M, 6.2, 1.95, 6, 68)
    h = Heap(); W = M['c_brick']; f = Flat(8.7, 47.0, s=1.0)
    front(h, f, 0, 3.4, 0, 2.9, 1.7, .62, 1.7, W, 8); h.quad(f, 1.0, 2.4, 0, 2.5, -.5, M['c_black']); h.run(f, -.05, 3.45, [(0, 2.9), (.09, 2.94), (.09, 3.06), (-.3, 3.08)], M['c_st_d'], caps='lr'); h.done('muro')
    for x, y, H, s in ((9.3, 46.0, 7.0, 2), (12.1, 45.6, 5.6, 5)):
        cipresso(F, x, y, M, H, .66, s, 26)
    # 東: 芝生の松と糸杉
    pino(F, 50.6, 29.0, M, 8.2, 2.9, 5, 82, -.5)
    pino(F, 50.4, 42.4, M, 10.6, 3.5, 8, 60, -.6)
    for x, y, H, s in ((44.0, 36.4, 6.6, 1), (53.4, 36.0, 7.4, 3), (55.0, 38.5, 6.4, 6)):
        cipresso(F, x, y, M, H, .68, s, (48, 38, 38)[s // 2 % 3])
    # 城壁と門
    f = Flat(46.6, 45.0, s=0.0); L = 16.0; H = 4.3; h = Heap()
    front(h, f, 5.6, 9.4, 0, H, 7.5, 1.1, 1.9, W, 10); h.quad(f, 6.2, 8.8, 0, 3.2, -1.0, M['c_black']); jambs(h, f, 7.5, 1.1, 0, 1.9, 0, -1.0, W)
    voussoir(h, f, arc(1.38, 1.9, 10), arc(1.1, 1.9, 10), .06, 1.0, M['c_st'], 7.5)
    h.quad(f, -2.6, 5.6, 0, H, 0, W); h.quad(f, 9.4, L, 0, H, 0, W)
    h.run(f, -2.6, L, [(0, H - .10), (.12, H - .04), (.12, H + .10), (-.6, H + .10)], M['c_st_d'])
    for a, b, z in ((3.9, 5.7, 5.9), (9.3, 11.1, 5.9)):   # 門の両わきの塔
        h.box(f, a, b, 0, z, -.2, .62, W, .03, ''); h.run(f, a - .06, b + .06, [(.60, z - .5), (.74, z - .44), (.74, z - .32), (.60, z - .3)], M['c_st_d'], caps='lr')
        for i in range(3):
            h.box(f, a + i * .68, a + i * .68 + .44, z, z + .42, .20, .62, W, .02)
    for i in range(-2, int(L / 1.15)):
        u = .25 + i * 1.15
        if not (3.4 < u < 5.7 or 8.8 < u < 11.1):
            h.box(f, u, u + .62, H + .10, H + .70, -.42, .0, W, .02)
    h.done('mura')
    h = Heap(); r = np.random.default_rng(2)
    for x, y, w, d, z in ((49.2, 24.0, .9, .5, .4), (50.2, 22.4, .5, .4, .3), (49.0, 26.9, .6, .4, .3)):
        stone(h, x, y, w, d, z, M, r, 'c_st')
    h.done('massi')
    kit.verge(F, 47.6, 53.0, 20.0, 33.0, 18, 5, ('grass', 'daisy', 'grass'), (.26, .44))


def edera(M, F, C):
    """闘技場の棚や、くずれた縁に根づいた草と、たれさがるつた"""
    r = np.random.default_rng(17)
    def ledge(k, u, z, d, n, s, cells=('bush_a', 'grass', 'vine_a'), t=(.95, 1, .85)):
        fr = Frame(bay(k)); p = np.array(fr.p(u, z, d)); q = np.array(fr.p(u, z, d - 1.0))
        for i in range(n):
            a = p + r.normal(0, .12, 3) * [1, .3, .4] * (s / .4); c = cells[int(r.integers(len(cells)))]
            F.card(a + [0, 0, s * .30], (p - q) * [1, 1, 0] + r.normal(0, .3, 3) + [0, 0, .2], s * float(r.uniform(.8, 1.2)), c, ref=q, sway=.25, tint=t)
    a, b, c = STOREY[0][5], STOREY[1][5], STOREY[2][5]
    for k, u, z, d, n, s in ((-7, .3, c, .2, 3, .45), (-5, -.4, b, .2, 3, .42), (-4, .5, c, .25, 3, .40), (-3, -.2, a, .3, 3, .36), (-2, .7, c, .25, 3, .42), (-1, .9, TOP, .1, 3, .42), (0, -.7, 11.0, -.3, 4, .5), (0, .1, 10.2, -.3, 3, .5),
                             (0, 1.0, c, .1, 4, .46), (1, -.6, 7.9, -.2, 4, .5), (1, 1.0, b, .2, 4, .46), (2, -.7, 5.2, -.2, 4, .5), (2, 1.0, a, .2, 4, .44)):
        ledge(k, u, z, d, n, s)
    d = IN - .1
    for k, u, z, n, s in ((2, .4, INNER[1][5], 3, .42), (3, -.5, INNER[1][5], 4, .46), (5, .6, INNER[1][5], 4, .46), (6, .5, INNER[0][5], 4, .5), (7, -.2, INNER[0][5], 5, .5), (7, .8, INNER[0][5], 3, .46), (8, -.5, INNER[0][5], 4, .5), (9, -.6, INNER[1][5], 3, .42), (10, .6, INNER[1][5], 3, .46)):
        ledge(k, u, z, d, n, s)
    for k, z0, u, d in ((1, b, .75, .5), (2, a, .8, .5), (4, 8.62, .8, IN + .12), (9, INNER[1][5], -.8, IN + .12)):   # 棚からたれさがるつた
        fr = Frame(bay(k)); o = np.subtract(fr.p(0, 0, 1), fr.p(0, 0, 0))
        for i in range(6):
            z = z0 + .05 - i * .23; F.card(fr.p(u + float(r.normal(0, .10)), z, d - .10 * (i > 1)), (*o[:2], .2), float(r.uniform(.40, .52)), ('vine_a', 'vine_b')[i % 2], ref=fr.p(u, z, d - .7), sway=.22, tint=(.92, 1, .85))


def pino(F, x, y, M, h, r, seed, cards, lean=0.0):
    """かさ松。幹は kit と同じ形。カメラはいつも南から見上げるので、葉は南の側と下の面に多くつける。
    まるい芯は下から見えてしまうので使わず、内がわに大きな暗い葉の層を置いて、すけるのを防ぐ"""
    q = np.random.default_rng(seed); m = len(F.cores)
    kit.stone_pine(F, x, y, M, G, h, r, seed=seed, cards=1, lean=lean, collide=False)
    F.cores[m:] = []; F.cards.pop()
    c = np.array([x + lean, y, h * .93]); L = [(0.0, 0.0, .56)] + [(math.cos(a) * .60, math.sin(a) * .60, float(q.uniform(.38, .47))) for a in np.arange(7) * math.pi / 3.5 + seed]
    W = np.array([1.15 if v < .2 else .55 for _, v, _ in L]); W /= W.sum()
    for i in range(cards):
        cell = ('bush_a', 'bush_b', 'olive_a')[int(q.integers(3))]
        if i < 2 * len(L):   # 内がわの層
            u, v, k = L[i % len(L)]; p = c + np.array([u * r, v * r, (.05 if i < len(L) else -.03) * r]) + q.normal(0, .06 * r, 3) * [1, 1, .3]
            F.card(p, (float(q.normal(0, .25)), -1, -.35 if i % 2 else .3), k * r * 1.25, 'bush_b', ref=p + [0, 0, -1], sway=.25, tint=(.62, .76, .58), occ=.50)
            continue
        u, v, k = L[int(q.choice(len(L), p=W))]; under = i % 2
        a, t = float(q.uniform(-math.pi * 1.12, math.pi * .12)), float(q.uniform(.30, 1.0))
        d = np.array([math.cos(a) * t, math.sin(a) * t, (-.60 if under else 1.0) * math.sqrt(max(1.05 - t * t, .02))])
        p = c + np.array([(u + d[0] * k) * r, (v + d[1] * k) * r, d[2] * r * .29])
        F.card(p, d * [1, 1, .8] + q.normal(0, .22, 3) + [0, -.45, .1], (.44 + .19 * r) * float(q.uniform(.85, 1.15)), cell, ref=c + np.array([u * r * .8, v * r * .8, -.5 * r]), sway=.35, tint=(.88, 1.0, .82), occ=.66 if under else .98)


def cipresso(F, x, y, M, h, r, seed, cards):
    """糸杉。上へのびる細い葉を、うろこのように重ねる。北の側はどこからも見えないので、つけない"""
    q = np.random.default_rng(seed)
    tube([(x, y, -.1), (x, y, h * .2)], .10, M['trunk'], G, 6)
    prof = lambda t: r * float(np.interp(t, [0, .05, .22, .5, .75, .92, 1], [.50, .86, 1, .84, .55, .27, .04]))  # noqa: E731
    for i in range(cards):
        t = ((i + float(q.uniform(.0, 1.0))) / cards) ** 1.12; a = math.radians(-90 + ((i * 97) % 200 - 100) * 1.02 + float(q.uniform(-8, 8))); b = float(q.uniform(.80, 1.02)) * prof(t)
        d = np.array([math.cos(a), math.sin(a), .10]); k = float(q.uniform(.92, 1.15)) * (1.15 - .55 * t) * (r / .66) ** .5
        F.card((x + d[0] * b, y + d[1] * b, .10 + (h - .55) * t + k * .30), d + q.normal(0, .14, 3) + [0, -.30, 0], k, 'grass', ref=(x, y, h * t - .3), sway=.10 + .30 * t, tint=(.25, .43, .40), occ=.55 + .45 * t, roll=float(q.normal(0, .10)))
    for t, k in ((.16, .19), (.44, .21), (.72, .20)):   # 芯の球は1つで90面もあるので、長くのばして3つだけ
        F.cores.append((np.array([x, y, .10 + (h - .4) * t]), np.array([prof(t) * .86, prof(t) * .86, h * k]), (.55, .72, .60)))


def platano(F, x, y, M, h, r, seed, cards):
    """まるい並木。かさ松と同じく、芯のかわりに暗い葉の層を入れ、南と下の面にだけ葉をつける"""
    q = np.random.default_rng(seed); m, n = len(F.cores), len(F.cards)
    kit.round_tree(F, x, y, M, G, h, r, seed=seed, cards=1, collide=False)
    F.cores[m:] = []; F.cards[n:] = []
    c = np.array([x, y, h - r * .86]); L = [(0.0, 0.0, .1, .70)] + [(math.cos(a) * .52, math.sin(a) * .40, float(q.uniform(-.34, .40)), float(q.uniform(.42, .52))) for a in np.arange(7) * math.pi / 3.5 + .3]
    for i in range(cards):
        u, v, w, k = L[i % len(L)]
        if i < 2 * len(L):
            p = c + np.array([u, v, w]) * r + q.normal(0, .08 * r, 3)
            F.card(p, (float(q.normal(0, .25)), -1, -.3 if i % 2 else .3), k * r * 1.45, 'bush_b', ref=p + [0, 0, -1], sway=.2, tint=(.55, .70, .52), occ=.50)
            continue
        a, b = float(q.uniform(-math.pi * 1.1, math.pi * .1)), float(q.uniform(-.75, .95)); t = math.sqrt(1 - b * b)
        d = np.array([math.cos(a) * t, math.sin(a) * t, b])
        F.card(c + (np.array([u, v, w]) + d * k) * r, d + q.normal(0, .2, 3) + [0, -.3, 0], (.50 + .23 * r) * float(q.uniform(.85, 1.15)), ('bush_a', 'bush_b')[i % 2], ref=c + np.array([u, v, w - .2]) * r * .7, sway=.3, tint=(.90, 1.0, .84), occ=float(.62 + .36 * (b > -.1)))


def ombra(M, F, C):
    """画面の外に立つ松の木もれ日。木そのものは描かず、石だたみの影だけを焼く"""
    sh = Foliage()
    for i, (x, y, z, q) in enumerate(((16.6, 21.0, 6.4, 2.6), (12.6, 23.4, 6.8, 2.2), (31.2, 20.4, 6.2, 2.2), (36.6, 21.2, 6.6, 2.7), (41.6, 22.6, 6.4, 2.6), (45.6, 25.6, 6.6, 2.4))):   # 影の落ちる場所
        k = z / SUN[2]
        sh.crown((x + SUN[0] * k, y + SUN[1] * k, z), (q, q * .9, .8), ['bush_a'], int(13 * q * q), 1.0, seed=70 + i, core=.22, lobes=7)
    sh.vis = lambda p: 1.0
    n0 = set(bpy.data.objects)
    sh.occluder('occ_arena_front')
    for o in set(bpy.data.objects) - n0:
        o.visible_camera = False


STEPS = [colosseo, gate, forum, piazza, temple, verde, edera, ombra]


def build(M, F, C):
    mats(M)
    for f in STEPS:
        f(M, F, C)
    bl.settle(G)
    trim()


CAMS = {
    'x_tito': ((33, 23.27, 1.5), (33, 26.6, .85), 58, 1),
    'x_pc': ((26.3, 10.5, 3.0), (26.3, 20, 2.75), 44, 0),
    'x_pc_w': ((17, 14.5, 3.0), (18.5, 24, 2.75), 44, 0),
    'x_pc_e': ((40, 14.5, 3.0), (39, 24, 2.75), 44, 0),
}
EYES = [(26.3, y, z) for y in (-6, -10, 2, 6, 9, 13) for z in (3.0, 3.6)] + [(x, 14.5, 3.0) for x in (12, 17, 22, 31, 36, 41, 45)]


# ---------------------------------------------------------------- 遠景
def far(pan, M, layer):
    """遠くの丘と街。目は (28, 20, 2.5)。目が低いので、街は丘の斜面にのせて、屋根が重なって見えるようにする。
    闘技場そのものは近くの形で作るので、ここには描かない"""
    if layer != 'far':
        return
    base, pol, rng = -3.0, pan.pol, pan.rng
    ease = lambda a, b, x: float(np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1)))  # noqa: E731
    hill = ((-50, 19, 58, 170, 470), (-14, 15, 26, 240, 560), (18, 14, 30, 260, 600), (47, 18, 54, 150, 430), (80, 14, 40, 200, 500), (-84, 13, 36, 220, 500))   # 向き・幅(度)・高さ・ふもと・頂の距離

    def alt(az, d):
        return base + d * .010 + sum(h * math.exp(-((az - a) / w) ** 2) * ease(d0, d1, d) for a, w, h, d0, d1 in hill)

    def at(az, d, up=0.0):
        q = pol(az, d); return Vector((q.x, q.y, alt(az, d) + up))
    pan.hills(M, -6, ((6800, 760, .9), (4300, 330, 3.4), (2500, 120, 5.0)))
    D = [3, 60, 110, 150, 200, 250, 300, 360, 420, 480, 560, 700, 1000, 2600]; A = list(range(-96, 97, 4))
    mesh('ground', [tuple(at(a, d)) for d in D for a in A], [(j * len(A) + i, j * len(A) + i + 1, (j + 1) * len(A) + i + 1, (j + 1) * len(A) + i) for j in range(len(D) - 1) for i in range(len(A) - 1)], M['grass'], 'far', smooth=True)
    # 家並み。東の丘は緑が多い
    Q = np.zeros((0, 3)); n = 0
    for i in range(9000):
        if n >= 820:
            break
        az, d = rng.uniform(-90, 90), 125 + 800 * rng.uniform() ** 1.25
        green = math.exp(-((az - 47) / 20) ** 2) * (d < 460)
        if rng.uniform() < green * .72:
            continue
        w, dp, h = rng.uniform(4.5, 9.5), rng.uniform(4, 7.5), rng.uniform(7, 15)
        p = pol(az, d); s_ = (w + dp) * .54
        if len(Q) and (np.hypot(Q[:, 0] - p.x, Q[:, 1] - p.y) < Q[:, 2] + s_).any():
            continue
        Q = np.vstack([Q, [p.x, p.y, s_]]); n += 1
        pan.house(tuple(at(az, d)), w, dp, h, math.radians(-az) + rng.choice([0, math.pi / 2]) + rng.normal(0, .16), M[f'w{rng.integers(6)}'], M[f'roof{rng.integers(2)}'])
    # 丘の上の教会。丸屋根と鐘楼
    for az, d, k in ((-52, 480, 13.0), (-12, 600, 10.0), (20, 640, 11.0), (55, 455, 10.5), (-79, 520, 10.0)):
        q = at(az, d, 3)
        bl.box((q.x - 1.35 * k, q.y - k, q.z - 30), (q.x + 1.35 * k, q.y + k, q.z + 1.15 * k), M['w3'], 'far')
        lathe([(.82 * k, 1.1 * k), (.82 * k, 1.85 * k), (.92 * k, 1.9 * k)] + [(.82 * math.cos(t) * k, (1.9 + .95 * math.sin(t)) * k) for t in np.linspace(0, 1.4, 9)] + [(.14 * k, 3.0 * k), (.14 * k, 3.3 * k), (0, 3.6 * k)], q, M['lead'], 'far', 24)
        for a in range(8):
            c = (a + .5) * math.pi / 4; mesh('w', [(q.x + math.cos(c + e) * .84 * k, q.y + math.sin(c + e) * .84 * k, q.z + z * k) for e, z in ((-.12, 1.25), (.12, 1.25), (.12, 1.70), (-.12, 1.70))], [(0, 1, 2, 3)], M['dark'], 'far')
    for az, d, k in ((-40, 300, 2.8), (-66, 330, 3.0), (-3, 420, 3.0), (31, 390, 2.8), (70, 330, 2.8)):
        q = at(az, d)
        bl.box((q.x - k, q.y - k, q.z - 10), (q.x + k, q.y + k, q.z + 31), M['w2'], 'far')
        for j in range(3):
            z = q.z + 13 + j * 6
            for u in (-.45, .45):
                mesh('bw', [(q.x + (u - .22) * k, q.y - k - .05, z), (q.x + (u + .22) * k, q.y - k - .05, z), (q.x + (u + .22) * k, q.y - k - .05, z + 3.6), (q.x + (u - .22) * k, q.y - k - .05, z + 3.6)], [(0, 1, 2, 3)], M['dark'], 'far')
        mesh('sp', [(q.x + a * k * 1.1, q.y + b * k * 1.1, q.z + 31) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + [(q.x, q.y, q.z + 37)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], M['roof0'], 'far')
    # 東の丘の水道橋のあと
    for i in range(9):
        a0, a1 = 33 + i * 2.6, 33 + (i + 1) * 2.6; p, q = at(a0, 300 + i * 6), at(a1, 306 + i * 6); H = max(p.z, q.z) + 17 - (6 if i in (3, 8) else 0)
        for c in (p, q):
            bl.box((c.x - 1.5, c.y - 2, c.z - 5), (c.x + 1.5, c.y + 2, H), M['ruin'], 'far')
        if i not in (3, 8):
            m_ = (p + q) / 2; w = abs(q.x - p.x) / 2
            v = [(p.x, p.y - 2, H - 7), (p.x, p.y - 2, H)] + [(m_.x + (w - 1.4) * math.cos(t), m_.y - 2, H - 7 + 5 * math.sin(t)) for t in np.linspace(math.pi, 0, 9)] + [(q.x, q.y - 2, H - 7), (q.x, q.y - 2, H)]
            mesh('arc', v, [tuple([1, 0] + list(range(2, 11)) + [11, 12])], M['ruin'], 'far')
    # 木立。手前は帯のように続く茂みと松、丘の上は群れて
    for i in range(84):
        az = -92 + 184 * (i + rng.uniform(0, 1)) / 84; r = rng.uniform(4.2, 8.0)
        pan.tree(at(az, rng.uniform(88, 128), r * .15), r, M, 6, ('tree', 'pine', 'tree')[i % 3])
    for i in range(150):
        near_ = i < 30
        az = -88 + 176 * (i + rng.uniform(0, 1)) / 30 if near_ else (rng.normal(47, 15) if i % 2 else rng.uniform(-88, 88))
        d = rng.uniform(70, 125) if near_ else rng.uniform(130, 430)
        q = at(az, d); k = i % 5
        if k in (0, 3):
            pan.pine(q, rng.uniform(13, 20), rng.uniform(5.5, 8.5), M, 9)
        elif k == 1 or near_:
            pan.cypress(q, rng.uniform(11, 18), rng.uniform(1.4, 2.2), M)
        else:
            pan.tree(q + Vector((0, 0, .5)), rng.uniform(4.0, 6.5), M, 6, ('tree', 'pine')[i % 2])
