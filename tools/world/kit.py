"""街の部品。どの場所でも使える素材と形を、ここに集める。g はまとめ（場所の名前）。
形はどれも当たり判定を持たない。ぶつかる物は、置いた側で rome.cbox / rome.ccyl を足す。
"""
from __future__ import annotations
import math
import os
import numpy as np
import bpy
from mathutils import Vector, Matrix
import bl
import plan
from bl import Wall, box, lathe, tube, sphere, mesh, facade, material
import rome

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.abspath(os.path.join(HERE, '../../public/assets/models'))


def mats(M):
    """rome.mats() に足す、石・れんが・青銅など。同じ名前なら同じ素材を使い回す"""
    m = material
    M['trav'] = m('trav', '#EBDCC0', '#D8C4A0', .7, stain=.45, stain_scale=.25, grain=.05, bump=.2)          # 明るい石灰石
    M['trav_d'] = m('trav_d', '#CDB999', '#B49E7C', .8, stain=.50, stain_scale=.30, grain=.07, bump=.25)
    M['marble'] = m('marble', '#F7F1E6', '#E9DFCD', 1.6, stain=.30, grain=.03)
    M['bronze'] = m('bronze', '#5E8C7B', '#46705F', 1.5, stain=.35, grain=.06)                             # 緑青のふいた青銅
    M['ruin'] = m('ruin', '#E9CDA0', '#D0AC7C', .35, stain=.55, stain_scale=.16, grain=.10, bump=.3)          # 遺跡の外壁
    M['ruin_d'] = m('ruin_d', '#CDAC82', '#A98A62', .35, stain=.55, stain_scale=.16, grain=.10, bump=.3)
    M['brick'] = m('brick', '#D9A273', '#C08355', .6, stain=.55, stain_scale=.25, grain=.10, wear='#E6CBA4', wear_amt=.55, bump=.3)
    M['brick_d'] = m('brick_d', '#B98058', '#9F6843', .6, stain=.55, stain_scale=.25, grain=.10, wear='#CDB08A', wear_amt=.4, bump=.3)
    M['sand'] = m('sand', '#EBD3A0', '#DFC28A', .5, stain=.25, grain=.08)
    M['basalt'] = m('basalt', '#55505C', '#45404C', 1.4, stain=.2, grain=.08)
    M['trunk'] = m('trunk', '#8A6248', '#6B4A36', 2.0, stretch=(1, 1, .3), stain=.25, grain=.12)
    M['earth'] = m('earth', '#B99A6C', '#9C7F55', .8, stain=.4, grain=.12)
    M['flame'] = glow('flame', (1.0, .50, .12), 2.2)      # 焼き込みでも光って見える（自分では照らさない）
    M['glow'] = glow('glow', (1.0, .72, .40), 1.3)        # 灯りのついた窓・街灯
    return M


def reset():
    _kit.clear()


def glow(name, col, k):
    """自分で光って見える素材。まわりを照らすのは、別に置く lamp_light の役目"""
    if name in bl._mats:
        return bl._mats[name]
    m = material(name, '#000000', stain=0, grain=0)
    t = m.node_tree
    out = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL')
    src = out.inputs[0].links[0].from_socket
    e, a = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeAddShader')
    e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = k
    t.links.new(src, a.inputs[0]); t.links.new(e.outputs[0], a.inputs[1]); t.links.new(a.outputs[0], out.inputs[0])
    m['emit'] = k; m['emit_color'] = tuple(col)
    return m


def lamp_light(p, watt=60, color=(1.0, .52, .22), size=.12):
    """たいまつや街灯の、まわりを照らす光（焼き込みにも入る）"""
    # ローマのほかの街では、まわりの光（amb）として焼く。犬の影が、灯りの明るさまで消してしまわないように
    L = bpy.data.lights.new('lamp', 'POINT'); L.energy = watt; L.color = color; L.shadow_soft_size = size
    o = bpy.data.objects.new('lamp', L); o.location = p; bpy.context.scene.collection.objects.link(o)
    return o


