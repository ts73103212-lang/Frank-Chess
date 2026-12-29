"""犬たちの声と、観客。"""

from __future__ import annotations

import numpy as np

from .. import perc
from ..core import SR, TAU, colored, db, eq, pan, place, rng, rms, secs, smoothstep, wander
from ..room import reverb
from . import air, sfx, wrap_place
from .vocal import VOWELS, babble, person, shout, speak


def _bark(r, dur, lo, hi, size, breath=0.22, rough=0.03, tail=0.05):
    """短く口を開いて閉じる「ワフ」。音程は跳ね上がってすぐ落ちる。"""
    n = secs(dur + tail + 0.03)
    t = np.arange(n) / SR
    u = np.clip(t / dur, 0, 1)
    f0 = lo + (hi - lo) * np.sin(np.pi * np.clip(u * 1.25, 0, 1) ** 0.75) ** 1.2 - (lo * 0.22) * smoothstep((u - 0.7) / 0.3)
    f0 = f0 * (1 + rough * wander(n, r, 70) * 0.6)
    opened = np.sin(np.pi * np.clip(u * 1.1, 0, 1)) ** 0.8
    F = [(430 + 520 * opened) / size, (950 + 700 * opened) / size, (2300 + 350 * opened) / size]
    a = smoothstep(t / 0.007) * (0.55 + 0.45 * smoothstep(t / 0.03)) * smoothstep((dur - t) / (dur * 0.45))
    b = breath * (a + 0.55 * np.exp(-0.5 * ((t - dur * 0.98) / 0.022) ** 2)) + 0.25 * np.exp(-t / 0.006)
    x = speak(f0, a, b, F, r, bw=(130, 160, 240, 320), gain=(1.0, 0.85, 0.40, 0.15))
    # 胸の響き
    chest = np.sin(TAU * np.cumsum(f0 * 0.5) / SR) * a * 0.05
    x = np.tanh((x / (np.abs(x).max() + 1e-9)) * 1.4) / np.tanh(1.4) + chest
    return eq(x, ("hp", 180), ("pk", 3000, -2.5, 0.9), ("hs", 5000, -5))


@sfx("woof_frank", -17, count=2)
def woof_frank(k):
    r = rng("woof_frank", k)
    x = _bark(r, (0.135, 0.115)[k], (395, 430)[k], (690, 760)[k], 0.80)
    return air(x, -16)


@sfx("woof_daniele", -17)
def woof_daniele(k):
    x = _bark(rng("woof_daniele"), 0.185, 205, 345, 1.02, breath=0.18)
    return air(x, -16)


def _blip(name, f, size, dur, vowel, breath, rise):
    r = rng(name)
    n = secs(dur + 0.02)
    t = np.arange(n) / SR
    f0 = f * (1 + rise * smoothstep(t / dur))
    e = smoothstep(t / 0.004) * smoothstep((dur - t) / (dur * 0.6))
    v = VOWELS[vowel]
    x = speak(f0, e, e * breath, [v[0] / size, v[1] / size, v[2] / size], r, bw=(140, 190, 260, 340), gain=(1.0, 0.6, 0.22, 0.08))
    x += 0.35 * np.abs(x).max() * np.sin(TAU * np.cumsum(f0) / SR) * e  # 丸い芯
    return x


@sfx("blip_frank", -26)
def blip_frank(k):
    """明るく小さい「ぷ」。再生側で少し速さを変えると、しゃべっているように聞こえる。"""
    return eq(_blip("blip_frank", 610, 0.72, 0.048, "a", 0.05, 0.10), ("hp", 300), ("hs", 4200, -6))


@sfx("blip_daniele", -28)
def blip_daniele(k):
    return eq(_blip("blip_daniele", 262, 0.98, 0.062, "O", 0.05, -0.05), ("hp", 170), ("hs", 3000, -7))


# ---------------------------------------------------------------- 観客


def _far(x, lp=5200):
    return eq(x, ("hp", 170), ("pk", 320, -2, 0.8), ("hs", lp, -7))


def _far_loop(x, lp=5200):
    """2周ぶん通して後半を使い、フィルタの立ち上がりを継ぎ目に残さない。"""
    return _far(np.concatenate([x, x]), lp)[len(x) :]


def _wet_loop(x, send, kind="courtyard"):
    """ループの継ぎ目でも響きが途切れないよう、2周ぶん響かせて後半を取る。"""
    n = len(x)
    w = reverb(np.concatenate([x, x]), kind)[n:]
    return x + w * db(send)


