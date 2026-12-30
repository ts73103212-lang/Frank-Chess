"""犬の設計書の道具。新しい犬は、いちばん近い犬の設計書との「ちがい」だけを書く。

    from frank import SPEC as FRANK
    from spec import derive
    SPEC = derive(FRANK, id='daniele', scale=1.1, ear=dict(L=0.23), coat=dict(fur='#3f4259'))

dict は中身どうしを重ねる。それ以外（数・組・表）は、まるごと置きかわる。もとの設計書は変わらない。
"""


def derive(base, **change):
    out = dict(base)
    for k, v in change.items():
        if k not in base and k not in FREE:
            raise KeyError(f'設計書に「{k}」という項目は無い。つづりを確かめるか、frank.py に説明を足してから使う')
        out[k] = _merge(base[k], v, k) if isinstance(v, dict) and isinstance(base.get(k), dict) else v
    return out


def _merge(a, b, where):
    out = dict(a)
    for k, v in b.items():
        if k not in a and where not in ROWS:     # 黙って足すと、打ちまちがいが「直したのに変わらない」になる
            raise KeyError(f'設計書の {where} に「{k}」という項目は無い（あるのは {", ".join(a)}）。つづりを確かめるか、frank.py に説明を足してから使う')
        out[k] = _merge(a[k], v, f'{where}.{k}') if isinstance(v, dict) and isinstance(a.get(k), dict) else v
    return out


def muzzle(base, start, k):
    """鼻づらの長さを変える「ちがい」を作る。頭の座標の前後が start より前にある部品を、まとめて k 倍に伸び縮みさせる。

        BASE = derive(FRANK, **muzzle(FRANK, 0.085, 0.68))      # 短い鼻づら。長い犬は k を 1 より大きく
        SPEC = derive(BASE, id='daniele', ...)

    鼻・口・舌・ひげも一緒に動く。1つずつ動かすと、くちびるの裏が薄くなって口に穴があいたり、鼻が毛に埋もれたりする
    """
    def z(v):
        return v if v <= start else start + (v - start) * k

    def at(p):
        return (p[0], p[1], z(p[2]))

    def span(c, r, cut=0.0):        # 前後の両端を動かしてから、中心と半径に戻す
        a, b = z(c - r), z(c + r) - cut
        return (a + b) / 2, (b - a) / 2

    def ball(c, r, cut=0.0):
        cz, rz = span(c[2], r[2], cut)
        return (c[0], c[1], cz), (r[0], r[1], rz)

    def row(q):
        if q[0] == 'LR':
            return ('LR', *(row(x) for x in q[1:]))
        if q[0] == 'cone':
            return (*q[:2], at(q[2]), at(q[3]), *q[4:])
        return (*q[:2], *ball(q[2], q[3]), *q[4:])
    lip = base['lip']
    cz, az = span(lip['cz'], lip['az'])
    return dict(
        skull={n: row(q) for n, q in base['skull'].items()},
        mouth=tuple(ball(c, r, 0.024 * max(0.0, 1 - k)) for c, r in base['mouth']),     # 縮めるときは浅くして、くちびるの厚みを残す
        lip=dict(z0=z(lip['z0']), z1=z(lip['z1']), cz=cz, az=az, split=tuple(z(x) for x in lip['split'])),
        lip_corner=at(base['lip_corner']), tongue=tuple(at(p) for p in base['tongue']), tongue_tip=base['tongue_tip'] * k,
        nose=at(base['nose']), whorl=at(base['whorl']), whisker=tuple((x, y, z(w), *r) for x, y, w, *r in base['whisker']))


# 書かなくてよい項目（使わない犬の設計書には無い）
FREE = ('white', 'marks', 'box', 'hair', 'comb', 'tidy', 'dense')     # dense=dict(部位=0..1): その部位の三角形を細かく残す度合い / tidy=True: 皮の展開図で重なった面を切り離す（口の中の赤や、耳の内側の桃色が、裏側の毛に写るとき）
# 中の名前を、好きに足してよい項目（trunk と skull は行の名前。charm は駒の種類ごとに、書くことがちがう）
ROWS = ('trunk', 'skull', 'charm')
