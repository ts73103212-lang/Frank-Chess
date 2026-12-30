"""ルカの設計書（ゴールデンレトリバー）。下書き中。フランクとのちがいだけを書く。

手本（立ち姿3面）を 1身長=815画素・床 853 で測った高さ: 目 0.922 / 鼻 0.893 / 口角 0.862 / 革ひもの横 0.705 / 耳の先 0.75 / 手の先 0.295 / 股 0.20
立つだけの犬（looks.ts の upright）。4本足のデータはフランクから受けついだまま（quad）で、合わせていない。
"""
import numpy as np
from frank import SPEC as FRANK
from groom import along, ss
from spec import derive

TAIL = ((0, 0.300, -0.060), (0, 0.262, -0.120), (0, 0.250, -0.175), (0, 0.272, -0.222), (0, 0.318, -0.245), (0, 0.378, -0.228))


def white(P, W):
    """こがね色からクリーム色への、なだらかな移り変わり 0..1。境目の線は作らない"""
    p, q, j, w = P.p, P.q, P.j, P.w
    ax, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]
    # 顔: 口もと・あご・のど・額のまん中
    d = np.sqrt((ax / 0.105) ** 2 + ((y + 0.030) / np.where(y > -0.030, 0.046, 0.064)) ** 2 + (np.maximum(0, 0.20 - z) / 0.105) ** 2)
    muz = ss(1.55, 0.80, d + 0.10 * j)
    low = 0.85 * ss(-0.015, -0.090, y + 0.010 * j) * ss(0.00, 0.09, z) * ss(0.13, 0.05, ax)
    line = 0.50 * ss(0.036, 0.008, ax + 0.004 * j) * ss(0.02, 0.07, z)
    out = P.part('head', 'muzzle', 'jaw') * np.maximum(np.maximum(muz, low), line)
    # 胸からおなか
    h = p[:, 1]
    lim = np.interp(h, (0.18, 0.25, 0.33, 0.45, 0.58, 0.68, 0.76), (14, 18, 26, 34, 42, 56, 72))
    top = np.interp(h, (0.18, 0.28, 0.40, 0.55, 0.70, 0.80), (0.50, 0.65, 0.85, 1.0, 1.0, 0.95))
    bib = top * ss(24, -16, P.around - lim - 9 * j)
    out += P.part('body', 'neck') * bib
    # 脚と足先、腕と手: 先へ行くほど淡く
    f = ss(130, 40, P.around)
    out += P.part('leg') * np.maximum(0.95 * ss(0.145 + 0.060 * f, 0.050 + 0.030 * f, h + 0.016 * j), 0.45 * bib)
    out += P.part('foot')
    for m, s in (('L', 1), ('R', -1)):
        a, b = P.rig.pos[f'arm2_{m}'], P.rig.pos[f'hand_{m}']
        t = (p - a) @ (b - a) / np.dot(b - a, b - a)
        out += P.part('arm') * (p[:, 0] * s > 0) * 0.95 * ss(0.45, 1.05, t + 0.10 * j)
    out += P.part('hand')
    t, _, o = along(TAIL, p)
    out += P.part('tail') * np.maximum(0.60 * ss(0.62, 1.0, t + 0.06 * j), 0.30 * ss(-0.2, -0.9, o[:, 1]) * ss(0.2, 0.5, t))
    return np.clip(out, 0, 1)


