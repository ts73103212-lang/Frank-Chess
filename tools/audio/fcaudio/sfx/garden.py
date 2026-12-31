"""ローマの庭の仕掛け。鳴る床、オレンジ、水飲み場(ナゾーネ)、ハト、ラジオ、鳥、遠い鐘と汽笛。"""

from __future__ import annotations

import numpy as np

from .. import mallets
from ..core import SR, TAU, colored, db, eq, fades, loud_max, pan, place, rng, rms, secs, shaped_noise, smoothstep, wander
from ..motifs import RANKS
from ..room import reverb
from ..score import midi
from . import air, sfx, wrap_place
from .chess import _bars, _pluck, shimmer
from .hits import grains, puff, strike, sweep_noise
from .vocal import babble, person, shout
from .voices import _blip


@sfx("floor_note", -21, count=8)
def floor_note(k):
    """床の Do Re Mi Fa Sol La Si Do。木の鍵盤にはじく弦を少し重ねる。"""
    p = f"{RANKS[k]}{6 if k == 7 else 5}"
    n = secs(1.05)
    # 高い音ほど余韻が短くなりすぎないよう、8つの長さをそろえる
    x = _bars("marimba", [(0.0, p, 0.9, 0.72)], n, ring=1.45 + 0.09 * k)
    q = _pluck("pizz", [(0.0, p, 0.5, 0.60)], n, top=True)
    x = x + q * db(loud_max(x, 0.05) - loud_max(q, 0.05) - 4.0)  # 弦の混ぜ具合も8音でそろえる
    x = eq(x, ("hs", 3500, -3))
    # 響きを足しすぎると、音の高さによって強め合ったり打ち消し合ったりして粒がそろわない
    return fades(air(x, -22, tail=0.05), 0, 0.12)


@sfx("floor_promote", -16)
def floor_promote(k):
    """8段目に到着。Do から Do へ一気に駆け上がって、きらっと開く。"""
    r = rng("floor_promote")
    n = secs(1.9)
    ts = np.cumsum([0, 0.062, 0.058, 0.055, 0.052, 0.050, 0.048, 0.060])
    run = [(float(t), f"{p}{6 if i == 7 else 5}", 0.5 if i < 7 else 1.2, 0.50 + 0.05 * i) for i, (t, p) in enumerate(zip(ts, RANKS))]
    x = 1.1 * _bars("glock", run, n) + 0.8 * _bars("marimba", run, n)
    t0 = float(ts[-1])
    x += 0.9 * _bars("glock", [(t0 + 0.07, "E6", 1.0, 0.6), (t0 + 0.14, "G6", 1.0, 0.52), (t0 + 0.22, "C7", 0.8, 0.36)], n)
    x += 0.8 * _pluck("mandolin", [(t0, "C5", 0.9, 0.7), (t0 + 0.015, "E5", 0.9, 0.65), (t0 + 0.03, "G5", 0.9, 0.65), (t0 + 0.045, "C6", 0.9, 0.6)], n)
    x += 0.10 * shimmer(n, r, 0.10, t0 + 0.05, 1.55)
    return air(x, -9, "courtyard", 0.4)


def _leaf(r):
    m = secs(r.uniform(0.003, 0.010))
    return eq(r.standard_normal(m) * np.hanning(m) ** 0.7, ("bp", r.uniform(1700, 5200), 1.6))


@sfx("orange_rustle", -23)
def orange_rustle(k):
    """枝がゆさっと揺れる。2回の波。"""
    r = rng("orange_rustle")
    n = secs(0.95)
    t = np.arange(n) / SR
    e = smoothstep(t / 0.03) * np.exp(-0.5 * (np.maximum(t - 0.10, 0) / 0.10) ** 2) + 0.75 * np.exp(-0.5 * ((t - 0.42) / 0.10) ** 2) + 0.12 * np.exp(-t / 0.4)
    x = grains(n, r, 900 * e, _leaf, 0.5 + 0.5 * e)
    x += 0.16 * eq(r.standard_normal(n), ("bp", 2600, 0.5)) * e * (1 + 0.3 * wander(n, r, 25))
    place(x, strike(secs(0.2), [(170, 0.08, 0), (260, 0.05, -4)], 5, r), 0, 0.30)
    return air(eq(x, ("hs", 5500, -4)), -16)


