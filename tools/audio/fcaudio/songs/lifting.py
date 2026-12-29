"""リフティング対決。ト長調・8分の6拍子の、タランテラ風の踊り。

主題 A の8段の登りを、そのまま踊りの足どりに着替えさせた（Sol から上の Sol まで1小節に1段）。
拍の単位は8分音符。1小節 = 6。
"""

from __future__ import annotations

from .. import mallets, perc, strings, winds
from ..arrange import block, low_line, ornament, pick, voicings
from ..core import rng, secs
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, midi, perform
from . import Song

BAR = 6
BARS = 48
BPM = 140  # 付点4分音符

CH_A = "G | D/F# | Em | C | G/B | Am7 | D7 | G"
CH_B = "C | G/B | D7 | G | C | G/B | Am7 | D7"
CH_B2 = "C | G/B | D7 | G | C | G/B | D7 | G"
CH_C = "Em | Em | C | C | Am | Am | D | D7"

JIG = """
G4:2 F#4:1 G4:2 D4:1 | A4:2 G4:1 A4:3        | B4:2 A4:1 B4:2 G4:1 | C5:2 B4:1 C5:3 |
D5:2 C5:1 B4:1 C5:1 D5:1 | E5:1 D5:1 C5:1 A4:3 | F#5:2 E5:1 D5:1 E5:1 F#5:1 | G5:3 r:1 D5:1 B4:1
"""
# 同じ登りを、8分音符の連なりで駆ける
REEL = """
G4:1 F#4 G4 B4 A4 G4 | A4 G4 A4 D5 C5 A4 | B4 A4 B4 E5 D5 B4 | C5 B4 C5 E5 D5 C5 |
D5 C5 D5 G5 D5 B4    | E5 D5 E5 A5 E5 C5 | F#5 E5 D5 C5 B4 A4 | G4:2 B4:1 G5:3
"""
SONG = """
E5:3 G5:2 E5:1 | D5:3 B4:3 | C5:2 D5:1 C5:2 A4:1 | B4:3 G4:2 B4:1 |
E5:3 G5:2 A5:1 | G5:3 D5:3 | E5:2 D5:1 C5:2 E5:1 | D5:4 r:2
"""
SONG_2 = """
E5:3 G5:2 E5:1 | D5:3 B4:3 | C5:2 D5:1 C5:2 A4:1 | B4:3 G4:2 B4:1 |
E5:3 G5:2 A5:1 | G5:3 D5:2 G5:1 | F#5:2 E5:1 D5:2 A4:1 | B4:3 r:3
"""
CALL = """
E5:2 D5:1 E5:2 B4:1 | r:6 | E5:2 D5:1 E5:2 C5:1 | r:6 |
E5:2 D5:1 C5:2 A4:1 | r:6 | D5:1 E5 F#5 G5 F#5 E5 | D5:6
"""
REPLY = "r:3 G5:1' G5:1' B5:1' | r:6 | r:3 G5:1' G5:1' C6:1' | r:6 | r:3 A5:1' A5:1' C6:1'"


