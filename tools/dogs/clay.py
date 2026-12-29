"""粘土の絵で造形だけを見る（毛・顔の動き・骨は入らない。数秒）。

使い方: python tools/dogs/clay.py <犬> <出力.png> [stand,quad,closed,bind] [front,ref,side,back] [網の細かさ 0.006] [head] [fur]
head で顔を大きく、fur で毛の長さと色分けも大まかに付ける
"""
import importlib, sys, time
import numpy as np
from implicit import polygonize
import look, poses, sculpt

name, out = sys.argv[1], sys.argv[2]
sp = importlib.import_module(name).SPEC
rig = sculpt.ready(sp)
which = (sys.argv[3] if len(sys.argv) > 3 else 'stand,quad').split(',')
views = (sys.argv[4] if len(sys.argv) > 4 else 'front,ref,side,back').split(',')
h = float(sys.argv[5]) if len(sys.argv) > 5 else 0.006
rows = []
for w in which:
    t = time.time()
    p = {'stand': lambda: poses.stand(rig, 14), 'closed': lambda: poses.stand(rig), 'quad': lambda: poses.quad(rig, sp, 10), 'bind': lambda: poses.bind(rig, sp)}[w]()
    S = sculpt.build(sp, rig, p)
    lo, hi = ((-0.36, -0.02, -0.55), (0.36, 1.32, 0.62)) if w != 'quad' else ((-0.36, -0.02, -0.55), (0.36, 1.12, 0.62))
    v, f = polygonize(S, lo, hi, h)
    n = S.grad(v)
    N = sculpt.nose_shape(sp, rig.matrices(p))
    c = N._xf('head', sculpt.hp(sp, *sp['nose']))
    nv, nf = polygonize(N, c - 0.06, c + 0.06, 0.003)
    if 'fur' in sys.argv[6:]:
        import groom as G
        from noise import fbm3
        M = rig.matrices(p)
        names, D = S.nearest(v, 4)
        Wb = np.exp(-(D - D.min(1, keepdims=True)) / 0.02); Wb /= Wb.sum(1, keepdims=True)
        Rb = np.einsum('ij,jkl->ikl', Wb, np.array([M[x][0] for x in names]))
        tb = np.einsum('ij,jk->ik', Wb, np.array([M[x][1] for x in names]))
        a = np.einsum('ikl,il->ik', np.linalg.inv(Rb), v - tb)
        na = np.einsum('ilk,il->ik', Rb, n)
        pn, Dp = S.nearest(v, 5)
        w = G.soft_parts(pn, Dp, y=G.level(sp, a[:, 1]))
        L = G.length(sp, rig, a, na, w)
        c = sp['coat']
        j = (fbm3(a.astype(np.float32), 60.0, 2, 3.0) - 0.5) * 3
        wh = G.white(sp, rig, a, na, w, j)
        col = G.mix(G.srgb(c['fur']), G.srgb(c['white']), wh)
        col = G.mix(col, G.srgb(c['ear']), G.ear_inside(sp, a, na, w, j))
        v = v + n * (L * 0.55)[:, None]
        n = look.vnormals(v, f)
    else:
        col = (0.93, 0.66, 0.38)
    ms = [(v, f, n, col), (nv, nf, N.grad(nv), (0.16, 0.14, 0.14))]
    from hard import ellipsoid
    for d in (1, -1):
        e = sp['eye']
        c0, R0, r = sculpt.eye_fit(sp, d)
        ec = N._xf('head', c0)
        ev, en, ef = ellipsoid(ec, (r, r, r), seg=40, rings=26)
        ms.append((ev, ef, en, (1, 1, 1)))
        R = N._rot('head', np.eye(3))
        g = R @ R0[:, 2]
        iv, inn, iff = ellipsoid(ec + g * r * 0.42, (r * 0.66,) * 3, seg=40, rings=26)
        ms.append((iv, iff, inn, (0.30, 0.16, 0.08)))
    zoom = 'head' in sys.argv[6:]
    kw = dict(target=(0, 0.60, 0.0), dist=3.6) if w != 'quad' else dict(target=(0, 0.45, 0.05), dist=3.6)
    if zoom:
        kw = dict(target=N._xf('head', sculpt.hp(sp, 0, 0.03, 0.05)), dist=1.75)
    rows.append([look.shot(ms, vw, 460, 600 if w != 'quad' or zoom else 460, **kw) for vw in views])
    print(which, len(f), f'{time.time()-t:.1f}s')
look.sheet(rows, out) if len({r[0].shape[0] for r in rows}) >= 1 else None
