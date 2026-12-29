"""造形の確認と、皮の補正に使う決まった姿勢。"""
from rig import Pose


def stand(rig, jaw=0.0):
    p = Pose(rig)
    if jaw:
        p.rot('jaw', jaw)
    for n in 'LR':
        p.foot(n, rig.pos[f'foot_{n}'])
    return p


def bind(rig, sp):
    """皮を張る姿勢: 立ち姿と4本足の、ちょうど中間。口は少し開け、腕は胴から離しておく（近いと、わきの下で皮がくっつく）"""
    p = Pose(rig)
    p.rot('jaw', sp['jaw_open'])
    from implicit import rx, rz
    import numpy as np
    for n, d in (('L', 1), ('R', -1)):
        a = rig.pos[f'leg1_{n}']
        R = rx(-40)
        p.r[f'leg1_{n}'] = R
        f = rig.pos[f'foot_{n}']
        p.t[f'foot_{n}'] = a + R @ (f - a) - f
        p.r[f'foot_{n}'] = R
        s, h = rig.pos[f'arm1_{n}'], rig.pos[f'hand_{n}']
        p.r[f'arm1_{n}'] = rz(d * 26) @ rx(-38)
        p.r[f'hand_{n}'] = rx(-20)
    return p


def quad(rig, sp, jaw=0.0):
    """4本足で立つ。背中は水平、首を起こして頭を高く保つ。

    back: 腰・背・胸・首・頭の骨の (高さ, 前後, 立ち姿から前へ倒れた角度)。立ち姿より胴が長くなるぶんは、骨の間がのびる
    hind, fore: 後ろ足・前足の (外, 前) / leg, arm: 脚と前足の付け根を (外, 上) へずらす量 / tuck: おなかを引き上げる量
    """
    p = Pose(rig)
    q = sp['quad']
    a0 = 0
    for b, (y, z, a) in zip(('hips', 'spine', 'chest', 'neck', 'head'), q['back']):
        R, o = p.world(rig.parent[b])
        p.t[b] = R.T @ ((0, y, z) - o) - (rig.pos[b] - rig.pos[rig.parent[b]])
        p.rot(b, a - a0)
        a0 = a
    p.move('belly', 0, 0, -q['tuck'])
    ankle, wrist = sp['leg'][2][1], 0.058 * sp['limb']['hand']      # 床に付けたときの、足首と手首の高さ
    if jaw:
        p.rot('jaw', jaw)
    for n, d in (('L', 1), ('R', -1)):
        for b, k in (('leg1', 'leg'), ('arm1', 'arm')):       # 付け根のずれは床から見た向きで決め、親の骨の向きに直す
            R = p.world(rig.parent[f'{b}_{n}'])[0]
            p.move(f'{b}_{n}', *(R.T @ (d * q[k][0], q[k][1], 0)))
        p.foot(n, (d * q['hind'][0], ankle, q['hind'][1]), knee=(0.1, 0.1, 1))
        p.hand(n, (d * q['fore'][0], wrist, q['fore'][1]), elbow=(0.1, 0.0, -1), face=((0, -0.50, 1), (0, 1, 0.50)))     # 手首を上げ、指を床に付ける
    return p
