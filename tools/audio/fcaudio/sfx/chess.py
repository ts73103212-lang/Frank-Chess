"""盤の音。フェルトを貼った木の駒と、石のテーブル。"""

from __future__ import annotations

import numpy as np

from .. import mallets, perc, strings, winds
from ..core import SR, TAU, eq, place, rng, secs, smoothstep
from ..score import Event, midi
from . import air, sfx
from .hits import puff, strike

PIECE = [(640, 0.048, -2), (1150, 0.042, 0), (1820, 0.032, -3), (2700, 0.021, -8), (3900, 0.012, -14)]
TABLE = [(168, 0.070, -9), (262, 0.058, -8), (405, 0.048, -6)]


def _scale(spec, k, g=0.0):
    return [(f * k, t, d + g) for f, t, d in spec]


def _place(r, size=1.0, hard=0.45, rock=0.030):
    """置く: 底のフェルトが触れ、わずかに傾いて座る。"""
    n = secs(0.30)
    x = strike(n, _scale(PIECE, 1 / size) + _scale(TABLE, 1 / size**0.5, 2.0), hard, r)
    x += 0.05 * puff(n, r, 700, 3200, 0.001, 0.010)
    b = strike(n, _scale(PIECE, 1.06 / size, -3) + _scale(TABLE, 1.0, -8), 0.30, r)
    place(x, b, secs(rock), 0.32)
    return x


def _knock(r, k=1.0):
    """木と木が当たる乾いた音。"""
    n = secs(0.25)
    a = [(790 * k, 0.060, 0), (1410 * k, 0.050, -2), (2160 * k, 0.036, -5), (3080 * k, 0.022, -9)]
    b = [(960 * k, 0.055, -2), (1730 * k, 0.042, -4), (2590 * k, 0.028, -8)]
    return strike(n, a + b, 0.28, r)


@sfx("piece_lift", -25, punch=1.3)
def piece_lift(k):
    r = rng("piece_lift", k)
    n = secs(0.16)
    t = np.arange(n) / SR
    x = strike(n, _scale(PIECE, 1.18, -2), 0.6, r) * 0.55
    felt = eq(r.standard_normal(n), ("bp", 1000, 0.8)) * smoothstep(t / 0.003) * np.exp(-t / 0.018)
    lift = eq(r.standard_normal(n), ("bp", 1900, 1.0)) * smoothstep((t - 0.012) / 0.02) * np.exp(-np.maximum(t - 0.03, 0) / 0.018)
    return air(eq(x + 0.16 * felt + 0.08 * lift, ("lp", 5200)), -18)


@sfx("piece_place", -17.5, count=3, punch=1.9)
def piece_place(k):
    r = rng("piece_place", k)
    return air(_place(r, size=(1.0, 1.07, 0.94)[k], rock=(0.030, 0.036, 0.026)[k]), -15)


@sfx("piece_capture", -16, count=2, punch=2.0)
def piece_capture(k):
    r = rng("piece_capture", k)
    n = secs(0.5)
    x = np.zeros(n)
    place(x, _knock(r, (1.0, 0.93)[k]), 0, 0.9)
    place(x, _place(r, size=(1.05, 1.0)[k]), secs((0.088, 0.104)[k]), 1.0)
    # 取られた駒がことん、と脇へ
    place(x, _knock(r, (1.12, 1.05)[k]), secs((0.205, 0.236)[k]), 0.20)
    place(x, _knock(r, (1.16, 1.08)[k]), secs((0.262, 0.281)[k]), 0.10)
    t = np.arange(n) / SR
    x += 0.30 * np.sin(TAU * np.cumsum(118 + 70 * np.exp(-t / 0.02)) / SR) * np.exp(-t / 0.032) * smoothstep(t / 0.002)
    return air(x, -14)


@sfx("castle", -16.5, punch=1.9)
def castle(k):
    r = rng("castle")
    n = secs(0.62)
    x = np.zeros(n)
    place(x, _place(r, size=1.12), 0, 0.9)
    m = secs(0.16)
    t = np.arange(m) / SR
    slide = eq(r.standard_normal(m), ("bp", 1300, 0.8)) * np.sin(np.pi * t / 0.16) ** 1.5 * (1 + 0.4 * np.sin(TAU * 60 * t))
    place(x, slide, secs(0.10), 0.10)
    place(x, _place(r, size=0.92), secs(0.265), 1.0)
    return air(x, -14)