@sfx("orange_drop", -20, punch=1.6)
def orange_drop(k):
    """ころん。実の詰まった重さで一度はね、少し転がる。"""
    r = rng("orange_drop")
    n = secs(0.85)
    x = np.zeros(n)
    fruit = [(142, 0.066, -11), (228, 0.058, -7), (405, 0.046, -1), (660, 0.034, 0), (1080, 0.022, -5)]
    for at, g, tc in ((0, 1.0, 1.0), (0.205, 0.46, 1.0), (0.318, 0.22, 0.9), (0.385, 0.11, 0.9)):
        place(x, strike(secs(0.2), fruit, tc, r), secs(at), g)
        place(x, puff(secs(0.07), r, 600, 3400, 0.002, 0.012), secs(at), 0.09 * g)
    t = np.arange(n) / SR
    roll = eq(r.standard_normal(n), ("bp", 420, 0.9)) * smoothstep((t - 0.36) / 0.05) * np.exp(-np.maximum(t - 0.40, 0) / 0.11)
    x += 0.09 * roll * (1 + 0.6 * np.sin(TAU * 13 * t))
    return air(x, -17)


# ---------------------------------------------------------------- 水


def _bubble(r, lo, hi):
    """泡がひとつ、ぽこっと鳴る。鳴りながら少しだけ高くなる。"""
    f = lo * (hi / lo) ** r.random()
    d = float(np.clip(14 / f, 0.004, 0.05)) * r.uniform(0.8, 1.6)
    m = secs(min(d * 4, 0.16))
    t = np.arange(m) / SR
    fr = f * (1 + r.uniform(0.03, 0.22) * t / d)
    return np.sin(TAU * np.cumsum(fr) / SR) * smoothstep(t / 0.0012) * np.exp(-t / d)


def _loop_noise(n, r, curve):
    """n サンプルで一周する雑音（FFT で作るので端がつながる）。"""
    return shaped_noise(n, r, curve)


@sfx("nasone_loop", -33, stereo=True, loop=6.0, kbps=80)
def nasone_loop(k):
    """鋳鉄の蛇口から石の受け皿へ、細い水がずっと落ちている。"""
    n = secs(6.0)
    r = rng("nasone")
    curve = [(60, -40), (250, -16), (500, -6), (1000, -2), (2200, 0), (4000, -4), (7000, -11), (12000, -22), (18000, -40)]
    out = np.zeros((n, 2))
    th = np.arange(n) / n * TAU
    fl = 1 + 0.10 * np.sin(5 * th + 1) + 0.08 * np.sin(13 * th + 2.2) + 0.06 * np.sin(29 * th)
    core = _loop_noise(n, r, curve)
    for c in range(2):
        out[:, c] = (0.75 * core + 0.55 * _loop_noise(n, rng("nasone", c), curve)) * fl * 0.16
    for _ in range(int(6 * 150)):  # しぶきの細かい泡
        wrap_place(out, pan(_bubble(r, 900, 4200), r.uniform(-0.6, 0.6)) * min(r.exponential(0.11), 0.5), int(r.integers(0, n)))
    for _ in range(int(6 * 26)):  # 受け皿に落ちる低い「ぽちゃ」。目立つ粒があると6秒ごとの繰り返しに気づかれる
        wrap_place(out, pan(_bubble(r, 330, 950), r.uniform(-0.3, 0.3)) * min(r.exponential(0.16), 0.36), int(r.integers(0, n)))
    y = np.concatenate([out, out])
    y = eq(y + reverb(y, "small") * db(-12), ("hp", 160), ("pk", 3500, -2, 0.8), ("hs", 7000, -4))
    return y[n:]


@sfx("nasone_spray", -21)
def nasone_spray(k):
    """指で蛇口をふさぐと、上の小さな穴から水が弧を描いて飛び出す。"""
    r = rng("spray")
    n = secs(1.65)
    t = np.arange(n) / SR
    e = smoothstep(t / 0.018) * (0.75 + 0.25 * np.exp(-t / 0.12)) * smoothstep((1.12 - t) / 0.30)
    jet = sweep_noise(n, r, np.interp(t, [0, 0.10, 0.6, 1.15], [2300, 3700, 3300, 1900]), 0.55) * e
    jet *= 1 + 0.16 * wander(n, r, 38)
    x = 0.55 * jet
    fall = smoothstep((t - 0.20) / 0.10) * smoothstep((1.52 - t) / 0.30)
    x += 0.55 * grains(n, r, 330 * fall, lambda q: _bubble(q, 700, 3600) * 0.5)
    x += 0.10 * eq(r.standard_normal(n), ("bp", 1700, 0.5)) * fall
    return air(eq(x, ("hp", 250), ("pk", 3400, -2.5, 0.8), ("hs", 7000, -4)), -16)


