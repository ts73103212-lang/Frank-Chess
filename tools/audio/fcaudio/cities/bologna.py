"""ボローニャの曲。散歩の曲と、マルコとの一局の曲、その上に重なる太鼓の曲。

散歩: 変ロ長調、4/4 の、どっしりした遅い行進。太鼓と低い笛の「どん・どん・どどどん」が4小節、そのあとファゴットが歩きだす。
      足どりは Do から La まで、6段登る。ほかの街の「ターンタ・タン」とちがい、1段ごとに2回、足を踏みならす。登りおわると、アコーディオンが「がはは」と2小節で笑って受ける。
一局: 同じ足どりを、ト短調に。ファゴットとチェロが低い所から1段ずつ、どしどし登ってくる。
重ね: 一局の曲とまったく同じ長さ・小節・和音で、低い太鼓と低い弦だけ。勝負がせまると、大きくなる。
"""

from __future__ import annotations

from functools import lru_cache

from .. import mallets, perc, strings, winds
from ..arrange import block, low_line, voicings
from ..catalog import Track
from ..core import secs
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, midi, perform
from ..songs import Song

BGM = (
    Track("bologna_walk", "bologna", "walk", gain=0.72, quality=7.5, out_sr=24000),
    # 重ねる2つは、必ず同じ gain にする
    Track("bologna_duel", "bologna", "duel", gain=0.70, quality=7.5, out_sr=24000),
    Track("bologna_duel_hot", "bologna", "duel_hot", gain=0.70, quality=7.8, out_sr=24000),
)

BAR = 4
RANKS_HERE = 6  # 足どりが登る段の数



def march(at: float, vel: float, semis: int = 0, minor: bool = False) -> list[Note]:
    """足どり（1小節に1段）を、行進で。のっし・のっし、と踏んでから、下の音をけって、もう一度踏む"""
    up = ("G3", "A3", "Bb3", "C4", "D4", "Eb4") if minor else ("Bb3", "C4", "D4", "Eb4", "F4", "G4")
    low = ("F#3", "G3", "A3", "Bb3", "C4", "D4") if minor else ("A3", "Bb3", "C4", "D4", "Eb4", "F4")
    return melody(" | ".join(f"{u}:1' {u}:1' r:.5 {b}:.5_ {u}:1'" for u, b in zip(up, low)), at, vel, BAR, semis)


# ================================================================ 散歩
BPM = 88
BARS = 28
CH_0 = "Bb | F7 | Bb | F7"
STAMP = "Bb2:1' Bb2:1' F2:.5' F2:.5' Bb2:1' | A2:1' A2:1' F2:.5' F2:.5' C3:1' | Bb2:1' Bb2:1' F2:.5' F2:.5' Bb2:1' | A2:1' C3:1' Eb3:.5' C3:.5' A2:.5' F2:.5'"
CH_A = "Bb | F/A | Gm | Eb | Bb/F | Eb/G | Cm7 | F7"
CH_B = "Gm | Dm | Eb | Bb/D | Cm7 | Gm | Cm7 | F7"
LAUGH_1 = "r:.5 Eb4:.5' G4:.5' Bb4:.5' G4:.5' Eb4:.5' C4:1' | r:.5 A3:.5' C4:.5' Eb4:.5' F4:1.5 r:.5"
LAUGH_2 = "r:.5 G4:.5' Bb4:.5' C5:.5' Bb4:.5' G4:.5' Eb4:1' | F4:.5' A4:.5' C5:.5' Eb5:.5' D5:.5' C5:.5' A4:1'"


