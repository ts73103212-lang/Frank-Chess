"""バーリの町割り。西から東へ、海ぞいに一列。項目の意味は ../../plan.py の注釈にある。
座標: x=東, y=北, z=上 (m)。ゲームの中では z が南向き（z = -y）。

  lungomare（白い海岸通り）→ vicolo（せまい路地）→ vecchia（白い迷路の広場）→ arco（屋根の下。昼から夕方へ）→ porto（夕方の港）

通りの口は、となりの広場の歩ける範囲の南のはし（y=-3）まで開ける。何も無い所で止まると、見えない壁に当たったように感じる（本人の感想）。
arco のまん中でカメラを左から右へ振る（yaw 14 → -14）。横長の画面でも、昼の広場と夕方の港が、いっしょに写らない。
"""

LIGHTS = {
    # 海の街の昼。日は南東の高い所から。空の低い所も青くして、海を青く見せる
    'day': dict(az=153, el=43, color=(1.0, 0.86, 0.66), power=4.2, top=(0.40, 0.60, 1.0), hor=(0.86, 0.90, 0.98), sky=0.86,
                leaf=((1.26, 1.18, 0.90), (0.50, 0.60, 0.76)),
                dome=((.105, .315, .830), (.27, .54, .95), (.74, .86, .98)), cloud=((1.30, 1.22, 1.12), (.78, .80, .88), .72), haze=((0.80, 0.84, 0.90), (0.62, 0.74, 0.92)), glow=None),
    # 夏のバーリでは、日は北西（303度あたり）の海へしずむ
    'sunset': dict(az=303, el=12, color=(1.0, 0.57, 0.26), power=9.5, top=(0.36, 0.34, 0.80), hor=(1.18, 0.58, 0.50), sky=0.92,
                   leaf=((1.45, 0.72, 0.36), (0.46, 0.38, 0.52)),
                   dome=((.120, .100, .300), (.56, .260, .400), (1.80, .66, .28)), cloud=((2.1, .78, .36), (.34, .19, .33), .0), haze=((1.40, .58, .34), (.80, .40, .46)), glow=((1.6, .62, .16), 46)),
}
SEA = -.42                                         # 海の高さ。手すりごしに、近く見えるように高めにする
MARE = ('#04507a', '#1583a8')                      # 昼の海（深い所、波のあたま）
SERA = ('#1d2650', '#5a4a78')                      # 夕方の海

VICOLO = 3.7                                       # 路地の、北の家のならび
ARCO = dict(ys=-3.8, yn=2.65, z=3.9, h=6.3)        # 屋根の下の通り。南のふち・北の壁・天井・家の高さ

AREAS = {
    'lungomare': dict(light='day', pano=dict(tex='lungomare', at=(6, 2, 2.6), far=500), region=(-21.0, 13.0, -9.0, 7.0), res=(1536, 723), near=['vecchia'], seen=['lungomare', 'vicolo'], reach=40, water=MARE, floors=[
        dict(tex='bari_chianca', tile=3.0, rect=(-34, 12.5, -13, 6.0)),
    ]),
    'vecchia': dict(light='day', pano=dict(tex='lungomare', at=(6, 2, 2.6), far=500), region=(12.0, 41.0, -9.0, 14.0), res=(1536, 1220), near=['lungomare', 'porto'], seen=['lungomare', 'vicolo', 'vecchia', 'arco'], reach=34, floors=[
        dict(tex='bari_chianca', tile=3.0, rect=(12.5, 40.4, -13, 14.0)),
    ]),
    'porto': dict(light='sunset', pano=dict(tex='porto', at=(58, 2, 2.6), far=500), region=(40.0, 75.0, -9.0, 8.0), res=(1536, 748), near=['vecchia'], seen=['vecchia', 'arco', 'porto'], reach=40, water=SERA, floors=[
        dict(tex='cobble', tile=2.6, rect=(40.4, 49.0, -13, 7.0)),
        dict(tex='bari_chianca', tile=3.0, rect=(49.0, 88, -13, 7.0)),
    ]),
}
ZONES = [
    dict(id='lungomare', area='lungomare', rect=(-14.4, 12, -3, 5), yaw=[(-14.4, 22), (-12, 18), (-8.5, 6), (-5, 0), (6, 0), (12, -8)], lift=.55),
    dict(id='vicolo', area='vecchia', rect=(11, 21, -3, 2.75), yaw=[(11, -7), (15, -5), (21, -11)], lift=.8),
    dict(id='vecchia', area='vecchia', rect=(20, 40, -3, 8), yaw=[(20, -11), (25, -2), (30.5, 0), (36, 4), (40, 13)], lift=1.15),
    dict(id='arco', area='porto', rect=(39, 49, -3, 2.2), yaw=[(39, 11), (40, 13), (44, 0), (48, -13), (49, -13)], lift=.6),
    dict(id='porto', area='porto', rect=(48, 68, -3, 6), yaw=[(48, -13), (52, 14), (56, 14), (61, 0), (68, -10)], lift=.75),
]
VENUES = {
    'pasta': dict(area='vecchia', kind='table', at=(23.6, 4.6)),
    'chiesa': dict(area='vecchia', kind='floor', at=(30.5, 4.0), sq=.72),
    'mercato': dict(area='vecchia', kind='table', at=(38.5, 3.9)),
    'barca': dict(area='porto', kind='table', at=(54.6, 3.4)),
    'molo': dict(area='porto', kind='table', at=(64.4, 2.6)),
}
FLOORS = {'bari_chianca': ('#E2D6C0', '#CFC0A6', 1.3)}
