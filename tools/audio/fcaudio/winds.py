"""息と蛇腹の楽器（クラリネット、口笛、ホルン、ファゴット、アコーディオン）と、弓で弾く弦（チェロの旋律、合奏のパッド）。

倍音を1本ずつ足す加算合成だが、音量・明るさ・音程の曲線を「1つの旋律線」として作るのが要点。
息の立ち上がり、音のつなぎ、遅れてかかるビブラート、息の雑音があると発振器の音に聞こえなくなる。
"""

from __future__ import annotations

import math

import numpy as np
from numba import njit

from .core import SR, TAU, eq, hz, onepole, pan, place, rng, secs, smoothstep, wander


@njit(cache=True, fastmath=True)
def _harm(inc, amp, tilt, tables, row, phase, fcut):
    """位相を積み上げながら倍音を足す。

    inc: 1サンプルの位相の進み, tilt: 1オクターブごとの追加の傾き(dB),
    tables: 音域ごとの倍音の強さ(振幅), row: どの行を使うか(実数で補間)
    """
    n = len(inc)
    kmax = tables.shape[1]
    lg = np.empty(kmax)
    for k in range(kmax):
        lg[k] = math.log2(k + 1)
    out = np.zeros(n)
    w = np.zeros(kmax)
    p = phase
    two_pi = 2 * math.pi
    for i in range(n):
        p += inc[i]
        if p > two_pi:
            p -= two_pi
        if amp[i] < 1e-6:
            continue
        if (i & 31) == 0 or w[0] == 0.0:
            r0 = int(row[i])
            fr = row[i] - r0
            r1 = min(r0 + 1, tables.shape[0] - 1)
            lim = fcut * two_pi / 44100.0 / max(inc[i], 1e-6)
            for k in range(kmax):
                if k + 1 > lim:
                    w[k] = 0.0
                else:
                    e = 1.0 if k + 1 < lim * 0.75 else (lim - (k + 1)) / (lim * 0.25)
                    w[k] = (tables[r0, k] * (1 - fr) + tables[r1, k] * fr) * 10 ** (tilt[i] * lg[k] / 20) * e
        c2 = 2 * math.cos(p)
        s0 = 0.0
        s1 = math.sin(p)
        acc = 0.0
        for k in range(kmax):
            acc += w[k] * s1
            s2 = c2 * s1 - s0
            s0 = s1
            s1 = s2
        out[i] = acc * amp[i]
    return out


def _table(rows, kmax):
    """[(MIDI, [各倍音のdB…]), …] を行列に。足りない高次は最後の傾きで延ばす。"""
    out = np.zeros((len(rows), kmax))
    for i, (_, g) in enumerate(rows):
        g = list(g)
        while len(g) < kmax:
            g.append(g[-2] - 2.6 if len(g) > 2 else g[-1] - 4)
        a = 10 ** (np.array(g[:kmax]) / 20)
        out[i] = a / np.sqrt((a**2).sum())
    return np.array([m for m, _ in rows], float), out


# 音域ごとの倍音の形 (dB)。低い音は奇数倍音が勝ち、上の音域では偶数倍音も混ざる
_CLARINET = _table(
    [
        (50, [0, -30, -3, -26, -7, -20, -12, -20, -16, -22, -20, -26, -25]),
        (60, [0, -27, -5, -24, -11, -21, -15, -22, -20, -26, -25, -30, -30]),
        (69, [0, -22, -8, -21, -15, -22, -21, -26, -27, -31, -33, -36, -38]),
        (74, [0, -15, -10, -19, -19, -25, -27, -31, -34, -38, -41]),
        (84, [0, -13, -16, -24, -28, -34, -38, -43, -48]),
    ],
    16,
)
_WHISTLE = _table(
    [
        (60, [0, -13, -17, -29, -35, -43]),
        (72, [0, -15, -21, -32, -40, -49]),
        (84, [0, -21, -31, -43, -52, -60]),
    ],
    6,
)