def walk() -> Song:
    tempo = Tempo(BPM, BAR * BARS, swing=0.56)
    A, B, A2, END = 16, 48, 80, 112
    ch = Changes.parse(CH_0, BAR, 0) + Changes.parse(CH_A, BAR, A) + Changes.parse(CH_B, BAR, B) + Changes.parse(CH_A, BAR, A2)
    sec = lambda a, b: Changes([x for x in ch.items if a <= x[0] < b])
    mix = Mix(tempo.samples, secs(2.2))
    N = mix.n
    parts = {}

    # ファゴット: 足どりの主役。6段を、のっしのっしと登る
    bn = melody(STAMP, 0, 0.62, BAR) + march(A, 0.70) + march(A2, 0.76)
    parts["bassoon"] = bn
    mix.add("bassoon", winds.line("bassoon", perform(bn, tempo, "bo.bn", 0.010, 0.05), N), -20.5, at=-0.14, send=-12)

    # アコーディオン: 笑い声。2回目は、足どりにも重なる
    ac = melody(LAUGH_1, A + 24, 0.62, BAR) + melody(LAUGH_2, A2 + 24, 0.70, BAR)
    ac += march(A2, 0.52, 12)
    parts["accordion"] = ac
    x = winds.accordion(perform(ac, tempo, "bo.ac", 0.010, 0.06), N, reeds=(0.0, 10.0), bright=-0.5, seed="bo.ac")
    mix.add("accordion", x, -22.5, at=0.20, send=-11)

    # まん中: 低いクラリネットの、満腹のうた
    cl = melody(
        "D4:1.5_ C4:.5_ Bb3:2 | A3:1_ D4:1 F4:2 | G4:1.5_ F4:.5_ Eb4:2 | D4:3 r:1 |"
        "Eb4:1.5_ D4:.5_ C4:1 Eb4:1 | D4:1.5_ C4:.5_ Bb3:2 | C4:1_ Eb4:1 G4:1.5 F4:.5 | F4:3 r:1",
        B, 0.60, BAR,
    )  # fmt: skip
    parts["clarinet"] = cl
    mix.add("clarinet", winds.line("clarinet", perform(cl, tempo, "bo.cl", 0.012, 0.05), N), -22.0, at=0.10, send=-9)
    # 答えるファゴット。長い音のあとに、ぽつりと
    an = melody("r:4 | r:2 D3:.5' F3:.5' A3:1' | r:4 | r:1 Bb2:.5' D3:.5' F3:1' r:1 | r:4 | r:2 G3:.5' D3:.5' Bb2:1' | r:4 | r:1 F3:.5' Eb3:.5' C3:.5' A2:.5' F2:1'", B, 0.58, BAR)
    parts["bassoon_low"] = an
    mix.add("bassoon_low", winds.line("bassoon", perform(an, tempo, "bo.an", 0.010, 0.05), N), -25.5, at=-0.20, send=-11)

    # ズン・チャッ。低い弦が 1と3、アコーディオンとピチカートが 2と4
    bass = []
    for t0, d, p, c in low_line(ch, lo=34, hi=48):
        fifth = min((m for m in range(33, 49) if m % 12 == (c.root + 7) % 12), key=lambda m: abs(m - p) + 9 * (m == p))
        q = B <= t0 < A2
        bass += [Note(t0, 1.2, p, 0.52 if q else 0.70), Note(t0 + 2, 1.0, fifth if fifth != p else p, 0.42 if q else 0.58)]
    parts["bass"] = bass
    mix.add("bass", strings.play("bass", perform(bass, tempo, "bo.bs", 0.005, 0.05, lean=0.003), N), -22.0, send=-20, bands=[("pk", 120, 1.5, 0.9), ("pk", 430, 2.5, 0.7)])
    vv = voicings(ch, 53, 67, 3)
    pah = block(ch, vv, [(1, 0.4, 1.0, "'"), (3, 0.4, 0.92, "'")], 0.44)
    parts["pah"] = pah
    x = winds.accordion(perform(pah, tempo, "bo.ph", 0.006, 0.07), N, reeds=(0.0, 8.0), bright=-2.0, seed="bo.ph")
    mix.add("pah", x, -29.5, at=0.30, send=-13)
    pz = block(ch, voicings(ch, 57, 72, 3), [(1, 0.3, 1.0, ""), (3, 0.3, 0.9, "")], 0.46)
    parts["pizz"] = pz
    mix.add("pizz", strings.play("pizz", perform(pz, tempo, "bo.pz", 0.007, 0.08), N), -28.0, at=-0.34, send=-11)

    # ホルン: 2回目の後ろで、長い息
    hn = []
    for (t0, d, _), v in zip(sec(A2, END).items, voicings(sec(A2, END), 50, 62, 2)):
        hn += [Note(t0, 3.5, p, 0.38) for p in v]
    parts["horn"] = hn
    for i in range(2):
        mix.add(f"horn{i}", winds.line("horn", perform(hn[i::2], tempo, f"bo.hn{i}", 0.010, 0.04), N), -29.0, at=-0.05 + 0.2 * i, send=-8)

    dr, br, wd = [], [], []
    for b in range(BARS):
        t0, q = 4 * b, 12 <= b < 20
        dr += [Note(t0, 0.5, 60, 0.42 if q else 0.70)] + ([] if q else [Note(t0 + 2, 0.5, 60, 0.52)])
        if b < 4:  # はじめは、足を踏みならす太鼓が主役
            dr += [Note(t0 + 1, 0.5, 60, 0.62), Note(t0 + 2.5, 0.4, 60, 0.50), Note(t0 + 3, 0.5, 60, 0.62)]
        if b % 8 == 3 and b > 4:
            dr += [Note(t0 + 3, 0.4, 60, 0.46), Note(t0 + 3.5, 0.4, 60, 0.56)]
        br += [Note(t0 + 1, 0.5, 60, 0.44), Note(t0 + 3, 0.5, 60, 0.50)]
        if not q:
            wd += [Note(t0 + 1.5, 0.3, 60, 0.34, "l"), Note(t0 + 3.5, 0.3, 60, 0.38)]
    p = lambda ev, s: perform(ev, tempo, s, 0.004, 0.08)
    mix.add("drum", perc.play("drum", p(dr, "bo.dr"), N, 0.0), -27.0, send=-17)
    mix.add("brush", perc.play("brush", p(br, "bo.br"), N, 0.12), -35.0, send=-14)
    mix.add("wood", perc.play("wood", p(wd, "bo.wd"), N, -0.36), -38.0, send=-12)
    gl = [Note(A2 + 4 * i, 2, midi(n), 0.36) for i, n in enumerate(("Bb5", "C6", "D6", "Eb6", "F6", "G6"))]
    parts["glock"] = gl
    mix.add("glock", mallets.play("glock", perform(gl, tempo, "bo.gl", 0.006, 0.05), N, center=82), -35.0, at=0.26, send=-8)
    return Song("bologna_walk", "Bb", BPM, tempo, mix, ch, parts, bus_bands=(("hp", 38, 0.7), ("pk", 300, -1.0, 0.8), ("pk", 2400, 1.5, 0.7), ("hs", 2900, 2.5, 0.6)), room_gain=2.0)


