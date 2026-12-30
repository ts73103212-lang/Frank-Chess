"""はじく弦（ナイロンギター、マンドリン、ウッドベース、ピチカート、ハープ）。

弦は遅延線のデジタル・ウェーブガイド（Karplus–Strong の拡張）で、
  指の位置・指のやわらかさ・強さ → 初期波形の形
  高い倍音ほど早く消える損失フィルタ、2つの振動面の微妙なうなり
を持つ。出力は「駒を押す力」で、そこへ胴のモード共鳴（モーダル合成した IR）を畳み込む。
"""

from __future__ import annotations

import math
from functools import lru_cache

import numpy as np
from numba import njit
from scipy import signal

from .core import SR, TAU, db, eq, fades, hz, lufs, modes, onepole, place, rng, secs, vibrato

# ---------------------------------------------------------------- 弦


@njit(cache=True, fastmath=True)
def _ks(exc, gmod, size, c, g, a):
    n = len(exc)
    out = np.empty(n)
    buf = np.zeros(size)
    w = 0
    lp = apx = apy = 0.0
    for i in range(n):
        d = buf[w]  # ちょうど size サンプル前
        y = c * (d - apy) + apx
        apx = d
        apy = y
        lp = (1 - a) * y + a * lp
        v = exc[i] + g * gmod[i] * lp
        buf[w] = v
        w += 1
        if w == size:
            w = 0
        out[i] = v
    return out


def _loss(f0, t0, th, fh):
    """基音の余韻 t0 秒、fh Hz の余韻 th 秒になる1次フィルタ (利得 g, 極 a)。"""
    fh = max(fh, f0 * 2.2)
    g0 = 10 ** (-3 / (f0 * t0))
    gh = 10 ** (-3 / (f0 * min(th, t0 * 0.98)))
    w0, wh = TAU * f0 / SR, TAU * min(fh, SR * 0.45) / SR
    p = (g0 / gh) ** 2
    qa = 1 - p
    qb = -2 * (math.cos(wh) - p * math.cos(w0))
    if abs(qa) < 1e-9:
        a = 0.0
    else:
        disc = max(qb * qb - 4 * qa * qa, 0.0)
        r1 = (-qb + math.sqrt(disc)) / (2 * qa)
        r2 = (-qb - math.sqrt(disc)) / (2 * qa)
        c = [r for r in (r1, r2) if 0 <= r < 1]
        a = min(c) if c else 0.5
    a = min(a, 0.93)
    g = g0 * math.sqrt(1 - 2 * a * math.cos(w0) + a * a) / (1 - a)
    return min(g, 0.99995), a


def _tune(f0, a):
    """損失フィルタの遅れを差し引いて、遅延線の長さとオールパス係数を決める。"""
    w0 = TAU * f0 / SR
    tau = math.atan2(a * math.sin(w0), 1 - a * math.cos(w0)) / w0
    total = SR / f0 - tau
    size = int(total - 0.3)
    d = total - size
    return max(size, 2), math.sin((1 - d) * w0 / 2) / math.sin((1 + d) * w0 / 2)


def _pulse(period, beta, fc, noise, r, noise_ms=4.0):
    """はじいた瞬間に弦へ入る1周期ぶんの力。角の丸い矩形（はじく位置で幅が決まる）と指先の雑音。"""
    w = max(2.0, beta * period)
    n = int(period + 4 * SR / fc + SR * noise_ms / 1000 * 2.5) + 4
    t = np.arange(n)
    x = np.clip(w - t + 1, 0, 1) * np.clip(t + 0.5, 0, 1)
    x = onepole(onepole(x, fc), fc * 1.3)
    if noise > 0:
        z = r.standard_normal(n) * np.exp(-t / (SR * noise_ms / 1000))
        z = eq(z, ("hp", 700), ("lp", min(fc * 1.7, 9000)))
        x = x + noise * z
    return x