def place(objs, p, yaw=0.0, s=1.0):
    """原点に作った形を、向きを変えて置く（頂点は、場所ができあがったあとに街の座標へ直る）"""
    m = Matrix.Translation(p) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Scale(s, 4)
    for o in objs if isinstance(objs, (list, tuple)) else [objs]:
        o.matrix_world = m @ o.matrix_world
    return objs


# ---------------------------------------------------------------- 卓
def chess_table(x, y, M, g, top='stone', legs='stone', seats=('stool', 'stool'), collide=True):
    """チェスの卓。天板の高さ .578、席は南北 1.06m（どこでも同じ構図で座れるように、この寸法は変えない）。
    seats=(南, 北) は 'stool'（丸いす .40）・'drum'（柱の輪切り .50。小さな相手がのる）・None（地面にすわる）"""
    if legs == 'stone':
        lathe([(0, 0), (.34, 0), (.34, .05), (.26, .09), (.13, .16), (.10, .28), (.12, .38), (.22, .46), (.36, .50), (0, .50)], (x, y, 0), M[top], g, 18)
    else:  # カフェの鉄の脚
        lathe([(0, 0), (.30, 0), (.30, .025), (.05, .07), (.038, .47), (.17, .50), (0, .50)], (x, y, 0), M['iron'], g, 14)
    box((x - .60, y - .60, .50), (x + .60, y + .60, .575), M[top], g, bevel=.022)
    mesh('tabletop', [(x - .47, y - .47, .577), (x + .47, y - .47, .577), (x + .47, y + .47, .577), (x - .47, y + .47, .577)], [(0, 1, 2, 3)], M['i_table'], g, uvs=rome.UVQ)
    for sy, kind in zip((-1, 1), seats):
        q = (x, y + sy * 1.06, 0)
        if kind == 'drum':
            lathe([(0, 0), (.33, 0), (.35, .04), (.345, .46), (.32, .50), (0, .50)], q, M['trav'], g, 16)
        if kind != 'stool':
            continue
        lathe([(0, 0), (.17, 0), (.18, .03), (.15, .06), (.13, .24), (.20, .29), (.225, .31), (.225, .335), (.20, .35), (0, .35)], q, M['wood'], g, 16)
        lathe([(.20, .35), (.205, .375), (.17, .395), (0, .40)], q, M['red' if sy < 0 else 'blue'], g, 16)
    if collide:
        rome.ccyl((x, y), .74)
        for sy, kind in zip((-1, 1), seats):
            if kind:
                rome.ccyl((x, y + sy * 1.06), .36 if kind == 'drum' else .24)


