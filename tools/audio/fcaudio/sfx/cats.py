"""ねこたちの声。広場の子ねこティトと、門番の老ねこアドリアーノ。

犬の「ワン」と同じ声の合成 (vocal.py) を使う。ねこらしさは、鼻にかかった「ん」から口が開いて、また閉じるところにある。
"""

from __future__ import annotations

import numpy as np

from ..core import SR, TAU, eq, place, rng, secs, smoothstep, wander
from . import air, sfx
from .hits import puff
from .vocal import VOWELS, speak


def _mouth(u, path, size):
    """口の形を [(割合, 母音), …] の順に移していく。"""
    xs = [p for p, _ in path]
    return [np.interp(u, xs, [VOWELS[v][k] for _, v in path]) / size for k in range(3)]


def _even(x, want, win=0.022):
    """共鳴と基音がたまたま重なって大きくなった所をならし、want どおりの強弱にする。"""
    k = secs(win) | 1
    w = np.hanning(k)
    lv = np.sqrt(np.convolve(x**2, w / w.sum(), "same"))
    return x / (lv + 0.02 * lv.max()) * want


def _mew(r, dur, pitch, contour, path, size, attack=0.03, release=0.12, breath=0.06, roll=0.0, nose=0.10, shake=0.5):
    """「みゃあ」。contour は (割合, 半音)、nose は口が開くまでの割合、roll は巻き舌の深さ。"""
    n = secs(dur + 0.03)
    t = np.arange(n) / SR
    u = np.clip(t / dur, 0, 1)
    xs, ys = zip(*contour)
    semi = np.interp(u, xs, ys)
    k = secs(0.03)  # 折れ線の角を丸める
    semi = np.convolve(np.pad(semi, k, "edge"), np.hanning(2 * k + 1) / np.hanning(2 * k + 1).sum(), "same")[k:-k]
    f0 = pitch * 2 ** ((semi + 0.10 * shake * wander(n, r, 11) + 0.22 * shake * np.sin(TAU * 6.5 * t) * smoothstep((u - 0.45) / 0.3)) / 12)
    e = smoothstep(t / attack) * smoothstep((dur - t) / release)
    opened = smoothstep(u / max(nose, 1e-3)) * (0.55 + 0.45 * smoothstep((1 - u) / 0.35))
    F = _mouth(u, path, size)
    x = speak(f0, e, e * breath * (0.6 + 0.8 * opened), F, r, bw=(120, 170, 260, 360), gain=(1.0, 0.72, 0.34, 0.12))
    # 口を閉じている間は、鼻に抜けて高い音がこもる
    dull = eq(x, ("lp", 1100 / size**0.5, 0.7))
    x = _even(dull + (x - dull) * opened, e * (0.26 + 0.74 * opened))
    if roll:
        x = x * (1 - roll * (0.5 + 0.5 * np.sin(TAU * np.cumsum(25 + 2 * wander(n, r, 5)) / SR)) * (1 - 0.75 * smoothstep((u - 0.30) / 0.25)))
    return x / (np.abs(x).max() + 1e-9)


@sfx("meow", -20, count=3)
def meow(k):
    """1と2は小さなねこ（みゃあ・にゃ？）、3は大きな老ねこの、寝起きの「んにゃーお」。"""
    r = rng("meow", k)
    if k == 0:
        x = _mew(r, 0.40, 610, ((0, -4), (0.28, 1.5), (0.55, 0.5), (1, -6)), ((0, "u"), (0.16, "i"), (0.42, "a"), (0.75, "O"), (1, "u")), 0.62, nose=0.34)
    elif k == 1:
        x = _mew(r, 0.27, 680, ((0, -3), (0.35, -0.5), (0.7, 2), (1, 5)), ((0, "u"), (0.2, "i"), (0.55, "a"), (1, "A")), 0.60, release=0.09, nose=0.45)
    else:
        x = _mew(
            r, 0.86, 232, ((0, -5), (0.30, -1), (0.48, 1.5), (0.68, 0), (1, -7)), ((0, "u"), (0.30, "u"), (0.42, "e"), (0.58, "a"), (0.80, "o"), (1, "u")), 0.92,
            attack=0.07, release=0.26, breath=0.12, roll=0.72, nose=0.42, shake=0.35,
        )  # fmt: skip
        x = eq(x, ("hs", 3200, -4))
    return air(eq(x, ("hp", 150 if k == 2 else 260), ("pk", 3400, -3, 0.9), ("hs", 6000, -5)), -16)


@sfx("blip_tito", -26)
def blip_tito(k):
    """高くすばやい「みゃ」。口が開きながら跳ね上がり、少し鼻にかかる。"""
    r = rng("blip_tito")
    dur = 0.050
    n = secs(dur + 0.016)
    t = np.arange(n) / SR
    u = np.clip(t / dur, 0, 1)
    f0 = 800 * (1 + 0.20 * np.sin(np.pi * np.clip(u * 1.15, 0, 1)) - 0.06 * u)
    e = smoothstep(t / 0.004) * smoothstep((dur - t) / (dur * 0.55))
    F = _mouth(u, ((0, "i"), (0.45, "a"), (1, "A")), 0.66)
    x = speak(f0, e, e * 0.05, F, r, bw=(150, 200, 260, 340), gain=(1.0, 0.75, 0.34, 0.10))
    x = _even(x, e, 0.012)
    x = x / np.abs(x).max() + 0.24 * np.sin(TAU * np.cumsum(f0) / SR) * e
    return eq(x, ("hp", 420), ("pk", 1750, 4, 1.4), ("pk", 1000, -3, 1.2), ("hs", 4500, -7))


