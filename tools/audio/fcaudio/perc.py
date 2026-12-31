"""小さな打楽器。タンバリン、シェイカー、ブラシ、手拍子、枠太鼓、木片、チェス時計、大太鼓。"""

from __future__ import annotations

from functools import lru_cache

import numpy as np
from scipy import signal

from .core import SR, colored, decay, eq, fades, modal, pan, place, rng, secs, smoothstep


def _resonate(x, freqs, t60s, gains):
    """細かい衝突の列 x を、金属や木の共鳴に通す。"""
    y = np.zeros(len(x))
    for f, t, g in zip(freqs, t60s, gains):
        rr = np.exp(-6.9078 / (t * SR))
        w = 2 * np.pi * f / SR
        y += g * signal.lfilter([1 - rr], [1, -2 * rr * np.cos(w), rr * rr], x) * np.sin(w)
    return y


def _grains(n, rate_env, r, amp_env=None):
    """密度 rate_env (個/秒) で降る、ばらばらな大きさの粒。"""
    hit = r.random(n) < rate_env / SR
    a = r.exponential(1.0, n) * r.choice([-1, 1], n) * hit
    return a * (amp_env if amp_env is not None else 1.0)


def jingles(n, rate, amp, r, lo=4600, hi=10500, count=16):
    f = np.sort(r.uniform(lo, hi, count))
    t = r.uniform(0.05, 0.16, count) * (6500 / f) ** 0.4
    g = r.uniform(0.5, 1.0, count) * (6500 / f) ** 0.3
    x = _resonate(_grains(n, rate, r, amp), f, t, g)
    return eq(x, ("hp", 3600, 0.7), ("lp", 11500, 0.7)) * 14


def tambourine(vel, r, art=""):
    """'s' を付けると振るだけ、無印は手のひらで打つ。"""
    n = secs(0.42)
    t = np.arange(n) / SR
    if "s" in art:
        amp = smoothstep(t / 0.018) * np.exp(-t / 0.035)
        x = jingles(n, 2600 * np.exp(-t / 0.04) + 40, amp, r) * 0.55
    else:
        amp = np.exp(-t / 0.055) + 0.25 * np.exp(-t / 0.13)
        x = jingles(n, 3600 * np.exp(-t / 0.03) + 260 * np.exp(-t / 0.12), amp, r) * 0.75
        d = 1 + r.normal(0, 0.02)
        skin = modal(n, [(232 * d, 0.13, 0), (371 * d, 0.09, -4), (497 * d, 0.07, -7), (640 * d, 0.05, -10)])
        slap = eq(r.standard_normal(n) * np.exp(-t / 0.005), ("bp", 1250, 0.7))
        x = x + 0.30 * skin + 0.35 * slap
    return x * 10 ** ((vel - 1) * 24 / 20)


def shaker(vel, r, art=""):
    """小さな粒の入った筒。'b' は戻りの軽い振り。"""
    n = secs(0.20)
    t = np.arange(n) / SR
    rise = 0.030 if "b" in art else 0.020
    amp = smoothstep(t / rise) * np.exp(-np.maximum(t - rise, 0) / (0.022 if "b" in art else 0.028))
    x = _grains(n, 9000 * amp + 1, r, amp)
    x = _resonate(x, [5200, 7100, 9300], [0.0045, 0.0035, 0.003], [1.0, 0.8, 0.5])
    return eq(x, ("hp", 3000, 0.7), ("lp", 11000)) * 7.5 * 10 ** ((vel - 1) * 24 / 20)


