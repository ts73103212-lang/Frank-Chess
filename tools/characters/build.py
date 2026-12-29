"""仮モデル(版1)の犬を生成する。作り直した犬(版2)は tools/dogs/build.py で作る。
使い方: python build.py daniele [--tex 1024] [--draft]
出力  : public/assets/models/<id>.glb（版2のモデルがあるときは、上書きせずに止まる）
"""
import io
import os
import sys
import time
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from sdf import F, RoundCone  # noqa: E402
from corgi import Corgi, SPECS, BONES, BONE_POS, HC, HS, hp, march, srgb  # noqa: E402
import mesh as M  # noqa: E402
import hard as H  # noqa: E402
from glb import Glb  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
OUT = os.path.join(ROOT, 'public/assets/models')
NAMES = [b[0] for b in BONES]


def hard_parts(cg):
    sp = cg.spec
    P = H.Parts()
    ml = sp.get('muzzle', 1.0)
    body = cg.smooth_body
    # 鼻
    nose = hp(0, 0.007, 0.090 + 0.140 * ml)
    v, n, f = H.ellipsoid(nose, np.array((0.0375, 0.0275, 0.0245)) * HS, seg=18, rings=11)
    q = v - nose
    v = v + np.stack([0 * q[:, 0], -0.10 * np.abs(q[:, 0]) * (q[:, 1] > 0), 0 * q[:, 0]], 1)  # 上辺を少しなだらかに
    P.add(v, n, (*srgb('#1B1716'), 0.95), f, 'head')
    for s in (1, -1):
        v, n, f = H.ellipsoid(nose + np.array([s * 0.0155, -0.0055, 0.0195], F) * HS, np.array((0.0075, 0.0062, 0.0050)) * HS, seg=8, rings=5)
        P.add(v, n, (*srgb('#050404'), 0.1), f, 'head')
    # 舌
    c = hp(0, -0.0765, 0.118 + 0.019 * ml)
    v, n, f = H.ellipsoid(c, np.array((0.036, 0.0100, 0.072)) * HS, seg=14, rings=9)
    v[:, 1] -= 0.004 * np.exp(-((v[:, 0] - c[0]) / 0.008) ** 2) * (v[:, 1] > c[1])
    P.add(v, n, (*srgb('#EE7C7A'), 0.45), f, 'tongue')
    # 革ひも: 横と後ろは首の毛に半分うもれ、胸の前へ垂れる
    path = []
    m = 34
    full = cg.fur
    for i in range(m):
        a = 2 * np.pi * i / m
        fr = max(0.0, np.cos(a))
        y = 0.655 - 0.078 * fr ** 1.3 + 0.012 * (1 - fr)
        p, d = march(body, (0, y, 0), (np.sin(a), 0, np.cos(a)), 0.30)
        r = np.linalg.norm((p - np.array([0, y, 0], F)))
        lim = 0.150 + 0.030 * fr
        p = np.array([0, y, 0], F) + d * min(r, lim)
        q, _ = march(full, (0, y, 0), d, 0.34)
        rf = np.linalg.norm(q - np.array([0, y, 0], F))
        p = np.array([0, y, 0], F) + d * (min(r, lim) * (1 - fr) + (rf + 0.003) * fr)
        path.append(p)
    path = np.array(path, F)
    for _ in range(3):  # 毛束の凹凸をなぞりすぎない
        path = (np.roll(path, 1, 0) + 2 * path + np.roll(path, -1, 0)) / 4
    v, n, f = H.tube(path, 0.0080, 7)
    P.add(v, n, (*srgb('#5E3A24'), 0.30), f, 'chest')
    # 金具とペンダント
    front = path[0]
    ring = front + np.array([0, -0.012, 0.010], F)
    gold = (*srgb('#E2A93B'), 0.9)
    v, n, f = H.torus(ring, (1, 0, 0), 0.0135, 0.0036)
    P.add(v, n, gold, f, 'pendant')
    base = ring + np.array([0, -0.013, 0.004], F)
    if sp['id'] == 'frank':
        h = max(p[1] for p in H.PAWN)
        v, n, f, ci = H.lathe(H.PAWN, base - np.array([0, h + 0.002, 0], F), seg=18)
        P.add(v, n, (*srgb('#F7E9C8'), 0.75), f, 'pendant')
    else:
        h = max(p[1] for p in H.KING)
        o = base - np.array([0, h + 0.030, 0], F)
        v, n, f, ci = H.lathe(H.KING, o, seg=18)
        col = np.where(ci[:, None] == 1, np.array(gold), np.array((*srgb('#1E1C22'), 0.9)))
        P.add(v, n, col, f, 'pendant')
        t = o + np.array([0, h, 0], F)
        for a, b, r in (((0, -0.002, 0), (0, 0.030, 0), 0.0042), ((-0.0115, 0.017, 0), (0.0115, 0.017, 0), 0.0042)):
            a, b = np.array(a, F), np.array(b, F)
            v, n, f, _ = H.lathe([(0, 0), (r, 0), (r, 0), (r, np.linalg.norm(b - a)), (r, np.linalg.norm(b - a)), (0, np.linalg.norm(b - a))],
                                 t + a, axis=b - a, seg=6)
            P.add(v, n, gold, f, 'pendant')
    return P