def ring(f0, n, strokes, *, t0, th, fh=3000.0, planes=((0.0, 0.6, 0.62), (0.45, 1.25, 0.38)), off=None, t_off=0.09, touch=0.45, touch_ms=2.5, r=None):
    """1本の弦を鳴らす。

    strokes = [(サンプル位置, 入力波形), …]（トレモロは何度も入れる）
    planes  = 振動面ごとの (ずれセント, 余韻の倍率, 混ぜる量)
    """
    exc = np.zeros(n)
    for at, p in strokes:
        place(exc, p, at)
    out = np.zeros(n)
    for cents, kt, mix in planes:
        f = f0 * 2 ** (cents / 1200)
        g, a = _loss(f, t0 * kt, th * kt, fh)
        size, c = _tune(f, a)
        gm = np.ones(n)
        # ピックや指が触れている間は前の振動が少し弱まる
        for at, _ in strokes[1:]:
            k = secs(touch_ms / 1000)
            hit = max(1, int(round(k * f / SR)))
            gm[max(0, at - k) : at] *= touch ** (1 / hit)
        if off is not None and off < n:
            goff = 10 ** (-3 / (f * t_off)) / g
            ramp = min(secs(0.012), n - off)
            gm[off : off + ramp] *= np.linspace(1, goff, ramp)
            gm[off + ramp :] *= goff
        out += mix * _ks(exc, gm, size, c, g, a)
    return out


# ---------------------------------------------------------------- 胴


def _modal_ir(seed, low, dense, length=0.4, direct=0.35, spread=0.6):
    """low = [(Hz, Q, dB), …] は左右共通、dense は 650 Hz より上に密に並ぶモード。"""
    r = rng("body", seed)
    n = secs(length)
    out = np.zeros((n, 2))
    fs, qs, gs, ps = [], [], [], []
    for i, (f, q, g) in enumerate(low):
        # 隣どうしの符号を逆にすると、モードの間に深い谷ができず音程ごとのムラが減る
        fs.append(f), qs.append(q), gs.append(10 ** (g / 20) * (-1) ** i), ps.append(0.0)
    base = [modes(n, np.array(fs), np.array([2.2 * q / f for f, q in zip(fs, qs)]), np.array(gs) * np.array(fs), np.array(ps))] * 2
    lo, hi, step, q0, g0, tilt = dense
    f = lo
    hs = [np.zeros(n), np.zeros(n)]
    while f < hi:
        q = q0 * r.uniform(0.7, 1.4)
        a = 10 ** ((g0 + tilt * math.log2(f / lo) + r.normal(0, 2.2)) / 20) * f
        sgn = r.choice([-1, 1])
        for ch in range(2):
            k = a * 10 ** (r.normal(0, 2.0 * spread) / 20) * sgn
            ph = r.uniform(-1, 1) * spread * 1.2
            hs[ch] += modes(n, np.array([f]), np.array([2.2 * q / f]), np.array([k]), np.array([ph]))
        f += step * (f / lo) ** 0.45 * r.uniform(0.55, 1.45)
    for ch in range(2):
        out[:, ch] = (base[ch] + hs[ch]) * TAU / SR
        out[0, ch] += direct
    return fades(out, 0, 0.05)