def marks(P):
    """目のまわりの濃いこがね色 / 前髪の下の陰 / 耳のふちとしっぽの先の淡い毛"""
    e = P.eye()
    r = np.hypot(e[:, 0] - 0.10, (e[:, 1] - 0.25) / 1.15)
    ring = P.part('head', 'muzzle') * ss(2.7, 1.5, r + 0.25 * P.j) * ss(-1.6, -0.6, e[:, 1] - 0.25 * e[:, 0]) * ss(-0.5, 0.3, e[:, 2]) * ss(0.165, 0.105, P.q[:, 2])
    v = e[:, 1] + 0.22 * np.maximum(0, e[:, 0] + 0.5) ** 2 + 0.10 * np.minimum(0, e[:, 0] + 0.5)      # 目頭の側がいちばん高い弧
    arch = P.part('head') * ss(1.35, 1.75, v + 0.10 * P.j) * ss(2.55, 2.05, v + 0.10 * P.j) * ss(-1.5, -0.8, e[:, 0]) * ss(2.4, 1.2, e[:, 0]) * ss(-1.5, -0.3, e[:, 2])
    u, s = P.ear()
    t, _, _ = along(TAIL, P.p)
    rim = P.part('ear_L', 'ear_R') * 0.55 * np.maximum(ss(0.55, 0.95, s + 0.12 * P.j), ss(0.80, 1.0, u + 0.05 * P.j))
    crease = P.part('head', 'neck') * 0.75 * ss(0.030, 0.012, np.minimum(*(np.linalg.norm((P.q - np.array([d * 0.112, -0.020, -0.012])) / np.array([0.7, 2.6, 0.9]), axis=1) for d in (1, -1))) + 0.004 * P.j)
    return [(crease, '#C67A34', '#9E5820', '#E09A55'), (0.85 * ring, '#E7934A', '#BE6A2C', '#F8B272'), (0.70 * arch, '#B8662A', '#96501E', '#D8884A'), (rim, '#FFC98C', '#EFA75E', '#FFE3BC')]


def fringe(q):
    """まん中で分かれた前髪の範囲 0..1（頭の座標）"""
    ax = np.abs(q[:, 0])
    return ss(0.084, 0.108, q[:, 1] + 0.35 * np.maximum(0, ax - 0.05)) * ss(-0.045, 0.010, q[:, 2]) * ss(0.135, 0.105, ax)


def hair(P, L):
    """長くする所: しっぽ, 前髪, 耳のふちと先"""
    t, _, o = along(TAIL, P.p)
    L = L + P.part('tail') * (0.036 * ss(-0.05, 0.25, t) + 0.010 * ss(0.4, 0.9, t) + 0.020 * ss(0.1, -0.8, o[:, 1]))
    L = L + P.part('head') * 0.030 * fringe(P.q)
    u, s = P.ear()
    return L + P.part('ear_L', 'ear_R') * (0.014 * ss(0.15, 0.75, s) + 0.010 * ss(0.7, 1.0, u))


def comb(P, F):
    t, g, o = along(TAIL, P.p)
    F = F + P.part('tail')[:, None] * (1.5 * g + 0.55 * o - np.array([0, 0.45, -0.9]))
    f = (P.part('head') * fringe(P.q))[:, None]
    side = np.sign(P.q[:, 0])[:, None] * np.array([1.0, 0, 0])
    F = F * (1 - f) + f * (side + np.array([0, 0.25, 0.25]) - np.array([0, 1.3, 0]) * ss(0.03, 0.10, np.abs(P.q[:, 0]))[:, None])
    return F


