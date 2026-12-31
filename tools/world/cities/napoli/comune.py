"""ナポリの3か所で共に使う、素材と部品。はげかけた赤と黄の壁、灰色の溶岩石のふち、鉄のバルコニー、つりかご、赤い角のお守り。
窓・戸・屋台・洗たく物の作り方は、バーリの部品（cities/bari/comune.py）を借り、色だけナポリの物に替える。
"""
from __future__ import annotations
import importlib.util
import math
import os
import numpy as np
import bl
import kit
import plan
import rome
from bl import Wall, box, lathe, tube, sphere, mesh, facade, material
from mathutils import Matrix, Vector

_s = importlib.util.spec_from_file_location('napoli_da_bari', os.path.join(plan.HERE, 'cities', 'bari', 'comune.py'))
B = importlib.util.module_from_spec(_s); _s.loader.exec_module(B)
R = B.R
Lump, put, slab, wslab, bench, rowboat = B.Lump, B.put, B.slab, B.wslab, B.bench, B.rowboat
portico, balaustra, lampione, bitta = B.portico, B.balaustra, B.lampione, B.bitta
finestra, porta, balcone, stesa, vaso, tenda, sea, lungo, cassa, botte = B.finestra, B.porta, B.balcone, B.stesa, B.vaso, B.tenda, B.sea, B.lungo, B.cassa, B.botte
AZZURRI = ('#6FB1E4', '#FFFFFF')


def begin(M, g):
    B.begin(M, g)
    m = material
    w = dict(stain=.55, stain_scale=.28, grain=.05, wear_amt=.62, bump=.35, bump_scale=5)
    M['rosso_n'] = m('na_rosso', '#C9604A', '#B24F3C', .9, wear='#D9A586', **w)          # ナポリの赤
    M['giallo_n'] = m('na_giallo', '#E9BE6C', '#D9A650', .9, wear='#EFDCB4', **w)
    M['rosa_n'] = m('na_rosa', '#E3A58E', '#D28E77', .9, wear='#EBD0BA', **w)
    M['crema_n'] = m('na_crema', '#EFDDB8', '#DFC898', .9, wear='#C9B08C', **w)
    M['verde_n'] = m('na_verdino', '#B9C4A0', '#A3B088', .9, wear='#DAD3B4', **w)
    M['piperno'] = m('na_piperno', '#8D8782', '#76706E', 1.6, stain=.4, grain=.10, bump=.3)       # 灰色の溶岩石
    M['chianca'] = m('na_cornice', '#D9CFBF', '#C4B8A6', 1.6, stain=.45, grain=.06, bump=.2)       # 窓台、軒
    M['zoc'] = m('na_zoccolo', '#97908A', '#7F7874', 1.4, stain=.55, grain=.10, bump=.3)            # 壁のすそ
    M['tufo'] = R.masonry('na_tufo', '#E0BD82', '#C79F64', 1.05, .46, .16, (.50, .42, .32), .013, warp=.03, scale=.8, stain=.55, stain_scale=.22, grain=.09, bump=.35)     # 卵城の黄色い石積み
    M['tufo_d'] = R.masonry('na_tufo_d', '#A98E6C', '#8F7656', 1.05, .46, .14, (.36, .32, .28), .013, warp=.03, scale=.8, stain=.6, stain_scale=.22, grain=.09, bump=.3)
    M['corno'] = m('na_corno', '#D8231C', '#B81712', 8.0, stain=.05, grain=.03)
    M['oro'] = m('na_oro', '#E6B84E', '#CC9A34', 5.0, stain=.1, grain=.04)
    M['maiolica'] = m('na_maiolica', '#F3EEDF', '#DCE6EA', 7.0, stain=.15, grain=.05)
    M['crosta'] = m('na_crosta', '#DDA25A', '#B8733A', 9.0, stain=.25, grain=.10)
    M['pomo'] = m('na_pomo', '#D2371F', '#B92A18', 7.0, stain=.1, grain=.06)
    M['mozz'] = m('na_mozz', '#FFF7E4', '#F3E6C8', 8.0, stain=.05, grain=.03)
    M['basil'] = m('na_basil', '#3F8A3C', '#2F702E', 8.0, stain=.1, grain=.05)
    M['sfoglia'] = m('na_sfoglia', '#E9BC73', '#CB9047', 12.0, stain=.15, grain=.10)
    M['sciroppo'] = m('na_sciroppo', '#C97F3A', '#A55F26', 6.0, stain=.15, grain=.04)
    M['piombo'] = m('na_piombo', '#9FA7AC', '#868F96', .8, stain=.45, stain_scale=.2, grain=.05)     # 丸屋根のなまり
    M['bronzo_n'] = m('na_bronzo', '#6A8C7C', '#4C6A5E', 1.6, stain=.4, grain=.07)
    return M


