"""城の屋上、夕焼けの一局。相手は兄のダニエレ。

兄の節もフランクの節も、同じ2つの音（Do Si）から始まる。兄はそのまま下りていき、フランクは Do に戻って登りはじめる。

  序 4小節:   はじく弦の脈（3+3+2）。低い Re の上に、5度を積んだ広い空
  B 8小節:    兄の節。クラリネットが落ち着いた歩幅で下り、低音が La Sol Fa Mi と下りる間に、もう一度 La まで上がって待つ
  F 8小節:    フランクの答え。マンドリンが4段まで登り、低音は3度下を一緒に登る。続きは同じ低音の上で弱気になり、階段の下まで戻る
  D 8小節:    対局の芯。ふたりは同じ高さの Do Si を同時に踏み、そこから上と下へ分かれる。
              フランク（マンドリンとギター）は F と同じ低音から登り直し、引き返した4段目を越えて、8段を登りきる。
              兄（チェロ）は5・6段目だけ肩を並べて歩き、7段目で鏡のように向かい合い、1オクターブ下の Do まで下りる
  G 4小節:    フランクの着いた Do から、兄がそのまま節を受けとる。遠くのホルンが Do Si とだけ言って、答えは次の周に残す

考える時間の曲なので、強い音は置かない。区切りごとに脈を受け持つ楽器を替える（ピチカート → ギター → ピチカートとハープ → ひと休み）。
"""

from __future__ import annotations

from .. import mallets, perc, strings, winds
from ..arrange import arpeggio, let_ring, pick, roll
from ..core import rng, secs, smoothstep
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, midi, perform
from . import Song

BAR = 4
BARS = 32
BPM = 80
P, B, F, D, G = 0, 16, 48, 80, 112

CHORDS = (
    "Dm9 | G/D | Dm9 | G/D |"
    "Dm7 | C/D | Dm7 | Am/D | Dm/A | C/G | F | E7sus4 |"
    "Am7 | G/B | C | Dm7 | Am7 | G/B | Dm7 | Em7/G |"
    "Am | G/B | Am/C | Dm7 | C | Fmaj7 | E7 | F/A |"
    "Em7/G | F | C/E:3 Em7:1 | A7sus4"
)

BROTHER = """
C5:2_ B4:1_ A4:1_ | G4:3_ E4:1 | A4:2_ G4:1_ F4:1_ | E4:3_ C4:1 |
D4:1_ E4:1_ F4:2_ | E4:1_ F4:1_ G4:2_ | A4:3_ G4:1_ | A4:3 r:1
"""
FRANK = """
C5:1.5_ B4:.5_ C5:2 | D5:3 G4:1 | E5:1.5_ D5:.5_ E5:2 | F5:3 C5:1 |
E5:1.5_ D5:.5_ C5:2 | D5:1.5_ C5:.5_ B4:2 | C5:1.5_ B4:.5_ A4:2 | B4:1 G4:1 E4:1 D4:1
"""
CLIMB = """
C4:1.5_ B3:.5_ C4:2 | D4:1.5_ C4:.5_ D4:2 | E4:1.5_ D4:.5_ E4:2 | F4:1.5_ E4:.5_ F4:2 |
G4:1.5_ F4:.5_ G4:2 | A4:1.5_ G4:.5_ A4:2 | B4:1.5_ A4:.5_ B4:2 | C5:4
"""
DESCENT = """
C4:1.5_ B3:.5_ A3:2_ | G3:3_ E3:1 | A3:2_ G3:1_ F3:1_ | D3:2_ A3:2 |
E3:1.5_ D3:.5_ E3:2 | F3:1.5_ E3:.5_ D3:2 | D3:1.5_ E3:.5_ D3:2_ | C3:4
"""


def _pulse(at, notes, vel, last="01", rest=()):
    """8分音符の脈。3+3+2 の頭（低い音）だけ、ほんの少し前へ出す。last は最後の2つの音の番号。"""
    ps = [midi(p) for p in notes.split()]
    order = [0, 1, 2, 0, 1, 2, int(last[0]), int(last[1])]
    return [Note(at + 0.5 * i, 0.5, ps[k], vel * (1.0 if i in (0, 3, 6) else 0.74)) for i, k in enumerate(order) if i not in rest]


