"""ミラノの町割り。西から東へ一列。夕日 → 夕ぐれ → 夜。項目の意味は ../../plan.py の注釈にある。
座標: x=東, y=北, z=上 (m)。ゲームの中では z が南向き（z = -y）。

  galleria（ガラス天井の十字路。北へも腕がのびる）→ portico（暗い通り。夕日から夕ぐれへ）→ navigli（路面電車）→ ponte（運河の、まるい橋）→ sponda（運河の岸）
    → volta（暗い通り。夕ぐれから夜へ）→ piazza（決勝の夜の広場）→ sagrato（大聖堂の前の、広い段）
  階段の口から、幕をはさんで tetto（大聖堂の屋上。3.4 m 登る）
  大きなとびらから、幕をはさんで navata（大聖堂の中。奥に、壁いっぱいの絵と長い食卓）
  alba は、屋上のてっぺんと同じ形を、夜明けの光で焼いた物（終わりの場面だけ）

通りの口は、どれも歩ける範囲の南のはし（y=-3）をそろえ、まん中でカメラを左から右へ振る。
"""
import math

LIGHTS = {
    # 夕日。ガラス屋根ごしに、南西の低い所から。店先の金色がいちばん映える
    'sunset': dict(az=236, el=24, color=(1.0, 0.62, 0.33), power=5.6, top=(0.44, 0.40, 0.78), hor=(1.22, 0.70, 0.52), sky=0.98,
                   leaf=((1.45, 0.80, 0.42), (0.48, 0.40, 0.52)),
                   dome=((.150, .130, .390), (.62, .330, .440), (1.70, .80, .38)), cloud=((2.0, .86, .44), (.38, .22, .36), .50), haze=((1.25, .60, .42), (.80, .44, .50)), glow=None),
    # 夕ぐれ。日はもうしずみ、空の下のはしだけが、もも色。あかりが主役
    'dusk': dict(az=262, el=20, color=(1.0, 0.56, 0.42), power=.80, top=(0.20, 0.27, 0.72), hor=(0.92, 0.50, 0.50), sky=0.64,
                 leaf=((.62, .48, .46), (.24, .30, .50)),
                 dome=((.030, .048, .200), (.150, .160, .420), (1.02, .47, .36)), cloud=((1.0, .46, .40), (.17, .14, .31), .5), haze=((.72, .40, .42), (.30, .27, .48)), glow=None),
    # 決勝の夜。白い大聖堂が、下からのあかりで浮かぶ
    'night': dict(az=200, el=58, color=(.66, .76, 1.0), power=.70, top=(0.075, 0.105, 0.30), hor=(0.20, 0.20, 0.38), sky=0.66,
                  leaf=((.34, .38, .52), (.10, .13, .24)),
                  dome=((.006, .010, .044), (.020, .028, .092), (.115, .085, .150)), cloud=((.12, .11, .19), (.03, .035, .08), .4), haze=((.16, .12, .19), (.06, .06, .13)), glow=None),
    # 大聖堂の中。日は無い。ろうそくの明かりは、形のほうに置く
    'candele': dict(az=180, el=70, color=(1.0, .74, .48), power=.10, top=(0.17, 0.13, 0.17), hor=(0.24, 0.16, 0.13), sky=0.55,
                    leaf=((.5, .4, .3), (.2, .16, .16)),
                    dome=((.010, .008, .014), (.016, .012, .016), (.030, .020, .018)), cloud=((.02, .02, .02), (.01, .01, .01), 0), haze=((.04, .03, .03), (.02, .02, .03)), glow=None),
    # 夜明け。地平は金色、空のてっぺんは、どこまでも青い
    'alba': dict(az=74, el=12, color=(1.0, 0.72, 0.46), power=3.0, top=(0.34, 0.54, 1.0), hor=(1.05, 0.78, 0.62), sky=0.92,
                 leaf=((1.2, .9, .6), (.5, .56, .74)),
                 dome=((.050, .200, .690), (.22, .46, .92), (1.30, .82, .50)), cloud=((1.5, .95, .66), (.50, .52, .74), .45), haze=((1.05, .74, .56), (.52, .60, .86)), glow=((.8, .42, .16), 48)),
}


def dolce(a, b, h0, h1, n=8, k=.2):
    """はじめと終わりだけ、まるくつながる坂"""
    def f(t):
        s = 1 / (1 - k)
        return s * t * t / (2 * k) if t < k else 1 - s * (1 - t) ** 2 / (2 * k) if t > 1 - k else s * (t - k / 2)
    return [(round(a + (b - a) * i / n, 3), round(h0 + (h1 - h0) * f(i / n), 4)) for i in range(n + 1)]


