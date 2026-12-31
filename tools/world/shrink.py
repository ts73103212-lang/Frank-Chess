"""焼いた光の絵（2048）を、絵の持ち分の上限（90 MB）に収まる大きさへ縮める。焼き直したら、写す前に1回だけ動かす。
使い方: python tools/world/shrink.py <焼いた絵のフォルダ> <出す先のフォルダ> <街>_<場所>=<aの幅>,<bの幅> …
例: … bologna_portici=1792,1536 bologna_cima=1024,1024
1m あたり 50〜60点あれば、見た目は変わらない。せまくて壁が近い場所だけは、120点以上。"""
import os
import sys

from PIL import Image

if __name__ == '__main__':
    src, dst, *areas = sys.argv[1:]
    for area in areas:
        name, sizes = area.split('=')
        for half, n in zip('ab', map(int, sizes.split(','))):
            f = f'{name}_{half}.webp'
            im = Image.open(os.path.join(src, f))
            if im.width > n:
                im.resize((n, n), Image.LANCZOS).save(os.path.join(dst, f), quality=90, method=6)
            print(f, im.width, '→', min(im.width, n), os.path.getsize(os.path.join(dst, f)) // 1024, 'KB')
