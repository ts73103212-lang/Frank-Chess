"""組み上がった皮を、いろいろな姿勢に動かして確かめる: python posed.py frank out.png stand,quad front,ref [head]
（先に build.py frank --dump で .cache/<id>.npz を作っておく）"""
import importlib, os, sys
import numpy as np
from PIL import Image
import look, poses, skin
from implicit import rx
from build import CACHE
from sculpt import eye_fit, hp, ready

name, out = sys.argv[1], sys.argv[2]
sp = importlib.import_module(name).SPEC
rig = ready(sp)
z = np.load(os.path.join(CACHE, f'{name}.npz'))
tex = np.asarray(Image.open(os.path.join(CACHE, f'{name}_tex.png')), float) / 255
uv = np.clip((z['uv'] * tex.shape[0]).astype(int), 0, tex.shape[0] - 1)
col = tex[uv[:, 1], uv[:, 0]]
bind = poses.bind(rig, sp)
rows = []
zoom = 'head' in sys.argv[5:]
for w in sys.argv[3].split(','):
    p = {'stand': lambda: poses.stand(rig), 'open': lambda: poses.stand(rig, 16), 'wide': lambda: poses.stand(rig, 26), 'quad': lambda: poses.quad(rig, sp), 'bind': lambda: poses.bind(rig, sp)}[w]()
    for m, d in (('L', 1), ('R', -1)):
        Re = eye_fit(sp, d)[1]
        for b, a in ((f'lidU_{m}', 44), (f'lidD_{m}', -50)):
            p.r[b] = Re @ rx(-a) @ Re.T
    v, n = skin.deform(rig, p, bind, rig.names, z['J'], z['W'], z['v'], z['n'])
    hv, hn = skin.deform(rig, p, bind, rig.names, z['hj'], z['hw'], z['hv'], z['hn'])
    v = v + n * (z['L'] * 0.4)[:, None]
    ms = [(v, z['f'], n, col), (hv, z['hf'], hn, np.sqrt(z['hc'][:, :3]))]
    R, t = rig.matrices(p)['head']
    from parts import lid_shell
    for d in (1, -1):
        c, Re, r = eye_fit(sp, d)
        ev, en, ef = lid_shell(r, -90, 90, 90, 21, 27)
        ms.append(((ev @ Re.T + c) @ R.T + t, ef, en @ Re.T @ R.T, np.where((en[:, 2:] > 0.86), 0.25, 1.0) * np.ones(3)))
    kw = dict(target=(0, 0.60, 0), dist=3.6) if w != 'quad' else dict(target=(0, 0.45, 0.05), dist=3.6)
    if zoom:
        kw = dict(target=R @ hp(sp, 0, 0.0, 0.05) + t, dist=1.6)
    rows.append([look.shot(ms, x, 460, 560, **kw) for x in sys.argv[4].split(',')])
look.sheet(rows, out)
