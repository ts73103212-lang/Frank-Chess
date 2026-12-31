"""町割り。場所・歩いてよい範囲・対局の場所・カメラの向き・光を、ここだけで決める。
ここに書いてあるのはローマの分。ほかの街は cities/<街>/plan.py に、同じ名前（AREAS, ZONES, VENUES）で書き、CITY=<街> を付けて道具を動かす。
形を作る道具（rome.py, areas/*.py）、光の焼き込み（bake.py）、ゲーム（rome_map.json 経由）が、同じ数字を使う。
座標: x=東, y=北, z=上 (m)。ゲームの中では z が南向きになる（z = -y）。

    python bake.py meta     … 当たり判定などと一緒に public/assets/models/rome_map.json へ書き出す
"""
from __future__ import annotations
import importlib.util
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
CITY = os.environ.get('CITY', 'rome')               # 作る街。書き出す物の名前は、どれも <街>_<場所> になる
ROME = CITY == 'rome'
CITY_DIR = os.path.join(HERE, 'cities', CITY)       # ローマのほかは、町割りも場所の形も、ここに置く
CACHE = os.path.join(HERE, '.cache') if ROME else os.path.join(HERE, '.cache', CITY)

# ---------------------------------------------------------------- 光
# az: 北から時計回りの角度、el: 高さ。top/hor/sky は、まわりを照らす空の上・地平・強さ。leaf は葉の日なたと日かげの色
# dome: 遠景の絵の空（上・中・地平）、cloud: 雲の（日なた・日かげ・濃さ）、haze: 遠くの街と山がとける色、glow: 太陽のまわりの明るみ（色・広がり度）
LIGHTS = {
    'day': dict(az=116, el=37, color=(1.0, 0.80, 0.56), power=4.3, top=(0.42, 0.60, 0.98), hor=(1.0, 0.86, 0.74), sky=0.92,
                leaf=((1.30, 1.16, 0.86), (0.50, 0.60, 0.74)),
                dome=((.150, .345, .800), (.40, .60, .92), (1.02, .83, .66)), cloud=((1.35, 1.20, 1.04), (.80, .74, .78), .80), haze=((0.93, 0.80, 0.74), (0.74, 0.76, 0.90)), glow=None),
    'sunset': dict(az=285, el=12, color=(1.0, 0.57, 0.26), power=10.5, top=(0.34, 0.32, 0.82), hor=(1.22, 0.56, 0.48), sky=0.80,
                   leaf=((1.45, 0.72, 0.36), (0.46, 0.38, 0.52)),
                   dome=((.105, .085, .270), (.50, .235, .385), (1.80, .72, .25)), cloud=((2.1, .78, .36), (.34, .19, .33), .0), haze=((1.40, .58, .34), (.92, .42, .42)), glow=((1.6, .62, .16), 40)),
    # ここから下はローマでは使っていない。はじめの目安なので、下見の絵を見て、街の plan.py の LIGHTS で直してよい（src/world/lights.ts の同じ名前と、色の感じをそろえる）
    'morning': dict(az=112, el=22, color=(1.0, 0.88, 0.70), power=2.7, top=(0.62, 0.74, 0.92), hor=(1.0, 0.94, 0.86), sky=1.05,
                    leaf=((1.10, 1.06, 0.88), (0.60, 0.68, 0.76)),
                    dome=((.36, .54, .78), (.62, .74, .88), (1.0, .92, .80)), cloud=((1.15, 1.10, 1.02), (.84, .84, .88), .45), haze=((.96, .92, .86), (.80, .84, .90)), glow=((.5, .42, .28), 46)),
    'dusk': dict(az=292, el=9, color=(1.0, 0.58, 0.34), power=2.2, top=(0.20, 0.27, 0.70), hor=(0.92, 0.50, 0.46), sky=0.62,
                 leaf=((.74, .50, .42), (.26, .30, .50)),
                 dome=((.030, .050, .190), (.140, .160, .400), (1.00, .46, .28)), cloud=((1.0, .46, .34), (.16, .14, .30), .5), haze=((.74, .40, .38), (.30, .27, .46)), glow=((.8, .34, .14), 36)),
    'night': dict(az=200, el=64, color=(.62, .72, 1.0), power=.55, top=(0.07, 0.10, 0.28), hor=(0.18, 0.19, 0.36), sky=0.55,
                  leaf=((.34, .38, .52), (.10, .13, .24)),
                  dome=((.006, .010, .042), (.018, .026, .085), (.085, .080, .150)), cloud=((.10, .11, .20), (.03, .035, .08), .4), haze=((.12, .11, .20), (.05, .06, .13)), glow=None),
}


