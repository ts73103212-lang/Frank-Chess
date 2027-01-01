#!/usr/bin/env python3
"""書き出した音を、耳の代わりに数字と図で確かめる。

    python tools/audio/analyze.py                 できあがった MP3 を復号して検査する
    python tools/audio/analyze.py --score         楽譜の検算と、合成した旋律の音程の実測（数分かかる。曲名を続けるとその曲だけ）
    python tools/audio/analyze.py --png /tmp/a    スペクトログラムを書き出す（リポジトリの外へ）

問題があれば最後に一覧を出し、終了コード 1 で終わる。
"""

from __future__ import annotations

import os

for _k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "NUMBA_NUM_THREADS"):
    os.environ.setdefault(_k, "1")

import argparse
import importlib
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402

from fcaudio import cities  # noqa: E402
from fcaudio.core import SR, db, eq, hz, loud_max, lufs, peak, rms, secs, todb, true_peak  # noqa: E402
from fcaudio.export import CITY, OUT, decode, load_manifest  # noqa: E402
from fcaudio.score import NAMES, clashes, name as pitch_name  # noqa: E402

BUDGET = 2_200_000 if os.environ.get("FC_CITY") else 9_500_000  # さいごの一局の3曲（1.3 MB。城の上でだけ読む）を足した。街1つの分は 2.2 MB まで。FC_CITY=<街> を付けて調べる
bad: list[str] = []


def check(ok, text):
    if not ok:
        bad.append(text)
    return ok


def overlap(y, step, passes=3):
    """step サンプルごとに同じ音を重ねて始める、ゲームと同じ鳴らし方。"""
    out = np.zeros((step * (passes - 1) + len(y),) + y.shape[1:])
    for k in range(passes):
        out[k * step : k * step + len(y)] += y
    return out


def phone(x):
    """スマホの小さなスピーカーで残る帯域だけ。"""
    return eq(x, ("hp", 320, 0.7), ("hp", 320, 0.7))


def mono(y):
    return y if y.ndim == 1 else y.mean(axis=1)


def edge(y):
    """頭と終わりの段差 (dBFS)。0 から急に始まるとプチッと鳴る。"""
    return float(todb(np.abs(y[:4]).max())), float(todb(np.abs(y[-32:]).max()))


def seam(y, step):
    """継ぎ目の段差が、曲のほかの場所の段差と比べて何倍か。それと、継ぎ目の前後 0.4 秒の音量差。"""
    z = mono(overlap(y, step))
    d = np.abs(np.diff(z))
    w = secs(0.0015)
    here = d[2 * step - w : 2 * step + w].max()
    usual = np.percentile(np.lib.stride_tricks.sliding_window_view(d[step : 2 * step], 2 * w)[:: 2 * w].max(axis=1), 99)
    a, b = z[2 * step - secs(0.4) : 2 * step], z[2 * step : 2 * step + secs(0.4)]
    return here / usual, float(todb(rms(b)) - todb(rms(a)))


def dip(y, step):
    """繰り返す効果音の継ぎ目で、音が一瞬へこんだり膨らんだりする量 (dB)。もともとの強弱は差し引く。"""
    z = mono(overlap(y, step))
    lv = lambda a, b: float(todb(rms(z[2 * step + secs(a) : 2 * step + secs(b)])))
    a, b = lv(-0.12, -0.03), lv(0.09, 0.18)
    s = [lv(t, t + 0.03) for t in np.arange(-0.02, 0.08, 0.01)]
    return min(min(s) - min(a, b), 0.0), max(max(s) - max(a, b), 0.0)


