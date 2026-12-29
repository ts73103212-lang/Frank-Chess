"""曲ごとの楽譜と編成。1ファイル1曲で、どれも build() が Song を返す。"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from ..core import SR, db, fades, secs
from ..mixer import Mix, master_loop
from ..score import Changes, Tempo


@dataclass
class Song:
    name: str
    key: str
    bpm: float
    tempo: Tempo
    mix: Mix
    changes: Changes
    parts: dict = field(default_factory=dict)  # 検算用の楽譜 {パート名: [Note]}
    bus_bands: tuple = ()
    target: float = -18.0
    room_gain: float = 0.0
    strong: float = 1.0  # 検算で強拍とみなす間隔（楽譜の拍で）。8分音符で書いた 6/8 なら 3

    @property
    def loop_samples(self):
        return self.tempo.samples

    @property
    def loop_seconds(self):
        return self.tempo.samples / SR

    def master(self):
        """仕上がった波形。長さは1周ぶん＋自然に消えるまでの余韻。"""
        y = master_loop(self.mix.bus(self.bus_bands, self.room_gain), self.loop_samples, self.target)
        on = np.nonzero(np.abs(y).max(axis=1) > db(-68))[0]
        end = min(len(y), max(self.loop_samples, int(on[-1])) + secs(0.1))
        return fades(y[:end], 0, 0.1)