def arch(a, b, top, n=12):
    return [(a + (b - a) * i / n, top * math.sin(math.pi * i / n) ** 1.3) for i in range(n + 1)]


# ---------------------------------------------------------------- 歩く3か所
GX0, GX1, GYN = -24.0, 6.0, 6.6                      # アーケードの西・東・北の壁
OTT = (-12.0, 2.0, 5.6)                              # 十字路のまん中 (x, y, 半径)
BRACCIO = (-15.6, -8.4, 19.0)                        # 北の腕の、西の壁・東の壁・突き当たり
PORTICO = dict(x0=6.0, x1=16.0, ys=-3.8, yn=2.65, z=4.0, h=6.8)
PONTE = (31.0, 39.4, 1.15)                           # 運河の橋。西・東・てっぺんの高さ
ACQUA = -1.30
VOLTA = dict(x0=52.0, x1=62.0, ys=-3.8, yn=2.65, z=4.0, h=7.2)
CX, FACCIATA, FW = 82.0, 18.2, 25.0                  # 大聖堂の正面: まん中の x、壁の y、幅
SAGR = (75.6, 88.4, 10.6, 12.6, .90)                 # 正面の段: 西・東・下・上・高さ
SCHERMO = (62.9, 70.9, 13.4)                         # 大きなスクリーン: 西・東・y
SCALA = (95.2, 7.6)                                  # 屋上への階段の口

# ---------------------------------------------------------------- 屋上（歩いてはつながらない）
TX, TY = 80.0, 112.0                                 # 屋上のまん中の x と、南のはし
T1, T2 = 1.6, 3.4                                    # 中の段と、てっぺんの高さ
S0, S1 = TY + 6.0, TY + 10.2                         # 石段の下と上
F0, F1 = TY + 14.2, TY + 21.4                        # 屋根の坂の下と上
TN = TY + 28.4                                       # てっぺんの、北の手すり
GUGLIA = (TX, TY + 32.0)                             # いちばん高い塔
AY = 254.0                                           # 夜明けの屋上: てっぺんの段の南のはし（屋上の F1 にあたる）
# ---------------------------------------------------------------- 大聖堂の中
NX, NS, NN = 120.0, 112.0, 132.4                     # まん中の x、とびら、奥の壁
NAVE, FIANCO = 3.9, 9.4                              # まん中の柱までと、横の壁まで
TAVOLA = (120.0, 128.2)                              # 盤
MENSA = 5.1                                          # 食卓の、半分の長さ

GROUND = [
    dict(rect=(PONTE[0], PONTE[1], -4.2, 3.9), axis='x', h=arch(*PONTE)),
    dict(rect=(SAGR[0], SAGR[1], SAGR[2], SAGR[3]), axis='y', h=[(SAGR[2], 0), (SAGR[3], SAGR[4])], steps=6),
    dict(rect=(SAGR[0], SAGR[1], SAGR[3], 19.0), axis='y', h=[(SAGR[3], SAGR[4]), (19.0, SAGR[4])]),
    dict(rect=(TX - 2.8, TX + 2.8, S0, S1), axis='y', h=[(S0, 0), (S1, T1)], steps=10),
    dict(rect=(TX - 8, TX - 2.8, S0, S1), axis='y', h=[(S0, T1), (S1, T1)]), dict(rect=(TX + 2.8, TX + 8, S0, S1), axis='y', h=[(S0, T1), (S1, T1)]),
    dict(rect=(TX - 8, TX + 8, S1, F0), axis='y', h=[(S1, T1), (F0, T1)]),
    dict(rect=(TX - 3.2, TX + 3.2, F0, F1), axis='y', h=dolce(F0, F1, T1, T2)),
    dict(rect=(TX - 8, TX + 8, F1, TN + 7), axis='y', h=[(F1, T2), (TN + 7, T2)]),
]

