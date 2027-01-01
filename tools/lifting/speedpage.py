"""「100回の速さテスト」のページを、送るファイルだけにする。

    VITE_START=speed npm run build:artifact
    python tools/lifting/speedpage.py        # dist-artifact/ から、読まれない物を消して、残りの一覧を出す

音は、試合で鳴る物だけにする（一覧 manifest.json からも消すので、読みに行かない）。
"""
import json
import os

D = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../dist-artifact'))
SFX = {'kick_perfect', 'kick_great', 'kick_good', 'kick_bad', 'kick_whiff', 'ball_bounce', 'special_ready', 'special_frank', 'special_daniele', 'point', 'whistle_start', 'cheer', 'aww', 'crowd_loop_small', 'crowd_loop_big', 'pigeons', 'birds_loop', 'illegal', 'ui_tap', 'ui_ok', 'ui_open', 'ui_back', 'ui_toggle'}
KEEP = {'index.html', 'assets/audio/manifest.json', 'assets/models/rome_map.json', 'assets/textures/foliage.webp', 'assets/textures/rome_floor.jpg', 'assets/textures/rome_floor_gloss.jpg', 'assets/textures/grass.jpg', 'assets/fonts/zenmaru-700.woff2', 'assets/fonts/zenmaru-900.woff2'}
KEEP |= {f'assets/models/{x}.gltf.json' for x in ('frank', 'daniele', 'rome_garden')}
KEEP |= {f'assets/textures/rome_garden_{x}' for x in ('a.webp', 'b.webp', 'sun.jpg', 'amb.jpg')} | {'assets/textures/pano_garden_far.jpg', 'assets/textures/pano_garden_near.webp'}
KEEP |= {f'assets/portraits/{d}_{m}.webp' for d in ('frank', 'daniele') for m in ('smile', 'thinking', 'check', 'in-check', 'win', 'loss')}

man = os.path.join(D, 'assets/audio/manifest.json')
m = json.load(open(man))
m['bgm'] = {k: v for k, v in m['bgm'].items() if k in ('title', 'lifting')}
m['jingles' if 'jingles' in m else 'jingle'] = {k: v for k, v in m['jingles' if 'jingles' in m else 'jingle'].items() if k.startswith('lift_')}
m['sfx'] = {k: v for k, v in m['sfx'].items() if k in SFX}
json.dump(m, open(man, 'w'), ensure_ascii=False)
sound = json.dumps(m)
size = n = 0
for root, _, files in os.walk(D, topdown=False):
    for f in files:
        p = os.path.join(root, f)
        r = os.path.relpath(p, D)
        code = r.startswith('assets/') and r.count('/') == 1 and not f.startswith('worker-')
        if r in KEEP or code or (f.endswith('.mp3') and r.split('assets/audio/')[1] in sound):
            size += os.path.getsize(p)
            n += 1
            print(r)
        else:
            os.remove(p)
    if not os.listdir(root):
        os.rmdir(root)
print(n, 'ファイル', round(size / 1e6, 1), 'MB')