# ================================================================ マルコとの一局
D_BPM = 104
D_BARS = 24
D_A = "Gm | D7/F# | Gm/Bb | Cm | Gm/D | Eb | Cm7 | D7"
D_B = "Eb | Bb/D | Cm7 | Gm | Eb | F | Gm | D7"
DOWN_1 = "G4:.5' Eb4:.5' C4:.5' Bb3:.5' G3:1' Eb3:1' | D3:1' F#3:1' A3:1.5 r:.5"
DOWN_2 = "G4:.5' Eb4:.5' C4:.5' Eb4:.5' G4:1' Eb4:1' | D4:.5' C4:.5' A3:.5' F#3:.5' D3:1.5 r:.5"


@lru_cache(maxsize=1)
def _d():
    tempo = Tempo(D_BPM, BAR * D_BARS)
    return tempo, Changes.parse(D_A, BAR, 0) + Changes.parse(D_B, BAR, 32) + Changes.parse(D_A, BAR, 64)


def duel() -> Song:
    tempo, ch = _d()
    mix = Mix(tempo.samples, secs(2.2))
    N = mix.n
    parts = {}
    bn = march(0, 0.74, minor=True) + melody(DOWN_1, 24, 0.74, BAR) + march(64, 0.80, minor=True) + melody(DOWN_2, 88, 0.80, BAR)
    parts["bassoon"] = bn
    mix.add("bassoon", winds.line("bassoon", perform(bn, tempo, "bd.bn", 0.008, 0.05), N), -20.0, at=-0.12, send=-13)
    # チェロが、1オクターブ下で足をそろえる
    vc = march(0, 0.62, -12, minor=True) + march(64, 0.70, -12, minor=True)
    parts["cello"] = vc
    mix.add("cello", winds.line("cello", perform(vc, tempo, "bd.vc", 0.010, 0.05), N), -24.0, at=0.16, send=-13)
    # まん中: ホルンの、大きな歌
    hn = melody("Bb3:2_ G3:1 Bb3:1 | D4:3 r:1 | Eb4:2_ D4:1 C4:1 | Bb3:3 r:1 | G4:2_ F4:1 Eb4:1 | F4:2 C4:2 | D4:2_ Bb3:1 G3:1 | A3:3 r:1", 32, 0.68, BAR)
    parts["horn"] = hn
    mix.add("horn", winds.line("horn", perform(hn, tempo, "bd.hn", 0.010, 0.05), N), -21.0, at=0.05, send=-9)
    ac = block(Changes(ch.items[8:16]), voicings(Changes(ch.items[8:16]), 58, 72, 3), [(0.5, 0.3, 0.8, "'"), (1.5, 0.3, 1.0, "'"), (2.5, 0.3, 0.8, "'"), (3.5, 0.3, 1.0, "'")], 0.48)
    ac += block(Changes(ch.items[16:]), voicings(Changes(ch.items[16:]), 58, 72, 3), [(1, 0.4, 0.9, "'"), (3, 0.4, 1.0, "'")], 0.50)
    parts["accordion"] = ac
    mix.add("accordion", winds.accordion(perform(ac, tempo, "bd.ac", 0.006, 0.07), N, reeds=(0.0, 10.0), bright=-1.0, seed="bd.ac"), -27.5, at=0.28, send=-13)
    # はじく弦の、せまい刻み
    os = []
    for (t0, d, c), v in zip(ch.items, voicings(ch, 50, 64, 3)):
        for j in range(8):
            os.append(Note(t0 + j * 0.5, 0.4, v[(0, 2, 1, 2, 0, 2, 1, 2)[j]], 0.52 * (1.0 if j % 4 == 0 else 0.72)))
    parts["ostinato"] = os
    mix.add("ostinato", strings.play("pizz", perform(os, tempo, "bd.os", 0.005, 0.07), N), -26.0, at=-0.30, send=-13)
    bass = []
    for t0, d, p, c in low_line(ch, lo=31, hi=45):
        bass += [Note(t0, 1.4, p, 0.72), Note(t0 + 2, 0.8, p, 0.56), Note(t0 + 3, 0.8, p, 0.48)]
    parts["bass"] = bass
    mix.add("bass", strings.play("bass", perform(bass, tempo, "bd.bs", 0.004, 0.05, lean=0.003), N), -21.5, send=-20, bands=[("pk", 110, 1.5, 0.9), ("pk", 430, 3.0, 0.7)])
    dr = []
    for b in range(D_BARS):
        dr += [Note(4 * b, 0.5, 60, 0.70), Note(4 * b + 2, 0.5, 60, 0.50)]
    mix.add("drum", perc.play("drum", perform(dr, tempo, "bd.dr", 0.003, 0.06), N, 0.0), -26.5, send=-17)
    return Song("bologna_duel", "Gm", D_BPM, tempo, mix, ch, parts, bus_bands=(("hp", 36, 0.7), ("pk", 300, -1.0, 0.8), ("pk", 2400, 1.5, 0.7), ("hs", 2900, 2.0, 0.6)), room_gain=2.0)