@sfx("blip_adriano", -28.5)
def blip_adriano(k):
    """低くまるい「むる」。のどを巻き舌のように鳴らしながら、ゆっくり下がる。"""
    r = rng("blip_adriano")
    dur = 0.098
    n = secs(dur + 0.02)
    t = np.arange(n) / SR
    u = np.clip(t / dur, 0, 1)
    f0 = 141 * (1 - 0.13 * smoothstep(u))
    e = smoothstep(t / 0.007) * smoothstep((dur - t) / (dur * 0.5))
    e = e * (1 - 0.55 * (0.5 - 0.5 * np.cos(TAU * 31 * t)))
    F = _mouth(u, ((0, "u"), (0.5, "O"), (1, "u")), 1.12)
    x = speak(f0, e, e * 0.03, F, r, bw=(120, 150, 240, 320), gain=(1.0, 0.65, 0.16, 0.05))
    x /= np.abs(x).max()
    ph = TAU * np.cumsum(f0) / SR
    x += (0.30 * np.sin(ph) + 0.34 * np.sin(2 * ph)) * e  # 2倍音の丸い芯。小さなスピーカーでも低いまま聞こえる
    return eq(x, ("hp", 95), ("pk", 520, 3, 1.0), ("hs", 2200, -8))


@sfx("purr", -29, punch=1.5, out_sr=24000, quality=7)
def purr(k):
    """ごろごろ。のどの奥が1秒に25回ほど開いては閉じる。吐くときは低く、吸うときは少し高く明るい。"""
    r = rng("purr")
    n = secs(2.15)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for a, d, rate, g, tone in ((0.0, 1.06, 24.5, 1.0, 1.0), (1.03, 1.02, 26.8, 0.74, 1.18)):
        at = a + 0.01
        while at < a + d:
            u = (at - a) / d
            v = g * float(smoothstep(u / 0.16) * smoothstep((1 - u) / 0.24)) * (1 + 0.14 * r.standard_normal())
            m = secs(0.034)
            q = np.arange(m) / SR
            hit = np.zeros(m)
            for f, tc, amp in ((96, 0.012, 0.7), (205, 0.010, 0.9), (430, 0.0075, 1.05), (820, 0.0055, 0.85), (1500, 0.0035, 0.42)):
                hit += amp * np.sin(TAU * f * tone * (1 + 0.02 * r.standard_normal()) * q) * np.exp(-q / tc)
            hit += 0.55 * eq(r.standard_normal(m), ("bp", 620 * tone, 0.6)) * np.exp(-q / 0.007)
            place(out, hit * smoothstep(q / 0.0016), secs(at), max(v, 0))
            at += 1 / rate * (1 + 0.035 * r.standard_normal())
        b = secs(d)
        w = np.sin(np.pi * np.arange(b) / b) ** 1.3
        place(out, eq(r.standard_normal(b), ("bp", 900 * tone, 0.5)) * w, secs(a), 0.030 * g)  # 息
    return air(eq(out * smoothstep((2.12 - t) / 0.08), ("hp", 70), ("hs", 2500, -6)), -19)


@sfx("hiss", -23)
def hiss(k):
    """「ふしゃっ」。びっくりして毛がふくらむ。怖くないよう、短く、最後は気の抜けた鼻息になる。"""
    r = rng("hiss")
    n = secs(0.62)
    t = np.arange(n) / SR
    spit = puff(n, r, 900, 5200, 0.0012, 0.011)
    e = smoothstep((t - 0.018) / 0.030) * (0.80 + 0.20 * np.exp(-(t - 0.05) / 0.05)) * smoothstep((0.36 - t) / 0.20)
    rush = eq(r.standard_normal(n), ("hp", 1300, 0.7), ("lp", 7000, 0.7), ("pk", 2700, 7, 1.6), ("pk", 4600, 4, 2.0)) * e * (1 + 0.20 * wander(n, r, 42))
    x = 0.9 * spit + 0.42 * rush
    # 声が少しだけ裏返る
    m = secs(0.15)
    u = np.linspace(0, 1, m)
    w = np.sin(np.pi * u) ** 0.8
    sq = speak(520 * (1 + 0.55 * np.sin(np.pi * u) ** 0.8), w, w * 0.4, _mouth(u, ((0, "i"), (0.5, "a"), (1, "e")), 0.62), r)
    place(x, sq / np.abs(sq).max(), secs(0.028), 0.16)
    # 「ふん」
    place(x, puff(secs(0.12), r, 350, 2100, 0.020, 0.026), secs(0.455), 0.30)
    return air(eq(x, ("hs", 6000, -6)), -17)
