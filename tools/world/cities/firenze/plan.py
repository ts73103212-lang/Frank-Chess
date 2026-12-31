"""フィレンツェの町割り。西から東へ一列、さいごに北へ登る。項目の意味は ../../plan.py の注釈にある。
座標: x=東, y=北, z=上 (m)。ゲームの中では z が南向き（z = -y）。

  riva（橋の西の岸）→ ponte（アーチの橋。まん中が 1.5 m）→ uffizi（絵の回廊）→ porta（古い市門。昼から夕方へ）
    → salita（糸杉の坂。1.4 m 登る）→ sosta（踊り場）→ gradini（北へ、広い石段）→ piazzale（丘の上。3.0 m）

着いてすぐ登れるように、橋を1か所めに置く。登りきった平らな所に、アーレの画架と、一局の机がある。
通りの口は、どれも歩ける範囲の南のはし（y=-3）をそろえる。porta のまん中でカメラを左から右へ振る。
"""
import math

LIGHTS = {
    # 昼。日は南東の高い所から。石だたみに、柱のかげが西へのびる
    'day': dict(az=140, el=42, color=(1.0, 0.84, 0.62), power=4.2, top=(0.42, 0.60, 0.98), hor=(0.98, 0.88, 0.78), sky=0.90,
                leaf=((1.28, 1.16, 0.86), (0.50, 0.60, 0.74)),
                dome=((.130, .330, .800), (.36, .58, .93), (.98, .86, .72)), cloud=((1.34, 1.22, 1.06), (.80, .76, .80), .74), haze=((0.90, 0.82, 0.78), (0.70, 0.76, 0.90)), glow=None),
    # 夕方。日は北西（左の奥）、街の向こうの山なみへしずむ
    'sunset': dict(az=316, el=13, color=(1.0, 0.57, 0.26), power=9.8, top=(0.36, 0.33, 0.80), hor=(1.20, 0.57, 0.49), sky=0.90,
                   leaf=((1.45, 0.72, 0.36), (0.46, 0.38, 0.52)),
                   dome=((.115, .095, .290), (.54, .250, .395), (1.80, .69, .26)), cloud=((2.1, .78, .36), (.34, .19, .33), .0), haze=((1.40, .58, .34), (.86, .41, .44)), glow=((1.6, .62, .16), 44)),
}
FIUME = -1.7                                       # 川の水の高さ
ARNO = ('#3f5f45', '#7f9a6a')                      # アルノ川（深い所、波のあたま）

ALTO = 1.5                                         # 橋のまん中の高さ
PONTE = dict(a=-5.0, b=2.6, c=9.4, d=17.0)         # 登りはじめ、平らの西、平らの東、下りおわり
SOSTA, COLLE = 1.4, 3.0                            # 踊り場と、丘の上の高さ
PORTA = dict(x0=39.4, x1=46.4, ys=-3.8, yn=2.65, z=3.9, h=8.6)


def dolce(a, b, h0, h1, n=10):
    """はじめと終わりだけ、まるくつながる坂。まん中の急な所は、平均の 1.25倍"""
    def f(t):
        k = .2                                     # 両はしの、まるめる長さ
        s = 1 / (1 - k)
        return s * t * t / (2 * k) if t < k else 1 - s * (1 - t) ** 2 / (2 * k) if t > 1 - k else s * (t - k / 2)
    return [(round(a + (b - a) * i / n, 3), round(h0 + (h1 - h0) * f(i / n), 4)) for i in range(n + 1)]


S = -13.5                                          # 高さを付ける、南のはし（カメラの足もと）
GROUND = [
    dict(rect=(PONTE['a'], PONTE['d'], S, 5.2), axis='x', h=dolce(PONTE['a'], PONTE['b'], 0, ALTO) + dolce(PONTE['c'], PONTE['d'], ALTO, 0)),
    dict(rect=(46.8, 55.0, S, 8.6), axis='x', h=dolce(46.8, 55.0, 0, SOSTA)),
    dict(rect=(55.0, 74.0, S, 2.8), axis='x', h=[(55.0, SOSTA), (74.0, SOSTA)]),
    dict(rect=(55.0, 57.4, 2.8, 8.6), axis='x', h=[(55.0, SOSTA), (57.4, SOSTA)]),
    dict(rect=(62.6, 74.0, 2.8, 8.6), axis='x', h=[(62.6, SOSTA), (74.0, SOSTA)]),
    dict(rect=(57.4, 62.6, 2.8, 8.6), axis='y', h=[(2.8, SOSTA), (8.6, COLLE)], steps=14),
    dict(rect=(46.8, 74.0, 8.6, 22.0), axis='y', h=[(8.6, COLLE), (22.0, COLLE)]),
]

