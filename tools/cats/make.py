"""猫の3Dモデル(GLB)を作る。

使い方: python make.py tito [adriano ...] [--draft]
出力  : public/assets/models/<id>.glb と、確認用の .cache/cat_<id>_*.png
--draft 粗い下書き。形と色を決める間はこちらで足りる
"""
from __future__ import annotations
import importlib
import io
import os
import sys
import time
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '../dogs')]
import bits  # noqa: E402
import coat  # noqa: E402
import form  # noqa: E402
import mesh as M  # noqa: E402
import tufts as T  # noqa: E402
from form import SIDES  # noqa: E402
from glb import Glb, F32, I8, I16  # noqa: E402
from groom import ss  # noqa: E402
from paint import ambient  # noqa: E402
from rig import Pose  # noqa: E402
from shape import polygonize  # noqa: E402
from skin import top4  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '../..'))
OUT = os.path.join(ROOT, 'public/assets/models')
CACHE = os.path.join(ROOT, '.cache')
F = np.float32
FURMAX, TUFT = 0.09, 0.040      # 頂点の 1.0 が表す毛の長さと、毛束の図の 1.0 が表す長さ（体の高さを 1 として）


def unit(x):
    return x / np.maximum(np.linalg.norm(x, axis=-1, keepdims=True), 1e-9)


def binding(sp, rig):
    """皮を張る姿勢: 口だけを開けておく。閉じたまま作ると、上下のくちびるがつながる"""
    return Pose(rig).rot('jaw', sp['jaw_open'])


def jaw_weight(sp, q, up_gap):
    """q: 口を開けた姿勢での、頭の座標。下あごに付いて動く度合い"""
    y, z = sp['jaw_axis']
    c, s = np.cos(np.radians(sp['jaw_open'])), np.sin(np.radians(sp['jaw_open']))
    up = coat.lip_line(sp, q[:, 0], q[:, 2])
    zz = q[:, 2].copy()
    for _ in range(4):
        yl = coat.lip_line(sp, q[:, 0], zz, 'low') - y
        zz = (q[:, 2] - z - yl * s) / c + z
    yl = coat.lip_line(sp, q[:, 0], zz, 'low') - y
    lo = y + yl * c - (zz - z) * s
    a = ss(0.0, 1.0, (up - q[:, 1]) / np.maximum(up - lo, up_gap))
    j = sp['jaw_area']
    return a * ss(j['z'][0], j['z'][1], q[:, 2]) * ss(j['x'][1], j['x'][0], np.abs(q[:, 0])) * ss(j['y'][0], j['y'][1], q[:, 1])


