#!/usr/bin/env python3
"""さいごの一局の曲を、ゲームと同じ重なり方・同じ大きさの割合で、1本の mp3 にする。本人に聞いてもらうための物。

    python tools/audio/duel_demo.py finale /tmp/x.mp3              いまの曲（songs/finale.py の low / mid / theme）
    python tools/audio/duel_demo.py 別の案 /tmp/y.mp3 4 18 32 70   songs/ に置いた別の案。重なる時刻（秒。小節の頭 = 2秒ごと）と、消えはじめる時刻

はじめは時計と風だけ。そこへ low が曲の頭から入り、mid → theme が重なり、さいごに、また時計と風だけになる。
"""

from __future__ import annotations

import os

for _k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "NUMBA_NUM_THREADS"):
    os.environ.setdefault(_k, "1")

import importlib
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402

from fcaudio import catalog  # noqa: E402
from fcaudio.core import SR, db, fades, limit_gain, lufs, place, secs, true_peak  # noqa: E402
from fcaudio.export import OUT, decode, load_manifest  # noqa: E402

# 音量つまみの、はじめの値（src/core/save.ts の defaultSettings、audio.ts の applyVolumes）
BGM, SFX = 0.7**1.6, 0.9**1.6
RISE = 0.25  # 段が上がる速さ（audio.ts の depth）


def stereo(x):
    return x if x.ndim == 2 else np.column_stack([x, x])


def demo(module, ins, out_at, gains):
    man = load_manifest()["sfx"]
    end = out_at + 9.0
    n = secs(end)
    t = np.arange(n) / SR
    mix = np.zeros((n, 2))
    for fn, at, gain in zip(("low", "mid", "theme"), ins, gains):
        song = getattr(importlib.import_module(f"fcaudio.songs.{module}"), fn)()
        y, step = song.master(), song.loop_samples
        line = np.zeros((n, 2))
        for k in range(secs(ins[0]), n, step):  # 曲は、はじめて聞こえるときに、頭から
            place(line, y, k)
        level = np.where(t < at - 0.1, 0.0, 1 - np.exp(-np.maximum(t - at + 0.1, 0) / RISE)) * np.where(t < out_at, 1.0, np.exp(-np.maximum(t - out_at, 0) / 1.3))
        mix += line * level[:, None] * gain * BGM
    wind = stereo(decode(OUT / man["amb_wind"]["src"][0]))
    for k in range(0, n, round(man["amb_wind"]["loopLength"] * SR)):
        place(mix, wind, k, man["amb_wind"]["gain"] * 0.85 * SFX)
    tick = stereo(decode(OUT / man["clock_tick"]["src"][0]))
    low = np.column_stack([np.interp(np.arange(0, len(tick) - 1, 0.9), np.arange(len(tick)), tick[:, c]) for c in range(2)])
    for s in range(int(end)):
        place(mix, tick if s % 2 == 0 else low, secs(s), man["clock_tick"]["gain"] * (0.9 if s % 2 == 0 else 0.65) * SFX)
    mix = fades(mix, 0.3, 2.5)
    mix *= db(-16.0 - lufs(mix[secs(ins[-1]) : secs(out_at)]))
    for _ in range(3):
        if true_peak(mix) > -1.0:
            mix *= limit_gain(mix, -1.4)[:, None]
    return mix


def write(x, path, title=""):
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "libmp3lame", "-q:a", "3", "-metadata", f"title={title}", str(path)],
        input=np.clip(x, -1, 1).astype("<f4").tobytes(), check=True,
    )


if __name__ == "__main__":
    module, path, *at = sys.argv[1:]
    at = [float(a) for a in at] or [4.0, 18.0, 32.0, 70.0]
    of = {t.func: t.gain for t in catalog.BGM if t.module == "finale"}
    gains = [of["low"], of["mid"], of["theme"]]
    write(demo(module, at[:3], at[3], gains), path, Path(path).stem)
    print("できた", path)
