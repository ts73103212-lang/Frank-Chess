"""町割りの見本。cities/<街>/ へ写して書きかえる。項目の意味は ../../plan.py の注釈にある。
座標: x=東, y=北, z=上 (m)。ゲームの中では z が南向き（z = -y）。身長1mの犬の街なので、建物は少し小さめ。
カメラはいつも南から北を見る。見せたい物は北に、低い物と人の通り道は南に置く。"""

AREAS = {
    'piazza': dict(light='day', pano=dict(tex='piazza', at=(0, 0, 2.5), far=500), region=(-14, 14, -6, 12), res=(1024, 660), near=[], seen=['piazza'], reach=40, floors=[
        # 床どうしは重ねない（ちらつく）。カメラの足もと（歩ける範囲の南 9m）まで敷く
        dict(tex='cobble', tile=2.6, rect=(-24, 24, -16, 3.2)), dict(tex='travertine', tile=3.2, rect=(-24, 24, 3.2, 13)),
    ]),
}
ZONES = [
    # yaw は (x, 角度) の折れ線。まっすぐ北なら [(0, 0)]。lift は見上げる量
    dict(id='piazza', area='piazza', rect=(-10, 10, -4.5, 6.2), yaw=[(-10, 12), (0, 0), (10, -12)], lift=.8),
]
VENUES = {
    'caffe': dict(area='piazza', kind='table', at=(-5.5, 3.6)),
}
# 街で足す床: 絵の名前 → 下見と焼き込みに使う色（濃淡の2色と、むらの大きさ）
FLOORS = {}
