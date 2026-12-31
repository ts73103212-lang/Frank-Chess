"""短い区切りの音楽。どれも「8段の登り」のどこかを引用している。"""

from __future__ import annotations

import numpy as np

from . import mallets, perc, strings, winds
from .arrange import strum
from .core import SR, db, fades, place, rng, secs, smoothstep
from .mixer import Mix, master_shot
from .motifs import climb
from .score import Changes, Note, Tempo, melody, midi, perform
from .sfx.hits import grind, thud

BUS = (("hp", 40, 0.7), ("pk", 320, -1.0, 0.8), ("hs", 2900, 3.0, 0.6))


class Shot:
    """1回きりの小さな合奏。"""

    def __init__(self, name, bpm, beats, seconds, room_gain=0.0, swing=0.5):
        self.name = name
        self.tempo = Tempo(bpm, beats, swing=swing)
        self.n = secs(seconds)
        self.mix = Mix(self.n, 0)
        self.room_gain = room_gain
        self.parts = {}

    def ev(self, notes, tag, timing=0.005, dyn=0.05):
        self.parts[tag] = notes
        return perform(notes, self.tempo, f"{self.name}.{tag}", timing, dyn)

    def string(self, kind, notes, level, at=0.0, send=-11, trem=None, rate=13.0, **kw):
        tag = f"{kind}{len(self.parts)}"
        ev = self.ev(notes, tag)
        if trem:
            r = rng(self.name, tag)
            for e, x in zip(ev, sorted(notes, key=lambda n: (n.at, n.pitch))):
                if x.dur >= trem:
                    e.extra["strokes"] = strings.tremolo_strokes(e.dur, e.vel * 0.9, r, rate=rate, swell=0.10)
        self.mix.add(tag, strings.play(kind, ev, self.n), level, at=at, send=send, **kw)

    def wind(self, kind, notes, level, at=0.0, send=-10):
        self.mix.add(f"{kind}{len(self.parts)}", winds.line(kind, self.ev(notes, f"{kind}{len(self.parts)}"), self.n), level, at=at, send=send)

    def acc(self, notes, level, at=0.0, send=-11, **kw):
        self.mix.add(f"acc{len(self.parts)}", winds.accordion(self.ev(notes, f"acc{len(self.parts)}"), self.n, **kw), level, at=at, send=send)

    def pad(self, notes, level, send=-9, **kw):
        self.mix.add(f"pad{len(self.parts)}", winds.ensemble(self.ev(notes, f"pad{len(self.parts)}"), self.n, self.name, **kw), level, send=send)

    def bar(self, kind, notes, level, at=0.15, send=-8):
        self.mix.add(f"{kind}{len(self.parts)}", mallets.play(kind, self.ev(notes, f"{kind}{len(self.parts)}"), self.n, center=78), level, at=at, send=send)

    def drum(self, kind, notes, level, at=0.0, send=-12, scatter=0.0):
        self.mix.add(f"{kind}{len(self.parts)}", perc.play(kind, self.ev(notes, f"{kind}{len(self.parts)}", 0.003), self.n, at, scatter), level, send=send)

    def done(self, target=-16.0, fade=0.5):
        """仕上げ。聞こえなくなったあとの無音は切り落とす。"""
        y = master_shot(self.mix.bus(BUS, self.room_gain), target, fade=fade)
        e = np.maximum.accumulate(np.abs(y).max(axis=1)[::-1])[::-1]
        end = int(np.nonzero(e > db(-62))[0][-1]) + 1
        return fades(y[: min(len(y), end + secs(0.05))], 0, 0.15)


def _chord(text, at, dur, vel, art=""):
    return [Note(at, dur, midi(p), vel, art) for p in text.split()]


def _hits(text, vel=0.6):
    """ "0 1 1.5s" のように打点を並べる。"""
    out = []
    for tok in text.split():
        num = tok.rstrip("bshkl~")
        out.append(Note(float(num), 0.3, 60, vel, tok[len(num) :]))
    return out