def _resonant(lo, hi, kmax, curve, step=1.0):
    """管や胴の「この高さがよく鳴る」という形 curve(Hz)→dB から、lo..hi の音ごとの倍音の表を作る。

    共鳴の山は音の高さが変わっても動かないので、倍音の強さのほうが音ごとに変わる。
    """
    ms = np.arange(lo, hi + step / 2, step)
    k = np.arange(1, kmax + 1)
    out = np.zeros((len(ms), kmax))
    for i, m in enumerate(ms):
        a = 10 ** (curve(float(hz(m)) * k) / 20)
        out[i] = a / np.sqrt((a**2).sum())
    return ms.astype(float), out


def _peaks(f, *ps):
    """(中心Hz, 高さdB, 幅オクターブ) の山を足し合わせる。"""
    return sum(g * np.exp(-0.5 * (np.log2(f / c) / w) ** 2) for c, g, w in ps)


def _horn_curve(f):
    """まるい音の金管。340 Hz のあたりがふくよかに鳴り、700 Hz から上は急に減る。"""
    return -7 * np.log10(1 + (f / 700) ** 4.2) - 10 * np.log10(1 + (150 / f) ** 4) + _peaks(f, (340, 2.5, 0.45), (1250, 2.0, 0.25))


def _reed_low_curve(f):
    """ダブルリードの低い管（ファゴット風）。基音より 450 Hz あたりの倍音が強く、少し鼻にかかる。"""
    return -4.5 * np.log2(f / 200) - 14 * np.log10(1 + (190 / f) ** 2.4) + _peaks(f, (455, 13, 0.26), (1200, 9, 0.20), (2150, 4, 0.18)) - 9 * np.log10(1 + (f / 3200) ** 5)


def _cello_curve(f):
    """チェロの胴。低い山と谷に、細かい凹凸を重ねる。ビブラートでこの凹凸をなぞると、弓の音らしく倍音がゆらめく。"""
    base = -3.4 * np.log2(f / 100) + _peaks(f, (112, 2, 0.16), (195, 4, 0.18), (262, 3, 0.12), (440, 4, 0.22), (620, 2, 0.15), (1900, 3, 0.42)) - 9 * np.log10(1 + (f / 2600) ** 4.5)
    r = rng("cello", "bumps")
    c = np.geomspace(300, 9000, 70) * 2 ** r.uniform(-0.02, 0.02, 70)
    return base + sum(g * np.exp(-0.5 * (np.log2(f / q) / 0.028) ** 2) for q, g in zip(c, r.uniform(-5.0, 4.0, 70)))


_HORN = _resonant(38, 79, 16, _horn_curve)
_REED_LOW = _resonant(33, 74, 26, _reed_low_curve)
_CELLO = _resonant(35, 77, 30, _cello_curve, 0.25)


def _rows(m_grid, m):
    return np.clip(np.interp(m, m_grid, np.arange(len(m_grid))), 0, len(m_grid) - 1.0001)


PRESETS = {
    # attack/release は秒、vib はセント、scoop は出だしの音程のずり上げ（セント）
    # swell は音量が増えたときに明るくなる度合い、body は最後に通す胴や管の色、air は息や弓の雑音の色
    "clarinet": dict(
        table=_CLARINET, attack=0.042, release=0.075, vib=9, vrate=5.1, scoop=-22, glide=0.032, soft=-5.5, noise=0.017, chiff=0.05, dip=0.55,
        body=(("hp", 120), ("pk", 620, 1.5, 0.9), ("pk", 1450, 2.0, 1.1), ("pk", 3000, -0.5, 0.9), ("hs", 6000, -2)),
    ),
    "whistle": dict(
        table=_WHISTLE, attack=0.050, release=0.090, vib=17, vrate=5.3, scoop=-38, glide=0.055, soft=-4.0, noise=0.055, chiff=0.06, dip=0.70,
        body=(("hp", 250), ("hs", 4200, -4)),
    ),
    "horn": dict(
        table=_HORN, attack=0.070, release=0.135, vib=3, vrate=4.6, scoop=-16, glide=0.045, soft=-6.0, swell=7.0, noise=0.010, chiff=0.03, dip=0.60,
        air=(("bp", 900, 0.6), ("hs", 3000, -8)), body=(("hp", 95), ("hs", 3500, -4)),
    ),
    "bassoon": dict(
        table=_REED_LOW, attack=0.026, release=0.060, vib=6, vrate=5.0, scoop=-20, glide=0.024, soft=-3.5, swell=3.0, noise=0.012, chiff=0.05, dip=0.50,
        air=(("bp", 1300, 0.6), ("hs", 5000, -6)), body=(("hp", 60), ("hs", 4500, -3)),
    ),
    "cello": dict(
        table=_CELLO, attack=0.095, release=0.120, vib=17, vrate=5.4, scoop=-10, glide=0.048, soft=-3.0, swell=4.5, noise=0.011, chiff=0.05, dip=0.62,
        trace=True, air=(("bp", 1900, 0.5), ("hs", 4500, -9)), body=(("hp", 55), ("hs", 5000, -3)),
    ),
}