def build() -> Song:
    tempo = Tempo([(0, 80), (76, 80), (80, 78), (84, 81), (104, 81), (108, 77), (112, 79), (120, 78), (128, 77)], BAR * BARS)
    ch = Changes.parse(CHORDS, BAR)
    mix = Mix(tempo.samples, secs(2.7))
    N = mix.n
    parts = {}

    # ---------------------------------------------------- 兄
    cl = melody(BROTHER, B, 0.60, BAR) + melody("r:2 C5:2_ | B4:2_ A4:1_ G4:1_ | A4:3_ G4:1_ | E4:4", D + 28, 0.54, BAR)
    for n in cl:  # 出だしはそっと。最後の La へ向けて少しだけ前へ
        n.vel *= 0.86 + 0.14 * float(smoothstep((n.at - B) / 20))
    parts["clarinet"] = cl
    mix.add("clarinet", winds.line("clarinet", perform(cl, tempo, "t.cl", 0.010, 0.04), N), -22.5, at=-0.14, send=-9)
    vc = melody(DESCENT, D, 0.62, BAR)
    parts["cello"] = vc
    ev = perform(vc, tempo, "t.vc", 0.010, 0.04)
    mix.add("cello", sum(winds.line("cello", ev, N, seed=s) for s in (1, 2, 3)), -22.0, at=-0.18, send=-12)

    # ---------------------------------------------------- フランク
    up = melody(CLIMB, D, 0.62, BAR)
    for n in up:
        n.vel *= 1.0 + 0.10 * float(smoothstep((n.at - D) / 26))
    parts["mandolin"] = melody(FRANK, F, 0.62, BAR) + up
    ev = perform(parts["mandolin"], tempo, "t.md", 0.008, 0.05)
    r = rng("t.trem")
    for e, n in zip(ev, sorted(parts["mandolin"], key=lambda n: (n.at, n.pitch))):
        if n.at >= D + 16 and n.dur >= 2:  # 後半の長い音は、トレモロで支える
            e.dur *= 0.95
            e.extra["strokes"] = strings.tremolo_strokes(e.dur, e.vel * 0.92, r, rate=11.6, swell=0.10, first=1.0)
    mix.add("mandolin", strings.play("mandolin", ev, N), -21.0, at=0.22, send=-11)
    # 階段の下から登り直すとき、ギターが同じ高さで寄りそう
    gm = [n.moved() for n in parts["mandolin"] if n.at >= D - 4]
    parts["guitar_melody"] = gm
    ev = perform(gm, tempo, "t.gm", 0.008, 0.05)
    for e in ev:
        e.extra.update(soft=0.3, vib=7)
    mix.add("guitar_melody", strings.play("guitar", ev, N), -22.0, at=0.12, send=-12)

    # ---------------------------------------------------- 脈
    pz = []
    for i, v in enumerate(("D3 A3 E4", "D3 G3 D4", "D3 A3 E4", "D3 G3 D4")):
        pz += _pulse(P + 4 * i, v, 0.48 + 0.01 * i, rest=() if i % 2 else (7,))
    for i, v in enumerate(("D3 A3 F4", "D3 G3 E4", "D3 A3 F4", "D3 A3 E4", "A2 F3 D4", "G2 E3 C4", "F2 C3 A3", "E2 D3 A3")):
        pz += _pulse(B + 4 * i, v, 0.46, last="01" if i < 7 else "12", rest=(7,) if i in (1, 3) else ())
    for i, v in enumerate(("A2 E3 C4", "B2 G3 D4", "C3 E3 A3", "D3 A3 F4", "C3 G3 E4", "F2 C3 A3", "E2 D3 G#3", "A2 F3 C4")):
        pz += _pulse(D + 4 * i, v, 0.44 + 0.008 * i, last="02" if i == 2 else "01", rest=(7,) if i in (0, 1) else ())
    # 脈はいったん止まり、最後の小節でそっと戻って、次の周の頭へ手をつなぐ
    pz += melody("G2:.5 E3:.5 B3:.5 G2:1.5 E3:1 | F2:1.5 C3:1.5 A3:1 | r:4 | r:4", G, 0.40, BAR)
    pz += melody("A2:.5=0.30 E3:.5=0.28 A3:.5=0.30 A2:.5=0.36 E3:.5=0.38", G + 13.5, 0.36)
    parts["pizz"] = pz
    mix.add("pizz", strings.play("pizz", perform(pz, tempo, "t.pz", 0.005, 0.06), N), -24.0, at=-0.28, send=-11)

    gt = pick(ch, "B 3 2 4 3 1 3 2", vel=0.42, bass_vel=1.12, top_vel=0.88, soft=0.35, start=F, end=D)
    parts["guitar"] = gt
    mix.add("guitar", strings.play("guitar", perform(gt, tempo, "t.gt", 0.006, 0.07), N), -24.0, at=-0.22, send=-11)

    hp = roll(P, "D2 A2 E3 A3", 0.42) + roll(P + 8, "D2 A2 E3 A3 E4", 0.44)
    for i, v in ((0, "D2 A2 F3 A3"), (2, "D2 A2 F3 D4"), (4, "A2 F3 A3 D4"), (6, "F2 C3 A3 C4")):
        hp += roll(B + 4 * i, v, 0.42)
    for i, v in enumerate(("C3 G3 C4 E4 G4 C5", "F2 C3 A3 C4 E4 A4", "E2 G#3 B3 D4 E4 B4", "A2 F3 A3 C4 F4 A4")):
        hp += arpeggio(D + 16 + 4 * i, v, "0 1 2 3 4 5 4 3", 0.43 if i < 3 else 0.40)
    for i, v in enumerate(("G2 E3 G3 B3 E4", "F2 C3 A3 C4", "E2 C3 G3 E4", "A2 E3 G3 D4")):
        hp += roll(G + 4 * i, v, 0.42 - 0.02 * i, gap=0.11)
    hp = let_ring(hp, ch)
    for n in hp:
        n.extra["near"] = 0.2
    parts["harp"] = hp
    mix.add("harp", strings.play("harp", perform(hp, tempo, "t.hp", 0.006, 0.06), N), -26.0, at=0.30, send=-9)

    # ---------------------------------------------------- 弦
    va = []
    for text in (
        "E4:4 | D4:4 | E4:4 | D4:4",
        "A3:4 | B3:4 | A3:4 | B3:4",
    ):
        va += melody(text, P, 0.42, BAR)
    for text in ("A3:4 | C4:4 | A3:4 | C4:4 | D4:4 | C4:4 | C4:4 | D4:4", "F3:4 | G3:4 | F3:4 | A3:4 | F3:4 | G3:4 | A3:4 | A3:4"):
        va += melody(text, B, 0.38, BAR)
    for text in ("E4:4 | D4:4 | C4:4 | A3:4 | E4:4 | D4:4 | A3:4 | B3:4", "C4:4 | G3:4 | G3:4 | F3:4 | C4:4 | G3:4 | F3:4 | G3:4"):
        va += melody(text, F, 0.40, BAR)
    for text in ("E4:4 | F4:4 | E4:4 | E4:4 | E4:4 | F4:4", "C4:4 | C4:4 | C4:4 | C4:4 | D4:4 | C4:4", "r:4 | r:4 | G3:4 | A3:4 | G#3:4 | A3:4"):
        va += melody(text, D + 8, 0.40, BAR)
    for text in ("E4:4 | C4:4 | G3:4 | D4:4", "B3:4 | A3:4 | E3:4 | G3:4", "r:4 | r:4 | r:4 | E3:4"):
        va += melody(text, G, 0.38, BAR)
    parts["violas"] = va
    x = winds.ensemble(perform(va, tempo, "t.va", 0.012, 0.04), N, "t.va", players=4, attack=0.50, release=0.65, bright=-2.0)
    mix.add("violas", x, -28.0, send=-10)

    hi = melody("E5:12 | F5:4 | E5:4 | C5:4", D + 16, 0.44) + melody("C5:4 | A4:4 | B4:4 | C5:4 | B4:4 | A4:4", D + 16, 0.44)
    parts["strings_high"] = hi
    x = winds.ensemble(perform(hi, tempo, "t.hi", 0.012, 0.03), N, "t.hi", players=5, attack=0.8, release=0.9, bright=-4.0)
    mix.add("strings_high", x, -30.0, at=0.08, send=-7)

    # 登りきった小節では休み、兄の低い Do だけを床にする
    lo = [Note(P, 32, midi("D3"), 0.40)]
    lo += melody("A2:4 | G2:4 | F2:4 | E2:4", B + 16, 0.46, BAR) + melody("A2:4 | B2:4 | D3:4 | G2:4", F + 16, 0.44, BAR)
    lo += melody("A2:4 | B2:4 | C3:4 | D3:4 | C3:4 | F2:4 | E2:4 | r:4", D, 0.46, BAR) + melody("G2:4 | F2:4 | E2:4 | A2:4", G, 0.44, BAR)
    parts["celli"] = lo
    x = winds.ensemble(perform(lo, tempo, "t.lo", 0.012, 0.04), N, "t.lo", players=5, attack=0.28, release=0.45, bright=-0.5, width=0.35, low=True)
    mix.add("celli", x, -28.5, send=-14)

    bs = melody("D2:3 r:1 | D2:3 r:1 | D2:3 r:1 | D2:1.5 A1:1.5 A1:1", P, 0.46, BAR)
    bs += melody(
        "D2:1.5 D2:1.5 A1:1 | D2:3 r:1 | D2:1.5 D2:1.5 A1:1 | D2:3 r:1 | A1:1.5 A1:1.5 D2:1 | G1:1.5 G1:1.5 C2:1 | F2:1.5 F2:1.5 C2:1 | E2:3 r:1", B, 0.52, BAR)  # fmt: skip
    bs += melody(
        "A1:2 E2:2 | B1:2 D2:2 | C2:2 G2:2 | D2:2 A1:2 | A1:2 E2:2 | B1:2 G1:2 | D2:2 A1:2 | G1:2 G2:1 r:1", F, 0.48, BAR)  # fmt: skip
    bs += melody(
        "A1:3 r:1 | B1:3 r:1 | C2:1.5 C2:1.5 A1:1 | D2:1.5 D2:1.5 A1:1 | C2:1.5 C2:1.5 G1:1 | F2:1.5 F2:1.5 C2:1 | E2:1.5 E2:1.5 B1:1 | A1:3 r:1", D, 0.54, BAR)  # fmt: skip
    bs += melody("G1:3 r:1 | F2:3 r:1 | E2:3 r:1 | A1:3 r:1", G, 0.46, BAR)
    parts["bass"] = bs
    x = strings.play("bass", perform(bs, tempo, "t.bs", 0.006, 0.05, lean=0.003), N)
    mix.add("bass", x, -26.0, send=-18, bands=[("ls", 90, -2.0, 0.7), ("pk", 430, 4.0, 0.7)])

    # ---------------------------------------------------- 遠くのホルン、鼓動、ひとつめの星
    hn = melody("C4:3_ B3:1_ | B3:3 r:1", G + 8, 0.46, BAR)
    parts["horn"] = hn
    mix.add("horn", winds.line("horn", perform(hn, tempo, "t.hn", 0.010, 0.03), N), -27.5, at=0.34, send=-3)
    beat = [(8, "c"), (12, "d"), (16, "c"), (20, "f"), (24, "e"), (28, "a")]
    dr = [Note(D + t + o, 1, 60, (0.40 + 0.010 * t) * k, a) for t, a in beat for o, k in ((0, 1.0), (1.5, 0.62))][:-1]
    mix.add("timpani", perc.play("timpani", perform(dr, tempo, "t.dr", 0.004, 0.04), N, -0.05), -33.0, send=-11)
    gl = [Note(D + 29, 5, midi("E6"), 0.34), Note(G + 14, 2, midi("A5"), 0.30)]
    parts["glock"] = gl
    mix.add("glock", mallets.play("glock", perform(gl, tempo, "t.gl", 0.006, 0.04), N, center=78), -36.0, at=0.3, send=-4)

    return Song("terrace", "Dm", BPM, tempo, mix, ch, parts, bus_bands=(("hp", 36, 0.7), ("pk", 300, -1.5, 0.8), ("pk", 2400, 2.5, 0.6), ("hs", 3000, 3.5, 0.6)), room_gain=1.5)
