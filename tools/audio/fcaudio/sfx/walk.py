"""フランクの足音。肉球なので、靴よりずっとやわらかい。"""

from __future__ import annotations

import numpy as np

from ..core import SR, TAU, eq, place, rng, secs, smoothstep
from . import air, sfx
from .hits import grains, puff, strike, sweep_noise


def _paw(r, k=1.0, claw=True):
    """肉球の「ぽて」。最後にごく小さく爪が触れる。"""
    n = secs(0.13)
    x = strike(n, [(172 * k, 0.046, -11), (275 * k, 0.040, -8), (460 * k, 0.032, -3), (770 * k, 0.024, -2), (1240 * k, 0.016, -6)], 1.0, r, 0.03)
    x += 0.09 * puff(n, r, 500, 2600, 0.002, 0.011)
    if claw:
        for i in range(r.integers(1, 3)):
            c = strike(secs(0.02), [(3300 * r.uniform(0.9, 1.1), 0.006, 0), (4700 * r.uniform(0.9, 1.1), 0.004, -4)], 0.18, r)
            place(x, c, secs(0.004 + 0.007 * i + r.uniform(0, 0.003)), 0.05)
    return x


@sfx("step_stone", -35, count=4, punch=1.6)
def step_stone(k):
    r = rng("step_stone", k)
    return air(_paw(r, (1.0, 1.08, 0.94, 1.13)[k]), -17, tail=0.12)


def _blade(r):
    m = secs(r.uniform(0.004, 0.012))
    f = r.uniform(1800, 6200)
    return eq(r.standard_normal(m) * np.hanning(m), ("bp", f, 1.4))


@sfx("step_grass", -37, count=2, punch=1.3)
def step_grass(k):
    r = rng("step_grass", k)
    n = secs(0.20)
    t = np.arange(n) / SR
    e = smoothstep(t / 0.006) * np.exp(-t / 0.045)
    x = 0.30 * grains(n, r, 1500 * e, _blade) + 0.030 * eq(r.standard_normal(n), ("bp", 3000, 0.6)) * e
    place(x, _paw(r, 0.85, claw=False), 0, 0.55)
    return eq(x, ("hs", 6000, -4))


@sfx("hop", -28, punch=1.2)
def hop(k):
    """ぴょん。地面をけって、毛がふわっと鳴る。"""
    r = rng("hop")
    n = secs(0.26)
    t = np.arange(n) / SR
    x = 0.6 * np.pad(_paw(r, 1.1), (0, n - secs(0.13)))
    f = 330 + 330 * smoothstep(t / 0.13)
    x += 0.26 * np.sin(TAU * np.cumsum(f) / SR) * smoothstep(t / 0.008) * np.exp(-t / 0.048)
    x += 0.32 * sweep_noise(n, r, 700 + 1500 * smoothstep(t / 0.14), 1.0) * np.sin(np.pi * np.clip(t / 0.19, 0, 1)) ** 1.6
    return air(x, -18, tail=0.1)


@sfx("land", -27, punch=1.7)
def land(k):
    """ぽてっ。前足、後ろ足の順に着地。"""
    r = rng("land")
    n = secs(0.30)
    x = np.zeros(n)
    place(x, _paw(r, 0.80), 0, 1.0)
    place(x, _paw(r, 0.90), secs(0.046), 0.75)
    x += 0.16 * puff(n, r, 400, 2600, 0.004, 0.030)
    return air(x, -17, tail=0.12)