# ---------------------------------------------------------------- 門・柱・遺跡
def arch_gate(cx, cy, M, g, w=9.6, d=2.0, H=6.6, mid=(3.8, 4.8), side=(1.5, 3.1), mat='trav'):
    """凱旋門ふうの門。まん中の口は 幅 mid[0]・高さ mid[1]。左右の小さい口は通れない（当たり判定は足す）"""
    m0, m1 = w / 2 - mid[0] / 2, w / 2 + mid[0] / 2
    q = (m0 - side[0]) / 2
    op = [dict(u0=q, u1=q + side[0], v0=0, v1=side[1], arch=side[0] / 2, depth=.55), dict(u0=m0, u1=m1, v0=0, v1=mid[1], arch=mid[0] / 2, depth=d / 2, sill=False),
          dict(u0=w - q - side[0], u1=w - q, v0=0, v1=side[1], arch=side[0] / 2, depth=.55)]
    for o, n in (((cx - w / 2, cy - d / 2, 0), (0, -1, 0)), ((cx + w / 2, cy + d / 2, 0), (0, 1, 0))):
        W = Wall(o, n)
        facade(W, w, H, op, M[mat], g)
        for a in (op[0], op[2]):  # 閉じた口の奥
            W.quad((a['u0'], a['u1']), (0, a['v1']), -.55, M['trav_d'], g)
        W.box((-.10, w + .10), (H - 1.75, H - 1.45), (0, .26), M[mat], g, bevel=.03)
        W.box((-.05, w + .05), (H - 1.45, H - 1.36), (0, .14), M['trav_d'], g)
        W.box((-.16, w + .16), (H - .30, H), (0, .32), M[mat], g, bevel=.04)
        for u in (q / 2, (q + side[0] + m0) / 2, w - (q + side[0] + m0) / 2, w - q / 2):  # 付け柱
            W.box((u - .26, u + .26), (0, .55), (0, .48), M[mat], g, bevel=.02)
            lathe([(.20, .55), (.20, .62), (.155, .68), (.135, H - 2.25), (.17, H - 2.18), (.21, H - 1.90), (.22, H - 1.75)], W.p(u, 0, .25), M[mat], g, 12)
            W.box((u - .20, u + .20), (H - 1.36, H - .30), (0, .22), M[mat], g, bevel=.02)
        for a in (op[0], op[2]):  # 円い浮き彫り
            c = (a['u0'] + a['u1']) / 2
            o_ = lathe([(.46, 0), (.46, .06), (.38, .08), (.36, .03), (0, .03)], (0, 0, 0), M[mat], g, 20)
            o_.matrix_world = Matrix.Translation(W.p(c, side[1] + .80, 0)) @ Vector(W.n).to_track_quat('Z', 'Y').to_matrix().to_4x4()
        # まん中の口のふち石
        pi, po = bl.arch_pts(m0, m1, mid[1] - mid[0] / 2, mid[0] / 2, 16), bl.arch_pts(m0 - .34, m1 + .34, mid[1] - mid[0] / 2, mid[0] / 2 + .34, 16)
        v, f = [], []
        for a, b in zip(pi, po):
            v += [W.p(*a, .10), W.p(*b, .10), W.p(*b, 0), W.p(*a, -.02)]
        for i in range(16):
            a, b = i * 4, i * 4 + 4
            f += [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1), (a + 3, a, b, b + 3)]
        mesh('archivolt', v, f, M[mat], g)
        W.box((w / 2 - .22, w / 2 + .22), (mid[1] - .10, mid[1] + .55), (0, .22), M[mat], g, bevel=.03)
    for s in (-1, 1):
        x = cx + s * w / 2
        mesh('gate_side', [(x, cy - s * d / 2, 0), (x, cy + s * d / 2, 0), (x, cy + s * d / 2, H), (x, cy - s * d / 2, H)], [(0, 1, 2, 3)], M[mat], g)
        rome.cbox((cx + s * mid[0] / 2, cy - d / 2 - .5), (cx + s * (w / 2 + .1), cy + d / 2 + .5))
    mesh('gate_top', [(cx - w / 2, cy - d / 2, H), (cx + w / 2, cy - d / 2, H), (cx + w / 2, cy + d / 2, H), (cx - w / 2, cy + d / 2, H)], [(0, 1, 2, 3)], M[mat], g)


def column(x, y, h, M, g, r=.42, top=True, mat='trav', seg=14, collide=True):
    """円柱。top=False なら、上が欠けた柱"""
    box((x - r * 1.6, y - r * 1.6, 0), (x + r * 1.6, y + r * 1.6, .28), M[mat], g, bevel=.03)
    pr = [(r * 1.35, .28), (r * 1.42, .35), (r * 1.35, .42), (r * 1.08, .50), (r, .60), (r * .97, h * .5), (r * .87, h)]
    flute = lambda a, z: .035 * math.cos(a * seg) if z > .55 else 0  # noqa: E731
    if top:
        pr += [(r * 1.0, h + .04), (r * .95, h + .10), (r * 1.35, h + .40)]
        lathe(pr, (x, y, 0), M[mat], g, seg)
        box((x - r * 1.5, y - r * 1.5, h + .40), (x + r * 1.5, y + r * 1.5, h + .58), M[mat], g, bevel=.03)
    else:
        n, v, f = seg, [], []
        for i, (rr, z) in enumerate(pr):
            for k in range(n):
                a = 2 * math.pi * k / n
                zz = z + (.30 * math.sin(a + x * 3) + .14 * math.sin(3 * a + y) if i == len(pr) - 1 else 0)
                v.append((x + math.cos(a) * rr, y + math.sin(a) * rr, zz))
        for i in range(len(pr) - 1):
            f += [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for k in range(n)]
        v.append((x, y, h - .12)); f += [((len(pr) - 1) * n + k, (len(pr) - 1) * n + (k + 1) % n, len(v) - 1) for k in range(n)]
        bl.sharp(mesh('column', v, f, M[mat], g, smooth=True), 38)
    if collide:
        rome.ccyl((x, y), r * 1.7)


