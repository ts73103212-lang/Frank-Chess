"""城の前庭と、屋上への道。

主題の足どりを長い音に引きのばし、ホルンに歌わせる。門の肉球が5つなので、登るのも5段（Do Re Mi Fa Sol）まで。
残りの3段は、屋上の一局 terrace で登りきる。

  序 2小節: 石の壁。3度のない開いた和音と、遠い鐘
  A 8小節: 低い La を動かさずに、ホルンが大きく2段。伴奏は3度を鳴らさず、明るさはホルンだけが運ぶ。マンドリン（フランク）は、自分の登れる2段だけを小さくまねる。
           続く3段は1小節ずつ。低音も壁を離れて歩きだす
  B 6小節: 光が差す。クラリネットが兄の節をひとふし、チェロが5度下でこだまを返す（兄は上で待っている）
  A' 8小節: ハ長調で5段。高い弦は逆に上から下りてきて、Sol で出会う。最後は Si で止まり、頭の和音に溶ける
"""

from __future__ import annotations

import numpy as np

from .. import mallets, perc, strings, winds
from ..arrange import arpeggio, let_ring, roll, voicings
from ..core import eq, pan, place, rng, secs, smoothstep
from ..mixer import Mix
from ..motifs import RANKS
from ..room import reverb
from ..score import Changes, Note, Tempo, melody, midi, perform
from . import Song

BAR = 4
BARS = 24
BPM = 80
I, A, B, A2, END = 0, 8, 40, 64, 96

CHORDS = (
    "Asus2 | Asus2 |"
    "Am | F/A | G/A | Dm/A | C | Dm7 | C/E | Gsus4:2 G:2 |"
    "Fmaj7 | C/E | Dm7 | Am7 | Fmaj7 | G7 |"
    "C | G/B | Am7 | F | C | Fmaj7 | Dm7 | Em7"
)

# 1段に2小節かけて2段。そのあと1小節ずつ3段
HORN_A = """
C4:3_ B3:1_ | C4:3 r:1 | D4:3_ C4:1_ | D4:3 r:1 |
E4:1.5_ D4:.5_ E4:2_ | F4:1.5_ E4:.5_ F4:2_ | G4:3_ E4:1_ | D4:3.5 r:.5
"""
HORN_1 = """
C4:1.5_ B3:.5_ C4:2 | D4:1.5_ C4:.5_ D4:2 | E4:1.5_ D4:.5_ E4:2 | F4:1.5_ E4:.5_ F4:2_ |
G4:4 | E4:2_ C4:2_ | D4:3_ C4:1_ | B3:3.5 r:.5
"""
# 管の自然な並び（6度・5度・3度）で寄りそう、2番ホルン
HORN_2 = "E3:4_ | G3:4_ | C4:4_ | C4:4_ | E4:4 | A3:4_ | F3:4_ | G3:3.5 r:.5"
# 上から下りてくる弦
DESCANT = "E5:4 | D5:4 | C5:4 | A4:2 C5:2 | G4:1 C5:1 E5:2 | C5:2 A4:2 | A4:4 | G4:4"


