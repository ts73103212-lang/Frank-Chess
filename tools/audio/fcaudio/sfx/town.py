"""広いローマの音。川べり、円形闘技場の広場、城の屋上の風、かがり火、鐘、石の門、紙。"""

from __future__ import annotations

import numpy as np
from scipy import signal

from .. import mallets
from ..core import SR, TAU, _rbj, db, eq, fades, modal, pan, place, rng, rms, secs, shaped_noise, smoothstep, wander
from ..room import reverb
from ..score import midi
from . import air, sfx, wrap_place
from .garden import _bubble
from .hits import grains, grind, puff, strike, sweep_noise, thud
from .vocal import babble, person, speak


def _turn(n):
    """1周で 0→2π。これを使う揺れは、必ず頭につながる。"""
    return np.arange(n) / n * TAU


def _settle(x, *bands, send=None, room="courtyard"):
    """2周ぶん通して後半を使う。フィルタの立ち上がりも響きの尾も、継ぎ目に残らない。"""
    y = np.concatenate([x, x])
    if send is not None:
        y = y + reverb(y, room) * db(send)
    return eq(y, *bands)[len(x) :]


def _breeze(n, r, f, q=0.8, block=64):
    """高さ f(Hz) がゆっくり動く風。f が周期的なら音も周期的になる。"""
    x = np.tile(shaped_noise(n, r, [(60, 0), (12000, 0)]), 2)
    y = np.zeros(2 * n)
    z = np.zeros((1, 2))
    for i in range(0, 2 * n, block):
        s = _rbj("bp", float(np.clip(f[i % n], 40, 9000)), q, 0)[None, :]
        y[i : i + block], z = signal.sosfilt(s, x[i : i + block], zi=z)
    return y[n:]


# ---------------------------------------------------------------- 川


def _plop(r, f=420, size=1.0):
    """小さな「ちゃぷ」。水面をたたく音のあとに、空気の玉が鳴る。"""
    n = secs(0.5)
    x = np.zeros(n)
    place(x, puff(secs(0.10), r, 700, 4200, 0.0015, 0.016), 0, 0.30 * size)
    t = np.arange(secs(0.16)) / SR
    fr = f * (1 + 0.75 * smoothstep(t / 0.075))
    place(x, np.sin(TAU * np.cumsum(fr) / SR) * smoothstep(t / 0.004) * np.exp(-t / 0.030), secs(0.028), 0.75)
    for _ in range(int(11 * size)):
        place(x, _bubble(r, 700, 2600), secs(0.05 + r.exponential(0.085)), min(r.exponential(0.16), 0.4))
    return x


def _gull(r, cries, pitch=1180):
    """遠くのかもめ「クァー、クァッ」。"""
    n = secs(0.62 * cries + 0.5)
    out = np.zeros(n)
    t0 = 0.0
    for i in range(cries):
        d = (0.46 if i == 0 else 0.27) * r.uniform(0.92, 1.08)
        m = secs(d)
        u = np.linspace(0, 1, m)
        f0 = pitch * (0.80 + 0.36 * np.sin(np.pi * u**0.65) - 0.10 * u) * (1 + 0.010 * wander(m, r, 40))
        e = smoothstep(u / 0.10) * smoothstep((1 - u) / 0.45)
        F = [1500 + 350 * np.sin(np.pi * u), 2900 + 300 * u, 4300.0]
        place(out, speak(f0, e, e * 0.10, F, r, bw=(260, 320, 420, 600)), secs(t0))
        t0 += d + r.uniform(0.07, 0.13)
    return out / np.abs(out).max()