AREAS = {
    'ponte': dict(light='day', pano=dict(tex='ponte', at=(6, 2, 4.0), far=500), region=(-20.0, 18.0, -9.0, 7.0), res=(1536, 647), near=['uffizi'], seen=['riva', 'ponte', 'uffizi'], reach=95, water=ARNO, floors=[
        dict(tex='firenze_lastra', tile=3.2, rect=(-32, -5.0, -13.5, 6.4)),
        dict(tex='firenze_lastra', tile=3.2, rect=(-5.0, 17.0, -13.5, 5.2)),
    ]),
    'uffizi': dict(light='day', pano=dict(tex='ponte', at=(6, 2, 4.0), far=500), region=(17.0, 40.0, -9.0, 8.0), res=(1536, 1136), near=['ponte', 'colle'], seen=['ponte', 'uffizi', 'porta'], reach=36, floors=[
        dict(tex='firenze_lastra', tile=3.2, rect=(17.0, 39.4, -13.5, 8.0)),
    ]),
    'colle': dict(light='sunset', pano=dict(tex='colle', at=(60, 12, 5.6), far=600), region=(39.0, 74.0, -9.0, 22.0), res=(1536, 1360), near=['uffizi'], seen=['uffizi', 'porta', 'salita', 'sosta', 'gradini', 'piazzale'], reach=44, floors=[
        dict(tex='cobble', tile=2.6, rect=(39.4, 46.8, -13.5, 7.0)),
        dict(tex='cobble', tile=2.6, rect=(46.8, 55.0, -13.5, 8.6)),
        dict(tex='firenze_lastra', tile=3.2, rect=(55.0, 74.0, -13.5, 2.8)),
        dict(tex='grass', tile=2.2, rect=(55.0, 57.4, 2.8, 8.6)), dict(tex='grass', tile=2.2, rect=(62.6, 74.0, 2.8, 8.6)),
        dict(tex='travertine', tile=3.2, rect=(57.4, 62.6, 2.8, 8.6)),
        dict(tex='travertine', tile=3.2, rect=(46.8, 74.0, 8.6, 20.0)),
    ]),
}
ZONES = [
    dict(id='riva', area='ponte', rect=(-14, -4.4, -3, 4.6), yaw=[(-14, -9), (-9, -9), (-4.4, -5)], lift=.95),
    dict(id='ponte', area='ponte', rect=(-5, 17.6, -3, 3.4), yaw=[(-5, -5), (2, 0), (10, 0), (17.6, -8)], lift=1.0),
    dict(id='uffizi', area='uffizi', rect=(17, 39.4, -3, 4.8), yaw=[(17, -8), (22, 0), (34, 0), (38, 9), (39.4, 12)], lift=.95),
    dict(id='porta', area='colle', rect=(38.6, 47.6, -3, 2.2), yaw=[(38.6, 12), (39.8, 13), (43, 0), (46.4, -13), (47.6, -13)], lift=.6),
    dict(id='salita', area='colle', rect=(47, 55.8, -3, 2.4), yaw=[(47, -13), (50, -9), (55.8, 0)], lift=.9),
    dict(id='sosta', area='colle', rect=(55, 65, -3, 2.9), yaw=[(55, 0), (65, 0)], lift=1.1),
    dict(id='gradini', area='colle', rect=(57.6, 62.4, 2.2, 10.4), yaw=[(57.6, 0)], lift=1.0),
    dict(id='piazzale', area='colle', rect=(51.4, 69, 9.6, 18.2), yaw=[(51.4, 10), (57, 0), (64, 0), (69, -10)], lift=.75),
]
VENUES = {
    'ponte': dict(area='ponte', kind='table', at=(6.2, 0.9)),
    'negozio': dict(area='ponte', kind='table', at=(-7.6, 2.9)),
    'quadro1': dict(area='uffizi', kind='table', at=(21.4, 3.2)),
    'quadro2': dict(area='uffizi', kind='table', at=(26.8, 3.2)),
    'quadro3': dict(area='uffizi', kind='table', at=(32.2, 3.2)),
    'bottega': dict(area='uffizi', kind='table', at=(36.9, 3.0)),
}
FLOORS = {'firenze_lastra': ('#B9AC9A', '#A0947F', 1.3)}
