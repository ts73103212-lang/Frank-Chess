"""焼いた光の絵（2048）を、持ち分の上限 90 MB に収まる大きさへ縮める。焼き直したら、写す前に1回だけ動かす。
使い方: python shrink.py <焼いた絵のフォルダ> <出す先のフォルダ> [場所 …]
3つの場所が同時に読まれる、喫茶店通りと川岸がいちばん重い。"""
import os
import sys

from PIL import Image

SIZE = {'palazzo': (1792, 1536), 'galleria': (1792, 1536), 'riva': (1536, 1536), 'monte': (1792, 1536)}

if __name__ == '__main__':
    src, dst, *only = sys.argv[1:]
    for area, sizes in SIZE.items():
        if only and area not in only:
            continue
        for half, n in zip('ab', sizes):
            name = f'torino_{area}_{half}.webp'
            im = Image.open(os.path.join(src, name))
            if im.width > n:
                im = im.resize((n, n), Image.LANCZOS)
                im.save(os.path.join(dst, name), quality=90, method=6)
            print(name, im.size, im.mode, os.path.getsize(os.path.join(dst, name)) // 1024, 'KB')
