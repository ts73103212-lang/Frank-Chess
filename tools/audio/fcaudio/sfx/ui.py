"""画面の操作音。木と紙の手ざわりにそろえる。"""

from __future__ import annotations

import numpy as np

from ..core import SR, TAU, eq, place, rng, secs, smoothstep
from . import air, sfx
from .chess import _bars, _pluck
from .hits import grains, puff, strike, sweep_noise


def _tok(f, r, t60=0.055, contact=0.6):
    n = secs(0.14)
    return strike(n, [(f, t60, 0), (f * 2.76, t60 * 0.45, -12), (f * 5.2, t60 * 0.2, -20)], contact, r, 0.0)


@sfx("ui_tap", -25)
def ui_tap(k):
    r = rng("ui_tap")
    return air(_tok(784, r) + 0.25 * np.pad(_tok(392, r), (0, 0)), -20, tail=0.08)


@sfx("ui_toggle", -25)
def ui_toggle(k):
    r = rng("ui_toggle")
    x = np.zeros(secs(0.18))
    place(x, _tok(1046, r, 0.03, 0.4), 0, 0.7)
    place(x, _tok(784, r, 0.05, 0.5), secs(0.038), 1.0)
    return air(x, -20, tail=0.08)


def _paper(n, r, lo=1500, hi=5200, up=True):
    t = np.arange(n) / n
    f = lo * (hi / lo) ** (t if up else 1 - t)
    return sweep_noise(n, r, f, 0.8)


@sfx("ui_open", -23)
def ui_open(k):
    r = rng("ui_open")
    n = secs(0.40)
    x = 0.9 * _bars("marimba", [(0.0, "G4", 0.2, 0.7), (0.075, "C5", 0.3, 0.78)], n)
    m = secs(0.17)
    place(x, _paper(m, r) * np.sin(np.pi * np.arange(m) / m) ** 1.3, 0, 0.12)
    return air(x, -16)


@sfx("ui_back", -24)
def ui_back(k):
    r = rng("ui_back")
    n = secs(0.36)
    x = 0.9 * _bars("marimba", [(0.0, "C5", 0.2, 0.7), (0.07, "G4", 0.26, 0.7)], n)
    m = secs(0.15)
    place(x, _paper(m, r, up=False) * np.sin(np.pi * np.arange(m) / m) ** 1.3, 0, 0.09)
    return air(x, -16)


@sfx("page_turn", -23)
def page_turn(k):
    """紙の端をつまみ、しなって、ぱたりと落ちる。"""
    r = rng("page_turn")
    n = secs(0.62)
    t = np.arange(n) / SR
    f = np.interp(t, [0, 0.10, 0.26, 0.36, 0.62], [2600, 2000, 4300, 2400, 1300])
    e = np.interp(t, [0, 0.004, 0.05, 0.13, 0.25, 0.335, 0.345, 0.38, 0.55], [0, 0.55, 0.22, 0.45, 0.85, 0.45, 1.0, 0.28, 0.0])
    flutter = 1 + 0.45 * np.sin(TAU * np.cumsum(np.interp(t, [0, 0.3], [34, 62])) / SR)
    x = sweep_noise(n, r, f, 0.7) * e * flutter
    snap = lambda q: puff(secs(0.006), q, 1800, 8000, 0.0004, 0.0012)
    x += 0.25 * grains(n, r, 420 * e, snap)
    place(x, strike(secs(0.12), [(210, 0.05, 0), (420, 0.035, -4), (820, 0.02, -9)], 2.2, r), secs(0.338), 0.8)
    return air(eq(x, ("hs", 4500, -7)), -17)


@sfx("stamp", -17, punch=1.9)
def stamp(k):
    """ゴム印。とん、と押して、ぺたっと離れる。"""
    r = rng("stamp")
    n = secs(0.42)
    x = strike(n, [(122, 0.080, -8), (204, 0.072, -5), (330, 0.060, -2), (560, 0.046, 0), (930, 0.034, -1), (1550, 0.022, -6)], 0.7, r)
    x += 0.22 * puff(n, r, 500, 3800, 0.0008, 0.012)
    m = secs(0.05)
    peel = eq(r.standard_normal(m), ("bp", 2100, 1.0)) * np.sin(np.pi * np.arange(m) / m) ** 2
    place(x, peel, secs(0.155), 0.10)
    place(x, strike(secs(0.08), [(980, 0.02, 0), (1900, 0.012, -5)], 0.4, r), secs(0.196), 0.14)
    return air(x, -15)


@sfx("idea", -17)
def idea(k):
    """「ピコン」。耳がぴんと立つ。"""
    n = secs(0.75)
    t = np.arange(n) / SR
    x = 1.2 * _bars("glock", [(0.0, "G5", 0.07, 0.75), (0.085, "E6", 0.55, 0.85)], n)
    x += 0.7 * _pluck("pizz", [(0.0, "G5", 0.08, 0.7), (0.085, "E6", 0.2, 0.75)], n, top=True)
    # 1オクターブ下で、ほんの少し上へしゃくる柔らかい芯
    u = t - 0.085
    f = 659.3 * (1 - 0.12 * np.exp(-np.maximum(u, 0) / 0.012))
    x += 0.16 * np.sin(TAU * np.cumsum(f) / SR) * smoothstep(u / 0.004) * np.exp(-np.maximum(u, 0) / 0.07)
    return air(x, -13, "courtyard", 0.3)
