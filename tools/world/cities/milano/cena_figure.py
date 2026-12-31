"""大聖堂の絵の13びき: 身ぶりと服。並びと身ぶりは、名高い晩餐の絵にならう（3びきずつの組、まん中だけが静か）。
座標は絵の部屋のもの: x=見る人の右, y=奥, z=上 (m)。食卓は y 0..0.95、高さ 0.78。
    python cena_figure.py <番号,...>  布の動きを計算して .cache/milano/cena/<番号>.npz へ（1びき1分ほど）"""
import os
import sys
import numpy as np
from cena_teste import Shape, V, polygonize, ss
from cena_razze import CENTRO, RAZZE

QUI = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(QUI, '../../.cache/milano/cena')
T = .78                                                                  # 食卓の高さ


GRANDE = 1.38                                                             # 頭を大きめに。小さな画面でも、顔つきが読める


def F(b, n, testa, yaw, pit, rol, sin, des, tunica, manto=None, lato=1, g=1.0, k=1.08, guarda=(0, 0), giro=0., razza=None):
    g *= GRANDE
    return dict(b=V(b, float), n=V(n, float), testa=V(testa, float) * 1.18, ypr=(yaw, pit, rol), braccia=(sin, des), tunica=tunica, manto=manto, lato=lato, g=g, k=k, guarda=guarda, giro=giro, razza=razza)


def A(w, dita, dorso, gesto, polo=(0, .5, -1)):
    """腕: 手首、指先の向き、手の甲の向き、手の形、ひじの向き"""
    return dict(w=V(w, float), dita=V(dita, float), dorso=V(dorso, float), gesto=gesto, polo=V(polo, float))