def _bars(kind, notes, n, **extra):
    """[(秒, 音名, 長さ, 強さ), …] を鍵盤で。モノラル。"""
    ev = [Event(t, d, midi(p), v, "", dict(extra)) for t, p, d, v in notes]
    return mallets.play(kind, ev, n).mean(axis=1)


def _pluck(kind, notes, n, top=False):
    """はじく音。top=True なら基音を抜いて、立ち上がりと上の倍音だけを使う。

    鉄琴などと同じ高さで重ねるとき、基音どうしがうなって音がやせるのを防ぐ。
    """
    out = np.zeros(n)
    for t, p, d, v in notes:
        m = min(n - secs(t), secs(d + 0.4))
        x = strings.play(kind, [Event(0.0, d, midi(p), v, "", {})], m).mean(axis=1)
        if top:
            f = 440 * 2 ** ((midi(p) - 69) / 12) * 1.8
            x = eq(x, ("hp", f, 0.6), ("hp", f, 1.2))
        place(out, x, secs(t))
    return out


def shimmer(n, r, start, peak_at, end, lo=5200, hi=10500):
    """粉のようなきらめき。細かい金属の粒。"""
    t = np.arange(n) / SR
    e = smoothstep((t - start) / max(peak_at - start, 1e-3)) * np.clip((end - t) / max(end - peak_at, 1e-3), 0, 1) ** 1.8
    return perc.jingles(n, 900 * e + 1, e, r, lo, hi, 22)


@sfx("promotion", -15)
def promotion(k):
    """8段目に着いて、別の駒に変わる。Si から Do へ。"""
    r = rng("promotion")
    n = secs(1.9)
    x = 0.8 * np.concatenate([_place(r), np.zeros(n)])[:n]
    x += 1.5 * _bars("glock", [(0.05, "G5", 0.5, 0.6), (0.115, "B5", 0.5, 0.65), (0.18, "C6", 1.4, 0.85), (0.27, "E6", 1.2, 0.6), (0.35, "G6", 1.1, 0.5), (0.43, "C7", 0.9, 0.34)], n)
    x += 0.8 * _pluck("mandolin", [(0.18, "C5", 1.0, 0.6), (0.20, "E5", 1.0, 0.55), (0.22, "G5", 1.0, 0.55)], n)
    x += 0.10 * shimmer(n, r, 0.05, 0.42, 1.5)
    return air(x, -9, "courtyard", 0.6)


@sfx("check", -15)
def check(k):
    """Mi→La。短い2つの音で「見て」と知らせる。"""
    n = secs(0.62)
    x = 1.8 * _pluck("mandolin", [(0.0, "E5", 0.10, 0.82), (0.105, "A5", 0.42, 0.9)], n, top=True)
    x += 1.0 * _bars("vibes", [(0.0, "E5", 0.10, 0.75), (0.105, "A5", 0.40, 0.85)], n)
    x += 0.5 * _bars("marimba", [(0.0, "E4", 0.1, 0.8), (0.105, "A4", 0.3, 0.85)], n)
    place(x, perc.frame_drum(0.6, rng("check.d")), secs(0.105), 0.55)
    return air(x, -13, "courtyard", 0.4)


