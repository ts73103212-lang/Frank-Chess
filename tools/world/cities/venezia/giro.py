"""舟の旅（場所を移る間に見せる絵）。使い方: CITY=venezia python cities/venezia/giro.py
  venezia_giro.webp   岸の家なみ。左右がつながる
  venezia_barca.webp  レモがこぎ、フランクが乗ったゴンドラ
どちらも背景は透明。動きは src/cities/venezia/ride.ts。
"""
import math
import os
import re
import sys
import numpy as np
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')))
import bpy  # noqa: E402
import bl  # noqa: E402
import plan  # noqa: E402
import rome  # noqa: E402
import kit  # noqa: E402
from bl import Wall, box, mesh  # noqa: E402
from mathutils import Euler, Matrix, Vector  # noqa: E402
from PIL import Image  # noqa: E402

K = plan.load('comune')
G = 'giro'
PUB = os.path.abspath(os.path.join(plan.HERE, '../../public/assets'))
WIDE = 25.2                                          # 1めぐりの長さ(m)


def scena():
    bl.reset(); rome.COLLIDERS.clear(); rome.POINTS.clear(); rome._area[0] = G; rome.COLLIDERS[G], rome.POINTS[G] = [], {}
    M = rome.mats(); kit.mats(M); kit.reset(); K.begin(M, G)
    F, C = rome.Foliage('day'), rome.Cloth('day')
    return M, F, C


def luce():
    s = bpy.context.scene
    for o in list(s.objects):
        if o.type in ('LIGHT', 'CAMERA'):
            bpy.data.objects.remove(o)
    sun = bpy.data.lights.new('s', 'SUN'); sun.energy = 3.6; sun.color = (1, .87, .70); sun.angle = .02
    o = bpy.data.objects.new('s', sun); o.rotation_euler = Euler((math.radians(48), 0, math.radians(-28))); s.collection.objects.link(o)
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.60, .74, .92, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .85


def scatta(name, cx, cz, wide, w, h, spp, tilt=0.0, q=82):
    s = bpy.context.scene
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = wide if w >= h else wide * h / w; c.clip_end = 200
    o = bpy.data.objects.new('c', c); a = math.radians(tilt); d = 40
    o.location = (cx, -d * math.cos(a), cz + d * math.sin(a)); o.rotation_euler = Euler((math.pi / 2 - a, 0, 0)); s.collection.objects.link(o); s.camera = o
    s.render.engine = 'CYCLES'; s.cycles.samples = spp; s.cycles.use_denoising = False; s.cycles.max_bounces = 4
    s.render.film_transparent = True; s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w * 2, h * 2, 100
    s.view_settings.view_transform = 'Standard'; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
    p = os.path.join(plan.CACHE if hasattr(plan, 'CACHE') else '/tmp', f'{name}.png'); s.render.filepath = p
    bpy.ops.render.render(write_still=True)
    im = Image.open(p).resize((w, h), Image.LANCZOS)
    out = os.path.join(PUB, 'textures', f'venezia_{name}.webp'); im.save(out, quality=q, method=6)
    print(name, im.size, os.path.getsize(out) // 1024, 'KB')


def giro(spp):
    M, F, C = scena()
    x = 0.0
    r = np.random.default_rng(3)
    for i, (w, h, m) in enumerate(((5.4, 6.4, 'rosso_v'), (4.6, 5.5, 'crema_v'), (6.0, 7.2, 'rosa_v'), (4.4, 5.9, 'verde_v'), (4.8, 6.6, 'ocra_v'))):
        W = Wall((x, 0, 0), (0, -1, 0)); c = w / 2
        ho = [K.portale(W, c if i % 2 else 1.1, 1.0, 1.95, M, G, ('verde', 'bruno', 'azzurro')[i % 3], arch=.35)]
        for u in ((c - 1.55, c + 1.55) if i % 2 else (w - 1.3, w - 2.7)):
            ho.append(K.finestra(W, u, .75, .72, 1.15, M, G, mat=('verde', 'azzurro', 'bruno')[i % 3], k=i))
        if i % 2 == 0:
            ho += K.polifora(W, c, 3.45, 3, .62, 1.55, M, G, F, k=i, seed=i)
        else:
            ho += [K.finestra(W, u, 3.4, .78, 1.3, M, G, mat=('bruno', 'verde')[i % 2], k=i + 1) for u in (c - 1.4, c, c + 1.4)]
        K.casa(M, G, (x, 0), (0, -1), w, h, ho, m, base=-.9)
        K.camino(M, G, x + w * .7, 1.2, h + .3, 1.5, mat=m)
        for u in r.uniform(.5, w - .5, 2):
            K.palo(M, x + u, -.8, 2.0, b=('blu', 'red')[i % 2])
        x += w
    assert abs(x - WIDE) < 1e-6, x
    K.lungo(lambda a, b: K.slab((a, -.45, -.95), (b, 0, -.42), M['istria'], .02), 0, WIDE, 4)
    with bl.raised(-.42, F, C):
        K.vaso(M, F, 4.9, -.25, 'geranium', r=.2, h=.34, n=16, seed=1); K.vaso(M, F, 15.4, -.25, ('boug_a', 'boug_b'), r=.2, h=.34, n=16, seed=2)
    # となりへはみ出す屋根や旗のために、左右にもう一回ずつ
    bl.settle(G)
    if F.cards:
        F.light([o for o in bpy.context.scene.objects if o.type == 'MESH'], plan.sun('day')); F.to_blender(os.path.join(plan.HERE, 'src', 'foliage.png'), 'fg')
    src = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for s in (-1, 1):
        for o in src:
            q = o.copy(); q.matrix_world = Matrix.Translation((s * WIDE, 0, 0)) @ o.matrix_world; bpy.context.scene.collection.objects.link(q)
    luce()
    scatta('giro', WIDE / 2, 3.75, WIDE, 1512, 564, spp)


def tinta(img, base='tito', D='#0d0c10', Mm='#37343d', L='#fbf8f2'):
    """src/characters/coat.ts の dye と同じ染め方（目と鼻は、そのまま）"""
    n = img.size[0] * img.size[1]; a = np.empty(n * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(-1, 4)
    H = lambda s: np.array([int(s[i:i + 2], 16) / 255 for i in (1, 3, 5)])  # noqa: E731
    st = lambda p, q, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - p) / (q - p), 0, 1))  # noqa: E731
    c = a[:, :3]; hi, lo = c.max(1), c.min(1); d = np.maximum(hi - lo, 1e-6); sat = d / np.maximum(hi, 1e-6)
    R, Gg, Bb = c.T
    hue = np.where(hi == R, ((Gg - Bb) / d) % 6, np.where(hi == Gg, (Bb - R) / d + 2, (R - Gg) / d + 4)) * 60
    pink = ((hue > 335) | (hue < 9)) * st(.16, .34, sat) * st(.32, .55, hi); eye = st(50, 62, hue) * st(178, 160, hue) * st(.22, .4, sat)
    k = np.where(hi - lo < .02, 0, np.maximum(pink, eye))[:, None]
    y = (c * [.3, .55, .15]).sum(1); t = np.where(y < .5, st(.06, .5, y), st(.5, .93, y))[:, None]
    A, B = np.where((y < .5)[:, None], H(D), H(Mm)), np.where((y < .5)[:, None], H(Mm), H(L))
    a[:, :3] = (A + (B - A) * t) * (1 - k) + c * k
    img.pixels.foreach_set(a.ravel()); img.update()