def drum(x, y, M, g, r=.42, h=.7, lying=False, yaw=0.0, mat='trav', collide=True):
    """落ちた柱の輪切り。lying=True なら横だおし。立っていれば、上に座れる台になる"""
    o = lathe([(0, 0), (r * .94, 0), (r, .04), (r * .985, h - .04), (r * .92, h), (0, h)], (0, 0, 0), M[mat], g, 16)
    if lying:
        o.matrix_world = Matrix.Translation((x, y, r * .97)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'Y')
        if collide:
            for t in np.linspace(r * .6, h - r * .6, max(2, int(h / r))):
                rome.ccyl((x + math.cos(yaw) * t, y + math.sin(yaw) * t), r)
    else:
        o.matrix_world = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(yaw, 4, 'Z')
        if collide:
            rome.ccyl((x, y), r)
    return o


def rubble(x, y, M, g, n=5, spread=.8, s=.22, seed=0, mat='trav'):
    """大理石のかけら。低いので当たり判定はつけない"""
    r = np.random.default_rng(seed)
    for _ in range(n):
        a, q, k = r.uniform(0, 6.28), spread * math.sqrt(r.uniform()), s * r.uniform(.5, 1.2)
        o = box((-k * .6, -k * .45, 0), (k * .6, k * .45, k * r.uniform(.45, .9)), M[mat], g, bevel=k * .12, seg=1)
        o.matrix_world = Matrix.Translation((x + math.cos(a) * q, y + math.sin(a) * q, -.02)) @ Matrix.Rotation(r.uniform(0, 6.28), 4, 'Z') @ Matrix.Rotation(r.uniform(-.25, .25), 4, 'X')


def viaduct(x, y0, y1, M, g, top=3.2, w=1.5, foot=-.1, span=4.05, mat='brick', west=False):
    """城へつづく高い通路（パッセット）。x が西の面。見えるのは東の面なので、西側は west=True のときだけ作る"""
    L = y1 - y0
    n = max(1, round(L / span)); s = L / n
    for px, nn in ((x + w, (1, 0, 0)), (x, (-1, 0, 0)))[:2 if west else 1]:
        W = Wall((px, y0 if nn[0] > 0 else y1, foot), nn)
        op = [dict(u0=(i + .5) * s - 1.28, u1=(i + .5) * s + 1.28, v0=0, v1=2.35 - foot, arch=1.28, depth=.7) for i in range(n)]
        facade(W, L, top - foot, op, M[mat], g)
        for o in op:
            W.quad((o['u0'], o['u1']), (0, o['v1']), -.7, M['brick_d'], g)
        W.box((0, L), (top - foot - .30, top - foot - .14), (0, .10), M['trav'], g)
    mesh('viaduct_top', [(x, y0, top), (x + w, y0, top), (x + w, y1, top), (x, y1, top)], [(0, 1, 2, 3)], M['trav_d'], g)
    Ws = Wall((x, y0, foot), (0, -1, 0)); Ws.quad((0, w), (0, top - foot), 0, M[mat], g)
    k = int(L / 1.3)
    for i in range(k):
        y = y0 + (i + .5) * L / k
        for px in (x + .13, x + w - .13):
            box((px - .13, y - .38, top), (px + .13, y + .38, top + .66), M[mat], g, bevel=.03, seg=1)


