#!/usr/bin/env python3
"""曲どうしが、どれくらい似て聞こえるかの目安。スマホの小さなスピーカーで残る音だけをくらべる。

    python tools/audio/likeness.py                    できあがった、街ごとの散歩の曲と一局の曲
    python tools/audio/likeness.py a.mp3 b.mp3 …      好きな曲どうし

数字は「1つの曲の前半と後半の差」を 1 とした、音色のちがいと、足どりのちがい。音色が 2 より小さい組は、調や節を変えても「同じ曲みたい」に聞こえやすい。
耳のかわりではない。最後は、人が聞いて決める。
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402
from scipy.fft import dct  # noqa: E402

from fcaudio.core import SR, eq  # noqa: E402
from fcaudio.export import decode  # noqa: E402

AUDIO = Path(__file__).resolve().parents[2] / "public/assets/audio"
N, HOP, BANDS = 2048, 512, 32


def bands(path):
    """32の高さの帯の強さ（dB）の、時間の並び"""
    x = decode(Path(path))
    x = eq(x if x.ndim == 1 else x.mean(axis=1), ("hp", 320, 0.7), ("hp", 320, 0.7))
    x = x / np.sqrt((x**2).mean())
    k = (len(x) - N) // HOP
    fr = np.lib.stride_tricks.sliding_window_view(x, N)[:: HOP][:k] * np.hanning(N)
    p = np.abs(np.fft.rfft(fr, axis=1)) ** 2
    f = np.fft.rfftfreq(N, 1 / SR)
    mel = lambda v: 2595 * np.log10(1 + v / 700)
    edge = np.linspace(mel(280), mel(9000), BANDS + 2)
    w = np.stack([np.clip(np.minimum((mel(f) - a) / (b - a), (c - mel(f)) / (c - b)), 0, None) for a, b, c in zip(edge, edge[1:], edge[2:])])
    return 10 * np.log10(p @ w.T + 1e-3)


def colour(b):
    """音色: 帯の形（大きさは除く）の、まん中と散らばり"""
    c = dct(b, norm="ortho", axis=1)[:, 1:14]
    return np.concatenate([c.mean(0), c.std(0)])


def gait(b):
    """足どり: 音の出だしの細かさと、打つ間のそろい方（0.12〜1.6 秒）"""
    out = []
    for part in (b[:, :10], b[:, 10:22], b[:, 22:]):
        o = np.maximum(np.diff(part, axis=0), 0).mean(1)
        o = o - o.mean()
        lags = np.geomspace(0.12, 1.6, 36) * SR / HOP
        full = np.correlate(o, o, "full")[len(o) - 1 :]
        out.append(np.interp(lags, np.arange(len(full)), full / full[0]))
    return np.concatenate(out)


def table(paths):
    bs = [bands(p) for p in paths]
    names = [Path(p).stem for p in paths]
    for title, fn in (("音色", colour), ("足どり", gait)):
        v = [fn(b) for b in bs]
        own = np.median([np.linalg.norm(fn(b[: len(b) // 2]) - fn(b[len(b) // 2 :])) for b in bs])
        print(f"\n{title}のちがい（1 = 1つの曲の中の差）")
        print(" " * 16 + "".join(f"{n[:13]:>14}" for n in names))
        for i, n in enumerate(names):
            print(f"{n[:15]:16}" + "".join(f"{'—' if i == j else format(np.linalg.norm(v[i] - v[j]) / own, '.1f'):>14}" for j in range(len(names))))


if __name__ == "__main__":
    if sys.argv[1:]:
        table(sys.argv[1:])
    else:
        for first, kind in (("rome_walk", "walk"), ("match_calm", "duel")):
            towns = [p for p in sorted(AUDIO.glob(f"*/*_{kind}.mp3")) if p.parent.name != "bgm"]
            table([AUDIO / f"bgm/{first}.mp3", *towns])
