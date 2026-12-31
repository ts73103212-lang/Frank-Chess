"""ボローニャの町割り。西から東へ一列。まん中で北へ登る石段がある。項目の意味は ../../plan.py の注釈にある。
座標: x=東, y=北, z=上 (m)。ゲームの中では z が南向き（z = -y）。

  portico（柱の回廊。リフティング）→ corte（空のあいた中庭）→ ponte（運河をわたる、まるい橋）→ mercato（食べ物の市場）→ volta（屋根の下。昼から夕方へ）→ torri（二本の塔の広場）
                                        ↑ salita（北へ登る石段）→ voltone（丘の上の、ささやきの丸天井。高さ 2.2 m）
  torri の塔の口から、幕をはさんで cima（塔のてっぺん）
  dietro は、姿を見せる前のマルコが立つ、歩いて行けない所（丸天井の北の壁の、ずっと向こう）
"""
import math

LIGHTS = {
    # 昼。日は南南東から。回廊の奥まで日がとどく
    'day': dict(az=157, el=37, color=(1.0, 0.82, 0.58), power=4.3, top=(0.42, 0.60, 0.98), hor=(1.0, 0.86, 0.74), sky=0.95,
                leaf=((1.30, 1.16, 0.86), (0.50, 0.60, 0.74)),
                dome=((.140, .330, .800), (.38, .58, .92), (1.00, .84, .68)), cloud=((1.35, 1.20, 1.04), (.80, .74, .78), .78), haze=((0.93, 0.80, 0.74), (0.74, 0.76, 0.90)), glow=None),
    # 夕方。日は南西の低い所から。塔と家の、こちらを向いた面が金色になる
    'sunset': dict(az=240, el=15, color=(1.0, 0.58, 0.28), power=8.4, top=(0.36, 0.34, 0.80), hor=(1.18, 0.58, 0.48), sky=0.86,
                   leaf=((1.45, 0.72, 0.36), (0.46, 0.38, 0.52)),
                   dome=((.125, .110, .330), (.56, .270, .410), (1.70, .72, .32)), cloud=((2.1, .82, .40), (.34, .19, .33), .55), haze=((1.30, .56, .36), (.80, .40, .46)), glow=None),
}
H = 2.2                                              # 丘の上（丸天井の床）の高さ
S0, S1 = 3.6, 11.6                                   # 石段の、下と上
SX = (-3.4, 2.4)                                     # 石段の西と東
PONTE = (4.2, 12.8, 1.15)                            # まるい橋の、西・東・てっぺんの高さ
ACQUA = -1.35                                        # 運河の水面
PEDANA = .60                                         # 塔の広場の、食卓の台の高さ
SOTTO = 4.6                                          # 回廊の天井
VOLTA = dict(ys=-3.8, yn=2.65, z=4.0, h=6.6, x0=34.4, x1=42.8)      # 屋根の下の通り


def arch(a, b, top, n=12):
    return [(a + (b - a) * i / n, top * math.sin(math.pi * i / n) ** 1.3) for i in range(n + 1)]


GROUND = [
    dict(rect=(SX[0], SX[1], S0, S1), axis='y', h=[(S0, 0), (S1, H)], steps=14),            # 丘へ登る石段
    dict(rect=(-7.0, 6.0, S1, 24.0), axis='y', h=[(S1, H), (24.0, H)]),                     # 丘の上
    dict(rect=(PONTE[0], PONTE[1], -4.2, 3.9), axis='x', h=arch(*PONTE)),                   # 運河の橋
    dict(rect=(54.0, 65.0, 1.1, 2.3), axis='y', h=[(1.1, 0), (2.3, PEDANA)], steps=4),      # 食卓の台へ上がる段
    dict(rect=(54.0, 65.0, 2.3, 12.0), axis='y', h=[(2.3, PEDANA), (12.0, PEDANA)]),        # 食卓の台
    dict(rect=(44.5, 51.5, 123.0, 124.2), axis='y', h=[(123.0, 0), (124.2, .45)], steps=3),  # 塔のてっぺんの、見はらし台
    dict(rect=(44.5, 51.5, 124.2, 128.0), axis='y', h=[(124.2, .45), (128.0, .45)]),
]