def brush(vel, r, art=""):
    """'~' は皮をなでる音、無印は軽く落とす音。"""
    if "~" in art:
        n = secs(0.42)
        t = np.arange(n) / SR
        amp = np.sin(np.pi * np.clip(t / 0.36, 0, 1)) ** 1.4 * (0.8 + 0.2 * np.sin(2 * np.pi * 21 * t + r.uniform(0, 6)))
        x = eq(colored(n, r, -2.5, 700, 8500), ("pk", 2400, 2, 0.7), ("hs", 6000, -5)) * amp * 0.16
    else:
        n = secs(0.26)
        t = np.arange(n) / SR
        amp = smoothstep(t / 0.0025) * (np.exp(-t / 0.018) + 0.30 * np.exp(-t / 0.06))
        x = eq(colored(n, r, -2.0, 500, 9000), ("hs", 6000, -5)) * amp * 0.34
        x += 0.30 * modal(n, [(186, 0.10, 0), (308, 0.07, -5), (422, 0.05, -9)])
    return x * 10 ** ((vel - 1) * 24 / 20)


def clap(vel, r, art="", people=5):
    """数人の手拍子。手の大きさで音色が違い、ほんの少しずつずれる。"""
    n = secs(0.36)
    out = np.zeros(n)
    for k in range(people):
        m = secs(0.12)
        t = np.arange(m) / SR
        f = r.uniform(820, 1650)
        x = r.standard_normal(m) * (np.exp(-t / 0.0045) + 0.12 * np.exp(-t / 0.022))
        y = eq(x, ("bp", f, 1.6)) + 0.45 * eq(x, ("bp", f * 2.1, 1.4)) + 0.12 * eq(x, ("hp", 4000))
        at = abs(r.normal(0, 0.0075)) if k else 0.0
        place(out, y * r.uniform(0.6, 1.0), secs(at))
    return eq(out, ("hp", 420), ("hs", 5200, -5)) / np.sqrt(people) * 1.9 * 10 ** ((vel - 1) * 20 / 20)


def frame_drum(vel, r, art=""):
    """枠太鼓。無印はまん中、'k' は縁を軽く。'h' は心音のように丸い低音。"""
    n = secs(0.75)
    t = np.arange(n) / SR
    d = 1 + r.normal(0, 0.006)
    if "k" in art:
        x = modal(n, [(286 * d, 0.10, 0), (430 * d, 0.09, -2), (610 * d, 0.06, -5), (905 * d, 0.04, -9)])
        x += 0.5 * eq(r.standard_normal(n) * np.exp(-t / 0.004), ("bp", 1700, 0.7))
        x *= 0.42
    else:
        low = 66 if "h" in art else 88
        # 強く打つほど張りが増し、高いところから落ちて止まる
        f = low * d * (1 + (0.32 + 0.2 * vel) * np.exp(-t / 0.022))
        ph = 2 * np.pi * np.cumsum(f) / SR
        body = np.sin(ph) * np.exp(-t / (0.12 if "h" in art else 0.105))
        up = 0.42 * np.sin(ph * 1.59 + 0.3) * np.exp(-t / 0.055) + 0.30 * np.sin(ph * 2.14 + 1.0) * np.exp(-t / 0.045) + 0.22 * np.sin(ph * 2.92) * np.exp(-t / 0.032)
        skin = eq(r.standard_normal(n) * np.exp(-t / 0.006), ("bp", 480 if "h" in art else 820, 0.7))
        x = body + up * (0.9 if "h" in art else 1.0) + (0.45 if "h" in art else 0.7) * vel * skin
        x *= smoothstep(t / (0.004 if "h" in art else 0.0015)) * 0.62
        # 小さなスピーカーでも「トン」と分かるよう、軽くひずませて倍音を作る。基音の太さはそのまま残す
        edge = eq(np.tanh(x * 5) * np.exp(-t / 0.05), ("hp", 230, 0.7), ("lp", 1500, 0.7))
        x += (1.7 if "h" in art else 0.9) * edge
    return fades(x, 0, 0.12) * 10 ** ((vel - 1) * 22 / 20)


def wood(vel, r, art="", f=760.0):
    """小さな木片。'l' は低いほう。"""
    n = secs(0.16)
    f = f * (0.74 if "l" in art else 1.0) * (1 + r.normal(0, 0.004))
    x = modal(n, [(f, 0.055, 0), (f * 1.47, 0.035, -8), (f * 2.72, 0.022, -13), (f * 4.1, 0.012, -20)])
    k = secs(0.004)
    place(x, eq(r.standard_normal(k) * decay(k, 0.004), ("bp", 2200, 0.7)), 0, 0.12)
    return x * 0.5 * 10 ** ((vel - 1) * 22 / 20)