def build() -> Song:
    tempo = Tempo([(0, 79), (8, 80), (36, 80), (40, 77), (44, 80), (60, 80), (64, 77), (66, 81), (80, 80), (90, 79), (96, 76)], BAR * BARS)
    ch = Changes.parse(CHORDS, BAR)
    mix = Mix(tempo.samples, secs(2.9), room="hall")
    N = mix.n
    parts = {}

    # ---------------------------------------------------- ホルン
    h1 = melody(HORN_A, A, 0.62, BAR) + melody(HORN_1, A2, 0.68, BAR)
    h2 = melody(HORN_2, A2, 0.60, BAR)
    for n in h1 + h2:  # 着いた Sol をいちばん豊かに、そのあとは引く
        n.vel *= 1.0 + 0.03 * float(smoothstep((n.at - A2) / 16)) - 0.20 * float(smoothstep((n.at - A2 - 18) / 12))
    parts["horn"] = h1
    parts["horn_2"] = h2
    ev = perform(h1, tempo, "c.h1", 0.010, 0.03)
    # 旋律は2人で吹いて、少し太く
    x = winds.line("horn", ev, N, seed=1) + 0.7 * winds.line("horn", ev, N, seed=2)
    mix.add("horn", x, -20.5, at=0.10, send=-7, bands=[("pk", 950, 3.0, 0.6)])
    mix.add("horn_2", winds.line("horn", perform(h2, tempo, "c.h2", 0.012, 0.03), N, seed=3), -25.5, at=0.26, send=-6)

    # ---------------------------------------------------- 兄の節（遠く）と、チェロのこだま
    cl = melody("C5:1.5_ B4:.5_ A4:2_ | G4:3_ E4:1", B, 0.56, BAR)
    parts["clarinet"] = cl
    mix.add("clarinet", winds.line("clarinet", perform(cl, tempo, "c.cl", 0.010, 0.04), N), -24.5, at=-0.24, send=-4)
    vc = melody("F4:1.5_ E4:.5_ D4:2_ | C4:3_ A3:1 | A3:2_ C4:2_ | B3:2_ D4:2", B + 8, 0.60, BAR)
    parts["cello"] = vc
    ev = perform(vc, tempo, "c.vc", 0.012, 0.04)
    mix.add("cello", sum(winds.line("cello", ev, N, seed=s) for s in (1, 2, 3)), -21.5, at=0.16, send=-9)

    # ---------------------------------------------------- 弦の中の声
    va = [Note(I, 8, midi("A3"), 0.44), Note(I, 8, midi("E3"), 0.44)]
    va += melody("A3:4 | A3:4 | D4:4 | A3:4 | C4:4 | C4:4 | C4:4 | C4:2 B3:2", A, 0.46, BAR)
    va += melody("E3:4 | F3:4 | G3:4 | F3:4 | G3:4 | A3:4 | G3:4 | G3:4", A, 0.46, BAR)
    va += melody("C4:4 | C4:4 | A3:4 | G3:4 | E4:4 | F4:4", B, 0.36, BAR) + melody("A3:4 | G3:4 | F3:4 | E3:4 | A3:4 | G3:4", B, 0.36, BAR)
    full = Changes([x for x in ch.items if x[0] >= A2])
    for i, ((t0, d, _), vv) in enumerate(zip(full.items, voicings(full, 55, 69, 3))):
        va += [Note(t0, d, p, 0.40 + 0.03 * min(i, 4) - 0.04 * max(0, i - 4)) for p in vv]
    parts["violas"] = va
    x = winds.ensemble(perform(va, tempo, "c.va", 0.012, 0.04), N, "c.va", players=4, attack=0.55, release=0.7, bright=-2.0)
    mix.add("violas", x, -28.0, send=-8)

    # 高い弦: 朝もやのように動かない Mi。A' では上から下りて、ホルンと Sol で出会う
    haze = [Note(A, 16, midi("E5"), 0.30), Note(A + 16, 8, midi("E5"), 0.26)]
    x = winds.ensemble(perform(haze, tempo, "c.hz", 0.01, 0.02), N, "c.hz", players=4, attack=1.6, release=1.6, bright=-5.0)
    mix.add("haze", x, -36.0, send=-4)
    desc = melody("C5:2_ A4:2_ | D5:4_", B + 16, 0.44, BAR) + melody(DESCANT, A2, 0.50, BAR)
    for n in desc:
        n.vel *= 1.0 - 0.22 * float(smoothstep((n.at - A2 - 18) / 12))
    parts["strings_high"] = haze + desc
    x = winds.ensemble(perform(desc, tempo, "c.ds", 0.012, 0.03), N, "c.ds", players=6, attack=0.32, release=0.45, bright=-2.0)
    mix.add("strings_high", x, -27.0, at=-0.12, send=-7)

    # ---------------------------------------------------- 低い弦。A の前半は La のまま動かない
    lo = [Note(I, 24, midi("A2"), 0.52)] + melody("C3:4 | D3:4 | E3:4 | G2:4", A + 16, 0.54, BAR)
    lo += melody("F2:4 | E2:4 | D3:4 | A2:4 | F2:4 | G2:4", B, 0.46, BAR)
    lo += melody("C3:4 | B2:4 | A2:4 | F2:3 G2:1 | C3:4 | F2:4 | D3:4 | E2:4", A2, 0.56, BAR)
    parts["celli"] = lo
    x = winds.ensemble(perform(lo, tempo, "c.lo", 0.012, 0.04), N, "c.lo", players=5, attack=0.24, release=0.42, bright=-0.5, width=0.35, low=True)
    mix.add("celli", x, -27.5, send=-14)

    # 足どり: はじくバス。A は1小節に2歩、A' は4歩
    bs = melody("A1:1 r:1 E2:1 r:1 | A1:1 r:1 E2:1 r:1", I, 0.50, BAR)
    bs += melody(
        "A1:1 r:1 E2:1 r:1 | A1:1 r:1 F2:1 r:1 | A1:1 r:1 G2:1 r:1 | A1:1 r:1 D2:1 B1:1 |"
        "C2:1 r:1 G2:1 r:1 | D2:1 r:1 A2:1 r:1 | E2:1 r:1 G2:1 r:1 | G2:1 r:1 D2:1 r:1", A, 0.56, BAR)  # fmt: skip
    bs += melody("F2:2 r:2 | E2:2 r:2 | D2:2 r:2 | A1:2 r:2 | F2:1 r:1 A2:1 r:1 | G2:1 r:1 D2:1 B1:1", B, 0.50, BAR)
    bs += melody(
        "C2:1 G2:1 C3:1 G2:1 | B1:1 D2:1 G2:1 D2:1 | A1:1 E2:1 A2:1 E2:1 | F2:1 C2:1 F2:1 G2:1 |"
        "C2:1 G2:1 C3:1 G2:1 | F2:1 r:1 A2:1 r:1 | D2:1 r:1 A2:1 r:1 | E2:1 r:1 B1:1 r:1", A2, 0.62, BAR)  # fmt: skip
    parts["bass"] = bs
    x = strings.play("bass", perform(bs, tempo, "c.bs", 0.006, 0.05, lean=0.003), N)
    mix.add("bass", x, -26.0, send=-18, bands=[("ls", 90, -2.0, 0.7), ("pk", 170, 1.0, 0.9), ("pk", 430, 4.0, 0.7)])

    # ---------------------------------------------------- ハープ
    up = "0 1 2 3 4 3 2 1"
    hp = arpeggio(0, "A2 E3 B3 E4 A4", up, 0.50) + arpeggio(4, "A2 E3 A3 B3 E4 B4", "0 1 2 3 4 5 4 3", 0.52)
    for i, v in enumerate(("A2 E3 A3 E4 A4", "A2 F3 A3 C4 F4", "A2 D3 G3 D4 G4", "A2 F3 A3 D4 F4", "C3 G3 C4 E4 G4", "D3 A3 C4 F4 A4", "E3 G3 C4 G4 C5")):
        hp += arpeggio(A + 4 * i, v, up, 0.50 + 0.01 * i)
    hp += arpeggio(A + 28, "G2 D3 G3 C4", "0 1 2 3", 0.50) + arpeggio(A + 30, "G3 B3 D4 G4", "0 1 2 3", 0.50)
    for i, v in enumerate(("F2 C3 A3 E4", "E2 C3 G3 C4", "D3 A3 C4 F4", "A2 G3 C4 E4", "F2 C3 A3 C4 E4", "G2 D3 G3 B3 F4")):
        hp += roll(B + 4 * i, v, 0.48 if i < 2 else 0.42)
    wide = ("C3 G3 C4 E4 G4 C5", "B2 G3 B3 D4 G4 B4", "A2 G3 C4 E4 G4 C5", "F2 C3 A3 C4 F4 A4", "C3 G3 C4 E4 G4 C5", "F2 C3 A3 C4 E4 A4", "D3 A3 C4 F4 A4 C5", "E3 B3 D4 G4 B4 D5")
    for i, v in enumerate(wide):
        hp += arpeggio(A2 + 4 * i, v, "0 1 2 3 4 5 4 3", 0.56 if i < 5 else 0.53 - 0.03 * (i - 5))
    hp = let_ring(hp, ch)
    # A' の手前で、Do から Do までを一息に駆け上がる
    hp += [Note(A2 - 2 + 0.25 * j, 0.55, midi(f"{q}{4 + (j == 7)}"), 0.38 + 0.02 * j) for j, q in enumerate(RANKS)]
    for x in hp:
        x.extra["near"] = 0.25
    parts["harp"] = hp
    mix.add("harp", strings.play("harp", perform(hp, tempo, "c.hp", 0.006, 0.07), N), -22.5, at=-0.20, send=-10)

    # ---------------------------------------------------- マンドリン（フランク）
    md = melody("r:1.5 C5:.5 B4:.5 C5:1.5 | r:4 | r:1.5 D5:.5 C5:.5 D5:1.5", A + 4, 0.58, BAR)
    parts["mandolin"] = md
    mix.add("mandolin", strings.play("mandolin", perform(md, tempo, "c.ma", 0.008, 0.05), N), -27.0, at=0.32, send=-7)
    fl = []
    for i, v in enumerate(("A4 C5 E5", "G4 C5 E5", "A4 D5 F5", "G4 C5 E5", "A4 C5 E5")):
        ps = [midi(p) for p in v.split()]
        fl += [Note(B + 4 * i + 0.5 * j, 0.5, ps[k], 0.46 * (1.0 if j in (0, 3, 6) else 0.80)) for j, k in enumerate((0, 1, 2, 1, 0, 1, 2, 1)) if j > (3 if i in (0, 2) else 0)]
    fl += melody("r:.5 G4:.5 B4:.5 D5:.5 r:2", B + 20, 0.44, BAR)
    parts["mandolin_fill"] = fl
    mix.add("mandolin_fill", strings.play("mandolin", perform(fl, tempo, "c.md", 0.007, 0.08), N), -26.5, at=0.34, send=-9)
    # A': 高い弦の下り道を、トレモロでそっとなぞる
    sg = melody("E5:4 | D5:4 | C5:4 | A4:2 C5:2 | r:2 E5:2 | C5:2 A4:2", A2, 0.56, BAR)
    parts["mandolin_trem"] = sg
    r = rng("c.trem")
    ev = perform(sg, tempo, "c.sg", 0.008, 0.04)
    for e in ev:
        e.dur *= 0.94
        e.extra["strokes"] = strings.tremolo_strokes(e.dur, e.vel, r, rate=12.2, swell=0.18, first=0.85)
    mix.add("mandolin_trem", strings.play("mandolin", ev, N), -28.0, at=0.38, send=-9)

    # ---------------------------------------------------- 遠い鐘、太鼓、光のつぶ
    y = np.zeros((N, 2))
    place(y, pan(eq(mallets.bell(midi("A3"), 6.5, 0.8, rng("c.bell")), ("lp", 2200), ("hs", 1100, -5)), -0.45), secs(0.02))
    mix.add("bell", 0.5 * y + 0.9 * reverb(y, "far"), -38.0, send=-10)
    hits = ((A, 0.42, "a"), (A2 - 1, 0.34, "g"), (A2 - 0.5, 0.42, "g"), (A2, 0.70, "c"), (A2 + 8, 0.56, "a"), (A2 + 12, 0.54, "f"), (A2 + 15, 0.46, "g"), (A2 + 16, 0.76, "c"))
    dr = [Note(t, 1, 60, v, a) for t, v, a in hits]
    mix.add("timpani", perc.play("timpani", perform(dr, tempo, "c.dr", 0.004, 0.04), N, 0.05), -31.0, send=-10)
    gl = [Note(A2, 3, midi("C6"), 0.44), Note(A2 + 16, 4, midi("G5"), 0.46), Note(A2 + 16.5, 3.5, midi("C6"), 0.40), Note(A2 + 17, 3, midi("E6"), 0.34)]
    parts["glock"] = gl
    mix.add("glock", mallets.play("glock", perform(gl, tempo, "c.gl", 0.006, 0.04), N, center=78), -35.0, at=0.2, send=-5)

    return Song("castle", "C", BPM, tempo, mix, ch, parts, bus_bands=(("hp", 36, 0.7), ("pk", 300, -1.5, 0.8), ("pk", 2400, 2.5, 0.6), ("hs", 3000, 4.0, 0.6)), room_gain=-1.0)
