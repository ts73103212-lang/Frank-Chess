"""焼いた光の絵（2048）を、持ち分の上限 90 MB に収まる大きさへ縮める。焼き直したら、写す前に1回だけ動かす。
使い方: python shrink.py <焼いた絵のフォルダ> <出す先のフォルダ> [場所 …]
どの場所も 1m あたり 50〜60点にそろえる。てっぺんだけは、せまくて壁が近いので 120点以上。"""
import os
import sys

from PIL import Image

SIZE = {'portici': (1792, 1536), 'mercato': (1792, 1536), 'torri': (1792, 1536), 'cima': (1024, 1024)}

if __name__ == '__main__':
    src, dst, *only = sys.argv[1:]
    for area, sizes in SIZE.items():
        if only and area not in only:
            continue
        for half, n in zip('ab', sizes):
            name = f'bologna_{area}_{half}.webp'
            im = Image.open(os.path.join(src, name))
            if im.width > n:
                im = im.resize((n, n), Image.LANCZOS)
                im.save(os.path.join(dst, name), quality=90, method=6)
            print(name, im.size, im.mode, os.path.getsize(os.path.join(dst, name)) // 1024, 'KB')