def sun(light):
    q = LIGHTS[light]
    a, e = math.radians(q['az']), math.radians(q['el'])
    return (math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e))


# ---------------------------------------------------------------- 場所
# region: 床の光の絵が受け持つ範囲 (x0,x1,y0,y1)、res: その絵の大きさ
# pano:   遠景の絵。at は絵の中心の目 (x,y,z)、far は遠くの街までのおよその距離(m)（歩いたときのずれ方が決まる）
# near:   一緒に読んでおく隣。影を落とし合い、見えるかどうかの判定にも入れる
# seen:   この場所の形が見える、歩ける範囲（ZONES の id）
# reach:  カメラから何mまでの形を残すか
# floors: 床。tex は public/assets/textures の絵、tile はくり返しの長さ(m)、rect=(x0,x1,y0,y1) か disc=(x,y,r)
AREAS = {
    'garden': dict(light='day', pano=dict(tex='garden', at=(0, -3, 3), far=90, near=True), region=(-9.0, 9.0, -11.0, 8.0), res=(1024, 1024), near=['alley'], seen=['garden', 'alley'], reach=26, floors=[
        dict(tex='rome_floor', gloss='rome_floor_gloss', rect=(-8, 8, -5, 8), fit=True, glow=True),
        dict(tex='grass', tile=2.2, rect=(-24, 8.36, -20, -5)),
    ]),
    'alley': dict(light='day', pano=dict(tex='arena', at=(28, 20, 2.5), far=500), region=(8.0, 33.0, -12.0, 7.0), res=(1024, 1024), near=['garden', 'arena'], seen=['garden', 'alley', 'arco'], reach=26, floors=[
        dict(tex='cobble', tile=2.6, rect=(8, 23.7, -20, 7)), dict(tex='cobble', tile=2.6, rect=(28.9, 40, -20, 7)),
        dict(tex='cobble', tile=2.6, rect=(23.7, 28.9, -20, 6.3)), dict(tex='travertine', tile=3.2, rect=(23.7, 28.9, 6.3, 7)),
    ]),
    'arena': dict(light='day', pano=dict(tex='arena', at=(28, 20, 2.5), far=500), region=(8.0, 52.0, 7.0, 40.0), res=(2048, 1536), near=['alley', 'river'], seen=['alley', 'arco', 'square', 'link'], reach=62, floors=[
        dict(tex='grass', tile=2.2, rect=(8, 14.6, 7, 16.4)), dict(tex='cobble', tile=2.6, rect=(8, 14.6, 16.4, 19.0)),   # 川辺へつながる角は、南まで石だたみ
        dict(tex='grass', tile=2.2, rect=(14.6, 23.7, 7, 19.0)), dict(tex='grass', tile=2.2, rect=(28.9, 62, 7, 19.0)),
        dict(tex='travertine', tile=3.2, rect=(23.7, 28.9, 7, 19.0)),
        # 床どうしは重ねない（ちらつく）。まん中は、門から闘技場の正面口の奥まで、まっすぐ続く石の道
        dict(tex='cobble', tile=2.6, rect=(8, 24.9, 19.0, 43.2)), dict(tex='travertine', tile=3.2, rect=(24.9, 27.7, 19.0, 50)), dict(tex='cobble', tile=2.6, rect=(27.7, 47.9, 19.0, 50)),
        dict(tex='grass', tile=2.2, rect=(47.9, 62, 19.0, 50)),
    ]),
    'river': dict(light='day', pano=dict(tex='river', at=(-10, 28, 2.5), far=500), region=(-25.0, 13.0, 13.0, 44.0), res=(2048, 1670), near=['arena', 'castle'], seen=['link', 'promenade', 'bridge', 'forecourt'], reach=62, floors=[
        dict(tex='grass', tile=2.2, rect=(-40, 8, 6, 16.4)),
        dict(tex='cobble', tile=2.6, rect=(-40, 8, 16.4, 23.1)),                 # 遊歩道。ここから北は、台の所だけ床がある（あいだは水が見える）
        dict(tex='cobble', tile=2.6, rect=(4.6, 8, 23.08, 25.9)), dict(tex='cobble', tile=2.6, rect=(-4.7, -1.1, 23.08, 25.9)),
        dict(tex='cobble', tile=2.6, rect=(-17, -7, 23.08, 25.4)), dict(tex='cobble', tile=2.6, rect=(-40, -19.4, 23.08, 25.9)),
        dict(tex='travertine', tile=3.2, rect=(-15.4, -8.6, 25.4, 43.2)),
    ]),
    'castle': dict(light='day', pano=dict(tex='river', at=(-10, 28, 2.5), far=500), region=(-25.0, 9.0, 42.6, 56.6), res=(2048, 840), near=['river'], seen=['square', 'link', 'promenade', 'bridge', 'forecourt'], reach=95, floors=[
        # 橋から門へ、白い石の帯を2本通して道すじを見せる。床どうしは重ねない（重ねると、ちらつく）
        dict(tex='cobble', tile=2.6, rect=(-13.75, -10.25, 43.2, 61)), dict(tex='cobble', tile=2.6, rect=(-40, -14.2, 43.2, 61)), dict(tex='cobble', tile=2.6, rect=(-9.8, 24.9, 43.2, 61)),
        dict(tex='travertine', tile=3.2, rect=(-14.2, -13.75, 43.2, 61)), dict(tex='travertine', tile=3.2, rect=(-10.25, -9.8, 43.2, 61)),
    ]),
    'terrace': dict(light='sunset', pano=dict(tex='terrace', at=(0, 200, 2.0), far=600), region=(-10.0, 10.0, 190.0, 210.0), res=(1024, 1024), near=[], seen=['terrace'], reach=40, floors=[
        dict(tex='cotto', tile=2.4, disc=(0, 200, 8.75)),
        dict(tex='cotto', tile=2.4, rect=(-8.75, 8.75, 181, 200)),   # 南の端に立ったとき、床の切れ目を画面に入れない
    ]),
}

