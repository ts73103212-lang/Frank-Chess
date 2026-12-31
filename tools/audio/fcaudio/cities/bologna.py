"""ボローニャの曲。散歩の曲と、マルコとの一局の曲、その上に重なる太鼓の曲。

散歩: 変ロ長調、4/4 の、どっしりした遅い行進。太鼓と低い笛の「どん・どん・どどどん」が4小節、そのあとファゴットが歩きだす。
      足どりは Do から La まで、6段登る。ほかの街の「ターンタ・タン」とちがい、1段ごとに2回、足を踏みならす。登りおわると、アコーディオンが「がはは」と2小節で笑って受ける。
一局: ト短調の、せっぱつまった行進。低い弦が「ドドド・ドドド・ドド」（3+3+2）と休まず刻み、ふるえる弦が上で張りつめる。
      はじめは、半音上（La♭）がぶつかっては戻る。うしろの半分は、足どりごと、低音が Sol から Re まで半音ずつ登ってくる。
      （フィレンツェの一局は、低音が半音ずつ沈む。こちらは逆に、階だんを登ってくる）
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
D_BPM = 132
D_BARS = 32
D_A = "Gm | Gm | Ab/G | Gm | Gm | Cm/G | Ab/G | D7/F#"  # 足もとは動かず、半音上がのしかかる
D_B = "Gm | D7/F# | Gm/Bb | Cm | Gm/D | Eb | Cm7 | D7"  # 足どりが登る
D_C = "Gm | Ab | F/A | Gm/Bb | G7/B | Cm | A7/C# | D7"  # 低音が半音ずつ登る
DOWN_1 = "G4:.5' Eb4:.5' C4:.5' Bb3:.5' G3:1' Eb3:1' | D3:1' F#3:1' A3:1.5 r:.5"
# 半音ずつ登る足どり。低音と同じ段を踏む
CLIMB = (("G3", "D3"), ("Ab3", "Eb3"), ("A3", "C3"), ("Bb3", "D3"), ("B3", "D3"), ("C4", "G3"), ("C#4", "A3"), ("D4", "A3"))
CALL = "r:4 | r:2 G4:.5' Ab4:1.5> | r:4 | r:2 D4:.5' Eb4:1.5> | r:4 | r:2 G4:.5' Ab4:1.5> | C5:1> Bb4:1 Ab4:1 Eb4:1 | D4:3 r:1"  # 遠くで呼ぶホルン。半音ですがりつく
OVER = "D4:1.5> G4:1.5 Bb4:1 | C5:3 Ab4:1 | C5:1.5> A4:1.5 F4:1 | D5:3 Bb4:1 | D5:1.5> B4:1.5 G4:1 | Eb5:3 C5:1 | E5:1.5> C#5:1.5 A4:1 | F#5:2 r:2"


def climb(at: float, vel: float, semis: int = 0) -> list[Note]:
    """半音ずつの足どり。3つ踏んで、下をけって、もう一度"""
    return melody(" | ".join(f"{u}:1.5> {u}:1' {b}:.5_ {u}:1'" for u, b in CLIMB), at, vel, BAR, semis)


@lru_cache(maxsize=1)
def _d():
    tempo = Tempo(D_BPM, BAR * D_BARS)
    return tempo, Changes.parse(D_A, BAR, 0) + Changes.parse(D_B, BAR, 32) + Changes.parse(D_C, BAR, 64) + Changes.parse(D_C, BAR, 96)


def duel() -> Song:
    tempo, ch = _d()
    mix = Mix(tempo.samples, secs(2.2))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.005, d=0.06: perform(ev, tempo, tag, t, d)
    END = BAR * D_BARS

    # ---- 休まない刻み。3+3+2 の頭だけ、重く
    lows = low_line(ch, lo=38, hi=50)
    tick = []
    for t0, _, q, c in lows:
        for j in range(8):
            if t0 == END - 4 and j > 4:  # いちばん終わりは、息をのむ
                break
            up = 12 if j in (2, 5) else 0
            tick.append(Note(t0 + j * 0.5, 0.40, q + up, (0.80 if j in (0, 3, 6) else 0.50), "'"))
    parts["cello"] = tick
    mix.add("cello", winds.line("cello", p(tick, "e.vc", 0.004), N), -20.5, at=0.14, send=-16)
    parts["ostinato"] = [n.moved(semis=12) for n in tick]
    mix.add("ostinato", strings.play("pizz", p(parts["ostinato"], "e.os", 0.004, 0.07), N), -25.0, at=-0.30, send=-14)
    bass = [Note(t0 + k, 0.9, q - 12 if q - 12 >= 28 else q, v) for t0, _, q, _ in lows for k, v in ((0, 0.76), (1.5, 0.62), (3, 0.62)) if not (t0 == END - 4 and k == 3)]
    parts["bass"] = bass
    mix.add("bass", strings.play("bass", p(bass, "e.bs", 0.004, 0.05), N), -21.5, send=-20, bands=[("pk", 110, 1.5, 0.9), ("pk", 430, 3.5, 0.7)])

    # ---- ふるえる弦。はじめは細く、登るほど高く、強く
    hi = []
    for a, b, lo, up, v in ((0, 32, 67, 80, 0.34), (32, 64, 67, 80, 0.42), (64, 96, 70, 84, 0.48), (96, END, 74, 89, 0.58)):
        sec = Changes([x for x in ch.items if a <= x[0] < b])
        for (t0, d, _), vv in zip(sec.items, voicings(sec, lo, up, 2 if a < 64 else 3)):
            hi += [Note(t0, d - (1.5 if t0 == END - 4 else 0.05), q, v) for q in vv]
    parts["strings"] = hi
    mix.add("strings", winds.ensemble(p(hi, "e.hi", 0.008, 0.04), N, "e.hi", players=5, attack=0.12, release=0.28, bright=0.5, trem=0.55), -24.5, send=-9)

    # ---- マルコの足どり: ファゴット。2段目で登りはじめ、3段目から半音ずつ
    bn = march(32, 0.76, minor=True) + melody(DOWN_1, 56, 0.76, BAR) + climb(64, 0.80) + climb(96, 0.88)
    parts["bassoon"] = bn
    mix.add("bassoon", winds.line("bassoon", p(bn, "e.bn", 0.007), N), -20.0, at=-0.14, send=-13)
    # ---- ホルン: 遠くの呼び声 → いちばん上で、のしかかる歌
    hn = melody(CALL, 0, 0.60, BAR) + melody(OVER, 96, 0.78, BAR)
    parts["horn"] = hn
    mix.add("horn", winds.line("horn", p(hn, "e.hn", 0.009, 0.05), N), -21.0, at=0.06, send=-9)
    ac = [n for n in block(ch, voicings(ch, 58, 72, 3), [(0, 0.4, 1.0, "'"), (1.5, 0.4, 0.9, "'"), (3, 0.4, 0.9, "'")], 0.52) if n.at >= 64 and n.at < END - 1.5]
    parts["accordion"] = ac
    mix.add("accordion", winds.accordion(p(ac, "e.ac", 0.006, 0.07), N, reeds=(0.0, 10.0), bright=-0.5, seed="e.ac"), -27.0, at=0.30, send=-13)

    # ---- 太鼓: 3+3+2。大太鼓は、Sol と Re だけ
    dr, ti = [], []
    for b in range(D_BARS):
        t0, last = 4 * b, b == D_BARS - 1
        dr += [Note(t0 + k, 0.4, 60, v, "h") for k, v in ((0, 0.66), (1.5, 0.50), (3, 0.54)) if not (last and k == 3)]
        if b % 4 == 3 and not last:
            dr += [Note(t0 + 3.5, 0.3, 60, 0.46)]
    for t0, _, c in ch.items:
        k = {7: "g", 2: "d"}.get(c.root)
        if k:
            ti.append(Note(t0, 1.5, 60, 0.58 if t0 < 64 else 0.72, k))
    mix.add("drum", perc.play("drum", p(dr, "e.dr", 0.003), N, 0.0), -24.0, send=-17)
    mix.add("timpani", perc.play("timpani", p(ti, "e.ti", 0.003), N, -0.10), -25.5, send=-12)
    return Song("bologna_duel", "Gm", D_BPM, tempo, mix, ch, parts, bus_bands=(("hp", 36, 0.7), ("pk", 300, -1.0, 0.8), ("pk", 2400, 1.5, 0.7), ("hs", 2900, 2.0, 0.6)), room_gain=2.0)


def duel_hot() -> Song:
    tempo, ch = _d()
    mix = Mix(tempo.samples, secs(2.2))
    N = mix.n
    parts = {}
    # 低い弦が、八分で押してくる
    low = []
    for t0, d, p, c in low_line(ch, lo=31, hi=42):
        for j in range(8):
            low.append(Note(max(0.03, t0 + j * 0.5), 0.42, p + (12 if j in (3, 7) else 0), 0.70 * (1.0 if j % 4 == 0 else 0.74)))
    parts["bass"] = low
    mix.add("bass", strings.play("bass", perform(low, tempo, "bh.bs", 0.004, 0.06), N), -20.5, send=-20, bands=[("pk", 110, 1.5, 0.9), ("pk", 430, 3.5, 0.7)])
    dr, cp, wd, ta = [], [], [], []
    for b in range(D_BARS):
        t0 = 4 * b
        dr += [Note(t0 + t, 0.4, 60, v) for t, v in ((0 if b else 0.03, 0.80), (0.5, 0.44), (1, 0.48), (1.5, 0.74), (2.5, 0.46), (3, 0.76), (3.5, 0.52))]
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