# ---------------------------------------------------------------- 生きものと街


@sfx("pigeons", -21, stereo=True, kbps=88)
def pigeons(k):
    """ハトがいっせいに飛び立つ。羽ばたきは最初に速く、遠ざかりながら間延びする。"""
    n = secs(1.55)
    out = np.zeros((n, 2))
    for b in range(6):
        r = rng("pigeon", b)
        t = 0.0 if b == 0 else r.uniform(0.01, 0.20)
        side = (-1) ** b * r.uniform(0.15, 0.9)
        rate = r.uniform(11.0, 13.5)
        i = 0
        while t < 1.25:
            m = secs(0.085)
            u = np.arange(m) / SR
            w = smoothstep(u / 0.010) * np.exp(-np.maximum(u - 0.012, 0) / 0.016)
            thud = eq(r.standard_normal(m), ("bp", r.uniform(330, 560), 0.9)) * w
            fth = eq(r.standard_normal(m), ("bp", r.uniform(1900, 3200), 0.8)) * w**1.4
            far = np.exp(-t / 0.62)
            x = (1.0 * thud + 0.42 * far * fth) * far * r.uniform(0.75, 1.0)
            place(out, pan(x, float(np.clip(side * (0.3 + 0.9 * t), -1, 1))), secs(t))
            t += 1 / rate * (1 + 0.35 * t) * r.uniform(0.93, 1.07)
            i += 1
    return air(eq(out, ("hp", 180), ("hs", 5500, -5)), -13, "courtyard", 0.2)


@sfx("radio_murmur", -37, stereo=True, loop=8.0, kbps=64)
def radio_murmur(k):
    """窓辺の古いラジオ。実況のような抑揚だけが聞こえ、言葉は聞き取れない。"""
    n = secs(8.0)
    r = rng("radio")
    v = babble(8.0, r, 158, 1.0, rate=6.2, lively=0.24, vowels="aeioAO", rest=0.15)
    # 8秒の中で一度、声が高まる
    th = np.arange(n) / n
    v = v / rms(v) * (0.72 + 0.5 * np.exp(-0.5 * ((th - 0.62) / 0.10) ** 2))
    v2 = babble(8.0, rng("radio2"), 126, 1.05, rate=4.6, lively=0.14, rest=1.6)
    v += 0.35 * np.roll(v2 / rms(v2), secs(3.7))
    crowd = shaped_noise(n, r, [(100, -30), (350, -6), (800, 0), (1600, -3), (3000, -14), (6000, -40)])
    crowd *= 0.55 + 0.35 * np.exp(-0.5 * ((th - 0.66) / 0.12) ** 2)
    x = np.tile(v + 0.42 * crowd, 2)
    x = np.tanh(eq(x, ("hp", 420, 0.9), ("lp", 2900, 0.9)) * 0.55)
    # 小さなスピーカーの箱鳴りと、部屋の反射
    x = eq(x, ("hp", 380, 0.9), ("lp", 3000, 0.8), ("pk", 1150, 4, 1.3), ("pk", 2100, -3, 1.0))
    y = pan(x, -0.15) * 0.7 + reverb(x, "small") * 0.55 + reverb(x, "courtyard") * 0.35
    return y[n:]


def _speaker(x):
    """小さなラジオの箱を通した音。低い音も高い音も出ず、大きな声では、びりびり割れる。"""
    x = np.tanh(eq(x, ("hp", 420, 0.9), ("lp", 2900, 0.9)) * 0.9)
    return eq(x, ("hp", 380, 0.9), ("lp", 3000, 0.8), ("pk", 1150, 4, 1.3), ("pk", 2100, -3, 1.0))


def _unit(x):
    return x / (rms(x) + 1e-9)


@sfx("blip_radio", -28)
def blip_radio(k):
    """ラジオの声が、ひと言ずつ「だ・だ・だ」。早口の実況に聞こえる。"""
    return _speaker(_blip("blip_radio", 232, 0.95, 0.052, "e", 0.10, 0.08) * 1.6)