def line(kind: str, events, n: int, seed=None) -> np.ndarray:
    """旋律線を1本ぶん鳴らす（モノラル）。同時に2音は出さない楽器用。

    seed: 同じ旋律を何人かで重ねるとき、人ごとに変える番号。音程と揺れが少しずつずれる。
    音符の extra に scoop（セント）を入れると、その音だけ、しゃくり上げる深さを変えられる。
    """
    ps = PRESETS[kind]
    r = rng("line", kind, len(events), n) if seed is None else rng("line", kind, len(events), n, seed)
    grid, table = ps["table"]
    pitch = np.zeros(n)
    amp = np.zeros(n)
    bright = np.full(n, -3.0)
    vibd = np.zeros(n)
    chiff = np.zeros(n)
    ev = sorted(events, key=lambda e: e.t)
    if not ev:
        return np.zeros(n)
    pitch[:] = ev[0].pitch
    for i, e in enumerate(ev):
        nxt = ev[i + 1] if i + 1 < len(ev) else None
        prv = ev[i - 1] if i else None
        slur_in = prv is not None and "_" in prv.art and e.t - (prv.t + prv.dur) < 0.06
        slur_out = nxt is not None and "_" in e.art and nxt.t - (e.t + e.dur) < 0.06
        a = secs(e.t)
        held = e.dur * (0.52 if "'" in e.art else 0.94)
        end = secs(nxt.t) if slur_out else secs(e.t + held)
        end = min(max(end, a + secs(0.05)), n)
        m = end - a
        if m <= 0:
            continue
        t = np.arange(m) / SR
        # 音程
        g = secs(ps["glide"])
        if slur_in:
            k = min(g, m)
            pitch[a : a + k] = prv.pitch + (e.pitch - prv.pitch) * smoothstep(np.arange(k) / g)
            pitch[a + k :] = e.pitch
        else:
            pitch[a:] = e.pitch
            sc = ps["scoop"] * (0.6 + 0.8 * r.random()) / 100
            if "scoop" in e.extra:
                pitch[a:end] += e.extra["scoop"] / 100 * (1 - smoothstep(t / e.extra.get("slide", 0.09)))
            else:
                pitch[a:end] += sc * np.exp(-t / 0.028)
        # 音量: 立ち上がり→わずかに落ち着く→長い音はふくらんで引く
        lv = 10 ** ((e.vel - 1) * 20 / 20)
        att = ps["attack"] * (1.25 - 0.5 * e.vel)
        if slur_in:
            s = 1 - (1 - ps["dip"]) * np.exp(-0.5 * ((t - 0.012) / 0.014) ** 2)
        else:
            s = 1 - np.exp(-((t / att) ** 1.7) * 2.2)
            s *= 1 + 0.14 * np.exp(-0.5 * ((t - att * 1.9) / 0.03) ** 2)
        u = t / max(m / SR, 1e-3)
        if m / SR > 0.42:
            s = s * (0.90 + 0.13 * np.sin(np.pi * np.clip(u, 0, 1) ** 0.9) - 0.13 * smoothstep((u - 0.62) / 0.38))
        else:
            s = s * (1 - 0.10 * u)
        amp[a:end] = np.maximum(amp[a:end] * 0, lv * s)
        bright[a:end] = ps["soft"] * (1.25 - e.vel) + ps.get("swell", 2.2) * (s - 1)
        vibd[a:end] = ps["vib"] * smoothstep((t - 0.20) / 0.35) * (1 if m / SR > 0.38 else 0.25)
        if not slur_in:
            k = min(secs(0.045), n - a)
            chiff[a : a + k] = np.maximum(chiff[a : a + k], lv * np.sin(np.pi * np.arange(k) / k) ** 1.5)
        if not slur_out:
            k = min(secs(ps["release"] * 3), n - end)
            rel = np.exp(-np.arange(k) / SR / (ps["release"] / 2.6))
            amp[end : end + k] = amp[end - 1] * rel
            bright[end : end + k] = bright[end - 1] - 7 * (1 - rel)
    amp = onepole(amp, 160)
    # 人の揺れ
    t = np.arange(n) / SR
    rate = ps["vrate"] * (1 + 0.05 * wander(n, r, 0.8))
    vph = np.cumsum(TAU * rate / SR)
    vib = np.sin(vph) * vibd
    cents = vib + 2.2 * wander(n, r, 3.0) + 1.2 * wander(n, r, 11)
    if seed is not None:
        cents = cents + r.normal(0, 3.0)
    amp = amp * (1 + 0.035 * wander(n, r, 6) + 0.06 * np.sin(vph + 0.6) * vibd / max(ps["vib"], 1))
    f = hz(pitch) * 2 ** (cents / 1200)
    inc = TAU * f / SR
    x = _harm(inc, amp, bright, table, _rows(grid, pitch + cents / 100 if ps.get("trace") else pitch), 0.0, 11000.0)
    # 息
    z = r.standard_normal(n)
    if kind == "whistle":
        # 口笛は音の高さのまわりに息が集まる: 発振音にゆっくりした雑音を掛けた側帯
        side = onepole(onepole(z, 260), 260) * 12
        car = np.sin(np.cumsum(inc))
        breath = car * side * 0.5 + 0.55 * eq(r.standard_normal(n), ("bp", 2600, 0.7))
    else:
        breath = eq(z, *ps.get("air", (("bp", 1900, 0.6), ("hs", 5000, -6)))) * 1.3
    x = x + ps["noise"] * breath * amp + ps["chiff"] * eq(r.standard_normal(n), ("bp", 2200, 0.8)) * chiff
    return eq(x, *ps["body"])


