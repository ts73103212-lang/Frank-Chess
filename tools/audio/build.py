#!/usr/bin/env python3
"""フランクチェスの音をすべて合成して public/assets/audio へ書き出す。

    python tools/audio/build.py                     全部（4コアの PC で3〜4分）
    python tools/audio/build.py --only title sfx    名前か種類(bgm / jingle / sfx)で絞る。同じ名前の曲と効果音は bgm/castle のように書き分ける
    python tools/audio/build.py --list              一覧
    python tools/audio/build.py --city bari         街の分だけ（fcaudio/cities/bari.py → audio/bari.json と audio/bari/）

numpy, scipy, numba と、libmp3lame 入りの ffmpeg が必要。外部の音源やネットワークは使わない。
"""

from __future__ import annotations

import os

# 合成は1音ずつの細かい計算なので、ライブラリ側の並列化は切って、下の --jobs だけで並べる
for _k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "NUMBA_NUM_THREADS"):
    os.environ.setdefault(_k, "1")

import argparse
import importlib
import json
import multiprocessing as mp
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
if "--city" in sys.argv:  # 並べて走らせる側にも伝わるように、環境変数で渡す
    os.environ["FC_CITY"] = sys.argv[sys.argv.index("--city") + 1]

from fcaudio import catalog, cities, sfx  # noqa: E402
from fcaudio.core import SR  # noqa: E402
from fcaudio.export import CITY, LIST, OUT, SUB, encode, load_manifest, save_manifest  # noqa: E402

BGM, JINGLES, SFX = cities.pick()


def names():
    return {
        "bgm": [t.name for t in BGM],
        "jingle": list(JINGLES),
        "sfx": list(SFX),
    }


def make_bgm(name):
    t = next(x for x in BGM if x.name == name)
    song = getattr(importlib.import_module(f"fcaudio.{'cities' if CITY else 'songs'}.{t.module}"), t.func)()
    src = f"{SUB}{name}.mp3" if CITY else f"bgm/{name}.mp3"
    size = encode(song.master(), OUT / src, quality=t.quality, out_sr=t.out_sr)
    return [("bgm", name, {"src": src, "loopLength": song.loop_samples / SR, "gain": t.gain, "bpm": song.bpm, "key": song.key}, size)]


def make_jingle(name):
    y = JINGLES[name]().done()
    src = f"jingle/{name}.mp3"
    size = encode(y, OUT / src, **catalog.JINGLE_ENCODING.get(name, {"quality": catalog.JINGLE_QUALITY}))
    return [("jingle", name, {"src": src, "gain": catalog.JINGLE_GAIN[name], "duration": round(len(y) / SR, 3)}, size)]


def make_sfx(name):
    s = SFX[name]
    waves, gain = sfx.render(name)
    srcs, size = [], 0
    for i, y in enumerate(waves):
        src = (SUB or "sfx/") + (f"{name}_{i + 1}.mp3" if s.count > 1 else f"{name}.mp3")
        (OUT / src).parent.mkdir(parents=True, exist_ok=True)
        size += encode(y, OUT / src, None if s.stereo else s.quality or catalog.SFX_QUALITY, s.kbps if s.stereo else None, s.out_sr)
        srcs.append(src)
    entry = {"src": srcs, "gain": round(gain, 3)}
    if s.loop:
        entry |= {"loop": True, "loopLength": s.loop}
    return [("sfx", name, entry, size)]


MAKE = {"bgm": make_bgm, "jingle": make_jingle, "sfx": make_sfx}


def run(job):
    """job = (種類, [名前, …])。同じ演奏を使い回す曲どうしは1つの仕事にまとめてある。"""
    t = time.time()
    out = []
    for n in job[1]:
        out += MAKE[job[0]](n)
    return out, time.time() - t


def jobs(want):
    out = []
    groups = {}
    for t in BGM:
        if ("bgm", t.name) in want:
            groups.setdefault(t.module, []).append(t.name)
    out += [("bgm", g) for g in groups.values()]
    for kind, size in (("jingle", 2), ("sfx", 6)):
        ns = [n for n in names()[kind] if (kind, n) in want]
        out += [(kind, ns[i : i + size]) for i in range(0, len(ns), size)]
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", nargs="+", metavar="名前", help="この名前か種類だけ作る")
    ap.add_argument("--jobs", type=int, default=2, help="同時に走らせる数（既定 2）")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--city", metavar="街", help="街だけの音を作る")
    a = ap.parse_args()
    every = [(k, n) for k, ns in names().items() for n in ns]
    if a.list:
        for k, ns in names().items():
            print(f"{k}: {', '.join(ns)}")
        return
    want = set(every)
    if a.only:
        want = {(k, n) for k, n in every if k in a.only or n in a.only or f"{k}/{n}" in a.only}
        if not want:
            ap.error("その名前の音はありません。--list で確かめてください")

    t0 = time.time()
    m = load_manifest()
    todo = jobs(want)
    print(f"{len(want)} 種類の音を作ります…")
    with mp.get_context("spawn").Pool(max(1, a.jobs)) as pool:
        for i, (res, sec) in enumerate(pool.imap_unordered(run, todo), 1):
            for kind, name, entry, _ in res:
                m.setdefault(kind, {})[name] = entry
            print(f"  [{i}/{len(todo)}] {', '.join(r[1] for r in res)}  {sum(r[3] for r in res) / 1000:.0f} kB  {sec:.0f} 秒", flush=True)

    # 一覧の順に並べ、もう無い音は消す
    order = names()
    m = {k: {n: m[k][n] for n in order[k] if n in m.get(k, {})} for k in order}
    save_manifest(m)
    # ほかの街の音は消さない。どの目録にも無い物だけを片づける
    keep = {LIST}
    for p in OUT.glob("*.json"):
        for group in json.loads(p.read_text("utf-8")).values():
            for e in group.values():
                keep |= {OUT / s for s in (e["src"] if isinstance(e["src"], list) else [e["src"]])}
    for f in OUT.rglob("*.mp3"):
        if f not in keep:
            f.unlink()
            print("  古いファイルを消しました:", f.relative_to(OUT))
    total = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    print(f"できました: {len(keep) - 1} ファイル, 合計 {total / 1e6:.2f} MB, {time.time() - t0:.0f} 秒 → {OUT}")


if __name__ == "__main__":
    main()