def casa(M, g, o, n, w, h, holes, mat='rosso_n', zoc=.75, top=True):
    """1面の壁。すそは灰色の石、上は厚い軒"""
    W = Wall((*o, 0), (*n, 0))
    facade(W, w, h, holes, M[mat], g, base=zoc)
    if zoc:
        facade(W, w, zoc, [q for q in holes if q['v0'] < zoc - .01], M['zoc'], g, plain=True)
    if top:
        wslab(W, (-.03, w + .03), (h - .04, h + .20), (-.30, .26), M['chianca'], .04, under=True)
        W.quad((0, w), (h - .34, h - .24), .012, M['chianca'], g)
    return W


def piani(W, us, vs, M, g, F=None, mat='verde', w=.78, balc=(), seed=0, hs=(1.55, 1.2, 1.0), k0=0):
    """窓を、横 us・階ごとの高さ vs にならべる。balc は (階, 列) の組で、そこは戸の窓とバルコニーになる"""
    out = []
    for j, v in enumerate(vs):
        for i, u in enumerate(us):
            b = (j, i) in balc
            h = 1.75 if b else hs[min(j, len(hs) - 1)]
            out.append(finestra(W, u, v + (.02 if b else 0), w, h, M, g, k=k0 + i + 2 * j, mat=mat, sill=not b, open_=(6 + 3 * ((i + j) % 3), 14)))
            if b:
                balcone(W, u, v, w * 2.15, M, g, F, cell=('geranium', 'boug_a')[(i + j) % 2], seed=seed + 7 * j + i)
    return out


def pic(name, w, h, draw, stain=.10):
    """看板の絵。draw(ImageDraw, w, h, Image) に描く。3倍で描いて縮める"""
    import bpy
    from PIL import Image, ImageDraw
    key = 'nap_' + name
    if key + '_m' in bl._mats:
        return bl._mats[key + '_m']
    im = Image.new('RGB', (w * 3, h * 3), '#FBF3DF')
    draw(ImageDraw.Draw(im), w * 3, h * 3, im)
    a = np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255
    b = bpy.data.images.new(key, w, h)
    b.pixels.foreach_set(np.concatenate([a[::-1], np.ones((h, w, 1), np.float32)], 2).ravel()); b.pack()
    return material(key + '_m', '#ffffff', image=b, stain=stain, grain=.03)


def font(px):
    from PIL import ImageFont
    d = '/usr/share/fonts'
    for r, _, fs in os.walk(d):
        for f in sorted(fs):
            if f in ('DejaVuSerif-Bold.ttf', 'LiberationSerif-Bold.ttf', 'LiberationSans-Bold.ttf', 'DejaVuSans-Bold.ttf'):
                return ImageFont.truetype(os.path.join(r, f), px)
    return ImageFont.load_default(px)


