"""ステムを混ぜて仕上げる。

音量は「ゲイン」ではなく「聞こえの大きさ (LUFS)」で決めるので、耳で確かめられなくても釣り合いが取りやすい。

ループ曲の仕上げの考え方:
  1周 = ちょうど n_body サンプル。そのあとに残響の尾が付く。再生側は n_body ごとに次の1周を重ねて始める。
  コンプやリミッターのゲインは「何周もしている状態」で計算し、本体と尾の両方に同じ周期のゲインをかける。
  こうすると 本体 + 前の周の尾 の足し算が、途切れのない1本の音とぴったり一致する。
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .core import comp_gain, db, eq, fades, limit_gain, lufs, pan, secs, true_peak
from .room import reverb


@dataclass
class Mix:
    body: int  # ループ1周（または曲の本体）のサンプル数
    tail: int  # 余韻のサンプル数
    room: str = "courtyard"
    stems: dict = field(default_factory=dict)
    wet: dict = field(default_factory=dict)

    @property
    def n(self):
        return self.body + self.tail

    def add(self, name, x, level, at=0.0, send=-14.0, bands=(), width=1.0, gain_like=None):
        """level: このステムだけを鳴らしたときの LUFS。send: 残響へ送る量(dB)。

        gain_like: 別のステムと同じ倍率を使いたいとき、その倍率を渡す。
        """
        x = np.asarray(x, float)[: self.n]
        if len(x) < self.n:
            x = np.concatenate([x, np.zeros((self.n - len(x),) + x.shape[1:])])
        x = eq(x, *bands)
        if x.ndim == 1:
            x = pan(x, at)
        else:
            m = x.mean(axis=1, keepdims=True)
            x = m + (x - m) * width
            a = (at + 1) * np.pi / 4
            x = x * np.array([np.cos(a), np.sin(a)]) * np.sqrt(2)
        g = gain_like if gain_like is not None else db(level - lufs(x))
        x = x * g
        if name in self.stems:
            self.stems[name] = self.stems[name] + x
            self.wet[name] = self.wet[name] + x * db(send)
        else:
            self.stems[name] = x
            self.wet[name] = x * db(send)
        return g

    def bus(self, bands=(), room_gain=0.0):
        dry = sum(self.stems.values())
        rev = reverb(sum(self.wet.values()), self.room) * db(room_gain)
        return eq(dry + rev, *bands)


def fold(x, body):
    """尾を次の周の頭に重ねた、ループ中の1周。"""
    y = x[:body].copy()
    t = x[body:]
    while len(t):
        m = min(len(t), body)
        y[:m] += t[:m]
        t = t[m:]
    return y


def master_loop(x, body, target=-18.0, ceiling=-2.6, thr=-24.0, ratio=1.8, fade=0.7):
    x = fades(x, 0.0015, fade)
    tail = len(x) - body

    def periodic(gain_fn, sig):
        one = fold(sig, body)
        lead = min(body, secs(6.0))
        long = np.concatenate([one[-lead:], one, one[: secs(1.0)]])
        g = gain_fn(long)[lead : lead + body]
        return np.concatenate([g, g[:tail]])[:, None]

    x = x * db(-20.0 - lufs(fold(x, body)))
    x = x * periodic(lambda s: comp_gain(s, thr, ratio, attack=0.025, release=0.22), x)
    for _ in range(3):
        x = x * db(target - lufs(np.tile(fold(x, body), (2, 1))))
        if true_peak(fold(x, body)) <= ceiling + 0.05:
            break
        x = x * periodic(lambda s: limit_gain(s, ceiling), x)
    return x


def master_shot(x, target=None, ceiling=-2.6, thr=-22.0, ratio=1.8, fade=0.25, peak_db=None):
    """1回きりの音（ジングル）。"""
    x = fades(x, 0.0015, fade)
    if target is not None:
        x = x * db(-20.0 - lufs(x))
        x = x * comp_gain(x, thr, ratio, attack=0.02, release=0.2)[:, None]
        for _ in range(4):
            x = x * db(target - lufs(x))
            if true_peak(x) <= ceiling + 0.05:
                break
            x = x * limit_gain(x, ceiling)[:, None]
    return x
