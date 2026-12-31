"""ヴェネツィアの町割り。西から東へ一列。まん中で北へ、本の階段を登る。項目の意味は ../../plan.py の注釈にある。
座標: x=東, y=北, z=上 (m)。ゲームの中では z が南向き（z = -y）。

  campo（駅前。奥へのびる水路）→ ponte1（太鼓橋 1.3 m）→ campiello（井戸の小広場）→ ponte2（太鼓橋 1.5 m。奥に、ため息橋）→ corte（レモの盤）
    → fondamenta（本屋）→ volta（屋根の下。昼から夕ぐれへ）→ riva（大運河の岸）→ pontile（うかぶ船着き場）
         ↑ scalone（北へ登る、本の階段）→ altana（水の上の読書台 1.5 m。むこう岸に、ゴンドラの工房）

橋は、水路を南北にまたぐ。てっぺんで立ち止まると、北に水路がまっすぐ見える。通りの口は、どれも南のはし（y=-3）をそろえる。
"""

LIGHTS = {
    # 昼。日は南南東から。水にうすくもやがかかり、かげまで明るい
    'day': dict(az=152, el=41, color=(1.0, 0.85, 0.66), power=4.1, top=(0.44, 0.64, 0.96), hor=(0.98, 0.92, 0.86), sky=0.98,
                leaf=((1.26, 1.18, 0.90), (0.50, 0.62, 0.74)),
                dome=((.150, .390, .800), (.40, .66, .92), (.98, .92, .84)), cloud=((1.34, 1.26, 1.14), (.80, .80, .86), .72), haze=((0.92, 0.89, 0.86), (0.70, 0.80, 0.90)), glow=None),
    # 夕ぐれ。日は北北西の低い所、橋の左の奥。水と空がすみれ色、窓とランタンが金色
    'crepuscolo': dict(az=318, el=9, color=(1.0, 0.54, 0.32), power=6.0, top=(0.30, 0.33, 0.80), hor=(1.10, 0.58, 0.56), sky=1.12,
                 leaf=((.94, .56, .42), (.30, .32, .52)),
                 dome=((.050, .070, .250), (.250, .190, .440), (1.34, .56, .34)), cloud=((1.5, .60, .40), (.24, .17, .34), .42), haze=((.98, .48, .42), (.46, .33, .52)), glow=((1.2, .46, .16), 40)),
}
ACQUA = -.75                                         # 水面の高さ
CANAL = ('#0c3a3c', '#1f6b66')                       # 水の色（深い所、波のあたま）
SERA = ('#12263f', '#3b4a72')                        # 夕ぐれの大運河
YN, YS = 3.9, -4.0                                   # 橋の北と南のふち
Y0 = 4.9                                             # 広場の、北の家の壁
# 太鼓橋。a から登り、b〜c が平ら、d まで下りる。w と e は、水路の西と東の岸
PONTE1 = dict(a=-4.6, b=-1.2, c=2.2, d=5.6, h=1.3, w=-2.6, e=3.6)
PONTE2 = dict(a=16.0, b=19.4, c=22.8, d=26.2, h=1.5, w=18.2, e=24.0)
RIO0 = (-11.8, -7.4)                                 # 駅前の、行き止まりの水路
H = 1.5                                              # 読書台の高さ
SX = (43.4, 48.2)                                    # 本の階段の西と東
S0, S1 = 4.2, 7.2                                    # 本の階段の、下と上
AX, AY = (42.4, 51.8), 11.6                          # 読書台の西と東、北のはし
VOLTA = dict(ys=-3.8, yn=2.65, z=4.0, h=6.8, x0=56.6, x1=65.0)      # 屋根の下の通り
MOLO = (73.6, 89.6, 5.3)                             # 船着き場の、西・東・北


def arco(p):
    return dict(rect=(p['a'], p['d'], YS, YN), axis='x', h=[(p['a'], 0), (p['b'], p['h']), (p['c'], p['h']), (p['d'], 0)], steps=round(p['h'] / .137) * 2)