# ---------------------------------------------------------------- 歩いてよい範囲（見えない壁）
# フランクの体の中心は、この四角と円を合わせた中から、決して出ない。となり合う範囲は必ず重ねる。
# yaw:  カメラの向き。(x, 角度) の折れ線。正だと、東から西ぎみに見る。None は camera.ts の庭と路地の表
# lift: 見上げる量(m)。大きな建物のある場所では、上まで入るように少し上を見る
# cut:  カメラからここまでの物を描かない(m)。像・柱・つる棚がカメラと重なって、画面がふさがる所に。天井のある所には付けない（天井が切れて空が見える）
ZONES = [
    dict(id='garden', area='garden', rect=(-7.75, 8.2, -4.7, 7.75), yaw=None, lift=0.0, cut=3.3),
    dict(id='alley', area='alley', rect=(8.0, 31.65, -4.7, 6.35), yaw=None, lift=0.0),
    dict(id='arco', area='arena', rect=(23.9, 28.7, 6.0, 20.0), yaw=[(26, 0)], lift=0.9),
    dict(id='square', area='arena', rect=(11.6, 46.6, 19.6, 31.2), yaw=[(11.6, 13), (13.4, 5), (15.4, -5), (19, -13), (23.5, -1), (29, 0), (34, 4), (38.5, 9), (42.5, 2), (46.6, -9)], lift=1.7),
    dict(id='link', area='river', rect=(7.4, 14.2, 16.8, 24.0), yaw=[(8.6, 20), (11.6, 13), (14.2, 1)], lift=1.5),
    dict(id='promenade', area='river', rect=(-22.6, 8.0, 16.8, 22.6), yaw=[(-22.6, 27), (-19.5, 7), (-17, 4), (-12, 0), (-6, 7), (1, 15), (9, 20)], lift=1.6),
    dict(id='bridge', area='river', rect=(-14.85, -9.15, 22.0, 45.8), yaw=[(-12, 0)], lift=1.3),
    dict(id='forecourt', area='castle', rect=(-22.6, 6.6, 45.0, 51.9), yaw=[(-22.6, 26), (-18, 12), (-13, 0), (-11, 0), (6.6, 11)], lift=1.2, cut=3.3),
    dict(id='terrace', area='terrace', disc=(0, 200, 7.4), yaw=[(-7, 25), (0.9, 24), (5.2, -12), (7, -20)], lift=1.45),
]