# ---------------------------------------------------------------- アコーディオン

_REED = np.array([0, -2.5, -5, -7.5, -9, -11.5, -13, -16, -18, -20, -21.5, -24, -26, -28, -30, -32, -34, -36, -38, -40, -42, -44], float)


def _reed_table():
    a = 10 ** (_REED / 20)
    return (a / np.sqrt((a**2).sum()))[None, :]


def accordion(events, n: int, reeds=(0.0, 9.0), octave=0.0, seed="acc", bright=0.0) -> np.ndarray:
    """蛇腹で鳴る2枚リード（ほどよいうなり）。ステレオ。

    reeds: 主リードからのずれ（A4 でのセント。高い音ほど小さくなるよう補正する）
    octave: 1オクターブ下のリードを混ぜる量
    """
    out = np.zeros((n, 2))
    tab = _reed_table()
    for i, e in enumerate(events):
        r = rng(seed, i, e.pitch, round(e.t, 3))
        short = "'" in e.art
        held = e.dur * (0.62 if short else 0.97)
        rel = 0.055 if short else 0.11
        m = secs(held + rel * 5)
        t = np.arange(m) / SR
        att = 0.028 if short else 0.075
        s = 1 - np.exp(-((t / att) ** 1.6) * 2)
        if held > 0.6:
            s *= 0.86 + 0.16 * np.sin(np.pi * np.clip(t / held, 0, 1)) ** 1.2
        k = secs(held)
        s[k:] *= np.exp(-(t[k:] - t[k]) / (rel / 2.3))
        lv = 10 ** ((e.vel - 1) * 20 / 20)
        # 蛇腹のかすかな震え
        s = s * (1 + 0.025 * wander(m, r, 5.0))
        f0 = float(hz(e.pitch))
        tilt = -2.6 + 3.0 * e.vel + bright + 3.0 * (s / max(s.max(), 1e-6) - 1)
        L = np.zeros(m)
        R = np.zeros(m)
        sets = [(c * (440 / f0) ** 0.55, 1.0 if c == 0 else 0.85, 1.0) for c in reeds]
        if octave:
            sets.append((-0.8, octave, 0.5))
        for j, (c, g, mul) in enumerate(sets):
            cents = c + 1.0 * wander(m, r, 1.6) - 10 * np.exp(-t / 0.03)
            inc = TAU * f0 * mul * 2 ** (cents / 1200) / SR
            y = _harm(inc, s * lv * g, tilt, tab, np.zeros(m), r.uniform(0, TAU), 9000.0)
            w = 0.5 + 0.16 * (-1) ** j
            L += y * w * 1.4
            R += y * (1 - w) * 1.4
        # 空気の音
        air = eq(r.standard_normal(m), ("bp", 1500, 0.6)) * s * lv * 0.010
        a = secs(e.t)
        place(out[:, 0], L + air, a)
        place(out[:, 1], R + air, a)
    # 木の箱の鳴り
    return eq(out, ("hp", 150, 0.7), ("pk", 430, -1.5, 0.9), ("pk", 1100, 1.5, 1.0), ("pk", 2900, -2.0, 0.9), ("hs", 5000, -3.5), ("lp", 10500))


