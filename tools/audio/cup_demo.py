#!/usr/bin/env python3
"""大会の曲を、本人に聞いてもらう mp3 にする。大きさの割合は、ゲームと同じ。

    python tools/audio/cup_demo.py 1 out.mp3        一回戦の曲。はじめの半分はもとの曲、あとの半分は、熱い層がいっぱいに重なった形
    python tools/audio/cup_demo.py 4 out.mp3 rally  ラリーが続いたときの例。球を蹴る音といっしょに 30回 → 60回 → 90回の静けさ → 100回の鐘
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402
from scipy.ndimage import uniform_filter1d  # noqa: E402

from fcaudio.core import SR, fades, limit_gain, lufs, place, secs  # noqa: E402
from fcaudio.export import OUT, decode  # noqa: E402

BGM, SFX = 0.7**1.6, 0.9**1.6


def stereo(x):
    return x if x.ndim == 2 else np.column_stack([x, x])


def main(no, out, kind=""):
    man, cup = (json.loads((OUT / f"{n}.json").read_text()) for n in ("manifest", "cup"))
    sfx = man["sfx"] | cup["sfx"]
    loop = cup["bgm"][f"cup_{no}"]["loopLength"]
    # 回数と、その時刻。30回めから、決勝の速さで（src/game/cup.ts）
    at, when = [], 1.0
    for n in range(30, 113):
        at.append((n, when))
        when += max(0.3, 0.78 * (1 - 0.0066 * (n - 10))) + 0.03
    end = at[-1][1] + 3 if kind else min(loop, 64.0)
    n = secs(end)
    t = np.arange(n) / SR
    if kind:
        num = np.interp(t, [w for _, w in at], [k for k, _ in at])
        heat = np.clip((num - 8) / 52, 0, 1) * ((num < 90) | (num >= 100))
        soft = np.where((num >= 90) & (num < 100), 0.06, 1.0)
        # なめらかに（ゲームの setTargetAtTime と同じくらい）
        slow = lambda v, sec: uniform_filter1d(v, secs(sec), mode="nearest", origin=secs(sec) // 2 - 1)
        heat, soft = slow(heat, 1.2), slow(soft, 0.5)
    else:
        heat, soft = np.clip((t - end * 0.45) / (end * 0.1), 0, 1), np.ones(n)
    mix = np.zeros((n, 2))
    for name, lv in ((f"cup_{no}", np.ones(n)), (f"cup_{no}_hot", np.sin(heat * np.pi / 2))):
        d = cup["bgm"][name]
        x = stereo(decode(OUT / d["src"]))
        line = np.zeros((n, 2))
        for k in range(0, n, round(d["loopLength"] * SR)):
            place(line, x, k)
        mix += line * (lv * soft)[:, None] * d["gain"] * BGM
    if kind:
        wav = {}
        def hit(name, sec, gain=1.0, pan=0.0, i=0):
            d = sfx[name]
            key = (name, i % len(d["src"]))
            if key not in wav:
                wav[key] = stereo(decode(OUT / d["src"][key[1]]))
            a = (pan + 1) * np.pi / 4
            place(mix, wav[key] * np.array([np.cos(a), np.sin(a)]) * 2**0.5, secs(sec), d["gain"] * gain * SFX)
        for k, w in at:
            mine = k % 2 == 0
            hit("kick_perfect", w, 1 if mine else 0.7, -0.3 if mine else 0.3, k)
            if not mine and k >= 40 and not 90 <= k < 100:
                hit("cup_clap", w, min(1, 0.5 + (k - 40) / 40), 0, k)
            for name, on in (("cup_wave", k in (50, 70)), ("cup_gasp", k == 90), ("cup_bells", k == 100), ("cheer", k in (30, 40, 60, 80, 110))):
                if on:
                    hit(name, w, 0.8)
    mix = fades(mix, 0.05, 2.5)
    mix *= 10 ** ((-17 - lufs(mix)) / 20)
    mix *= np.reshape(limit_gain(mix, -1.5), (n, 1))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "libmp3lame", "-q:a", "4", out], input=np.clip(mix, -0.99, 0.99).astype("<f4").tobytes(), check=True)
    print(out, f"{end:.0f}秒")


main(*sys.argv[1:])