# ---------------------------------------------------------------- 指す場所
# kind='table': 庭の石のテーブルと同じ寸法（天板 0.578、いすは南北 1.06m）。どの場所でも、同じ構図で座れる
# kind='floor': 床の大きな盤。at は盤の中心、sq は1マスの長さ
VENUES = {
    'garden': dict(area='garden', kind='table', at=(5.40, 4.45)),
    'cafe': dict(area='alley', kind='table', at=(11.25, -1.05)),
    'arena': dict(area='arena', kind='floor', at=(19.6, 25.6), sq=1.02),
    'tito': dict(area='arena', kind='table', at=(33.0, 26.0)),
    'bridge': dict(area='river', kind='floor', at=(-12.0, 34.6), sq=0.74),
    'gate': dict(area='castle', kind='table', at=(-12.0, 48.2)),
    'terrace': dict(area='terrace', kind='table', at=(0.0, 200.0)),
}
TABLE_TOP, SEAT_GAP = 0.578, 1.06


# ---------------------------------------------------------------- ほかの街
def load(name):
    """cities/<街>/<name>.py を読む。場所の名前が道具の名前と同じでも、取りちがえない"""
    s = importlib.util.spec_from_file_location(f'{CITY}_{name}', os.path.join(CITY_DIR, name + '.py'))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


GROUND = []                                          # 坂・アーチ・階段。dict(rect=(x0,x1,y0,y1), axis='x'か'y', h=[(位置, 高さ), …], steps=段の数)。書いていない所は 0
FLOORS = {}                                          # 街で足す床の、下見と焼き込みに使う色 {絵の名前: (濃淡の2色, 大きさ)}
if not ROME:
    _c = load('plan')
    AREAS, ZONES, VENUES = _c.AREAS, _c.ZONES, _c.VENUES
    LIGHTS = {**LIGHTS, **getattr(_c, 'LIGHTS', {})}
    FLOORS = getattr(_c, 'FLOORS', {})
    GROUND = [dict(g, h=sorted((float(a), float(b)) for a, b in g['h'])) for g in getattr(_c, 'GROUND', [])]
    for _z in ZONES:
        assert _z['yaw'], f"{_z['id']}: yaw を書く（まっすぐ北を見るなら [(0, 0)]）"


def pano(place):
    """遠景の絵の名前。ローマのほかは、街の名前が頭に付く"""
    return place if ROME else f'{CITY}_{place}'

# 街歩きのカメラ: (うしろへの距離, 高さ)。src/world/camera.ts の FollowCamera と同じ
FOLLOW = [(7.9, 3.35), (6.6, 2.6), (8.6, 3.0), (7.4, 2.4)]
FOV, LOOK = 52, 1.12


def _along(h, t):
    if t <= h[0][0]:
        return h[0][1]
    for (a, p), (b, q) in zip(h[:-1], h[1:]):
        if t <= b:
            return p + (q - p) * (t - a) / (b - a)
    return h[-1][1]


def ground(x, y):
    """歩く所の高さ。src/world/ground.ts の groundAt と同じ"""
    for g in GROUND:
        x0, x1, y0, y1 = g['rect']
        if x0 <= x <= x1 and y0 <= y <= y1:
            return _along(g['h'], x if g['axis'] == 'x' else y)
    return 0.0