def weigh(sp, S, v, f, a, qh, names, soft=12):
    """皮の重み。骨ごとの部品までの距離から求め、背骨・耳・口は位置から直接決めて、最後に面に沿ってなじませる"""
    bn, D = S.nearest(v, 4)
    n = len(v)
    W = np.zeros((n, len(names)))
    I = {b: i for i, b in enumerate(names)}
    w = np.exp(-(D - D.min(1, keepdims=True)) / 0.016)
    w /= w.sum(1, keepdims=True)
    for i, b in enumerate(bn):
        W[:, I[b]] = w[:, i]
    ts = [I[b] for b in ('hips', 'spine', 'chest', 'neck')]
    tot, y = W[:, ts].sum(1), a[:, 1] + 0.25 * (a[:, 2] + 0.05)       # 背は前へ傾いているので、境目もそれに合わせて傾ける
    c = sp['bend']
    g = [ss(c[i] - c[3], c[i] + c[3], y) for i in range(3)]
    for i, h in zip(ts, (1 - g[0], g[0] - g[1], g[1] - g[2], g[2])):
        W[:, i] = tot * np.maximum(h, 0)
    W[:, I['head']] += W[:, I['jaw']]
    W[:, I['jaw']] = 0
    A = M.adjacency(f, n)
    deg = np.asarray(A.sum(1)).ravel()
    for _ in range(soft):
        W = 0.5 * W + 0.5 * (A @ W) / deg[:, None]
    P = coat.Place(sp, S, a, unit(a), v)
    arm = P.arm()
    e, _, _ = P.ear()
    for m, d in SIDES:
        on = a[:, 0] * d > 0
        for src, dst, k in ((f'arm2_{m}', f'hand_{m}', ss(1.84, 1.98, arm) * on), ('hips', f'foot_{m}', ss(0.55, 0.9, P.part('foot')) * on),
                            (f'ear1_{m}', f'ear2_{m}', ss(0.22, 0.60, e) * on)):
            t = W[:, I[src]] * k
            W[:, I[src]] -= t
            W[:, I[dst]] += t
    H = I['head']
    j = jaw_weight(sp, qh, 0.07)
    skull = W[:, H] + W[:, I['pad_L']] + W[:, I['pad_R']]
    W[:, I['jaw']] = skull * j
    for b in ('head', 'pad_L', 'pad_R'):
        W[:, I[b]] *= 1 - j
    qa = (a - np.array(sp['HC'])) / sp['HS']         # 口角の動きは、閉じた口の形で測る。上下のくちびるが同じだけ動き、すきまが開かない
    for m, d in SIDES:
        e = (qa - np.array(sp['corner']) * (d, 1, 1)) / sp['corner_r']
        g = 0.85 * np.exp(-np.sum(e * e, 1))
        x, yy = sp['eye']['c']
        b = (qh - np.array([d * x, yy + 0.40, 0.72])) / np.array([0.30, 0.17, 0.45])
        gb = 0.60 * np.exp(-np.sum(b * b, 1))
        b = (qa - np.array([d * x, yy - 1.10 * sp['eye']['r'], 0.86])) / np.array([0.32, 0.17, 0.42])         # 目の下のほほ。笑うと持ち上がって、目の下側をおおう
        b[:, 1] *= np.where(b[:, 1] < 0, 0.60, 1.0)               # 下へは、ゆるやかに伸びる
        free = np.maximum(ss(-0.02, 0.13, qa[:, 1] - coat.lip_line(sp, qa[:, 0], qa[:, 2])), ss(1.0, 1.35, np.abs(qa[:, 0]) / sp['lip']['ax']))      # くちびるは、あまり引き上げない
        gc = 0.92 * np.exp(-np.sum(b * b, 1)) * ss(0.10, 0.24, np.abs(qa[:, 0])) * (0.22 + 0.78 * free)
        on = ss(0.3, 0.9, W[:, H] + W[:, I['jaw']] + W[:, I[f'pad_{m}']])
        for src, dst, k in ((H, f'brow_{m}', gb), (H, f'cheek_{m}', gc), (f'pad_{m}', f'cheek_{m}', gc), (H, f'lip_{m}', g), (f'pad_{m}', f'lip_{m}', g), (I['jaw'], f'lipj_{m}', g)):
            src = I[src] if isinstance(src, str) else src
            t = W[:, src] * k * on
            W[:, src] -= t
            W[:, I[dst]] += t
    return top4(W)


def thin(v, f, target, weight, factor=0.008):
    """面を減らす。weight(頂点ごと 0..1) の大きい所ほど細かく残す。factor を小さくすると、曲がりのきつい所にも面が残る"""
    import bpy
    v, f = M.decimate(v, f, 60000)          # 先に全体をならす。細かすぎる網から一気に減らすと、重みの小さい所がつぶれる
    w = weight(v)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ob = M._object(v, f)
    m = ob.modifiers.new('d', 'DECIMATE')
    m.ratio, m.use_collapse_triangulate = min(1.0, target / len(f)), True
    g = ob.vertex_groups.new(name='w')
    q = np.round(np.clip(w, 0, 1) * 60).astype(int)
    for lv in np.unique(q):
        g.add(np.nonzero(q == lv)[0].tolist(), float(lv) / 60, 'REPLACE')
    m.vertex_group, m.invert_vertex_group, m.vertex_group_factor = 'w', True, factor
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    nv = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get('co', nv)
    me.calc_loop_triangles()
    nf = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', nf)
    return nv.reshape(-1, 3).astype(float), nf.reshape(-1, 3).astype(np.int64)