SPEC = derive(
    FRANK, id='luca', scale=1.30,
    HC=(0, 0.889, 0.028), HS=0.78,
    box=((-0.36, -0.03, -0.42), (0.36, 1.30, 0.40)),
    hips=(0, 0.325, 0.025), spine=(0, 0.440, 0.040), belly=(0, 0.370, 0.095), chest=(0, 0.560, 0.045), neck=(0, 0.685, 0.036), head=(0, 0.785, 0.024),
    bend=(0.350, 0.455, 0.585, 0.710),
    leg=((0.080, 0.262, 0.010), (0.088, 0.160, -0.010), (0.102, 0.058, -0.016)),
    arm=((0.104, 0.632, 0.024), (0.158, 0.510, 0.010), (0.187, 0.392, 0.026)),
    tail=TAIL, tail_r=(0.042, 0.050, 0.052, 0.043, 0.028, 0.008),
    wave_hand='L',
    charm=dict(kind='rook', size=0.88, color='#A81C16', shine=0.62),
    trunk=dict(
        hips=('hips', (0, 0.275, 0.026), (0.146, 0.095, 0.108), 0, 'body'),
        belly=('spine', (0, 0.375, 0.040), (0.130, 0.130, 0.114), 0.05, 'body'),
        chest=('chest', (0, 0.510, 0.046), (0.124, 0.135, 0.116), 0.05, 'body'),
        bust=('chest', (0, 0.630, 0.040), (0.112, 0.100, 0.104), 0.05, 'body'),
        neck=('neck', (0, 0.755, 0.026), (0.090, 0.090, 0.086), 0.05, 'neck'),
        ruff=('neck', (0, 0.728, 0.082), (0.070, 0.062, 0.070), 0.05, 'neck')),       # のどの毛のふくらみ
    limb=dict(leg=((0.066, 0.046, 1.12), (0.042, 0.042, 0.96)), arm=((0.050, 0.044, 1.22), (0.042, 0.037, 1.10)),
              thigh=((0.084, 0.200, -0.020), (0.058, 0.070, 0.050)), foot_x=0.124, foot_z=0.009, foot=0.93, hand=1.0, palm=80, toe=1.24, sole=(0.92, 0.70)),
    cord=dict(y=0.705, back=0.012, front=0.068, z=0.030, r=0.0052, over=('body', 'arms')),
    skull=dict(
        dome=('ell', 'head', (0, 0.014, -0.012), (0.136, 0.110, 0.114), 0.045, 'head'),
        bangs=('LR', ('cone', 'head', (0.016, 0.112, 0.070), (0.060, 0.120, 0.074), 0.020, 0.029, 0.008, 'head'),      # 前髪: まん中から左右へ、目の上を通って、耳の前へ下りる
                     ('cone', 'head', (0.060, 0.120, 0.074), (0.112, 0.062, 0.044), 0.029, 0.018, 0.010, 'head')),
        lips=('LR', ('ell', 'head', (0.036, -0.029, 0.176), (0.047, 0.035, 0.052), 0.02, 'muzzle')),
        snout=('cone', 'head', (0, -0.018, 0.090), (0, -0.0110, 0.186), 0.066, 0.048, 0.045, 'muzzle'),
        bridge=('cone', 'head', (0, 0.030, 0.110), (0, 0.010, 0.205), 0.036, 0.028, 0.035, 'muzzle')),
    whisker=(),
    eye=dict(c=(0.0630, 0.0425), r=0.0365),
    nose_k=1.28,
    ear=dict(base=(0.106, 0.062, -0.046), out=130, back=-2, turn=-80, turn_l=0, L=0.212, w=0.104, cup0=0.30, cup1=0.25, t0=0.031, t1=0.022, bend=0.68,
             wide=0.58, root=0.45, k=0.020, hang=True),
    fur=dict(body=(0.050, 0.010, 0.026, 0.008), neck=0.066, tail=0.036, tail_up=0.40, ear=(0.027, 0.012, 0.016, 0.012), ruff=0.045, arm=(0.036, 0.022, 0.012), leg=(0.015, 0.016), foot=(0.0060, 0.0090)),
    tuft=dict(tail=0.0110, ear=0.0115, body=0.0085, long=13.0),
    white=white, marks=marks, hair=hair, comb=comb,
    coat=dict(white_tip='', lash='#3A1D12', fur='#F6AC5E', fur_dark='#D9853A', fur_light='#FFD294', white='#FFE3D0', white_dark='#F2C6A6', locks=0.15,
              ear='#E8A868', ear_dark='#C98240', pad='#4A2A20', nose=('#33272A', '#6A5A5C'),
              shade=((0.86, 0.74, 0.64), (0.76, 0.60, 0.46)), under=((0.96, 0.89, 0.82), (0.86, 0.74, 0.62))),
)
