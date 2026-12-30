"""皮の重み。骨ごとの部品までの距離から求め、口・耳・背骨は位置から直接決めて、最後に面に沿ってなじませる。"""
from __future__ import annotations
import numpy as np
from groom import ear_local, level, ss
from mesh import adjacency
from rig import SIDES, ear_fold


def lip_surface(sp, x, z):
    """閉じた口の線の高さ（頭の座標）。implicit._lip と同じ式"""
    q = sp['lip']
    if q['arc']:
        from implicit import arc
        return arc(x, z, q['arc'])[0]
    t = np.clip((z - q['z0']) / (q['z1'] - q['z0']), 0, 1)
    t = 1 - (1 - t) ** q['bow'] if q['bow'] else t * t * (3 - 2 * t)
    s = np.minimum(1.3, np.abs(x) / q['ax'])
    return q['y0'] + (q['y1'] - q['y0']) * t + q['curl'] * s * s - q['wave'] * np.sin(np.minimum(1.0, np.abs(x) / (q['ax'] * q['dip'])) * np.pi) * t


def lip_slope(sp, x, z):
    """弧の口（lip.arc）で、線からの高さの差を、線からの距離に直す倍率。急に上がる口角の近くでも、線の太さをそろえる"""
    from implicit import arc
    return arc(x, z, sp['lip']['arc'])[1] if sp['lip']['arc'] else 1.0


def lip_past(sp, x, z):
    """弧の口（lip.arc）で、口角の先へどれだけ出ているか（頭の座標の長さ）。線を口角で丸く終わらせる"""
    if not sp['lip']['arc']:
        return 0.0
    zc, end = sp['lip']['arc'][5], np.radians(sp['lip']['arc'][6])
    a = np.arctan2(np.abs(x), z - zc)
    return (np.maximum(0.0, a - 0.97 * end) + 0.09 * np.maximum(0.0, a - 0.72 * end)) * np.hypot(x, z - zc)     # 口角へ向かって細くしてから、終わらせる


def jaw_weight(sp, q, th):
    """q: 口を th 度開けた姿勢での、頭の座標。上くちびるより下で、あごの前にある所ほど 1"""
    y, z = sp['jaw_axis']
    c, s = np.cos(np.radians(th)), np.sin(np.radians(th))
    up = lip_surface(sp, q[:, 0], q[:, 2])
    # 下くちびるの高さ: 上の面を軸で回したもの（z を数回合わせ直す）
    zz = q[:, 2].copy()
    for _ in range(4):
        yl = lip_surface(sp, q[:, 0], zz) - y
        zz = (q[:, 2] - z - yl * s) / c + z  # 回した点の z = yl*sin + (zz-z)*cos
    yl = lip_surface(sp, q[:, 0], zz) - y
    lo = y + yl * c - (zz - z) * s
    gap = np.maximum(up - lo, 0.010)
    a = ss(0.0, 1.0, (up - q[:, 1]) / gap)
    b = ss(0.000, 0.062, q[:, 2]) * ss(*sp['lip']['side'], np.abs(q[:, 0])) * ss(-0.175, -0.120, q[:, 1])
    return a * b