def occhi(o, arm):
    """とじて笑う、ねこの目。まぶたの丸みにそって、線を1本ずつ引く"""
    V = np.array([v.co for v in o.data.vertices]); m = bl.material('occhio', '#1A1418', '#1A1418', 1, stain=0, grain=0)
    bpy.context.view_layer.update()
    for s in (-1, 1):
        q = V[V[:, 0] * s > 0]; c = (q.min(0) + q.max(0)) / 2; R = float(q[:, 0].max() - q[:, 0].min()) / 2 * 1.10
        P_ = []
        for t in np.linspace(-1, 1, 9):
            a, e = t * .85, .22 - .50 * t * t
            P_.append(o.matrix_world @ Vector((c[0] + math.sin(a) * math.cos(e) * R, c[1] - math.cos(a) * math.cos(e) * R, c[2] + math.sin(e) * R)))
        bl.tube(P_, .013, m, 'giro', 6)


def attore(name, anim, frame, at, yaw, k=1.0):
    before = set(bpy.data.objects)
    ims = set(bpy.data.images)
    bpy.ops.import_scene.gltf(filepath=os.path.join(PUB, 'models', f'{name}.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    for o in [o for o in new if o.name.startswith('Icosphere')]:
        new.remove(o); bpy.data.objects.remove(o)
    arm = next(o for o in new if o.type == 'ARMATURE')
    if anim:
        arm.animation_data_create(); act = next(a for a in bpy.data.actions if a.name.startswith(anim)); arm.animation_data.action = act
        if getattr(act, 'slots', None):
            arm.animation_data.action_slot = act.slots[0]
        for t in list(arm.animation_data.nla_tracks):
            t.mute = True
        bpy.context.scene.frame_set(frame)
    else:
        for i in set(bpy.data.images) - ims:
            if i.size[0] >= 1024:
                tinta(i)
    for o in new:
        if o.name.startswith('eyes'):
            o.hide_render = True
    arm.rotation_mode = 'XYZ'; arm.rotation_euler = (0, 0, yaw); arm.scale = (k, k, k); arm.location = at
    for o in new:
        if o.name.startswith('eyes'):
            occhi(o, arm)
    return arm


def barca(spp):
    M, F, C = scena()
    K.gondola(M, 4.5, .60, sedili=False, forcola=False)
    L = K.Lump()                                       # 赤いいすと、金のふち
    L.box((-.62, -.38, .10), (.16, .42, .33), M['velluto']); L.box((-.80, -.38, .10), (-.62, .42, .80), M['velluto']); L.box((-.83, -.40, .78), (-.59, .44, .85), M['oro'])
    K.pila(M, L, .86, .0, .22, 5, np.random.default_rng(2), w=.42, d=.36, hs=(.07, .12)); L.done('p')
    bl.tube([(-1.12, -.50, .36), (-1.08, -.54, .74), (-1.15, -.60, .88)], .045, M['legno'], G, 6, taper=(1.2, .8))
    bl.tube([(-.62, -1.05, -.20), (-1.08, -.56, .84), (-1.30, -.34, 1.78)], .030, M['legno'], G, 6)
    bl.settle(G)
    attore('frank', 'sit_happy', 4, (-.24, -.06, .29), math.radians(38), 1.30)
    attore('tito', None, 0, (-1.55, .06, .66), math.radians(30), 1.50)
    luce()
    scatta('barca', .08, .92, 5.2, 1000, 480, spp, 6, 86)


if __name__ == '__main__':
    spp = int(sys.argv[2]) if len(sys.argv) > 2 else 24
    for f in (giro, barca):
        if len(sys.argv) < 2 or f.__name__ in sys.argv[1]:
            f(spp)
