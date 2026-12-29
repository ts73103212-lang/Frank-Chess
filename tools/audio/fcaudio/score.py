"""楽譜の書き方と、拍から秒への変換、演奏の揺らぎ。

旋律は文字列で書く。長さは4分音符を1とする拍数。
    "C5:1.5 B4:.5 C5:1 | D5:2 r:1"
音名のうしろに付ける記号:  ' = 短く切る   > = 強め   _ = 次の音へなめらかにつなぐ   ~ = 前の音を延ばす
'|' は小節線。1小節の拍数が合わないとその場でエラーになる。
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field, replace

import numpy as np

from .core import SR, rng

_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi(name: str) -> int:
    m = re.fullmatch(r"([A-G])([#b]*)(-?\d)", name)
    if not m:
        raise ValueError(f"音名が読めません: {name}")
    return _PC[m[1]] + m[2].count("#") - m[2].count("b") + 12 * (int(m[3]) + 1)


NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def name(m: int) -> str:
    return f"{NAMES[m % 12]}{m // 12 - 1}"


@dataclass
class Note:
    at: float  # 拍
    dur: float  # 拍
    pitch: int
    vel: float = 0.7  # 0..1
    art: str = ""  # 記号の集まり
    extra: dict = field(default_factory=dict)

    @property
    def end(self):
        return self.at + self.dur

    def moved(self, beats=0.0, semis=0, **kw):
        return replace(self, at=self.at + beats, pitch=self.pitch + semis, extra=dict(self.extra), **kw)


def melody(text: str, at: float = 0.0, vel: float = 0.7, bar: float | None = None, semis: int = 0) -> list[Note]:
    """文字列の旋律を Note の列にする。bar を渡すと小節の長さを検算する。"""
    out: list[Note] = []
    t = at
    dur = 1.0
    start = at
    for tok in text.replace("|", " | ").split():
        if tok == "|":
            if bar is not None and abs((t - start) - bar) > 1e-6:
                raise ValueError(f"小節の長さが {t - start} 拍です（{bar} のはず）: …{out[-1] if out else ''}")
            start = t
            continue
        m = re.fullmatch(r"(r|~|[A-G][#b]*-?\d)(?::([\d./]+))?(['>_]*)(?:=([\d.]+))?", tok)
        if not m:
            raise ValueError(f"読めない音符: {tok}")
        if m[2]:
            num, _, den = m[2].partition("/")
            dur = float(num) / (float(den) if den else 1)
        if m[1] == "~":
            out[-1].dur += dur
        elif m[1] != "r":
            v = float(m[4]) if m[4] else vel * (1.14 if ">" in m[3] else 1.0)
            out.append(Note(t, dur, midi(m[1]) + semis, min(v, 1.0), m[3]))
        t += dur
    if bar is not None and abs((t - start) % bar) > 1e-6 and abs((t - start) % bar - bar) > 1e-6:
        raise ValueError(f"最後の小節の長さが合いません: {t - start}")
    return out


# ---------------------------------------------------------------- 和音

_QUAL = {
    "": (0, 4, 7),
    "m": (0, 3, 7),
    "7": (0, 4, 7, 10),
    "maj7": (0, 4, 7, 11),
    "m7": (0, 3, 7, 10),
    "6": (0, 4, 7, 9),
    "m6": (0, 3, 7, 9),
    "9": (0, 4, 7, 10, 2),
    "add9": (0, 4, 7, 2),
    "madd9": (0, 3, 7, 2),
    "maj9": (0, 4, 7, 11, 2),
    "m9": (0, 3, 7, 10, 2),
    "sus4": (0, 5, 7),
    "sus2": (0, 2, 7),
    "7sus4": (0, 5, 7, 10),
    "m7b5": (0, 3, 6, 10),
    "5": (0, 7),
}


@dataclass(frozen=True)
class Chord:
    name: str
    root: int
    tones: tuple
    bass: int

    def near(self, lo: int, hi: int) -> list[int]:
        """lo..hi の範囲にある構成音。"""
        return [m for m in range(lo, hi + 1) if m % 12 in self.tones]


def chord(sym: str) -> Chord:
    m = re.fullmatch(r"([A-G][#b]?)([a-z0-9]*)(?:/([A-G][#b]?))?", sym)
    if not m or m[2] not in _QUAL:
        raise ValueError(f"和音が読めません: {sym}")
    pc = lambda s: (_PC[s[0]] + (1 if "#" in s else 0) - (1 if "b" in s[1:] else 0)) % 12
    r = pc(m[1])
    return Chord(sym, r, tuple((r + i) % 12 for i in _QUAL[m[2]]), pc(m[3]) if m[3] else r)


@dataclass
class Changes:
    """和音の進行。[(開始拍, 長さ, Chord), …]"""

    items: list

    @classmethod
    def parse(cls, text: str, bar: float, at: float = 0.0):
        """ "C | G/B | Dm7 G7 |" のように書く。1小節に複数あれば等分。':2' で拍数を指定できる。"""
        items = []
        t = at
        for cell in [c.strip() for c in text.strip().strip("|").split("|")]:
            syms = cell.split()
            fixed = [float(s.split(":")[1]) if ":" in s else None for s in syms]
            left = bar - sum(f for f in fixed if f)
            free = sum(f is None for f in fixed)
            for s, f in zip(syms, fixed):
                d = f if f is not None else left / free
                items.append((t, d, chord(s.split(":")[0])))
                t += d
        return cls(items)

    def __add__(self, other):
        return Changes(self.items + other.items)

    def at(self, beat: float) -> Chord:
        for t, d, c in self.items:
            if t - 1e-6 <= beat < t + d - 1e-6:
                return c
        return self.items[-1][2]

    def end(self):
        t, d, _ = self.items[-1]
        return t + d


# ---------------------------------------------------------------- 時間


class Tempo:
    """拍→秒。marks = [(拍, BPM), …] を直線で結ぶ。"""

    def __init__(self, marks, beats: float, swing: float = 0.5, swing_unit: float = 0.5):
        if isinstance(marks, (int, float)):
            marks = [(0, float(marks))]
        self.beats = beats
        self.swing = swing
        self.unit = swing_unit
        xs, ys = zip(*marks)
        self._b = np.linspace(0, beats, max(2, int(round(beats * 96)) + 1))
        spb = 60 / np.interp(self._b, xs, ys)
        d = np.diff(self._b) * (spb[1:] + spb[:-1]) / 2
        self._t = np.concatenate([[0], np.cumsum(d)])
        # 1周の長さはサンプル単位でぴったりにする
        n = round(self._t[-1] * SR)
        self._t *= n / SR / self._t[-1]
        self.samples = int(n)
        self.seconds = n / SR

    def swung(self, beat: float) -> float:
        """裏拍だけを後ろへずらす（swing=0.5 で均等）。"""
        if self.swing == 0.5:
            return beat
        u = self.unit * 2
        k = np.floor(beat / u + 1e-9)
        f = beat / u - k
        s = self.swing
        g = f / 0.5 * s if f <= 0.5 else s + (f - 0.5) / 0.5 * (1 - s)
        return (k + g) * u

    def sec(self, beat: float) -> float:
        beat = self.swung(beat)
        if beat >= self.beats:
            last = (self._t[-1] - self._t[-2]) / (self._b[-1] - self._b[-2])
            return float(self._t[-1] + (beat - self.beats) * last)
        return float(np.interp(beat, self._b, self._t))


@dataclass
class Event:
    """演奏の時間に直した音。t は秒。"""

    t: float
    dur: float
    pitch: int
    vel: float
    art: str
    extra: dict


def perform(notes, tempo: Tempo, seed: str, timing=0.006, dyn=0.05, lean=0.0, shape=None) -> list[Event]:
    """譜面どおりの音符に、人が弾いたような小さなずれを付ける。

    timing: ずれの標準偏差（秒）, dyn: 強さのばらつき, lean: 全体を前(−)後ろ(+)に寄せる秒数。
    shape: 拍→強さの倍率。ループの頭より前には絶対に出ない。
    """
    r = rng("perform", seed)
    out = []
    drift = 0.0
    for n in sorted(notes, key=lambda n: (n.at, n.pitch)):
        drift = 0.7 * drift + 0.3 * r.normal(0, 1)
        t0, t1 = tempo.sec(n.at), tempo.sec(n.end)
        j = float(np.clip(0.6 * drift + 0.7 * r.normal(0, 1), -2.2, 2.2)) * timing + lean
        v = n.vel * (1 + float(np.clip(r.normal(0, dyn), -2 * dyn, 2 * dyn)))
        if shape:
            v *= shape(n.at)
        t = max(0.0, t0 + j)
        out.append(Event(t, max(0.03, t1 - t0 + min(0, j)), n.pitch, float(np.clip(v, 0.03, 1.0)), n.art, dict(n.extra)))
    return out


# ---------------------------------------------------------------- 検算


def clashes(mel, chords_or_notes, tempo_free=True, strong=1.0, min_dur=0.45):
    """強拍で鳴る旋律と、同時に鳴っている和音の短2度・短9度(半音)のぶつかりを列挙する。"""
    bad = []
    for n in mel:
        if abs(n.at / strong - round(n.at / strong)) > 1e-6:
            continue
        for o in chords_or_notes:
            if o is n or o.at >= n.at + min(n.dur, min_dur) - 1e-6 or o.end <= n.at + 0.06:
                continue
            d = abs(o.pitch - n.pitch)
            if d in (1, 13, 25):
                bad.append((round(n.at, 3), name(n.pitch), name(o.pitch), round(o.at, 3)))
    return bad
