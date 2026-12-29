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
    """皮を張る姿勢: 立ち姿と4本足の、ちょうど中間。口は少し開けておく。"""
    p = Pose(rig)
    p.rot('jaw', sp['jaw_open'])
    from implicit import rx
    import numpy as np
    for n in 'LR':
        a = rig.pos[f'leg1_{n}']
        R = rx(-40)
        p.r[f'leg1_{n}'] = R
        f = rig.pos[f'foot_{n}']
        p.t[f'foot_{n}'] = a + R @ (f - a) - f
        p.r[f'foot_{n}'] = R
        s, h = rig.pos[f'arm1_{n}'], rig.pos[f'hand_{n}']
        p.r[f'arm1_{n}'] = rx(-38)
        p.r[f'hand_{n}'] = rx(-20)
    return p


def quad(rig, sp, jaw=0.0):
    """4本足で立つ。胴は低く、頭は起こして前を見る"""
    p = Pose(rig)
    q = {'hips': (0.268, -0.190), 'pitch': (85, 3, -10, -34, -44), 'hind': (0.108, -0.262), 'fore': (0.098, 0.112), **sp.get('quad', {})}
    p.move('hips', 0, q['hips'][0] - rig.pos['hips'][1], q['hips'][1])
    for b, a in zip(('hips', 'spine', 'chest', 'neck', 'head'), q['pitch']):
        p.rot(b, a)
    p.move('belly', 0, 0, -q.get('tuck', 0.058))
    if jaw:
        p.rot('jaw', jaw)
    for n, d in (('L', 1), ('R', -1)):
        p.foot(n, (d * q['hind'][0], 0.058, q['hind'][1]), knee=(0.1, 0.1, 1))
        p.hand(n, (d * q['fore'][0], 0.062, q['fore'][1]), elbow=(0.1, 0.0, -1), face=((0, -0.12, 1), (0, 1, 0.12)))
    return p