@sfx("amb_river", -34, stereo=True, loop=11.0, kbps=42, out_sr=24000)
def amb_river(k):
    """石の岸に寄せる、ゆるい川。ちゃぷ、と寄せては、石のすき間へ引いていく。遠くにかもめが一羽。"""
    n = secs(11.0)
    r = rng("river")
    th = _turn(n)
    # 川はばいっぱいの、なめらかな流れ
    flow = [(80, -24), (200, -11), (420, -4), (900, 0), (1800, -5), (3500, -13), (7000, -26), (12000, -42)]
    slow = 1 + 0.15 * np.sin(2 * th + 0.4) + 0.10 * np.sin(5 * th + 2.1) + 0.06 * np.sin(17 * th)
    core = shaped_noise(n, r, flow)
    out = np.column_stack([(0.55 * core + 0.75 * shaped_noise(n, rng("river", c), flow)) * slow for c in range(2)]) * 0.030
    # 岸に寄せる波。間隔も強さもふぞろいに
    for i, (at, g, side) in enumerate(((0.4, 0.85, -0.45), (3.0, 0.60, 0.35), (5.1, 1.0, -0.10), (8.2, 0.70, 0.50))):
        q = rng("river.lap", i)
        m = secs(2.5)
        t = np.arange(m) / SR
        e = smoothstep(t / 0.55) * np.exp(-np.maximum(t - 0.55, 0) / 0.42)
        wash = sweep_noise(m, q, 620 + 900 * e, 0.6) * e * (1 + 0.22 * wander(m, q, 11))
        wrap_place(out, pan(wash, side) * g * 0.17, secs(at))
        for _ in range(int(46 * g)):  # 石にあたって返る、細かい泡
            b = 0.30 + abs(q.normal(0.34, 0.34))
            wrap_place(out, pan(_bubble(q, 420, 1900), side + q.uniform(-0.3, 0.3)) * min(q.exponential(0.055), 0.19) * g, secs(at + b))
        for _ in range(int(4 * g) + 1):  # 岸の下で「たぷん」
            wrap_place(out, pan(_bubble(q, 210, 460), side) * q.uniform(0.05, 0.12) * g, secs(at + 0.42 + q.uniform(0, 0.55)))
    for i in range(70):  # 流れのところどころで鳴る泡
        wrap_place(out, pan(_bubble(r, 500, 2300), r.uniform(-0.8, 0.8)) * min(r.exponential(0.022), 0.08), int(r.integers(0, n)))
    wrap_place(out, pan(_plop(rng("river.plop"), 380), 0.42) * 0.20, secs(6.9))
    far = np.zeros((n, 2))
    wrap_place(far, pan(eq(_gull(rng("river.gull"), 3), ("lp", 2600, 0.6)), -0.55), secs(1.7))
    y = _settle(out, send=-17) + _settle(far, send=-8, room="far") * 0.055
    return _settle(y, ("hp", 130), ("pk", 3200, -2, 0.8), ("hs", 6500, -4))


@sfx("splash", -25)
def splash(k):
    """小さな「ぽちゃん」。"""
    return air(eq(_plop(rng("splash"), 360, 1.6), ("hp", 160), ("hs", 6000, -5)), -15)


# ---------------------------------------------------------------- 広場


def _swifts(r, dur, birds):
    """あまつばめの群れが「シリリリ」と鳴きながら横切る。"""
    n = secs(dur + 0.4)
    out = np.zeros((n, 2))
    t = np.arange(n) / SR
    for b in range(birds):
        a = r.uniform(0, 0.30)
        d = dur * r.uniform(0.62, 0.95)
        u = np.clip((t - a) / d, 0, 1)
        buzz = r.uniform(17, 23)
        ph = np.cumsum(np.full(n, buzz)) / SR + r.uniform(0, 1)
        f = r.uniform(4300, 5200) * (1.06 - 0.13 * u) * (1 + 0.075 * np.sin(TAU * ph))
        e = np.sin(np.pi * u) ** 1.6 * (0.35 + 0.65 * (0.5 - 0.5 * np.cos(TAU * ph)) ** 1.5)
        x = np.sin(TAU * np.cumsum(f) / SR) * e
        p = (-1) ** b * 0.15 + 1.5 * (u - 0.5)
        a_ = (np.clip(p, -1, 1) + 1) * np.pi / 4
        out += np.column_stack([x * np.cos(a_), x * np.sin(a_)]) * r.uniform(0.5, 1.0)
    return out