def win():
    """Sol–La–Si–Do! 登りの最後の4段で頂上へ着き、もう一度だけ踏みしめて旗を立てる。"""
    s = Shot("win", 126, 9, 5.9)
    top = melody("G5:.75 G5:.25 A5:.5 B5:.5 C6:2.4 r:.1 G5:.25 B5:.25 C6:3", 0, 0.82)
    s.string("mandolin", top, -20.0, at=0.18, trem=2, rate=13.2)
    s.wind("whistle", melody("G5:.75_ G5:.25 A5:.5_ B5:.5_ C6:2.4 r:.1 G5:.25_ B5:.25_ C6:2.6", 0, 0.66), -24.5, at=-0.2)
    s.acc(
        _chord("E4 G4 C5", 0, 0.9, 0.6, "'") + _chord("F4 A4 C5", 1, 0.45, 0.62, "'") + _chord("G4 B4 D5", 1.5, 0.45, 0.66, "'")
        + _chord("E4 G4 C5 E5", 2, 2.35, 0.64) + _chord("F4 G4 B4 D5", 4.5, 0.45, 0.66, "'") + _chord("E4 G4 C5 E5", 5, 2.6, 0.74),
        -23.0, at=-0.1,
    )  # fmt: skip
    c = Changes.parse("C", 3).items[0][2]
    s.string("guitar", strum(Changes([(2, 2.5, c), (5, 3.5, c)]), [(0, 3.4, 1.0, "d"), (1.5, 0.9, 0.7, "u")], 0.8, "54321", 0.028), -23.0, at=-0.3)
    s.string("bass", melody("G2:.9 r:.1 F2:.45 r:.05 G2:.45 r:.05 C3:1.9 r:.1 G2:.45 r:.05 G2:.45 r:.05 C2:3.2", 0, 0.78), -23.0, send=-20)
    s.bar("glock", melody("C6:.25 E6:.25 G6:.25 C7:1.4", 2.25, 0.48) + _chord("C6 G6", 5, 2.5, 0.42) + melody("E6:.25 G6:.25 C7:.25 E7:2", 5.25, 0.44), -28.0)
    roll = [Note(2 + 0.25 * k, 0.2, 60, 0.34 + 0.02 * k, "s") for k in range(1, 12)] + [Note(5 + 0.25 * k, 0.2, 60, 0.50 - 0.04 * k, "s") for k in range(1, 9)]
    s.drum("tambourine", _hits("0 1s 1.5s 2", 0.7) + roll + _hits("5", 0.85), -31.0, at=0.4)
    s.drum("clap", _hits("2 5", 0.8), -29.0, scatter=0.3)
    s.drum("drum", _hits("0 1 1.5", 0.6) + _hits("2 5", 0.85) + _hits("4 4.5", 0.55), -27.0)
    return s


def lose():
    """ため息のように下りて、また Do, Re… と登りはじめる。からかわない、励ます音。"""
    s = Shot("lose", 78, 5.5, 4.6, 1.0)
    s.wind("clarinet", melody("A4:.75_ G4:.25_ F4:.5_ E4:.5_ D4:.9", 0, 0.62), -21.0, at=-0.1)
    s.string("guitar", melody("C4:.5 D4:.5 G4:2", 3, 0.66), -21.5, at=0.0)
    g = [("F3", 0, 1.0), ("C4", 0.25, 0.7), ("E3", 1, 1.0), ("C4", 1.25, 0.7), ("D3", 2, 1.0), ("A3", 2.25, 0.7), ("C4", 2.5, 0.5)]
    g += [("C3", 3, 2.4), ("G3", 3.25, 2.1), ("E4", 4.06, 1.3), ("C4", 4.0, 1.4)]
    s.string("guitar", [Note(t, d, midi(p), 0.48) for p, t, d in g], -24.0, at=-0.25)
    s.pad(_chord("A3 C4 F4", 0, 1, 0.4) + _chord("G3 C4 E4", 1, 1, 0.4) + _chord("A3 C4 F4", 2, 1, 0.4) + _chord("G3 C4 E4", 3, 1.6, 0.44), -29.0, attack=0.3, release=0.6)
    s.string("bass", melody("F2:.9 r:.1 E2:.9 r:.1 D2:.9 r:.1 C2:2", 0, 0.5), -26.5, send=-20)
    s.bar("vibes", melody("G4:1.5", 4.5, 0.4) + melody("D5:1.5", 4.5, 0.36), -30.0)
    return s


def draw():
    """上る線と下りる線が、まん中で出会って並ぶ。"""
    s = Shot("draw", 96, 4.5, 3.4)
    s.string("guitar", melody("C4:.5 D4:.5 E4:1 E4:2", 0, 0.62), -21.5, at=-0.3)
    s.wind("clarinet", melody("C5:.5_ B4:.5_ A4:1_ G4:1.7", 0, 0.58), -22.0, at=0.3)
    s.string("guitar", melody("C3:.95 r:.05 A2:.95 r:.05 C3:2", 0, 0.5) + melody("G3:1.6", 2.12, 0.46) + melody("C4:1.6", 2.2, 0.44), -25.0, at=0.0)
    s.bar("vibes", _chord("E5 G5", 3, 1.5, 0.42), -28.0)
    s.string("bass", melody("C2:.95 r:.05 A1:.95 r:.05 C2:1.8", 0, 0.5), -26.5, send=-20)
    s.pad(_chord("E4 G4", 0, 1, 0.36) + _chord("E4 A4", 1, 1, 0.36) + _chord("E4 G4 C5", 2, 1.3, 0.42), -30.0, attack=0.25, release=0.5)
    return s