def ring_wall(c, r, z0, z1, mat, g, a0=0, a1=360, n=64, name='ring'):
    """円い壁。外向きの面だけ（z1<z0 にすると内向き）"""
    v, f = [], []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        v += [(c[0] + math.cos(a) * r, c[1] + math.sin(a) * r, z0), (c[0] + math.cos(a) * r, c[1] + math.sin(a) * r, z1)]
    for i in range(n):
        f.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
    o = mesh(name, v, f, mat, g, smooth=True)
    return o


def merlons(c, r, z, mat, g, n=40, a0=0, a1=360, w=.95, h=.85, t=.48, bevel=.05):
    """円い塔の上のぎざぎざ（城の歯）"""
    for i in range(n):
        a = math.radians(a0 + (a1 - a0) * (i + .5) / n)
        o = box((-t / 2, -w / 2, 0), (t / 2, w / 2, h), mat, g, bevel=bevel, seg=1)
        o.matrix_world = Matrix.Translation((c[0] + math.cos(a) * r, c[1] + math.sin(a) * r, z)) @ Matrix.Rotation(a, 4, 'Z')


PADS = ((0, 0, .52, .44), (-.56, .52, .21, .27), (-.20, .80, .21, .28), (.20, .80, .21, .28), (.56, .52, .21, .27))  # 肉球: 横, 縦, 半径2つ


def paw_mark(W, u, v, s, M, g, d=.0, mat='basalt'):
    """壁や扉に彫った肉球。戻り値は5つの形（まん中、左から4つの指）"""
    out = []
    for x, y, a, b in PADS:
        o = sphere((0, 0, 0), 1, M[mat], g, 18, 10, (a * s, .07, b * s))
        o.matrix_world = Matrix.Translation(W.p(u + x * s, v + y * s, d)) @ Vector(-W.n).to_track_quat('Y', 'Z').to_matrix().to_4x4()
        out.append(o)
    return out


# ---------------------------------------------------------------- 像
_frozen = {}


def _freeze(who, clip, t, tris):
    """本物の犬のモデルを、動きの1こまで固めて粗くした形（高さ1、足もとが原点、yaw=0 で南を向く）"""
    key = f'{who}_{clip}_{int(t * 100)}_{tris}_w5'  # 末尾は溶接の幅(.0005)。変えたら作り直される
    if key in _frozen:
        return _frozen[key]
    src = os.path.join(MODELS, who + '.glb')
    p = os.path.join(HERE, '.cache', f'statue_{key}.npz')
    if os.path.exists(p) and os.path.getmtime(p) > os.path.getmtime(src):
        z = np.load(p); _frozen[key] = (z['v'], z['f']); return _frozen[key]
    n0, a0 = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=src)
    obs = list(set(bpy.data.objects) - n0)
    arm = next(o for o in obs if o.type == 'ARMATURE')
    act = next((a for a in bpy.data.actions if a not in a0 and a.name.split('_' + who)[0].startswith(clip)), None)
    for tr in list(arm.animation_data.nla_tracks) if arm.animation_data else []:
        tr.mute = tr.name != clip
    if act:
        arm.animation_data_create(); arm.animation_data.action = act
        try:
            arm.animation_data.action_slot = act.slots[0]
        except Exception:
            pass
    fr = 1 + t * bpy.context.scene.render.fps
    bpy.context.scene.frame_set(int(fr), subframe=fr % 1)
    dg = bpy.context.evaluated_depsgraph_get()
    V, Fc = [], []
    for o in obs:
        if o.type != 'MESH' or o.name.lower().startswith('icosphere'):
            continue
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
        me.transform(o.matrix_world)
        k = len(V)
        V += [tuple(v.co) for v in me.vertices]; Fc += [tuple(k + i for i in q.vertices) for q in me.polygons]
        bpy.data.meshes.remove(me)
    for o in obs:
        bpy.data.objects.remove(o)
    me = bpy.data.meshes.new('st'); me.from_pydata(V, [], Fc)
    o = bpy.data.objects.new('st', me); bpy.context.scene.collection.objects.link(o)
    import bmesh
    # 広く溶接すると、まぶたや口の薄い所で3枚以上の面が辺を分け合い、そこを減らせずに体のほうがつぶれる
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0005); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    md = o.modifiers.new('d', 'DECIMATE'); md.ratio = min(1, tris / max(1, len(me.polygons)))
    bl.apply_mods(o)
    v = np.array([q.co[:] for q in o.data.vertices], np.float32); f = np.array([q.vertices[:3] for q in o.data.polygons], int)
    v[:, 2] -= v[:, 2].min()
    v /= np.ptp(v[:, 2])
    bpy.data.objects.remove(o)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    np.savez_compressed(p, v=v, f=f)
    _frozen[key] = (v, f)
    return _frozen[key]