def tick(vel, r, art=""):
    """曲の中のチェス時計。無印が「チク」、'l' は少し低い「タク」。本物の時計の効果音と聞き違えないよう、軽く高めに作る。"""
    n = secs(0.12)
    f = (0.98 if "l" in art else 1.22) * (1 + r.normal(0, 0.004))
    x = np.zeros(n)
    for at, g, k in ((0.0, 1.0, 1.0), (0.011, 0.5, 0.93)):  # 爪が歯をはずれ、次の歯に当たる
        m = n - secs(at)
        y = modal(m, [(640 * f * k, 0.026, -5), (1180 * f * k, 0.022, 0), (2050 * f * k, 0.016, -4), (3150 * f * k, 0.010, -9), (4400 * f * k, 0.007, -15)])
        y[: secs(0.0004)] *= np.linspace(0, 1, secs(0.0004))
        place(x, y, secs(at), g)
    return x * 0.5 * 10 ** ((vel - 1) * 22 / 20)


_TIMPANI = {"g": 49.0, "a": 55.0, "c": 65.4, "d": 73.4, "e": 82.4, "f": 87.3, "fs": 46.25, "gs": 51.91, "bb": 58.27, "bn": 61.74, "cs": 69.30, "ds": 77.78}


def timpani(vel, r, art="d"):
    """やわらかいばちの大太鼓。基音・5度・オクターブの並びで、音程が分かる。art は音名（低い Sol から Fa まで）。"""
    n = secs(2.2)
    d = 1 + r.normal(0, 0.002)
    f = _TIMPANI[art or "d"]
    x = modal(n, [(f * d, 1.5, 0), (f * 1.5 * d, 1.1, -5), (f * 1.99 * d, 0.8, -8), (f * 2.44 * d, 0.55, -13), (f * 2.9 * d, 0.4, -16), (f * 4.3 * d, 0.16, -20)])
    k = secs(0.05)
    thud = eq(r.standard_normal(k) * np.exp(-np.arange(k) / (0.010 * SR)), ("bp", 260, 0.6))
    place(x, thud, 0, 0.30 * vel)
    a = secs(0.006)
    x[:a] *= smoothstep(np.linspace(0, 1, a))
    # スマホの小さなスピーカーのために、出だしだけ倍音を足す
    t = np.arange(n) / SR
    edge = eq(np.tanh(x * 3.5) * np.exp(-t / 0.10), ("hp", 180, 0.7), ("lp", 900, 0.7))
    return fades(x * 0.5 + 0.7 * edge, 0, 0.4) * 10 ** ((vel - 1) * 24 / 20)


KINDS = {"tambourine": tambourine, "shaker": shaker, "brush": brush, "clap": clap, "drum": frame_drum, "wood": wood, "tick": tick, "timpani": timpani}


@lru_cache(maxsize=None)
def _hit(kind, art, level, var):
    return KINDS[kind](level / 12, rng(kind, art, level, var), art)


def play(kind: str, events, n: int, at: float = 0.0, scatter=0.0) -> np.ndarray:
    """同じ強さでも5通りの音を回して、機械的な繰り返しに聞こえないようにする。"""
    out = np.zeros((n, 2))
    r = rng("perc", kind, len(events))
    last = -1
    for e in events:
        v = int(r.integers(0, 5))
        if v == last:
            v = (v + 1) % 5
        last = v
        lv = max(1, min(12, int(round(e.vel * 12))))
        x = _hit(kind, "".join(c for c in e.art if c not in "'>_"), lv, v)
        place(out, pan(x, at + r.uniform(-scatter, scatter)), secs(e.t), 10 ** ((e.vel - lv / 12) * 22 / 20))
    return out
