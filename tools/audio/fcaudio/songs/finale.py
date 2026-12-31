"""城の上の、さいごの一局。時計と風だけの所へ、3段で重なっていく。

3つは同じ長さ・同じ小節・同じ和音で、いっしょに鳴らし始める。大きさは、ゲームの側で決める（audio.ts の stems）。

  low    定跡をはなれた手で。ひとすじの低い弦と、間のあいた心音。半音だけ上をのぞいて、もどる
  mid    形勢が動くと。はじく弦の脈（3+3+2）と、ふるえる中の弦。兄の節の頭（Do Si）が、答えのないまま、くり返す
  theme  終わり近くで。旅の8段が、はじめて表に出る。1小節に1段ずつ、Do から高い Do まで。
         登りきったあとは、兄（チェロ）が、同じ段を下りながら答える

和音はイ短調。旅の主題は長調の8段だが、音はそのままで、下の和音だけが暗い。
"""

from __future__ import annotations

from .. import mallets, perc, strings, winds
from ..core import secs
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, midi, perform
from . import Song

BPM = 76
END = 64
CHORDS = "Am | G/B | Am/C | Dm | Em/G | F | E7/G# | Am | F | Dm7/F | Am/E | E7 | F | Dm7/F | E7sus4 | E7"
BUS = (("hp", 36, 0.7), ("pk", 300, -1.5, 0.8), ("pk", 2400, 2.0, 0.6), ("hs", 4000, 2.0, 0.6))

UP = """
C5:1.5_ B4:.5_ C5:2 | D5:1.5_ C5:.5_ D5:2 | E5:1.5_ D5:.5_ E5:2 | F5:1.5_ E5:.5_ F5:2 |
G5:1.5_ F5:.5_ G5:2 | A5:1.5_ G5:.5_ A5:2 | B5:1.5_ A5:.5_ B5:2 | C6:4
"""
DOWN = """
C4:1.5_ B3:.5_ A3:2 | A3:1.5_ G3:.5_ F3:2 | E3:1.5_ A3:.5_ C4:2 | B3:3_ G#3:1 |
A3:1.5_ C4:.5_ F4:2 | F4:1.5_ E4:.5_ D4:2 | E4:2_ D4:1_ B3:1 | G#3:3 r:1
"""


def _start():
    tempo = Tempo(BPM, END)
    return tempo, Changes.parse(CHORDS, 4), Mix(tempo.samples, secs(2.6)), {}


def low() -> Song:
    tempo, ch, mix, parts = _start()
    N = mix.n
    lo = melody("A2:4 | B2:4 | C3:4 | D3:4 | G2:4 | F2:4 | G#2:4 | A2:4 | F2:4 | F2:4 | E2:4 | E2:4 | F2:4 | F2:4 | E2:4 | E2:4", 0, 0.52, 4)
    parts["celli"] = lo
    mix.add("celli", winds.ensemble(perform(lo, tempo, "fl.lo", 0.012, 0.04), N, "fl.lo", players=5, attack=0.45, release=0.6, bright=-1.0, width=0.4, low=True), -22.0, send=-12)
    # 1本だけのチェロが、半音上をのぞいて、もどる
    vc = melody("r:4 | r:4 | E3:3_ F3:1_ | E3:3 r:1 | r:4 | A3:3_ C4:1_ | B3:3_ G#3:1_ | A3:3 r:1 | r:4 | A3:3_ Bb3:1_ | A3:3 r:1 | G#3:3 r:1 | r:4 | F3:3_ A3:1_ | A3:4_ | G#3:3 r:1", 0, 0.50, 4)
    parts["cello"] = vc
    mix.add("cello", winds.line("cello", perform(vc, tempo, "fl.vc", 0.012, 0.04), N), -23.5, at=-0.2, send=-8)
    # 心音は、2小節に一度だけ
    hb = [Note(8 * i + o, 1, 60, v, "c") for i in range(8) for o, v in ((0, 0.46), (0.75, 0.30))]
    mix.add("heart", perc.play("timpani", perform(hb, tempo, "fl.hb", 0.003, 0.04), N, -0.05), -28.0, send=-13)
    return Song("finale_low", "Am", BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=1.2)