def dog_statue(p, yaw, h, M, g, mat='marble', who='frank', clip='idle', t=0.0, tris=900, wings=True):
    """犬の像。wings=True なら羽つき（天使の橋の像、城のてっぺん）。p は台の上面、h は耳の先までの高さ"""
    v, f = _freeze(who, clip, t, tris)
    out = [mesh('statue', v, f, M[mat], g, smooth=True)]
    if wings:
        for k in (-1, 1):
            for i, (a, L) in enumerate(((72, .66), (60, .66), (48, .58), (35, .48), (21, .37), (6, .26))):
                q = math.radians(a)
                c = (k * (.11 + math.cos(q) * L * .50), .19 + .012 * i, .54 + math.sin(q) * L * .50)
                o = sphere((0, 0, 0), L * .52, M[mat], g, 8, 6, (1, .13, .18))
                o.matrix_world = Matrix.Translation(c) @ Matrix.Rotation(-q if k > 0 else q, 4, 'Y')
                out.append(o)
    return place(out, p, yaw, h)


_kit = {}


def piece(kind, p, h, M, g, mat='marble', yaw=0.0, tris=700):
    """チェスの駒の彫刻。kind = p n b r q k、h は高さ"""
    if not _kit:
        n0 = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, 'pieces.glb'))
        new = set(bpy.data.objects) - n0
        for o in new:
            if o.type == 'MESH':
                w = o.matrix_world
                v = np.array([(w @ q.co)[:] for q in o.data.vertices], np.float32)
                _kit[o.name.lower().split('.')[0]] = (v, [tuple(q.vertices) for q in o.data.polygons])
        for o in new:
            bpy.data.objects.remove(o)
    v, f = _kit[kind]
    v = v - [0, 0, v[:, 2].min()]
    o = mesh('piece', v / v[:, 2].max(), f, M[mat], g, smooth=True)
    if len(f) > tris:
        md = o.modifiers.new('d', 'DECIMATE'); md.ratio = tris / len(f); bl.apply_mods(o)
    return place(o, p, yaw, h)


# ---------------------------------------------------------------- 木と草（葉は F のカード。幹だけが形になる）
def round_tree(F, x, y, M, g, h=5.0, r=2.0, z=0.0, seed=1, cards=None, cells=('bush_a', 'bush_b'), tint=(1, 1, 1), collide=True):
    """まるい並木（すずかけ・やまもも風）。h は木の高さ、r は樹冠の半径"""
    tube([(x, y, z - .1), (x + .05, y, z + h * .30), (x - .05, y + .05, z + h * .55), (x, y, z + h * .78)], .15, M['trunk'], g, 8, taper=(1.35, .6))
    for k in range(4):
        a = seed + k * 1.6
        tube([(x, y, z + h * .46), (x + math.cos(a) * r * .5, y + math.sin(a) * r * .5, z + h - r * 1.05)], .06, M['trunk'], g, 5, taper=(1, .5))
    F.crown((x, y, z + h - r * .86), (r, r * .96, r * .86), list(cells), cards or int(34 * r * r + 40), .50 + .24 * r, seed=seed, core=.70, tint=tint, lobes=7)
    if collide:
        rome.ccyl((x, y), .30)


