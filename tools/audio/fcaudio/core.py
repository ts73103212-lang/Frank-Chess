"""音づくりの土台。フィルタ・包絡・ノイズ・音量計測・リミッターなど、どの楽器からも使う部品。

すべて 44.1 kHz の float64 で計算し、最後に MP3 へ渡すときだけ float32 にする。
乱数は必ず rng() から作る。名前が同じなら結果も同じなので、何度ビルドしても同じ音になる。
"""

from __future__ import annotations

import math
import zlib

import numpy as np
from numba import njit
from scipy import signal

SR = 44100
TAU = 2 * math.pi


def rng(*keys) -> np.random.Generator:
    """名前から決まる乱数。Python の hash() は実行ごとに変わるので使わない。"""
    return np.random.default_rng(zlib.crc32("/".join(map(str, keys)).encode()))


def secs(t: float) -> int:
    return int(round(t * SR))


def db(x):
    return 10 ** (np.asarray(x, float) / 20) if np.ndim(x) else 10 ** (x / 20)


def todb(x):
    return 20 * np.log10(np.maximum(np.abs(x), 1e-12))


def hz(midi):
    return 440.0 * 2 ** ((np.asarray(midi, float) - 69) / 12) if np.ndim(midi) else 440.0 * 2 ** ((midi - 69) / 12)


# ---------------------------------------------------------------- フィルタ


def _rbj(kind: str, f: float, q: float, gain: float):
    f = min(f, SR * 0.49)
    w = TAU * f / SR
    c, s = math.cos(w), math.sin(w)
    a = 10 ** (gain / 40)
    al = s / (2 * q)
    if kind == "lp":
        b = [(1 - c) / 2, 1 - c, (1 - c) / 2]
        d = [1 + al, -2 * c, 1 - al]
    elif kind == "hp":
        b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]
        d = [1 + al, -2 * c, 1 - al]
    elif kind == "bp":
        b = [al, 0, -al]
        d = [1 + al, -2 * c, 1 - al]
    elif kind == "pk":
        b = [1 + al * a, -2 * c, 1 - al * a]
        d = [1 + al / a, -2 * c, 1 - al / a]
    elif kind in ("ls", "hs"):
        r = 2 * math.sqrt(a) * al
        k = 1 if kind == "ls" else -1
        b = [
            a * ((a + 1) - k * (a - 1) * c + r),
            k * 2 * a * ((a - 1) - k * (a + 1) * c),
            a * ((a + 1) - k * (a - 1) * c - r),
        ]
        d = [
            (a + 1) + k * (a - 1) * c + r,
            -k * 2 * ((a - 1) + k * (a + 1) * c),
            (a + 1) + k * (a - 1) * c - r,
        ]
    else:
        raise ValueError(kind)
    return np.array([b[0], b[1], b[2], d[0], d[1], d[2]]) / d[0]


def eq(x: np.ndarray, *bands) -> np.ndarray:
    """eq(x, ("hp", 40), ("pk", 300, -2, 1.0), ("hs", 8000, -3)) のように順にかける。

    形: (種類, 周波数[, ゲインdB][, Q])。lp/hp/bp は (種類, 周波数[, Q])。
    """
    if not bands:
        return x
    sos = []
    for b in bands:
        kind, f = b[0], b[1]
        if kind in ("lp", "hp", "bp"):
            sos.append(_rbj(kind, f, b[2] if len(b) > 2 else 0.7071, 0))
        else:
            sos.append(_rbj(kind, f, b[3] if len(b) > 3 else 0.8, b[2]))
    return signal.sosfilt(np.array(sos), x, axis=0)


def onepole(x, fc):
    a = math.exp(-TAU * fc / SR)
    return signal.lfilter([1 - a], [1, -a], x, axis=0)


def eq_response(bands, freqs):
    sos = []
    for b in bands:
        kind, f = b[0], b[1]
        if kind in ("lp", "hp", "bp"):
            sos.append(_rbj(kind, f, b[2] if len(b) > 2 else 0.7071, 0))
        else:
            sos.append(_rbj(kind, f, b[3] if len(b) > 3 else 0.8, b[2]))
    _, h = signal.sosfreqz(np.array(sos), worN=freqs, fs=SR)
    return h