@sfx("amb_square", -36, stereo=True, loop=12.0, kbps=42, out_sr=24000)
def amb_square(k):
    """大きな広場。遠くの人の気配、松の木のせみ、軽い風。空をあまつばめが横切る。"""
    n = secs(12.0)
    th = _turn(n)
    r = rng("square")
    crowd = np.zeros((n, 2))
    for i in range(18):
        q = rng("square.p", i)
        p, s = person(q)
        x = babble(12.0, q, p, s, rate=q.uniform(3.6, 5.0), lively=0.20, rest=0.9)
        crowd += pan(np.roll(x / (rms(x) + 1e-9), int(q.integers(0, n))), q.uniform(-0.95, 0.95)) * q.uniform(0.4, 0.9)
    # 遠い声は、こもって、響きのほうが大きい
    y = np.concatenate([crowd, crowd])
    y = (0.35 * y + 0.75 * reverb(y, "courtyard") + 0.55 * reverb(y, "far"))[n:]
    y = _settle(y, ("hp", 190), ("lp", 1900, 0.6), ("pk", 520, 2, 0.8))
    y /= rms(y)
    hum = [(80, -26), (250, -8), (600, 0), (1300, -4), (2600, -14), (5000, -30), (9000, -45)]
    bed = np.column_stack([shaped_noise(n, rng("square.b", c), hum) for c in range(2)])
    y = 0.70 * y + 0.30 * bed * (1 + 0.16 * np.sin(3 * th + 1))[:, None]
    wind = np.column_stack([_breeze(n, rng("square.w", c), 430 + 190 * np.sin(th + c) + 90 * np.sin(3 * th + 1.3 * c), 0.7) for c in range(2)])
    y += 0.42 * wind / rms(wind) * (0.75 + 0.45 * np.sin(2 * th + 4))[:, None]
    # せみ: 「ジッジッジッ」を遠くから。1周にちょうど54回
    saw = (0.5 - 0.5 * np.cos(54 * th)) ** 0.7
    for side, g, f, h in ((-0.75, 1.0, 4300, 0), (0.60, 0.6, 4850, 1.7)):
        c = eq(np.tile(shaped_noise(n, rng("cicada", side), [(2500, -30), (3600, -8), (f, 0), (6200, -10), (9000, -34)]), 2), ("pk", f, 5, 3.0))[n:]
        y += pan(c / rms(c) * np.roll(saw, secs(0.07 * h)) * (0.62 + 0.38 * np.sin(th + h)), side) * 0.13 * g
    sky = np.zeros((n, 2))
    wrap_place(sky, _swifts(rng("swift", 0), 1.7, 4), secs(2.6))
    wrap_place(sky, _swifts(rng("swift", 1), 1.3, 3)[:, ::-1] * 0.6, secs(8.4))
    y += _settle(sky, send=-8, room="far") * 0.46
    return _settle(y, ("hp", 140), ("hs", 4800, -5))


# ---------------------------------------------------------------- 城の屋上


@sfx("amb_wind", -37, stereo=True, loop=20.0, kbps=34, out_sr=24000)
def amb_wind(k):
    """夕方の屋上。ゆるい風が大きく息をして、旗がはためく。20秒に一度だけ、下の街の鐘が届く。"""
    n = secs(20.0)
    th = _turn(n)
    # 風の強さ。1周に大きな波が3つ、ふぞろいに
    gust = 0.52 + 0.24 * np.sin(3 * th + 0.6) + 0.15 * np.sin(5 * th + 2.4) + 0.10 * np.sin(8 * th + 4.4)
    gust = 0.26 + 0.74 * np.clip(gust, 0.0, 1.0)  # なぎでも、気配は残す
    y = np.zeros((n, 2))
    for c in range(2):
        g = np.roll(gust, secs(0.35 * c))  # 左から右へ抜ける
        for tag, f, q, a, pw in (
            ("l", 170 + 150 * g, 0.8, 1.0, 0.9),
            ("m", 330 + 470 * g + 45 * np.sin(21 * th + c), 2.2, 0.80, 1.3),
            ("h", 1100 + 900 * g, 1.0, 0.10, 1.8),
        ):
            b = _breeze(n, rng("wind", tag, c), f, q)
            y[:, c] += a * b / rms(b) * g**pw
    y /= rms(y)
    # 旗。風が強いほど速く、はっきり鳴る
    r = rng("flag")
    cloth = np.zeros((n, 2))
    t = 0.12
    while t < 20.0 - 0.08:
        g = float(gust[secs(t)])
        m = secs(0.17)
        u = np.arange(m) / SR
        w = smoothstep(u / 0.009) * np.exp(-np.maximum(u - 0.010, 0) / 0.030)
        x = eq(r.standard_normal(m), ("bp", r.uniform(330, 520), 0.8)) * w
        x += (0.20 + 0.45 * g) * eq(r.standard_normal(m), ("bp", r.uniform(1300, 2100), 0.9)) * w**1.6
        v = max(g - 0.40, 0.03) ** 1.1 * r.uniform(0.55, 1.0)
        wrap_place(cloth, pan(x / np.abs(x).max(), 0.45 + 0.10 * r.standard_normal()) * v, secs(t))
        t += (0.56 - 0.36 * g) * r.uniform(0.78, 1.25)
    y += _settle(cloth, send=-15) * 9.5
    bell = np.zeros((n, 2))
    b = eq(mallets.bell(midi("A4"), 9.0, 0.8, rng("wind.bell"))[: secs(6.5)], ("lp", 1700), ("hs", 1000, -4))
    wrap_place(bell, pan(fades(b, 0.010, 2.5), -0.5), secs(12.4))
    y += _settle(bell, send=1, room="far") * 1.9
    return _settle(y, ("hp", 95), ("hs", 3000, -5))


