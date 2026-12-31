"""フィレンツェの曲と、丘にとどく鐘。

ニ短調（ドリア）、3拍子。リュートのように1本ずつはじくギターが、口笛の足どりを Re から5段登る。
この節は、2小節おくれで自分を追いかけても濁らないように作ってある（CH_A の和音の上で、輪唱になる）。
散歩ではゆったり、一局（firenze_duel）では弦だけで追いかけ合い、丘（firenze_colle）では、下り坂の節だけを静かに。
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

from .. import mallets, perc, strings, winds
from ..arrange import low_line, pick, voicings
from ..catalog import Track
from ..core import eq, pan, rng, secs
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, perform
from ..sfx import sfx, wrap_place
from ..sfx.town import _settle
from ..songs import Song

BGM = (
    Track("firenze_walk", "firenze", "walk", gain=0.72, quality=7.5, out_sr=24000),
    Track("firenze_duel", "firenze", "duel", gain=0.72, quality=7.5, out_sr=24000),
    Track("firenze_duel_hot", "firenze", "duel_hot", gain=0.72, quality=8, out_sr=24000),
    Track("firenze_colle", "firenze", "colle", gain=0.72, quality=7.5, out_sr=24000),
)

BAR = 3
RANKS_HERE = 5  # フィレンツェで登れる段の数

# ---- 節。足どりは「タータ・タン」。登りきって、するりと下りる
TEMA = (
    "D5:1.5 C5:.5_ D5:1 | E5:1.5 D5:.5_ E5:1 | F5:1.5 E5:.5_ F5:1 | G5:1.5 F5:.5_ G5:1 |"
    "A5:3 | G5:1_ F5:1_ E5:1 | E5:1.5_ D5:.5_ C5:1 | D5:2 r:1"
)
CH_A = "Dm | C | Dm | C | F | C | Am | G"
# ---- 下り坂の節
VALLE = "A5:2_ G5:1 | F5:2_ E5:1 | D5:1_ E5:1_ F5:1 | E5:3 | G5:2_ F5:1 | E5:2_ D5:1 | C5:1_ D5:1_ E5:1 | D5:3"
CH_B = "F | Dm | Dm7 | Am | G | C | Am | Dm"


def tema(at, vel, semis=0, bars=8):
    return [x for x in melody(TEMA, at, vel, BAR, semis) if x.at < at + bars * BAR]


def valle(at, vel, semis=0):
    return melody(VALLE, at, vel, BAR, semis)


def walk() -> Song:
    bars, bpm = 40, 112
    A, A2, B, A3, C = 0, 24, 48, 72, 96
    tempo = Tempo(bpm, BAR * bars)
    ch = Changes.parse(CH_A, BAR, A) + Changes.parse(CH_A, BAR, A2) + Changes.parse(CH_B, BAR, B) + Changes.parse(CH_A, BAR, A3) + Changes.parse(CH_B, BAR, C)
    sec = lambda a, b: Changes([x for x in ch.items if a <= x[0] < b])
    mix = Mix(tempo.samples, secs(2.4))
    N = mix.n
    parts = {}

    # ---- リュートふうのギター: 節
    lute = tema(A, 0.66) + tema(A2, 0.70) + valle(C, 0.58)
    parts["lute"] = lute
    mix.add("lute", strings.play("guitar", perform(lute, tempo, "f.lu", 0.012, 0.06), N), -20.5, at=0.12, send=-9, bands=[("hs", 2400, 2.0)])
    # ---- ギター: 3拍子の、つまびき
    g = pick(sec(A, A2), "B . 3 . 2 .", 0.5, 0.40) + pick(sec(A2, B), "B 3 2 3 1 3", 0.5, 0.40) + pick(sec(B, A3), "B . 3 2 1 2", 0.5, 0.38)
    g += pick(sec(A3, C), "B 3 2 3 1 3", 0.5, 0.46) + pick(sec(C, 120), "B . 3 . 2 .", 0.5, 0.36)
    parts["guitar"] = g
    mix.add("guitar", strings.play("guitar", perform(g, tempo, "f.gt", 0.008, 0.08), N), -25.0, at=-0.28, send=-12, bands=[("pk", 260, -1.5, 1.0)])

    # ---- 弦: 2小節おくれの追いかけ → 下り坂の歌 → にぎやかな輪唱
    st = tema(A2 + 6, 0.50, -12, 6) + valle(B, 0.62) + tema(A3, 0.66)
    st2 = tema(A3 + 6, 0.56, -12, 6)
    parts["strings"], parts["strings_low"] = st, st2
    mix.add("strings", winds.ensemble(perform(st, tempo, "f.st", 0.012, 0.04), N, "f.st", players=4, attack=0.14, release=0.35, bright=-1.0), -23.5, at=-0.10, send=-8)
    mix.add("strings_low", winds.ensemble(perform(st2, tempo, "f.s2", 0.012, 0.04), N, "f.s2", players=4, attack=0.12, release=0.3, bright=-1.0), -25.5, at=0.30, send=-9)

    pad = []
    for part, v in ((sec(B, A3), 0.36), (sec(C, 120), 0.32)):
        for (t0, d, _), vv in zip(part.items, voicings(part, 53, 66, 3)):
            pad += [Note(t0, d, p, v) for p in vv]
    parts["pad"] = pad
    mix.add("pad", winds.ensemble(perform(pad, tempo, "f.pd", 0.010, 0.04), N, "f.pd", attack=0.5, release=0.7, bright=-3.0), -29.5, send=-9)

    # ---- 低いはじき: 1拍目
    bass = [Note(t0, 1.7, p, 0.56 if t0 >= A2 else 0.44) for t0, d, p, _ in low_line(ch, lo=36, hi=50)]
    bass += [Note(t0 + 2, 0.8, p + (7 if p < 43 else -5), 0.42) for i, (t0, d, p, c) in enumerate(low_line(sec(A3, C), lo=36, hi=50)) if i % 2]
    parts["bass"] = bass
    mix.add("bass", strings.play("bass", perform(bass, tempo, "f.bs", 0.006, 0.05, lean=0.003), N), -25.0, send=-20, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 3.0, 0.7)])

    # ---- 古い踊りの、うすい太鼓
    dr, ta = [], []
    for t0 in range(A2, C, BAR):
        if B <= t0 < A3:
            continue
        v = 0.40 if t0 < B else 0.52
        dr += [Note(t0, 0.5, 60, v), Note(t0 + 1.5, 0.3, 60, v * 0.55), Note(t0 + 2, 0.5, 60, v * 0.75)]
        if t0 >= A3:
            ta += [Note(t0 + 1, 0.4, 60, 0.36), Note(t0 + 2, 0.4, 60, 0.46)]
    mix.add("drum", perc.play("drum", perform(dr, tempo, "f.dr", 0.005, 0.08), N, -0.05), -33.0, send=-13)
    mix.add("tambourine", perc.play("tambourine", perform(ta, tempo, "f.ta", 0.005, 0.08), N, 0.38), -40.0, send=-12)
    return Song("firenze_walk", "Dm", bpm, tempo, mix, ch, parts, bus_bands=(("hp", 40, 0.7), ("pk", 320, -1.0, 0.8), ("pk", 2600, 1.5, 0.7), ("hs", 2900, 2.5, 0.6)), room_gain=2.5)


# ---------------------------------------------------------------- 橋の上の一局

D_BPM, D_BARS = 144, 48
CH_D = " | ".join([CH_A, CH_A, CH_B, CH_A, CH_A, "Gm7 | Gm7 | Dm | Dm | Em7b5 | Em7b5 | Asus4 | A"])
SA, SB, SC, SD, SE, SF = (24 * i for i in range(6))


@lru_cache(maxsize=1)
def _duel():
    return Tempo(D_BPM, BAR * D_BARS), Changes.parse(CH_D, BAR)


def duel() -> Song:
    """弦だけの追いかけ合い。ひとりで始まり、下から2人目、上から3人目が重なる"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(2.4))
    N = mix.n
    parts = {}
    # 足もと: はじく弦の、休まない8分
    os = []
    for i, ((t0, d, c), v) in enumerate(zip(ch.items, voicings(ch, 57, 70, 3))):
        for j, k in enumerate((0, 2, 1, 2, 1, 2)):
            os.append(Note(t0 + j * 0.5, 0.4, v[k] - (12 if j == 0 else 0), (0.60 if j in (0, 3) else 0.42) * (0.85 if t0 < SB else 1)))
    parts["pizz"] = os
    mix.add("pizz", strings.play("pizz", perform(os, tempo, "fd.pz", 0.005, 0.07), N), -24.5, at=0.28, send=-12)

    viola = tema(SA, 0.64, -12) + tema(SB + 6, 0.60, -12, 6) + tema(SD, 0.62, -12) + tema(SE + 6, 0.62, -12, 6)
    violin = tema(SB, 0.66) + valle(SC, 0.70) + tema(SD + 6, 0.66, 0, 6) + tema(SE, 0.72)
    fine = melody("D5:1.5 C5:.5 D5:1 | F5:1.5 E5:.5 D5:1 | A5:1.5 G5:.5 F5:1 | A5:3 | G5:1.5 F5:.5 E5:1 | G5:1.5 F5:.5 E5:1 | D5:1.5 E5:.5 D5:1 | C#5:3", SF, 0.74, BAR)
    violin += fine
    viola += melody("G4:3 | A#4:3 | A4:3 | F4:3 | A#4:3 | G4:3 | A4:3 | E4:3", SF, 0.56, BAR)
    parts["viola"], parts["violin"] = viola, violin
    mix.add("viola", winds.ensemble(perform(viola, tempo, "fd.va", 0.008, 0.05), N, "fd.va", players=4, attack=0.07, release=0.20, bright=0.0), -22.5, at=-0.32, send=-11)
    mix.add("violin", winds.ensemble(perform(violin, tempo, "fd.vn", 0.008, 0.05), N, "fd.vn", players=4, attack=0.07, release=0.20, bright=0.0), -22.5, at=0.18, send=-10)
    # 低い弦: 小節のあたま。後半は、歩く
    ce = []
    for i, (t0, d, p, c) in enumerate(low_line(ch, lo=38, hi=50)):
        ce += [Note(t0, 2.6, p, 0.50)] if t0 < SC or SC <= t0 < SD else [Note(t0, 1.4, p, 0.58), Note(t0 + 1.5, 1.3, p, 0.48)]
    parts["cello"] = ce
    mix.add("cello", winds.ensemble(perform(ce, tempo, "fd.ce", 0.008, 0.04), N, "fd.ce", players=4, attack=0.09, release=0.25, bright=-0.5, width=0.35), -25.0, at=-0.05, send=-14)
    return Song("firenze_duel", "Dm", D_BPM, tempo, mix, ch, parts, bus_bands=(("hp", 40, 0.7), ("pk", 300, -1.0, 0.8), ("pk", 2600, 1.0, 0.7), ("hs", 2900, 2.5, 0.6)), room_gain=2.0)