# ---------------------------------------------------------------- 包絡・ノイズ


def env(points, n: int, curve: float = 1.0) -> np.ndarray:
    """折れ線の包絡。points = [(秒, 値), …]。curve>1 で立ち上がりがなめらかになる。"""
    t = np.arange(n) / SR
    xs, ys = zip(*points)
    e = np.interp(t, xs, ys)
    return e**curve if curve != 1.0 else e


def smoothstep(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def decay(n: int, t60: float) -> np.ndarray:
    return np.exp(-6.9078 * np.arange(n) / (max(t60, 1e-4) * SR))


def fades(x: np.ndarray, fin: float = 0.0, fout: float = 0.0) -> np.ndarray:
    """端をなめらかに 0 へ。ファイルの始まりと終わりのプチノイズを防ぐ。"""
    y = np.array(x, float)
    a, b = secs(fin), secs(fout)
    sh = (-1,) + (1,) * (y.ndim - 1)
    if a > 1:
        a = min(a, len(y))
        y[:a] *= (0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)).reshape(sh)
    if b > 1:
        b = min(b, len(y))
        y[-b:] *= (0.5 + 0.5 * np.cos(np.pi * np.arange(1, b + 1) / b)).reshape(sh)
    return y


def white(n: int, r: np.random.Generator) -> np.ndarray:
    return r.standard_normal(n)


def colored(n: int, r: np.random.Generator, slope_db: float = -3.0, lo: float = 20, hi: float = 20000) -> np.ndarray:
    """1オクターブあたり slope_db で傾けたノイズ（-3 でピンク）。RMS は 1。"""
    m = max(n, 2048)
    spec = np.fft.rfft(r.standard_normal(m))
    f = np.fft.rfftfreq(m, 1 / SR)
    g = np.zeros_like(f)
    ok = (f >= lo * 0.5) & (f <= min(hi * 1.6, SR / 2))
    g[ok] = (f[ok] / 1000) ** (slope_db / 6.0206)
    g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** 6) / np.sqrt(1 + (f / hi) ** 8)
    y = np.fft.irfft(spec * g, m)[:n]
    return y / (np.sqrt(np.mean(y**2)) + 1e-12)


def shaped_noise(n: int, r: np.random.Generator, curve) -> np.ndarray:
    """curve = [(Hz, dB), …] を対数周波数で結んだ形のノイズ。RMS は 1。"""
    m = max(n, 4096)
    spec = np.fft.rfft(r.standard_normal(m))
    f = np.maximum(np.fft.rfftfreq(m, 1 / SR), 1.0)
    xs, ys = zip(*curve)
    g = 10 ** (np.interp(np.log2(f), np.log2(xs), ys) / 20)
    y = np.fft.irfft(spec * g, m)[:n]
    return y / (np.sqrt(np.mean(y**2)) + 1e-12)


def wander(n: int, r: np.random.Generator, rate: float) -> np.ndarray:
    """ゆっくりした揺らぎ（およそ rate Hz、標準偏差 1）。演奏の生っぽさに使う。"""
    k = max(4, int(n / SR * rate) + 4)
    pts = r.standard_normal(k)
    x = np.linspace(0, k - 3.001, n) + 1
    i = x.astype(int)
    f = x - i
    p0, p1, p2, p3 = pts[i - 1], pts[i], pts[i + 1], pts[np.minimum(i + 2, k - 1)]
    y = p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)))
    return y / 0.85


def rms(x):
    return float(np.sqrt(np.mean(np.square(x)) + 1e-20))


def peak(x):
    return float(np.max(np.abs(x))) if len(x) else 0.0


def norm_peak(x, level_db=-1.0):
    return x * (db(level_db) / (peak(x) + 1e-12))


def place(dst: np.ndarray, src: np.ndarray, at: int, gain: float = 1.0) -> None:
    """dst の at サンプル目から src を足す（はみ出しは切る）。"""
    if at < 0:
        src = src[-at:]
        at = 0
    m = min(len(src), len(dst) - at)
    if m > 0:
        dst[at : at + m] += src[:m] * gain


