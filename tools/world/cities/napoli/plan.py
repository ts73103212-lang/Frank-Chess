"""ナポリの町割り。項目の意味は ../../plan.py の注釈にある。
座標: x=東, y=北, z=上 (m)。ゲームの中では z が南向き（z = -y）。

  largo（駅前の小さな広場）→ 北へ spacca（下町の一本道）→ plebiscito（馬の広場）→ 東へ arco（城の門の下の暗い通り。昼から夕方へ）→ belvedere（海の見晴らし台）→ 北へ ponte（卵城の橋）

一本道は、カメラの向きと同じ南北にのばす。両わきの高い壁と、頭の上の洗たく物で、細く見せる（歩ける幅は 6 m）。
カメラは南 8 m にいるので、広場に出てから横へ動いても壁の中に入らないよう、道の終わり（y=20）から広場（y=29）までは、低い花壇だけにする。
南のはしは、広場・暗い通り・見晴らし台とも y=29 でそろえる（見えない壁を作らない）。
"""

LIGHTS = {
    # 一本道の床まで日がとどくように、日は南の高い所から
    'day': dict(az=157, el=47, color=(1.0, 0.85, 0.62), power=4.3, top=(0.42, 0.60, 0.98), hor=(0.94, 0.88, 0.84), sky=0.92,
                leaf=((1.28, 1.17, 0.88), (0.50, 0.60, 0.75)),
                dome=((.120, .320, .810), (.32, .56, .94), (.86, .85, .84)), cloud=((1.32, 1.20, 1.08), (.79, .77, .83), .74), haze=((0.88, 0.82, 0.80), (0.70, 0.75, 0.90)), glow=None),
    # この見晴らし台の「北」は、湾をのぞむ南東にあたる。日はうしろの右からさして、城と火山を赤くそめる
    'sunset': dict(az=141, el=14, color=(1.0, 0.56, 0.27), power=8.2, top=(0.36, 0.36, 0.82), hor=(1.05, 0.60, 0.58), sky=0.88,
                   leaf=((1.45, 0.74, 0.38), (0.46, 0.38, 0.52)),
                   dome=((.130, .130, .380), (.50, .290, .480), (1.42, .66, .46)), cloud=((1.9, .80, .50), (.40, .24, .38), .35), haze=((1.10, .56, .46), (.62, .38, .56)), glow=None),
}
SEA = -1.1
SERA = ('#1b2a58', '#6a4c80')
FACC = 9.0                                         # 駅前の広場の、北の家のならび
VIA = dict(x=3.8, y0=9.0, y1=20.0)                 # 一本道の壁
SUD = 29.0                                         # 広場と見晴らし台の、歩ける南のはし
ARCO = dict(x0=13.4, x1=23.0, ys=28.2, yn=34.65, z=3.9, h=6.6)

CITTA = dict(tex='spacca', at=(0, 10, 2.8), far=500)
AREAS = {
    'spacca': dict(light='day', pano=CITTA, region=(-17.0, 17.0, -10.0, 28.6), res=(1180, 1340), near=['plebiscito'], seen=['largo', 'spacca', 'plebiscito'], reach=44, floors=[
        dict(tex='napoli_basolo', tile=3.2, rect=(-26, 26, -16, 12)),
        dict(tex='napoli_basolo', tile=3.2, rect=(-26, 13.4, 12, 28.4)),
    ]),
    'plebiscito': dict(light='day', pano=CITTA, region=(-16.0, 16.0, 20.0, 47.0), res=(1536, 1296), near=['spacca', 'ovo'], seen=['largo', 'spacca', 'plebiscito', 'arco'], reach=66, floors=[
        dict(tex='napoli_basolo', tile=3.2, rect=(-26, 13.4, 28.4, 52)),
        dict(tex='napoli_basolo', tile=3.2, rect=(13.4, 19.9, 36.0, 52)),
    ]),
    'ovo': dict(light='sunset', pano=dict(tex='ovo', at=(32, 31, 2.8), far=500), region=(13.0, 47.0, 20.0, 50.0), res=(1536, 1356), near=['plebiscito'], seen=['plebiscito', 'arco', 'belvedere', 'ponte'], reach=46, water=SERA, floors=[
        dict(tex='napoli_basolo', tile=3.2, rect=(13.4, 62, 12, 36.0)),
        dict(tex='napoli_basolo', tile=3.2, rect=(32.7, 39.3, 36.0, 50.0)),
    ]),
}
ZONES = [
    dict(id='largo', area='spacca', rect=(-12, 12.6, -3.6, 7.6), yaw=[(-12, -11), (-7, -7), (-3, 0), (3, 0), (7, 7), (12.6, 11)], lift=1.35),
    dict(id='spacca', area='spacca', rect=(-3, 3, 7, 29.6), yaw=[(-3, -3), (3, 3)], lift=1.35),
    dict(id='plebiscito', area='plebiscito', rect=(-13, 13, 29, 40), yaw=[(-13, -13), (-7, -6), (-3, -3), (3, 3), (8, 6), (13, 11)], lift=1.35),
    dict(id='arco', area='ovo', rect=(12.4, 23.6, 29, 34.2), yaw=[(12.4, 10.6), (13, 11), (18, 0), (22.5, -13), (23.6, -13)], lift=.6),
    dict(id='belvedere', area='ovo', rect=(22.5, 43, 29, 35.4), yaw=[(22.5, -13), (23.6, -13), (27, 12), (30, 8), (33.4, 0), (38.6, 0), (43, 8)], lift=.95),
    dict(id='ponte', area='ovo', rect=(33.4, 38.6, 34.6, 47.6), yaw=[(33.4, 0), (38.6, 0)], lift=1.2),
]
VENUES = {
    'forno': dict(area='spacca', kind='table', at=(-6.3, 4.5)),
    'cortile': dict(area='spacca', kind='table', at=(7.4, 4.7)),
    'cavallo': dict(area='plebiscito', kind='floor', at=(-8.5, 33.3), sq=.72),
    'capitano': dict(area='plebiscito', kind='table', at=(8.3, 33.4)),
    'torre': dict(area='ovo', kind='table', at=(36.0, 44.9)),
}
FLOORS = {'napoli_basolo': ('#A39A92', '#8C847F', 1.3)}