def build(name, tex=1024, draft=False):
    t0 = time.time()
    new = os.path.join(OUT, f'{name}.glb')
    if os.path.exists(new) and b'"v":2' in open(new, 'rb').read().replace(b' ', b''):
        raise SystemExit(f'{name}.glb は、作り直したモデル(版2)。仮モデルで上書きしない。直すときは python tools/dogs/build.py {name}')
    cg = Corgi(SPECS[name])
    sp = cg.spec
    v, f, field = M.polygonize(cg.fur, 0.0070 if draft else 0.0048)
    v, f = M.keep_large_components(v, f)
    face = np.clip(1.25 - np.linalg.norm((v - hp(0, 0.0, 0.15)) / np.array([0.18, 0.15, 0.14], F), axis=1), 0, 1)
    for n in 'LR':  # 耳の輪郭と手足も角ばらせない
        b, R, L = cg.ear_frames[n]
        e = (v - b) @ R
        face = np.maximum(face, 0.62 * ((e[:, 1] > 0.05 * L) & (np.abs(e[:, 0]) < 0.14) & (np.abs(e[:, 2]) < 0.10)))
        ec, eR, er = cg.eyes[n]
        face = np.maximum(face, np.clip(1.9 - np.linalg.norm(((v - ec) @ eR) / er, axis=1), 0, 1))  # 目のまわり
    face = np.maximum(face, 0.45 * (np.abs(v[:, 0]) > 0.235) * (v[:, 1] < 0.5))
    v, f = M.decimate(v, f, 7000 if draft else 13800, face)
    v = M.snap(v, field)
    v[:, 1] = np.maximum(v[:, 1], 0.0015)
    jv, jf, jfield = M.polygonize(cg.jaw, 0.0032)
    jv, jf = M.decimate(jv, jf, 700)
    jv = M.snap(jv, jfield)
    nf = len(v)
    av = np.concatenate([v, jv]); af = np.concatenate([f, jf + nf])

    def scale_fn(c):
        s = np.full(len(c), 1.0)
        d = np.linalg.norm((c - hp(0, 0.0, 0.14)) / np.array([0.21, 0.19, 0.18], F), axis=1)
        s += 0.75 * np.clip(1.6 - d, 0, 1)
        s[(c[:, 1] < 0.03)] *= 0.5
        return s

    vv, src, tri, uv = M.unwrap(av, af, scale_fn)
    isjaw = src >= nf
    n = np.where(isjaw[:, None], M.grad_grid(*jfield, vv), M.grad_grid(*field, vv)).astype(F)
    flat = vv[:, 1] < 0.004
    n[flat] = (0, -1, 0)
    print(f'[{name}] mesh {len(tri)} tris, {len(vv)} verts  {time.time()-t0:.1f}s')
    # テクスチャ
    attrs = np.concatenate([vv, n, isjaw[:, None].astype(F)], 1)
    buf, mask = M.raster(uv, tri, attrs, tex)
    pts = buf[mask]
    p, nn, jw = pts[:, :3].copy(), pts[:, 3:6].copy(), pts[:, 6] > 0.5
    nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-6)
    ao = np.minimum(M.sdf_ao(field, p, nn), 0.35 + 0.65 * M.sdf_ao(field, p, nn, 4, 0.045))  # 大きな陰＋毛束の際の陰
    col = np.zeros((len(p), 3), F)
    col[~jw], _ = cg.paint(p[~jw], nn[~jw], ao[~jw])
    if jw.any():
        aj = np.clip(ao[jw] * 0.6 + 0.4, 0, 1)
        col[jw], _ = cg.paint(p[jw], nn[jw], aj, jaw=True)
    img = np.zeros((tex, tex, 3), F)
    img[mask] = col
    img = M.dilate(img, mask)
    im = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8))
    bio = io.BytesIO()
    im.save(bio, 'JPEG', quality=90, subsampling=0, optimize=True)
    os.makedirs(os.path.join(ROOT, '.cache'), exist_ok=True)
    im.save(os.path.join(ROOT, '.cache', f'{name}_tex.png'))
    # 重み
    w = np.where(isjaw[:, None], cg.weights(vv, True), cg.weights(vv))
    ji = np.argsort(-w, 1)[:, :4]
    jw4 = np.take_along_axis(w, ji, 1)
    ji = np.where(jw4 > 0, ji, 0)

    k = sp['scale']
    G = Glb()
    fur_mat = G.material(name='fur', pbrMetallicRoughness={'baseColorTexture': {'index': G.image(bio.getvalue(), 'image/jpeg')},
                                                           'metallicFactor': 0, 'roughnessFactor': 1})
    hard_mat = G.material(name='hard', pbrMetallicRoughness={'metallicFactor': 0, 'roughnessFactor': 0.35})
    eye_mat = G.material(name='eye', pbrMetallicRoughness={'metallicFactor': 0, 'roughnessFactor': 0.2, 'baseColorFactor': [0.25, 0.14, 0.08, 1]})
    # 骨
    node_of = {}
    for b, parent, pos in BONES:
        pp = BONE_POS[parent] if parent else np.zeros(3)
        node_of[b] = G.node(name=b, translation=[float(x) * k for x in (BONE_POS[b] - pp)])
    for b, parent, _ in BONES:
        if parent:
            G.j['nodes'][node_of[parent]].setdefault('children', []).append(node_of[b])
    ibm = np.tile(np.eye(4, dtype=F), (len(BONES), 1, 1))
    for i, (b, _, pos) in enumerate(BONES):
        ibm[i, 3, :3] = -BONE_POS[b] * k  # 列優先
    G.j['skins'] = [{'joints': [node_of[b] for b in NAMES], 'inverseBindMatrices': G.acc(ibm.reshape(-1, 16), F32_()), 'skeleton': node_of['root']}]
    fur = G.mesh('fur', [G.prim(vv * k, tri, fur_mat, n, uv, None, ji, jw4)])
    hv, hn, hc, hf, hb = hard_parts(cg).arrays()
    hj = np.zeros((len(hv), 4), np.uint8)
    hj[:, 0] = [NAMES.index(b) for b in hb]
    hw = np.zeros((len(hv), 4), F)
    hw[:, 0] = 1
    lin = hc.copy()
    lin[:, :3] = np.where(hc[:, :3] <= 0.04045, hc[:, :3] / 12.92, ((hc[:, :3] + 0.055) / 1.055) ** 2.4)
    hard = G.mesh('hard', [G.prim(hv * k, hf, hard_mat, hn, None, lin, hj, hw)])
    m1 = G.node(name='body', mesh=fur, skin=0)
    m2 = G.node(name='accessory', mesh=hard, skin=0)
    for nme in 'LR':
        c, R, r = cg.eyes[nme]
        ev, en, euv, ef = H.eye_cap(r)
        ev = ev @ R.T + c - BONE_POS['head']
        en = en @ R.T
        e = G.node(name=f'eye_{nme}', mesh=G.mesh(f'eye_{nme}', [G.prim(ev * k, ef, eye_mat, en, euv)]))
        G.j['nodes'][node_of['head']].setdefault('children', []).append(e)
    top = G.node(name=name, children=[node_of['root'], m1, m2], extras={'placeholder': True, 'note': '仮モデル（自動生成）。差し替え手順は docs/ASSETS.md'})
    G.j['scenes'][0]['nodes'] = [top]
    try:
        import anim
        anim.export(G, node_of, k, sp)
    except ImportError:
        pass
    os.makedirs(OUT, exist_ok=True)
    size = G.save(new)
    tris = len(tri) + len(hf) + 2 * len(ef)
    print(f'[{name}] total {tris} tris, glb {size/1024:.0f} KB (tex {len(bio.getvalue())/1024:.0f} KB)  {time.time()-t0:.1f}s')


def F32_():
    return 5126


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    draft = '--draft' in sys.argv
    tex = 1024
    if '--tex' in sys.argv:
        tex = int(sys.argv[sys.argv.index('--tex') + 1])
        args = [a for a in args if a != str(tex)]
    for a in args or list(SPECS):
        build(a, tex, draft)