def _treads(g):
    total, out = sum(abs(q - p) for (_, p), (_, q) in zip(g['h'][:-1], g['h'][1:])), []
    for (a, p), (b, q) in zip(g['h'][:-1], g['h'][1:]):
        n = 1 if p == q else max(1, int(g['steps'] * abs(q - p) / total + .5))
        out += [(a + (b - a) * k / n, a + (b - a) * (k + 1) / n, p + (q - p) * (k + .5) / n) for k in range(n)]
    return out


def terrain(rect, dz=0.0, risers=True):
    """床の四角を、地面の高さに合わせて折った形 (点, 面)。src/world/ground.ts の terrain と同じ"""
    x0, x1, y0, y1 = rect
    near = [g for g in GROUND if g['rect'][0] < x1 and g['rect'][1] > x0 and g['rect'][2] < y1 and g['rect'][3] > y0]
    steps = [_treads(g) if g.get('steps') else None for g in near]

    def cuts(axis, lo, hi):
        k, L = (0 if axis == 'x' else 2), [lo, hi]
        for g, s in zip(near, steps):
            a, b = g['rect'][k:k + 2]
            L += [a, b]
            if g['axis'] == axis:
                L += [v for v in ([t[0] for t in s] if s else [p[0] for p in g['h']]) if a < v < b]
        L = sorted(v for v in L if lo <= v <= hi)
        return [v for i, v in enumerate(L) if not i or v - L[i - 1] > 1e-4]

    def height(cx, cy):
        for g, s in zip(near, steps):
            a, b, c, d = g['rect']
            if a <= cx <= b and c <= cy <= d:
                u = cx if g['axis'] == 'x' else cy
                t = next((t for t in s if t[0] <= u <= t[1]), None) if s else None
                return (lambda x, y, z=t[2]: z) if t else (lambda x, y, g=g: _along(g['h'], x if g['axis'] == 'x' else y))
        return lambda x, y: 0.0
    X, Y, V, F = cuts('x', x0, x1), cuts('y', y0, y1), [], []
    H = [[height((X[i] + X[i + 1]) / 2, (Y[j] + Y[j + 1]) / 2) for j in range(len(Y) - 1)] for i in range(len(X) - 1)]

    def quad(*p):
        F.append(tuple(range(len(V), len(V) + 4)))
        V.extend((x, y, z + dz) for x, y, z in p)
    for i in range(len(X) - 1):
        for j in range(len(Y) - 1):
            a, b, c, d, h = X[i], X[i + 1], Y[j], Y[j + 1], H[i][j]
            quad((a, c, h(a, c)), (b, c, h(b, c)), (b, d, h(b, d)), (a, d, h(a, d)))
            for q, x, y, u, v in ((H[i + 1][j] if i + 2 < len(X) else None, b, c, b, d), (H[i][j + 1] if j + 2 < len(Y) else None, a, d, b, d)):
                if risers and q and (abs(q(x, y) - h(x, y)) > 1e-3 or abs(q(u, v) - h(u, v)) > 1e-3):
                    quad((x, y, h(x, y)), (u, v, h(u, v)), (u, v, q(u, v)), (x, y, q(x, y)))
    return V, F


def zone(i):
    return next(z for z in ZONES if z['id'] == i)


def inside(z, x, y, m=0.0):
    if 'disc' in z:
        cx, cy, r = z['disc']
        return math.hypot(x - cx, y - cy) <= r - m
    x0, x1, y0, y1 = z['rect']
    return x0 + m <= x <= x1 - m and y0 + m <= y <= y1 - m


def yaw(z, x):
    L = z['yaw']
    if not L:
        L = [(-7, 30), (-4, 17), (-1, 3), (2, -5), (5, -19), (6.8, -20), (8.2, 4), (9.5, 5), (13, 2), (17, 0), (20.5, 6), (24.5, 0), (28, -9), (31, -20)]
    if x <= L[0][0]:
        return L[0][1]
    for (a, p), (b, q) in zip(L[:-1], L[1:]):
        if x <= b:
            t = (x - a) / (b - a)
            return p + (q - p) * t * t * (3 - 2 * t)
    return L[-1][1]


