"""トリノの町割り。西から東へ一列、さいごに北へ登る。項目の意味は ../../plan.py の注釈にある。
座標: x=東, y=北, z=上 (m)。ゲームの中では z が南向き（z = -y）。

  reale（王宮前の広場。朝もや。8つの敷石が、門へ向かって北へならぶ）→ passaggio（建物の下の暗い通り。朝から昼へ）→ galleria（ガラス屋根の喫茶店通り）
    → riva（ポー川の岸）→ piede（丘のふもと）→ salita（北へ登る坂。1.5 m）→ sosta（踊り場）→ gradini（広い石段）→ cima（丘の上。4.4 m）

ふもとでは、石段の両わきの木と、川向こうの家なみが、塔とアルプスをかくす。登るほど、石段のてっぺんの向こうから、塔のとがった先、塔の胴、雪の山の順に出てくる。
そのために、遠景の塔は石段のまっすぐ先（方位 0度）に置く。登り口の両わきの木（MACCHIA）は、丘の上に立つカメラをふさがない高さ（てっぺん 6.3 m）まで。
通りの口は、どれも歩ける範囲の南のはし（y=-3）をそろえる。passaggio のまん中でカメラを左から右へ振る。
"""

LIGHTS = {
    # 朝もや。日は南東の低い所。影はうすく、地平は白っぽくとける（もやの板は置かない）
    'morning': dict(az=146, el=25, color=(1.0, 0.87, 0.70), power=3.1, top=(0.60, 0.72, 0.92), hor=(1.0, 0.95, 0.88), sky=1.02,
                    leaf=((1.10, 1.06, 0.88), (0.60, 0.68, 0.76)),
                    dome=((.33, .50, .76), (.62, .73, .87), (1.04, .97, .87)), cloud=((1.15, 1.10, 1.02), (.84, .84, .88), .40), haze=((1.02, .96, .88), (.86, .88, .92)), glow=((.42, .36, .26), 50)),
    # 昼。日は南東の高い所から。北の山の空気らしく、青くすんでいる
    'day': dict(az=147, el=41, color=(1.0, 0.86, 0.66), power=4.2, top=(0.40, 0.58, 1.0), hor=(0.90, 0.90, 0.92), sky=0.90,
                leaf=((1.26, 1.17, 0.88), (0.50, 0.60, 0.75)),
                dome=((.095, .270, .760), (.27, .50, .92), (.80, .88, .96)), cloud=((1.32, 1.24, 1.14), (.80, .81, .88), .52), haze=((0.82, 0.85, 0.90), (0.62, 0.72, 0.90)), glow=None),
}

# ---------------------------------------------------------------- 高さ
SOSTA, CIMA = 1.5, 4.4                             # 踊り場と、丘の上
Y0, Y1, Y2, Y3 = 3.0, 9.2, 12.2, 22.0              # 坂の下、坂の上、石段の下、石段の上
SCALA = (62.1, 67.9)                               # 石段の西と東
CX = 65.0                                          # 石段のまん中
OVEST, EST = 57.0, 84.0                            # 丘の西のふち（石垣）と、東のはし


def dolce(a, b, h0, h1, n=8, k=.2):
    """はじめと終わりだけ、まるくつながる坂"""
    def f(t):
        s = 1 / (1 - k)
        return s * t * t / (2 * k) if t < k else 1 - s * (1 - t) ** 2 / (2 * k) if t > 1 - k else s * (t - k / 2)
    return [(round(a + (b - a) * i / n, 3), round(h0 + (h1 - h0) * f(i / n), 4)) for i in range(n + 1)]