@sfx("crowd_loop_small", -31, stereo=True, loop=8.0, kbps=72)
def crowd_loop_small(k):
    """庭で見守る、数人の楽しげな気配。"""
    n = secs(8.0)
    out = np.zeros((n, 2))
    r = rng("crowd_small")
    for i in range(9):
        p, s = person(r)
        x = babble(8.0, rng("small", i), p, s, rate=r.uniform(3.8, 5.2), lively=0.20, rest=0.8)
        x = np.roll(x / (rms(x) + 1e-9), int(r.integers(0, n)))
        out += pan(x, r.uniform(-0.75, 0.75)) * r.uniform(0.5, 1.0)
    # くすくす笑いと、ときどきの「お」「わ」
    for i in range(5):
        q = rng("small.s", i)
        p, s = person(q)
        at = i * 1.6 + q.uniform(0, 0.9)
        if i % 2 == 0:
            for h in range(4):
                x = shout(0.13, q, p * 1.25 * 0.97**h, "a", s, contour=((0, 1), (1, -2)), attack=0.02, release=0.06, breath=0.5)
                wrap_place(out, pan(x / rms(x), q.uniform(-0.5, 0.5)) * (0.75 - 0.12 * h), secs(at + 0.17 * h))
        else:
            x = shout(0.42, q, p * 1.1, "O" if i == 1 else "A", s, contour=((0, -1), (0.35, 3), (1, -1)), attack=0.06, release=0.2)
            wrap_place(out, pan(x / rms(x), q.uniform(-0.6, 0.6)) * 0.8, secs(at))
    bed = np.column_stack([colored(n, rng("bed", c), -4, 200, 3500) for c in range(2)])
    return _far_loop(_wet_loop(out * 0.5 + 0.10 * bed, -3))


@sfx("crowd_loop_big", -26, stereo=True, loop=8.0, kbps=88)
def crowd_loop_big(k):
    """ラリーが続いて人が増えた広場。"""
    n = secs(8.0)
    out = np.zeros((n, 2))
    r = rng("crowd_big")
    for i in range(26):
        p, s = person(r)
        x = babble(8.0, rng("big", i), p * 1.12, s, rate=r.uniform(3.8, 5.6), lively=0.26, rest=0.35)
        x = np.roll(x / (rms(x) + 1e-9), int(r.integers(0, n)))
        out += pan(x, r.uniform(-0.95, 0.95)) * r.uniform(0.25, 0.75)
    # 途切れない「ワー」
    for i in range(16):
        q = rng("big.w", i)
        p, s = person(q)
        d = q.uniform(1.6, 3.0)
        x = shout(d, q, p * 1.35, q.choice(["a", "A", "O", "e"]), s, contour=((0, -2), (0.3, 1.5), (0.7, 0.5), (1, -2)), attack=0.5, release=0.9, breath=0.35)
        wrap_place(out, pan(x / rms(x), q.uniform(-0.9, 0.9)) * q.uniform(0.35, 0.7), int(q.integers(0, n)))
    # まばらな手拍子
    for i in range(46):
        q = rng("big.c", i)
        x = perc.clap(q.uniform(0.6, 0.95), q, people=1)
        wrap_place(out, pan(x, q.uniform(-0.9, 0.9)) * 5.0, int(q.integers(0, n)))
    roar = np.column_stack([colored(n, rng("roar", c), -3.5, 250, 3200) for c in range(2)])
    roar = eq(roar, ("pk", 750, 4, 0.8), ("pk", 1350, 2, 0.9))
    sw = 1 + 0.18 * np.sin(TAU * np.arange(n) / n * 3)[:, None]
    return _far_loop(_wet_loop(out * 0.35 + 1.1 * roar * sw, -4), 5600)


@sfx("cheer", -14, stereo=True, kbps=96)
def cheer(k):
    """「わあっ」。1点のたび、広場がふくらむ。"""
    n = secs(2.9)
    out = np.zeros((n, 2))
    for i in range(30):
        q = rng("cheer", i)
        p, s = person(q)
        d = q.uniform(1.2, 2.1)
        v = q.choice(["e", "a", "A", "A", "O"])
        x = shout(d, q, p * q.uniform(1.35, 1.75), v, s, contour=((0, -4), (0.18, 1.5), (0.55, 1), (1, -4)), attack=q.uniform(0.03, 0.10), release=d * 0.6, breath=0.35)
        place(out, pan(x / (rms(x) + 1e-9), q.uniform(-0.95, 0.95)) * q.uniform(0.4, 0.9), secs(abs(q.normal(0, 0.055)) if i else 0))
    for i in range(70):
        q = rng("cheer.c", i)
        t = 0.12 + 2.0 * q.random() ** 1.15
        place(out, pan(perc.clap(q.uniform(0.6, 1.0), q, people=1), q.uniform(-0.95, 0.95)) * 5.5 * np.exp(-max(t - 0.6, 0) / 0.9), secs(t))
    t = np.arange(n) / SR
    e = smoothstep(t / 0.10) * np.exp(-np.maximum(t - 0.35, 0) / 0.62)
    roar = np.column_stack([colored(n, rng("cheer.r", c), -3.5, 300, 3800) for c in range(2)])
    out = out * 0.35 + 1.5 * eq(roar, ("pk", 850, 5, 0.8)) * e[:, None]
    return _far(air(out, -7, "courtyard", 0.4), 6000)


@sfx("aww", -18, kbps=80)
def aww(k):
    """「あーぁ」。残念だけど、あたたかい。"""
    n = secs(1.75)
    out = np.zeros(n)
    for i in range(12):
        q = rng("aww", i)
        p, s = person(q)
        d = q.uniform(1.05, 1.4)
        x = shout(d, q, p * q.uniform(1.0, 1.15), "O", s, contour=((0, 0), (0.15, 2.2), (0.45, 0.5), (1, -5.5)), attack=0.06, release=d * 0.55, breath=0.22, to="o")
        place(out, x / (rms(x) + 1e-9) * q.uniform(0.5, 1.0), secs(q.uniform(0, 0.09) if i else 0))
    return _far(air(out, -8, "courtyard", 0.4), 3800)