def ebur128(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    tail = r[r.rindex("Summary:") :]
    return float(re.search(r"I:\s+(-?[\d.]+) LUFS", tail)[1]), float(re.search(r"Peak:\s+(-?[\d.]+) dBFS", tail)[1])


def dc(y):
    return float(todb(np.abs(np.atleast_1d(y.mean(axis=0))).max()))


def files(png=None):
    if png:
        from fcaudio import view  # 図を描くときだけ Pillow が要る
    m = load_manifest()
    mine = [f for f in OUT.rglob("*") if f.is_file()]
    towns = {p.stem for p in OUT.glob("*.json")} - {"manifest"}   # 街だけの音は、上限も一覧も別に見る
    mine = [f for f in mine if (CITY in (f.parent.name, f.stem) if CITY else not {f.parent.name, f.stem} & towns)]
    total = sum(f.stat().st_size for f in mine)

    print("曲          長さ(秒)  1周(秒)   kB   LUFS  ffmpeg    TP   ffmpegTP  スマホ  DC   頭   終わり  継ぎ目の段差  前後の音量差")
    for n, e in m["bgm"].items():
        p = OUT / e["src"]
        y = decode(p)
        step = round(e["loopLength"] * SR)
        z = overlap(y, step)[step : 2 * step]  # 何周もしている間の1周
        l, tp = lufs(np.tile(z, (2, 1))), true_peak(overlap(y, step))
        fl, ftp = ebur128(p)
        s, en = edge(y)
        ratio, step_db = seam(y, step)
        tail = len(y) / SR - e["loopLength"]
        print(f"{n:11s} {len(y) / SR:7.2f} {e['loopLength']:8.3f} {p.stat().st_size / 1000:6.0f} {l:6.1f} {fl:6.1f} {tp:7.2f} {ftp:7.1f} {lufs(phone(z)) - l:7.1f} {dc(y):6.0f} {s:5.0f} {en:6.0f} {ratio:9.2f} {step_db:12.1f}")
        check(abs(l + 18) < 0.7, f"{n}: 音量 {l:.1f} LUFS")
        check(max(tp, ftp) <= -1.5, f"{n}: ピーク {max(tp, ftp):.2f} dBTP")
        check(0 <= tail <= 3.0, f"{n}: 余韻 {tail:.2f} 秒")
        check(abs(e["loopLength"] * SR - step) < 1e-6, f"{n}: 1周がサンプル単位で割り切れない")
        check(s < -40 and en < -66, f"{n}: 端の段差 {s:.0f} / {en:.0f} dB")
        check(ratio < 1.5, f"{n}: 継ぎ目の段差が大きい ({ratio:.2f} 倍)")
        check(dc(y) < -60, f"{n}: 直流成分")
        if png:
            view.spectrogram(overlap(y, step, 2), png / f"bgm_{n}.png", f"{n} (2 passes)", marks=[(step / SR, "loop")], width=1700)
    if {"match_calm", "match_tense"} <= m["bgm"].keys():
        a, b = m["bgm"]["match_calm"], m["bgm"]["match_tense"]
        check(a["loopLength"] == b["loopLength"] and a["bpm"] == b["bpm"], "calm と tense の長さが違う")

    print("\nジングル    長さ(秒)   kB   LUFS  ffmpeg    TP   DC   頭   終わり  再生時LUFS")
    for n, e in m["jingle"].items():
        p = OUT / e["src"]
        y = decode(p)
        l, tp = lufs(y), true_peak(y)
        fl, ftp = ebur128(p)
        s, en = edge(y)
        print(f"{n:12s} {len(y) / SR:6.2f} {p.stat().st_size / 1000:6.0f} {l:6.1f} {fl:6.1f} {tp:6.2f} {dc(y):6.0f} {s:5.0f} {en:6.0f} {l + todb(e['gain']):8.1f}")
        check(abs(l + 16) < 0.7, f"{n}: 音量 {l:.1f} LUFS")
        check(max(tp, ftp) <= -1.5, f"{n}: ピーク {tp:.2f} dBTP")
        check(abs(len(y) / SR - e["duration"]) < 0.03, f"{n}: 長さ {len(y) / SR:.3f} と manifest {e['duration']}")
        check(s < -40 and en < -66, f"{n}: 端の段差 {s:.0f} / {en:.0f} dB")
        if png:
            view.spectrogram(y, png / f"jingle_{n}.png", n, width=900, height=380)

    print("\n効果音              長さ(秒)    kB   TP   立ち上がり(ms)   DC   頭   終わり  再生時の大きさ  スマホで")
    for n, e in m["sfx"].items():
        loud = []
        for i, src in enumerate(e["src"]):
            p = OUT / src
            y = decode(p)
            a = np.abs(y) if y.ndim == 1 else np.abs(y).max(axis=1)
            on = float(np.argmax(a > a.max() * db(-40)) / SR * 1000)
            s, en = edge(y)
            tp = true_peak(y)
            raw = lufs(y) if e.get("loop") else loud_max(y, 0.1)
            ph = lufs(phone(y)) if e.get("loop") else loud_max(phone(y), 0.1)
            loud.append(raw)
            extra = ""
            if e.get("loop"):
                step = round(e["loopLength"] * SR)
                ratio, _ = seam(y, step)
                lo, hi = dip(y, step)
                extra = f"  継ぎ目: 段差 {ratio:.2f} 倍, へこみ {lo:.1f} / ふくらみ {hi:+.1f} dB"
                check(ratio < 1.6 and lo > -6 and hi < 6, f"{n}: 継ぎ目 {ratio:.2f} 倍 {lo:.1f} / {hi:+.1f} dB")
            else:
                check(on <= 5.0, f"{src}: 立ち上がりが {on:.1f} ms")
                check(en < -50, f"{src}: 終わりの段差 {en:.0f} dB")
            print(f"{Path(src).stem:18s} {len(y) / SR:7.2f} {p.stat().st_size / 1000:7.1f} {tp:6.1f} {on:9.1f} {dc(y):11.0f} {s:5.0f} {en:6.0f} {raw + todb(e['gain']):10.1f} {ph - raw:11.1f}{extra}")
            check(tp <= -1.0, f"{src}: ピーク {tp:.2f} dBTP")
            check(dc(y) < -50, f"{src}: 直流成分 {dc(y):.0f} dB")
            check(0 < e["gain"] <= 1, f"{n}: gain {e['gain']}")
            if png:
                view.spectrogram(y, png / f"sfx_{Path(src).stem}.png", Path(src).stem, width=600, height=300, win=1024 if len(y) < secs(3) else 4096, fmin=60)
        check(max(loud) - min(loud) < 2.0, f"{n}: 変種の音量差 {max(loud) - min(loud):.1f} dB")
    print(f"\n合計 {total / 1e6:.3f} MB")
    check(total <= BUDGET, f"合計 {total / 1e6:.2f} MB は {BUDGET / 1e6:.1f} MB を超えている")
    listed = {OUT / s for k in m for e in m[k].values() for s in (e["src"] if isinstance(e["src"], list) else [e["src"]])}
    for f in (f for f in mine if f.suffix == ".mp3"):
        check(f in listed, f"manifest に無いファイル: {f.relative_to(OUT)}")


# ---------------------------------------------------------------- 楽譜と音程

# 旋律になりうるパート名。新しい曲でも同じ名前を使えば、そのまま検査の対象になる
MELODIC = ("guitar_melody", "guitar_lick", "mandolin", "clarinet", "clarinet_counter", "whistle", "whistle_high", "accordion", "glock", "vibes", "pizz", "strings_high", "strings_low", "horn", "horn_2", "cello", "bassoon", "marimba", "mandolin_fill", "mandolin_trem", "pizz_melody")
# そのうち、一度に1音しか鳴らず、同じ名前のステムがあるもの（音程を測れる）
SINGLE = ("guitar_melody", "guitar_lick", "mandolin", "clarinet", "whistle", "whistle_high", "horn", "cello", "bassoon")


def f0_of(x, lo=70, hi=2400):
    """自己相関で基音を測る。楽譜は見ない。"""
    x = x - x.mean()
    n = len(x)
    s = np.fft.rfft(x * np.hanning(n), 4 * n)
    r = np.fft.irfft(np.abs(s) ** 2)[:n]
    w = np.fft.irfft(np.abs(np.fft.rfft(np.hanning(n), 4 * n)) ** 2)[:n]
    r = r / (w + 1e-9 * w[0])
    a, b = int(SR / hi), min(int(SR / lo), n // 2)
    r = r / r[0]
    seg = r[a:b]
    top = seg.max()
    for i in range(1, len(seg) - 1):
        if seg[i] > 0.90 * top and seg[i] >= seg[i - 1] and seg[i] >= seg[i + 1]:
            d = 0.5 * (seg[i - 1] - seg[i + 1]) / (seg[i - 1] - 2 * seg[i] + seg[i + 1] + 1e-12)
            return SR / (a + i + d), float(seg[i])
    return 0.0, 0.0


def score(only):
    for t in cities.pick()[0]:
        if only and t.name not in only:
            continue
        song = getattr(importlib.import_module(f"fcaudio.{'cities' if CITY else 'songs'}.{t.module}"), t.func)()
        parts = song.parts
        beats = song.tempo.beats
        print(f"\n== {t.name}  {song.key}  {song.bpm} BPM  {beats:g} 拍  {song.loop_seconds:.3f} 秒")
        every = [n for v in parts.values() for n in v]
        check(all(n.at >= 0 and n.end <= beats + 0.3 for n in every), f"{t.name}: 1周からはみ出す音符")
        pcs = {n.pitch % 12 for n in every}
        if song.key == "C":
            check(pcs <= {0, 2, 4, 5, 7, 9, 11}, f"{t.name}: ハ長調にない音 {pcs}")
        print("   使う音:", " ".join(NAMES[p] for p in sorted(pcs)))
        for k in [k for k in MELODIC if k in parts]:
            # 飾りの短い音は、わざとぶつけて転がり込むので数えない
            mel = [n for n in parts[k] if n.dur >= 0.45]
            others = [n for q, v in parts.items() if q != k for n in v if n.dur >= 0.45 or q == "accordion_stab"]
            c = clashes(mel, others, strong=song.strong)
            print(f"   {k}: 強拍で半音にぶつかる音 {len(c)}")
            check(not c, f"{t.name}/{k}: 半音のぶつかり {c[:4]}")
        for k in [k for k in SINGLE if k in parts and k in song.mix.stems]:
            x = mono(song.mix.stems[k])
            err, wrong = [], []
            for n in parts[k]:
                a, b = song.tempo.sec(n.at), song.tempo.sec(n.end)
                if b - a < 0.16:
                    continue
                # 短く切る音は、鳴っている前半だけで測る
                hold = min((b - a) * (0.5 if "'" in n.art else 0.85), 0.42)
                f, conf = f0_of(x[secs(a + 0.045) : secs(a + max(hold, 0.13))])
                cents = 1200 * np.log2(f / float(hz(n.pitch))) if f else 9999
                (err if abs(cents) < 50 else wrong).append((round(n.at, 2), pitch_name(n.pitch), round(cents)))
            e = np.array([q[2] for q in err]) if err else np.zeros(1)
            print(f"   {k}: 音程を測れた {len(err)} / {len(err) + len(wrong)} 音, ずれ 平均 {e.mean():+.1f} 最大 {np.abs(e).max():.0f} セント", "外れ " + str(wrong[:6]) if wrong else "")
            check(len(wrong) <= 0.05 * (len(err) + len(wrong)), f"{t.name}/{k}: 音程の外れ {wrong[:6]}")
        full = lufs(sum(song.mix.stems.values()))
        ph = lufs(phone(sum(song.mix.stems.values())))
        print("   パート           全体との差  スマホ帯域での差  最大/平均")
        for k, s in song.mix.stems.items():
            print(f"   {k:16s} {lufs(s) - full:7.1f} {lufs(phone(s)) - ph:12.1f} {todb(peak(s)) - todb(rms(s[np.abs(s).max(axis=1) > 1e-4])):12.1f}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--score", nargs="*", metavar="曲名")
    ap.add_argument("--png", type=Path)
    a = ap.parse_args()
    if a.png:
        a.png.mkdir(parents=True, exist_ok=True)
    if a.score is not None:
        score(a.score)
    else:
        files(a.png)
    print("\n" + ("問題なし" if not bad else "要確認:\n  " + "\n  ".join(bad)))
    sys.exit(bool(bad))


if __name__ == "__main__":
    main()