GROUND = [
    dict(rect=(OVEST, EST, Y0, Y1), axis='y', h=dolce(Y0, Y1, 0, SOSTA)),                       # 坂
    dict(rect=(OVEST, EST, Y1, Y2), axis='y', h=[(Y1, SOSTA), (Y2, SOSTA)]),                    # 踊り場
    dict(rect=(*SCALA, Y2, Y3), axis='y', h=[(Y2, SOSTA), (Y3, CIMA)], steps=20),               # 広い石段
    dict(rect=(OVEST, SCALA[0], Y2, Y3), axis='y', h=[(Y2, SOSTA), (Y3, CIMA)]),                # 石段の両わきの、草の斜面
    dict(rect=(SCALA[1], EST, Y2, Y3), axis='y', h=[(Y2, SOSTA), (Y3, CIMA)]),
    dict(rect=(OVEST, EST, Y3, 46.0), axis='y', h=[(Y3, CIMA), (46.0, CIMA)]),                  # 丘の上
]
FIUME = -1.5                                       # ポー川の水面
PO = ('#2f5f5c', '#6f9a8c')
RIVA_N = 4.9                                       # 岸の北のふち

# ---------------------------------------------------------------- 王宮前
PASSO = 1.45                                       # 敷石1枚の大きさ
PASSI = [(0.0, -2.9 + PASSO * (i + .5)) for i in range(8)]                                       # 敷石のまん中（1枚目から8枚目）
PORTA = (-10.4, 1.2)                               # リフティングの場所
RETE = 5.7                                         # ゴールの線
CANCELLO, FACCIATA = 12.2, 18.6                    # 鉄のさくと、王宮の正面
PASSAGGIO = dict(x0=15.6, x1=25.2, ys=-3.8, yn=2.65, z=4.0, h=6.6)                               # 建物の下の通り
GALLERIA = dict(x0=25.2, x1=44.6, yn=6.6, z=5.6)

