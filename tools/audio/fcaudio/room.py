"""部屋の響き。日なたの中庭を思わせる短めのステレオ残響と、城の曲のための大きな石の広間を合成する。

初期反射は直方体の部屋の鏡像音源から、後部残響は帯域ごとに減り方の違うノイズから作る。
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np
from scipy import signal

from .core import SR, eq, fades, rng, secs


def _early(size, src, mic, absorb, max_t, r):
    """鏡像法。左右 17 cm ほど離した2点で受けて、時間差と音量差を自然に付ける。"""
    n = secs(max_t)
    out = np.zeros((n, 2))
    lx, ly, lz = size
    d0 = np.linalg.norm(np.array(src) - np.array(mic))
    for i in range(-3, 4):
        for j in range(-3, 4):
            for k in range(-2, 3):
                order = abs(i) + abs(j) + abs(k)
                if order == 0 or order > 4:
                    continue
                p = np.array(
                    [
                        i * lx + (src[0] if i % 2 == 0 else lx - src[0]),
                        j * ly + (src[1] if j % 2 == 0 else ly - src[1]),
                        k * lz + (src[2] if k % 2 == 0 else lz - src[2]),
                    ]
                )
                for ch, dx in ((0, -0.12), (1, 0.12)):
                    v = p - (np.array(mic) + [dx, 0, 0])
                    d = float(np.linalg.norm(v))
                    t = (d - d0) / 343.0
                    if t <= 0.006 or t >= max_t - 0.003:  # 直後の反射は音色を濁すので省く
                        continue
                    side = 1 + 0.35 * np.clip(v[0] / d, -1, 1) * (1 if ch else -1)
                    a = (d0 / d) * (1 - absorb) ** order * side * r.uniform(0.75, 1.1)
                    # 反射のたびに高域が減り、にじむ
                    w = 2 + 3 * order
                    x = np.arange(-w, w + 1)
                    tap = np.exp(-0.5 * (x / (0.6 + 0.55 * order)) ** 2)
                    tap /= tap.sum()
                    at = t * SR
                    i0 = int(at)
                    if i0 - w > 0 and i0 + w + 1 < n:
                        out[i0 - w : i0 + w + 1, ch] += a * tap
    return out


def _late(t60s, length, start, build, r):
    """帯域ごとに T60 の違うノイズを重ねる。start 秒から build 秒かけて密度が満ちる。"""
    n = secs(length)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    f = np.maximum(np.fft.rfftfreq(n, 1 / SR), 1)
    lf = np.log2(f)
    cs = np.log2(np.array([c for c, _, _ in t60s]))
    for ch in range(2):
        spec = np.fft.rfft(r.standard_normal(n))
        for b, (_, t60, g) in enumerate(t60s):
            w = np.zeros(len(f))
            lo = cs[b - 1] if b else -99
            hi = cs[b + 1] if b + 1 < len(cs) else 99
            up = np.clip((lf - lo) / (cs[b] - lo), 0, 1) if b else np.ones(len(f))
            dn = np.clip((hi - lf) / (hi - cs[b]), 0, 1) if b + 1 < len(cs) else np.ones(len(f))
            w = np.sin(np.pi / 2 * np.minimum(up, dn))
            y = np.fft.irfft(spec * w, n)
            out[:, ch] += y * np.exp(-6.9078 * t / t60) * 10 ** (g / 20)
    e = np.clip((t - start) / build, 0, 1) ** 1.5
    out *= e[:, None]
    # 左右を少しだけ混ぜて、広がりすぎない響きにする
    m = out.mean(axis=1, keepdims=True)
    return m + (out - m) * 1.0


@lru_cache(maxsize=None)
def room_ir(kind: str = "courtyard") -> np.ndarray:
    r = rng("room", kind)
    if kind == "courtyard":  # 音楽用。石壁の中庭に木と蔦
        e = _early((13.0, 9.5, 5.2), (5.1, 3.0, 1.3), (6.6, 6.4, 1.6), 0.24, 0.10, r)
        l = _late(
            [(125, 1.05, -4), (250, 1.25, -1), (500, 1.35, 0), (1000, 1.25, 0), (2000, 1.05, -1), (4000, 0.78, -4), (8000, 0.5, -9), (14000, 0.3, -16)],
            1.9, 0.016, 0.055, r,
        )  # fmt: skip
        mix_e, mix_l = 0.75, 1.0
    elif kind == "hall":  # 城の曲用。石の大広間のように、奥でゆっくり消える
        e = _early((24.0, 15.0, 10.0), (9.0, 5.0, 1.6), (12.5, 10.5, 1.7), 0.24, 0.14, r)
        l = _late(
            [(125, 1.7, -5), (250, 2.0, -2), (500, 2.2, 0), (1000, 2.0, 0), (2000, 1.6, -2), (4000, 1.05, -6), (8000, 0.6, -12), (14000, 0.35, -20)],
            2.8, 0.022, 0.085, r,
        )  # fmt: skip
        mix_e, mix_l = 0.65, 1.0
    elif kind == "small":  # 効果音用。ごく短い
        e = _early((6.0, 5.0, 3.6), (2.4, 1.6, 0.8), (3.2, 3.4, 1.5), 0.34, 0.05, r)
        l = _late(
            [(200, 0.35, -2), (500, 0.42, 0), (1000, 0.40, 0), (2500, 0.32, -2), (6000, 0.2, -7), (12000, 0.12, -14)],
            0.6, 0.006, 0.02, r,
        )  # fmt: skip
        mix_e, mix_l = 1.0, 0.8
    elif kind == "far":  # 遠くの鐘や汽笛。丸く長い
        e = np.zeros((secs(0.1), 2))
        l = _late(
            [(125, 1.8, 0), (250, 2.2, 0), (500, 2.2, 0), (1000, 1.8, -2), (2000, 1.2, -7), (4000, 0.7, -16), (8000, 0.4, -28)],
            2.8, 0.004, 0.12, r,
        )  # fmt: skip
        mix_e, mix_l = 0.0, 1.0
    else:
        raise ValueError(kind)
    n = max(len(e), len(l))
    ir = np.zeros((n, 2))
    e_norm = np.sqrt((e**2).sum(axis=0).mean()) + 1e-12
    l_norm = np.sqrt((l**2).sum(axis=0).mean()) + 1e-12
    ir[: len(e)] += e / e_norm * mix_e
    ir[: len(l)] += l / l_norm * mix_l
    ir = eq(ir, ("hp", 130, 0.6))
    ir = fades(ir, 0, 0.15)
    return ir / np.sqrt((ir**2).sum(axis=0).mean())


def reverb(x: np.ndarray, kind: str = "courtyard") -> np.ndarray:
    """x (モノラルまたはステレオ) の残響だけを同じ長さで返す。"""
    ir = room_ir(kind)
    if x.ndim == 1:
        x = np.column_stack([x, x])
    n = len(x)
    # 左右の入力を少し交差させて、定位した音も両側の壁から返ってくるようにする
    cross = 0.35
    a = np.column_stack([x[:, 0] + cross * x[:, 1], x[:, 1] + cross * x[:, 0]]) / np.sqrt(1 + cross**2)
    return np.column_stack([signal.oaconvolve(a[:, c], ir[:, c])[:n] for c in range(2)])
