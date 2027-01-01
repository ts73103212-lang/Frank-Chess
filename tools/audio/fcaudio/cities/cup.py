"""リフティングの大会の曲と音。1試合に1曲ずつ、もとの曲と、ラリーが続くと重なる _hot（長さ・小節・和音は同じ）。

4曲をつなぐのは、ボールがはずむような短い節「タタタ・ター」（Sol Do Re Mi）だけ。あとは、足どりも楽器も変える。
一回戦: ハ長調、はずむ 4/4。木琴と口笛の、公園のボール遊び。
二回戦: イ短調の 3/4 を、走る速さで。マンドリンとアコーディオンの、止まらない踊り。
準決勝: ニ短調。足もとは動かず、長い息のホルンと、ふるえる弦。すき間の多い、張りつめた曲。
決勝:   ホ短調。金管が節を吹き、弦が十六分で走る。まん中で、ト長調に開ける。

ラリーの速さは、1点の中でだんだん上がるので、拍は球に合わせない。そのかわり、4曲の足どりを変える（112のはずみ・156の3拍子・104の重い足・132の走り）。
もとの曲では、太鼓をやわらかくして、球を蹴る音とタップのじゃまをしない。強い拍は _hot のほうに入れる。
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

from .. import mallets, perc, strings, winds
from ..arrange import block, low_line, voicings
from ..catalog import Track
from ..core import SR, colored, eq, pan, place, rng, rms, secs, smoothstep
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, midi, perform
from ..sfx import air, sfx
from ..sfx.vocal import person, shout
from ..sfx.voices import _far
from ..songs import Song
from . import torino  # noqa: F401  金管と小太鼓を、楽器の表に足す

BGM = tuple(Track(f"cup_{i}{h}", "cup", f"r{i}{h}", gain=g, quality=9.2 if h else 8.8, out_sr=24000) for i, g in ((1, 0.68), (2, 0.66), (3, 0.70), (4, 0.66)) for h in ("", "_hot"))
ROOM = (("hp", 38, 0.7), ("pk", 300, -1.0, 0.8), ("hs", 3000, 1.5, 0.6))


def _song(name, key, bpm, tempo, ch, mix, parts, room=1.0):
    return Song(name, key, bpm, tempo, mix, ch, parts, bus_bands=ROOM, room_gain=room)


def _play(tempo, tag):
    return lambda ev, s, t=0.006, d=0.06: perform(ev, tempo, f"cup.{tag}.{s}", t, d)


def _beats(bars, bar, pat):
    """pat = [(拍, 強さ[, 記号]), …] を、小節ごとに"""
    return [Note(b * bar + (x[0] or (0.02 if b == 0 else 0)), 0.3, 60, x[1], x[2] if len(x) > 2 else "") for b in bars for x in pat]


def _fifth(q, c):
    """低音の2つめ。和音の5度（5度や3度の上に乗った和音なら、根の音）を、近くから"""
    pc = c.root if q % 12 != c.root else (c.root + 7) % 12
    return min((m for m in range(q - 7, q + 8) if m % 12 == pc and m != q), key=lambda m: (abs(m - 43), m))


# ================================================================ 一回戦
A1 = "C | C | F | C/E | Dm7 | G7 | C | G7"
B1 = "Am | Em | F | C/E | Dm7 | D7 | G7 | G7"
T1 = (
    "G4:.5' C5:.5' D5:.5' E5:1.5_ D5:.5 C5:.5 | E5:1' G5:1' E5:1 r:1 | F4:.5' A4:.5' C5:.5' F5:1.5_ E5:.5 D5:.5 | E5:1' C5:1' G4:1 r:1 |"
    "A4:.5' D5:.5' E5:.5' F5:1.5_ E5:.5 D5:.5 | B4:1' D5:1' G5:1 F5:1 | E5:1.5_ D5:.5 C5:1 G4:1 | {end}"
)
U1 = "C5:1.5_ B4:.5 A4:1 E5:1 | G4:1.5_ A4:.5 B4:2 | A4:1 C5:1 F5:1.5 E5:.5 | E5:2 C5:1 r:1 | D5:1.5_ E5:.5 F5:1 A5:1 | F#5:1.5_ E5:.5 D5:2 | G5:.5' F5:.5' D5:.5' B4:.5' G4:2 | r:2 G4:.5' A4:.5' B4:.5' D5:.5'"


@lru_cache(maxsize=1)
def _one():
    return Tempo(112, 128, swing=0.60), sum((Changes.parse(c, 4, 32 * i) for i, c in enumerate((A1, B1, A1, A1))), Changes([]))


def r1() -> Song:
    tempo, ch = _one()
    mix, p = Mix(tempo.samples, secs(2.0)), _play(tempo, "1")
    N, parts = mix.n, {}
    tune = melody(T1.format(end="D5:2 r:2"), 0, 0.72, 4) + melody(T1.format(end="C5:1' E5:.5' C5:.5' G4:.5' A4:.5' B4:.5' D5:.5'"), 64, 0.74, 4)
    parts["marimba"] = tune
    mix.add("marimba", mallets.play("marimba", p(tune, "mb"), N), -19.5, send=-13)
    parts["marimba_low"] = [n.moved(semis=-12) for n in tune]
    mix.add("marimba_low", mallets.play("marimba", p(parts["marimba_low"], "ml"), N), -27.0, send=-14)
    wh = melody(U1, 32, 0.62, 4) + [n.moved(beats=32, semis=12) for n in tune if n.at >= 64]
    parts["whistle"] = wh
    mix.add("whistle", winds.line("whistle", p(wh, "wh", 0.010), N), -23.0, at=0.16, send=-9)
    bass = [Note(t0 + k, 0.8, _fifth(q, c) if k else q, v) for t0, _, q, c in low_line(ch, lo=36, hi=48) for k, v in ((0, 0.66), (2, 0.54))]
    parts["bassoon"] = bass
    mix.add("bassoon", winds.line("bassoon", p([Note(n.at, n.dur, n.pitch, n.vel, "'") for n in bass], "bn"), N), -24.5, at=-0.18, send=-14)
    mix.add("bass", strings.play("bass", p(bass, "bs"), N), -24.5, send=-20)
    pz = block(ch, voicings(ch, 57, 71, 3), [(1, 0.3, 1.0, ""), (2.5, 0.25, 0.7, ""), (3, 0.3, 0.9, "")], 0.46)
    parts["pizz"] = pz
    mix.add("pizz", strings.play("pizz", p(pz, "pz"), N), -25.5, at=0.30, send=-12)
    bars = range(32)
    mix.add("brush", perc.play("brush", p(_beats(bars, 4, [(1, 0.44), (3, 0.48), (3.5, 0.28)]), "br"), N, 0.1), -34.0, send=-14)
    mix.add("wood", perc.play("wood", p(_beats(bars, 4, [(1.5, 0.34, "l"), (3.5, 0.38)]), "wd"), N, -0.36), -37.0, send=-12)
    return _song("cup_1", "C", 112, tempo, ch, mix, parts)


def r1_hot() -> Song:
    tempo, ch = _one()
    mix, p = Mix(tempo.samples, secs(2.0)), _play(tempo, "1h")
    N, parts, bars = mix.n, {}, range(32)
    gl = [Note(t0 + k, 0.5, q, 0.42) for (t0, _, _), v in zip(ch.items, voicings(ch, 79, 93, 3)) for k, q in ((0.5, v[0]), (1, v[1]), (1.5, v[2]), (2.5, v[1]), (3, v[2]))]
    parts["glock"] = gl
    mix.add("glock", mallets.play("glock", p(gl, "gl"), N, center=84), -27.0, send=-9)
    ac = block(ch, voicings(ch, 60, 74, 3), [(0.5, 0.3, 0.8, "'"), (1.5, 0.3, 0.9, "'"), (2.5, 0.3, 0.8, "'"), (3.5, 0.3, 1.0, "'")], 0.5)
    parts["accordion"] = ac
    mix.add("accordion", winds.accordion(p(ac, "ac"), N, reeds=(0.0, 9.0), bright=0.5, seed="cup.ac"), -24.5, at=-0.24, send=-12)
    mix.add("drum", perc.play("drum", p(_beats(bars, 4, [(0, 0.74), (1.5, 0.52), (2, 0.66), (3.5, 0.50)]), "dr"), N), -22.0, send=-16)
    mix.add("clap", perc.play("clap", p(_beats(bars, 4, [(1, 0.56), (3, 0.62)]), "cp"), N, 0.15), -28.5, send=-11)
    mix.add("tambourine", perc.play("tambourine", p(_beats(bars, 4, [(i / 2, 0.44 if i % 2 else 0.3) for i in range(8)]), "ta"), N, 0.36), -31.5, send=-14)
    return _song("cup_1_hot", "C", 112, tempo, ch, mix, parts)


# ================================================================ 二回戦（3拍子。1小節 = 1.154秒）
A2 = "Am | Am | E7 | E7 | E7 | E7 | Am | Am | Dm | Dm | Am | Am | Bm7b5 | E7 | Am | Am"
B2 = "C | C | G7 | G7 | G7 | G7 | C | C | F | F | C | C | Dm | Dm | E7 | E7"
T2 = (
    "E4:.5' A4:.5' B4:.5' C5:1 B4:.5 | A4:1' C5:1' E5:1 | D5:.5' B4:.5' G#4:.5' B4:1 D5:.5 | E5:2 r:1 | E4:.5' G#4:.5' B4:.5' D5:1 C5:.5 | B4:1' D5:1' F5:1 | E5:.5' D5:.5' C5:.5' B4:1 A4:.5 | C5:2 r:1 |"
    "A4:.5' D5:.5' E5:.5' F5:1 E5:.5 | D5:1' F5:1' A5:1 | E5:.5' C5:.5' A4:.5' C5:1 E5:.5 | A5:2 r:1 | F5:1' D5:1' B4:1 | G#4:1' B4:1' E5:1 | A4:.5' B4:.5' C5:.5' B4:.5' A4:.5' G#4:.5' | A4:2 r:1"
)
U2 = (
    "G4:1' C5:1' D5:1' | E5:3_ | D5:1 B4:2 | G4:3 | G4:1' B4:1' D5:1' | F5:3_ | E5:1 C5:2 | G4:3 |"
    "A4:1' C5:1' F5:1' | A5:3_ | G5:1 E5:2 | C5:3 | D5:1' F5:1' A5:1' | F5:1' D5:1' A4:1' | G#4:1' B4:1' D5:1' | E5:2 r:1"
)


@lru_cache(maxsize=1)
def _two():
    return Tempo(156, 192), sum((Changes.parse(c, 3, 48 * i) for i, c in enumerate((A2, B2, A2, B2))), Changes([]))


def r2() -> Song:
    tempo, ch = _two()
    mix, p = Mix(tempo.samples, secs(1.8)), _play(tempo, "2")
    N, parts = mix.n, {}
    mn = melody(T2, 0, 0.74, 3, 12) + melody(T2, 96, 0.80, 3, 12)
    parts["mandolin"] = mn
    mix.add("mandolin", strings.play("mandolin", p(mn, "mn", 0.005), N), -17.5, at=-0.12, send=-12)
    ac = melody(U2, 48, 0.66, 3) + melody(U2, 144, 0.74, 3)
    parts["accordion"] = ac
    mix.add("accordion", winds.accordion(p(ac, "ac"), N, reeds=(-8.0, 0.0, 9.0), bright=2.5, seed="cup.2"), -18.5, at=0.14, send=-11)
    # 休まず走る、ギター
    run = [Note(t0 + 0.5 * i, 0.45, v[j], 0.60 if i == 0 else 0.44) for (t0, _, _), v in zip(ch.items, voicings(ch, 48, 67, 4)) for i, j in enumerate((0, 1, 2, 3, 2, 1))]
    parts["guitar"] = run
    mix.add("guitar", strings.play("guitar", p(run, "rn", 0.004), N), -20.5, at=0.26, send=-14)
    bass = [Note(t0, 1.4, q, 0.66) for t0, _, q, _ in low_line(ch, lo=33, hi=46)]
    parts["bass"] = bass
    mix.add("bass", strings.play("bass", p(bass, "bs"), N), -23.0, send=-20)
    mix.add("shaker", perc.play("shaker", p(_beats(range(64), 3, [(i / 2, 0.5 if i % 2 == 0 else 0.3, "" if i % 2 == 0 else "b") for i in range(6)]), "sh"), N, 0.3), -35.0, send=-14)
    return _song("cup_2", "Am", 156, tempo, ch, mix, parts)


def r2_hot() -> Song:
    tempo, ch = _two()
    mix, p = Mix(tempo.samples, secs(1.8)), _play(tempo, "2h")
    N, parts, bars = mix.n, {}, range(64)
    cl = [Note(t0 + k, d, vv[j], v, "'") for (t0, _, _), vv in zip(ch.items, voicings(ch, 69, 84, 3)) for k, d, v, j in ((0, 0.45, 0.7, 2), (0.5, 0.25, 0.5, 1), (0.75, 0.25, 0.5, 2), (1, 0.45, 0.62, 1), (2, 0.45, 0.62, 0), (2.5, 0.45, 0.54, 1))]
    parts["clarinet"] = cl
    mix.add("clarinet", winds.line("clarinet", p(cl, "cl", 0.004), N), -23.0, at=0.24, send=-12)
    low = [Note(t0 + k, 0.45, q + d, v, "'") for t0, _, q, _ in low_line(ch, lo=38, hi=50) for k, d, v in ((0, 0, 0.8), (1, 12, 0.5), (1.5, 0, 0.6), (2, 12, 0.5), (2.5, 0, 0.56))]
    parts["bassoon"] = low
    mix.add("bassoon", winds.line("bassoon", p(low, "bn", 0.004), N), -23.5, at=-0.2, send=-15)
    mix.add("drum", perc.play("drum", p(_beats(bars, 3, [(0, 0.82), (1, 0.44), (1.5, 0.5), (2, 0.58), (2.5, 0.46)]), "dr", 0.003), N), -20.5, send=-16)
    mix.add("tambourine", perc.play("tambourine", p(_beats(bars, 3, [(0, 0.5), (1, 0.42), (2, 0.46), (2.5, 0.3, "s")]), "ta"), N, 0.34), -29.5, send=-13)
    return _song("cup_2_hot", "Am", 156, tempo, ch, mix, parts)


# ================================================================ 準決勝
A3 = "Dm | Dm | Bb/D | Dm | Gm/D | Dm | Eb | A7"
B3 = "Dm/F | Gm | A7 | Bb | Gm | Dm/A | Eb/G | A7"
T3 = (
    "A3:1 D4:1.5_ E4:.5 F4:1_ | ~:3 r:1 | F4:1 A4:1_ Bb4:2 | F4:1.5_ E4:.5 D4:2 | G4:1 Bb4:1 D5:2_ | C5:1 A4:1 F4:2 | G4:1.5_ F4:.5 Eb4:2 | E4:3 r:1"
)


@lru_cache(maxsize=1)
def _three():
    return Tempo(104, 128), sum((Changes.parse(c, 4, 32 * i) for i, c in enumerate((A3, A3, B3, A3))), Changes([]))


def r3() -> Song:
    tempo, ch = _three()
    mix, p = Mix(tempo.samples, secs(2.6), room="hall"), _play(tempo, "3")
    N, parts = mix.n, {}
    hn = melody(T3, 32, 0.66, 4) + melody(T3, 96, 0.78, 4)
    parts["horn"] = hn
    mix.add("horn", winds.line("horn", p(hn, "hn", 0.010), N), -20.5, at=-0.08, send=-7)
    hi = [Note(t0, d - 0.05, q, 0.40 + 0.14 * (t0 / 128)) for (t0, d, _), v in zip(ch.items, voicings(ch, 69, 83, 2)) for q in v]
    parts["strings"] = hi
    mix.add("strings", winds.ensemble(p(hi, "st", 0.008, 0.04), N, "cup.st", players=5, attack=0.18, release=0.4, bright=0.3, trem=0.65), -22.0, send=-8)
    # 足もと: 低い弦が、心臓のように2つずつ
    lo = [Note(t0 + k, 0.5, q, v, "'") for t0, _, q, _ in low_line(ch, lo=38, hi=50) for k, v in ((0, 0.76), (0.5, 0.5), (2, 0.66), (2.5, 0.44))]
    parts["cello"] = lo
    mix.add("cello", winds.line("cello", p(lo, "vc", 0.004), N), -21.5, at=0.14, send=-13)
    mix.add("bass", strings.play("bass", p([Note(n.at, 1.2, n.pitch - 12 if n.pitch >= 40 else n.pitch, n.vel) for n in lo if n.at % 2 == 0], "bs"), N), -22.5, send=-18)
    # 高い所で、ぽつり、ぽつり
    vb = [Note(t0 + k, min(1.6, t0 + d - 0.05 - t0 - k), v[j], 0.40) for i, ((t0, d, _), v) in enumerate(zip(ch.items, voicings(ch, 74, 88, 3))) for k, j in (((1, 2), (3.5, 0)) if i % 2 else ((1.5, 1),))]
    parts["vibes"] = vb
    mix.add("vibes", mallets.play("vibes", p(vb, "vb", 0.008), N, center=80), -27.5, at=0.2, send=-5)
    ti = [Note(t0, 1.5, 60, 0.5, k) for i, (t0, _, c) in enumerate(ch.items) if i % 2 == 0 for k in [{2: "d", 9: "a", 7: "g", 10: "bb"}.get(c.root)] if k]
    mix.add("timpani", perc.play("timpani", p(ti, "ti"), N, -0.1), -27.0, send=-9)
    return _song("cup_3", "Dm", 104, tempo, ch, mix, parts, 0.0)


def r3_hot() -> Song:
    tempo, ch = _three()
    mix, p = Mix(tempo.samples, secs(2.6), room="hall"), _play(tempo, "3h")
    N, parts, bars = mix.n, {}, range(32)
    os_ = [Note(t0 + 0.5 * i, 0.4, v[j], 0.62 if i % 4 == 0 else 0.46, "'") for (t0, _, _), v in zip(ch.items, voicings(ch, 57, 72, 3)) for i, j in enumerate((0, 2, 1, 2, 0, 2, 1, 2))]
    parts["ostinato"] = os_
    mix.add("ostinato", winds.ensemble(p(os_, "os", 0.004), N, "cup.os", players=4, attack=0.02, release=0.07, bright=1.0), -20.5, at=0.1, send=-13)
    tb = [Note(t0 + k, 0.6, v[j], 0.7, "'") for (t0, _, _), v in zip(ch.items, voicings(ch, 45, 58, 2)) for k in (0, 1.5) for j in (0,)]
    parts["trombone"] = tb
    mix.add("trombone", winds.line("to_trombone", p(tb, "tb", 0.004), N), -22.5, at=-0.2, send=-10)
    mix.add("timpani", perc.play("timpani", p([Note(t0 + k, 1, 60, v, a) for t0, _, c in ch.items for a in [{2: "d", 9: "a", 7: "g", 10: "bb", 3: "ds"}[c.root]] for k, v in ((0, 0.78), (1.5, 0.56), (3.5, 0.5))], "ti", 0.003), N, -0.1), -21.5, send=-10)
    mix.add("drum", perc.play("drum", p(_beats(bars, 4, [(0, 0.66), (1, 0.4), (1.5, 0.6), (2.5, 0.42), (3, 0.62), (3.5, 0.5)]), "dr", 0.003), N), -23.0, send=-13)
    mix.add("tick", perc.play("wood", p(_beats(bars, 4, [(i / 2, 0.44 if i % 4 == 0 else 0.3, "l" if i % 2 else "") for i in range(8)]), "wd", 0.002), N, 0.32), -32.0, send=-10)
    return _song("cup_3_hot", "Dm", 104, tempo, ch, mix, parts, 0.0)


# ================================================================ 決勝
A4 = "Em | C | G/B | Am | Em/G | C | D | B7"
B4 = "G | D/F# | Em | C | G/B | Am7 | D7sus4 | D7"
C4 = "Em | C | G | D | Am | Em/G | C | B7"
T4 = (
    "B3:.5' E4:.5' F#4:.5' G4:2_ F#4:.5 | E4:1.5 G4:.5 C5:2 | B4:.5' B4:.5' D5:.5' G5:2_ F#5:.5 | E5:1.5_ D5:.5 C5:1 A4:1 |"
    "B4:.5' E5:.5' F#5:.5' G5:2_ F#5:.5 | E5:2 C5:1 E5:1 | D5:1.5_ E5:.5 F#5:1 A5:1 | F#5:3 r:1"
)
U4 = (
    "D4:.5' G4:.5' A4:.5' B4:2.5 | A4:1.5_ B4:.5 D5:2 | G4:.5' B4:.5' D5:.5' E5:2.5 | E5:1_ D5:1 C5:2 |"
    "D5:1.5_ E5:.5 G5:2 | C5:1.5_ D5:.5 E5:1 G5:1 | A5:2 G5:1 E5:1 | F#5:3 r:1"
)


@lru_cache(maxsize=1)
def _four():
    return Tempo(132, 128), sum((Changes.parse(c, 4, 32 * i) for i, c in enumerate((A4, A4, B4, C4))), Changes([]))


def r4() -> Song:
    tempo, ch = _four()
    mix, p = Mix(tempo.samples, secs(2.4), room="hall"), _play(tempo, "4")
    N, parts = mix.n, {}
    # 弦の十六分。はじめから、止まらない
    saw = [Note(t0 + 0.25 * i, 0.22, v[(0, 1, 2, 1)[i % 4]], 0.60 if i % 4 == 0 else 0.42, "'") for (t0, _, _), v in zip(ch.items, voicings(ch, 59, 74, 3)) for i in range(16)]
    parts["strings"] = saw
    mix.add("strings", winds.ensemble(p(saw, "sw", 0.003), N, "cup.sw", players=4, attack=0.015, release=0.05, bright=1.2), -21.0, at=0.16, send=-13)
    hn = melody(T4, 0, 0.60, 4) + melody(U4, 64, 0.70, 4)
    parts["horn"] = hn
    mix.add("horn", winds.line("horn", p(hn, "hn", 0.008), N), -20.5, at=-0.14, send=-9)
    tr = melody(T4, 32, 0.74, 4) + melody(T4, 96, 0.82, 4)
    tr = [n for n in tr if n.at < 96] + [n for n in tr if n.at >= 96 and not 108 <= n.at < 128]
    tr += melody("F#5:1.5_ E5:.5 D5:2 | C5:1.5_ E5:.5 A5:2 | G5:1 E5:1 B4:2 | C5:1 E5:1 G5:1 E5:1 | D#5:1.5 E5:.5 F#5:1 r:1", 108, 0.80, 4)
    parts["trumpet"] = tr
    mix.add("trumpet", winds.line("to_tromba", p(tr, "tr", 0.006), N), -20.5, at=0.08, send=-9)
    lows = low_line(ch, lo=40, hi=52)
    tb = [Note(t0 + k, 0.7, q, v, "'") for t0, _, q, _ in lows for k, v in ((0, 0.74), (1.5, 0.58), (3, 0.6))]
    parts["trombone"] = tb
    mix.add("trombone", winds.line("to_trombone", p(tb, "tb", 0.005), N), -23.0, at=-0.24, send=-11)
    bass = [Note(t0 + k, 0.9, q - 12, v) for t0, _, q, _ in lows for k, v in ((0, 0.76), (1.5, 0.6), (3, 0.6))]
    parts["bass"] = bass
    mix.add("bass", strings.play("bass", p(bass, "bs", 0.004), N), -22.0, send=-18)
    mix.add("timpani", perc.play("timpani", p([Note(t0 + 0.01, 1, 60, 0.58, k) for t0, _, c in ch.items for k in [{4: "e", 0: "c", 7: "g", 2: "d", 9: "a", 11: "bn"}[c.root]]], "ti"), N, -0.1), -26.5, send=-10)
    return _song("cup_4", "Em", 132, tempo, ch, mix, parts, 0.0)


def r4_hot() -> Song:
    tempo, ch = _four()
    mix, p = Mix(tempo.samples, secs(2.4), room="hall"), _play(tempo, "4h")
    N, parts, bars = mix.n, {}, range(32)
    vs = voicings(ch, 64, 79, 3)
    for j in range(3):
        v = [Note(t0 + k, d, x[j], w) for (t0, _, _), x in zip(ch.items, vs) for k, d, w in ((0, 1.4, 0.78), (1.5, 0.5, 0.6), (2, 1.9, 0.72))]
        parts[f"brass{j}"] = v
        mix.add("brass", winds.line("to_tromba" if j == 2 else "horn", p(v, f"b{j}", 0.006), N, f"cup.b{j}"), -25.0, at=(-0.3, 0.3, 0.0)[j], send=-8)
    gl = [Note(t0 + 0.5 * i, 0.4, x[j] + 12, 0.40) for (t0, _, _), x in zip(ch.items, vs) for i, j in enumerate((0, 1, 2, 1, 0, 1, 2, 1))]
    parts["glock"] = gl
    mix.add("glock", mallets.play("glock", p(gl, "gl", 0.004), N, center=84), -30.0, at=0.3, send=-9)
    sn = [(0, 0.7), (0.5, 0.38), (0.75, 0.42), (1, 0.66), (1.5, 0.38), (1.75, 0.42), (2, 0.7), (2.5, 0.38), (2.75, 0.44), (3, 0.7), (3.25, 0.44), (3.5, 0.5), (3.75, 0.54)]
    mix.add("snare", perc.play("to_snare", p(_beats(bars, 4, sn), "sn", 0.003), N, 0.1), -24.5, send=-13)
    mix.add("drum", perc.play("drum", p(_beats(bars, 4, [(0, 0.86), (1.5, 0.7), (2, 0.5), (3, 0.76), (3.5, 0.56)]), "dr", 0.003), N), -20.5, send=-15)
    mix.add("clap", perc.play("clap", p(_beats(bars, 4, [(1, 0.6), (3, 0.66)]), "cp"), N, -0.16), -28.5, send=-10)
    return _song("cup_4_hot", "Em", 132, tempo, ch, mix, parts, 0.0)


# ================================================================ 観客の音


def _voices(tag, count, n, dur, vowels, contour, spread, pitch=(1.3, 1.7), attack=0.06, breath=0.35):
    out = np.zeros((n, 2))
    for i in range(count):
        q = rng(tag, i)
        pt, s = person(q)
        d = dur * q.uniform(0.8, 1.15)
        x = shout(d, q, pt * q.uniform(*pitch), q.choice(list(vowels)), s, contour=contour, attack=attack, release=d * 0.5, breath=breath)
        place(out, pan(x / (rms(x) + 1e-9), q.uniform(-0.95, 0.95)) * q.uniform(0.4, 0.9), secs(q.uniform(0, spread)))
    return out


@sfx("cup_clap", -24, count=3, stereo=True, kbps=64)
def cup_clap(k):
    """みんなで、そろって1つ。蹴る音のじゃまをしないように、やわらかく"""
    n = secs(0.5)
    out = np.zeros((n, 2))
    for i in range(18):
        q = rng("cup.clap", k, i)
        place(out, pan(perc.clap(q.uniform(0.5, 0.9), q, people=2), q.uniform(-0.95, 0.95)), secs(0.004 + abs(q.normal(0, 0.013))))
    return _far(air(out, -9, "courtyard", 0.3), 4200)


@sfx("cup_wave", -17, stereo=True, kbps=88)
def cup_wave(k):
    """波のような歓声。左から右へ、ゆっくり通りすぎる"""
    n = secs(4.2)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for i in range(34):
        q = rng("cup.wave", i)
        pt, s = person(q)
        at = 0.2 + 2.4 * i / 34
        x = shout(1.3, q, pt * q.uniform(1.3, 1.6), q.choice(["O", "A", "e"]), s, contour=((0, -4), (0.4, 2), (1, -4)), attack=0.3, release=0.7, breath=0.4)
        place(out, pan(x / (rms(x) + 1e-9), float(np.clip(-0.95 + 1.9 * i / 34, -1, 1))) * q.uniform(0.4, 0.8), secs(at))
    e = smoothstep(t / 1.4) * smoothstep((4.0 - t) / 2.2)
    roar = np.column_stack([colored(n, rng("cup.wr", c), -3.5, 280, 3400) for c in range(2)])
    return _far(air(out * 0.35 + 1.1 * eq(roar, ("pk", 800, 4, 0.8)) * e[:, None], -7, "courtyard", 0.4), 5200)


@sfx("cup_gasp", -24, stereo=True, kbps=72)
def cup_gasp(k):
    """息をのむ。声にならない「はっ」"""
    n = secs(1.3)
    out = np.zeros((n, 2))
    for i in range(16):
        q = rng("cup.gasp", i)
        d = q.uniform(0.35, 0.6)
        m = secs(d)
        u = np.arange(m) / m
        x = eq(colored(m, q, -1.5, 500, 5200), ("pk", 1300 * q.uniform(0.85, 1.2), 6, 1.2)) * smoothstep(u / 0.75) * smoothstep((1 - u) / 0.14)
        place(out, pan(x / (rms(x) + 1e-9), q.uniform(-0.95, 0.95)) * q.uniform(0.4, 0.9), secs(q.uniform(0, 0.18)))
    return _far(air(out, -8, "courtyard", 0.4), 4600)


@sfx("cup_bells", -16, stereo=True, kbps=96)
def cup_bells(k):
    """100回の鐘。3つの塔が、いっせいに"""
    n = secs(6.0)
    out = np.zeros((n, 2))
    for i, (at, note, v, side) in enumerate(((0, "G4", 0.9, -0.5), (0.46, "C5", 0.9, 0.4), (0.92, "E5", 0.85, 0.0), (1.38, "G4", 0.8, -0.5), (1.84, "C5", 0.8, 0.4), (2.3, "G5", 0.85, 0.1), (2.76, "C5", 0.7, 0.4), (3.22, "G4", 0.66, -0.5))):
        place(out, pan(mallets.bell(midi(note), 3.0, v, rng("cup.bell", i), minor=False), side), secs(at))
    crowd = _voices("cup.100", 30, n, 2.6, "AaOe", ((0, -4), (0.2, 2), (0.6, 1), (1, -4)), 0.25)
    return _far(air(out / (np.abs(out).max() + 1e-9) * 1.0 + crowd * 0.075, -7, "courtyard", 0.5), 7000)