def build() -> Song:
    tempo = Tempo(BPM * 3, BAR * BARS)
    A, A2, B, B2, C, A3 = (48 * i for i in range(6))
    ch = Changes([])
    for t, at in ((CH_A, A), (CH_A, A2), (CH_B, B), (CH_B2, B2), (CH_C, C), (CH_A, A3)):
        ch = ch + Changes.parse(t, BAR, at)
    sec = lambda a, b: Changes([x for x in ch.items if a <= x[0] < b])
    mix = Mix(tempo.samples, secs(2.0))
    N = mix.n
    parts = {}
    r = rng("l.trem")

    def trem(ev, notes, least, rate=14.0):
        for e, x in zip(ev, sorted(notes, key=lambda n: (n.at, n.pitch))):
            if x.dur >= least:
                e.dur *= 0.93
                e.extra["strokes"] = strings.tremolo_strokes(e.dur, e.vel * 0.88, r, rate=rate, swell=0.12)
        return ev

    # ---------------------------------------------------- マンドリン
    m1 = melody(JIG, A, 0.70, BAR) + melody(REEL, A2, 0.66, BAR)
    m2 = melody(SONG_2, B2, 0.66, BAR) + melody(CALL, C, 0.72, BAR) + melody(REEL, A3, 0.74, BAR)
    # 最後の小節の終わりは、頭の Sol へ駆け戻る
    m2 = [x for x in m2 if x.at < A3 + 45] + melody("G5:1.9 r:.1 E4:.5 F#4:.5", A3 + 45, 0.62)
    for x in m1 + m2:  # 踊りの拍の頭をはっきり
        k = x.at % 6
        x.vel = min(1, x.vel * (1.12 if k == 0 else 1.05 if k == 3 else 0.90))
    # 踊りの足がつんのめるような、下からの引っかけ
    m1 = ornament(m1, [A + 12, A + 24, A + 36, A2 + 24], "grace", key=7, step=-1, size=0.36)
    m2 = ornament(m2, [B2, B2 + 24, C, C + 12, C + 24, A3 + 12, A3 + 24], "grace", key=7, step=-1, size=0.36)
    parts["mandolin"] = m1 + m2
    ev = trem(perform(m1 + m2, tempo, "l.ma", 0.005, 0.06), m1 + m2, 3)
    mix.add("mandolin", strings.play("mandolin", ev, N), -21.0, at=0.18, send=-12)

    # ---------------------------------------------------- アコーディオン
    a1 = melody(SONG, B, 0.70, BAR) + melody(SONG_2, B2, 0.66, BAR)
    a1 = ornament(a1, [B, B + 6, B + 24, B + 30, B2 + 24, B2 + 30], "mordent", key=7, step=1, size=0.34)
    # 3度下で寄りそう声と、最後の8段の登り
    a1 += melody(
        "C5:3 E5:2 C5:1 | B4:3 G4:3 | A4:2 B4:1 A4:2 F#4:1 | G4:3 D4:2 G4:1 |"
        "C5:3 E5:2 F#5:1 | D5:3 B4:2 D5:1 | D5:2 C5:1 A4:2 F#4:1 | G4:3 r:3",
        B2, 0.54, BAR,
    )  # fmt: skip
    a1 += melody("G4:6 | A4:6 | B4:6 | C5:6 | D5:6 | E5:3 C5:3 | F#5:6 | G5:3 r:3", A3, 0.62, BAR)
    parts["accordion"] = a1
    x = winds.accordion(perform(a1, tempo, "l.ac", 0.006, 0.06), N, reeds=(0.0, 10.0), bright=0.0, seed="l.ac")
    mix.add("accordion", x, -22.5, at=-0.16, send=-13)
    stab = []
    for lo, hi, v in ((A, A2, 0.44), (A2, B, 0.52), (B, C, 0.42), (A3, 288, 0.54)):
        s = sec(lo, hi)
        stab += block(s, voicings(s, 59, 73, 3), [(1, 0.8, 0.86, "'"), (2, 0.8, 1.0, "'"), (4, 0.8, 0.82, "'"), (5, 0.8, 0.94, "'")], v)
    parts["accordion_stab"] = stab
    x = winds.accordion(perform(stab, tempo, "l.st", 0.004, 0.08), N, reeds=(0.0, 10.0), bright=0.0, seed="l.st")
    mix.add("accordion_stab", x, -27.5, at=-0.30, send=-15)

    # ---------------------------------------------------- 口笛（返事と最後の8小節）
    wh = melody(REPLY, C, 0.66, BAR) + melody(JIG, A3, 0.58, BAR, 12)
    wh = [x for x in wh if x.at < A3 + 45]
    parts["whistle"] = wh
    mix.add("whistle", winds.line("whistle", perform(wh, tempo, "l.wh", 0.007, 0.05), N), -25.0, at=0.30, send=-10)

    # ---------------------------------------------------- ギターとベース
    gt = pick(sec(A, C), "B 3 2+1 B 3 2+1", 1.0, 0.50) + pick(sec(C, A3), lambda k, c: "B . . B . 2+1", 1.0, 0.50) + pick(sec(A3, 288), "B 3 2+1 4 3 2+1", 1.0, 0.54)
    parts["guitar"] = gt
    mix.add("guitar", strings.play("guitar", perform(gt, tempo, "l.gt", 0.005, 0.09), N), -26.5, at=-0.34, send=-15, bands=[("pk", 260, -2.0, 1.0)])
    bs = []
    for t0, d, p, c in low_line(ch, lo=35, hi=48):
        fifth = min((m for m in range(35, 49) if m % 12 == (c.root + 7) % 12 and m != p), key=lambda m: abs(m - p))
        bs.append(Note(t0, 2.2, p, 0.70))
        if C <= t0 < A3 and int((t0 - C) / 6) % 2 == 0:
            continue
        bs.append(Note(t0 + 3, 2.0, fifth, 0.60))
    parts["bass"] = bs
    mix.add("bass", strings.play("bass", perform(bs, tempo, "l.bs", 0.004, 0.05), N), -23.5, send=-24, bands=[("pk", 180, 1.5, 0.9), ("pk", 430, 4.5, 0.7)])

    # ---------------------------------------------------- 打楽器
    ta, cl, dr = [], [], []
    for b in range(BARS):
        t0 = 6 * b
        full = A2 <= t0
        call = C <= t0 < A3
        for j in range(6):
            hit = j in (0, 3)
            v = (0.66, 0.36, 0.42, 0.56, 0.36, 0.46)[j] * (1.0 if full else 0.8)
            if call and b % 2 == 0 and not hit:
                continue
            ta.append(Note(t0 + j, 0.8, 60, v, "" if hit else "s"))
        dr.append(Note(t0, 1, 60, 0.66 if full else 0.5))
        if full:
            dr.append(Note(t0 + 3, 1, 60, 0.40))
        if call and b % 2 == 1 and b < C / 6 + 6:
            cl += [Note(t0 + k, 0.5, 60, v) for k, v in ((0, 0.80), (2, 0.60), (3, 0.82), (5, 0.62))]
        elif call and b >= C / 6 + 6:
            cl += [Note(t0 + k, 0.5, 60, 0.55 + 0.05 * k) for k in ((0, 3) if b % 2 == 0 else (0, 1, 2, 3, 4, 5))]
        elif t0 >= A3 or B2 <= t0 < C:
            cl.append(Note(t0 + 3, 0.5, 60, 0.66 if t0 >= A3 else 0.50))
    p = lambda e, s: perform(e, tempo, s, 0.004, 0.08)
    mix.add("tambourine", perc.play("tambourine", p(ta, "l.ta"), N, 0.42), -34.5, send=-16)
    mix.add("clap", perc.play("clap", p(cl, "l.cl"), N, 0.0, 0.25), -31.0, send=-9)
    mix.add("drum", perc.play("drum", p(dr, "l.dr"), N, 0.0), -30.0, send=-18)
    gl = [Note(A3 + 6 * i, 4, midi(q), 0.46) for i, q in enumerate(["G5", "A5", "B5", "C6", "D6", "E6"])] + [Note(A3 + 42, 3, midi("G6"), 0.40)]
    parts["glock"] = gl
    mix.add("glock", mallets.play("glock", perform(gl, tempo, "l.gl", 0.005, 0.05), N, center=82), -32.0, at=0.2, send=-10)

    return Song("lifting", "G", BPM, tempo, mix, ch, parts, bus_bands=(("hp", 42, 0.7), ("pk", 320, -1.5, 0.8), ("hs", 2900, 2.0, 0.6)), room_gain=1.5, strong=3)