def pan(x: np.ndarray, p: float) -> np.ndarray:
    """-1(左)..+1(右) の等パワー定位。中央で ±0 dB になるよう √2 をかける。"""
    a = (p + 1) * math.pi / 4
    return np.column_stack([x * math.cos(a), x * math.sin(a)]) * math.sqrt(2)


def stereo(x: np.ndarray) -> np.ndarray:
    return x if x.ndim == 2 else np.column_stack([x, x])


@njit(cache=True, fastmath=True)
def warp(x, pos):
    """x を実数位置 pos で読む（3次補間）。ビブラートやドップラーに使う。"""
    n = len(x)
    y = np.zeros(len(pos))
    for k in range(len(pos)):
        p = pos[k]
        i = int(math.floor(p))
        if i < 1 or i >= n - 2:
            if 0 <= i < n:
                y[k] = x[i] if i == 0 or i >= n - 2 else 0.0
            continue
        f = p - i
        a, b, c, d = x[i - 1], x[i], x[i + 1], x[i + 2]
        y[k] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
    return y


def vibrato(x, cents, rate, delay=0.25, ramp=0.4, phase=0.0):
    """単音にあとからビブラートをかける。"""
    n = len(x)
    t = np.arange(n) / SR
    depth = (2 ** (cents / 1200) - 1) / (TAU * rate) * SR
    d = depth * smoothstep((t - delay) / ramp)
    return warp(np.asarray(x, float), np.arange(n) + d * np.sin(TAU * rate * t + phase))


@njit(cache=True, fastmath=True)
def modes(n, freqs, t60s, gains, phases):
    """減衰する正弦波の和（モーダル合成）。木・金属・皮・胴鳴りはすべてこれで作る。"""
    y = np.zeros(n)
    sr = 44100.0
    for m in range(len(freqs)):
        f = freqs[m]
        if f <= 0 or f >= sr * 0.48:
            continue
        r = math.exp(-6.9078 / (t60s[m] * sr))
        w = 2 * math.pi * f / sr
        c = 2 * r * math.cos(w)
        r2 = r * r
        # s[n] = A r^n sin(wn + p) の漸化式
        s1 = gains[m] * math.sin(phases[m] - w) / r
        s2 = gains[m] * math.sin(phases[m] - 2 * w) / r2
        for i in range(n):
            s = c * s1 - r2 * s2
            y[i] += s
            s2 = s1
            s1 = s
            if (i & 1023) == 0 and i > 2048 and abs(s1) + abs(s2) < 1e-9:
                break
    return y


def modal(n, spec, phase=0.0):
    """spec = [(Hz, T60秒, ゲインdB), …]"""
    f, t, g = (np.array(v, float) for v in zip(*spec))
    ph = np.full(len(f), float(phase)) if np.ndim(phase) == 0 else np.asarray(phase, float)
    return modes(n, f, t, 10 ** (g / 20), ph)


def soft_clip(x, drive=1.0):
    return np.tanh(x * drive) / math.tanh(drive)


# ---------------------------------------------------------------- 音量計測 (ITU-R BS.1770)


def _k_sos():
    def shelf():
        g, q, fc = 3.999843853973347, 0.7071752369554196, 1681.974450955533
        k = math.tan(math.pi * fc / SR)
        vh = 10 ** (g / 20)
        vb = vh**0.4996667741545416
        a0 = 1 + k / q + k * k
        return [
            (vh + vb * k / q + k * k) / a0,
            2 * (k * k - vh) / a0,
            (vh - vb * k / q + k * k) / a0,
            1,
            2 * (k * k - 1) / a0,
            (1 - k / q + k * k) / a0,
        ]

    def high():
        q, fc = 0.5003270373238773, 38.13547087602444
        k = math.tan(math.pi * fc / SR)
        a0 = 1 + k / q + k * k
        return [1, -2, 1, 1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0]

    return np.array([shelf(), high()])


_KSOS = _k_sos()


def kweight(x):
    return signal.sosfilt(_KSOS, x, axis=0)


def _blocks(x, win, hop):
    p = np.square(kweight(stereo(x))).sum(axis=1)
    c = np.concatenate([[0.0], np.cumsum(p)])
    w, h = secs(win), secs(hop)
    if len(p) < w:
        return np.array([c[-1] / w])
    s = np.arange(0, len(p) - w + 1, h)
    return (c[s + w] - c[s]) / w


