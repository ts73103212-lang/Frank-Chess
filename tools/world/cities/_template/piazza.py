"""場所ひとつの見本。北に家なみ、手前に卓・街灯・木。形は build、遠景は far、確認用のカメラは CAMS。"""
import bl
import kit
import rome
from bl import Wall, cornice, coppi, facade, window

G = 'piazza'                                       # 形の組の名前。場所の名前と同じにする
CAMS = {'tutto': ((0, -13, 4.2), (0, 6, 2.2), 52, 0)}   # 名前: (目, 注視点, 縦の画角, 縦長なら1)。ここから見える面も残る


def casa(M, x, w, mat, h=6.2):
    W = Wall((x, 11.6, 0), (0, -1, 0))             # 壁の座標: u=左はしから右へ, v=上, d=手前
    holes = [window(W, u, v, .9, 1.3, M, G) for v in (1.0, 3.6) for u in (w * .27, w * .73)]
    facade(W, w, h, holes, M[mat], G)
    cornice(W, 0, w, h - .2, M['trav'], G)
    coppi(W, 0, w, h, .1, M['roof'], G)


def build(M, F, C):
    """M=素材, F=葉（Foliage）, C=布（Cloth）"""
    for x, w, mat in ((-13, 8, 'cream'), (-5, 7.5, 'rose'), (2.5, 10, 'ochre')):   # x は左はし。となりと重ねない（重なった面は、黒くちらつく）
        casa(M, x, w, mat)
    rome.cbox((-14, 11.2), (14, 13))               # 当たり判定は、形を置いた所で足す
    kit.chess_table(-5.5, 3.6, M, G)
    kit.street_lamp(4.2, 7.0, M, G)
    kit.round_tree(F, 8.4, 6.8, M, G, h=4.2, r=1.7)
    kit.bunting(C, (-9, 11.2, 5.2), (6, 11.2, 5.4), n=18)
    rome.point('stazione', 10, 0)                  # ゲームから名前で呼ぶ点（人が立つ所、見る物）
    rome.point('lampione', 4.2, 7.0)


def far(pan, M, layer):
    """遠景。pan は panorama.py。方位は北が0、東まわり"""
    pan.hills(M, -4, ((5200, 260, .4), (2600, 120, 2.0)))
    bl.mesh('ground', [tuple(pan.pol(a, 3000, -4)) for a in range(-95, 96, 10)] + [(60, -10, -4), (-60, -10, -4)], [tuple(range(22))], M['street'], 'far')
    pan.city(M, 60, 700, 500, -4, trees=80)