FIGURE = {
    # ---- 左の3びき
    's1': F((-3.10, 1.26, .62), (-3.02, 1.10, 1.40), (.05, -.07, .20), 58, 2, -4, A((-3.10, .62, .86), (-.2, -1, -.35), (0, -.3, 1), 'giu', (-1, .4, 0)), A((-2.70, .70, .87), (.35, -1, -.30), (0, -.3, 1), 'giu', (1, .5, -.2)),
            '#37587c', '#4d6638', -1, 1.16, guarda=(8, 0)),
    's2': F((-2.60, 1.62, .60), (-2.56, 1.52, 1.55), (.03, -.07, .12), 40, 0, 6, A((-2.52, 1.02, 1.06), (.4, -.8, .3), (-.3, -.5, .8), 'aperta', (-1, .3, -.6)), A((-1.78, 1.40, 1.30), (1, -.1, .1), (.1, -.7, .7), 'giu', (0, .5, -1)),
            '#a5402f', None, 1, 1.22, guarda=(14, 2)),
    's3': F((-2.04, 1.26, .50), (-2.04, 1.20, 1.27), (.01, -.08, .19), 26, -5, -7, A((-2.36, .82, 1.22), (-.28, .02, 1), (.18, 1, 0), 'aperta', (-.8, .2, -1)), A((-1.72, .80, 1.20), (.26, .02, 1), (-.18, 1, 0), 'aperta', (.8, .2, -1)),
            '#c08636', '#35593f', -1, 1.18, guarda=(8, 0)),
    # ---- その右の3びき
    's5': F((-1.36, 1.02, .50), (-1.50, 1.04, 1.10), (-.02, -.09, .18), 64, -8, 10, A((-1.72, .58, .90), (.25, -.7, .35), (-.7, -.4, .5), 'pugno', (-1, .3, -.5)), A((-1.02, .50, .84), (.8, -.7, -.12), (0, -.2, 1), 'artiglio', (.3, .6, -.7)),
            '#2d4a6e', '#5a6a40', 1, 1.12, guarda=(14, -2)),
    's4': F((-1.30, 1.56, .60), (-1.18, 1.38, 1.53), (.09, -.08, .17), 62, 8, 6, A((-1.52, 1.30, 1.02), (-.8, .2, -.1), (0, -1, .2), 'pugno', (-1, .4, .2)), A((-.80, 1.20, 1.24), (.9, -.3, .05), (0, -.6, .8), 'giu', (.2, .3, -1)),
            '#304f80', '#b07a3a', -1, 1.18, guarda=(6, 4)),
    's6': F((-.86, 1.30, .50), (-.80, 1.24, 1.22), (-.05, -.07, .19), -18, 18, 22, A((-.86, .66, .86), (.75, -.6, -.1), (0, -.2, 1), 'giu', (-1, .4, -.4)), A((-.68, .64, .885), (-.75, -.6, -.1), (0, -.2, 1), 'giu', (1, .4, -.4)),
            '#4a7a78', '#a83f34', 1, 1.12),
    # ---- まん中
    'c': F((0, 1.32, .50), (0, 1.24, 1.42), (.02, -.09, .22), 12, 13, -7, A((-.56, .60, .845), (-.55, -.85, -.10), (0, -.12, 1), 'giu', (-1, .5, -.1)), A((.56, .60, .835), (.55, -.85, .06), (0, .10, -1), 'conca', (1, .5, -.1)),
           '#b5301f', '#234a8c', 1, 1.34, 1.20, guarda=(4, 10)),
    # ---- 右の3びき
    'd1': F((.80, 1.62, .55), (.76, 1.50, 1.45), (-.05, -.07, .11), -50, 2, -4, A((.60, 1.12, 1.44), (-.10, -.12, 1), (.8, -.5, .1), 'pugno', (.4, .4, -1)), A((1.02, 1.22, 1.00), (-.6, -.6, .3), (.2, -.6, .8), 'giu', (1, .3, -.6)),
            '#4e6336', None, 1, 1.24, guarda=(-8, 0)),
    'd2': F((1.12, 1.20, .50), (1.16, 1.18, 1.18), (.00, -.09, .19), -24, 10, 9, A((.62, .76, 1.02), (-.9, -.45, .22), (0, .35, -1), 'conca', (-.5, .5, -1)), A((1.62, .72, 1.00), (.9, -.5, .22), (0, .35, -1), 'conca', (.5, .5, -1)),
            '#b58d3f', '#5f7040', -1, 1.18, guarda=(-4, 10)),
    'd3': F((1.66, 1.58, .66), (1.58, 1.38, 1.62), (-.05, -.07, .20), -40, 14, -10, A((1.34, 1.08, 1.30), (.55, -.25, .75), (-.4, -.9, .1), 'giu', (-1, .2, -.8)), A((1.66, 1.06, 1.27), (-.65, -.25, .65), (.4, -.9, .1), 'giu', (1, .2, -.8)),
            '#7b97b0', '#b9532f', 1, 1.14, guarda=(-6, 4)),
    # ---- はしの3びき
    'd4': F((2.14, 1.28, .50), (2.12, 1.20, 1.28), (.04, -.07, .20), 50, -2, 5, A((1.70, .78, 1.16), (-1, -.25, .12), (.1, .1, -1), 'aperta', (-.2, .5, -1)), A((1.84, .70, 1.00), (-1, -.35, .10), (.1, -.1, -1), 'aperta', (.3, .4, -1)),
            '#c99d55', '#3c6496', -1, 1.14, guarda=(8, 0)),
    'd5': F((2.64, 1.60, .60), (2.62, 1.50, 1.54), (.02, -.07, .18), 40, 2, -5, A((2.30, .96, 1.04), (-.35, -.6, .55), (-.4, -.6, .6), 'artiglio', (-.8, .3, -.8)), A((2.78, .98, 1.06), (.2, -.6, .7), (.5, -.6, .4), 'aperta', (.8, .3, -.8)),
            '#a65f2c', '#45684f', 1, 1.18, guarda=(8, 0)),
    'd6': F((3.14, 1.22, .52), (3.10, 1.14, 1.32), (-.06, -.08, .19), -62, 3, 4, A((2.66, .62, 1.02), (-.75, -.65, .20), (0, .3, -1), 'conca', (-.4, .5, -1)), A((2.94, .56, .96), (-.55, -.85, .16), (0, .3, -1), 'conca', (.6, .5, -.8)),
            '#b98a86', '#e3dac6', 1, 1.18, guarda=(-8, 0)),
}
ORDINE = ['s2', 'd1', 's4', 'd3', 'd5', 's1', 's3', 's6', 'd2', 'd4', 'd6', 's5', 'c']