AREAS = {
    'palazzo': dict(light='morning', pano=dict(tex='palazzo', at=(0, 2, 2.8), far=400), region=(-22.0, 16.0, -9.0, 19.0), res=(1536, 1132), near=['galleria'], seen=['reale', 'passaggio'], reach=48, floors=[
        dict(tex='torino_passi', tile=2.9, rect=(-.725, .725, -2.9, 8.7)),
        dict(tex='torino_lastra', tile=3.2, rect=(-30, -.725, -13.5, 19.0)), dict(tex='torino_lastra', tile=3.2, rect=(.725, 15.6, -13.5, 19.0)),
        dict(tex='torino_lastra', tile=3.2, rect=(-.725, .725, -13.5, -2.9)), dict(tex='torino_lastra', tile=3.2, rect=(-.725, .725, 8.7, 19.0)),
    ]),
    'galleria': dict(light='day', pano=dict(tex='monte', at=(65, 24, 7.4), far=700), region=(15.0, 46.0, -9.0, 8.0), res=(1536, 842), near=['palazzo', 'riva'], seen=['reale', 'passaggio', 'galleria', 'riva'], reach=36, floors=[
        dict(tex='cobble', tile=2.6, rect=(15.6, 25.2, -13.5, 7.0)),
        dict(tex='torino_marmo', tile=3.6, rect=(25.2, 44.6, -13.5, 7.0)),
    ]),
    'riva': dict(light='day', pano=dict(tex='monte', at=(65, 24, 7.4), far=700), region=(43.0, 73.0, -9.0, 9.0), res=(1536, 922), near=['galleria', 'monte'], seen=['galleria', 'riva', 'piede', 'salita'], reach=44, water=PO, floors=[
        dict(tex='torino_lastra', tile=3.2, rect=(44.6, OVEST, -13.5, RIVA_N)),
        dict(tex='torino_lastra', tile=3.2, rect=(OVEST, 90, -13.5, Y0)),
    ]),
    'monte': dict(light='day', pano=dict(tex='monte', at=(65, 24, 7.4), far=700), region=(55.0, 81.0, 2.0, 38.0), res=(1110, 1536), near=['riva'], seen=['riva', 'piede', 'salita', 'sosta', 'gradini', 'cima'], reach=48, floors=[
        dict(tex='cobble', tile=2.6, rect=(61.4, 68.6, Y0, Y1)),
        dict(tex='torino_lastra', tile=3.2, rect=(*SCALA, Y1, 24.0)),              # 踊り場・石段・石段の上は、ひと続きに
        dict(tex='torino_lastra', tile=3.2, rect=(59.6, SCALA[0], Y1, Y2)), dict(tex='torino_lastra', tile=3.2, rect=(SCALA[1], 70.4, Y1, Y2)),
        dict(tex='grass', tile=2.2, rect=(OVEST, 61.4, Y0, Y1)), dict(tex='grass', tile=2.2, rect=(68.6, EST, Y0, Y1)),
        dict(tex='grass', tile=2.2, rect=(OVEST, 59.6, Y1, Y2)), dict(tex='grass', tile=2.2, rect=(70.4, EST, Y1, Y2)),
        dict(tex='grass', tile=2.2, rect=(OVEST, SCALA[0], Y2, 22.0)), dict(tex='grass', tile=2.2, rect=(SCALA[1], EST, Y2, 22.0)),
        dict(tex='torino_lastra', tile=3.2, rect=(OVEST, SCALA[0], 22.0, 24.0)), dict(tex='torino_lastra', tile=3.2, rect=(SCALA[1], EST, 22.0, 24.0)),
        dict(tex='torino_lastra', tile=3.2, rect=(OVEST, EST, 24.0, 35.0)),
    ]),
}
ZONES = [
    dict(id='reale', area='palazzo', rect=(-15.4, 15.2, -3, 10.6), yaw=[(-15.4, -10), (-10, -6), (-4, 0), (4, 0), (10, 6), (15.2, 11)], lift=1.35),
    dict(id='passaggio', area='galleria', rect=(14.4, 26.2, -3, 2.2), yaw=[(14.4, 10.5), (15.4, 12), (20.4, 0), (25.4, -12), (26.2, -12)], lift=.6),
    dict(id='galleria', area='galleria', rect=(25.6, 44.6, -3, 4.8), yaw=[(25.6, -12), (29, -4), (35, 0), (41, 3), (44.6, 6)], lift=1.25),
    dict(id='riva', area='riva', rect=(43.8, 59, -3, 4.0), yaw=[(43.8, 6), (48, 0), (55, 0), (59, -4)], lift=.95),
    dict(id='piede', area='riva', rect=(58.2, 71.4, -3, 2.9), yaw=[(58.2, -4), (62, 0), (68, 0), (71.4, 6)], lift=1.15),
    dict(id='salita', area='monte', rect=(62.4, 67.6, 2.2, 10.0), yaw=[(65, 0)], lift=1.15),
    dict(id='sosta', area='monte', rect=(60.2, 69.8, 9.3, 12.0), yaw=[(60.2, 6), (63, 0), (67, 0), (69.8, -6)], lift=1.1),
    dict(id='gradini', area='monte', rect=(62.4, 67.6, 11.4, 23.4), yaw=[(65, 0)], lift=1.05),
    dict(id='cima', area='monte', rect=(58.6, 72.6, 22.6, 32.4), yaw=[(58.6, 9), (62.5, 0), (67.5, 0), (72.6, -11)], lift=.85),
]
VENUES = {
    'cancello': dict(area='palazzo', kind='table', at=(6.0, 7.9)),
    'caffe': dict(area='galleria', kind='table', at=(29.9, 3.2)),
    'vetrina': dict(area='galleria', kind='table', at=(38.6, 3.2)),
    'fiume': dict(area='riva', kind='table', at=(52.4, 2.3)),
    'belvedere': dict(area='monte', kind='floor', at=(65.0, 27.4), sq=.72),
}
FLOORS = {'torino_lastra': ('#B4B2AC', '#9C9A95', 1.2), 'torino_passi': ('#E9E4D8', '#8C8F94', .7), 'torino_marmo': ('#E4DACA', '#C4AE98', 1.4)}
