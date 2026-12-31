"""ミラノの看板と札の絵。字も絵も、このゲームだけの物。出力は .cache/paint/milano_*.png
    CITY=milano python cities/milano/pittura.py"""
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw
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
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(os.path.join(DIR, f'milano_{nome}.png'))


def fregio(d, w, h, col, m=8, k=2):
    d.rectangle([m * S, m * S, (w - m) * S, (h - m) * S], outline=col, width=k * S)
    for x in (m, w - m):
        for y in (m, h - m):
            d.ellipse([(x - 5) * S, (y - 5) * S, (x + 5) * S, (y + 5) * S], fill=col)


def corona(d, x, y, s, col):
    """クイーンの冠"""
    d.polygon([((x + a * s) * S, (y + b * s) * S) for a, b in ((-.5, 0), (-.62, -.55), (-.30, -.26), (0, -.72), (.30, -.26), (.62, -.55), (.5, 0))], fill=col)
    for a, b in ((-.62, -.60), (0, -.78), (.62, -.60)):
        d.ellipse([(x + a * s - 3) * S, (y + b * s - 3) * S, (x + a * s + 3) * S, (y + b * s + 3) * S], fill=col)


def tutto():
    oro, nero = '#F0CB6A', '#1E1B22'
    for nome, testo, w, f, z in (('pasticceria', 'PASTICCERIA', 600, 'deco', 58), ('libri', 'LIBRI', 360, 'serif', 56), ('cappelli', 'CAPPELLI', 460, 'deco', 58), ('regina', 'CAFFÈ REGINA', 640, 'serif', 54)):
        im, d = tela(w, 96, nero); fregio(d, w, 96, oro); scritta(d, (w / 2, 48), testo, f, z, oro, ombra='#050406')
        if nome == 'regina':
            corona(d, 46, 66, 34, oro); corona(d, w - 46, 66, 34, oro)
        salva(im, nome)
    im, d = tela(420, 96, '#5C2430'); fregio(d, 420, 96, '#F6DFA8'); scritta(d, (210, 48), 'OSTERIA', 'serif', 52, '#F6DFA8', ombra='#2c0f16'); salva(im, 'osteria')
    im, d = tela(520, 96, '#24443C'); fregio(d, 520, 96, '#F3E9CF'); scritta(d, (260, 48), 'TRATTORIA', 'serif', 50, '#F3E9CF', ombra='#10231e'); salva(im, 'trattoria')
    im, d = tela(520, 96, '#EDE2C8'); fregio(d, 520, 96, '#7A2B34'); scritta(d, (260, 48), 'TEATRO', 'serif', 58, '#7A2B34'); salva(im, 'teatro')
    # 店の札「今夜は、早じまい」
    im, d = tela(256, 176, '#F3E9CF'); d.rectangle([0, 0, 256 * S - 1, 176 * S - 1], outline='#7A2B34', width=8 * S)
    scritta(d, (128, 58), '今夜は、', 'maru', 36, '#5A2028'); scritta(d, (128, 112), '早じまい', 'maru', 44, '#5A2028'); salva(im, 'chiuso')
    # 食堂の黒板
    im, d = tela(256, 352, '#2A2F35'); d.rectangle([0, 0, 256 * S - 1, 352 * S - 1], outline='#8A5C36', width=12 * S)
    scritta(d, (128, 50), 'Stasera', 'chalk', 44, '#F4EBD8')
    for i, t in enumerate(('RISOTTO', 'COTOLETTA', 'OSSOBUCO')):
        scritta(d, (128, 118 + i * 58), t, 'chalk', 40, ('#F6D272', '#F1B98A', '#F4EBD8')[i])
    scritta(d, (128, 306), 'e poi... silenzio!', 'chalk', 26, '#CFE0D2'); salva(im, 'menu')
    # 停留所
    im, d = tela(224, 224, '#F3E9CF'); d.rectangle([0, 0, 224 * S - 1, 224 * S - 1], outline='#8A5A12', width=12 * S)
    scritta(d, (112, 42), 'TRAM', 'deco', 46, '#7A4C0C')
    d.rounded_rectangle([40 * S, 84 * S, 184 * S, 172 * S], 12 * S, fill='#EFB52F'); d.rectangle([40 * S, 84 * S, 184 * S, 122 * S], fill='#F6EBD0')
    for i in range(4):
        d.rounded_rectangle([(48 + i * 34) * S, 92 * S, (74 + i * 34) * S, 118 * S], 4 * S, fill='#56708C')
    for x in (74, 150):
        d.ellipse([(x - 13) * S, 162 * S, (x + 13) * S, 188 * S], fill='#33302E')
    salva(im, 'tram')
    im, d = tela(560, 80, '#2A2730'); scritta(d, (280, 40), 'DUOMO', 'deco', 56, '#F6D98A'); salva(im, 'destino')
    # その夜のはり紙: 球と、8つの升
    im, d = tela(256, 352, '#1F3558'); d.rectangle([10 * S, 10 * S, 246 * S, 342 * S], outline='#F3E9CF', width=4 * S)
    scritta(d, (128, 54), 'STASERA', 'serif', 42, '#F6D272')
    d.ellipse([64 * S, 96 * S, 192 * S, 224 * S], fill='#F7F1E4')
    for i in range(6):
        a = i * math.pi / 3 + .3; q = 0 if i == 5 else 42
        x, y = 128 + math.cos(a * 1.2) * q, 160 + math.sin(a * 1.2) * q
        d.regular_polygon((x * S, y * S, 14 * S), 5, rotation=i * 20, fill='#33302E')
    for i in range(8):
        d.rectangle([(40 + i * 22) * S, 252 * S, (62 + i * 22) * S, 274 * S], fill='#F3E9CF' if i % 2 else '#7A8CA8')
    scritta(d, (128, 312), 'la finale', 'chalk', 40, '#F3E9CF'); salva(im, 'manifesto')


if __name__ == '__main__':
    tutto()
