"""犬の3Dモデル(GLB)を作る。

使い方: python build.py frank [--draft] [--check] [--redo]
出力  : public/assets/models/<id>.glb と、確認用の .cache/<id>_*.png
--draft 粗い下書き（約15秒）。形と色を決める間はこちらで足りる
--check 作り直して、いまの GLB と1バイトも違わないかだけを調べる（置きかえない）。共通の道具を直したら、決定済みの犬でこれを回す
--redo  決定済みの犬(vault.json)を、本人の新しい決定で作り直すときだけ付ける。付けなければ、書きかえずに止まる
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
sys.path.insert(0, HERE)
import groom as G  # noqa: E402
import mesh as M  # noqa: E402
import paint  # noqa: E402
import parts  # noqa: E402
import poses  # noqa: E402
import sculpt  # noqa: E402
import skin  # noqa: E402
import tufts as T  # noqa: E402
from glb import Glb, F32, I16, I8, U8  # noqa: E402
from implicit import polygonize  # noqa: E402
from rig import SIDES, ear_tip  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '../..'))
OUT = os.path.join(ROOT, 'public/assets/models')
CACHE = os.path.join(ROOT, '.cache')
FURMAX = 0.08
F = np.float32


def quat(R):
    from scipy.spatial.transform import Rotation
    return Rotation.from_matrix(R).as_quat()


def eye_more(e):
    """切れ長の目の形。書いた犬だけ、GLB に入れる（src/characters/fur.ts が、まぶたの線を同じ形に引く）"""
    out = {}
    if e['high'] or e['corner']:
        out['rim'] = [e['high'], *(e['corner'] or (0, 90, 1))]
    if e['arch']:
        out['arch'] = [x for q in e['arch'] for x in q]
    return out


def build(name, draft=False):
    t0 = time.time()
    os.makedirs(CACHE, exist_ok=True)
    log = lambda s: print(f'[{name}] {time.time()-t0:5.1f}s {s}', flush=True)  # noqa: E731
    sp = importlib.import_module(name).SPEC
    rig = sculpt.ready(sp)
    cord, ring = rig.cord, rig.pos['pendant']
    names = rig.names
    bind = poses.bind(rig, sp)
    S = sculpt.build(sp, rig, bind)
    outer = sculpt.build(sp, rig, bind, solid=True)
    Rh, th = rig.matrices(bind)['head']
    HC, HS = np.array(sp['HC']), sp['HS']
    head = lambda v: ((v - th) @ Rh - HC) / HS  # noqa: E731

    lo, hi = sp.get('box', ((-0.36, -0.03, -0.40), (0.36, 1.30, 0.46)))      # 皮を探す範囲
    v, f = polygonize(S, lo, hi, 0.0060 if draft else 0.0040)
    edge = [n for n, gap in zip(('右(-X)', '下', '後ろ', '左(+X)', '上', '前'), (*(v.min(0) - lo), *(hi - v.max(0)))) if gap < 0.008]
    if edge:
        raise SystemExit(f'皮が、探す範囲の外へはみ出して切れている: {edge}。設計書に box=((x,y,z),(x,y,z)) を足して広げる')
    v, f = M.keep_largest(v, f)
    # 顔・耳の縁・指先ほど細かく
    q = head(v)
    w = np.clip(1.30 - np.linalg.norm((q - np.array([0, 0.0, 0.13])) / np.array([0.15, 0.13, 0.11]), axis=1), 0, 1)
    m_, s_ = S.carve(v, 'mouth'), S.carve(v, 'socket')
    w = np.maximum(w, 0.95 * np.clip(1 - s_ / 0.018, 0, 1))
    w = np.maximum(w, 0.95 * np.clip(1 - m_ / 0.014, 0, 1) * (q[:, 2] > 0.02))
    pn, D = S.nearest(v, 5)
    near = {b: D[:, i] for i, b in enumerate(pn)}
    for b, k in (('ear_L', 0.58), ('ear_R', 0.58), ('hand', 0.72), ('foot', 0.55), ('leg', 0.30), ('arm', 0.32)):
        w = np.maximum(w, k * (near[b] < 0.006))
    for b, k in sp.get('dense', {}).items():        # 細い犬は、手足と胴の角が目立つので、細かく残す
        w = np.maximum(w, k * (near[b] < 0.006))
    w = np.maximum(w, 0.24)
    if sp['tail_fine']:
        w = np.maximum(w, sp['tail_fine'] * (near['tail'] < 0.006))
    v, f = M.decimate(v, f, sp['tris'][1 if draft else 0], w)
    # 目玉の裏にかくれる面は捨てる
    drop = np.zeros(len(f), bool)
    for m, d in SIDES:
        c, R, r = sculpt.eye_fit(sp, d)
        e = (((v - th) @ Rh) - c) @ R
        rr = np.linalg.norm(e, axis=1)
        inn = (rr < r * 1.06) & (e[:, 2] < r * (np.cos(np.radians(sp['eye']['open'])) - 0.22))
        drop |= inn[f].all(1)
    f = f[~drop]
    v, f = M.keep_largest(v, f)
    v = S.snap(v, 3, 0.9)
    n = S.grad(v)
    log(f'mesh {len(f)} tris')

    # まぶたを同じ皮の材質で足す
    nb = len(v)
    lid_bone = []
    B = rig.matrices(bind)
    Lv, Ln, Lf, Lk = [v], [n], [f], [np.zeros(nb)]
    k = nb
    for lv, ln, lf, bone in parts.lids(sp):
        R, t = B[bone]
        Lv.append(lv @ R.T + t)
        Ln.append(ln @ R.T)
        Lf.append(lf + k)
        Lk.append(np.ones(len(lv)))
        lid_bone.append((bone, k, k + len(lv)))
        k += len(lv)
    body_f = f
    # 重み: 近い骨から作図の姿勢を見積もり、重みを決め、もう一度その重みで戻す
    bn, D = S.nearest(v, 4)
    w0 = np.exp(-(D - D.min(1, keepdims=True)) / 0.02)
    w0 /= w0.sum(1, keepdims=True)
    Rb, tb = np.array([B[b][0] for b in bn]), np.array([B[b][1] for b in bn])

    def back(W, Rs, ts, v, n):
        Mx = np.einsum('ij,jkl->ikl', W, Rs)
        a = np.einsum('ikl,il->ik', np.linalg.inv(Mx), v - W @ ts)
        na = np.einsum('ilk,il->ik', Mx, n)
        return a, na / np.maximum(np.linalg.norm(na, axis=1, keepdims=True), 1e-9), Mx
    a, na, _ = back(w0, Rb, tb, v, n)
    ji, jw = skin.weights(sp, rig, S, v, body_f, a, head(v), names)
    full = np.zeros((nb, len(names)))
    np.put_along_axis(full, ji.astype(int), jw, 1)
    Ra, ta = np.array([B[b][0] for b in names]), np.array([B[b][1] for b in names])
    a, na, Mx = back(full, Ra, ta, v, n)
    v, n, f = np.concatenate(Lv), np.concatenate(Ln), np.concatenate(Lf)
    lid = np.concatenate(Lk)
    J, W = np.zeros((len(v), 4), np.uint8), np.zeros((len(v), 4))
    J[:nb], W[:nb] = ji, jw
    A, NA, MX = np.zeros((len(v), 3)), np.zeros((len(v), 3)), np.tile(np.eye(3), (len(v), 1, 1))
    A[:nb], NA[:nb], MX[:nb] = a, na, Mx
    for bone, i, j in lid_bone:
        J[i:j, 0], W[i:j, 0] = names.index(bone), 1
        R, t = B[bone]
        A[i:j], NA[i:j] = (v[i:j] - t) @ R, n[i:j] @ R
    log('weights')

    # 4本足のときの形: 骨で動かした皮を sculpt.quad_shape へ寄せる。そのずれを、皮を張る姿勢に戻してモーフにする
    qp = poses.quad(rig, sp)
    vq, nq = skin.deform(rig, qp, bind, names, J, W, v, n)
    Wa = np.zeros((len(v), len(names)))
    np.put_along_axis(Wa, J.astype(int), W, 1)
    part = lambda *b: Wa[:, [names.index(x) for x in b]].sum(1)  # noqa: E731
    paws = part('hand_L', 'hand_R', 'foot_L', 'foot_R')
    trunk = part('hips', 'spine', 'belly', 'chest', 'neck')
    face = np.clip(1 - trunk - paws - part(*[f'{a}{i}_{m}' for a in ('arm', 'leg') for i in (1, 2) for m, _ in SIDES]), 0, 1)
    hold = np.where(lid > 0.5, 1.0, np.maximum(G.ss(0.35, 0.85, face), G.ss(0.3, 0.8, paws)))
    # おなかの白い毛を外へ回す
    e = vq - np.array([0, 0.30, 0])
    phi = np.degrees(np.arctan2(np.abs(e[:, 0]), -e[:, 1]))
    da = np.radians(sp['quad']['form'].get('belly', 0) * G.ss(0, 45, phi) * G.ss(125, 65, phi) * G.ss(-0.34, -0.16, e[:, 2]) * G.ss(0.14, 0.0, e[:, 2])) * trunk
    ca, sa, sg = np.cos(da), np.sin(da), np.where(e[:, 0] < 0, -1.0, 1.0)
    turn = np.stack([sg * (np.abs(e[:, 0]) * ca - e[:, 1] * sa), np.abs(e[:, 0]) * sa + e[:, 1] * ca, e[:, 2]], 1) - e
    Sq = sculpt.quad_shape(sp, rig, qp)
    dq = turn + skin.settle(Sq, vq + turn, nq, f, 1 - hold, hold)
    fk, fz = sp['quad']['form']['foot']
    toe = lambda p, w: np.stack([0 * w, 0 * w, (p[:, 2] - (sp['quad']['hind'][1] + fz)) * (fk - 1) * w], 1)  # noqa: E731
    dq = dq + toe(vq, part('foot_L', 'foot_R') * (lid < 0.5))
    # 前足の色の境目を上へ: 手首からひじまでの皮を、脚にそって引き上げる
    fore = part('arm1_L', 'arm1_R', 'arm2_L', 'arm2_R') * (lid < 0.5)
    dq[:, 1] += sp['quad']['form']['sleeve'] * fore * G.ss(0.055, 0.115, vq[:, 1]) * G.ss(0.260, 0.150, vq[:, 1])
    hind = part('leg1_L', 'leg1_R', 'leg2_L', 'leg2_R', 'hips') * (lid < 0.5) * G.ss(-0.10, -0.18, vq[:, 2])      # 後ろ足は逆に、下へ
    dq[:, 1] -= sp['quad']['form']['cuff'] * hind * G.ss(0.060, 0.130, vq[:, 1]) * G.ss(0.330, 0.200, vq[:, 1])
    mq = Sq.grad(vq + dq)
    mq = nq + (mq - nq) * (np.clip(1 - 1.5 * hold, 0, 1) * G.ss(0.012, 0.004, np.abs(Sq.eval(vq + dq))) * G.ss(-0.2, 0.4, np.sum(nq * mq, 1)))[:, None]
    qv = skin.undo(rig, qp, bind, names, J, W, vq + dq) - v
    o_, X_ = np.zeros((1, 3)), np.eye(3)
    qn = np.stack([skin.undo(rig, qp, bind, names, J, W, vq + mq * 1.0) - skin.undo(rig, qp, bind, names, J, W, vq)], 0)[0]
    qn = qn / np.maximum(np.linalg.norm(qn, axis=1, keepdims=True), 1e-9) - n
    qv[lid > 0.5] = qn[lid > 0.5] = 0
    log(f'4本足の補正 平均 {np.linalg.norm(dq, axis=1).mean()*1000:.1f} mm, 最大 {np.linalg.norm(dq, axis=1).max()*1000:.0f} mm')

    def scale(c):
        q = head(c)
        s = np.ones(len(c))
        s += 0.75 * np.clip(1.45 - np.linalg.norm((q - np.array([0, 0.0, 0.12])) / np.array([0.13, 0.12, 0.11]), axis=1), 0, 1)
        s[(S.carve(c, 'mouth') < 0.0015) & (outer.eval(c) < -0.006) & (q[:, 2] > -0.02)] = 0.55
        pn, D = S.nearest(c, 5)
        s[np.minimum(D[:, pn.index('hand')], D[:, pn.index('foot')]) <= D.min(1) + 1e-6] = 1.45      # 指と肉球は細かく
        return s
    pn, D = S.nearest(v, 5)
    limb = [pn.index('arm'), pn.index('hand')]
    src, tri, uv, per = M.unwrap(v, f, scale, D[:, limb].min(1) < np.delete(D, limb, 1).min(1), tidy=sp.get('tidy', False))
    v, n, A, NA, MX, J, W, lid, qv, qn = (x[src] for x in (v, n, A, NA, MX, J, W, lid, qv, qn))
    log(f'uv: {len(v)} verts, {per:.3f} uv/m, 使用率 {M._area2(uv, tri).sum():.2f}')

    L, comb = paint.fur(sp, rig, S, v, A, NA, lid)
    # 毛の長さは頂点の間でつながるので、くちびるの縁や肉球にかかる三角形ごと 0 にする。残すと、黒い縁から黒い毛が生える
    def sole(p, a, na):
        nm, D = S.nearest(p, 5)
        return G.pads(sp, rig, a, na, G.soft_parts(nm, D, 0.010, G.level(sp, a[:, 1])))
    rim = (paint.lip_far(sp, S, v, A) < paint.lip_band(sp, A) + 0.0008) | (S.carve(v, 'mouth') < 0.0013) | (sole(v, A, NA) < 0.0008)
    L[np.isin(src, np.unique(src[tri[rim[tri].any(1)]]))] = 0
    comb = np.einsum('ikl,il->ik', MX, comb)
    fur = np.concatenate([np.clip(comb, -1, 1), np.clip(L / FURMAX, 0, 1)[:, None]], 1)
    flow = M.uv_flow(v, tri, uv, comb) / (2 * per)     # 毛の流れにそって 1m 進むと uv がどれだけ動くか

    tex = 1024 if draft else 2048
    at = np.concatenate([v, n, A, NA, lid[:, None]], 1)
    buf, mask = M.raster(uv, tri, at, tex)
    small, ms = M.raster(uv, tri, at, tex // 4)
    sp_ = small[ms].astype(float)
    sn = sp_[:, 3:6] / np.maximum(np.linalg.norm(sp_[:, 3:6], axis=1, keepdims=True), 1e-6)
    ao = np.ones((tex // 4, tex // 4), F)
    ao[ms] = paint.ambient(S, sp_[:, :3], sn)
    ao = M.dilate(ao, ms)
    ao = np.asarray(Image.fromarray(ao).resize((tex, tex), Image.BICUBIC))
    P = buf[mask].astype(float)
    # 毛束: 半分の細かさで敷きつめ、同じ中心を色の絵でも使う
    hb, hm = M.raster(uv, tri, at, tex // 2)
    Q = hb[hm].astype(float)
    unit = lambda x: x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-6)  # noqa: E731

    def grain(p, a, na):
        nm, D = S.nearest(p, 5)
        w = G.soft_parts(nm, D, 0.010, G.level(sp, a[:, 1]))
        return G.flow(sp, rig, a, na, w), G.tuft_size(sp, a, w), G.limb(sp, nm, D, a)
    fq, sq, lq = grain(Q[:, :3], Q[:, 6:9], unit(Q[:, 9:12]))
    fur_side = Q[:, 12] < 0.5
    dens = np.full(len(Q), 1.0 / (per * tex / 2) ** 2) / np.maximum(scale(Q[:, :3]), 0.1) ** 2
    tf = T.lay(Q[fur_side, 6:9], unit(Q[fur_side, 9:12]), fq[fur_side], sq[fur_side], dens[fur_side], lq[fur_side], e=sp['tuft']['long'])
    ctr = tf[0]
    d1, d2, i1 = T.assign(Q[:, 6:9], sq, tf, lq)
    ridge = np.clip((d2 - d1) / np.maximum(d2 + d1, 1e-6), 0, 1)
    # 中心へのずれ。作図の姿勢 → 皮を張る姿勢へ回してから、uv の向きに直す
    mxs = np.concatenate([MX.reshape(len(MX), 9)], 1)
    mb, _ = M.raster(uv, tri, mxs, tex // 2)
    dv = np.einsum('ikl,il->ik', mb[hm].reshape(-1, 3, 3).astype(float), ctr[i1] - Q[:, 6:9])
    # くちびると肉球のそばの毛は、束に寄せない。寄せると、黒い縁の色を引きずる
    dv *= (G.ss(0.0, 0.012, paint.lip_far(sp, S, Q[:, :3], Q[:, 6:9]) - paint.lip_band(sp, Q[:, 6:9])) * G.ss(0.0, 0.008, sole(Q[:, :3], Q[:, 6:9], unit(Q[:, 9:12]))))[:, None]
    duv = T.uv_dir(hb[..., :3], hm, dv) / (tex / 2)
    # 毛先を束へ寄せるとき、図の上で島の外（となりの島の別の色）まで行かないように抑える
    from scipy.ndimage import distance_transform_edt
    duv *= np.minimum(1, distance_transform_edt(hm)[hm] / np.maximum(0.62 * np.linalg.norm(duv, axis=1) * (tex / 2), 1e-6))[:, None]
    TUFT = 0.036  # 図の 1.0 が表す長さ(m)
    img2 = np.zeros((tex // 2, tex // 2, 3), F)
    img2[hm] = np.concatenate([ridge[:, None], 0.5 + 0.5 * np.clip(duv / (per * TUFT), -1, 1)], 1)
    img2 = M.dilate(img2, hm)
    bt = io.BytesIO()
    im2 = Image.fromarray((np.clip(img2, 0, 1) * 255 + 0.5).astype(np.uint8))
    im2.save(bt, 'WEBP', quality=sp['webp'][0], method=4)
    im2.save(os.path.join(CACHE, f'{name}_tuft.png'))
    log(f'毛束 {len(ctr)} 本 {len(bt.getvalue())//1024} KB')
    _, szp, lp = grain(P[:, :3], P[:, 6:9], unit(P[:, 9:12]))
    e1, e2, ip = T.assign(P[:, 6:9], szp, tf, lp)
    tid = np.random.default_rng(3).random(len(ctr))[ip]
    nz = lambda x: x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-6)  # noqa: E731
    col = paint.paint(sp, rig, S, outer, P[:, :3], nz(P[:, 3:6]), P[:, 6:9], nz(P[:, 9:12]), P[:, 12], np.clip(ao[mask], 0, 1),
                      ctr[ip], tid, np.clip((e2 - e1) / np.maximum(e2 + e1, 1e-6), 0, 1))
    img = np.zeros((tex, tex, 3), F)
    img[mask] = col
    img = M.dilate(img, mask)
    im = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8))
    im.save(os.path.join(CACHE, f'{name}_tex.png'))
    bio = io.BytesIO()
    im.save(bio, 'WEBP', quality=sp['webp'][1], method=4)
    log(f'paint {len(bio.getvalue())//1024} KB')

    # 革ひもの重みは、いちばん近い皮から借りる
    from scipy.spatial import cKDTree
    Wf = np.zeros((len(v), len(names)))
    np.put_along_axis(Wf, J.astype(int), W, 1)
    ok = lid < 0.5
    _, near_i = cKDTree(A[ok]).query(cord)
    cw = Wf[ok][near_i]
    cb = ['spine', 'chest', 'neck', 'head']
    cw = cw[:, [names.index(b) for b in cb]]
    cw[:, 3] = 0
    front = np.clip(1 - np.abs(cord[:, 0]) / 0.09, 0, 1) * (cord[:, 2] > 0)
    cw = cw / np.maximum(cw.sum(1, keepdims=True), 1e-9)
    cw = cw * (1 - front[:, None]) + np.array([0, 1, 0, 0]) * front[:, None]
    for _ in range(3):
        cw = (np.roll(cw, 1, 0) + 2 * cw + np.roll(cw, -1, 0)) / 4
    cw /= cw.sum(1, keepdims=True)
    C = parts.build(sp, rig, bind, names, cord, cw, cb, ring)
    log('parts')

    g = Glb()
    k = sp['scale']
    skin_mat = g.material(name='fur', pbrMetallicRoughness={'baseColorTexture': {'index': g.image(bio.getvalue(), 'image/webp')}, 'metallicFactor': 0, 'roughnessFactor': 1})
    tuft_img = g.image(bt.getvalue(), 'image/webp')
    g.j['materials'][skin_mat]['occlusionTexture'] = {'index': tuft_img}  # 毛束の図（陰ではない）
    hard_mat = g.material(name='hard', pbrMetallicRoughness={'metallicFactor': 0, 'roughnessFactor': 0.35})
    eye_mat = g.material(name='eye', pbrMetallicRoughness={'metallicFactor': 0, 'roughnessFactor': 0.1, 'baseColorFactor': [1, 1, 1, 1]})
    node = {}
    for b in names:
        pr = rig.parent[b]
        node[b] = g.node(name=b, translation=[float(x) * k for x in rig.pos[b] - (rig.pos[pr] if pr else 0)])
    for b in names:
        if rig.parent[b]:
            g.j['nodes'][node[rig.parent[b]]].setdefault('children', []).append(node[b])
    if sp['ear']['fold']:
        for m, d in SIDES:
            g.j['nodes'][node[f'ear2_{m}']]['extras'] = {'tip': [round(float(x) * k, 5) for x in ear_tip(sp, d)]}
    ibm = np.zeros((len(names), 4, 4), F)
    for i, b in enumerate(names):
        R, p = rig.world(bind, b)
        X = np.eye(4)
        X[:3, :3], X[:3, 3] = R.T, -R.T @ p * k
        ibm[i] = X.T  # 列優先
    g.j['skins'] = [{'joints': [node[b] for b in names], 'inverseBindMatrices': g.acc(ibm.reshape(-1, 16), F32), 'skeleton': node['root']}]
    i8 = np.round(np.clip(fur, -1, 1) * 127).astype(np.int8)
    f8 = np.round(np.clip(flow, -1, 1) * 127).astype(np.int8)
    p1 = g.prim(v * k, tri, skin_mat, n, uv, None, J, W, extra={'_FUR': (i8, I8, True), '_FLOW': (f8, I8, True)}, ntype=I8)
    p1['targets'] = [{'POSITION': g.unit(qv * k, I16, minmax=True), 'NORMAL': g.unit(qn, I8)}]
    m1 = g.mesh('fur', [p1])
    g.j['meshes'][m1]['weights'] = [0]
    g.j['meshes'][m1]['extras'] = {'targetNames': ['quad']}
    hv, hn, hc, hf, hj, hw = C.arrays()
    p2 = g.prim(hv * k, hf, hard_mat, hn, None, hc, hj, hw, ntype=I16)
    # 革ひもは、4本足のときも首の毛の同じ所を通る。皮と同じ重みで動かした位置へ、モーフで合わせる
    # うなじから胸へ下がる斜めの面で、皮のすぐ外を一周させる
    (yb, zb), (yf, zf) = sp['quad']['form']['cord']
    B0, F0 = np.array([0, yb, zb]), np.array([0, yf, zf])
    a_ = 2 * np.pi * np.arange(len(cord)) / len(cord)
    o_, dr_ = B0 + (F0 - B0) * 0.52, np.stack([np.sin(a_), 0 * a_, 0 * a_], 1) + np.cos(a_)[:, None] * (F0 - B0) / np.linalg.norm(F0 - B0)
    vk, nk = skin.deform(rig, qp, bind, names, J[ok], W[ok], v[ok] + qv[ok], n[ok] + qn[ok])
    tree = cKDTree(vk)

    def height(p):       # 皮からの高さ
        _, i_ = tree.query(p, k=6)
        return np.einsum('ijk,ijk->ij', p[:, None] - vk[i_], nk[i_]).mean(1)
    ca_ = np.cos(a_)      # +1=胸 -1=うなじ。うなじでは、首の毛の中へもぐらせる
    cordq = sculpt.wrap(o_, dr_, height, -0.016 + (0.0235 + 0.005 * np.maximum(0, ca_) ** 2) * G.ss(-0.80, -0.35, ca_))
    i0, i1, seg = C.span['cord']
    dv = np.zeros_like(hv)
    dv[i0:i1] = skin.undo(rig, qp, bind, names, hj[i0:i1], hw[i0:i1], parts.H.tube(cordq, sp['cord']['r'], seg)[0]) - hv[i0:i1]
    at_ = np.flatnonzero(np.abs(dv).max(1) > 1e-7)
    p2['targets'] = [{'POSITION': g.sparse(len(hv), at_, dv[at_] * k)}]
    m2 = g.mesh('hard', [p2])
    g.j['meshes'][m2]['weights'] = [0]
    g.j['meshes'][m2]['extras'] = {'targetNames': ['quad']}
    n1, n2 = g.node(name='body', mesh=m1, skin=0), g.node(name='accessory', mesh=m2, skin=0)
    et = 0
    for m, d in SIDES:
        c, R, r = sculpt.eye_fit(sp, d)
        ev, en, ef = parts.ball(r * k, sp['eye']['open'] + (sp['eye']['corner'] or (0,))[0])
        et += len(ef)
        me = g.mesh(f'eye_{m}', [g.prim(ev, ef, eye_mat, en)])
        e = g.node(name=f'eye_{m}', mesh=me, translation=[float(x) * k for x in c - rig.pos['head']], rotation=[float(x) for x in quat(R)])
        g.j['nodes'][node['head']].setdefault('children', []).append(e)
    top = g.node(name=name, children=[node['root'], n1, n2])
    ex = {'v': 2, 'height': k, 'fur': {'max': FURMAX * k, 'per': round(per / k, 5), 'tuft': TUFT * k}, 'eye': {'r': round(float(r) * k, 5), 'open': sp['eye']['open'], 'low': sp['eye'].get('low', 0), **eye_more(sp['eye'])},
          'gait': {'walk': {'speed': 1.15 * k}, 'run': {'speed': 2.6 * k}}, 'brow': [round(sp['eye']['c'][0] * HS * k, 4), round((HC[1] + (sp['eye']['c'][1] + 0.059) * HS) * k, 4)]}
    import clips
    clips.export(g, node, rig, sp, ex)
    ex['quad']['pendant'] = [round(float(x) * k, 5) + 0.0 for x in cordq[0] + np.array([0, -0.0125, 0.004])]  # +0.0 で -0 を消す
    nose = skin.deform(rig, qp, bind, names, hj, hw, hv)
    nose = nose[np.abs(nose[:, 0]) < 0.03]
    ex['quad']['nose'] = [round(float(x) * k, 4) for x in nose[nose[:, 2].argmax(), 1:]]  # 鼻先の高さと、体の中心からの前後。壁との当たり判定の試験に使う
    g.j['nodes'][top]['extras'] = ex
    g.j['scenes'][0]['nodes'] = [top]
    os.makedirs(OUT, exist_ok=True)
    now = os.path.join(OUT, f'{name}.glb')
    if '--check' in sys.argv:
        new = os.path.join(CACHE, f'{name}_check.glb')
        g.save(new)
        same = open(new, 'rb').read() == open(now, 'rb').read()
        log('いまの GLB と同じ' if same else f'違う: いまの GLB と一致しない（新しいほうは {new}）')
        if not same:
            sys.exit(1)
        return
    size = g.save(now)
    log(f'合計 {len(tri) + len(hf) + et} 面 (毛 {len(tri)}, 部品 {len(hf)}, 目 {et}), {size//1024} KB')
    if '--dump' in sys.argv:
        np.savez(os.path.join(CACHE, f'{name}.npz'), v=v, n=n, f=tri, a=A, na=NA, J=J, W=W, uv=uv, L=L, hv=hv, hn=hn, hf=hf, hc=hc, hj=hj, hw=hw, qv=qv, qn=qn, dv=dv, span=np.array([i0, i1, seg]))


if __name__ == '__main__':
    import vault
    for a in [x for x in sys.argv[1:] if not x.startswith('--')]:
        if a in vault.kept() and not {'--check', '--redo'} & set(sys.argv):
            raise SystemExit(f'{a} は決定済みなので、書きかえない。変わっていないかを見るなら --check、本人の新しい決定で作り直すなら --redo')
        build(a, '--draft' in sys.argv)
