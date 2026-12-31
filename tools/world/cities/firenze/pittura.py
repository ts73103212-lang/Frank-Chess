"""絵の回廊の絵（このゲームだけの絵）。川の夜（青）、麦の丘（金）、ばらの庭（ばら色）と、アーレの描きかけ。
横長の1枚を描き、まん中を額ぶちの絵に、全体を「絵の中の景色」に使う（public/assets/textures/firenze_quadro<n>.webp）。
    CITY=firenze python cities/firenze/pittura.py"""
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
from paint import TEX, fbm, hexc, mix  # noqa: E402
import plan  # noqa: E402

PAINT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../.cache/paint')
W, H = 2048, 768
CX = W // 2


class Quadro:
    """下絵（色と、筆の向き）を作り、その上を筆あとでうめる"""

    def __init__(self, seed, w=W, h=H):
        self.w, self.h = w, h
        self.r = np.random.default_rng(seed)
        self.Y, self.X = np.mgrid[0:h, 0:w].astype(float)
        self.c = np.zeros((h, w, 3)); self.a = np.zeros((h, w)); self.s = np.ones((h, w))     # 色、向き、筆の大きさ
        self.n = [fbm(h, w, 1.8, seed + k, 3) for k in range(3)]

    def lay(self, m, col, ang=0.0, size=1.0):
        m = np.clip(m, 0, 1)[..., None] if m.ndim == 2 else m
        self.c = self.c * (1 - m) + (hexc(col) if isinstance(col, str) else col) * m
        on = m[..., 0] > .5
        self.a[on] = (ang if np.ndim(ang) == 0 else ang[on]); self.s[on] = size

    def grad(self, stops, y0, y1):
        t = np.clip((self.Y - y0) / (y1 - y0), 0, 1)
        q = np.array([hexc(c) for _, c in stops]); k = [p for p, _ in stops]
        return np.stack([np.interp(t, k, q[:, i]) for i in range(3)], -1)

    def ridge(self, base, amp, wave, seed):
        """丘のりんかく（下が 1）"""
        x = self.X / self.w * 2 * math.pi
        q = np.random.default_rng(seed)
        y = base - amp * sum(math.pow(.6, k) * np.sin(x * wave * (k + 1) * .8 + q.uniform(0, 6)) for k in range(4)) / 2
        return y

    def below(self, y, soft=1.5):
        return np.clip((self.Y - y) / soft, 0, 1)

    def blob(self, cx, cy, rx, ry):
        return np.clip((1 - ((self.X - cx) / rx) ** 2 - ((self.Y - cy) / ry) ** 2) * 4, 0, 1)

    def spot(self, cx, cy, rx, ry, col, ang=0.0, size=1.0):
        """blob を、まわりの四角の中だけで塗る（速い）"""
        x0, x1, y0, y1 = max(0, int(cx - rx)), min(self.w, int(cx + rx) + 2), max(0, int(cy - ry)), min(self.h, int(cy + ry) + 2)
        if x1 <= x0 or y1 <= y0:
            return
        s = np.s_[y0:y1, x0:x1]
        m = np.clip((1 - ((self.X[s] - cx) / rx) ** 2 - ((self.Y[s] - cy) / ry) ** 2) * 4, 0, 1)[..., None]
        self.c[s] = self.c[s] * (1 - m) + (hexc(col) if isinstance(col, str) else col) * m
        on = m[..., 0] > .5
        self.a[s][on] = ang if np.ndim(ang) == 0 else ang[s][on]; self.s[s][on] = size

    def paint(self, dens=1.0, jit=.055):
        """大きい筆から小さい筆へ、3回"""
        img = Image.fromarray(np.clip(self.c * 255 if self.c.max() <= 1.01 else self.c, 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(img)
        C = np.asarray(img).astype(float)
        for L, B, n in ((44, 15, 5200), (28, 9, 13000), (15, 5, 24000)):
            n = int(n * dens * self.w * self.h / (W * H))
            xs, ys = self.r.integers(0, self.w, n), self.r.integers(0, self.h, n)
            for x, y in zip(xs, ys):
                k = self.s[y, x]
                a = self.a[y, x] + self.r.normal(0, .22)
                l, b = L * k * self.r.uniform(.6, 1.2) / 2, B * k * self.r.uniform(.7, 1.1) / 2
                c = np.clip(C[y, x] * (1 + self.r.normal(0, jit)) + self.r.normal(0, 255 * jit * .35, 3), 0, 255)
                ca, sa = math.cos(a), math.sin(a)
                P = [(x + ca * u * l - sa * v * b, y + sa * u * l + ca * v * b) for u, v in ((-1, 0), (-.72, -.9), (.6, -1), (1, .1), (.7, .9), (-.7, 1))]
                d.polygon(P, fill=tuple(int(q) for q in c))
        a = np.asarray(img).astype(float)
        g = self.r.normal(0, 1, (self.h, self.w))
        g = (g + np.roll(g, 1, 0) + np.roll(g, 1, 1)) / 1.7
        return Image.fromarray(np.clip(a + g[..., None] * 2.4, 0, 255).astype(np.uint8))


def cipresso(q, x, y, h, col, lit):
    w = h * .13
    for k in range(9):
        t = k / 8
        r = w * np.interp(t, [0, .2, .6, 1], [.7, 1, .7, .12])
        q.spot(x, y - h * t * .94, r, h * .11, col, math.pi / 2, .7)
        q.spot(x + r * .45, y - h * t * .94, r * .38, h * .085, lit, math.pi / 2, .6)


def casa(q, x, y, w, h, wall, roof, win):
    X, Y = q.X, q.Y
    q.lay(((abs(X - x) < w / 2) & (Y < y) & (Y > y - h)).astype(float), wall, 0, .5)
    q.lay(((abs(X - x) < w * .60 * (1 - np.clip((y - h - Y) / (h * .45), 0, 1))) & (Y <= y - h) & (Y > y - h * 1.45)).astype(float), roof, 0, .5)
    for dx in (-.25, .1):
        q.lay(((abs(X - x - dx * w) < w * .07) & (abs(Y - y + h * .55) < h * .16)).astype(float), win, math.pi / 2, .3)


def fiume_di_notte():
    """1 青: 月のかかる川の夜。舟と、むこうの橋の灯り"""
    q = Quadro(11)
    hor = 400
    cx, cy = CX + 150, 170
    d = np.hypot(q.X - cx, q.Y - cy)
    sky = q.grad(((0, '#16306E'), (.5, '#2A5BA6'), (.85, '#5C93C9'), (1, '#9CC3DC')), 0, hor)
    sky = sky + (np.exp(-d / 110) * .75)[..., None] * (hexc('#F4EDB8') - sky)
    q.c = sky; q.a = np.arctan2(q.Y - cy, q.X - cx) + math.pi / 2 + (q.n[0] - .5) * 1.2
    q.lay(np.clip((q.n[1] - .56) * 5, 0, .75) * (q.Y < hor - 40), '#86AFD6', .12, 1.1)
    q.spot(cx, cy, 46, 46, '#FFF6CC', q.a, .6)
    for i in range(46):
        x, y = q.r.uniform(0, W), q.r.uniform(20, 300)
        if math.hypot(x - cx, y - cy) > 120:
            q.spot(x, y, *(q.r.uniform(4, 8),) * 2, '#F7F0C2', 0, .35)
    q.lay(q.below(q.ridge(hor - 70, 34, 3, 2)), '#3C62A0', 0, .8)
    q.lay(q.below(q.ridge(hor - 34, 22, 5, 3)), '#264680', 0, .7)
    for i in range(26):
        x = i * 82 + q.r.uniform(-18, 18)
        if abs(x - CX) > 250:
            casa(q, x, hor + 4, q.r.uniform(40, 66), q.r.uniform(30, 64), '#2C4579', '#1F3163', '#FFD66E')
    w = q.grad(((0, '#5E94C6'), (.25, '#2F64A8'), (1, '#142C66')), hor, H)
    q.lay(q.below(np.full_like(q.X, hor)), w, 0, 1.0)
    q.lay((q.Y > hor) * np.clip(np.sin(q.Y * .16 + q.n[0] * 9) * 1.6 - .5, 0, .5), '#7DB0D8', 0, 1.0)
    q.lay((q.Y > hor + 4) * np.exp(-(((q.X - cx) / (22 + np.maximum(q.Y - hor, 0) * .20)) ** 2)) * (.55 + .45 * np.sin(q.Y * .22)), '#FFF2B8', 0, .9)
    # 橋
    y0 = hor + 26
    for k in range(-3, 3):
        x = CX - 10 + k * 116
        q.lay(((abs(q.X - x - 58) < 58) & (q.Y < y0) & (q.Y > hor - 26 + ((q.X - CX) / 420) ** 2 * 22) & (((q.X - x - 58) / 42) ** 2 + ((q.Y - y0) / 38) ** 2 > 1)).astype(float), '#6B7FA8', 0, .45)
        q.spot(x, hor - 40, 8, 9, '#FFDC7A', 0, .4)
        q.lay((q.Y > y0) * (q.Y < y0 + 90) * np.exp(-((q.X - x) / 9) ** 2), '#F4C466', 0, .5)
    for x, y, s in ((CX - 330, 560, 1.2), (CX + 420, 620, 1.5), (CX - 720, 640, 1.5), (CX + 860, 540, 1.1)):
        q.lay(((abs(q.X - x) < 90 * s) & (q.Y > y - 14 * s + ((q.X - x) / (90 * s)) ** 2 * -16 * s) & (q.Y < y + 22 * s - ((q.X - x) / (90 * s)) ** 2 * 26 * s)).astype(float), '#1A2B57', 0, .5)
        q.spot(x + 40 * s, y - 32 * s, 9 * s, 11 * s, '#FFE08A', 0, .4)
    return q.paint()


def colline_di_grano():
    """2 金: 麦の丘と糸杉。遠くの農家"""
    q = Quadro(22)
    hor = 330
    q.c = q.grad(((0, '#7FB4D2'), (.45, '#C9DCC8'), (.8, '#F7E2A2'), (1, '#FCEBB6')), 0, hor); q.a = .08 + (q.n[0] - .5) * .9
    q.spot(CX - 190, 120, 50, 50, '#FFF7D2', 0, .6)
    q.lay(np.clip((q.n[1] - .52) * 5, 0, .85) * (q.Y < 240), '#FBF0D0', .05, 1.2)
    for k, (b, am, wv, c, l) in enumerate(((hor - 30, 40, 2.5, '#A9B58A', '#C3C795'), (hor + 20, 46, 2, '#C9B25C', '#E3CB72'), (hor + 90, 54, 1.6, '#D9A93C', '#F2CB5C'), (hor + 190, 60, 1.3, '#E2AE37', '#FAD766'))):
        y = q.ridge(b, am, wv, 40 + k)
        sl = np.gradient(y, axis=1)
        q.lay(q.below(y), c, np.arctan(sl) + .0, 1.0 + .1 * k)
        q.lay(q.below(y) * np.clip(np.sin((q.Y - y) * (.16 - .02 * k) + q.X * .008 + q.n[2] * 5) * 1.4 - .1, 0, .8), l, np.arctan(sl), .9 + .1 * k)
        if k == 1:
            casa(q, CX + 190, y[0, CX + 190] + 20, 84, 50, '#F6E3B4', '#C96F42', '#7A5A44'); casa(q, CX - 640, y[0, CX - 640] + 20, 70, 44, '#F6E3B4', '#C96F42', '#7A5A44')
            for x, h in ((CX + 120, 104), (CX + 262, 118), (CX + 292, 92), (CX - 580, 110), (CX - 712, 96), (CX + 760, 100), (CX + 792, 116)):
                cipresso(q, x, y[0, x] + 24, h, '#4C6A3C', '#7F9A4A')
        if k == 2:
            for x, h in ((CX - 330, 190), (CX - 286, 150), (CX + 560, 180), (CX - 900, 170), (CX + 940, 180)):
                cipresso(q, x, y[0, x] + 34, h, '#3E5C36', '#7C9446')
    t = np.clip((q.Y - 560) / 208, 0, 1)
    q.lay((q.Y > 560) * (np.sin(q.X * .11 + q.n[0] * 14) > .2) * t * .8, '#FBE08A', math.pi / 2 + .15, 1.1)
    for i in range(130):
        x, y = q.r.uniform(0, W), q.r.uniform(590, H)
        q.spot(x, y, 7, 6, '#D9482E' if i % 3 else '#F7F0E0', 0, .35)
    return q.paint()


def giardino_di_rose():
    """3 ばら色: 朝やけの、ばらの庭。白い東屋と小道"""
    q = Quadro(33)
    hor = 360
    q.c = q.grad(((0, '#B08CC4'), (.4, '#E9A2B4'), (.75, '#F9C6B0'), (1, '#FDE3C4')), 0, hor); q.a = -.06 + (q.n[0] - .5) * 1.0
    q.lay(np.clip((q.n[1] - .52) * 5, 0, .8) * (q.Y < 280), '#FBD8D0', .04, 1.2)
    q.lay(q.below(q.ridge(hor - 44, 36, 2.4, 5)), '#B58BB0', 0, .8); q.lay(q.below(q.ridge(hor - 6, 26, 3, 6)), '#8E86A0', 0, .8)
    q.lay(q.below(q.ridge(hor + 26, 14, 4, 7)), '#7F9A72', 0, .9)
    for x in range(20, W, 128):
        if abs(x - CX) > 170:
            cipresso(q, x + int(q.r.uniform(-20, 20)), hor + 44, q.r.uniform(100, 170), '#5B6E63', '#90967C')
    q.lay(q.below(np.full_like(q.X, hor + 40)), '#93A874', 0, 1.0)
    pt = np.clip((q.Y - hor - 40) / (H - hor - 40), 0, 1)
    q.lay((q.Y > hor + 40) * (abs(q.X - CX) < 34 + pt * 330), '#F3D3BE', 0, 1.0)
    q.lay((q.Y > hor + 40) * (abs(q.X - CX) < 34 + pt * 330) * np.clip((q.n[2] - .5) * 5, 0, .7), '#E3AFA6', 0, 1.0)
    # 東屋
    x, y = CX, hor + 56
    for dx in (-84, -30, 30, 84):
        q.lay(((abs(q.X - x - dx) < 6.5) & (q.Y < y) & (q.Y > y - 128)).astype(float), '#FFF4E6', math.pi / 2, .35)
    q.lay(((abs(q.X - x) < 100) & (abs(q.Y - y + 134) < 9)).astype(float), '#FDEBDC', 0, .4); q.lay(((abs(q.X - x) < 108) & (abs(q.Y - y - 3) < 7)).astype(float), '#EED6C8', 0, .4)
    q.lay(q.blob(x, y - 142, 92, 62) * (q.Y < y - 142), '#EFB4B4', 0, .5); q.lay(q.blob(x - 26, y - 158, 34, 34) * (q.Y < y - 146), '#FBD6CC', 0, .4)
    # ばらのしげみ。手前ほど大きい
    for row in range(6):
        t = row / 5
        yy = hor + 66 + t ** 1.35 * 320
        e = 34 + (yy - hor - 40) / (H - hor - 40) * 330 + 26 + 46 * t
        s = 26 + 74 * t
        for sg in (-1, 1):
            x = CX + sg * (e + s * .3)
            while 0 - s < x < W + s:
                q.spot(x, yy, s, s * .72, '#5F8558', 0, .8); q.spot(x - s * .2, yy - s * .24, s * .62, s * .36, '#88A867', 0, .7)
                for _ in range(int(9 + 9 * t)):
                    a, k = q.r.uniform(0, 6.28), math.sqrt(q.r.uniform(0, .8))
                    f = 4.5 + 11 * t
                    bx, by = x + math.cos(a) * k * s, yy + math.sin(a) * k * s * .66
                    c = ('#F06A8A', '#FFB3C0', '#FBE9E4', '#D9486E')[int(q.r.integers(4))]
                    q.spot(bx, by, f, f * .85, c, 0, .30 + .3 * t); q.spot(bx - f * .2, by - f * .2, f * .4, f * .34, '#FFF0EC', 0, .25)
                x += sg * s * 1.55
    return q.paint()


def tela():
    """アーレの描きかけ: 川と、大聖堂の丸屋根。下のほうは、まだ白い"""
    w, h = 720, 512
    q = Quadro(44, w, h)
    q.c = q.grad(((0, '#6FA6D6'), (.7, '#C5DDE4'), (1, '#F6E8CF')), 0, 300); q.a = (q.n[0] - .5) * 1.0
    q.lay(q.below(q.ridge(290, 22, 1.5, 3)), '#9FB4A6', 0, .8)
    x, y = 380, 300
    q.lay(((abs(q.X - x) < 78) & (q.Y > y - 70) & (q.Y < y + 40)).astype(float), '#F0E3CC', math.pi / 2, .5)
    dm = (((q.X - x) / 74) ** 2 + ((q.Y - y + 66) / 104) ** 2 < 1) & (q.Y < y - 62)
    q.lay(dm.astype(float), '#C9633C', math.pi / 2, .6); q.lay((dm & (q.X > x + 26)).astype(float), '#A84C30', math.pi / 2, .5)
    for k in (-.62, -.22, .22, .62):
        q.lay((dm & (abs(q.X - x - k * 74 * np.sqrt(np.clip(1 - ((q.Y - y + 66) / 104) ** 2, 0, 1))) < 3.2)).astype(float), '#FFF6E8', math.pi / 2, .3)
    q.lay(((abs(q.X - x) < 12) & (q.Y < y - 164) & (q.Y > y - 206)).astype(float), '#FFF6E8', math.pi / 2, .3)
    for i in range(11):
        casa(q, 20 + i * 68, 344 + (i % 3) * 5, 74, 40 + (i * 37 % 30), ('#F0D6A0', '#E8BE98', '#F5E7CB')[i % 3], '#C4734C', '#6E6A64')
    q.lay(q.below(np.full_like(q.X, 350.)), q.grad(((0, '#9DB596'), (1, '#6F9280')), 350, 470), 0, 1)
    a = np.asarray(q.paint(1.3)).astype(float)
    m = np.clip((q.Y - 400 - (q.n[1] - .5) * 120 + (q.X - 360) * .10) / 14, 0, 1)[..., None]           # 塗り残し
    return Image.fromarray((a * (1 - m) + np.array([250, 244, 232]) * m).astype(np.uint8))


def uno(i):
    if i:
        im = (fiume_di_notte, colline_di_grano, giardino_di_rose)[i - 1]()
        im.crop((CX - 512, 0, CX + 512, H)).resize((768, 576), Image.LANCZOS).save(os.path.join(PAINT, f'firenze_quadro{i}.png'))
        p = os.path.join(TEX, f'firenze_quadro{i}.webp')
        im.resize((1536, 576), Image.LANCZOS).save(p, quality=72, method=6); print(p, os.path.getsize(p))
    else:
        tela().save(os.path.join(PAINT, 'firenze_tela.png'))


def tutto():
    os.makedirs(PAINT, exist_ok=True)
    for i in range(4):
        uno(i)


if __name__ == '__main__':
    uno(int(sys.argv[1])) if len(sys.argv) > 1 else tutto()