def stone_pine(F, x, y, M, g, h=9.0, r=3.4, z=0.0, seed=1, cards=None, lean=.0, collide=True):
    """かさ松。ローマの空の形"""
    tx = x + lean
    P = [(x, y, z - .1), (x + lean * .2, y, z + h * .25), (x + lean * .7, y + .06, z + h * .55), (tx, y, z + h * .84)]
    tube(P, .22 * (h / 9) ** .8, M['trunk'], g, 9, taper=(1.35, .62))
    for k in range(6):
        a = seed + k * 1.05
        tube([(tx - lean * .1, y, z + h * .70), (tx + math.cos(a) * r * .34, y + math.sin(a) * r * .34, z + h * .82), (tx + math.cos(a) * r * .68, y + math.sin(a) * r * .68, z + h * .90)], .075, M['trunk'], g, 5, taper=(1, .4))
    F.crown((tx, y, z + h * .945), (r, r * .96, r * .30), ['bush_a', 'bush_b', 'olive_a'], cards or int(16 * r * r + 40), .55 + .16 * r, seed=seed, core=.70, tint=(.80, .92, .78), lobes=9)
    if collide:
        rome.ccyl((x, y), .42)


def cypress(F, x, y, M, g, h=6.0, r=.62, z=0.0, seed=1, cards=None, collide=True):
    """糸杉。細長い炎の形"""
    q = np.random.default_rng(seed)
    n = cards or int(16 * h)
    tube([(x, y, z - .1), (x, y, z + h * .2)], .10, M['trunk'], g, 7)
    prof = lambda t: r * np.interp(t, [0, .06, .25, .5, .75, .92, 1], [.45, .85, 1, .86, .56, .26, .05])  # noqa: E731
    for i in range(n):
        t = (i + .5) / n
        a = i * 2.39996
        rr = prof(t) * q.uniform(.80, 1.02)
        d = np.array([math.cos(a), math.sin(a), .35])
        F.card((x + d[0] * rr, y + d[1] * rr, z + .12 + h * t), d + q.normal(0, .22, 3) + np.array([0, -.25, .1]), q.uniform(.55, .80) * (1.1 - .4 * t), 'bush_a', ref=(x, y, z + h * t - .2), sway=.15 + .35 * t, tint=(.58, .74, .60), occ=.66 + .34 * t)
    for t in (.10, .28, .47, .65, .82):
        F.cores.append((np.array([x, y, z + .12 + h * t]), np.array([prof(t) * .80, prof(t) * .80, h * .14]), (.60, .76, .62)))
    if collide:
        rome.ccyl((x, y), r * .75)


def verge(F, x0, x1, y0, y1, n, seed=0, cells=('grass', 'grass', 'daisy'), h=(.18, .30), tint=(1, 1, 1)):
    """草むら。低い草と花を、四角の中に散らす"""
    r = np.random.default_rng(seed)
    for i in range(n):
        x, y = r.uniform(x0, x1), r.uniform(y0, y1)
        s = r.uniform(*h)
        F.card((x, y, s * .44), (r.normal(0, .3), -1, .18), s, cells[int(r.integers(len(cells)))], ref=(x, y, -.3), sway=.5, tint=tint)


# ---------------------------------------------------------------- 小物
def street_lamp(x, y, M, g, h=2.7, collide=True, lit=False):
    """鋳鉄の街灯"""
    lathe([(.17, 0), (.17, .08), (.12, .14), (.10, .42), (.055, .52), (.042, h - .55), (.075, h - .50), (.03, h - .44), (.03, h - .36)], (x, y, 0), M['iron'], g, 10)
    lathe([(.05, h - .36), (.10, h - .33), (.145, h - .02), (.145, h)], (x, y, 0), M['glow' if lit else 'ivory'], g, 6, smooth=False)
    lathe([(.18, h), (.16, h + .04), (.05, h + .16), (.035, h + .22), (0, h + .26)], (x, y, 0), M['iron'], g, 6, smooth=False)
    if collide:
        rome.ccyl((x, y), .20)