def mid() -> Song:
    tempo, ch, mix, parts = _start()
    N = mix.n
    cells = ("A2 E3 C4", "B2 G3 D4", "C3 E3 A3", "D3 A3 F4", "G2 E3 B3", "F2 C3 A3", "G#2 E3 B3", "A2 E3 C4", "F2 C3 A3", "F2 D3 A3", "E2 C3 A3", "E2 B2 G#3", "F2 C3 A3", "F2 D3 A3", "E2 A2 D3", "E2 B2 G#3")
    pz = []
    for b, text in enumerate(cells):
        ps = [midi(q) for q in text.split()]
        for i, k in enumerate((0, 1, 2, 0, 1, 2, 0, 1)):
            pz.append(Note(4 * b + 0.5 * i, 0.5, ps[k], (0.62 if i in (0, 3, 6) else 0.42) + 0.006 * b))
    parts["pizz"] = pz
    mix.add("pizz", strings.play("pizz", perform(pz, tempo, "fm.pz", 0.004, 0.05), N), -21.0, at=-0.25, send=-13)
    va = []
    for text in (
        "E4:4 | D4:4 | E4:4 | F4:4 | E4:4 | C4:4 | D4:4 | C4:4 | C4:4 | D4:4 | C4:4 | B3:4 | C4:4 | D4:4 | D4:4 | D4:4",
        "C4:4 | B3:4 | C4:4 | D4:4 | B3:4 | A3:4 | B3:4 | A3:4 | A3:4 | A3:4 | A3:4 | G#3:4 | A3:4 | A3:4 | A3:4 | G#3:4",
    ):
        va += melody(text, 0, 0.46, 4)
    parts["violas"] = va
    mix.add("violas", winds.ensemble(perform(va, tempo, "fm.va", 0.010, 0.04), N, "fm.va", players=4, attack=0.25, release=0.4, bright=-1.0, trem=0.5), -25.0, at=0.15, send=-10)
    # 兄の節の頭だけ。2つの音で止まり、答えは無い
    cl = melody("r:4 | r:2 C5:1.5_ B4:.5_ | A4:3 r:1 | r:4 | r:4 | r:2 C5:1.5_ A4:.5_ | B4:3 r:1 | r:4 | r:4 | r:2 D5:1.5_ C5:.5_ | A4:3 r:1 | r:4 | r:4 | r:2 D5:1.5_ C5:.5_ | A4:2_ B4:2 | r:4", 0, 0.56, 4)
    parts["clarinet"] = cl
    mix.add("clarinet", winds.line("clarinet", perform(cl, tempo, "fm.cl", 0.008, 0.04), N), -23.0, at=-0.12, send=-9)
    # 時計は入れない。ゲームの側で、手番の間ずっと鳴っている
    return Song("finale_mid", "Am", BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=1.2)


def theme() -> Song:
    tempo, ch, mix, parts = _start()
    N = mix.n
    up = melody(UP, 0, 0.66, 4)
    for n in up:
        n.vel *= 0.90 + 0.16 * n.at / 32
    parts["mandolin"] = up
    mix.add("mandolin", strings.play("mandolin", perform(up, tempo, "ft.md", 0.007, 0.05), N), -21.0, at=0.2, send=-10)
    hn = [n.moved(semis=-12) for n in up]
    parts["horn"] = hn
    mix.add("horn", winds.line("horn", perform(hn, tempo, "ft.hn", 0.010, 0.03), N), -21.0, at=-0.12, send=-8)
    dn = melody(DOWN, 32, 0.66, 4)
    parts["cello"] = dn
    ev = perform(dn, tempo, "ft.vc", 0.010, 0.04)
    mix.add("cello", sum(winds.line("cello", ev, N, seed=s) for s in (1, 2, 3)), -20.0, at=-0.18, send=-10)
    hi = melody("r:4 | r:4 | r:4 | A4:4 | B4:4 | C5:4 | E5:4 | E5:4 | C5:4 | D5:4 | E5:4 | E5:4 | F5:4 | F5:4 | E5:4 | E5:3 r:1", 0, 0.50, 4)
    parts["strings_high"] = hi
    mix.add("strings_high", winds.ensemble(perform(hi, tempo, "ft.hi", 0.012, 0.03), N, "ft.hi", players=5, attack=0.4, release=0.6, bright=-2.0), -25.0, at=0.1, send=-7)
    dr = [Note(4 * b + o, 1, 60, v, "c") for b in range(16) for o, v in ((0, 0.62), (1.5, 0.40), (3, 0.48))]
    mix.add("timpani", perc.play("timpani", perform(dr, tempo, "ft.dr", 0.003, 0.05), N, -0.05), -26.0, send=-12)
    gl = [Note(28, 4, midi("E6"), 0.36), Note(29, 3, midi("C7"), 0.26)]
    parts["glock"] = gl
    mix.add("glock", mallets.play("glock", perform(gl, tempo, "ft.gl", 0.006, 0.04), N, center=78), -34.0, at=0.3, send=-5)
    return Song("finale_theme", "Am", BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=1.2)
