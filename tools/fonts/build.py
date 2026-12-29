"""ゲーム内で使う文字だけを抜き出した、軽い書体(woff2)を作る。

使い方:
    python tools/fonts/build.py <ZenMaruGothic の ttf があるフォルダー>

元の書体は Zen Maru Gothic（SIL Open Font License 1.1）。
https://github.com/googlefonts/zen-marugothic から Bold と Black を取得して渡す。
台詞を書き足して新しい漢字が増えたら、もう一度実行する（足りないと tests/unit/font.test.ts が知らせる）。
"""
import glob
import os
import shutil
import sys

from fontTools import subset

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
OUT = os.path.join(ROOT, 'public/assets/fonts')
CHARS = os.path.join(ROOT, 'tools/fonts/chars.txt')


def used() -> set:
    text = ''
    for f in ('index.html', 'viewer/index.html', 'viewer/*.ts', 'src/**/*.ts'):
        for p in glob.glob(os.path.join(ROOT, f), recursive=True):
            text += open(p, encoding='utf-8').read()
    # かな・英数字・よく使う記号は、いま使っていなくても入れておく
    base = ''.join(chr(c) for r in ((0x20, 0x7F), (0x3041, 0x3097), (0x3099, 0x3100), (0xFF10, 0xFF1A), (0xFF21, 0xFF3B), (0xFF41, 0xFF5B)) for c in range(*r))
    base += '　、。・…―‐–—「」『』（）【】〈〉！？：；／～〜＋－×÷＝％＆＃＠♪♭♯→←↑↓○●◎△▲▽▼□■◇◆☆★“”‘’¥°'
    return {c for c in text + base if ord(c) >= 0x20}


def main(src: str) -> None:
    os.makedirs(OUT, exist_ok=True)
    chars = used()
    for weight, name in ((700, 'Bold'), (900, 'Black')):
        ttf = next(p for p in glob.glob(os.path.join(src, '*.ttf')) if p.endswith(f'ZenMaruGothic-{name}.ttf'))
        o = subset.Options()
        o.flavor = 'woff2'
        o.layout_features = ['kern', 'palt', 'liga', 'vert']
        o.name_IDs = ['*']  # 著作権とライセンスの記載を残す
        o.notdef_outline = True
        f = subset.load_font(ttf, o)
        have = set(f.getBestCmap())
        s = subset.Subsetter(o)
        s.populate(unicodes=[ord(c) for c in chars if ord(c) in have])
        s.subset(f)
        out = os.path.join(OUT, f'zenmaru-{weight}.woff2')
        subset.save_font(f, out, o)
        print(weight, len(chars), '字', os.path.getsize(out) // 1024, 'KB')
    miss = sorted(c for c in chars if ord(c) not in have)
    print('書体に無い文字:', ''.join(miss))
    open(CHARS, 'w', encoding='utf-8').write(''.join(sorted(c for c in chars if ord(c) in have)) + '\n')
    lic = next(p for p in glob.glob(os.path.join(src, '*OFL.txt')))
    shutil.copyfile(lic, os.path.join(OUT, 'OFL.txt'))


if __name__ == '__main__':
    main(sys.argv[1])