def lesson_clear():
    """Do Re Mi… Sol! 小さな「わかった」。"""
    s = Shot("lesson_clear", 132, 3.5, 2.3)
    s.bar("glock", melody("C6:.25 D6:.25 E6:.25 G6:1.5", 0, 0.62), -22.5, at=0.1)
    s.string("mandolin", melody("C5:.25 D5:.25 E5:.25 G5:1.4", 0, 0.70), -21.5, at=0.2, trem=1, rate=13.5)
    s.string("guitar", strum(Changes.parse("C", 3, 0.75), [(0, 1.8, 1.0, "d")], 0.66, "54321", 0.03), -23.5, at=-0.25)
    s.string("bass", melody("C2:1.6", 0.75, 0.66), -25.5, send=-20)
    s.drum("tambourine", _hits("0.75", 0.6), -33.0, at=-0.3)
    return s


def ticket():
    """きらりと切符が光り、ガタン・ゴトンと列車が動きだす。"""
    s = Shot("ticket", 112, 7.5, 4.7)
    s.bar("glock", melody("E6:.25 G6:.25 C7:.75", 0, 0.52) + melody("C6:.5 D6:1.5", 5.5, 0.50), -24.5)
    s.string("mandolin", melody("G5:.25 C6:1", 0.25, 0.56), -25.0, at=0.25)
    # レールの継ぎ目: 「タタン・タタン」。車輪が2つずつ通る
    joint = [1.25, 2.25, 3.25, 4.25, 5.25]
    low = [Note(t + d, 0.3, 60, v, "") for t in joint for d, v in ((0, 0.62), (0.28, 0.74))]
    tick = [Note(t + d, 0.3, 60, v, "l" if d else "") for t in joint for d, v in ((0, 0.44), (0.28, 0.56))]
    s.drum("drum", low, -25.5)
    s.drum("wood", tick, -31.0, at=0.2)
    s.drum("brush", [Note(1.25 + 0.25 * k, 0.3, 60, 0.5 if k % 4 == 0 else 0.34) for k in range(17)], -31.0, at=-0.2)
    s.string("bass", melody("C2:.9 r:.1 G2:.9 r:.1 C2:.9 r:.1 G2:.9 r:.1 C2:1.6", 1.25, 0.62), -24.0, send=-20)
    s.string("guitar", [n for t, sh in ((1.75, "E3 G3 C4"), (2.75, "E3 G3 C4"), (3.75, "F3 A3 C4"), (4.75, "G3 B3 F4")) for n in _chord(sh, t, 0.4, 0.5)] + _chord("C3 G3 C4 E4", 5.5, 2, 0.55), -25.5, at=-0.3)
    # 汽笛のようなアコーディオン「ポッ・ポー」
    s.acc(_chord("E4 G4 A4 C5", 3.25, 0.32, 0.62, "'") + _chord("E4 G4 A4 C5", 3.75, 1.35, 0.62), -22.5, at=0.1, send=-6, reeds=(0.0, 7.0), bright=-1.0)
    s.pad(_chord("E4 G4 C5", 5.4, 1.6, 0.4), -29.0, attack=0.25, release=0.6)
    return s


def chapter(ranks=2):
    """章の扉。これまでに登った段だけ、主題の足どりを口笛で示す（ローマは Do, Re）。"""
    s = Shot("chapter", 100, 7, 4.6, 1.0)
    hook = melody("C5:1.5 B4:.5_ C5:1", 0, 0.62) + melody("D5:2.6", 3, 0.66)
    s.wind("whistle", hook, -21.5, at=0.1, send=-7)
    roll = [("C3", 0.0), ("G3", 0.08), ("D4", 0.16), ("E4", 0.24)]
    g = [Note(t, 2.9 - t, midi(p), 0.56) for p, t in roll]
    g += [Note(3 + t, 3.4 - t, midi(p), 0.60) for p, t in (("B2", 0.0), ("G3", 0.08), ("D4", 0.16), ("G4", 0.24))]
    g += melody("C4:.5 E4:.5 G4:.5", 1.5, 0.40) + melody("B3:.5 D4:.5 G4:1.4", 4.5, 0.42)
    s.string("guitar", g, -22.5, at=-0.2)
    s.pad(_chord("G3 C4 E4", 0, 3, 0.44) + _chord("G3 B3 D4 G4", 3, 2.6, 0.52), -25.5, attack=0.8, release=0.9)
    s.bar("glock", melody("C6:2", 0, 0.42) + melody("D6:3", 3, 0.46), -28.0)
    s.string("bass", melody("C2:2.8 r:.2 B1:3", 0, 0.52), -25.5, send=-20)
    return s