# ---------------------------------------------------------------- 弦のパッド


def _bow_table(kind):
    k = np.arange(1, 29)
    g = -6.0 * np.log2(k)
    # 高い倍音はさらに落とす
    g -= 2.4 * np.maximum(k - 8, 0) ** 0.8
    a = 10 ** (g / 20)
    return (a / np.sqrt((a**2).sum()))[None, :]


def ensemble(events, n: int, seed="pad", players=5, attack=0.35, release=0.5, bright=0.0, trem=0.0, width=0.8, low=False) -> np.ndarray:
    """数人で弾く弦。1人ずつ音程・ビブラート・出だしをずらして重ねる。ステレオ。

    trem>0 でトレモロ（弓を細かく返す）を混ぜる。low=True はチェロとコントラバス（下を削らず、胴の低い山を足す）。
    """
    out = np.zeros((n, 2))
    tab = _bow_table("strings")
    for i, e in enumerate(events):
        rel = e.extra.get("release", release)
        att = e.extra.get("attack", attack)
        m = secs(e.dur + rel * 2.2)
        t = np.arange(m) / SR
        a = secs(e.t)
        lv = 10 ** ((e.vel - 1) * 20 / 20) / math.sqrt(players)
        f0 = float(hz(e.pitch))
        for p in range(players):
            r = rng(seed, i, e.pitch, p, round(e.t, 3))
            d = r.uniform(0, 0.05)
            u = np.maximum(t - d, 0)
            s = smoothstep(u / (att * r.uniform(0.85, 1.25)))
            k = min(secs(e.dur), m - 1)
            s[k:] *= np.exp(-(t[k:] - t[k]) / (rel / 2.2))
            s *= 1 + 0.06 * wander(m, r, 2.5)
            if trem:
                rate = r.uniform(11.0, 13.0)
                s *= 1 - trem * (0.5 + 0.5 * np.sin(TAU * rate * t + r.uniform(0, TAU) + 0.8 * wander(m, r, 4)))
            vib = r.uniform(5, 11) * smoothstep((t - 0.3) / 0.5) * np.sin(TAU * r.uniform(4.8, 6.1) * t + r.uniform(0, TAU))
            cents = r.normal(0, 4.5) + vib + 2.0 * wander(m, r, 1.2)
            inc = TAU * f0 * 2 ** (cents / 1200) / SR
            y = _harm(inc, s * lv, np.full(m, -3.5 + 3.0 * e.vel + bright), tab, np.zeros(m), r.uniform(0, TAU), 9500.0)
            y = y + eq(r.standard_normal(m), ("bp", 2300, 0.5)) * s * lv * 0.012
            q = (p / max(1, players - 1) * 2 - 1) * width * (1 if i % 2 else -1)
            place(out, pan(y, q), a)
    if low:
        return eq(out, ("hp", 48, 0.7), ("pk", 115, 1.5, 1.2), ("pk", 205, 2.0, 1.2), ("pk", 430, 1.5, 1.0), ("pk", 1400, -2.0, 0.7), ("hs", 3200, -6))
    return eq(out, ("hp", 140, 0.7), ("pk", 290, 0.5, 1.2), ("pk", 480, 0.5, 1.2), ("pk", 2800, -1.0, 0.8), ("hs", 5500, -3))