@lru_cache(maxsize=None)
def body(kind: str) -> np.ndarray:
    if kind == "guitar":
        ir = _modal_ir(
            "guitar",
            [(99, 11, -2.0), (193, 14, 0.0), (228, 17, -5.0), (287, 18, -6.0), (372, 20, -7.0), (431, 22, -8.0), (528, 24, -8.0), (604, 25, -10.0)],
            (690, 10500, 62, 26, -10.5, -1.5),
            direct=0.42,
        )
        ir = eq(ir, ("hp", 72, 0.7), ("pk", 240, -1.5, 1.0), ("pk", 1500, 1.0, 0.8), ("pk", 3300, -1.0, 0.9), ("hs", 7000, -2.0))
    elif kind == "mandolin":
        ir = _modal_ir(
            "mandolin",
            [(208, 9, -5.0), (292, 9, -5.0), (398, 14, -2.0), (452, 16, -4.0), (538, 18, -5.0), (640, 20, -6.0)],
            (760, 12000, 85, 24, -8.0, -1.0),
            length=0.3,
            direct=0.40,
        )
        ir = eq(ir, ("hp", 170, 0.7), ("pk", 1100, 1.0, 0.8), ("pk", 3300, -3.0, 0.8), ("hs", 8000, -3.0), ("lp", 13500))
    elif kind == "bass":
        ir = _modal_ir(
            "bass",
            [(61, 7, -5.0), (98, 9, -2.0), (112, 10, -4.0), (158, 10, -2.0), (205, 11, -2.5), (262, 12, -3.0), (345, 12, -4.0), (440, 13, -6.0), (560, 14, -8.0)],
            (650, 4200, 90, 16, -13, -4.5),
            length=0.35,
            direct=0.5,
            spread=0.35,
        )
        ir = eq(ir, ("hp", 38, 0.7), ("pk", 280, 2.5, 0.8), ("pk", 650, 3.0, 0.7), ("hs", 2600, -4.0))
    elif kind == "viola":  # ピチカートの弦楽器
        ir = _modal_ir(
            "viola",
            [(232, 12, -4.0), (285, 13, -3.0), (405, 14, -3.0), (462, 15, -2.0), (548, 16, -3.0), (690, 17, -5.0)],
            (780, 9500, 95, 20, -9.5, -1.8),
            length=0.25,
            direct=0.38,
        )
        ir = eq(ir, ("hp", 110, 0.7), ("pk", 2700, -1.0, 0.8), ("hs", 6500, -3.0))
    elif kind == "harp":  # 細長い共鳴箱。山は低めで、どれもゆるやか
        ir = _modal_ir(
            "harp",
            [(92, 7, -6.0), (148, 8, -3.0), (212, 9, -2.0), (276, 10, -3.0), (350, 11, -4.0), (438, 12, -5.0), (545, 13, -7.0)],
            (660, 9000, 80, 16, -15.0, -1.6),
            length=0.35,
            direct=0.62,
            spread=0.7,
        )
        ir = eq(ir, ("hp", 58, 0.7), ("pk", 260, 1.0, 0.8), ("pk", 1900, 3.0, 0.7), ("hs", 6500, -3.0))
    else:
        raise ValueError(kind)
    # 200–2000 Hz の平均が 0 dB になるようにそろえる
    m = 1 << 15
    f = np.fft.rfftfreq(m, 1 / SR)
    h = np.abs(np.fft.rfft(ir, m, axis=0))
    ok = (f > 200) & (f < 2000)
    return ir / np.sqrt((h[ok] ** 2).mean())


def through(kind: str, x: np.ndarray) -> np.ndarray:
    ir = body(kind)
    if x.ndim == 1:
        x = np.column_stack([x, x])
    return np.column_stack([signal.oaconvolve(x[:, c], ir[:, c])[: len(x)] for c in range(2)])


# ---------------------------------------------------------------- 楽器

OPEN = (40, 45, 50, 55, 59, 64)  # ギターの開放弦 E A D G B E


def _amp(vel, span=24.0):
    return 10 ** ((vel - 1) * span / 20)


def _raw_guitar(pitch, dur, vel, r, string=None, tail=0.35, mute=False, soft=0.0, vib=0.0):
    if string is None:
        c = [i for i, o in enumerate(OPEN) if o <= pitch]
        string = c[-1] if c else 0
    fret = max(0, pitch - OPEN[string])
    length = 65.0 * 2 ** (-fret / 12)
    beta = float(np.clip((13.5 + r.normal(0, 0.8)) / length, 0.12, 0.46))
    f0 = float(hz(pitch)) * 2 ** (r.normal(0, 0.9) / 1200)
    wound = string <= 2
    k = 2 ** (-fret / 16)
    t0 = (4.6, 4.2, 3.7, 2.7, 2.4, 2.1)[string] * k
    th = (0.55, 0.55, 0.52, 0.46, 0.44, 0.42)[string] * (0.8 + 0.4 * vel)
    fc = (1300 + 5200 * vel**1.35) * (1 + 0.2 * (string - 2.5) / 2.5) * (1 - 0.45 * soft)
    fc = max(fc, f0 * 1.6)
    if mute:  # 手のひらで軽く押さえたミュート奏法
        t0, th = 0.22, 0.05
    n = secs(dur + tail)
    p = _pulse(SR / f0, beta, fc, (0.05 if wound else 0.035) * (0.5 + vel), r)
    x = ring(f0, n, [(0, p)], t0=t0, th=th, fh=2600, planes=((0.0, 0.62, 0.6), (r.uniform(0.3, 0.8), 1.2, 0.4)), off=secs(dur), t_off=0.075 if not mute else 0.05)
    if vib and dur > 0.45:
        x = vibrato(x, vib, r.uniform(4.9, 5.5), delay=0.22, ramp=0.35)
    return x * _amp(vel)