@sfx("radio_goal", -20, kbps=64)
def radio_goal(k):
    """ラジオの向こうで、ゴール。実況が声をはり上げ、うしろで大観衆がどっとわく。"""
    n = secs(3.5)
    t = np.arange(n) / SR
    out = np.zeros(n)
    # 実況: 短く2回、それから長くのばす
    for i, (at, d, up) in enumerate(((0.0, 0.27, 0), (0.35, 0.27, 1), (0.72, 1.9, 2.5))):
        x = shout(d, rng("radio.goal", i), 236 * 2 ** (up / 12), "O", 1.0, contour=((0, -3), (0.12, 1.5), (0.7, 1), (1, -3)), attack=0.022, release=min(0.6, d * 0.4), breath=0.1)
        place(out, _unit(x), secs(at))
    for i in range(16):
        q = rng("radio.goal.c", i)
        p, s = person(q)
        d = q.uniform(1.5, 2.6)
        x = shout(d, q, p * q.uniform(1.3, 1.7), q.choice(["a", "A", "O", "e"]), s, contour=((0, -4), (0.2, 1.5), (0.6, 1), (1, -4)), attack=q.uniform(0.05, 0.2), release=d * 0.6, breath=0.35)
        place(out, _unit(x) * q.uniform(0.16, 0.34), secs(0.1 + abs(q.normal(0, 0.12))))
    roar = eq(colored(n, rng("radio.goal.r"), -3.5, 300, 3800), ("pk", 850, 5, 0.8))
    out += 0.62 * roar * smoothstep((t - 0.04) / 0.35) * np.exp(-np.maximum(t - 1.6, 0) / 0.75)
    return air(_speaker(out) * smoothstep((3.5 - t) / 0.5), -13, "small", 0.3)


@sfx("radio_aww", -23, kbps=64)
def radio_aww(k):
    """ラジオの向こうで、ため息。大観衆の「ああ……」が、尾を引いて下がる。"""
    n = secs(2.3)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for i in range(18):
        q = rng("radio.aww", i)
        p, s = person(q)
        d = q.uniform(1.2, 1.7)
        x = shout(d, q, p * q.uniform(0.95, 1.12), "O", s, contour=((0, 0), (0.12, 2.0), (0.45, 0), (1, -6)), attack=0.05, release=d * 0.55, breath=0.25, to="o")
        place(out, _unit(x) * q.uniform(0.3, 0.7), secs(q.uniform(0, 0.14)))
    out += 0.4 * eq(colored(n, rng("radio.aww.r"), -4.5, 250, 2600), ("pk", 600, 4, 0.8)) * smoothstep(t / 0.12) * np.exp(-t / 0.7)
    return air(_speaker(out * 0.6) * smoothstep((2.3 - t) / 0.4), -13, "small", 0.3)


def _chirp_bird(r, kind):
    """鳥のさえずり1節（モノラル）。"""
    if kind == "sparrow":  # チュン
        reps = int(r.integers(1, 4))
        n = secs(0.16 * reps + 0.15)
        x = np.zeros(n)
        for i in range(reps):
            m = secs(r.uniform(0.045, 0.075))
            u = np.linspace(0, 1, m)
            f = r.uniform(3300, 3900) * (1 + 0.32 * np.sin(np.pi * u) - 0.22 * u)
            x_ = (np.sin(TAU * np.cumsum(f) / SR) + 0.18 * np.sin(2 * TAU * np.cumsum(f) / SR)) * np.sin(np.pi * u) ** 1.2
            place(x, x_, secs(i * r.uniform(0.13, 0.17)), r.uniform(0.7, 1.0))
        return x
    if kind == "blackbird":  # 笛のようなゆったりした節
        n = secs(1.5)
        x = np.zeros(n)
        t = 0.0
        base = r.uniform(1850, 2250)
        for i in range(int(r.integers(3, 6))):
            d = r.uniform(0.09, 0.24)
            m = secs(d)
            u = np.linspace(0, 1, m)
            a, b = base * 2 ** (r.uniform(-4, 5) / 12), base * 2 ** (r.uniform(-4, 5) / 12)
            f = a + (b - a) * smoothstep(u) + 25 * np.sin(TAU * r.uniform(18, 28) * u * d)
            place(x, (np.sin(TAU * np.cumsum(f) / SR) + 0.06 * np.sin(2 * TAU * np.cumsum(f) / SR)) * np.sin(np.pi * u) ** 0.7, secs(t), r.uniform(0.6, 1.0))
            t += d + r.uniform(0.02, 0.08)
            if t > 1.2:
                break
        return x
    # finch: 細かい下りのトリル
    k = int(r.integers(6, 11))
    n = secs(0.07 * k + 0.2)
    x = np.zeros(n)
    f0 = r.uniform(4000, 4700)
    for i in range(k):
        m = secs(0.045)
        u = np.linspace(0, 1, m)
        f = f0 * (1 - 0.035 * i) * (1.10 - 0.25 * u)
        place(x, np.sin(TAU * np.cumsum(f) / SR) * np.sin(np.pi * u) ** 1.5, secs(i * 0.068), 0.6 + 0.4 * np.sin(np.pi * i / k))
    return x


