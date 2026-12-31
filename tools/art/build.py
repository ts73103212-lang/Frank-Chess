"""いただいた絵から、ゲームで使う大きさの絵を作る（左右反転は一切しない）。

  python -I tools/art/build.py <絵のフォルダ> [Luca …]

絵のフォルダには 00-Frank.png … 08-Andrea.png と faces/<名前>/<表情>.png が入っている想定。
名前を書くと、その犬の表情6枚と全身の絵だけを作る（ほかの犬の絵は要らない）。書かなければ、下の表のとおりに全部を作る。
Daniele-EX（本気の兄）のような、表情だけの絵は、全身の絵が無くてよい。
"""
import os
import sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'public', 'assets', 'portraits')
FACES = ['smile', 'thinking', 'check', 'in-check', 'win', 'loss']
# この試作で会える犬だけ表情を入れる。残りは街を作るときに足す
CAST = {'Frank': 'frank', 'Daniele': 'daniele'}
OTHERS = {'Luca': 'luca', 'Fabio': 'fabio', 'Ale': 'ale', 'Marco': 'marco', 'Rino': 'rino', 'Gianluigi': 'gianluigi', 'Andrea': 'andrea'}
FULL = {'00-Frank': 'frank', '01-Daniele': 'daniele'}


def clean(im):
    """透明な画素の色を縁の色で埋め、縮めたときに暗い縁が出ないようにする"""
    a = np.asarray(im.convert('RGBA')).astype(np.float32)
    k = a[..., 3:] / 255
    p = np.concatenate([a[..., :3] * k, a[..., 3:]], -1)
    return p


def shrink(p, n):
    ch = [np.asarray(Image.fromarray(p[..., i]).resize((n, n), Image.LANCZOS)) for i in range(4)]
    q = np.stack(ch, -1)
    k = np.clip(q[..., 3:], 0, 255) / 255
    rgb = np.where(k > 1e-3, q[..., :3] / np.maximum(k, 1e-3), 0)
    return Image.fromarray(np.concatenate([rgb, q[..., 3:]], -1).clip(0, 255).astype(np.uint8), 'RGBA')


def main(src, only):
    os.makedirs(OUT, exist_ok=True)
    total = 0
    cast = {d: d.lower() for d in only} or CAST
    full = {f[:-4]: f[3:-4].lower() for f in sorted(os.listdir(src)) if f.endswith('.png') and f[3:-4] in only} if only else FULL
    if only and len(full) < sum('-' not in d for d in only):
        raise SystemExit(f'全身の絵が見つからない: {src} に 02-Luca.png のような名前で置く')
    for d, name in cast.items():
        for f in FACES:
            im = Image.open(os.path.join(src, 'faces', d, f + '.png'))
            p = os.path.join(OUT, f'{name}_{f}.webp')
            shrink(clean(im), 384).save(p, quality=86, method=6, alpha_quality=92)
            total += os.path.getsize(p)
    for d, name in ({} if only else OTHERS).items():
        # まだ会っていない相手は輪郭だけ
        im = Image.open(os.path.join(src, 'faces', d, 'smile.png')).convert('RGBA').getchannel('A').resize((160, 160), Image.LANCZOS)
        s = Image.new('RGBA', im.size, (60, 48, 90, 0)); s.putalpha(im)
        p = os.path.join(OUT, f'{name}_shade.webp')
        s.save(p, quality=60, method=6, alpha_quality=70)
        total += os.path.getsize(p)
    for f, name in full.items():
        im = Image.open(os.path.join(src, f + '.png')).convert('RGB').resize((880, 880), Image.LANCZOS)
        p = os.path.join(OUT, f'{name}_full.webp')
        im.save(p, quality=84, method=6)
        total += os.path.getsize(p)
    print('合計', total // 1024, 'KB', len(os.listdir(OUT)), '枚')


main(sys.argv[1], sys.argv[2:])