def insegna(text, bg, fg, w=320, h=72, edge=None):
    def f(d, W, H, im):
        d.rectangle([0, 0, W, H], fill=bg)
        d.rectangle([12, 12, W - 12, H - 12], outline=edge or fg, width=7)
        q = font(int(H * .56)); b = d.textbbox((0, 0), text, font=q)
        s = min(1, (W - 90) / (b[2] - b[0]))
        q = font(int(H * .56 * s)); b = d.textbbox((0, 0), text, font=q)
        d.text(((W - b[2] - b[0]) / 2, (H - b[3] - b[1]) / 2), text, font=q, fill=fg)
    return pic('ins_' + text.replace(' ', '_'), w, h, f)


# ================================================================ 小物
def corno(M, g, p, s=.3, a=0.0):
    """赤い角のお守り。金の輪の下に、少しねじれた角。p はつるす点、s は長さ"""
    x, y, z = p
    lathe([(s * .15, -s * .10), (s * .17, 0), (s * .13, s * .05), (0, s * .06)], (x, y, z), M['oro'], g, 8)
    P = [(x + math.cos(a) * s * q, y + math.sin(a) * s * q, z - s * t) for q, t in ((0, .06), (.05, .30), (.03, .55), (-.10, .80), (-.24, 1.02))]
    tube(P, s * .135, M['corno'], g, 7, taper=(1.05, .12))


def pizza(M, g, x, y, z, r=.17, seed=0):
    q = np.random.default_rng(seed)
    lathe([(r, 0), (r * 1.03, .018), (r * .96, .034), (r * .84, .022), (0, .020)], (x, y, z), M['crosta'], g, 14)
    lathe([(r * .85, .024), (0, .027)], (x, y, z), M['pomo'], g, 14)
    for i in range(6):
        a, d = i * 1.05 + q.uniform(0, .5), r * (.50 if i else 0)
        sphere((x + math.cos(a) * d, y + math.sin(a) * d, z + .028), r * .17, M['mozz'], g, 6, 3, (1, 1, .35))
    for i in range(3):
        a = i * 2.1 + .5
        sphere((x + math.cos(a) * r * .28, y + math.sin(a) * r * .28, z + .036), r * .10, M['basil'], g, 5, 3, (1.6, .8, .3))


def paniere(M, C, g, W, u, v0, v1, d=.85):
    """バルコニーから綱でおろすカゴ。v0 がカゴの底"""
    c = W.p(u, v0, d)
    lathe([(.13, 0), (.17, .10), (.20, .22), (.21, .24), (.18, .24), (.15, .10), (0, .09)], c, M['straw'], g, 10)
    tube([(c.x - .19, c.y, c.z + .22), (c.x, c.y, c.z + .46), (c.x + .19, c.y, c.z + .22)], .012, M['wood'], g, 4)
    tube([(c.x, c.y, c.z + .46), tuple(W.p(u, v1, d))], .011, M['straw'], g, 4)
    return c


def bandiere(C, W, u, v, w=1.1, h=1.5, cols=AZZURRI, d=.9):
    """壁から横へつき出した竿の、たて長の旗"""
    C.flag(W.p(u, v, .1), W.p(u, v, .1 + w), h, cols)


def aiuola(M, F, g, x0, x1, y0, y1, seed=0, n=26):
    """低い花壇。カメラとフランクの間にあっても、足もとをかくさない高さにする"""
    box((x0, y0, -.05), (x1, y1, .10), M['earth'], g, skip='-z -x +x -y +y')
    for a, b in (((x0 - .16, y0 - .16), (x1 + .16, y0)), ((x0 - .16, y1), (x1 + .16, y1 + .16)), ((x0 - .16, y0), (x0, y1)), ((x1, y0), (x1 + .16, y1))):
        box((*a, -.05), (*b, .20), M['chianca'], g, bevel=.02, skip='-z')
    r = np.random.default_rng(seed)
    for i in range(n):
        x, y = r.uniform(x0 + .2, x1 - .2), r.uniform(y0 + .15, y1 - .15)
        s = r.uniform(.30, .42)
        F.card((x, y, .06 + s * .44), (r.normal(0, .3), -1, .3), s, ('lavender', 'geranium', 'daisy', 'grass')[int(r.integers(4))], ref=(x, y, -.2), sway=.4)