@sfx("birds_loop", -38, stereo=True, loop=12.0, kbps=72)
def birds_loop(k):
    """朝の庭の鳥。間を多めに。"""
    n = secs(12.0)
    dry = np.zeros((n, 2))
    wet = np.zeros((n, 2))
    plan = [
        (0.7, "sparrow", -0.6, 0.55), (1.9, "blackbird", 0.45, 0.42), (3.6, "sparrow", -0.5, 0.40), (4.6, "finch", 0.75, 0.22),
        (5.9, "sparrow", 0.2, 0.30), (6.8, "blackbird", 0.50, 0.46), (8.5, "sparrow", -0.7, 0.50), (9.1, "sparrow", -0.62, 0.34),
        (10.2, "finch", 0.8, 0.18), (10.9, "blackbird", -0.2, 0.22),
    ]  # fmt: skip
    for i, (t, kind, p, g) in enumerate(plan):
        r = rng("bird", i)
        x = _chirp_bird(r, kind)
        wrap_place(dry, pan(x, p) * g, secs(t))
        wrap_place(wet, pan(x, p * 0.6) * g, secs(t))
    y = np.concatenate([dry, dry]) * 0.8 + reverb(np.concatenate([wet, wet]), "courtyard") * 0.55 + reverb(np.concatenate([wet, wet]), "far") * 0.18
    # 葉ずれと街のごくかすかな気配
    hush = np.column_stack([shaped_noise(n, rng("hush", c), [(80, -30), (300, -8), (900, -4), (2500, -8), (6000, -18), (12000, -40)]) for c in range(2)])
    th = np.arange(n) / n * TAU
    hush *= (1 + 0.35 * np.sin(th + 0.5) + 0.2 * np.sin(3 * th))[:, None]
    y = y[n:] + hush * 0.0045
    return eq(np.concatenate([y, y]), ("hp", 150), ("hs", 4500, -4))[n:]


@sfx("bell_far", -29)
def bell_far(k):
    """遠くの教会の鐘。倍音が Mi Sol Si と並ぶ小ぶりの鐘なので、ハ長調の曲に重なっても濁らず、スマホでも聞こえる。"""
    r = rng("bell_far")
    n = secs(5.2)
    x = mallets.bell(midi("E4"), 5.0, 0.8, r)
    x = eq(x, ("lp", 2400), ("hs", 1300, -5))
    w = reverb(x, "far")[:, 0]
    y = 1.0 * x + 0.32 * w
    return fades(y[:n], 0, 1.6)


@sfx("train_whistle", -26)
def train_whistle(k):
    """遠くの汽笛「ポ、ポーーッ」。La Do Mi Sol の重なりが風に流れる。"""
    r = rng("train")
    n = secs(3.1)
    t = np.arange(n) / SR
    x = np.zeros(n)

    def toot(at, dur, g):
        m = secs(dur + 0.5)
        u = np.arange(m) / SR
        e = smoothstep(u / 0.07) * np.where(u < dur, 1.0, np.exp(-np.maximum(u - dur, 0) / 0.09))
        e *= 1 + 0.05 * wander(m, r, 9)
        bend = 2 ** ((-0.9 * np.exp(-u / 0.06) - 1.3 * smoothstep((u - dur) / 0.35) - 0.10 * u) / 12)
        y = np.zeros(m)
        for p, a in (("A4", 1.0), ("C5", 0.85), ("E5", 0.75), ("G5", 0.42)):
            f = 440 * 2 ** ((midi(p) - 69) / 12) * bend * (1 + 0.0012 * wander(m, r, 4))
            ph = TAU * np.cumsum(f) / SR + r.uniform(0, 6)
            y += a * (np.sin(ph) + 0.24 * np.sin(2 * ph) + 0.12 * np.sin(3 * ph))
        y = y * e + 0.5 * eq(r.standard_normal(m), ("bp", 1100, 0.7)) * e
        place(x, y, secs(at), g)

    toot(0.0, 0.20, 0.85)
    toot(0.46, 1.05, 1.0)
    x = eq(x, ("hp", 250), ("lp", 2600, 0.6))
    w = reverb(np.concatenate([x, np.zeros(secs(0.6))]), "far")[:, 0]
    y = np.concatenate([x, np.zeros(secs(0.6))]) * 0.9 + w * 0.42
    return fades(y, 0, 0.9)