def duel_hot() -> Song:
    """上に重ねる、太鼓と低い弦。長さと小節は duel とおなじ"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(2.4))
    N = mix.n
    dr, ti, wd, lo = [], [], [], []
    for b, (t0, d, p, c) in enumerate(low_line(ch, lo=38, hi=50)):
        dr += [Note(t0, 0.5, 60, 0.74), Note(t0 + 1, 0.4, 60, 0.42), Note(t0 + 1.5, 0.4, 60, 0.62), Note(t0 + 2.5, 0.4, 60, 0.50)]
        if b % 4 == 3:
            dr += [Note(t0 + 2, 0.3, 60, 0.50), Note(t0 + 2.75, 0.2, 60, 0.56)]
        if b % 4 == 0:
            ti.append(Note(t0, 2, 60, 0.62, "d" if t0 < SF else "a"))
        wd += [Note(t0 + 2, 0.2, 60, 0.42, "l" if b % 2 else "")]
        lo += [Note(t0 + j * 0.5, 0.42, p, 0.62 if j in (0, 3) else 0.44) for j in range(6)]
    for k in range(6):  # 終わりの2小節は、せり上がる
        ti.append(Note(SF + 18 + k, 0.8, 60, 0.40 + 0.06 * k, "a"))
    mix.add("drum", perc.play("drum", perform(dr, tempo, "fh.dr", 0.004, 0.06), N, 0.0), -24.0, send=-14)
    mix.add("timpani", perc.play("timpani", perform(ti, tempo, "fh.ti", 0.004, 0.05), N, -0.1), -24.0, send=-12)
    mix.add("wood", perc.play("wood", perform(wd, tempo, "fh.wd", 0.004, 0.07), N, 0.4), -35.0, send=-10)
    mix.add("low", winds.ensemble(perform(lo, tempo, "fh.lo", 0.005, 0.05), N, "fh.lo", players=4, attack=0.05, release=0.12, bright=1.0, width=0.3), -23.0, send=-16)
    return Song("firenze_duel_hot", "Dm", D_BPM, tempo, mix, ch, {"low": lo}, bus_bands=(("hp", 40, 0.7), ("pk", 420, 2.0, 0.7)), room_gain=1.0)


# ---------------------------------------------------------------- 夕焼けの丘


def colle() -> Song:
    """下り坂の節を、ゆっくり。ハープと弦と、遠い鉄琴"""
    bars, bpm = 16, 76
    tempo = Tempo(bpm, BAR * bars)
    ch = Changes.parse(CH_B, BAR) + Changes.parse("F | Dm | Dm7 | Am | G | C | Asus4 | Dm", BAR, 24)
    mix = Mix(tempo.samples, secs(3.0))
    N = mix.n
    hp = []
    for (t0, d, c), v in zip(ch.items, voicings(ch, 52, 69, 3)):
        hp += [Note(t0 + 0.5 * j, min(2.0, 3 - 0.5 * j), p, 0.46 - 0.03 * j) for j, p in enumerate((v[0] - 12, v[0], v[1], v[2], v[1]))]
    mel = valle(0, 0.56)
    solo = valle(24, 0.60)
    pad = [Note(t0, d, p, 0.36) for (t0, d, _), v in zip(ch.items, voicings(ch, 52, 69, 3)) for p in v]
    gl = [Note(t, 2, p, 0.34) for t, p in ((9 + 1, 81), (21 + 1, 86), (33 + 1, 81), (45 + 0.9, 86))]
    parts = {"harp": hp, "lute": mel, "strings": solo, "pad": pad, "glock": gl}
    mix.add("harp", strings.play("harp", perform(hp, tempo, "fc.hp", 0.012, 0.06), N), -24.0, at=-0.22, send=-8)
    mix.add("lute", strings.play("guitar", perform(mel, tempo, "fc.lu", 0.015, 0.05), N), -22.0, at=0.14, send=-7)
    mix.add("strings", winds.ensemble(perform(solo, tempo, "fc.st", 0.015, 0.04), N, "fc.st", players=4, attack=0.25, release=0.6, bright=-1.5), -23.0, at=0.05, send=-6)
    mix.add("pad", winds.ensemble(perform(pad, tempo, "fc.pd", 0.012, 0.04), N, "fc.pd", attack=0.8, release=1.0, bright=-3.0), -27.5, send=-7)
    mix.add("glock", mallets.play("glock", perform(gl, tempo, "fc.gl", 0.010, 0.05), N, center=80), -34.0, at=0.3, send=-6)
    return Song("firenze_colle", "Dm", bpm, tempo, mix, ch, parts, bus_bands=(("hp", 40, 0.7), ("pk", 320, -1.0, 0.8), ("pk", 2600, 1.0, 0.7), ("hs", 2900, 2.5, 0.6)), room_gain=3.0)


# ---------------------------------------------------------------- 鐘


@sfx("firenze_campane", -33, stereo=True, loop=16.0, kbps=40, out_sr=24000)
def campane(k):
    """丘の下の街から、とどく鐘。大きい鐘がゆっくり、小さい鐘が2つ。曲の Re と La に合わせてある"""
    n = secs(16.0)
    out = np.zeros((n, 2))
    for i, (at, m, g, side) in enumerate(((0.4, 50, 1.0, -0.15), (3.1, 57, 0.5, 0.3), (5.7, 50, 0.85, -0.15), (8.3, 62, 0.34, 0.45), (9.4, 57, 0.42, 0.3))):
        x = mallets.bell(m, 5.0, 0.8, rng("fi.bell", i))
        wrap_place(out, pan(eq(x, ("lp", 2000), ("hs", 1200, -5)), side) * g * 0.3, secs(at))
    return _settle(out, send=-5, room="far")