def weights(sp, rig, S, v, f, a, qh, names, smooth=10):
    """v: 皮を張る姿勢, a: 作図の姿勢, qh: 皮を張る姿勢での頭の座標"""
    bn, D = S.nearest(v, 4)
    n = len(v)
    W = np.zeros((n, len(names)))
    k = np.full(len(bn), 0.018)
    d = D - D.min(1, keepdims=True)
    w = np.exp(-d / k)
    w /= w.sum(1, keepdims=True)
    for i, b in enumerate(bn):
        W[:, names.index(b)] = w[:, i]
    I = {b: i for i, b in enumerate(names)}
    # 背骨: 高さでなめらかに分ける
    ts = [I[b] for b in ('hips', 'spine', 'chest', 'neck')]
    tot = W[:, ts].sum(1)
    y, Y = a[:, 1], level(sp, a[:, 1])
    c = sp['bend']
    h = np.zeros((n, 4))
    h[:, 0] = 1 - ss(c[0], c[1], y)
    h[:, 1] = ss(c[0], c[1], y) - ss(c[1], c[2], y)
    h[:, 2] = ss(c[1], c[2], y) - ss(c[2], c[3], y)
    h[:, 3] = ss(c[2], c[3], y)
    # おなか: 4本足のときに引っこめ、息づかいでふくらませる
    g = 0.9 * ss(-0.01, 0.10, a[:, 2]) * ss(0.17, 0.26, Y) * ss(0.56, 0.44, Y)
    for j, i in enumerate(ts):
        W[:, i] = tot * h[:, j] * (1 - g)
    W[:, I['belly']] = tot * g
    # あごは後で位置から決めるので、いったん頭へ
    W[:, I['head']] += W[:, I['jaw']]
    W[:, I['jaw']] = 0
    # なじませる
    A = adjacency(f, n)
    deg = np.asarray(A.sum(1)).ravel()
    for _ in range(smooth):
        W = 0.5 * W + 0.5 * (A @ W) / deg[:, None]
    # 足先: 足首・手首から先は、その骨だけで動かす。脚につられて足の裏が浮かないように
    for m, _ in SIDES:
        A_, E_ = rig.pos[f'hand_{m}'], rig.pos[f'arm2_{m}']
        u = (A_ - E_) / np.linalg.norm(A_ - E_)
        for src, dst, g in ((f'leg2_{m}', f'foot_{m}', ss(0.100, 0.062, Y)), (f'arm2_{m}', f'hand_{m}', ss(-0.020, 0.020, (a - A_) @ u))):
            t = W[:, I[src]] * g
            W[:, I[src]] -= t
            W[:, I[dst]] += t
    # 耳: 根もと → 先
    for m, s in SIDES:
        e, _ = ear_local(sp, a, s)
        u = e[:, 1] / sp['ear']['L']
        t = W[:, I[f'ear1_{m}']] + W[:, I[f'ear2_{m}']]
        g = ss(0.26, 0.58, u)
        if sp['ear']['fold']:       # 折れ耳: 折り目から先を ear2 に
            f = ear_fold(sp, s)
            g = ss(-0.10, 0.10, (np.sin(f[2]) * e[:, 0] + np.cos(f[2]) * (e[:, 1] - f[1] * sp['ear']['L'])) / sp['ear']['L'])
        W[:, I[f'ear1_{m}']] = t * (1 - g)
        W[:, I[f'ear2_{m}']] = t * g
    H = I['head']
    j = jaw_weight(sp, qh, sp['jaw_open'])
    head = W[:, H].copy()
    W[:, H] = head * (1 - j)
    W[:, I['jaw']] = head * j
    # 口の角と眉: 上から重ねる
    for m, s in SIDES:
        c = np.array([s * sp['lip_corner'][0], *sp['lip_corner'][1:]])
        e = qh - c
        r = np.linalg.norm(e / np.stack([0 * e[:, 0] + 0.034, np.where(e[:, 1] > 0, sp['lip_reach'], 0.034), 0 * e[:, 0] + 0.042], 1), axis=1)
        g = 0.85 * np.exp(-r * r)
        if sp['lip_top']:           # 口角の引きを、目の手前で消す
            g = g * (1 - ss(*sp['lip_top'], qh[:, 1]))
        x, yy = sp['eye']['c']
        rb = np.linalg.norm((qh - np.array([s * x, yy + 0.059, 0.09])) / np.array([0.042, 0.022, 0.07]), axis=1)
        gb = 0.60 * np.exp(-rb * rb)
        on = ss(0.3, 0.9, W[:, H] + W[:, I['jaw']])
        for src, dst, gg in ((H, f'brow_{m}', gb), (H, f'lip_{m}', g), (I['jaw'], f'lipj_{m}', g)):
            t = W[:, src] * gg * on
            W[:, src] -= t
            W[:, I[dst]] += t
    return top4(W)


def top4(W):
    ji = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, ji, 1)
    w[w < 0.004] = 0
    w /= w.sum(1, keepdims=True)
    return np.where(w > 0, ji, 0).astype(np.uint8), w


def deform(rig, pose, bind, names, ji, w, v, n=None):
    """皮を姿勢 pose へ動かす（ゲームの中と同じ計算）"""
    B, P = rig.matrices(bind), rig.matrices(pose)
    R = np.array([P[b][0] @ B[b][0].T for b in names])
    t = np.array([P[b][1] - P[b][0] @ B[b][0].T @ B[b][1] for b in names])
    M = np.einsum('ij,ijkl->ikl', w, R[ji])
    o = np.einsum('ikl,il->ik', M, v) + np.einsum('ij,ijk->ik', w, t[ji])
    if n is None:
        return o
    m = np.einsum('ikl,il->ik', M, n)
    return o, m / np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)


def undo(rig, pose, bind, names, ji, w, v):
    """姿勢 pose での位置から、皮を張る姿勢での位置へ戻す"""
    B, P = rig.matrices(bind), rig.matrices(pose)
    R = np.array([P[b][0] @ B[b][0].T for b in names])
    t = np.array([P[b][1] - P[b][0] @ B[b][0].T @ B[b][1] for b in names])
    M = np.einsum('ij,ijkl->ikl', w, R[ji])
    return np.einsum('ikl,il->ik', np.linalg.inv(M), v - np.einsum('ij,ijk->ik', w, t[ji]))


def settle(S, v, n, f, on, hold, lam=4.0, rounds=3, reach=0.10):
    """皮 v を、形 S の表面へなめらかに寄せたときのずれ。
    on: 寄せてよい度合い 0..1 / hold: 動かしてはいけない度合い 0..1。向きの合わない所（わきの下など）は、まわりにならう"""
    from scipy.sparse import diags
    from scipy.sparse.linalg import splu
    A = adjacency(f, len(v))
    L = diags(np.asarray(A.sum(1)).ravel()) - A
    d = np.zeros_like(v)
    for i in range(rounds):
        p = v + d
        t = S.snap(p, 6, 0.9) - v
        far = np.linalg.norm(t, axis=1)
        c = on * ss(0.15, 0.65, np.sum(n * S.grad(v + t), 1)) * ss(reach, 0.75 * reach, far)
        k = c + 30.0 * hold
        M = splu((diags(k + 1e-5) + (lam / 3 ** i) * L).tocsc())
        d = M.solve(c[:, None] * t)
    return d