def lift_win():
    """Sol から Sol まで、8段を一気に駆け上がって決める。"""
    s = Shot("lift_win", 420, 18, 3.0)
    run = climb(0, 0.5, 4, 0.60, grow=0.03)
    run = [x.moved(semis=7) for x in run]
    # ト長調の音階なので Fa は半音上
    run[-1].dur = 5
    s.string("mandolin", run + [Note(10, 5, midi("G5"), 0.8)], -20.5, at=0.15, trem=4, rate=14)
    s.acc(_chord("G4 B4 D5", 3.5, 2.6, 0.66) + _chord("G4 B4 D5 G5", 7, 1.2, 0.68, "'") + _chord("G4 B4 D5 G5", 10, 2.4, 0.74, "'"), -22.0, at=-0.2)
    s.string("bass", melody("G2:3 r:.5 D2:2.5 r:.5 G2:4", 3.5, 0.72), -23.0, send=-20)
    s.string("guitar", strum(Changes.parse("G", 9, 3.5), [(0, 3, 0.9, "d"), (3.5, 1.4, 0.7, "u"), (6.5, 5, 1.0, "d")], 0.7, "54321", 0.09), -24.5, at=-0.3)
    s.drum("clap", _hits("3.5 7 10", 0.8), -26.0, scatter=0.3)
    s.drum("tambourine", _hits("3.5", 0.7) + _hits("5s 6s 7 8s 9s", 0.5) + _hits("10", 0.8), -30.0, at=0.4)
    s.drum("drum", _hits("3.5 7 10", 0.75), -27.0)
    return s


def lift_lose():
    """ころん、と下りて、ギターが「まあまあ」と受けとめる。"""
    s = Shot("lift_lose", 420, 18, 3.0)
    s.wind("clarinet", melody("D5:1.6' r:.4 B4:1' C5:1.6' r:.4 A4:1' G4:3.6", 0, 0.62), -21.0, at=0.1)
    s.string("pizz", melody("G3:1 r:2 F#3:1 r:2 G3:1 r:1 D4:1 r:1 G4:2", 0, 0.62), -23.0, at=-0.2)
    s.string("guitar", [Note(6 + 0.25 * i, 8, midi(p), 0.52) for i, p in enumerate(("G2", "D3", "B3", "E4"))], -24.0, at=-0.25)
    s.bar("vibes", melody("B4:4", 9, 0.4) + melody("D5:4", 10, 0.42), -28.0)
    return s


def paw():
    """足あとがひとつ光る。Do → Mi とのぼる2つの鐘。5回聞くので、短く、まるく、うれしく。"""
    s = Shot("paw", 120, 3.2, 1.75, -1.0)
    # 肉球がやわらかく石にふれる
    s.drum("drum", [Note(0, 0.5, 60, 0.62, "h")], -25.0, send=-14)
    s.string("harp", [Note(0, 2.6, midi("C3"), 0.56), Note(0.04, 2.6, midi("G3"), 0.50)], -25.0, at=-0.15, send=-9)
    s.string("bass", melody("C2:2.2", 0, 0.50), -28.0, send=-18)
    # 2つの鐘。あとの音のほうが少し大きく、長い
    two = lambda a, b, v: [Note(0.06, 0.30, midi(a), v * 0.88), Note(0.34, 2.4, midi(b), v)]
    s.bar("glock", two("C6", "E6", 0.62), -21.0, at=0.06, send=-7)
    s.bar("vibes", two("C5", "E5", 0.60), -24.5, at=-0.05, send=-9)
    s.string("harp", two("C5", "E5", 0.62) + [Note(0.44, 2.2, midi("G4"), 0.40)], -25.0, at=0.18, send=-8)
    # 光がこぼれる
    s.bar("glock", [Note(0.62, 1.2, midi("G6"), 0.30), Note(0.80, 1.4, midi("C7"), 0.24)], -33.0, at=0.35, send=-4)
    return s