@sfx("turnaround", -15)
def turnaround(k):
    """形勢がひっくり返る。低い一打のあと、光が駆け上がる。"""
    r = rng("turnaround")
    n = secs(1.9)
    x = np.zeros(n)
    place(x, perc.frame_drum(0.95, r, "h"), 0, 1.0)
    x += 0.7 * _pluck("bass", [(0.0, "A1", 1.2, 0.85)], n)
    run = ["A4", "C5", "D5", "E5", "G5", "A5", "C6", "D6", "E6", "A6"]
    ts = 0.07 + 0.50 * (np.arange(len(run)) / (len(run) - 1)) ** 0.85
    x += 1.3 * _bars("glock", [(float(t), p, 0.9, 0.34 + 0.04 * i) for i, (t, p) in enumerate(zip(ts, run))], n)
    x += 0.9 * _pluck("pizz", [(float(t), p, 0.25, 0.40 + 0.03 * i) for i, (t, p) in enumerate(zip(ts[:7], run[:7]))], n)
    sw = winds.ensemble([Event(0.02, 0.62, midi(p), 0.7, "", {}) for p in ("A3", "E4", "A4", "E5")], n, "turn", players=4, attack=0.55, release=0.5).mean(axis=1)
    x += 0.35 * sw
    x += 0.10 * shimmer(n, r, 0.08, 0.60, 1.5)
    return air(x, -9, "courtyard", 0.5)


@sfx("mate", -11.5, punch=1.2)
def mate(k):
    """詰み。どちらが勝っても似合うよう、3度を含まない開いた和音（5度の積み重ね）の鐘。"""
    r = rng("mate")
    n = secs(2.7)
    x = np.zeros(n)
    place(x, _knock(r, 0.8), 0, 0.5)
    place(x, perc.frame_drum(1.0, r), 0, 1.0)
    t = np.arange(n) / SR
    x += 0.40 * np.sin(TAU * np.cumsum(65.4 + 34 * np.exp(-t / 0.03)) / SR) * np.exp(-t / 0.26) * smoothstep(t / 0.003)
    x += 0.8 * _pluck("bass", [(0.0, "C2", 2.0, 0.95)], n)
    x += 0.7 * _pluck("guitar", [(0.012, "C3", 2.2, 0.8), (0.03, "G3", 2.2, 0.75), (0.048, "D4", 2.2, 0.75), (0.066, "G4", 2.2, 0.75)], n)
    for p, v, d in (("C5", 0.62, 0.0), ("G5", 0.55, 0.01), ("C4", 0.62, 0.0)):
        place(x, mallets.bell(midi(p), 2.6, v, rng("mate", p)), secs(d), 1.7)
    x += 2.0 * _bars("glock", [(0.10, "G5", 1.6, 0.55), (0.19, "C6", 1.6, 0.6), (0.28, "D6", 1.6, 0.5), (0.37, "G6", 1.4, 0.42)], n)
    x += 0.22 * shimmer(n, r, 0.05, 0.40, 2.1)
    return air(x, -8, "courtyard", 0.6)


@sfx("illegal", -20, punch=1.4)
def illegal(k):
    """「とんとん」。叱らずに、そこは行けないよと教える。"""
    r = rng("illegal")
    n = secs(0.34)
    a = [(418, 0.070, 0), (690, 0.050, -4), (1180, 0.034, -6), (1900, 0.018, -13)]
    x = strike(n, a, 0.9, r, 0.0)
    place(x, strike(n, _scale(a, 0.89), 1.0, r, 0.0), secs(0.105), 0.9)
    return air(x, -16)


def _tick(r, f=1.0):
    n = secs(0.09)
    body = [(640 * f, 0.022, -4), (1180 * f, 0.018, 0), (2050 * f, 0.014, -3), (3150 * f, 0.010, -8), (4400 * f, 0.007, -14)]
    x = strike(n, body, 0.35, r, 0.004)
    place(x, strike(n, _scale(body, 0.93), 0.4, r, 0.004), secs(0.011), 0.55)
    return x


@sfx("clock_tick", -30)
def clock_tick(k):
    return air(_tick(rng("tick")), -20, tail=0.1)


@sfx("clock_low", -20)
def clock_low(k):
    """残り時間わずか。チク・タクに小さな鐘が混じる。"""
    r = rng("clock_low")
    n = secs(0.55)
    x = np.zeros(n)
    place(x, _tick(r, 1.05), 0, 1.0)
    place(x, _tick(r, 0.80), secs(0.16), 1.0)
    x += 0.9 * _bars("vibes", [(0.0, "E5", 0.12, 0.5), (0.16, "E5", 0.30, 0.62)], n)
    return air(x, -14)
