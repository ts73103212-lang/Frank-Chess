"""リフティング対決。革のボールの手応え、得意技、笛。曲はト長調なので、音程のある音も Sol の響きに合わせる。"""

from __future__ import annotations

import numpy as np

from .. import perc
from ..core import SR, TAU, eq, place, rng, secs, smoothstep, wander
from . import air, sfx
from .chess import _bars, _pluck, shimmer
from .hits import puff, strike, sweep_noise


def _ball(r, f=172, sag=0.55, t60=0.17, slap=0.5, slap_hz=1500, hollow=0.45):
    """空気の入った革球をける。沈みこむ低い「ボッ」＋革の「パッ」＋中の空気の響き。"""
    n = secs(0.42)
    t = np.arange(n) / SR
    fr = f * (1 + sag * np.exp(-t / 0.014))
    x = 0.62 * np.sin(TAU * np.cumsum(fr) / SR) * np.exp(-6.9 * t / t60) * smoothstep(t / 0.0012)
    x += 1.7 * hollow * strike(n, [(f * 2.35, 0.075, 0), (f * 3.4, 0.055, -2), (f * 4.9, 0.040, -5), (f * 7.1, 0.026, -9)], 0.7, r)
    x += slap * puff(n, r, slap_hz * 0.45, slap_hz * 2.4, 0.0006, 0.0085)
    return x


@sfx("kick_perfect", -14.5, punch=2.0)
def kick_perfect(k):
    """芯をとらえた快音。小さな鐘が光る。"""
    r = rng("kick_perfect")
    n = secs(0.80)
    x = np.zeros(n)
    place(x, _ball(r, 188, 0.7, 0.17, 0.75, 1750, 0.6), 0)
    x += 0.62 * _bars("glock", [(0.0, "D6", 0.5, 0.74), (0.045, "G6", 0.45, 0.60)], n)
    t = np.arange(n) / SR
    x += 0.10 * sweep_noise(n, r, 1200 + 2600 * np.clip(t / 0.22, 0, 1), 1.2) * np.sin(np.pi * np.clip(t / 0.26, 0, 1)) ** 2
    return air(x, -13)


@sfx("kick_great", -15.5, punch=2.0)
def kick_great(k):
    r = rng("kick_great")
    x = _ball(r, 176, 0.6, 0.17, 0.66, 1550, 0.66)
    x += 0.30 * _bars("marimba", [(0.0, "D5", 0.3, 0.7)], len(x))
    return air(x, -14)


@sfx("kick_good", -15.8, punch=1.8)
def kick_good(k):
    """ふわっと高く上がる、丸い音。"""
    r = rng("kick_good")
    x = _ball(r, 158, 0.45, 0.19, 0.40, 1200, 0.62)
    return air(x, -14)


@sfx("kick_bad", -16.2, punch=1.7)
def kick_bad(k):
    """芯を外した、べちっと湿った音。"""
    r = rng("kick_bad")
    n = secs(0.42)
    t = np.arange(n) / SR
    x = 0.7 * _ball(r, 124, 0.25, 0.10, 1.05, 1000, 0.52)
    wob = 236 * (1 - 0.22 * smoothstep(t / 0.12)) * (1 + 0.05 * np.sin(TAU * 24 * t))
    ph = TAU * np.cumsum(wob) / SR
    x += (0.24 * np.sin(ph) + 0.14 * np.sin(2.02 * ph)) * np.exp(-t / 0.045) * smoothstep(t / 0.002)
    place(x, puff(secs(0.08), r, 350, 1900, 0.001, 0.014), secs(0.034), 0.35)
    return air(x, -15)


@sfx("kick_whiff", -21)
def kick_whiff(k):
    """すかっ。"""
    r = rng("whiff")
    n = secs(0.32)
    t = np.arange(n) / SR
    f = np.interp(t, [0, 0.10, 0.30], [600, 1700, 520])
    e = smoothstep(t / 0.012) * np.sin(np.pi * np.clip((t + 0.03) / 0.30, 0, 1)) ** 1.6
    return air(sweep_noise(n, r, f, 1.5) * e, -17)


@sfx("ball_bounce", -18.5, punch=1.8)
def ball_bounce(k):
    """石畳でぽーん。"""
    r = rng("bounce")
    x = _ball(r, 138, 0.5, 0.15, 0.30, 1300, 0.75)
    return air(x, -14)