def gate():
    """足あとが Do Re Mi Fa Sol と5つ光り、石の門が地面へ沈んでいく。沈みきると、開いた和音があたたかく広がる。

    門の絵 (props.ts) は、呼んだ瞬間から 3.6 秒かけて、ゆっくり動きだし、ゆっくり止まる。うなりと「ずん」はそれに合わせてある。
    """
    sink = 3.6
    s = Shot("gate", 60, 6, 5.75, 0.5)  # 1拍 = 1秒
    r = rng("gate.stone")
    t = np.arange(s.n) / SR
    # 光る足あと。石が動きだす前に鳴り終える
    at = (0.02, 0.18, 0.34, 0.50, 0.68)
    five = [Note(a, 0.5 if i < 4 else 1.6, midi(p), 0.50 + 0.045 * i) for i, (a, p) in enumerate(zip(at, ("C6", "D6", "E6", "F6", "G6")))]
    s.bar("glock", five, -23.0, at=0.05, send=-7)
    s.string("harp", [n.moved(semis=-12, vel=n.vel * 0.95) for n in five], -24.5, at=-0.1, send=-8)
    # 沈む速さは、なめらかに速まって、なめらかに止まる
    u = np.clip(t / sink, 0, 1)
    speed = np.sin(np.pi * u) ** 0.8 * smoothstep((t - 0.25) / 0.5)
    s.mix.add("stone", grind(s.n, r, speed, 1.2, deep=2.4), -20.0, send=-11)
    d = np.zeros(s.n)
    place(d, thud(secs(1.2), r, 1.1), secs(sink - 0.02))
    s.mix.add("thud", d, -21.0, send=-9)
    s.drum("timpani", [Note(sink - 0.02, 2, 60, 0.72, "c")], -27.0, send=-9)
    # 開く和音。低い弦は、門が止まる前からそっと支えはじめる
    s.pad(_chord("C3 G3", 1.6, 3.5, 0.42), -28.5, attack=1.6, release=0.8)
    s.pad(_chord("C4 E4 G4 D5", 3.35, 1.7, 0.52), -25.0, attack=0.45, release=0.8)
    s.wind("horn", [Note(2.62, 0.92, midi("G3"), 0.50), Note(3.6, 1.5, midi("C4"), 0.62)], -24.0, at=0.2, send=-6)
    s.string("harp", [Note(sink + 0.08 * i, 2.1 - 0.08 * i, midi(p), 0.58) for i, p in enumerate(("C2", "G2", "E3", "G3", "C4", "D4", "G4", "C5"))], -23.0, at=-0.15, send=-7)
    s.string("bass", [Note(sink, 1.9, midi("C2"), 0.55)], -27.0, send=-18)
    s.bar("glock", [Note(sink + 0.75, 1.6, midi("G5"), 0.34), Note(sink + 0.95, 1.6, midi("C6"), 0.32)], -32.0, send=-4)
    return s


def duel():
    """友だちとの一局の幕。太鼓がなだれこみ、駒を盤に打つ「たん！」で、2匹がにらみ合う。

    すぐあとに、街ごとにちがう調の曲が始まるので、音程のある楽器は使わない。幕の絵（main.css の .duel）は、0.1 秒で左右から入り、0.65 秒で札が出る。
    """
    s = Shot("duel", 60, 2.4, 2.3, 0.5)  # 1拍 = 1秒
    roll = [Note(0.05 * k, 0.1, 60, 0.30 + 0.045 * k) for k in range(12)]
    s.drum("drum", roll, -22.0, send=-13)
    s.drum("tambourine", [Note(0.05 + 0.1 * k, 0.1, 60, 0.30 + 0.07 * k, "s") for k in range(6)], -30.0, at=0.3, send=-12)
    hit = 0.66
    s.drum("drum", [Note(hit, 0.6, 60, 0.98), Note(hit, 0.6, 60, 0.90, "h"), Note(hit + 0.30, 0.4, 60, 0.50, "k"), Note(hit + 0.60, 0.6, 60, 0.80), Note(hit + 0.60, 0.6, 60, 0.80, "h")], -17.0, send=-9)
    s.drum("wood", [Note(hit, 0.3, 60, 0.95, "l"), Note(hit + 0.60, 0.3, 60, 0.80)], -23.0, at=0.1, send=-7)
    s.drum("clap", [Note(hit, 0.4, 60, 0.85), Note(hit + 0.60, 0.4, 60, 0.72)], -25.0, at=-0.1, send=-8, scatter=0.4)
    s.drum("tambourine", [Note(hit, 0.6, 60, 0.85), Note(hit + 0.60, 0.6, 60, 0.78)], -27.0, at=0.3, send=-9)
    return s


ALL = {f.__name__: f for f in (win, lose, draw, lesson_clear, ticket, chapter, lift_win, lift_lose, paw, gate, duel)}
