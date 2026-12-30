"""ぶつかる音の共通部品。接触時間（やわらかいほど長い）と、ぶつかった物のモードで作る。"""

from __future__ import annotations

import numpy as np
from scipy import signal

from ..core import SR, _rbj, eq, modal, place, secs, smoothstep


def strike(n, spec, contact_ms, r, jitter=0.02):
    """spec = [(Hz, T60秒, dB), …] の物を、contact_ms の半正弦の力でたたく。"""
    spec = [(f * (1 + r.normal(0, jitter)), t * r.uniform(0.9, 1.1), g + r.normal(0, 0.8)) for f, t, g in spec]
    ir = modal(n, spec)
    k = max(3, secs(contact_ms / 1000))
    f = np.sin(np.pi * (np.arange(k) + 0.5) / k)
    f /= f.sum()
    return signal.fftconvolve(ir, f)[:n]


def puff(n, r, lo, hi, attack, decay):
    """帯域を絞った短い息のような雑音。"""
    t = np.arange(n) / SR
    e = smoothstep(t / max(attack, 1e-4)) * np.exp(-np.maximum(t - attack, 0) / decay)
    return eq(r.standard_normal(n), ("hp", lo, 0.7), ("lp", hi, 0.7)) * e


def sweep_noise(n, r, f_of_t, q=1.2, block=64):
    """中心周波数が動く帯域雑音（風切り音）。"""
    x = r.standard_normal(n)
    y = np.zeros(n)
    z = np.zeros((1, 2))
    for i in range(0, n, block):
        s = _rbj("bp", float(np.clip(f_of_t[min(i, n - 1)], 40, 16000)), q, 0)[None, :]
        y[i : i + block], z = signal.sosfilt(s, x[i : i + block], zi=z)
    return y


def grains(n, r, density, make, gain=None):
    """density(秒あたりの個数の配列) にしたがって make(r) の小さな音をばらまく。"""
    out = np.zeros(n)
    at = np.nonzero(r.random(n) < density / SR)[0]
    for i in at:
        g = r.exponential(1.0) * (1.0 if gain is None else gain[i])
        place(out, make(r), int(i), g)
    return out


def grind(n, r, move, size=1.0, deep=1.3):
    """重い石が石の上をすべる音。move は1サンプルごとの動きの速さ (0..1)、size が大きいほど低い。deep は地鳴りの量。

    面のざらざらが、ひっかかっては外れる。低いうなりは地面へ、中くらいの「ごりごり」は石の角へ、細かい粒は砂へ割り当てる。
    スマホの小さなスピーカーに残るのは、まん中の「ごりごり」。
    """
    move = np.clip(move, 0, 1)
    # ひっかかり: 速く動くほど細かくなる。大きさはばらばら
    slip = np.zeros(n)
    at = np.nonzero(r.random(n) < (14 + 56 * move) / SR)[0]
    slip[at] = r.exponential(1.0, len(at)) * (0.35 + 0.65 * move[at])
    slip = signal.lfilter([1], [1, -np.exp(-1 / (0.019 * size * SR))], slip)
    slip = eq(slip, ("lp", 90, 0.6))  # 角を丸めて、ぷちぷちを「ごりごり」にする
    slip /= np.abs(slip).max() + 1e-9
    e = move**0.8
    f = 1 / size
    low = eq(r.standard_normal(n), ("hp", 42 * f, 0.7), ("lp", 190 * f, 0.7)) * e * (0.55 + 0.9 * slip)
    mid = eq(r.standard_normal(n), ("hp", 230 * f, 0.7), ("lp", 1300 * f, 0.6), ("pk", 410 * f, 6, 1.6), ("pk", 760 * f, 4, 1.8)) * e * (0.12 + 1.9 * slip)
    sand = grains(n, r, 170 * move, lambda q: eq(q.standard_normal(secs(0.007)) * np.hanning(secs(0.007)), ("bp", q.uniform(1500, 4200), 1.2)))
    x = deep * low + 1.5 * mid + 0.30 * sand
    return x / np.abs(x).max()


def thud(n, r, size=1.0):
    """重い石が落ち着く「ずん」。地面のふるえに、角と角の当たる中くらいの音を重ねる（こちらはスマホでも聞こえる）。"""
    f = 1 / size
    x = strike(n, [(58 * f, 0.55, 0), (94 * f, 0.36, -3), (151 * f, 0.24, -5), (263 * f, 0.15, -7)], 5.0 * size, r)
    y = strike(n, [(240 * f, 0.10, -2), (410 * f, 0.080, 0), (690 * f, 0.060, -1), (1150 * f, 0.036, -6)], 1.0, r)
    x = x / np.abs(x).max() + 0.95 * y / np.abs(y).max() + 0.12 * puff(n, r, 160, 1500, 0.004, 0.050)
    return x / np.abs(x).max()
