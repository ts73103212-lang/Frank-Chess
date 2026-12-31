"""トリノの看板と札の絵。字も絵も、このゲームだけの物。出力は .cache/paint/torino_*.png
    CITY=torino python cities/torino/pittura.py"""
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
from paint import DIR, fbm, font  # noqa: E402

S = 2


def tela(w, h, col):
    im = Image.new('RGB', (w * S, h * S), col)
    return im, ImageDraw.Draw(im)


def scritta(d, xy, t, f, size, col, anchor='mm', ombra=None):
    ft = font(f, size * S)
    if ombra:
        d.text((xy[0] * S + 2 * S, xy[1] * S + 2 * S), t, font=ft, fill=ombra, anchor=anchor)
    d.text((xy[0] * S, xy[1] * S), t, font=ft, fill=col, anchor=anchor)


def salva(im, nome):
    a = np.asarray(im.resize((im.width // S, im.height // S), Image.LANCZOS), np.float32) / 255
    a = a * (.94 + .10 * fbm(*a.shape[:2], 1.5, 9, 6, False))[..., None]
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(os.path.join(DIR, f'torino_{nome}.png'))


def pedone(d, x, y, s, col):
    p = lambda *q: [(int((x + a * s) * S), int((y + b * s) * S)) for a, b in q]  # noqa: E731
    d.ellipse(p((-.22, -1.0), (.22, -.56)), fill=col); d.rounded_rectangle(p((-.27, -.58), (.27, -.49)), 3, fill=col)
    d.polygon(p((-.13, -.50), (.13, -.50), (.24, -.12), (-.24, -.12)), fill=col); d.rounded_rectangle(p((-.36, -.14), (.36, 0)), 4, fill=col)


def fregio(d, w, h, col, m=8, k=2):
    d.rectangle([m * S, m * S, (w - m) * S, (h - m) * S], outline=col, width=k * S)
    for x in (m, w - m):
        for y in (m, h - m):
            d.ellipse([(x - 5) * S, (y - 5) * S, (x + 5) * S, (y + 5) * S], fill=col)


def tutto():
    oro = '#F0CB6A'
    im, d = tela(640, 96, '#2F2018'); fregio(d, 640, 96, oro); scritta(d, (320, 48), 'CAFFÈ DEL PEDONE', 'serif', 50, oro, ombra='#130b06')
    pedone(d, 48, 78, 56, oro); pedone(d, 592, 78, 56, oro); salva(im, 'caffe')
    im, d = tela(560, 96, '#4A2417'); fregio(d, 560, 96, '#F6DFA8'); scritta(d, (280, 48), 'CIOCCOLATO', 'deco', 56, '#F6DFA8', ombra='#241008'); salva(im, 'cioccolato')
    im, d = tela(360, 96, '#2F4A3E'); fregio(d, 360, 96, oro); scritta(d, (180, 48), 'GRISSINI', 'deco', 50, oro, ombra='#14221b'); salva(im, 'grissini')
    # 川辺の食堂の、黒板の札
    im, d = tela(256, 352, '#2E3A36'); d.rectangle([0, 0, 256 * S - 1, 352 * S - 1], outline='#8A5C36', width=12 * S)
    scritta(d, (128, 50), 'Oggi', 'chalk', 44, '#F4EBD8'); scritta(d, (128, 98), 'AGNOLOTTI', 'chalk', 40, '#F6D272')
    r = np.random.default_rng(3)
    d.ellipse([44 * S, 150 * S, 212 * S, 262 * S], outline='#F4EBD8', width=4 * S)
    for i in range(9):
        a, q = i * 2.4, 13 * math.sqrt(i + .4)
        x, y = 128 + math.cos(a) * q * 1.35, 206 + math.sin(a) * q * .85
        d.rounded_rectangle([(x - 13) * S, (y - 9) * S, (x + 13) * S, (y + 9) * S], 3 * S, fill='#F3D898', outline='#C99A4E', width=S)
        d.line([(x - 7) * S, y * S, (x + 7) * S, y * S], fill='#C99A4E', width=2 * S)
    for x in (100, 128, 156):
        d.line([((x + 5 * math.sin(t * 1.4)) * S, (142 - t * 5) * S) for t in range(6)], fill='#DDE4DC', width=3 * S)
    scritta(d, (128, 300), 'fatti a mano', 'chalk', 32, '#CFE0D2'); salva(im, 'agnolotti')
    # 路面電車の停留所
    im, d = tela(224, 224, '#F3E9CF'); d.rectangle([0, 0, 224 * S - 1, 224 * S - 1], outline='#2E5C48', width=12 * S)
    scritta(d, (112, 42), 'TRAM', 'deco', 46, '#2E5C48')
    d.rounded_rectangle([46 * S, 84 * S, 178 * S, 172 * S], 12 * S, fill='#2E6B50'); d.rectangle([46 * S, 122 * S, 178 * S, 134 * S], fill='#F0CB6A')
    for i in range(3):
        d.rounded_rectangle([(58 + i * 38) * S, 94 * S, (88 + i * 38) * S, 120 * S], 4 * S, fill='#DDF0F4')
    for x in (74, 150):
        d.ellipse([(x - 13) * S, 162 * S, (x + 13) * S, 188 * S], fill='#33302E')
    d.line([112 * S, 84 * S, 92 * S, 66 * S, 132 * S, 66 * S], fill='#33302E', width=4 * S)
    salva(im, 'tram')
    im, d = tela(420, 96, '#2E5C48'); fregio(d, 420, 96, '#F3E9CF'); scritta(d, (210, 48), 'TRATTORIA', 'serif', 46, '#F3E9CF', ombra='#15301f'); salva(im, 'trattoria')
    im, d = tela(520, 96, '#F3E9CF'); fregio(d, 520, 96, '#27506B'); scritta(d, (260, 48), 'STAZIONE', 'deco', 56, '#27506B'); salva(im, 'stazione')
    # 大会の日のはり紙
    im, d = tela(256, 352, '#27506B'); d.rectangle([10 * S, 10 * S, 246 * S, 342 * S], outline='#F3E9CF', width=4 * S)
    scritta(d, (128, 56), 'SEMIFINALE', 'serif', 36, '#F6D272')
    d.ellipse([64 * S, 104 * S, 192 * S, 232 * S], fill='#F7F1E4')
    for i in range(6):
        a = i * math.pi / 3 + .3; q = 0 if i == 5 else 42
        x, y = 128 + math.cos(a * 1.2) * q, 168 + math.sin(a * 1.2) * q
        d.regular_polygon((x * S, y * S, 14 * S), 5, rotation=i * 20, fill='#33302E')
    for i, c in enumerate(('#3E9457', '#FBF6EA', '#D3453B')):
        d.rectangle([(64 + i * 43) * S, 262 * S, (64 + (i + 1) * 43) * S, 300 * S], fill=c)
    scritta(d, (128, 322), 'oggi!', 'chalk', 30, '#F3E9CF'); salva(im, 'manifesto')


if __name__ == '__main__':
    tutto()
