"""声の合成。のど（声門の振動と息）を口の共鳴（フォルマント）に通す。

犬の「ワン」も、会話の「ぷ」という合図も、観客のざわめきも同じ仕組み。言葉は一切しゃべらない。
"""

from __future__ import annotations

import math

import numpy as np
from numba import njit

from ..core import SR, TAU, secs, smoothstep, wander

# 母音ごとの共鳴 (F1, F2, F3)。大人の男声の目安
VOWELS = {
    "a": (760, 1250, 2550),
    "e": (480, 1850, 2550),
    "i": (300, 2200, 2950),
    "o": (480, 880, 2450),
    "u": (330, 780, 2350),
    "O": (600, 920, 2500),  # 「オー」と開いた o
    "A": (820, 1400, 2650),
}


@njit(cache=True, fastmath=True)
def _formant(f0, amp, breath, F, B, G, noise):
    n = len(f0)
    nf = F.shape[0]
    y1 = np.zeros(nf)
    y2 = np.zeros(nf)
    c = np.zeros(nf)
    r2 = np.zeros(nf)
    a = np.zeros(nf)
    out = np.zeros(n)
    ph = 0.0
    lp = 0.0
    two_pi = 2 * math.pi
    sr = 44100.0
    for i in range(n):
        if (i & 31) == 0:
            for k in range(nf):
                f = min(max(F[k, i], 60.0), 9000.0)
                r = math.exp(-math.pi * B[k] / sr)
                w = two_pi * f / sr
                c[k] = 2 * r * math.cos(w)
                r2[k] = r * r
                a[k] = (1 - r) * math.sqrt(1 - 2 * r * math.cos(2 * w) + r * r) * G[k]
        dt = f0[i] / sr
        ph += dt
        if ph >= 1.0:
            ph -= 1.0
        # 折り返しの出ない のこぎり波（PolyBLEP）
        s = 2 * ph - 1
        if ph < dt:
            q = ph / dt
            s -= q + q - q * q - 1
        elif ph > 1 - dt:
            q = (ph - 1) / dt
            s -= q * q + q + q + 1
        lp += 0.45 * (s - lp)
        # 息は声門が開いている間に強くなる
        nz = noise[i] * breath[i] * (0.6 + 0.4 * (1 - ph))
        src = lp * amp[i] + nz
        v = 0.0
        for k in range(nf):
            y = a[k] * src + c[k] * y1[k] - r2[k] * y2[k]
            y2[k] = y1[k]
            y1[k] = y
            v += y
        out[i] = v
    return out


def speak(f0, amp, breath, F, r, bw=(90, 110, 160, 220), gain=(1.0, 0.75, 0.42, 0.22)):
    """f0, amp, breath は1サンプルごとの配列。F は [F1, F2, F3(, F4)] の配列。"""
    n = len(f0)
    F = [np.broadcast_to(np.asarray(f, float), (n,)) for f in F]
    if len(F) < 4:
        F.append(F[2] * 1.38)
    sign = np.array([1, -1, 1, -1.0])  # 隣の共鳴の間に谷を作らない
    return _formant(np.asarray(f0, float), np.asarray(amp, float), np.asarray(breath, float), np.array(F), np.array(bw, float), np.array(gain) * sign, r.standard_normal(n))


def babble(seconds, r, pitch, size=1.0, rate=4.6, lively=0.18, vowels="aeiouO", rest=0.18, loop=True):
    """意味のないおしゃべり1人ぶん。size は体の大きさ（小さいほど共鳴が高い）。

    loop=True なら終わりが頭につながる。
    """
    n = secs(seconds)
    f0 = np.zeros(n)
    amp = np.zeros(n)
    br = np.zeros(n)
    F = np.zeros((3, n))
    marks = []
    t = 0.0
    phrase = r.uniform(0.8, 2.0)
    while t < seconds - 0.08:
        d = float(np.clip(r.normal(1 / rate, 0.05), 0.09, 0.42))
        silent = phrase <= 0
        if silent:
            d = r.uniform(0.15, 0.55) * (1 + rest)
            phrase = r.uniform(0.7, 2.2)
        phrase -= d
        marks.append((t, min(d, seconds - t), silent, VOWELS[r.choice(list(vowels))], r.normal(0, lively)))
        t += d
    m = len(marks)
    tt = np.arange(n) / SR
    # 母音から母音へなめらかに口の形を移す。境目では一瞬すぼむ（子音のかわり）
    cs = np.array([a + d / 2 for a, d, *_ in marks])
    ext = np.concatenate([[cs[-1] - seconds], cs, [cs[0] + seconds]])
    for k in range(3):
        v = np.array([mk[3][k] * (1 + r.normal(0, 0.04)) for mk in marks]) / size
        F[k] = np.interp(tt, ext, np.concatenate([[v[-1]], v, [v[0]]]))
    p = np.array([mk[4] for mk in marks])
    f0 = pitch * 2 ** (np.interp(tt, ext, np.concatenate([[p[-1]], p, [p[0]]])))
    for a, d, silent, _, _ in marks:
        i, j = secs(a), min(n, secs(a + d))
        u = np.linspace(0, 1, max(j - i, 1), endpoint=False)
        if silent:
            continue
        g = r.uniform(0.65, 1.0)
        amp[i:j] = g * np.sin(np.pi * np.clip(u, 0, 1)) ** 0.55
        if r.random() < 0.35:  # s や t のような息
            q = min(j - i, secs(0.05))
            br[i : i + q] += 0.5 * np.sin(np.pi * np.arange(q) / q)
    f0 = f0 * (1 + 0.010 * wander(n, r, 9))
    # 端で音量が 0 になるので、位相がつながらなくてもプチッと鳴らない
    return speak(f0, amp, 0.05 * amp + 0.5 * br, F, r)


def shout(seconds, r, pitch, vowel, size=1.0, contour=((0, -2), (0.2, 1), (1, -3)), attack=0.08, release=0.35, breath=0.12, to=None):
    """1人の「ワー」「あー」。contour は (割合, 半音) の音程の動き。"""
    n = secs(seconds)
    t = np.arange(n) / SR
    u = t / seconds
    xs, ys = zip(*contour)
    semi = np.interp(u, xs, ys) + 0.25 * wander(n, r, 5) + 0.18 * np.sin(TAU * r.uniform(5, 6.5) * t + r.uniform(0, 6)) * smoothstep((u - 0.3) / 0.3)
    f0 = pitch * 2 ** (semi / 12)
    e = smoothstep(t / attack) * smoothstep((seconds - t) / release)
    e *= 1 + 0.10 * wander(n, r, 7)
    a, b = np.array(VOWELS[vowel]), np.array(VOWELS[to or vowel])
    m = smoothstep((u - 0.45) / 0.4)
    F = [(a[k] * (1 - m) + b[k] * m) / size * (1 + 0.02 * wander(n, r, 3)) for k in range(3)]
    return speak(f0, e, e * breath, F, r)


def person(r):
    """(基本の声の高さ, 体の大きさ) をランダムに。子ども・女性・男性が混じる。"""
    k = r.random()
    if k < 0.25:
        return r.uniform(270, 360), r.uniform(0.74, 0.82)
    if k < 0.62:
        return r.uniform(185, 250), r.uniform(0.84, 0.90)
    return r.uniform(105, 160), r.uniform(0.96, 1.04)