_G = dict(tex='portici', at=(6, 2, 2.6), far=500)
AREAS = {
    'portici': dict(light='day', pano=_G, region=(-25.0, 6.0, -9.0, 19.0), res=(1536, 1387), near=['mercato'], seen=['portico', 'salita', 'voltone', 'ponte'], reach=40, floors=[
        dict(tex='bologna_selciato', tile=2.8, rect=(-34, SX[0], -13, 11.6)), dict(tex='bologna_selciato', tile=2.8, rect=(SX[1], 4.2, -13, 11.6)),
        dict(tex='bologna_selciato', tile=2.8, rect=(SX[0], SX[1], -13, 19.0)),      # 石段は、上下の床とひと続きに（分けると、段の縦の面が抜ける）
        dict(tex='bologna_selciato', tile=2.8, rect=(-7.0, SX[0], S1, 19.0)), dict(tex='bologna_selciato', tile=2.8, rect=(SX[1], 6.0, S1, 19.0)),
    ]),
    'mercato': dict(light='day', pano=_G, region=(4.0, 35.0, -9.0, 11.0), res=(1536, 991), near=['portici', 'torri'], seen=['portico', 'ponte', 'mercato', 'volta'], reach=36, water=('#33574a', '#6f9378'), floors=[
        dict(tex='bologna_selciato', tile=2.8, rect=(4.2, 12.8, -4.0, 3.9)),
        dict(tex='cobble', tile=2.6, rect=(12.8, 34.4, -13, 11.0)),
    ]),
    'torri': dict(light='sunset', pano=dict(tex='torri', at=(54, 2, 2.6), far=500), region=(34.0, 71.0, -9.0, 13.0), res=(1536, 913), near=['mercato', 'cima'], seen=['mercato', 'volta', 'torri', 'piede', 'palco'], reach=44, floors=[
        dict(tex='cobble', tile=2.6, rect=(34.4, 54.0, -13, 13.0)), dict(tex='cobble', tile=2.6, rect=(54.0, 65.0, -13, .8)), dict(tex='cobble', tile=2.6, rect=(65.0, 84, -13, 13.0)),
        dict(tex='bologna_selciato', tile=2.8, rect=(54.0, 65.0, .8, 12.0)),
    ]),
    'cima': dict(light='sunset', pano=dict(tex='cima', at=(48, 121, 2.6), far=300), region=(41.0, 55.0, 111.0, 131.0), res=(512, 731), near=['torri'], seen=['cima'], reach=30, floors=[
        dict(tex='cotto', tile=2.4, rect=(43.6, 52.4, 109.0, 127.4)),
    ]),
}
ZONES = [
    dict(id='portico', area='portici', rect=(-19.4, 4.4, -3, 3.4), yaw=[(-19.4, 20), (-16.5, 12), (-12, 0), (-8, -7), (-3, 2), (2, -2), (4.4, -8)], lift=.75),
    dict(id='salita', area='portici', rect=(SX[0] + .3, SX[1] - .3, 2.6, 12.4), yaw=[(-3, 9), (-.5, 0), (2, -5)], lift=1.0),
    dict(id='voltone', area='portici', rect=(-5.0, 4.0, 11.5, 17.2), yaw=[(-5, 26), (-2.5, 9), (-.5, 0), (1.5, -4), (4, -14)], lift=.8),
    dict(id='dietro', area='portici', rect=(-17.0, -15.0, 30.0, 32.0), yaw=[(0, 0)], lift=0.0),
    dict(id='ponte', area='mercato', rect=(3.4, 14.0, -3, 3.2), yaw=[(3.4, -7), (8.5, 0), (14, 9)], lift=.7),
    dict(id='mercato', area='mercato', rect=(13.2, 34, -3, 5.6), yaw=[(13.2, 8), (16, 3), (22, 0), (29, 4), (34, 13)], lift=.95),
    dict(id='volta', area='torri', rect=(33, 43.6, -3, 2.2), yaw=[(33, 11), (34.4, 13), (38.6, 0), (42.6, -13), (43.6, -13)], lift=.6),
*[dict(id=i, area='torri', rect=r, yaw=[(42.6, -13), (46, 4), (50, 0), (54, -8), (58.5, 3), (64.4, 14)], lift=1.35) for i, r in (
        ('torri', (42.6, 64.4, -3, 1.1)), ('piede', (42.6, 53.5, .5, 7.0)), ('palco', (54.4, 64.4, .5, 7.0)))],      # 食卓の台の西のはしは段差なので、歩ける所を分ける
    dict(id='cima', area='cima', rect=(44.9, 51.1, 117.2, 126.2), yaw=[(44.9, 12), (48, 0), (51.1, -12)], lift=.15),
]
VENUES = {
    'voltone': dict(area='portici', kind='table', at=(-.5, 14.6)),
    'salumi': dict(area='mercato', kind='table', at=(18.4, 3.3)),
    'banco': dict(area='mercato', kind='table', at=(28.6, 3.4)),
    'torre': dict(area='torri', kind='floor', at=(49.0, 2.6), sq=.70),
    'tavolone': dict(area='torri', kind='table', at=(59.4, 5.4)),
}
FLOORS = {'bologna_selciato': ('#B87A5E', '#A08F86', 1.4)}