def follow(zid, x, y, d=7.9, h=3.35):
    """フランクが (x,y) にいるときの、街歩きのカメラの (目, 注視点)"""
    z = zone(zid)
    a = math.radians(yaw(z, x))
    s, c, g = math.sin(a), math.cos(a), ground(x, y)
    return (x + s * d, y - c * d, g + h), (x - s * .7, y + c * .7, g + LOOK + z['lift'])


def _grid(z, step):
    if 'disc' in z:
        cx, cy, r = z['disc']
        x0, x1, y0, y1 = cx - r, cx + r, cy - r, cy + r
    else:
        x0, x1, y0, y1 = z['rect']
    nx, ny = max(1, round((x1 - x0) / step)), max(1, round((y1 - y0) / step))
    return [(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny) for i in range(nx + 1) for j in range(ny + 1)
            if inside(z, x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, -1e-6)]


def eyes(area, step=2.2):
    """この場所の形を見る、ありうるカメラの位置。見えない面を捨てるときに使う"""
    out = []
    for zid in AREAS[area]['seen']:
        for x, y in _grid(zone(zid), step):
            for d, h in ((7.9, 3.35), (6.6, 2.1)):
                out.append(follow(zid, x, y, d, h)[0])
    for v in VENUES.values():
        if v['area'] != area:
            continue
        x, y = v['at']
        b, n = ground(x, y), len(out)
        if v['kind'] == 'table':
            out += [(x, y - 2.4, 2.3), (x, y - 2.05, 3.0), (x - 1, y - 2.25, 1.6), (x + 1, y - 2.25, 1.6), (x + 1.1, y - 2.73, 1.5), (x + 1.55, y - 2.95, 1.45), (x - 1.2, y - .4, 1.5), (x + 1.2, y - .4, 1.5)]
        else:  # 床の盤は、高い所から見下ろす
            k = v['sq'] * 13.6
            for q in (.55, 1.0):
                out += [(x + e, y - k * q * math.cos(math.radians(p)), k * q * math.sin(math.radians(p))) for p in (64, 58) for e in (-1.5, 0, 1.5)]
        out[n:] = [(ex, ey, ez + b) for ex, ey, ez in out[n:]]
    return out


def flat():
    """ゲームへ渡す形（角度は度、座標はそのまま x=東 y=北）"""
    def z_(z):
        o = dict(id=z['id'], area=z['area'], lift=z['lift'])
        o['disc' if 'disc' in z else 'rect'] = list(z.get('disc') or z['rect'])
        if z['yaw']:
            o['yaw'] = [list(p) for p in z['yaw']]
        if z.get('cut'):
            o['cut'] = z['cut']
        return o

    def f_(f):
        return {k: (list(v) if isinstance(v, tuple) else v) for k, v in f.items()}
    return dict(
        lights={k: dict(sun=[round(sun(k)[0], 5), round(sun(k)[2], 5), round(-sun(k)[1], 5)], irradiance=[round(c * v['power'] / math.pi, 5) for c in v['color']]) for k, v in LIGHTS.items() if any(a['light'] == k for a in AREAS.values())},
        areas={k: dict(light=a['light'], region=list(a['region']), near=a['near'], seen=a['seen'], pano={k: pano(v) if k == 'tex' else list(v) if isinstance(v, tuple) else v for k, v in a['pano'].items()}, floors=[f_(f) for f in a['floors']], **({'water': list(a['water'])} if 'water' in a else {})) for k, a in AREAS.items()},
        zones=[z_(z) for z in ZONES],
        **(dict(ground=[dict(g, rect=list(g['rect']), h=[[round(a, 4), round(b, 4)] for a, b in g['h']]) for g in GROUND]) if GROUND else {}),
        venues={k: {q: (list(w) if isinstance(w, tuple) else w) for q, w in v.items()} for k, v in VENUES.items()},
    )


if __name__ == '__main__':
    # となり合う範囲が重なっているか、だれでも確かめられるように
    for i, a in enumerate(ZONES):
        n = [b['id'] for j, b in enumerate(ZONES) if i != j and any(inside(b, x, y) for x, y in _grid(a, .2))]
        print(a['id'], '→', n)
