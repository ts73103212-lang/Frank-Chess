"""床・看板・窓などの絵を描く。出力は .cache/paint/*.png （床の色だけ public へ）"""
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
DIR = os.path.join(HERE, '.cache/paint')
TEX = os.path.abspath(os.path.join(HERE, '../../public/assets/textures'))
# 看板の文字だけに使う書体（すべて SIL OFL。ゲームには絵として入る）。置き場所は FC_FONTS か、この隣の .cache/fonts
#   Limelight / Caveat Brush / Playfair Display SC Bold / Zen Maru Gothic Bold … https://github.com/google/fonts の ofl/ から
FONTS = os.environ.get('FC_FONTS', os.path.join(HERE, '.cache/fonts'))
os.makedirs(DIR, exist_ok=True)
rng = np.random.default_rng(6)


def font(name, size):
    f = {'deco': 'limelight_Limelight-Regular.ttf', 'chalk': 'caveatbrush_CaveatBrush-Regular.ttf', 'serif': 'playfairdisplaysc_PlayfairDisplaySC-Bold.ttf',
         'maru': 'zenmarugothic_ZenMaruGothic-Bold.ttf'}[name]
    return ImageFont.truetype(os.path.join(FONTS, f), size)


def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def fbm(h, w, beta=1.9, seed=0, cut=1.0, tile=True):
    """継ぎ目のない雲状ノイズ。0..1 に正規化。"""
    r = np.random.default_rng(seed)
    f = np.fft.rfft2(r.normal(size=(h, w)))
    ky, kx = np.fft.fftfreq(h)[:, None] * h, np.fft.rfftfreq(w)[None] * w
    k = np.sqrt((ky * w / h) ** 2 + kx ** 2)
    k[0, 0] = 1
    f *= (k / cut + 1) ** (-beta)
    f[0, 0] = 0
    n = np.fft.irfft2(f, (h, w))
    n = (n - n.mean()) / (n.std() * 2.6)
    return np.clip(n * 0.5 + 0.5, 0, 1).astype(np.float32)


def save(a, path, q=None):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
    im.save(path, **({'quality': q} if q else {}))
    return path


def mix(a, b, t):
    return a + (b - a) * t


# ---------------------------------------------------------------- 庭の床（大きなチェス盤）
BOARD = dict(x0=-4.4, y0=-2.2, s=0.85)
GARDEN = dict(x0=-8.0, x1=8.0, y0=-5.0, y1=8.0)
SOLFA = ['DO', 'RE', 'MI', 'FA', 'SOL', 'LA', 'SI', 'DO']