@sfx("special_ready", -17)
def special_ready(k):
    """得意技がたまった。Re Sol Si Re と灯がともる。"""
    r = rng("ready")
    n = secs(1.15)
    t = np.arange(n) / SR
    x = 1.1 * _bars("glock", [(0.0, "D5", 0.5, 0.5), (0.08, "G5", 0.5, 0.56), (0.16, "B5", 0.5, 0.62), (0.24, "D6", 0.8, 0.72)], n)
    x += 0.6 * _pluck("mandolin", [(0.0, "D4", 0.3, 0.5), (0.08, "G4", 0.3, 0.55), (0.16, "B4", 0.3, 0.6), (0.24, "D5", 0.6, 0.7)], n)
    x += 0.10 * shimmer(n, r, 0.0, 0.30, 0.95)
    x += 0.10 * sweep_noise(n, r, 500 * 6 ** np.clip(t / 0.32, 0, 1), 1.5) * np.sin(np.pi * np.clip(t / 0.36, 0, 1)) ** 2
    return air(x, -11, "courtyard", 0.3)


@sfx("special_frank", -17)
def special_frank(k):
    """くるくる回転シュート。風切り音が回りながら速くなる。"""
    r = rng("sp_frank")
    n = secs(1.05)
    t = np.arange(n) / SR
    spin = np.cumsum(np.interp(t, [0, 0.75], [7, 19])) / SR
    w = 0.5 + 0.5 * np.sin(TAU * spin - 0.6)
    f = (650 + 900 * np.clip(t / 0.8, 0, 1)) * (0.75 + 0.75 * w)
    e = smoothstep(t / 0.015) * np.interp(t, [0, 0.15, 0.72, 1.0], [0.55, 0.7, 1.0, 0.0])
    x = sweep_noise(n, r, f, 2.2) * e * (0.25 + 0.95 * w**1.5)
    tone = np.sin(TAU * np.cumsum(294 * 2 ** (np.clip(t / 0.75, 0, 1) * 1.0) * (1 + 0.018 * (w - 0.5))) / SR)
    x += 0.10 * tone * e * (0.4 + 0.6 * w)
    place(x, _ball(r, 180, 0.6, 0.14, 0.5), 0, 0.55)
    return air(x, -14)


@sfx("special_daniele", -17)
def special_daniele(k):
    """緩急。ゆっくりためて、最後だけ鋭く抜ける。"""
    r = rng("sp_dan")
    n = secs(1.20)
    t = np.arange(n) / SR
    place_ = 0.74
    slow = np.sin(np.pi * np.clip(t / 0.80, 0, 1)) ** 1.2 * 0.85
    x = sweep_noise(n, r, 330 + 180 * np.sin(np.pi * np.clip(t / 0.8, 0, 1)), 1.6) * slow
    u = np.clip(t - place_, 0, None)
    fast = smoothstep(u / 0.018) * np.exp(-np.maximum(u - 0.03, 0) / 0.065)
    x += 1.2 * sweep_noise(n, r, np.interp(u, [0, 0.05, 0.3], [1100, 3300, 1200]), 1.3) * fast
    x += 0.13 * np.sin(TAU * np.cumsum(147 * (1 + 0.5 * smoothstep(u / 0.05))) / SR) * (slow / 0.85 * 0.9 + fast)
    place(x, _ball(r, 150, 0.4, 0.18, 0.3), 0, 0.50)
    return air(x, -14)


@sfx("point", -16)
def point(k):
    """1点。Sol と Re の澄んだ2音。"""
    n = secs(0.95)
    x = 1.3 * _bars("glock", [(0.0, "G5", 0.1, 0.7), (0.10, "D6", 0.7, 0.80)], n)
    x += 0.5 * _pluck("mandolin", [(0.0, "G4", 0.1, 0.6), (0.10, "D5", 0.4, 0.7)], n)
    place(x, perc.tambourine(0.6, rng("point")), secs(0.10), 0.10)
    return air(x, -12, "courtyard", 0.2)


@sfx("whistle_start", -18)
def whistle_start(k):
    """主審の笛ふう。短く、耳に痛くない高さで。"""
    r = rng("whistle_start")
    n = secs(0.52)
    t = np.arange(n) / SR
    d = 0.40
    e = smoothstep(t / 0.012) * smoothstep((d - t) / 0.05)
    # 玉が転がって音がふるえる
    trill = 0.5 + 0.5 * np.sin(TAU * np.cumsum(31 + 3 * wander(n, r, 6)) / SR)
    f = 1760 * (1 - 0.05 * np.exp(-t / 0.02)) * (1 + 0.028 * trill)
    ph = TAU * np.cumsum(f) / SR
    ph2 = TAU * np.cumsum(f * 1.062) / SR
    x = (np.sin(ph) + 0.55 * np.sin(ph2) + 0.10 * np.sin(2 * ph)) * e * (0.55 + 0.45 * trill)
    x += 0.55 * eq(r.standard_normal(n), ("bp", 2000, 1.4)) * e * (0.6 + 0.4 * trill)
    return air(eq(x, ("hs", 3200, -6)), -11, "courtyard", 0.2)