GROUND = [
    arco(PONTE1), arco(PONTE2),
    dict(rect=(SX[0], SX[1], S0, S1), axis='y', h=[(S0, 0), (S1, H)], steps=11),            # 本の階段
    dict(rect=(AX[0], AX[1], S1, AY), axis='y', h=[(S1, H), (AY, H)]),                      # 読書台
]
S = -13.5                                            # 床の南のはし（カメラの足もと）
M_ = dict(tex='venezia_masegni', tile=3.2)
_G = dict(tex='calli', at=(12, 2, 3.0), far=500)
AREAS = {
    'calli': dict(light='day', pano=_G, region=(-21.0, 36.0, -9.0, 7.0), res=(2048, 575), near=['libreria'], seen=['campo', 'ponte1', 'campiello', 'ponte2', 'corte', 'fondamenta'], reach=44, water=CANAL, floors=[
        dict(M_, rect=(-30, PONTE1['a'], S, Y0)),
        dict(M_, rect=(PONTE1['a'], PONTE1['d'], YS, YN)),
        dict(M_, rect=(PONTE1['a'], PONTE1['w'], S, YS)), dict(M_, rect=(PONTE1['e'], PONTE1['d'], S, YS)),
        dict(M_, rect=(PONTE1['d'], PONTE2['a'], S, Y0)),
        dict(M_, rect=(PONTE2['a'], PONTE2['d'], YS, YN)),
        dict(M_, rect=(PONTE2['a'], PONTE2['w'], S, YS)), dict(M_, rect=(PONTE2['e'], PONTE2['d'], S, YS)),
        dict(M_, rect=(PONTE2['d'], 35.2, S, Y0)),
    ]),
    'libreria': dict(light='day', pano=_G, region=(34.4, 57.4, -9.0, 13.0), res=(1536, 1469), near=['calli', 'canale'], seen=['corte', 'fondamenta', 'scalone', 'altana', 'volta'], reach=44, water=CANAL, floors=[
        dict(M_, rect=(35.2, SX[0], S, S1 - .001)), dict(M_, rect=(SX[1], VOLTA['x0'], S, S1 - .001)),
        dict(M_, rect=(SX[0], SX[1], S, S0 - .001)),
        dict(tex='venezia_assi', tile=2.4, rect=(SX[0], SX[1], S0, AY)),                    # 本の階段と読書台は、ひと続きに
        dict(tex='venezia_assi', tile=2.4, rect=(AX[0], SX[0], S1, AY)), dict(tex='venezia_assi', tile=2.4, rect=(SX[1], AX[1], S1, AY)),
    ]),
    'canale': dict(light='crepuscolo', pano=dict(tex='canale', at=(76, 2, 2.8), far=500), region=(56.0, 91.0, -9.0, 7.0), res=(1536, 702), near=['libreria'], seen=['fondamenta', 'volta', 'riva', 'pontile'], reach=60, water=SERA, floors=[
        dict(M_, rect=(VOLTA['x0'], MOLO[0], S, 5.0)),
        dict(tex='venezia_assi', tile=2.4, rect=(MOLO[0], MOLO[1], S, MOLO[2])),
    ]),
}
ZONES = [
    # yaw は (x, 角度) の折れ線。となりとの境で、角度をそろえる
    dict(id='campo', area='calli', rect=(-14.6, -5.4, -3, 4.1), yaw=[(-14.6, -10), (-11, -3), (-8.5, 3), (-5.4, 6)], lift=.95),
    dict(id='ponte1', area='calli', rect=(-6.2, 7.2, -3, 3.2), yaw=[(-6.2, 6), (-3, 3), (.5, 0), (4, -3), (7.2, -4)], lift=.85),
    dict(id='campiello', area='calli', rect=(6.4, 15.2, -3, 4.1), yaw=[(6.4, -4), (10.8, 0), (15.2, 5)], lift=.95),
    dict(id='ponte2', area='calli', rect=(14.4, 27.6, -3, 3.2), yaw=[(14.4, 5), (18, 3), (21.1, 0), (24.4, -3), (27.6, -5)], lift=.95),
    dict(id='corte', area='calli', rect=(26.8, 36.0, -3, 4.1), yaw=[(26.8, -5), (31, 0), (36, -6)], lift=.95),
    dict(id='fondamenta', area='libreria', rect=(35.2, 56.2, -3, 4.1), yaw=[(35.2, -6), (40, -5), (45.8, 0), (51, 5), (56.2, 11)], lift=1.0),
    dict(id='scalone', area='libreria', rect=(SX[0] + .3, SX[1] - .3, 3.0, 7.6), yaw=[(43, -2), (45.8, 0), (49, 2)], lift=.9),
    dict(id='altana', area='libreria', rect=(AX[0] + .5, AX[1] - .5, S1 + .1, AY - .6), yaw=[(42.4, -9), (45.8, 0), (51.8, 8)], lift=.55),
    dict(id='volta', area='canale', rect=(55.4, 65.8, -3, 2.2), yaw=[(55.4, 11), (56.6, 13), (60.8, 0), (65.0, -13), (65.8, -13)], lift=.6),
    dict(id='riva', area='canale', rect=(65.0, 74.4, -3, 4.1), yaw=[(65.0, -13), (69, -4), (74.4, 0)], lift=.8),
    dict(id='pontile', area='canale', rect=(73.8, 88.4, -3, 4.1), yaw=[(73.8, 0), (81, 0), (88.4, 8)], lift=.7),
]
VENUES = {
    'ponte1': dict(area='calli', kind='table', at=(9.0, 2.2)),
    'ponte2': dict(area='calli', kind='table', at=(30.6, 2.2)),
    'libri': dict(area='libreria', kind='table', at=(39.4, 2.3)),
    'scala': dict(area='libreria', kind='table', at=(49.6, 9.4)),
    'pontile': dict(area='canale', kind='table', at=(69.4, 2.4)),
}
FLOORS = {'venezia_masegni': ('#B4AFA8', '#979490', 1.2), 'venezia_assi': ('#A9845C', '#8A6844', 1.6)}