def _raw_mandolin(pitch, dur, vel, r, strokes=None, tail=0.3):
    """strokes = [(秒, 強さ), …]。2本の同じ高さの弦をほんの少しずらして重ねる。"""
    f0 = float(hz(pitch))
    n = secs(dur + tail)
    strokes = strokes or [(0.0, vel)]
    t0 = float(np.interp(pitch, [55, 64, 76, 88], [2.4, 1.9, 1.25, 0.8]))
    th = float(np.interp(pitch, [55, 88], [0.55, 0.36]))
    out = np.zeros(n)
    det = r.uniform(1.1, 2.0)
    for s in (-1, 1):
        f = f0 * 2 ** (s * det / 1200)
        ps = []
        for t, v in strokes:
            fc = max(2600 + 6200 * v**1.35, f0 * 1.8)
            beta = float(np.clip(r.normal(0.19, 0.015), 0.13, 0.26))
            p = _pulse(SR / f, beta, fc, 0.10 * (0.5 + v), r, noise_ms=2.2) * _amp(v)
            # 2本目はわずかに遅れて鳴る。位相が打ち消し合わない範囲にとどめる
            ps.append((secs(t) + (0 if s < 0 else int(r.uniform(0.03, 0.15) * SR / f)), p))
        out += (0.56 if s < 0 else 0.44) * ring(f, n, ps, t0=t0, th=th, fh=4200, planes=((0.0, 1.0, 1.0),), off=secs(dur), t_off=0.06, touch=0.35, touch_ms=3.0)
    return out


def tremolo_strokes(dur, vel, r, rate=12.6, swell=0.12, first=1.0):
    """マンドリンのトレモロ。下・上のピッキングを交互に、強さも間隔も少しずつ揺らす。"""
    out = []
    t = 0.0
    k = 0
    n = max(1, int(round(dur * rate)))
    step = dur / n
    while k < n:
        u = k / max(1, n - 1)
        # 出だしをはっきり、続きはそっと、まん中でふくらんで終わりは引く
        e = 0.74 + swell * math.sin(math.pi * u) - 0.10 * u
        v = vel * (first if k == 0 else e * (1.0 if k % 2 == 0 else 0.88)) * (1 + r.normal(0, 0.04))
        out.append((max(0.0, t + (r.normal(0, 0.0035) if k else 0)), float(np.clip(v, 0.05, 1))))
        k += 1
        t = k * step
    return out


def _raw_bass(pitch, dur, vel, r, tail=0.25):
    f0 = float(hz(pitch)) * 2 ** (r.normal(0, 1.2) / 1200)
    n = secs(dur + tail)
    beta = float(np.clip(r.normal(0.185, 0.010), 0.15, 0.22))
    fc = 640 + 1500 * vel**1.3
    t0 = float(np.interp(pitch, [28, 40, 52], [2.3, 1.7, 1.1]))
    p = _pulse(SR / f0, beta, fc, 0.05 * (0.5 + vel), r, noise_ms=7)
    x = ring(f0, n, [(0, p)], t0=t0, th=0.44, fh=950, planes=((0.0, 0.7, 0.6), (0.7, 1.3, 0.4)), off=secs(dur), t_off=0.11)
    # スマホの小さなスピーカーは基音をほとんど出せない。倍音を少し足して、音の高さが伝わるようにする
    k = 1.5 / (np.abs(x).max() + 1e-9)
    x = 0.72 * x + 0.28 * (np.tanh(k * x + 0.35) - math.tanh(0.35)) / k
    # 指板に触れる軽い「コッ」
    k = secs(0.03)
    click = eq(r.standard_normal(k) * np.exp(-np.arange(k) / (0.005 * SR)), ("bp", 950, 0.8))
    place(x, click, 0, 0.09 * vel)
    return x * _amp(vel, 20)


