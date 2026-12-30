"""効果音の登録簿。

@sfx(名前, 音量, …) を付けた関数が1つの効果音になる。関数は変種の番号 k を受け取り、波形を返す。
音量は「再生時の聞こえの大きさ」(LUFS、100ミリ秒窓の最大。ループは全体の平均) で指定し、
manifest.json の gain はそこから逆算する。曲はつまみの初期値でおよそ -23 LUFS で鳴る。
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from ..core import SR, db, eq, fades, loud_max, lufs, secs, true_peak
from ..room import reverb


@dataclass
class Sfx:
    name: str
    fn: callable
    level: float
    count: int = 1
    stereo: bool = False
    loop: float | None = None
    kbps: int = 80
    punch: float = 0.0
    out_sr: int | None = None
    quality: float | None = None


ALL: dict[str, Sfx] = {}


def sfx(name, level, count=1, stereo=False, loop=None, kbps=80, punch=0.0, out_sr=None, quality=None):
    """count: 変種の数。loop: 継ぎ目なく繰り返す長さ（秒）。kbps: ステレオのときの平均ビットレート（モノラルは VBR）。
    punch: 打撃音の一瞬だけ突き出た山を丸めて、同じ最大値でも太く聞こえるようにする量。
    out_sr, quality: 長い雑音の多い音を、低い標本化周波数や粗めの VBR で小さく書き出すとき。
    """

    def deco(fn):
        ALL[name] = Sfx(name, fn, level, count, stereo, loop, kbps, punch, out_sr, quality)
        return fn

    return deco


def air(x, send=-16.0, kind="small", tail=0.25):
    """ほんの少し部屋の響きを足す。モノラルはモノラルのまま。"""
    x = fades(x, 0, min(0.05, len(x) / SR * 0.25))  # 鳴り終わらない音を途中で切ったときの段差をなくす
    y = np.concatenate([x, np.zeros((secs(tail),) + x.shape[1:])])
    w = reverb(y, kind) * db(send)
    return y + (w if y.ndim == 2 else w[:, 0])


def loopify(x, xfade=0.06):
    """周期 len(x) の音に、つなぎ用の短いフェードを付ける。

    先頭 xfade 秒を立ち上げ、1周ぶんのあとに同じ部分を下げながら足す。重ねて再生すると元の周期音に正確に戻る。
    """
    k = secs(xfade)
    y = np.concatenate([x, x[:k]])
    w = 0.5 - 0.5 * np.cos(np.pi * np.arange(k) / k)
    sh = (-1,) + (1,) * (x.ndim - 1)
    y[:k] *= w.reshape(sh)
    y[-k:] *= (1 - w).reshape(sh)
    return y


def wrap_place(dst, src, at, gain=1.0):
    """循環する dst に src を足す（はみ出しは頭へ回る）。"""
    n = len(dst)
    at = int(at) % n
    while len(src):
        m = min(len(src), n - at)
        dst[at : at + m] += src[:m] * gain
        src = src[m:]
        at = 0


def trim(x, head=-38.0, floor=-58.0, fade=0.03):
    """頭の聞こえない助走と、終わりの聞こえない尾を切る。操作に音がぴったり付くように、頭は1ミリ秒だけ残す。"""
    e = np.abs(x) if x.ndim == 1 else np.abs(x).max(axis=1)
    top = e.max()
    start = max(0, int(np.argmax(e > top * db(head))) - secs(0.001))
    end = min(len(x), int(np.nonzero(e > top * db(floor))[0][-1]) + secs(0.012))
    return fades(x[start:end], 0.0004, min(fade, (end - start) / SR / 3))


def render(name: str) -> tuple[list[np.ndarray], float]:
    """変種ぶんの波形と、manifest に書く gain。"""
    s = ALL[name]
    out = []
    for k in range(s.count):
        x = s.fn(k)
        if s.loop:
            x = loopify(eq(np.concatenate([x, x]), ("hp", 30, 0.7))[len(x) :])
        else:
            x = trim(eq(x, ("hp", 30, 0.7)))
        if s.punch:
            x = np.tanh(x / np.abs(x).max() * s.punch)
        out.append(x)
    # 変種どうしの聞こえの大きさをそろえてから、いちばん大きい山を -3 dBTP に合わせる
    meas = (lambda v: lufs(v)) if s.loop else (lambda v: loud_max(v, 0.1))
    ls = [meas(x) for x in out]
    out = [x * db(np.mean(ls) - l) for x, l in zip(out, ls)]
    g = db(-3.0 - max(true_peak(x) for x in out))
    out = [x * g for x in out]
    gain = db(s.level - np.mean([meas(x) for x in out]))
    return out, float(min(1.0, gain))


def load_all():
    from . import chess, garden, lift, ui, voices, walk, cats, town  # noqa: F401

    return ALL