def lufs(x) -> float:
    """ゲート付きの統合ラウドネス。モノラルは左右同じ音として測る。"""
    if not np.any(x):
        return -120.0
    z = _blocks(x, 0.4, 0.1)
    l = -0.691 + 10 * np.log10(z + 1e-15)
    z1 = z[l > -70]
    if not len(z1):
        return -120.0
    thr = -0.691 + 10 * np.log10(z1.mean()) - 10
    z2 = z[l > max(thr, -70)]
    return float(-0.691 + 10 * np.log10(z2.mean()))


def loud_max(x, win=0.1) -> float:
    """win 秒窓での最大ラウドネス。短い効果音の「聞こえの大きさ」に使う。"""
    z = _blocks(x, win, win / 8)
    return float(-0.691 + 10 * np.log10(z.max() + 1e-15))


def true_peak(x) -> float:
    """4倍オーバーサンプリングでのピーク (dBTP)。"""
    if not len(x):
        return -120.0
    up = signal.resample_poly(np.asarray(x, float), 4, 1, axis=0)
    return float(20 * np.log10(max(peak(up), peak(x)) + 1e-12))


# ---------------------------------------------------------------- ダイナミクス


@njit(cache=True)
def _comp_gain(level_db, thr, ratio, knee, att, rel):
    g = np.zeros(len(level_db))
    e = 0.0
    for i in range(len(level_db)):
        o = level_db[i] - thr
        if o <= -knee / 2:
            t = 0.0
        elif o >= knee / 2:
            t = o * (1 / ratio - 1)
        else:
            t = (1 / ratio - 1) * (o + knee / 2) ** 2 / (2 * knee)
        k = att if t < e else rel
        e = k * e + (1 - k) * t
        g[i] = e
    return g


def comp_gain(x, thr, ratio=2.0, knee=8.0, attack=0.02, release=0.18, window=0.01):
    """RMS 検波のやわらかいコンプレッサーのゲイン曲線（倍率）。"""
    p = np.square(eq(stereo(x), ("hp", 90))).mean(axis=1)
    a = math.exp(-1 / (window * SR))
    p = signal.lfilter([1 - a], [1, -a], p)
    lv = 10 * np.log10(p + 1e-12)
    g = _comp_gain(lv, thr, ratio, knee, math.exp(-1 / (attack * SR)), math.exp(-1 / (release * SR)))
    return 10 ** (g / 20)


@njit(cache=True)
def _hold_min(g, w):
    """長さ w の移動最小値。"""
    n = len(g)
    out = np.empty(n)
    dq = np.empty(n, np.int64)
    h = t = 0
    for i in range(n):
        while t > h and g[dq[t - 1]] >= g[i]:
            t -= 1
        dq[t] = i
        t += 1
        if dq[h] <= i - w:
            h += 1
        out[i] = g[dq[h]]
    return out


@njit(cache=True)
def _release(g, k):
    out = np.empty(len(g))
    e = 1.0
    for i in range(len(g)):
        e = min(g[i], 1 - (1 - e) * k)
        out[i] = e
    return out


def limit_gain(x, ceiling_db, look=0.004, release=0.09):
    """先読みリミッターのゲイン曲線。オーバーサンプリングしたピークを見る。"""
    x = stereo(x)
    up = np.abs(signal.resample_poly(x, 4, 1, axis=0)).max(axis=1)
    m = len(x)
    pk = up[: m * 4].reshape(m, 4).max(axis=1)
    g = np.minimum(1.0, db(ceiling_db) / np.maximum(pk, 1e-9))
    w = secs(look)
    # 未来の最小値を先取りし、窓でなめらかにつなぐ
    g = _hold_min(np.concatenate([g, np.ones(w)]), 2 * w + 1)[w:]
    g = _release(g, math.exp(-1 / (release * SR)))
    k = np.hanning(w + 2)[1:-1]
    k /= k.sum()
    pad = np.concatenate([np.full(w, g[0]), g, np.full(w, g[-1])])
    s = np.convolve(pad, k, "same")[w : w + m]
    return np.minimum(s, 1.0)