def _raw_pizz(pitch, dur, vel, r, tail=0.2, players=3):
    n = secs(dur + tail)
    out = np.zeros(n)
    for k in range(players):
        f0 = float(hz(pitch)) * 2 ** (r.normal(0, 3.0) / 1200)
        beta = float(np.clip(r.normal(0.17, 0.02), 0.1, 0.25))
        fc = max(1300 + 4200 * vel**1.35, f0 * 1.7)
        t0 = float(np.interp(pitch, [36, 48, 60, 72, 84], [1.1, 0.75, 0.5, 0.36, 0.26]))
        # 出だしは数ミリ秒ずつばらつくが、基音が打ち消し合わないよう、ずれは周期の整数倍の近くにとどめる
        w = SR / f0
        at = 0 if k == 0 else int((round(r.uniform(0.0015, 0.011) * f0) + r.uniform(-0.1, 0.1)) * w)
        at = max(0, at)
        p = _pulse(SR / f0, beta, fc, 0.08 * (0.5 + vel), r, noise_ms=4)
        out += ring(f0, n, [(at, p)], t0=t0, th=0.12, fh=2400, off=secs(dur), t_off=0.07) / math.sqrt(players)
    return out * _amp(vel, 22)


def _raw_harp(pitch, dur, vel, r, tail=0.7, near=0.0):
    """指の腹で、弦のまん中寄りをはじく。角のない出だしと、長い余韻。near を上げると響板に近い、硬めの音。"""
    f0 = float(hz(pitch)) * 2 ** (r.normal(0, 0.8) / 1200)
    n = secs(dur + tail)
    beta = float(np.clip(r.normal(0.36 - 0.20 * near, 0.02), 0.10, 0.44))
    fc = max((1500 + 4300 * vel**1.3) * (1 + 0.8 * near), f0 * 2.4)
    t0 = float(np.interp(pitch, [36, 48, 60, 72, 84, 96], [6.0, 5.0, 3.8, 2.5, 1.5, 0.9]))
    p = _pulse(SR / f0, beta, fc, 0.045 * (0.5 + vel), r, noise_ms=5)
    x = ring(f0, n, [(0, p)], t0=t0, th=0.72, fh=2600, planes=((0.0, 0.70, 0.60), (r.uniform(0.3, 0.7), 1.25, 0.40)), off=secs(dur), t_off=0.32)
    return x * _amp(vel, 22)


_RAW = {
    "guitar": (_raw_guitar, "guitar"),
    "mandolin": (_raw_mandolin, "mandolin"),
    "bass": (_raw_bass, "bass"),
    "pizz": (_raw_pizz, "viola"),
    "harp": (_raw_harp, "harp"),
}


@lru_cache(maxsize=None)
def level_of(kind: str, pitch: int) -> float:
    """音域で聞こえの大きさがそろうように、1音ずつ測って補正する倍率。"""
    raw, b = _RAW[kind]
    e = [10 ** (lufs(through(b, raw(pitch, 0.7, 0.7, rng("level", kind, pitch, i)))[: secs(0.6)]) / 10) for i in range(5)]
    return db((-20.0 - 10 * math.log10(np.mean(e))) * 0.85)


def _slide(r, up):
    """巻き弦の上を左手の指がすべる「キュッ」。ごく小さく、ときどきだけ。"""
    m = secs(r.uniform(0.045, 0.080))
    u = np.linspace(0, 1, m)
    f = r.uniform(1150, 1700) * 2 ** ((0.55 if up else -0.45) * u)
    side = onepole(r.standard_normal(m), 220) * 9
    rub = eq(r.standard_normal(m), ("bp", 2100, 0.8))
    return (np.sin(TAU * np.cumsum(f) / SR) * side * 0.5 + rub * 0.6) * np.sin(np.pi * u) ** 1.4


def play(kind: str, events, n: int) -> np.ndarray:
    """Event の列を1つのステム（ステレオ）にする。"""
    raw, b = _RAW[kind]
    dry = np.zeros(n)
    last = {}  # 弦ごとの直前の高さ（ギターの運指の雑音用）
    for i, e in enumerate(events):
        r = rng(kind, i, e.pitch, round(e.t, 4))
        x = raw(e.pitch, e.dur, e.vel, r, **e.extra)
        g = level_of(kind, e.pitch)
        place(dry, x, secs(e.t), g)
        st = e.extra.get("string")
        if kind == "guitar" and st is not None and st <= 2:
            was = last.get(st, e.pitch)
            if was != e.pitch and OPEN[st] < min(was, e.pitch) and r.random() < 0.30:
                q = _slide(r, e.pitch > was)
                place(dry, q, secs(e.t - 0.012) - len(q), g * _amp(e.vel) * 0.023)
            last[st] = e.pitch
    return through(b, dry)
