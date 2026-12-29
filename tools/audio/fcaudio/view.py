"""耳の代わりに目で確かめるための図（スペクトログラムなど）。画像は一時フォルダに出すだけで、ゲームには含めない。"""

from __future__ import annotations

import math

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import signal

from .core import SR, stereo

_FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"


def _font(size):
    try:
        return ImageFont.truetype(_FONT, size)
    except OSError:
        return ImageFont.load_default()


def _lut():
    stops = [(0.0, (8, 8, 24)), (0.25, (62, 18, 96)), (0.5, (160, 45, 100)), (0.72, (232, 104, 60)), (0.88, (250, 190, 80)), (1.0, (255, 252, 220))]
    xs = [s for s, _ in stops]
    t = np.linspace(0, 1, 256)
    return np.stack([np.interp(t, xs, [c[i] for _, c in stops]) for i in range(3)], axis=1).astype(np.uint8)


def spectrogram(x, path, title="", width=1500, height=520, fmin=40, fmax=16000, span=75, marks=None, wave=True, win=4096, ref=None):
    """対数周波数のスペクトログラムと波形。marks=[(秒, ラベル), …] で縦線。"""
    x = stereo(np.asarray(x, float))
    mono = x.mean(axis=1)
    dur = len(mono) / SR
    hop = max(1, int(len(mono) / width))
    win = min(win, max(256, len(mono) // 2))
    f, t, s = signal.stft(mono, SR, nperseg=win, noverlap=max(0, win - hop) if hop < win else 0, nfft=max(win, 4096), boundary="zeros")
    p = 20 * np.log10(np.abs(s) + 1e-9)
    ys = np.geomspace(fmax, fmin, height)
    idx = np.clip(np.interp(ys, f, np.arange(len(f))), 0, len(f) - 1.001)
    i0 = idx.astype(int)
    fr = (idx - i0)[:, None]
    img = p[i0] * (1 - fr) + p[np.minimum(i0 + 1, len(f) - 1)] * fr
    # 高い周波数では間引かれた線が消えないよう、隣との最大を取る
    for r in range(height - 1):
        a, b = int(idx[r + 1]), int(idx[r]) + 1
        if b - a > 2:
            img[r] = p[a:b].max(axis=0)
    xi = np.clip((np.arange(width) / width * dur / (t[1] - t[0] if len(t) > 1 else 1)).astype(int), 0, img.shape[1] - 1)
    img = img[:, xi]
    top = img.max() if ref is None else ref
    lut = _lut()
    rgb = lut[np.clip((img - (top - span)) / span * 255, 0, 255).astype(int)]
    wh = 110 if wave else 0
    left, topm, bottom = 58, 26, 24
    im = Image.new("RGB", (left + width + 10, topm + height + 6 + wh + bottom), (250, 250, 248))
    im.paste(Image.fromarray(rgb), (left, topm))
    d = ImageDraw.Draw(im)
    fo, fs = _font(14), _font(11)
    d.text((left, 5), title, fill=(20, 20, 20), font=fo)
    for fq in (50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000, 15000):
        if fmin <= fq <= fmax:
            y = topm + int(height * math.log(fmax / fq) / math.log(fmax / fmin))
            d.line([(left - 4, y), (left, y)], fill=(60, 60, 60))
            d.text((6, y - 7), f"{fq if fq < 1000 else str(fq // 1000) + 'k'}", fill=(40, 40, 40), font=fs)
    step = next(s for s in (0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20) if dur / s <= 24)
    base = topm + height + 6
    if wave:
        for ch, col in ((0, (70, 110, 180)), (1, (200, 110, 60))):
            m = len(mono) // width
            if m > 0:
                seg = x[: m * width, ch].reshape(width, m)
                lo, hi = seg.min(axis=1), seg.max(axis=1)
            else:
                lo = hi = np.interp(np.arange(width), np.linspace(0, width, len(mono)), x[:, ch])
            cy = base + wh / 2
            k = wh / 2 / max(np.abs(x).max(), 1e-9)
            for i in range(width):
                d.line([(left + i, cy - hi[i] * k), (left + i, cy - lo[i] * k + 1)], fill=col)
    k = 0
    while k * step <= dur + 1e-9:
        X = left + int(k * step / dur * width)
        d.line([(X, base + wh), (X, base + wh + 4)], fill=(60, 60, 60))
        d.text((X - 8, base + wh + 6), f"{k * step:.3g}", fill=(40, 40, 40), font=fs)
        k += 1
    for m, lab in marks or []:
        X = left + int(m / dur * width)
        d.line([(X, topm), (X, base + wh)], fill=(90, 220, 200))
        d.text((X + 2, topm + 2), lab, fill=(150, 255, 235), font=fs)
    im.save(path)


def curves(series, path, title="", width=1100, height=460, fmin=40, fmax=18000, lo=-60, hi=10):
    """[(名前, Hz配列, dB配列), …] を対数周波数の折れ線で描く。"""
    left, topm, bottom = 50, 28, 26
    im = Image.new("RGB", (left + width + 160, topm + height + bottom), (252, 252, 250))
    d = ImageDraw.Draw(im)
    fo, fs = _font(14), _font(11)
    d.text((left, 6), title, fill=(20, 20, 20), font=fo)
    X = lambda f: left + width * math.log(f / fmin) / math.log(fmax / fmin)
    Y = lambda v: topm + height * (hi - v) / (hi - lo)
    for v in range(int(lo), int(hi) + 1, 10):
        d.line([(left, Y(v)), (left + width, Y(v))], fill=(225, 225, 225))
        d.text((8, Y(v) - 7), str(v), fill=(60, 60, 60), font=fs)
    for f in (50, 100, 200, 500, 1000, 2000, 5000, 10000):
        d.line([(X(f), topm), (X(f), topm + height)], fill=(225, 225, 225))
        d.text((X(f) - 10, topm + height + 6), f"{f}", fill=(60, 60, 60), font=fs)
    pal = [(42, 91, 168), (210, 96, 40), (46, 140, 88), (150, 70, 160), (190, 150, 30), (90, 90, 90), (200, 50, 80), (40, 150, 170), (120, 100, 60), (20, 20, 20)]
    for i, (nm, f, v) in enumerate(series):
        ok = (f >= fmin) & (f <= fmax)
        pts = [(X(a), min(max(Y(b), topm), topm + height)) for a, b in zip(f[ok], v[ok])]
        d.line(pts, fill=pal[i % len(pal)], width=2)
        d.text((left + width + 8, topm + 16 * i), nm, fill=pal[i % len(pal)], font=fs)
    im.save(path)


def third_octave(x, lo=40, hi=16000):
    """1/3オクターブごとの平均レベル (dB)。"""
    x = stereo(np.asarray(x, float))
    n = 1 << int(np.ceil(np.log2(max(len(x), 8192))))
    f, p = signal.welch(x, SR, nperseg=min(16384, len(x)), axis=0)
    p = p.sum(axis=1)
    fc = 1000 * 2 ** (np.arange(-14, 13) / 3)
    fc = fc[(fc >= lo) & (fc <= hi)]
    out = []
    for c in fc:
        ok = (f >= c * 2 ** (-1 / 6)) & (f < c * 2 ** (1 / 6))
        out.append(10 * np.log10(p[ok].sum() * (f[1] - f[0]) + 1e-15) if ok.any() else np.nan)
    v = np.array(out)
    ok = ~np.isnan(v)
    return fc[ok], v[ok]