@sfx("bell", -17, out_sr=24000)
def bell(k):
    """城の上の大きな鐘。La を打つと、La Do Mi が重なって、ゆっくりうなる。木の槌で、まるくたたく。"""
    r = rng("bell")
    n = secs(4.5)
    f = 440 * 2 ** ((midi("A3") - 69) / 12)
    # うなり・基音・短3度・5度・オクターブ… それぞれ、少しずれた相棒と重なってゆれる
    parts = [(0.5, 9.0, -4), (0.5013, 8.0, -9), (1.0, 7.0, -1), (1.0016, 6.4, -6), (1.189, 6.0, -2), (1.1905, 5.4, -8), (1.498, 3.6, -7)]
    parts += [(2.0, 5.0, 0), (2.0022, 4.4, -6), (2.51, 2.2, -10), (2.66, 2.0, -11), (3.01, 2.6, -7), (4.09, 1.4, -12), (5.24, 0.8, -16), (6.45, 0.5, -20), (7.7, 0.35, -24)]
    x = modal(n, [(f * a, t60, g) for a, t60, g in parts], r.uniform(0, TAU, len(parts)))
    x *= smoothstep(np.arange(n) / SR / 0.004)  # やわらかい当たり
    x /= np.abs(x).max()
    x += 0.07 * puff(n, r, 300, 1700, 0.001, 0.014) + 0.10 * strike(n, [(300, 0.05, 0), (520, 0.04, -3), (880, 0.03, -7)], 0.9, r)
    return fades(air(eq(x, ("hs", 2300, -4)), -11, "courtyard", 0.2)[:n], 0, 2.2)


@sfx("fire", -35, loop=5.0, out_sr=24000, quality=7)
def fire(k):
    """かがり火。低くゆらぐ「ぼう」という息と、薪のはぜる音。"""
    n = secs(5.0)
    th = _turn(n)
    r = rng("fire")
    flick = np.zeros(n)
    for i in range(1, 60):  # 炎のゆらぎ。1周にちょうど収まる波だけを重ねる
        flick += np.sin(i * th + r.uniform(0, TAU)) / i**0.45
    flick = 1 + 0.24 * flick / flick.std()
    x = 0.055 * shaped_noise(n, r, [(60, -8), (150, -1), (340, 0), (700, -6), (1500, -17), (4000, -32)]) * np.clip(flick, 0.2, 2)
    x += 0.016 * shaped_noise(n, rng("fire.h"), [(700, -20), (1800, -3), (3600, 0), (6500, -6), (12000, -20)]) * np.clip(flick, 0.2, 2) ** 2

    def snap(q, big):
        f = q.uniform(700, 1600) if big else q.uniform(1500, 5200)
        m = secs(0.045 if big else 0.016)
        u = np.arange(m) / SR
        s = eq(q.standard_normal(m) * np.exp(-u / (0.0060 if big else 0.0016)), ("bp", f, 1.0))
        s *= smoothstep(u / 0.0003)
        return s / np.abs(s).max()

    t = 0.0
    while t < 5.0:  # 細かい「ぱちぱち」は、ときどき固まって起きる
        lively = 1.0 if (0.7 < t < 1.6 or 2.9 < t < 3.5 or 4.2 < t < 4.8) else 0.35
        wrap_place(x, snap(r, False), secs(t), min(r.exponential(0.34), 1.0) * (0.45 + 0.55 * lively))
        t += r.exponential(1 / (17 * lively))
    for at, g in ((0.95, 0.75), (2.05, 0.42), (3.12, 0.95), (4.45, 0.55)):  # 大きめの「ぱちん」
        for j in range(3):
            wrap_place(x, snap(r, j == 0), secs(at + 0.021 * j * r.uniform(0.7, 1.3)), g * (0.85, 0.5, 0.35)[j])
    y = _settle(x, ("hp", 75), ("pk", 2600, -2, 0.8), ("hs", 5500, -4))
    return y + np.tile(reverb(np.tile(x, 2), "small")[:, 0], 1)[n:] * db(-20)


# ---------------------------------------------------------------- 門と紙


@sfx("stone", -17, punch=1.5, quality=7)
def stone(k):
    """重い石がずるりとすべり、ずん、と落ち着く。"""
    r = rng("stone")
    n = secs(1.75)
    t = np.arange(n) / SR
    move = np.interp(t, [0, 0.05, 0.30, 0.62, 0.95, 1.04, 1.75], [0, 0.55, 1.0, 0.80, 0.40, 0, 0])
    x = grind(n, r, move)
    place(x, thud(secs(0.6), r, 0.9), secs(1.03), 1.1)
    dust = np.exp(-np.maximum(t - 1.06, 0) / 0.13) * (t > 1.06) * (t < 1.5)
    x += 0.10 * grains(n, r, 260 * dust, lambda q: puff(secs(0.006), q, 1500, 5200, 0.0004, 0.0013))
    return air(eq(x, ("hp", 45), ("hs", 5000, -5)), -13, "courtyard", 0.25)