_N = dict(tex='notte', at=(80, 2, 2.6), far=500)
AREAS = {
    'galleria': dict(light='sunset', pano=dict(tex='galleria', at=(-12, 2, 2.6), far=400), region=(-25.0, 7.0, -9.0, 15.0), res=(1536, 1152), near=['navigli'], seen=['galleria', 'braccio', 'portico'], reach=40, floors=[
        dict(tex='milano_marmo', tile=4.0, rect=(-32, -16, -13.5, 6.6)), dict(tex='milano_marmo', tile=4.0, rect=(-8, 6.0, -13.5, 6.6)),
        dict(tex='milano_marmo', tile=4.0, rect=(-16, -8, -13.5, -2)), dict(tex='milano_marmo', tile=4.0, rect=(-16, -8, 6, 26)),
        dict(tex='milano_mosaico', tile=8.0, rect=(-16, -8, -2, 6)),
    ]),
    'navigli': dict(light='dusk', pano=dict(tex='navigli', at=(35, 2, 2.6), far=400), region=(5.0, 53.0, -9.0, 9.0), res=(1536, 576), near=['galleria', 'duomo'], seen=['galleria', 'portico', 'navigli', 'ponte', 'sponda', 'volta'], reach=44, water=('#1c2c48', '#8a5a62'), floors=[
        dict(tex='milano_pietra', tile=3.0, rect=(6.0, PONTE[0], -13.5, 12.0)),
        dict(tex='milano_pietra', tile=3.0, rect=(PONTE[0], PONTE[1], -4.0, 3.9)),
        dict(tex='milano_pietra', tile=3.0, rect=(PONTE[1], 52.0, -13.5, 12.0)),
    ]),
    'duomo': dict(light='night', pano=_N, region=(51.0, 98.0, -9.0, 19.5), res=(1536, 932), near=['navigli', 'tetto'], seen=['sponda', 'volta', 'piazza', 'sagrato'], reach=48, floors=[
        dict(tex='milano_pietra', tile=3.0, rect=(52.0, 62.0, -13.5, 7.0)),
        dict(tex='milano_piazza', tile=4.0, rect=(62.0, SAGR[0], -13.5, 19.0)), dict(tex='milano_piazza', tile=4.0, rect=(SAGR[1], 108, -13.5, 19.0)),
        dict(tex='milano_piazza', tile=4.0, rect=(SAGR[0], SAGR[1], -13.5, 19.0)),       # 段は、上下の床とひと続きに
    ]),
    'tetto': dict(light='night', pano=dict(tex='tetto', at=(80, 126, 6.0), far=300), region=(TX - 9.0, TX + 9.0, 104.0, 142.0), res=(512, 1080), near=['duomo'], seen=['terrazza', 'gradini', 'ripiano', 'falda', 'cima'], reach=44, floors=[
        dict(tex='milano_lastra', tile=3.0, rect=(TX - 2.8, TX + 2.8, 102.5, F0)),
        dict(tex='milano_lastra', tile=3.0, rect=(TX - 8, TX - 2.8, 102.5, S0)), dict(tex='milano_lastra', tile=3.0, rect=(TX + 2.8, TX + 8, 102.5, S0)),
        dict(tex='milano_lastra', tile=3.0, rect=(TX - 8, TX - 2.8, S0, F0)), dict(tex='milano_lastra', tile=3.0, rect=(TX + 2.8, TX + 8, S0, F0)),
        dict(tex='milano_lastra', tile=3.0, rect=(TX - 3.2, TX + 3.2, F0, F1)),
        dict(tex='milano_lastra', tile=3.0, rect=(TX - 8, TX + 8, F1, TN + .6)), dict(tex='milano_lastra', tile=3.0, rect=(TX - 3, TX + 3, TN + .6, TN + 7)),
    ]),
    'navata': dict(light='candele', pano=dict(tex='navata', at=(NX, 120, 2.6), far=200), region=(NX - 10.0, NX + 10.0, 104.0, NN + .4), res=(768, 1090), near=[], seen=['navata', 'altare'], reach=40, floors=[
        dict(tex='milano_navata', tile=3.0, rect=(NX - 12, NX + 12, 101.0, NN + .1)),
    ]),
    'alba': dict(light='alba', pano=dict(tex='alba', at=(TX, AY + 5, 3.0), far=300), region=(TX - 9.0, TX + 9.0, AY - 8.0, AY + 8.0), res=(768, 683), near=[], seen=['alba'], reach=40, floors=[
        dict(tex='milano_lastra', tile=3.0, rect=(TX - 8, TX + 8, AY - 9.5, AY + 7.6)), dict(tex='milano_lastra', tile=3.0, rect=(TX - 3, TX + 3, AY + 7.6, AY + 14)),
    ]),
}
ZONES = [
    dict(id='galleria', area='galleria', rect=(-20.6, 6.0, -3, 4.8), yaw=[(-20.6, 15), (-16, 5), (-12, 0), (-8, -4), (-3, 0), (4.6, 9), (6, 10)], lift=1.45),
    dict(id='braccio', area='galleria', rect=(-14.6, -9.4, 4.0, 11.6), yaw=[(-16, 5), (-12, 0), (-8, -4)], lift=1.5),
    dict(id='portico', area='navigli', rect=(5.0, 17.0, -3, 2.2), yaw=[(5, 10), (6.2, 13), (11, 0), (15.8, -13), (17, -13)], lift=.6),
    dict(id='navigli', area='navigli', rect=(16.2, 31.4, -3, 4.4), yaw=[(16.2, -13), (20, -4), (24, 0), (28, 2), (31.4, -5)], lift=1.0),
    dict(id='ponte', area='navigli', rect=(30.6, 40.0, -3, 3.2), yaw=[(30.6, -5), (35.2, 0), (40, 8)], lift=.75),
    dict(id='sponda', area='navigli', rect=(39.2, 51.8, -3, 4.8), yaw=[(39.2, 8), (42.5, 2), (47, 0), (50.4, 9), (51.8, 11)], lift=.95),
    dict(id='volta', area='duomo', rect=(51.0, 63.0, -3, 2.2), yaw=[(51, 11), (52.2, 13), (57, 0), (61.8, -13), (63, -13)], lift=.6),
    dict(id='piazza', area='duomo', rect=(62.2, 96.0, -3, 9.4), yaw=[(62.2, -13), (66, -2), (72, -3), (82, 0), (90, 5), (96, 12)], lift=1.2),
    dict(id='sagrato', area='duomo', rect=(76.2, 87.8, 8.8, 15.6), yaw=[(62.2, -13), (66, -2), (72, -3), (82, 0), (90, 5), (96, 12)], lift=1.2),
    dict(id='terrazza', area='tetto', rect=(TX - 5.6, TX + 5.6, TY + .4, S0 - .1), yaw=[(TX - 5.6, 10), (TX, 0), (TX + 5.6, -10)], lift=1.45),
    dict(id='gradini', area='tetto', rect=(TX - 2.3, TX + 2.3, S0 - .4, S1 + .7), yaw=[(TX, 0)], lift=1.45),
    dict(id='ripiano', area='tetto', rect=(TX - 5.4, TX + 5.4, S1 + .1, F0 - .3), yaw=[(TX - 5.4, 10), (TX, 0), (TX + 5.4, -10)], lift=1.5),
    dict(id='falda', area='tetto', rect=(TX - 2.4, TX + 2.4, F0 - 1.2, F1 + .9), yaw=[(TX, 0)], lift=1.45),
    dict(id='cima', area='tetto', rect=(TX - 5.2, TX + 5.2, F1 + .2, TN - 1.2), yaw=[(TX - 5.2, 9), (TX, 0), (TX + 5.2, -9)], lift=1.55),
    dict(id='navata', area='navata', rect=(NX - 2.9, NX + 2.9, NS + .6, 125.6), yaw=[(NX - 2.9, 3), (NX, 0), (NX + 2.9, -3)], lift=.9),
    dict(id='altare', area='navata', rect=(NX - 4.6, NX + 4.6, 124.8, TAVOLA[1] + .1), yaw=[(NX - 4.6, 6), (NX, 0), (NX + 4.6, -6)], lift=.9),
    dict(id='alba', area='alba', rect=(TX - 5.2, TX + 5.2, AY + .2, AY + 5.8), yaw=[(TX - 5.2, 9), (TX, 0), (TX + 5.2, -9)], lift=2.0),
]
VENUES = {
    'stella': dict(area='galleria', kind='table', at=(-1.2, 3.0)),
    'tram': dict(area='navigli', kind='table', at=(20.4, 2.6)),
    'canale1': dict(area='navigli', kind='table', at=(42.6, 3.0)),
    'canale2': dict(area='navigli', kind='table', at=(48.4, 3.0)),
    'schermo1': dict(area='duomo', kind='table', at=(65.6, 4.2)),
    'schermo2': dict(area='duomo', kind='table', at=(73.4, 5.0)),
    'schermo3': dict(area='duomo', kind='table', at=(91.6, 5.0)),
    'tavola': dict(area='navata', kind='table', at=TAVOLA),
}
FLOORS = {'milano_marmo': ('#E6DCCB', '#C9A78C', 1.0), 'milano_mosaico': ('#E9DFCC', '#D3BFA6', .8), 'milano_pietra': ('#8E8A90', '#77737B', 2.2),
          'milano_piazza': ('#B9B3B4', '#8F898F', 1.0), 'milano_lastra': ('#DDD6CE', '#C6BEB8', 1.2), 'milano_navata': ('#C9BBAB', '#6A5A58', .8)}