def razza(k):
    return CENTRO if k == 'c' else RAZZE[k]


def unit(v):
    return v / max(np.linalg.norm(v), 1e-9)


def ossa(f):
    """肩・ひじ・手首"""
    b, n, k = f['b'], f['n'], f['k']; ax = unit(n - b); a = np.radians(f['giro']); u = V([np.cos(a), np.sin(a), 0]); u = unit(u - ax * (u @ ax)); c = n - ax * .095 * k; out = []
    for s, br in zip((-1, 1), f['braccia']):
        S = c + u * s * .195 * k; W = br['w']; d = W - S; L = np.linalg.norm(d); l1, l2 = .30 * k, .29 * k
        if L > (l1 + l2) * .985:
            q = L / ((l1 + l2) * .985); l1 *= q; l2 *= q
        t = (l1 * l1 - l2 * l2 + L * L) / (2 * L); h = np.sqrt(max(l1 * l1 - t * t, 0)); e = unit(d); p = br['polo']; p = unit(p - e * (p @ e)); out.append((S, S + e * t + p * h, W))
    return c, u, ax, out


def corpo(S, f, g=1.0, gm=1.0, polso=1.0):
    """服の下の体（g=1）と、ゆるい服の形（g>1）"""
    c, u, ax, br = ossa(f); b, n, k = f['b'], f['n'], f['k']; w = V([0, 0, 1.])
    R = np.stack([u, unit(np.cross(ax, u)), ax], 1)
    S.ell('t', b + (n - b) * .30, (.185 * k * g, .150 * k * g, .26), .05, R=R); S.ell('t', b + (n - b) * .66, (.185 * k * g, .135 * k * g, .20), .08, R=R)
    S.cone('t', c - u * .17 * k, c + u * .17 * k, .078 * k * g, .078 * k * g, .08, up=(0, 1, 0)); S.cone('t', c, n + ax * .03, .115 * k, .080 * k, .05, up=(0, 1, 0))
    for p, e, q in br:
        S.cone('b', p, e, .070 * k * g, .064 * k * gm, .06, up=w); S.cone('b', e, q - unit(q - e) * .012, .062 * k * gm, .052 * k * gm * polso, .03, up=w)
    return S


def rete(S, f, h):
    P = np.concatenate([V([f['b'], f['n']])] + [V(x) for x in ossa(f)[3]]); lo, hi = P.min(0) - .42, P.max(0) + .42; lo[2] = .28      # はしで切れた形は、布の計算で消えてしまう
    return polygonize(S, lo, hi, h)


