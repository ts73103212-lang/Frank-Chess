"""「大会の見本」のページを、送るファイルだけにする。

    VITE_START=cup npm run build:artifact
    node tools/lifting/cupcrawl.mjs          # dist-artifact/ で、8つの会場を遊んで、読まれたファイルを書き出す（.cache/cup-read.txt）
    python tools/lifting/cuppage.py          # 読まれない物を消して、残りの一覧を出す

犬と顔は、だれが相手になっても困らないように、全部残す。音は、大会で鳴る物だけにする（目録からも消すので、読みに行かない）。
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
D = os.path.join(ROOT, 'dist-artifact')
DOGS = 'frank daniele luca fabio ale marco rino gianluigi andrea'.split()
SFX = set('''kick_perfect kick_great kick_good kick_bad kick_whiff ball_bounce special_ready special_frank special_daniele point whistle_start cheer aww crowd_loop_small crowd_loop_big
pigeons birds_loop illegal ui_tap ui_open ui_back ui_toggle blip_frank blip_daniele blip_radio radio_goal page_turn paper splash bell_far'''.split())
read = {x for x in open(os.path.join(ROOT, '.cache/cup-read.txt')).read().split('\n') if x}
audio = os.path.join(D, 'assets/audio')
sounds = set()
for f in sorted(x for x in os.listdir(audio) if x.endswith('.json')):
    m = json.load(open(os.path.join(audio, f)))
    if f == 'manifest.json':
        m['bgm'] = {k: v for k, v in m['bgm'].items() if k in ('title', 'lifting')}
        m['jingle'] = {k: v for k, v in m['jingle'].items() if k in ('lift_win', 'lift_lose', 'ticket', 'gate', 'chapter')}
        m['sfx'] = {k: v for k, v in m['sfx'].items() if k in SFX}
    elif f != 'cup.json':
        m['bgm'], m['sfx'] = {}, {k: v for k, v in m['sfx'].items() if k in ('venezia_deck', 'bari_wave', 'napoli_sea')}
    json.dump(m, open(os.path.join(audio, f), 'w'), ensure_ascii=False)
    for part in m.values():
        if isinstance(part, dict):
            for v in part.values():
                src = v.get('src') if isinstance(v, dict) else None
                sounds |= set([src] if isinstance(src, str) else src or [])
size, keep = 0, []
for root, _, files in os.walk(D, topdown=False):
    for f in files:
        p = os.path.join(root, f)
        r = os.path.relpath(p, D)
        code = r.startswith('assets/') and r.count('/') == 1 or r == 'index.html'
        dog = r.startswith('assets/portraits/') and f.split('_')[0] in DOGS and 'full' not in f and 'shade' not in f or r in {f'assets/models/{d}.gltf.json' for d in DOGS}
        sound = r.startswith('assets/audio/') and (r.endswith('.json') or r[len('assets/audio/'):] in sounds)
        if code or dog or sound or (r in read and not r.startswith('assets/audio/')):
            size += os.path.getsize(p)
            keep.append(r)
        else:
            os.remove(p)
    if not os.listdir(root):
        os.rmdir(root)
open(os.path.join(ROOT, '.cache/cup-files.txt'), 'w').write('\n'.join(sorted(keep)))
print(len(keep), 'ファイル', round(size / 1e6, 1), 'MB')