def duel_hot() -> Song:
    tempo, ch = _d()
    mix = Mix(tempo.samples, secs(2.2))
    N = mix.n
    parts = {}
    # 低い弦が、八分で押してくる
    low = []
    for t0, d, p, c in low_line(ch, lo=31, hi=45):
        for j in range(8):
            low.append(Note(max(0.03, t0 + j * 0.5), 0.42, p + (12 if j in (3, 7) else 0), 0.70 * (1.0 if j % 4 == 0 else 0.74)))
    parts["bass"] = low
    mix.add("bass", strings.play("bass", perform(low, tempo, "bh.bs", 0.004, 0.06), N), -20.5, send=-20, bands=[("pk", 110, 1.5, 0.9), ("pk", 430, 3.5, 0.7)])
    dr, cp, wd, ta = [], [], [], []
    for b in range(D_BARS):
        t0 = 4 * b
        dr += [Note(t0 + t, 0.4, 60, v) for t, v in ((0 if b else 0.03, 0.78), (0.75, 0.46), (1.5, 0.64), (2, 0.78), (2.75, 0.46), (3.5, 0.62))]
        if b % 4 == 3:
            dr += [Note(t0 + 3 + 0.25 * i, 0.2, 60, 0.50 + 0.10 * i) for i in range(4)]
        cp += [Note(t0 + 1, 0.4, 60, 0.56), Note(t0 + 3, 0.4, 60, 0.62)]
        wd += [Note(t0 + t, 0.2, 60, v, a) for t, v, a in ((0.5, 0.40, "l"), (1.25, 0.34, ""), (2.5, 0.42, "l"), (3.25, 0.36, ""))]
        ta += [Note(t0 + 0.5 * i, 0.2, 60, 0.40 if i % 2 else 0.30) for i in range(8)]
    p = lambda ev, s: perform(ev, tempo, s, 0.003, 0.07)
    mix.add("drum", perc.play("drum", p(dr, "bh.dr"), N, 0.0), -19.5, send=-15)
    mix.add("clap", perc.play("clap", p(cp, "bh.cp"), N, 0.18), -30.0, send=-12)
    mix.add("wood", perc.play("wood", p(wd, "bh.wd"), N, -0.32), -33.0, send=-13)
    mix.add("tambourine", perc.play("tambourine", p(ta, "bh.ta"), N, 0.36), -35.0, send=-14)
    return Song("bologna_duel_hot", "Gm", D_BPM, tempo, mix, ch, parts, bus_bands=(("hp", 36, 0.7), ("hs", 3200, 1.5, 0.6)), room_gain=1.5)
