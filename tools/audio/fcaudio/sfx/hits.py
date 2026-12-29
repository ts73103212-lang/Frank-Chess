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