def garden_floor(ppm=128):
    W, H = int((GARDEN['x1'] - GARDEN['x0']) * ppm), int((GARDEN['y1'] - GARDEN['y0']) * ppm)
    X = GARDEN['x0'] + (np.arange(W) + 0.5) / ppm
    Y = GARDEN['y1'] - (np.arange(H) + 0.5) / ppm  # 画像の上が北
    X, Y = np.meshgrid(X.astype(np.float32), Y.astype(np.float32))
    n1, n2, n3 = fbm(H, W, 1.7, 1, 3), fbm(H, W, 1.25, 2, 8), fbm(H, W, 0.75, 3, 40)
    vein = 1 - np.abs(fbm(H, W, 1.8, 4, 3) * 2 - 1)
    vein = np.clip((vein - 0.90) / 0.10, 0, 1) ** 2
    s = BOARD['s']
    fx, fy = (X - BOARD['x0']) / s, (Y - BOARD['y0']) / s
    ix, iy = np.floor(fx).astype(int), np.floor(fy).astype(int)
    on = (ix >= 0) & (ix < 8) & (iy >= 0) & (iy < 8)
    dark = ((ix + iy) % 2 == 0)
    h = np.abs(np.sin(ix * 127.1 + iy * 311.7) * 43758.5453) % 1.0
    h2 = np.abs(np.sin(ix * 269.5 + iy * 183.3) * 24634.6345) % 1.0
    # まわりの石: ベージュの大判に、ところどころ濃い差し石
    a, b = hexc('#DCC7A4'), hexc('#CDB48E')
    base = mix(a, b, (0.25 + 0.75 * h)[..., None] * 0.75)
    pinkish = hexc('#D9B596')
    base = mix(base, pinkish, ((h2 > 0.70) * 0.65)[..., None])
    inset = (((ix * 2 + iy) % 5 == 0) & (h2 < 0.55))
    slate_a, slate_b = hexc('#57515A'), hexc('#3F3C46')
    base = np.where(inset[..., None], mix(hexc('#8B7A6C'), hexc('#7A6A60'), h[..., None]), base)
    # 盤
    cream = mix(hexc('#F0E3C9'), hexc('#E6D3B0'), h[..., None])
    slate = mix(slate_a, slate_b, h[..., None])
    base = np.where(on[..., None], np.where(dark[..., None], slate, cream), base)
    base *= (0.90 + 0.20 * n1)[..., None]
    base *= (0.95 + 0.10 * n2)[..., None]
    base *= (0.965 + 0.07 * n3)[..., None]
    base = mix(base, hexc('#FFF6E4'), (vein * np.where(on & dark, 0.30, 0.16))[..., None])
    # 目地と角の欠け
    ex = np.minimum(fx - np.floor(fx), np.ceil(fx) - fx) * s
    ey = np.minimum(fy - np.floor(fy), np.ceil(fy) - fy) * s
    e = np.minimum(ex, ey) + (n2 - 0.5) * 0.010
    corner = np.maximum(0, 0.035 - (ex + ey)) * 2.0
    g = np.clip((0.011 + corner - e) / 0.006, 0, 1)
    soft = np.clip((0.045 - e) / 0.045, 0, 1) ** 2
    base *= (1 - 0.20 * soft)[..., None]
    grout = hexc('#8E775C') * (0.85 + 0.3 * n2)[..., None]
    base = mix(base, grout, (g * 0.88)[..., None])
    # 大判の中の細い割れ目地（外側だけ）
    m = np.minimum(np.abs(fx - np.floor(fx) - 0.5), np.abs(fy - np.floor(fy) - 0.5)) * s
    fine = np.clip((0.005 - m) / 0.004, 0, 1) * (~on) * (~inset)
    base = mix(base, grout, (fine * 0.42)[..., None])
    # 盤のふち
    bw = 0.30
    ox = np.maximum(BOARD['x0'] - X, X - (BOARD['x0'] + 8 * s))
    oy = np.maximum(BOARD['y0'] - Y, Y - (BOARD['y0'] + 8 * s))
    o = np.maximum(ox, oy)
    band = (o > 0) & (o < bw)
    bc = mix(hexc('#7E4A34'), hexc('#6A3A2A'), n1[..., None]) * (0.92 + 0.16 * n3)[..., None]
    base = np.where(band[..., None], bc, base)
    for c, w, col in ((0.012, 0.012, '#D9B25A'), (bw - 0.012, 0.012, '#D9B25A')):
        line = np.clip((w - np.abs(o - c)) / 0.006, 0, 1)
        base = mix(base, hexc(col) * (0.85 + 0.25 * n3)[..., None], line[..., None])
    im = Image.fromarray((np.clip(base, 0, 1) * 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    f = font('serif', int(0.24 * ppm))
    f2 = font('serif', int(0.17 * ppm))

    def put(t, x, y, fo, rot=0):
        px, py = (x - GARDEN['x0']) * ppm, (GARDEN['y1'] - y) * ppm
        if rot:
            q = Image.new('L', (ppm, ppm), 0)
            ImageDraw.Draw(q).text((ppm / 2, ppm / 2), t, font=fo, fill=255, anchor='mm')
            q = q.rotate(rot, Image.BICUBIC)
            im.paste(Image.new('RGB', q.size, (236, 200, 116)), (int(px - ppm / 2), int(py - ppm / 2)), q)
        else:
            d.text((px, py), t, font=fo, fill=(236, 200, 116), anchor='mm')
    for i in range(8):
        c = (i + 0.5) * s
        put('abcdefgh'[i].upper(), BOARD['x0'] + c, BOARD['y0'] - bw / 2, f)
        put('abcdefgh'[i].upper(), BOARD['x0'] + c, BOARD['y0'] + 8 * s + bw / 2, f)
        put(str(i + 1), BOARD['x0'] - bw / 2, BOARD['y0'] + c, f)
        put(SOLFA[i], BOARD['x0'] + 8 * s + bw / 2, BOARD['y0'] + c, f2, 90)
    im = im.filter(ImageFilter.UnsharpMask(1.2, 60, 0))
    im.save(os.path.join(TEX, 'rome_floor.jpg'), quality=86, subsampling=1)
    # つや（石の磨き具合）: 盤は強く、目地はゼロ
    gl = np.where(on, np.where(dark, 0.95, 0.75), 0.55) * (1 - g) * (0.72 + 0.5 * n1) * (0.86 + 0.28 * n3) * (1 - 0.5 * band)
    Image.fromarray((np.clip(gl, 0, 1) * 255).astype(np.uint8)).resize((W // 2, H // 2), Image.LANCZOS).save(os.path.join(TEX, 'rome_floor_gloss.jpg'), quality=80)
    return W, H


def cobble(size=1024, n=13):
    """サンピエトリーニ（ローマの石畳）。継ぎ目なくくり返す。1枚=2.6m"""
    X, Y = np.meshgrid((np.arange(size) + 0.5) / size * n, (np.arange(size) + 0.5) / size * n)
    r = np.random.default_rng(5)
    jit = r.uniform(-0.17, 0.17, (n, n, 2))
    best = np.full((size, size), 9.0); sec = best.copy(); idx = np.zeros((size, size), int)
    ci, cj = np.floor(X).astype(int), np.floor(Y).astype(int)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            i, j = ci + di, cj + dj
            ii, jj = i % n, j % n
            cx = i + 0.5 + jit[jj, ii, 0]
            cy = j + 0.5 + jit[jj, ii, 1]
            dd = np.maximum(np.abs(X - cx), np.abs(Y - cy)) * 0.72 + 0.28 * np.hypot(X - cx, Y - cy)
            up = dd < best
            sec = np.where(up, best, np.minimum(sec, dd))
            idx = np.where(up, jj * n + ii, idx)
            best = np.where(up, dd, best)
    edge = sec - best
    h = r.uniform(0, 1, n * n)[idx]
    h2 = r.uniform(0, 1, n * n)[idx]
    c = mix(hexc('#8D8078'), hexc('#6E6664'), h[..., None])
    c = mix(c, hexc('#A08B76'), ((h2 > 0.72) * 0.7)[..., None])
    n1, n2 = fbm(size, size, 1.2, 7, 12), fbm(size, size, 0.7, 8, 50)
    dome = np.clip(edge / 0.42, 0, 1) ** 0.6
    c = c * (0.70 + 0.42 * dome)[..., None] * (0.88 + 0.24 * n1)[..., None] * (0.92 + 0.16 * n2)[..., None]
    gap = np.clip((0.085 - edge) / 0.05, 0, 1)
    c = mix(c, hexc('#57493C') * (0.8 + 0.4 * n1)[..., None], gap[..., None] * 0.9)
    save(c, os.path.join(TEX, 'cobble.jpg'), 84)


def travertine(size=1024):
    """トラバーチンの石だたみ。段ごとに幅のちがう石をずらして並べる。1枚=3.2m"""
    m = 3.2
    Y, X = np.meshgrid((np.arange(size) + .5) / size * m, (np.arange(size) + .5) / size * m, indexing='ij')
    rows = [(0.0, (1.28, .96, .96)), (.43, (.80, 1.28, 1.12)), (.15, (1.12, .96, 1.12)), (.70, (.96, 1.44, .80)), (.32, (1.28, .80, 1.12))]
    rh = m / len(rows)
    r = np.random.default_rng(12)
    jr = np.minimum((Y / rh).astype(int), len(rows) - 1)
    ex = np.zeros_like(X); idx = np.zeros(X.shape, int)
    k = 0
    for j, (off, ws) in enumerate(rows):
        q = (X - off) % m
        a = 0.0
        for w in ws:
            on = (jr == j) & (q >= a) & (q < a + w)
            ex[on] = np.minimum(q - a, a + w - q)[on]; idx[on] = k
            a += w; k += 1
    ey = np.minimum(Y - jr * rh, (jr + 1) * rh - Y)
    h, h2 = r.uniform(0, 1, k)[idx], r.uniform(0, 1, k)[idx]
    n1, n2, n3 = fbm(size, size, 1.6, 21, 3), fbm(size, size, 1.2, 22, 12), fbm(size, size, .7, 23, 60)
    c = mix(hexc('#EADCC0'), hexc('#D9C7A4'), h[..., None])
    c = mix(c, hexc('#D8BFA2'), ((h2 > .72) * .55)[..., None])
    c = mix(c, hexc('#CFC4B0'), ((h2 < .18) * .50)[..., None])
    # 横に流れる層と、小さな穴（トラバーチンらしさ）
    band = .5 + .5 * np.sin((Y * 34 + n1 * 5 + h * 9) * 1.0)
    c = c * (1 - .055 * band * (.4 + n2))[..., None]
    pit = fbm(size, size, .55, 25, 70)
    pit = np.maximum(pit, np.roll(pit, 2, 1)); pit = np.maximum(pit, np.roll(pit, 3, 1))
    pits = np.clip((pit - .84) / .05, 0, 1) * np.clip((n2 - .40) / .2, 0, 1)
    c = mix(c, hexc('#8E7A5E'), (pits * .55)[..., None])
    c = c * (.90 + .20 * n1)[..., None] * (.95 + .10 * n3)[..., None]
    e = np.minimum(ex, ey) + (n2 - .5) * .010
    soft = np.clip((.05 - e) / .05, 0, 1) ** 2
    c = c * (1 - .16 * soft)[..., None]
    c = mix(c, hexc('#7D6A52') * (.85 + .3 * n2)[..., None], (np.clip((.010 - e) / .006, 0, 1) * .9)[..., None])
    save(c, os.path.join(TEX, 'travertine.jpg'), 84)


def cotto(size=1024, cells=16):
    """素焼きのれんがの矢はず張り（城のテラス）。1枚=2.4m"""
    Y, X = np.meshgrid((np.arange(size) + .5) / size * cells, (np.arange(size) + .5) / size * cells, indexing='ij')
    i, j = np.floor(X).astype(int), np.floor(Y).astype(int)
    m = (i - j) % 4
    hor = m < 2
    bx = np.where(hor, i - m, i); by = np.where(hor, j, np.where(m == 2, j - 1, j))
    u, v = X - bx, Y - by                       # れんがの中の位置
    w, hh = np.where(hor, 2.0, 1.0), np.where(hor, 1.0, 2.0)
    r = np.random.default_rng(15)
    e = np.minimum(np.minimum(u, w - u), np.minimum(v, hh - v)) * 2.4 / cells
    tab = r.uniform(0, 1, (cells, cells, 3))
    q = tab[by % cells, bx % cells]
    n1, n2, n3 = fbm(size, size, 1.6, 31, 3), fbm(size, size, 1.2, 32, 14), fbm(size, size, .7, 33, 60)
    c = mix(hexc('#CB8C66'), hexc('#B06F4C'), q[..., 0:1])
    c = mix(c, hexc('#D9A680'), ((q[..., 1] > .78) * .7)[..., None])
    c = mix(c, hexc('#8F5840'), ((q[..., 1] < .14) * .7)[..., None])
    c = c * (.86 + .28 * n1)[..., None] * (.93 + .14 * n2)[..., None] * (.95 + .10 * n3)[..., None]
    wear = np.clip((n2 - .62) / .2, 0, 1) * np.clip((n1 - .45) / .2, 0, 1)
    c = mix(c, hexc('#D8BE9E'), (wear * .45)[..., None])
    e = e + (n2 - .5) * .006
    c = c * (1 - .20 * np.clip((.022 - e) / .022, 0, 1) ** 2)[..., None]
    c = mix(c, hexc('#9A8468') * (.8 + .4 * n2)[..., None], (np.clip((.0075 - e) / .004, 0, 1) * .9)[..., None])
    save(c, os.path.join(TEX, 'cotto.jpg'), 84)


def note(size=(512, 384)):
    """兄の書き置き。文字は読ませず、足あとの印と走り書きだけ（中身は会話の窓に出る）"""
    w, h = size
    n = fbm(h, w, 1.5, 41, 4)
    a = mix(hexc('#FBF2DC'), hexc('#EEDDBB'), n[..., None])
    im = Image.fromarray((a * 255).astype(np.uint8)).resize((w * 2, h * 2), Image.BICUBIC)
    d = ImageDraw.Draw(im)
    r = np.random.default_rng(3)
    for k, l in enumerate((.86, .70, .80, .42)):
        y = 130 + k * 92
        P = [(90 + i * 9, y + 13 * math.sin(i * 1.9 + k) * (.5 + .5 * r.uniform())) for i in range(int((w * 2 - 400) * l / 9))]
        d.line(P, fill=(74, 82, 118), width=9, joint='curve')
    cx, cy, s = w * 2 - 190, h * 2 - 200, 74
    for x, y, a_, b in ((0, .30, .62, .50), (-.72, -.34, .24, .32), (-.26, -.68, .25, .34), (.26, -.68, .25, .34), (.72, -.34, .24, .32)):
        d.ellipse((cx + (x - a_) * s, cy + (y - b) * s, cx + (x + a_) * s, cy + (y + b) * s), fill=(58, 70, 112))
    im = im.resize((w, h), Image.LANCZOS)
    im.save(os.path.join(DIR, 'note.png'))


def grass(size=512):
    n1, n2, n3 = fbm(size, size, 1.4, 11, 4), fbm(size, size, 0.9, 12, 30), fbm(size, size, 0.35, 13, 60)
    c = mix(hexc('#5F8138'), hexc('#8CA64A'), n1[..., None])
    c *= (0.72 + 0.56 * n3)[..., None] * (0.88 + 0.24 * n2)[..., None]
    im = Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    r = np.random.default_rng(3)
    for _ in range(2600):
        x, y = r.uniform(0, size, 2)
        a = r.normal(-math.pi / 2, 0.5)
        l = r.uniform(5, 13)
        k = r.uniform(0.7, 1.25)
        col = tuple(int(min(255, v * 255 * k)) for v in mix(hexc('#67893A'), hexc('#A9BF5C'), r.uniform()))
        for ox in (-size, 0, size):
            for oy in (-size, 0, size):
                if -20 < x + ox < size + 20 and -20 < y + oy < size + 20:
                    d.line((x + ox, y + oy, x + ox + math.cos(a) * l, y + oy + math.sin(a) * l), fill=col, width=1)
    im.save(os.path.join(TEX, 'grass.jpg'), quality=82)


# ---------------------------------------------------------------- 看板・窓
def glass(i):
    w, h = 160, 256
    y = np.linspace(0, 1, h)[:, None]
    x = np.linspace(0, 1, w)[None]
    top, bot = hexc('#A9C3D6'), hexc('#3E4656')
    c = mix(top, bot, np.clip(y * 1.5 - 0.1 + 0.25 * x, 0, 1)[..., None])
    c = mix(c, hexc('#F2D9AE'), np.clip(1 - np.abs(y - 0.30 - 0.3 * x) * 9, 0, 1)[..., None] * 0.35)
    cur = hexc(['#EFE3CD', '#E9D7C2', '#DDE3E0'][i % 3])
    for sd in (0, 1):
        xx = x if sd == 0 else 1 - x
        edge = 0.34 - 0.16 * np.clip((y - 0.5) * 2, 0, 1) ** 0.6 + 0.02 * np.sin(y * 9)
        m = np.clip((edge - xx) * 40, 0, 1) * (np.ones_like(y))
        fold = 0.80 + 0.20 * np.sin(xx * 70 + y * 3)
        c = mix(c, cur * fold[..., None] * 0.92, m[..., None] * 0.88)
    save(c, os.path.join(DIR, f'glass{i}.png'))


def pawn_icon(d, cx, base, h, fill):
    d.ellipse((cx - .17 * h, base - h, cx + .17 * h, base - .66 * h), fill=fill)
    d.polygon([(cx - .08 * h, base - .70 * h), (cx + .08 * h, base - .70 * h), (cx + .17 * h, base - .16 * h), (cx - .17 * h, base - .16 * h)], fill=fill)
    d.rounded_rectangle((cx - .19 * h, base - .66 * h, cx + .19 * h, base - .58 * h), .03 * h, fill=fill)
    d.rounded_rectangle((cx - .28 * h, base - .16 * h, cx + .28 * h, base), .05 * h, fill=fill)


def signs():
    # 店の看板「歩兵のバール」
    im = Image.new('RGB', (1024, 176), (33, 74, 58)); d = ImageDraw.Draw(im)
    d.rectangle((10, 10, 1013, 165), outline=(226, 188, 104), width=5)
    d.text((512, 90), 'BAR DEL PEDONE', font=font('deco', 86), fill=(244, 226, 178), anchor='mm')
    for x in (74, 950):
        pawn_icon(d, x, 142, 106, (244, 226, 178))
    im.save(os.path.join(DIR, 'bar.png'))
    # 黒板
    im = Image.new('RGB', (320, 440), (44, 58, 52)); d = ImageDraw.Draw(im)
    d.text((160, 52), 'OGGI', font=font('chalk', 70), fill=(250, 236, 190), anchor='mm')
    d.line((60, 92, 262, 88), fill=(240, 230, 210), width=4)
    for i, (t, c) in enumerate((('maritozzo', (255, 246, 232)), ('supplì', (255, 214, 160)), ('arance!', (255, 178, 92)))):
        d.text((160, 146 + i * 66), t, font=font('chalk', 56), fill=c, anchor='mm')
    d.ellipse((122, 336, 198, 412), outline=(255, 250, 240), width=5)
    d.regular_polygon((160, 374, 15), 5, fill=(255, 250, 240))
    for k in range(5):
        a = -math.pi / 2 + k * 2 * math.pi / 5
        d.line((160 + 15 * math.cos(a), 374 + 15 * math.sin(a), 160 + 36 * math.cos(a), 374 + 36 * math.sin(a)), fill=(255, 250, 240), width=4)
    im = im.filter(ImageFilter.GaussianBlur(0.8))
    im.save(os.path.join(DIR, 'menu.png'))
    # 駅への道しるべ
    im = Image.new('RGB', (640, 150), (120, 62, 40)); d = ImageDraw.Draw(im)
    d.rectangle((8, 8, 631, 141), outline=(250, 236, 208), width=5)
    d.text((280, 76), 'STAZIONE', font=font('serif', 82), fill=(252, 242, 220), anchor='mm')
    d.polygon([(530, 58), (570, 58), (570, 36), (614, 75), (570, 114), (570, 92), (530, 92)], fill=(252, 242, 220))
    im.save(os.path.join(DIR, 'stazione.png'))
    # 大理石の通り名
    for k, (a, b, c) in enumerate((('VICOLO', 'DEL CAVALLO', 'R. VIII'), ('PIAZZETTA', 'DEGLI SCACCHI', 'R. VIII'))):
        n = fbm(230, 400, 1.4, 20 + k, 4)
        base = mix(hexc('#F3EDE2'), hexc('#DDD4C6'), n[..., None])
        im = Image.fromarray((base * 255).astype(np.uint8)); d = ImageDraw.Draw(im)
        d.rectangle((8, 8, 391, 221), outline=(120, 110, 100), width=2)
        d.text((372, 32), c, font=font('serif', 24), fill=(70, 62, 58), anchor='rm')
        d.text((200, 92), a, font=font('serif', 54), fill=(48, 42, 42), anchor='mm')
        d.text((200, 160), b, font=font('serif', 50), fill=(48, 42, 42), anchor='mm')
        im.save(os.path.join(DIR, f'via{k}.png'))
    # 貼り紙
    for k, (bg, fg) in enumerate((((236, 222, 190), (184, 52, 44)), ((44, 96, 76), (250, 240, 214)), ((240, 196, 92), (54, 62, 110)))):
        im = Image.new('RGB', (256, 352), bg); d = ImageDraw.Draw(im)
        d.text((128, 48), 'STASERA', font=font('deco', 50), fill=fg, anchor='mm')
        d.text((128, 92), 'IN PIAZZA', font=font('serif', 34), fill=fg, anchor='mm')
        d.ellipse((58, 122, 198, 262), fill=(252, 250, 244), outline=(40, 40, 46), width=5)
        d.regular_polygon((128, 192, 27), 5, fill=(40, 40, 46))
        for q in range(5):
            a = -math.pi / 2 + q * 2 * math.pi / 5
            d.line((128 + 27 * math.cos(a), 192 + 27 * math.sin(a), 128 + 56 * math.cos(a), 192 + 56 * math.sin(a)), fill=(40, 40, 46), width=5)
            d.regular_polygon((128 + 62 * math.cos(a), 192 + 62 * math.sin(a), 13), 5, rotation=math.degrees(a), fill=(40, 40, 46))
        d.text((128, 304), 'ore 20.45', font=font('chalk', 56), fill=fg, anchor='mm')
        im = im.rotate((-1.5, 1, -1)[k], fillcolor=bg)
        im.save(os.path.join(DIR, f'poster{k}.png'))
    # 日よけ
    im = Image.new('RGB', (512, 64)); d = ImageDraw.Draw(im)
    for i in range(16):
        d.rectangle((i * 32, 0, i * 32 + 31, 63), fill=(246, 238, 218) if i % 2 else (52, 112, 84))
    im.save(os.path.join(DIR, 'awning.png'))
    # 石のテーブルの盤
    im = Image.new('RGB', (512, 512), (214, 196, 168)); d = ImageDraw.Draw(im)
    d.rectangle((40, 40, 471, 471), fill=(110, 74, 54))
    q = 408 / 8
    for r in range(8):
        for c in range(8):
            d.rectangle((52 + c * q, 52 + r * q, 52 + (c + 1) * q, 52 + (r + 1) * q), fill=(238, 224, 194) if (r + c) % 2 == 0 else (112, 78, 62))
    im.save(os.path.join(DIR, 'table.png'))


def cache():
    """.cache/paint の絵だけを描く（ゲームに入る床の絵には触らない）"""
    note(); signs()
    for i in range(3):
        glass(i)


if __name__ == '__main__':
    os.makedirs(TEX, exist_ok=True)
    import sys
    if len(sys.argv) > 1:  # python paint.py travertine cotto … のように、描き直すものだけを選べる
        for f in sys.argv[1:]:
            globals()[f]()
        sys.exit()
    travertine(); cotto(); note()
    print(garden_floor())
    cobble(); grass(); signs()
    for i in range(3):
        glass(i)
    for f in sorted(os.listdir(TEX)):
        print(f, os.path.getsize(os.path.join(TEX, f)) // 1024, 'KB')