def parapet(a, b, M, g, h=.62, t=.32, mat='trav'):
    """低い石の手すり壁。a→b"""
    a, b = Vector((*a[:2], 0)), Vector((*b[:2], 0))
    L, yaw = (b - a).length, math.atan2(b.y - a.y, b.x - a.x)
    o1 = box((0, -t / 2, -.05), (L, t / 2, h), M[mat], g, bevel=.02)
    o2 = box((-.03, -t / 2 - .06, h), (L + .03, t / 2 + .06, h + .13), M[mat], g, bevel=.03)
    place([o1, o2], a, yaw)


def rail(a, b, M, g, h=.62, t=.32, mat='trav', cap=.13):
    """parapet と同じ手すり壁を、坂や橋の地面にそって曲げた物。a→b。高さは自分で地面から測るので、bl.raised の中では使わない"""
    a, b = np.array(a[:2], float), np.array(b[:2], float)
    L = float(np.linalg.norm(b - a)); d = (b - a) / L; o = np.array([-d[1], d[0]])
    S = [(a + d * L * i / n, plan.ground(*(a + d * L * i / n))) for n in [max(1, math.ceil(L / .5))] for i in range(n + 1)]
    for lo, hi, w in ((-.05, h, t / 2), (h, h + cap, t / 2 + .06)):
        P, F = [], []
        for p, z in S:
            P += [(*(p + o * s * w), z + e) for s, e in ((-1, lo), (-1, hi), (1, hi), (1, lo))]
        for i in range(len(S) - 1):
            k = i * 4
            F += [(k, k + 4, k + 5, k + 1), (k + 1, k + 5, k + 6, k + 2), (k + 2, k + 6, k + 7, k + 3)]
        F += [(0, 1, 2, 3), (len(P) - 1, len(P) - 2, len(P) - 3, len(P) - 4)]
        mesh('rail', P, F, M[mat], g)


def steps(M, g, mat='trav', which=None):
    """plan.GROUND の階段に、明るい石のふちを付ける。遠くからも段だと分かる。which は GROUND の番号（無ければ、ぜんぶの階段）"""
    for i, q in enumerate(plan.GROUND):
        if not q.get('steps') or (which is not None and i not in which):
            continue
        x0, x1, y0, y1 = q['rect']
        for (a, b, z), up in ((s, s[2] > plan._along(q['h'], s[0])) for s in plan._treads(q)):
            u0, u1 = (a - .03, a + .09) if up else (b - .09, b + .03)
            p0, p1 = ((u0, y0, z - .06), (u1, y1, z + .012)) if q['axis'] == 'x' else ((x0, u0, z - .06), (x1, u1, z + .012))
            box(p0, p1, M[mat], g, skip='-z')


def bunting(C, a, b, sag=.5, n=14, start=0, h=.33):
    """緑・白・赤の三角旗"""
    a, b = np.array(a, float), np.array(b, float)
    P = [a + (b - a) * t + np.array([0, 0, -4 * sag * t * (1 - t)]) for t in np.linspace(0, 1, n * 2 + 1)]
    C.string(P)
    for i in range(n):
        C.pennant(P[2 * i], P[2 * i + 2], h, ['#3E9457', '#FBF6EA', '#D3453B'][(i + start) % 3])


def torch(x, y, z, M, g, h=1.4, watt=70, stand=True):
    """かがり火の台。炎そのものはゲームの側でゆらす（火の根もとの位置を返す）"""
    if stand:
        lathe([(.22, 0), (.22, .04), (.10, .10), (.05, .55 * h), (.06, h - .25), (.26, h - .05), (.24, h), (.10, h - .06), (0, h - .06)], (x, y, z), M['iron'], g, 12)
    if watt:
        lamp_light((x, y, z + h + .35), watt)
    return x, y, z + h
