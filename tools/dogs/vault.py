"""決定済みの犬のモデルを守る。いまの GLB が、本人が決めた版のままかを調べ、こわれたら元に戻す。

調べる:     python tools/dogs/vault.py
元に戻す:   python tools/dogs/vault.py restore luca                  git の、決まった版から
            python tools/dogs/vault.py restore luca --from <ファイル>   控えから（luca.glb か、保管庫のページの luca.vault.json）
新しく守る: python tools/dogs/vault.py add <犬> <本人が決めた版>       build.py は、守っている犬を --redo なしでは書きかえない
控えを作る: python tools/dogs/vault.py export <フォルダ>              保管庫のページに置く形（.glb は置けないので、中身をそのまま文字にする）

どの道すじでも、vault.json の指紋(sha256)と合わないものは書かない。
"""
import base64
import hashlib
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '../..'))
LIST = os.path.join(HERE, 'vault.json')


def path(dog):
    return f'public/assets/models/{dog}.glb'


def read(p):
    with open(p, 'rb') as f:
        return f.read()


def mark(b):
    return hashlib.sha256(b).hexdigest()


def kept():
    with open(LIST, encoding='utf-8') as f:
        return json.load(f)


def from_git(dog, commit):
    r = subprocess.run(['git', 'show', f'{commit}:{path(dog)}'], cwd=ROOT, capture_output=True)
    if r.returncode:
        raise SystemExit(f'{commit} が手もとに無い。git fetch --unshallow のあとにもう一度か、--from で控えから戻す')
    return r.stdout


def check():
    bad = 0
    for dog, k in kept().items():
        f = os.path.join(ROOT, path(dog))
        ok = os.path.exists(f) and mark(read(f)) == k['sha256']
        bad += not ok
        print(f"{dog}: {'決まった版のまま' if ok else '違う'}（{k['commit']}）" + ('' if ok else f'  戻すには: python tools/dogs/vault.py restore {dog}'))
    return bad


def restore(dog, src=None):
    k = kept()[dog]
    if src is None:
        b = from_git(dog, k['commit'])
    elif src.endswith('.json'):
        with open(src, encoding='utf-8') as f:
            b = base64.b64decode(json.load(f)['glb'])
    else:
        b = read(src)
    if mark(b) != k['sha256']:
        raise SystemExit(f'{dog}: 控えの中身が、決まった版と合わない。書かずに止めた')
    with open(os.path.join(ROOT, path(dog)), 'wb') as f:
        f.write(b)
    print(f'{dog}: 決まった版に戻した')


def add(dog, commit):
    b, all_ = from_git(dog, commit), kept()
    all_[dog] = {'commit': commit, 'bytes': len(b), 'sha256': mark(b)}
    with open(LIST, 'w', encoding='utf-8') as f:
        json.dump(all_, f, indent=2, ensure_ascii=False)
        f.write('\n')
    print(f'{dog}: {commit} の版を守る')


def export(folder):
    os.makedirs(folder, exist_ok=True)
    for dog, k in kept().items():
        b = from_git(dog, k['commit'])
        if mark(b) != k['sha256']:
            raise SystemExit(f'{dog}: git の版が、指紋と合わない')
        with open(os.path.join(folder, f'{dog}.vault.json'), 'w', encoding='utf-8') as f:
            json.dump({'dog': dog, **k, 'path': path(dog), 'glb': base64.b64encode(b).decode()}, f)
        print(f'{dog}: 控えを書いた')


if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or a[0] == 'check':
        sys.exit(1 if check() else 0)
    elif a[0] == 'restore':
        restore(a[1], a[a.index('--from') + 1] if '--from' in a else None)
    elif a[0] == 'add':
        add(a[1], a[2])
    elif a[0] == 'export':
        export(a[1])
    else:
        raise SystemExit(__doc__)
