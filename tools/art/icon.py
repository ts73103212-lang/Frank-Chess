"""ホーム画面に置いたときのアイコン。会話用のフランクの絵（public/assets/portraits/frank_win.webp）から作る。

使い方: python tools/art/icon.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/icons'
N = 1024


def ground() -> Image.Image:
    """題名画面と同じ朝の空と、足もとの床の盤"""
    top, low = (77, 143, 230), (191, 224, 251)
    im = Image.new('RGB', (N, N))
    d = ImageDraw.Draw(im)
    for y in range(N):
        k = min(1, y / (N * 0.8))
        d.line([(0, y), (N, y)], fill=tuple(round(a + (b - a) * k) for a, b in zip(top, low)))
    # 奥へ細くなる床の盤
    horizon, rows = N * 0.7, [0, 0.13, 0.32, 0.6, 1]
    for r in range(4):
        y0, y1 = (horizon + (N - horizon) * k for k in (rows[r], rows[r + 1]))
        for c in range(-6, 6):
            xs = [N / 2 + (c + i) * N * (0.17 + 0.2 * k) for k, i in ((rows[r], 0), (rows[r], 1), (rows[r + 1], 1), (rows[r + 1], 0))]
            d.polygon([(xs[0], y0), (xs[1], y0), (xs[2], y1), (xs[3], y1)], fill=(255, 247, 230) if (r + c) % 2 else (44, 138, 99))
    return im


def icon(size: int, scale: float) -> Image.Image:
    """scale は、顔の幅が絵の何割か。丸や角丸に切り取られる端末でも、耳の先まで入るようにする"""
    im = ground().convert('RGBA')
    face = Image.open(ROOT / 'public/assets/portraits/frank_win.webp').convert('RGBA')
    face = face.crop(face.getbbox())
    w = round(N * scale)
    face = face.resize((w, round(face.height * w / face.width)), Image.LANCZOS)
    at = ((N - w) // 2, (N - face.height) // 2 + round(N * 0.01))
    shade = Image.new('RGBA', im.size)
    shade.paste((20, 32, 80, 120), (at[0], at[1] + round(N * 0.02)), face.getchannel('A'))
    im.alpha_composite(shade.filter(ImageFilter.GaussianBlur(N * 0.02)))
    im.alpha_composite(face, at)
    return im.convert('RGB').resize((size, size), Image.LANCZOS)


OUT.mkdir(parents=True, exist_ok=True)
for name, size, scale in (('apple-touch-icon', 180, 0.84), ('icon-192', 192, 0.84), ('icon-512', 512, 0.84), ('maskable-512', 512, 0.66)):
    p = OUT / f'{name}.png'
    icon(size, scale).quantize(256, dither=Image.Dither.FLOYDSTEINBERG).save(p, optimize=True)
    print(p.relative_to(ROOT), p.stat().st_size // 1024, 'KB')