def stoffa(chi, fot=26):
    """1びきぶんの服と、はおり物"""
    import bpy
    f = FIGURE[chi]; bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.frame_end = fot + 4; out = {}

    def ob(name, v, t):
        m = bpy.data.meshes.new(name); m.from_pydata(v.tolist(), [], t.tolist()); m.validate(); o = bpy.data.objects.new(name, m); sc.collection.objects.link(o); return o

    def quadri(o, h):
        r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = h; m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = m; return o

    def leggi(m):
        c = np.empty(len(m.vertices) * 3); m.vertices.foreach_get('co', c); q = np.empty(len(m.polygons) * 4, np.int32); m.polygons.foreach_get('vertices', q); return c.reshape(-1, 3), q.reshape(-1, 4)

    def simula(o, w, bend, shrink):
        g = o.vertex_groups.new(name='pin')
        for k in np.unique(w[w > 0]):
            g.add(np.where(w == k)[0].tolist(), float(k), 'REPLACE')
        c = o.modifiers.new('s', 'CLOTH'); s = c.settings; s.quality = 5; s.mass = .25; s.tension_stiffness = s.compression_stiffness = 12; s.shear_stiffness = 4; s.bending_stiffness = bend; s.air_damping = 2; s.vertex_group_mass = 'pin'; s.shrink_min = shrink
        c.collision_settings.collision_quality = 2; c.collision_settings.distance_min = .006; c.collision_settings.use_self_collision = False; c.point_cache.frame_start = sc.frame_current; c.point_cache.frame_end = sc.frame_current + fot + 2; a = sc.frame_current
        for i in range(a, a + fot):
            sc.frame_set(i)
        m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = m; return leggi(m)
    v, t = rete(corpo(Shape(), f), f, .014); b = ob('corpo', v, t); b.modifiers.new('c', 'COLLISION'); b.collision.thickness_outer = .006; b.collision.cloth_friction = 12
    v, t = rete(corpo(Shape(), f, 1.24, 1.55, 1.25), f, .014); o = quadri(ob('veste', v, t), .0148); p, _ = leggi(o.data); br = ossa(f)[3]; w = np.zeros(len(p)); w[p[:, 2] < .60] = 1; w[np.linalg.norm(p - f['n'], axis=1) < .105 * f['k']] = 1
    for _, e, q in br:
        w[(np.linalg.norm(p - q, axis=1) < .075) & (w == 0)] = .5
    p, q = simula(o, w, .8, -.10); out['v1'], out['f1'] = p, q
    if f['manto']:
        sc.frame_set(1); o.modifiers.new('c', 'COLLISION'); o.collision.thickness_outer = .008; o.collision.cloth_friction = 14
        v, t = rete(corpo(Shape(), f, 1.52, 2.0), f, .015); m = quadri(ob('manto', v, t), .0155); p, q = leggi(m.data); c, u, ax, br = ossa(f); s = f['lato']; d = p - f['n']; x = (d @ u) * s; z = d @ ax; (S, E, W) = br[0 if s < 0 else 1]; (S2, E2, _) = br[1 if s < 0 else 0]
        tieni = x > np.interp(z, (-.72, -.42, -.22, -.02), (-.40, -.19, -.06, .035)) * f['k']
        a = (p - S) @ unit(E - S) / np.linalg.norm(E - S); vicino = np.linalg.norm(p - S - np.outer(np.clip(a, 0, 1), E - S), axis=1) < .19 * f['k']; tieni &= ~((a > .80) & ((p - S) @ unit(W - S) > .20) & (z > -.55)) | (vicino & (a < .80))
        a2 = (p - S2) @ unit(E2 - S2) / np.linalg.norm(E2 - S2); tieni &= ~((a2 > .25) & (np.linalg.norm(p - S2 - np.outer(np.clip(a2, 0, 1.2), E2 - S2), axis=1) < .15) & (z > -.40)); q = q[tieni[q].all(1)]; usati = np.unique(q); mm = -np.ones(len(p), int); mm[usati] = np.arange(len(usati)); p, q = p[usati], mm[q]
        o2 = ob('manto2', p, q); bpy.data.objects.remove(m); d = p - f['n']; x, z = (d @ u) * s, d @ ax; w = np.zeros(len(p)); w[p[:, 2] < .62] = 1; w[(z > -.10) & (x > .02) & (x < .13 * f['k'])] = .8
        p, q = simula(o2, w, .7, -.06); out['v2'], out['f2'] = p, q
    os.makedirs(CACHE, exist_ok=True); np.savez_compressed(f'{CACHE}/{chi}.npz', **out)


if __name__ == '__main__':
    import time
    for k in sys.argv[1].split(','):
        t = time.time(); stoffa(k); print('布', k, round(time.time() - t), '秒', flush=True)