def build(name, draft=False):
    t0 = time.time()
    log = lambda s: print(f'[{name}] {time.time() - t0:5.1f}s {s}', flush=True)  # noqa: E731
    os.makedirs(CACHE, exist_ok=True)
    sp = importlib.import_module(name).SPEC
    rig = form.Rig(sp)
    names, bind = rig.names, binding(sp, rig)
    B = rig.matrices(bind)
    S, outer = form.build(sp, B, sp['jaw_open']), form.build(sp, B, sp['jaw_open'], solid=True)
    outer.closed = form.build(sp, None, 0, ('head',), solid=True)
    HC, HS, m1 = np.array(sp['HC']), sp['HS'], sp['scale']
    head = lambda v: (v - HC) / HS  # noqa: E731

    # ---------------- 皮
    lo, hi = sp['box']
    v, f = polygonize(S, lo, hi, 0.0062 if draft else 0.0042)
    if (v.min(0) - lo).min() < 0.008 or (hi - v.max(0)).min() < 0.008:
        raise SystemExit(f'皮が box からはみ出している: {v.min(0)} {v.max(0)}')
    v, f = M.keep_largest(v, f)

    def fine(v):
        q = head(v)
        w = 0.80 * np.clip(1.30 - np.linalg.norm((q - np.array([0, -0.12, 0.85])) / np.array([0.85, 0.72, 0.62]), axis=1), 0, 1)
        w = np.maximum(w, 0.80 * np.clip(1 - S.carve(v, 'socket') / (0.12 * HS), 0, 1))
        w = np.maximum(w, np.clip(1 - S.carve(v, 'mouth') / (0.10 * HS), 0, 1) * (q[:, 2] > 0.3))
        pn, D = S.nearest(v, 5)
        near = {b: D[:, i] for i, b in enumerate(pn)}
        for b, k in (('ear_L', 0.62), ('ear_R', 0.62), ('hand', 0.62), ('foot', 0.48), ('leg', 0.18), ('arm', 0.30), ('head', 0.24)):
            w = np.maximum(w, k * (near[b] < 0.006))
        if any('notch' == o[5] for o in S.ops):
            w = np.maximum(w, np.clip(1 - S.carve(v, 'notch') / (0.05 * HS), 0, 1))
        return np.maximum(w, 0.15)
    v, f = thin(v, f, sp.get('tris', 5900), fine)
    drop = np.zeros(len(f), bool)           # 目玉の裏にかくれる面は捨てる
    for m, d in SIDES:
        c, R, r = form.eye_fit(sp, d)
        e = (v - c) @ R
        inn = (np.linalg.norm(e, axis=1) < r * 1.06) & (e[:, 2] < r * (np.cos(np.radians(sp['eye']['open'])) - 0.22))
        drop |= inn[f].all(1)
    v, f = M.keep_largest(v, f[~drop])
    v = S.snap(v, 3, 0.9)
    n = S.grad(v)
    log(f'皮 {len(f)} 面')

    # ---------------- まぶた・目の輪・しっぽを、同じ材質で足す
    nb = len(v)
    Lv, Ln, Lf, lid, tl, dr = [v], [n], [f], [np.zeros(nb)], [np.full(nb, -1.0)], [np.zeros((nb, 3))]
    fixed, k = [], nb
    for lv, ln, lf, bone in bits.lids(sp):
        Lv.append(lv); Ln.append(ln); Lf.append(lf + k)
        lid.append(np.ones(len(lv))); tl.append(np.full(len(lv), -1.0)); dr.append(np.zeros((len(lv), 3)))
        fixed.append((bone, k, k + len(lv)))
        k += len(lv)
    tv, tn, tf, tt, td = bits.tail(sp)
    Lv.append(tv); Ln.append(tn); Lf.append(tf + k); lid.append(np.zeros(len(tv))); tl.append(tt); dr.append(td)
    k_tail = k
    v, n, f = np.concatenate(Lv), np.concatenate(Ln), np.concatenate(Lf)
    lid, tl, dr = np.concatenate(lid), np.concatenate(tl), np.concatenate(dr)

    # ---------------- 重み。口を閉じた形へ戻す変換も、この重みで作る
    Ra, ta = np.array([B[b][0] for b in names]), np.array([B[b][1] for b in names])

    def back(W, v, n):
        X = np.einsum('ij,jkl->ikl', W, Ra)
        return np.einsum('ikl,il->ik', np.linalg.inv(X), v - W @ ta), unit(np.einsum('ilk,il->ik', X, n)), X
    J, W = np.zeros((len(v), 4), np.uint8), np.zeros((len(v), 4))
    a = v[:nb]
    for _ in range(2):          # 作図の位置と重みは、おたがいに要るので、2回まわす
        ji, jw = weigh(sp, S, v[:nb], Lf[0], a, head(v[:nb]), names)
        full = np.zeros((nb, len(names)))
        np.put_along_axis(full, ji.astype(int), jw, 1)
        a, na, X = back(full, v[:nb], n[:nb])
    J[:nb], W[:nb] = ji, jw
    A, NA, MX = v.copy(), n.copy(), np.tile(np.eye(3), (len(v), 1, 1))
    A[:nb], NA[:nb], MX[:nb] = a, na, X
    for bone, i, j in fixed:
        J[i:j, 0], W[i:j, 0] = names.index(bone), 1
    s = np.clip(tl[k_tail:] * form.TAIL, 0, form.TAIL - 1e-6)
    i0 = np.minimum(s.astype(int), form.TAIL - 1)
    u = ss(0.0, 1.0, (s - i0) * 1.0) * (i0 < form.TAIL - 1)       # 骨の間をなめらかに
    half = s - i0
    prev = np.maximum(i0 - 1, 0)
    wa = np.where(half < 0.5, 0.5 - half, 0) * (i0 > 0)
    wb = np.where(half > 0.5, half - 0.5, 0) * (i0 < form.TAIL - 1)
    ix = [names.index(f'tail{i + 1}') for i in range(form.TAIL)]
    J[k_tail:, 0], W[k_tail:, 0] = np.array(ix)[i0], 1 - wa - wb
    J[k_tail:, 1], W[k_tail:, 1] = np.array(ix)[np.where(wa > 0, prev, np.minimum(i0 + 1, form.TAIL - 1))], wa + wb
    del u
    log('重み')

    # ---------------- 展開図
    def scale(c):
        q = head(c)
        s = 1 + 0.95 * np.clip(1.5 - np.linalg.norm((q - np.array([0, -0.05, 0.75])) / np.array([0.90, 0.85, 0.75]), axis=1), 0, 1)
        s[(S.carve(c, 'mouth') < 0.01 * HS) & (outer.eval(c) < -0.05 * HS) & (q[:, 2] > 0.2)] = 0.55
        pn, D = S.nearest(c, 5)
        s[np.minimum(D[:, pn.index('hand')], D[:, pn.index('foot')]) <= D.min(1) + 1e-6] = 1.35
        s[(q[:, 2] < -0.5) | (c[:, 1] < 0.45) & (D[:, pn.index('body')] < 0.01)] *= 0.80      # 背中側は少し粗く
        return s
    src, tri, uv, per = M.unwrap(v, f, scale, margin=0.006)
    v, n, A, NA, MX, J, W, lid, tl, dr = (x[src] for x in (v, n, A, NA, MX, J, W, lid, tl, dr))
    log(f'uv: {len(v)} 点, {per:.3f} uv/単位, 使用率 {M._area2(uv, tri).sum():.2f}')

    def place(p, a, na, t, d):
        P = coat.Place(sp, S, a, na, p, np.where(t < -0.5, -1.0, np.clip(t, 0, 1)))
        P.dir = unit(d)
        return P

    P = place(v, A, NA, tl, dr)
    L, comb = coat.fur(P, S, lid, outer)
    # 毛の長さは頂点の間でつながるので、くちびるの縁や肉球にかかる三角形ごと 0 にする
    rim = ((coat.lip_far(P, S) < 0.020 * HS) | (S.carve(v, 'mouth') < 0.01 * HS) | (coat.pads(P) < 0.0008)) & (tl < 0)
    L[np.isin(src, np.unique(src[tri[rim[tri].any(1)]]))] = 0
    comb = np.einsum('ikl,il->ik', MX, comb)
    fur = np.concatenate([np.clip(comb, -1, 1), np.clip(L / FURMAX, 0, 1)[:, None]], 1)
    flow = M.uv_flow(v, tri, uv, comb) / (2 * per)
    log(f'毛 最長 {L.max() * m1 * 1000:.0f} mm')

    # ---------------- 絵
    tex = 512 if draft else 1024
    at = np.concatenate([v, n, A, NA, lid[:, None], tl[:, None], dr], 1)

    def spread(size):
        b, k = M.raster(uv, tri, at, size)
        x = b[k].astype(float)
        return b, k, x, place(x[:, :3], x[:, 6:9], unit(x[:, 9:12]), x[:, 13], x[:, 14:17])
    small, ms = M.raster(uv, tri, at, tex // 2)
    x = small[ms].astype(float)
    ao = np.ones((tex // 2, tex // 2), F)
    ao[ms] = ambient(S, x[:, :3], unit(x[:, 3:6]))
    ao = np.asarray(Image.fromarray(M.dilate(ao, ms)).resize((tex, tex), Image.BICUBIC))
    hb, hm, x, Q = spread(tex // 2)         # 毛束は半分の細かさで敷きつめ、同じ中心を色の絵でも使う
    lab = np.where(Q.tail >= 0, 3, np.where(Q.part('arm', 'hand') > 0.5, np.where(Q.p[:, 0] > 0, 1, 2), 0))
    fq, sq, side = coat.flow(Q)[0], coat.tuft_size(Q), x[:, 12] < 0.5
    dens = np.full(len(x), 1.0 / (per * tex / 2) ** 2) / np.maximum(scale(x[:, :3]), 0.1) ** 2
    tf = T.lay(Q.p[side], Q.n[side], fq[side], sq[side], dens[side], lab[side])
    d1, d2, i1 = T.assign(Q.p, sq, tf, lab)
    ridge = np.clip((d2 - d1) / np.maximum(d2 + d1, 1e-6), 0, 1)
    mb, _ = M.raster(uv, tri, MX.reshape(-1, 9), tex // 2)
    dv = np.einsum('ikl,il->ik', mb[hm].reshape(-1, 3, 3).astype(float), tf[0][i1] - Q.p)
    dv *= (ss(0.0, 0.07 * HS, coat.lip_far(Q, S) - 0.012 * HS) * ss(0.0, 0.007, coat.pads(Q)))[:, None]      # くちびると肉球の黒い色を引きずらない
    duv = T.uv_dir(hb[..., :3], hm, dv) / (tex / 2)
    from scipy.ndimage import distance_transform_edt
    duv *= np.minimum(1, distance_transform_edt(hm)[hm] / np.maximum(0.62 * np.linalg.norm(duv, axis=1) * (tex / 2), 1e-6))[:, None]      # 島の外まで寄せない
    img2 = np.zeros((tex // 2, tex // 2, 3), F)
    img2[hm] = np.concatenate([ridge[:, None], 0.5 + 0.5 * np.clip(duv / (per * TUFT), -1, 1)], 1)
    bt = io.BytesIO()
    Image.fromarray((np.clip(M.dilate(img2, hm), 0, 1) * 255 + 0.5).astype(np.uint8)).save(bt, 'WEBP', quality=78, method=5)
    _, mask, x, Q = spread(tex)
    lab = np.where(Q.tail >= 0, 3, np.where(Q.part('arm', 'hand') > 0.5, np.where(Q.p[:, 0] > 0, 1, 2), 0))
    e1, e2, ip = T.assign(Q.p, coat.tuft_size(Q), tf, lab)
    tid = np.random.default_rng(3).random(len(tf[0]))[ip]
    col = coat.paint(sp, S, outer, Q, x[:, 12], np.clip(ao[mask], 0, 1), tf[0][ip], tid, np.clip((e2 - e1) / np.maximum(e2 + e1, 1e-6), 0, 1))
    img = np.zeros((tex, tex, 3), F)
    img[mask] = col
    im = Image.fromarray((np.clip(M.dilate(img, mask), 0, 1) * 255 + 0.5).astype(np.uint8))
    im.save(os.path.join(CACHE, f'cat_{name}_tex.png'))
    bio = io.BytesIO()
    im.save(bio, 'WEBP', quality=sp.get('quality', 82), method=5)
    log(f'毛束 {len(tf[0])} 本, 絵 {len(bio.getvalue()) // 1024} KB + 束 {len(bt.getvalue()) // 1024} KB')

    # ---------------- GLB
    C = bits.build(sp, rig, bind, names)
    g = Glb()
    skin = g.material(name='fur', pbrMetallicRoughness={'baseColorTexture': {'index': g.image(bio.getvalue(), 'image/webp')}, 'metallicFactor': 0, 'roughnessFactor': 1})
    g.j['materials'][skin]['occlusionTexture'] = {'index': g.image(bt.getvalue(), 'image/webp')}  # 毛束の図（陰ではない）
    hard = g.material(name='hard', pbrMetallicRoughness={'metallicFactor': 0, 'roughnessFactor': 0.35})
    eye = g.material(name='eye', pbrMetallicRoughness={'metallicFactor': 0, 'roughnessFactor': 0.1, 'baseColorFactor': [1, 1, 1, 1]})
    node = {}
    for b in names:
        pr = rig.parent[b]
        node[b] = g.node(name=b, translation=[round(float(x) * m1, 6) for x in rig.pos[b] - (rig.pos[pr] if pr else 0)])
    for b in names:
        if rig.parent[b]:
            g.j['nodes'][node[rig.parent[b]]].setdefault('children', []).append(node[b])
    ibm = np.zeros((len(names), 4, 4), F)
    for i, b in enumerate(names):
        R, p = rig.world(bind, b)
        X = np.eye(4)
        X[:3, :3], X[:3, 3] = R.T, -R.T @ p * m1
        ibm[i] = X.T
    g.j['skins'] = [{'joints': [node[b] for b in names], 'inverseBindMatrices': g.acc(ibm.reshape(-1, 16), F32), 'skeleton': node['root']}]
    i8 = lambda x: (np.round(np.clip(x, -1, 1) * 127).astype(np.int8), I8, True)  # noqa: E731
    body = g.mesh('fur', [g.prim(v * m1, tri, skin, n, uv, None, J, W, extra={'_FUR': i8(fur), '_FLOW': i8(flow)}, ntype=I8)])
    hv, hn, hc, hf, hj, hw = C.arrays()
    acc = g.mesh('hard', [g.prim(hv * m1, hf, hard, hn, None, hc, hj, hw, ntype=I16)])
    ev, en, ef, es = bits.eyes(sp, rig)
    ey = g.mesh('eyes', [g.prim(ev * m1, ef, eye, en, extra={'_SIDE': (es, F32, False)}, ntype=I16)])
    g.j['nodes'][node['head']].setdefault('children', []).append(g.node(name='eyes', mesh=ey))
    top = g.node(name=name, children=[node['root'], g.node(name='body', mesh=body, skin=0), g.node(name='accessory', mesh=acc, skin=0)])
    c, R, r = form.eye_fit(sp, 1)
    from scipy.spatial.transform import Rotation
    r5 = lambda x: [round(float(k), 5) + 0.0 for k in x]  # noqa: E731
    rest = {m: form.arm(sp, d, True) for m, d in SIDES}
    lift = {m: r5(Rotation.from_matrix(form.lift(sp, d)).as_quat()) for m, d in SIDES}
    g.j['nodes'][top]['extras'] = {
        'v': 1, 'kind': 'cat', 'height': m1, 'gait': {'walk': {'speed': 0}, 'run': {'speed': 0}}, 'contact': {'sit_move': sp['contact']},
        'fur': {'max': FURMAX * m1, 'per': round(per / m1, 5), 'tuft': TUFT * m1},
        'eye': {'p': r5((c - rig.pos['head']) * m1), 'q': r5(Rotation.from_matrix(R).as_quat()), 'r': round(float(r) * m1, 5), 'open': sp['eye']['open'], 'low': sp['eye']['low'], 'wide': sp['eye']['wide']},
        'arm': {m: [r5(p * m1) for p in rest[m]] for m in rest}, 'lift': lift, 'top': round(float(v[:, 1].max()) * m1, 4)}
    g.j['scenes'][0]['nodes'] = [top]
    size = g.save(os.path.join(OUT, f'{name}.glb'))
    log(f'合計 {len(tri) + len(hf) + len(ef)} 面 (毛 {len(tri)}, 部品 {len(hf)}, 目 {len(ef)}), {size // 1024} KB')


if __name__ == '__main__':
    for a in [x for x in sys.argv[1:] if not x.startswith('--')]:
        build(a, '--draft' in sys.argv)
