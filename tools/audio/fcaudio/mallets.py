"""鉄琴・ビブラフォン・マリンバ・鐘。棒や鐘の固有の倍音比をモードとして鳴らす。"""

from __future__ import annotations

import numpy as np

from .core import SR, TAU, eq, fades, hz, modal, pan, place, rng, secs, smoothstep


def _amp(vel, span=22.0):
    return 10 ** ((vel - 1) * span / 20)


def glock(pitch, dur, vel, r, soft=0.4):
    """やわらかめのマレットの鉄琴。2つ目の倍音(2.76倍)が耳に刺さらないよう抑える。"""
    f = float(hz(pitch))
    ring = float(np.interp(f, [500, 1000, 2000, 4000], [2.4, 1.9, 1.3, 0.8]))
    k = 1 - soft
    n = secs(min(dur + 0.6, ring * 1.1))
    hi = min(0, -(f * 2.756 - 2300) / 260)  # 高いほど上の倍音を減らす
    x = modal(
        n,
        [
            (f, ring, 0),
            (f * 1.0013, ring * 0.8, -11),
            (f * 2.756, ring * 0.30, -15 + 7 * (vel - 0.7) * k + hi),
            (f * 5.404, ring * 0.10, -25 + 9 * (vel - 0.7) * k + hi * 1.3),
        ],
    )
    m = secs(0.012)
    tick = eq(r.standard_normal(m) * np.exp(-np.arange(m) / (0.0022 * SR)), ("bp", 2400, 0.8))
    place(x, tick, 0, 0.05 * vel * (0.4 + k))
    a = secs(0.0012)
    x[:a] *= np.linspace(0, 1, a)
    off = secs(dur)
    if off < n:
        x[off:] *= np.exp(-np.arange(n - off) / (0.22 * SR))
    return x * _amp(vel) * 0.5


def vibes(pitch, dur, vel, r, motor=4.4, depth=0.16):
    """ペダルを踏んだビブラフォン。円板が回って音量がゆるく揺れる。"""
    f = float(hz(pitch))
    t60 = float(np.interp(pitch, [53, 65, 77, 89], [5.5, 4.6, 3.4, 2.4]))
    n = secs(min(dur + 0.9, t60 * 1.1))
    x = modal(
        n,
        [
            (f, t60, 0),
            (f * 1.0007, t60 * 0.7, -10),
            (f * 3.984, t60 * 0.16, -17 + 10 * (vel - 0.6) - max(0, (f * 3.98 - 2200) / 220)),
            (f * 10.67, 0.10, -30 + 10 * (vel - 0.6)),
        ],
    )
    t = np.arange(n) / SR
    x *= 1 - depth * (0.5 - 0.5 * np.cos(TAU * motor * t + r.uniform(0, TAU)))
    m = secs(0.02)
    thump = eq(r.standard_normal(m) * np.exp(-np.arange(m) / (0.005 * SR)), ("bp", 420, 0.8))
    place(x, thump, 0, 0.05 * vel)
    a = secs(0.0022)
    x[:a] *= smoothstep(np.linspace(0, 1, a))
    off = secs(dur)
    if off < n:
        x[off:] *= np.exp(-np.arange(n - off) / (0.16 * SR))
    return x * _amp(vel) * 0.5


def marimba(pitch, dur, vel, r, ring=1.0):
    """木の鍵盤。基音と4倍音、短い余韻。ring で余韻の長さを変えられる。"""
    f = float(hz(pitch))
    t60 = float(np.interp(pitch, [48, 60, 72, 84], [1.5, 1.1, 0.75, 0.5])) * ring
    n = secs(min(max(dur + 0.3, t60 * 0.8), t60 * 1.3))  # 木の鍵盤は手で止めないので、短い音符でも鳴り切らせる
    x = modal(n, [(f, t60, 0), (f * 3.93, t60 * 0.22, -15 + 9 * (vel - 0.7)), (f * 9.6, 0.045, -27 + 9 * (vel - 0.7))])
    m = secs(0.02)
    thump = eq(r.standard_normal(m) * np.exp(-np.arange(m) / (0.004 * SR)), ("bp", 700, 0.8))
    place(x, thump, 0, 0.10 * vel)
    a = secs(0.0012)
    x[:a] *= np.linspace(0, 1, a)
    return x * _amp(vel) * 0.55


def bell(pitch, dur, vel, r, minor=True):
    """教会の鐘。うなり・基音・3度・5度・オクターブの並び。strike の高さ = pitch。"""
    f = float(hz(pitch))
    third = 1.189 if minor else 1.26
    n = secs(dur)
    x = modal(
        n,
        [
            (f * 0.5, dur * 1.5, -7),
            (f * 0.5015, dur * 1.3, -12),
            (f, dur * 0.95, -5),
            (f * 1.002, dur * 0.8, -10),
            (f * third, dur * 0.8, -6),
            (f * 1.498, dur * 0.5, -13),
            (f * 2.0, dur * 0.55, 0),
            (f * 2.51, dur * 0.28, -12),
            (f * 2.66, dur * 0.25, -13),
            (f * 3.01, dur * 0.25, -9),
            (f * 4.1, dur * 0.16, -14),
            (f * 5.4, dur * 0.09, -20),
        ],
        phase=r.uniform(0, TAU, 12),
    )
    return fades(x, 0, dur * 0.35) * _amp(vel) * 0.25


KINDS = {"glock": glock, "vibes": vibes, "marimba": marimba}


def play(kind: str, events, n: int, spread=0.35, center=66) -> np.ndarray:
    """鍵盤の並びどおり、低い音は左、高い音は右に少し広げて置く。"""
    out = np.zeros((n, 2))
    f = KINDS[kind]
    for i, e in enumerate(events):
        r = rng(kind, i, e.pitch, round(e.t, 4))
        x = fades(f(e.pitch, e.dur, e.vel, r, **e.extra), 0, 0.06)  # 余韻を途中で切ってもプチッと鳴らないように
        place(out, pan(x, float(np.clip((e.pitch - center) / 18 * spread, -spread, spread))), secs(e.t))
    return out