@sfx("paper", -24)
def paper(k):
    """床に置かれた紙を、くわえて拾う。かさっ、と一度だけしなる。"""
    r = rng("paper")
    n = secs(0.40)
    t = np.arange(n) / SR
    f = np.interp(t, [0, 0.05, 0.15, 0.24, 0.40], [3000, 2300, 4100, 3000, 1900])
    e = np.interp(t, [0, 0.003, 0.030, 0.075, 0.15, 0.20, 0.215, 0.27, 0.36], [0, 0.85, 0.30, 0.22, 0.80, 0.42, 0.75, 0.22, 0.0])
    x = sweep_noise(n, r, f, 0.75) * e * (1 + 0.40 * np.sin(TAU * np.cumsum(np.interp(t, [0, 0.3], [40, 66])) / SR))
    x += 0.32 * grains(n, r, 520 * e, lambda q: puff(secs(0.005), q, 2000, 8000, 0.0004, 0.0011))
    place(x, strike(secs(0.10), [(330, 0.035, 0), (640, 0.026, -3), (1180, 0.016, -7)], 1.6, r), 0, 0.35)
    return air(eq(x, ("hs", 4800, -7)), -18)


# ---------------------------------------------------------------- 兄の、銀のモノクル


@sfx("box_open", -25)
def box_open(k):
    """小さな木箱。留め金が「かち」と外れ、ちょうつがいが短くきしむ。"""
    r = rng("box_open")
    n = secs(0.62)
    x = np.zeros(n)
    place(x, strike(secs(0.14), [(1420, 0.030, 0), (2650, 0.022, -3), (4300, 0.012, -8)], 0.4, r), 0, 0.75)
    t = np.arange(secs(0.24)) / SR
    e = smoothstep(t / 0.05) * smoothstep((0.24 - t) / 0.07)
    creak = np.sign(np.sin(TAU * np.cumsum(62 + 90 * t) / SR)) * e
    place(x, eq(creak, ("bp", 880, 2.2), ("pk", 1500, 5, 2.5)), secs(0.10), 0.22)
    place(x, strike(secs(0.24), [(236, 0.085, 0), (412, 0.060, -3), (735, 0.036, -6), (1210, 0.018, -12)], 1.6, r), secs(0.355), 1.0)
    return air(eq(x, ("hs", 5200, -5)), -19)


@sfx("chain", -29)
def chain(k):
    """細い銀の鎖が、するすると出てくる。さいごに輪がひとつ、ちりんと鳴る。"""
    r = rng("chain")
    n = secs(1.05)
    x = np.zeros(n)
    at = 0.0
    while at < 0.60:
        f = r.uniform(4300, 7200)
        place(x, strike(secs(0.08), [(f, 0.030, 0), (f * 1.52, 0.018, -5), (f * 2.17, 0.010, -10)], 0.15, r), secs(at), r.uniform(0.25, 0.75) * (0.5 + 0.5 * np.sin(np.pi * min(1, at / 0.55))))
        at += r.uniform(0.018, 0.046)
    place(x, strike(secs(0.42), [(3135, 0.34, 0), (4690, 0.22, -7), (7020, 0.12, -13)], 0.25, r, 0.002), secs(0.62), 1.0)
    return air(eq(x, ("hp", 1200), ("hs", 9000, -6)), -15)


@sfx("lens_down", -24)
def lens_down(k):
    """モノクルを、石の盤のわきへ、そっと置く。"""
    r = rng("lens_down")
    n = secs(0.55)
    x = np.zeros(n)
    ring = [(2480, 0.20, 0), (3890, 0.14, -4), (6100, 0.08, -10)]
    place(x, strike(secs(0.34), ring, 0.3, r, 0.002), 0, 0.9)
    place(x, strike(secs(0.10), [(520, 0.028, 0), (980, 0.018, -4)], 1.0, r), 0, 0.6)
    place(x, strike(secs(0.30), ring, 0.3, r, 0.004), secs(0.075), 0.45)
    for i in range(6):
        f = r.uniform(4600, 7000)
        place(x, strike(secs(0.05), [(f, 0.022, 0)], 0.15, r), secs(0.12 + 0.028 * i), 0.22)
    return air(x, -17)
