"""ナポリの曲と、海と鈴の音。どれも調は♭1つ（ヘ長調と、そのとなりのニ短調）。

歩く曲（napoli_walk）: 4拍子の、ゆったり揺れる歌（1・2裏・3・4 と打つ、南の港の歌の足どり）。マンドリン2本の掛け合い。
  1本目が4段登り（Do Re Mi Fa を、ヘ長調で）、2本目がころころと下りて返す。まん中は短調になり、窓の下で歌うような、ふるえる二重奏。
卵城の曲（napoli_ovo）: 夕方の、ゆっくりした舟歌。ハープの波に、クラリネット。
ファビオとの一局（napoli_duel と napoli_duel_hot）: 低い弦が、石を積むように 3+3+2 で刻む。まん中で4段の壁が立ち、そこから反撃に出る。
  盤が熱くなるほど、_hot の大太鼓・ホルン・高い弦・ふるえるマンドリンが重なる。2つは、長さも小節も和音も同じ。
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

from .. import mallets, perc, strings, winds
from ..arrange import SHAPES, block, low_line, pick, strum, voicings
from ..catalog import Track
from ..core import SR, pan, rng, secs, shaped_noise, smoothstep, wander
from ..mixer import Mix
from ..motifs import city_hook
from ..score import Changes, Note, Tempo, melody, midi, perform
from ..sfx import sfx, wrap_place
from ..sfx.garden import _bubble
from ..sfx.hits import sweep_noise
from ..sfx.town import _settle, _turn
from ..songs import Song

BGM = (
    Track("napoli_walk", "napoli", "walk", gain=0.72, quality=7.5, out_sr=24000),
    Track("napoli_ovo", "napoli", "ovo", gain=0.72, quality=7.9, out_sr=24000),
    Track("napoli_duel", "napoli", "duel", gain=0.64, quality=7.7, out_sr=24000),
    Track("napoli_duel_hot", "napoli", "duel_hot", gain=0.60, quality=7.7, out_sr=24000),
)
BUS = (("hp", 40, 0.7), ("pk", 320, -1.0, 0.8), ("pk", 2600, 1.0, 0.7), ("hs", 2900, 2.5, 0.6))
RANKS_HERE = 4  # ナポリで登れる段の数
IN_F = 5  # ハ長調で書いた足どりを、ヘ長調へ
SHAPES.update({"Bb": "x13331", "Gm": "355333", "Gm7": "353333", "C7": "x32310", "Fm": "133111", "Bbm": "x13321", "Db/F": "xx3121", "A7": "x02020"})


def _part(ch, a, b):
    return Changes([x for x in ch.items if a <= x[0] < b])


def _fifths(ch, lo=36, hi=50):
    """低い音と、その5度"""
    for t0, d, p, c in low_line(ch, lo=lo, hi=hi):
        yield t0, d, p, min((m for m in range(lo, hi + 1) if m % 12 == (c.root + 7) % 12 and m != p), key=lambda m: abs(m - p)), c


def _tremolo(notes, tempo, tag, n, rate=12.6):
    ev = perform(notes, tempo, tag, 0.008, 0.04)
    for i, e in enumerate(ev):
        if e.dur > 0.24:
            e.extra["strokes"] = strings.tremolo_strokes(e.dur, e.vel, rng(tag, i), rate=rate)
    return strings.play("mandolin", ev, n)


# 2本目の返事（4小節。のぼりかけては、ころがり下りる）と、にぎやかな所で3度下に重なる声
ANSWER = "r:1 D5:.5 G5:.5 Bb5:1 A5:.5_ G5:.5 | E5:1.5 F5:.5 G5:1 E5:1' | r:1 C5:.5 F5:.5 A5:1 G5:.5_ F5:.5 | E5:1 D5:.5_ C5:.5 Bb4:1' G4:1'"
UNDER = "r:1 Bb4:.5 D5:.5 G5:1 F5:.5_ D5:.5 | C5:1.5 D5:.5 E5:1 C5:1' | r:1 A4:.5 C5:.5 F5:1 E5:.5_ C5:.5 | C5:1 Bb4:.5_ A4:.5 G4:1' E4:1'"
# 窓の下の歌（ヘ短調）。上の声と、下の声
SONG_1 = "C5:3_ Ab4:1 | Db5:2_ Bb4:2 | G4:2_ Bb4:1 E4:1 | F4:3 r:1 | F5:3_ Ab5:1 | Db5:2_ Bb4:1 F4:1 | E5:3_ G5:1 | Bb5:3 r:1"
SONG_2 = "Ab4:3_ F4:1 | Bb4:2_ F4:2 | E4:2_ G4:1 C4:1 | Ab3:3 r:1 | Db5:3_ F5:1 | Bb4:2_ F4:1 Db4:1 | Bb4:3_ E5:1 | G5:3 r:1"


def walk() -> Song:
    bar, bpm = 4, 100
    A, B, A2, end = 0, 32, 64, 96
    tempo = Tempo(bpm, end)
    main = "F | C7 | F | Bb | Gm | C7 | F | C7"
    ch = Changes.parse(main, bar, A) + Changes.parse("Fm | Bbm | C7 | Fm | Db/F | Bbm | C7 | C7", bar, B) + Changes.parse(main, bar, A2)
    mix = Mix(tempo.samples, secs(2.2))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.007, d=0.06: perform(ev, tempo, tag, t, d)

    # ---------------------------------------------------- マンドリン2本の掛け合い
    m1 = city_hook(RANKS_HERE, A, 0.68, IN_F) + city_hook(RANKS_HERE, A2, 0.72, IN_F)
    parts["mandolin"] = m1
    mix.add("mandolin", strings.play("mandolin", p(m1, "nw.m1", 0.008), N), -20.0, at=0.30, send=-11)
    m2 = melody(ANSWER, A + 16, 0.60, bar) + melody(ANSWER, A2 + 16, 0.66, bar)
    parts["mandolin_2"] = m2
    mix.add("mandolin_2", strings.play("mandolin", p(m2, "nw.m2", 0.008), N), -20.5, at=-0.34, send=-11)
    m3 = melody(UNDER, A2 + 16, 0.52, bar)
    parts["mandolin_fill"] = m3
    mix.add("mandolin_fill", strings.play("mandolin", p(m3, "nw.m3", 0.010), N), -26.5, at=0.34, send=-10)
    # 口笛は、もどってきた所だけ、1本目に重なる
    w = city_hook(RANKS_HERE, A2, 0.60, IN_F)
    parts["whistle"] = w
    mix.add("whistle", winds.line("whistle", p(w, "nw.wh", 0.010, 0.05), N), -23.5, at=0.10, send=-9)

    # ---------------------------------------------------- 窓の下の歌
    for key, text, v, lv, at in (("trem_1", SONG_1, 0.58, -21.0, 0.22), ("trem_2", SONG_2, 0.48, -24.5, -0.28)):
        parts[key] = melody(text, B, v, bar)
        mix.add(key, _tremolo(parts[key], tempo, "nw." + key, N), lv, at=at, send=-9)

    # ---------------------------------------------------- ギターとベース: 1・2裏・3・4 の、揺れる足どり
    gt = []
    for lo, hi, v in ((A, B, 0.48), (B, A2, 0.40), (A2, end, 0.52)):
        gt += strum(_part(ch, lo, hi), [(1, 0.42, 0.66, "d"), (1.5, 0.44, 1.0, "u"), (3, 0.5, 0.84, "d"), (3.5, 0.3, 0.5, "u")], v, "432", 0.014)
    parts["guitar"] = gt
    mix.add("guitar", strings.play("guitar", p(gt, "nw.gt", 0.006, 0.09), N), -24.0, at=-0.12, send=-14, bands=[("pk", 260, -1.5, 1.0)])
    bs = []
    for t0, _, a, b, _ in _fifths(ch):
        k = 0.82 if B <= t0 < A2 else 1.0
        bs += [Note(t0, 1.4, a, 0.66 * k), Note(t0 + 1.5, 0.45, b, 0.44 * k), Note(t0 + 2, 0.9, a, 0.56 * k), Note(t0 + 3, 0.9, b, 0.50 * k)]
    parts["bass"] = bs
    mix.add("bass", strings.play("bass", p(bs, "nw.bs", 0.005, 0.05), N), -22.5, send=-22, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 2.5, 0.7)])

    # ---------------------------------------------------- アコーディオン: まん中は、窓の明かり。もどったら輪の仲間
    mid, back = _part(ch, B, A2), _part(ch, A2, end)
    pad = [Note(t0, d * 0.94, q, 0.34) for (t0, d, _), vv in zip(mid.items, voicings(mid, 50, 63, 2)) for q in vv]
    stab = block(back, voicings(back, 57, 71, 3), [(1.5, 0.45, 1.0, "'"), (3, 0.6, 0.84, "'")], 0.48)
    parts["accordion_low"] = pad + stab
    mix.add("accordion", winds.accordion(p(pad, "nw.ac", 0.010, 0.05), N, reeds=(0.0, 8.0), bright=-1.0, seed="nw.ac"), -27.5, at=0.08, send=-9)
    mix.add("accordion_stab", winds.accordion(p(stab, "nw.st"), N, reeds=(0.0, 8.0), bright=-0.5, seed="nw.st"), -29.5, at=0.12, send=-13)

    gl = [Note(A2 + 4 * i, 2, midi(q), 0.42) for i, q in enumerate(["F5", "G5", "A5", "Bb5"])] + [Note(B + 30, 2, midi("G5"), 0.30)]
    parts["glock"] = gl
    mix.add("glock", mallets.play("glock", p(gl, "nw.gl"), N, center=80), -32.0, at=0.25, send=-8)

    # ---------------------------------------------------- 打楽器: 木片が、足どりをなぞる
    wd, ta, dr, cl = [], [], [], []
    for t0 in range(0, end, 4):
        calm = B <= t0 < A2
        wd += [Note(t0 + 1.5, 0.3, 60, 0.46, "l"), Note(t0 + 3, 0.3, 60, 0.40)] if not calm else [Note(t0 + 1.5, 0.3, 60, 0.32, "l")]
        dr += [Note(t0, 0.5, 60, 0.54 if t0 >= A2 else 0.40), Note(t0 + 1.5, 0.4, 60, 0.30, "k"), Note(t0 + 2, 0.5, 60, 0.36 if t0 >= A2 else 0.24)]
        if t0 >= A2:
            ta += [Note(t0 + 1, 0.4, 60, 0.40, "s"), Note(t0 + 1.5, 0.4, 60, 0.46), Note(t0 + 3, 0.4, 60, 0.54), Note(t0 + 3.5, 0.4, 60, 0.36, "s")]
            cl += [Note(t0 + 3, 0.4, 60, 0.46)]
    q = lambda ev, tag: perform(ev, tempo, tag, 0.004, 0.08)
    mix.add("wood", perc.play("wood", q(wd, "nw.wd"), N, 0.36), -34.0, send=-11)
    mix.add("drum", perc.play("drum", q(dr, "nw.dr"), N, 0.0), -30.0, send=-18)
    mix.add("tambourine", perc.play("tambourine", q(ta, "nw.ta"), N, -0.38), -34.0, send=-14)
    mix.add("clap", perc.play("clap", q(cl, "nw.cl"), N, 0.30, 0.3), -37.0, send=-10)
    return Song("napoli_walk", "F", bpm, tempo, mix, ch, parts, bus_bands=BUS, room_gain=2.0)


def ovo() -> Song:
    """卵城の夕方。8分音符を1拍と数える 6/8 の、ゆっくりした舟歌。"""
    bar, bpm = 6, 156
    tempo = Tempo(bpm, 20 * bar)
    ch = Changes.parse("F | F | Gm7 | C7 | F | Dm7 | Gm7 | C7 | Bb | F | Gm7 | Am | Bb | C7 | F | F | Dm | Gm | C7 | C7", bar)
    mix = Mix(tempo.samples, secs(2.6))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.012, d=0.06: perform(ev, tempo, tag, t, d)
    va = voicings(ch, 53, 70, 3)
    hp = []
    for (t0, _, _), v in zip(ch.items, va):
        hp += [Note(t0 + k, 6 - k, v[i], 0.50 * (1.0 if k == 1 else 0.82)) for k, i in ((1, 0), (2, 1), (3, 2), (4, 1), (5, 0))]
    parts["harp"] = hp
    mix.add("harp", strings.play("harp", p(hp, "no.hp"), N), -20.5, at=-0.18, send=-9)
    bs = [Note(t0, 4.6, q, 0.54) for t0, _, q, _ in low_line(ch, lo=33, hi=47)]
    parts["bass"] = bs
    mix.add("bass", strings.play("bass", p(bs, "no.bs", 0.006, 0.05), N), -24.5, send=-20, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 3.5, 0.7)])
    cl = melody(
        "A4:4_ G4:2 | F4:5 r:1 | Bb4:4_ A4:2 | G4:5 r:1 | C5:4_ Bb4:2 | A4:5 r:1 | D5:3_ Bb4:3 | G4:5 r:1 |"
        "D5:4_ F5:2 | C5:5 r:1 | Bb4:4_ D5:2 | C5:5 r:1 | F5:4_ D5:2 | E5:3_ G4:3 | A4:5 r:1 | r:6", 0, 0.52, bar,
    )  # fmt: skip
    parts["clarinet"] = cl
    mix.add("clarinet", winds.line("clarinet", p(cl, "no.cl", 0.012, 0.05), N), -21.0, at=0.14, send=-7)
    tr = melody("F5:3_ A5:3 | G5:5 r:1 | E5:3_ G5:3 | Bb4:5 r:1", 16 * bar, 0.46, bar)
    parts["mandolin_trem"] = tr
    mix.add("mandolin_trem", _tremolo(tr, tempo, "no.tr", N, 11.5), -23.5, at=-0.20, send=-6)
    pad = [Note(t0, d, q, 0.40) for (t0, d, _), v in zip(ch.items, voicings(ch, 50, 65, 3)) for q in v]
    parts["pad"] = pad
    mix.add("pad", winds.ensemble(p(pad, "no.pad", 0.012, 0.04), N, "no.pad", attack=0.8, release=0.9, bright=-3.0), -28.0, send=-8)
    gl = [Note(bar * k + 3, 3, midi(q), 0.34) for k, q in ((1, "C6"), (3, "E6"), (5, "D6"), (9, "A5"), (11, "E6"), (15, "F6"), (19, "G5"))]
    parts["glock"] = gl
    mix.add("glock", mallets.play("glock", p(gl, "no.gl"), N, center=80), -33.0, at=0.30, send=-5)
    return Song("napoli_ovo", "F", bpm, tempo, mix, ch, parts, bus_bands=BUS, room_gain=2.5, strong=3.0)


# ---------------------------------------------------------------- ファビオとの一局

DUEL_BPM = 126
W1, W2, W3, DUEL_END = 0, 32, 64, 96  # 石を積む、4段の壁が立つ、反撃に出る
DUEL_CHORDS = "Dm | Dm | Bb | A7 | Dm | Gm | A7 | Dm |" "F | C | F | Bb | Gm | Dm | A7 | A7 |" "Dm | Dm | Gm | Gm | Bb | C | A7 | A7"
STONES = "D3:3.5 F3:.5 | A3:3 r:1 | Bb3:2 F3:1 D3:1 | E3:3 r:1 | F3:3.5 A3:.5 | Bb3:3 r:1 | A3:2 G3:1 E3:1 | D3:3 r:1"
STRIKE = "D5:.5' r:.5 D5:.5' F5:.5' A5:1' r:1 | r:4 | G4:.5' r:.5 G4:.5' Bb4:.5' D5:1' r:1 | r:4 | D5:.5' r:.5 D5:.5' F5:.5' Bb5:1' r:1 | C5:.5' r:.5 C5:.5' E5:.5' G5:1' r:1 | C#5:.5' r:.5 C#5:.5' E5:.5' A5:1' r:1 | r:4"
DRUM_OF = {"D": "d", "A": "a", "G": "g", "C": "c", "F": "f", "B": "f"}


@lru_cache(maxsize=1)
def _duel():
    return Tempo(DUEL_BPM, DUEL_END), Changes.parse(DUEL_CHORDS, 4)


def duel() -> Song:
    """考えるじゃまをしない、もとの曲。低い所だけで、がっしり歩く。"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(2.0))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.005, d=0.07: perform(ev, tempo, tag, t, d)

    gt = pick(ch, lambda k, c: "B 3 4 B 3 4 B 3" if k % 2 == 0 else "B 3 4 B 2 3 4 3", 0.5, 0.52, bass_vel=1.24, top_vel=0.84, soft=0.15)
    parts["guitar"] = gt
    mix.add("guitar", strings.play("guitar", p(gt, "nd.gt", 0.004, 0.08), N), -21.0, at=-0.24, send=-14, bands=[("pk", 260, -1.0, 1.0)])
    bs = []
    for t0, _, a, b, _ in _fifths(ch, 31, 45):
        bs += [Note(t0, 1.4, a, 0.66), Note(t0 + 1.5, 1.4, a, 0.54), Note(t0 + 3, 0.9, b, 0.50)]
    parts["bass"] = bs
    mix.add("bass", strings.play("bass", p(bs, "nd.bs", 0.004, 0.05), N), -22.0, send=-20, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 4.0, 0.7)])

    # 石を積む低い歌と、壁の上の見張り（返事はクラリネット）
    ce = melody(STONES, W1, 0.60, 4)
    parts["cello"] = ce
    mix.add("cello", winds.line("cello", p(ce, "nd.ce", 0.008, 0.05), N), -21.0, at=0.16, send=-10)
    hook = city_hook(RANKS_HERE, W2, 0.58, IN_F)
    md = hook + melody(STRIKE, W3, 0.60, 4)
    parts["mandolin"] = md
    mix.add("mandolin", strings.play("mandolin", p(md, "nd.md", 0.006, 0.05), N), -20.5, at=0.26, send=-11)
    cl = melody("D5:2 Bb4:1 G4:1 | A4:3 r:1 | C#5:2 E5:2 | A4:3 r:1", W2 + 16, 0.54, 4) + melody("r:4 | A4:2 F4:2 | r:4 | Bb4:2 G4:2 | r:4 | r:4 | r:4 | E4:2 G4:2", W3, 0.52, 4)
    parts["clarinet"] = cl
    mix.add("clarinet", winds.line("clarinet", p(cl, "nd.cl", 0.009, 0.05), N), -22.5, at=0.02, send=-9)

    dr = [Note(t0 + k, 0.5, 60, v, a) for t0 in range(0, DUEL_END, 4) for k, v, a in ((0, 0.52, "h"), (1.5, 0.38, "h"), (3, 0.40, "k"))]
    mix.add("drum", perc.play("drum", p(dr, "nd.dr", 0.003, 0.06), N, 0.0), -29.0, send=-16)
    br = [Note(t0 + k, 0.5, 60, v) for t0 in range(0, DUEL_END, 4) for k, v in ((1, 0.40), (3, 0.44))]
    mix.add("brush", perc.play("brush", p(br, "nd.br", 0.004, 0.08), N, 0.30), -37.0, send=-14)
    return Song("napoli_duel", "Dm", DUEL_BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=1.5)


def duel_hot() -> Song:
    """重ねる熱い層。大太鼓とホルン、息をのむ高い弦、壁を厚くするマンドリン。"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(2.0))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.004, d=0.07: perform(ev, tempo, tag, t, d)

    ti, dr = [], []
    for i, (t0, _, c) in enumerate(ch.items):
        a = DRUM_OF[c.name[0]]
        ti += [Note(t0, 1.4, 60, 0.74, a), Note(t0 + 1.5, 1.2, 60, 0.56, a), Note(t0 + 3, 0.9, 60, 0.62, a)]
        dr += [Note(t0, 0.4, 60, 0.66), Note(t0 + 0.5, 0.3, 60, 0.30, "k"), Note(t0 + 1.5, 0.4, 60, 0.54), Note(t0 + 2.5, 0.3, 60, 0.34, "k"), Note(t0 + 3, 0.4, 60, 0.62), Note(t0 + 3.5, 0.3, 60, 0.38, "k")]
        if i % 8 == 7:
            dr += [Note(t0 + 2 + 0.25 * k, 0.2, 60, 0.36 + 0.05 * k) for k in range(8)]
    mix.add("timpani", perc.play("timpani", p(ti, "nh.ti", 0.003, 0.05), N, -0.10), -23.5, send=-12)
    mix.add("drum", perc.play("drum", p(dr, "nh.dr", 0.003, 0.06), N, 0.12), -26.0, send=-15)
    ta = [Note(t0 + k, 0.4, 60, v, a) for t0 in range(0, DUEL_END, 4) for k, v, a in ((1, 0.50, ""), (1.5, 0.32, "s"), (2.5, 0.32, "s"), (3, 0.56, ""), (3.5, 0.34, "s"))]
    mix.add("tambourine", perc.play("tambourine", p(ta, "nh.ta", 0.003, 0.08), N, 0.40), -31.0, send=-14)

    # 低い歌を、1オクターブ上のホルンで
    hn = melody(STONES, W1, 0.70, 4, 12) + melody("D5:2 Bb4:1 G4:1 | A4:3 r:1 | C#5:2 E5:2 | A4:3 r:1", W2 + 16, 0.66, 4)
    parts["horn"] = hn
    mix.add("horn", winds.line("horn", p(hn, "nh.hn", 0.008, 0.05), N), -21.0, at=-0.18, send=-9)

    hi = [Note(t0, d * 0.98, q, 0.52) for (t0, d, _), v in zip(ch.items, voicings(ch, 62, 78, 3)) for q in v]
    parts["strings_high"] = hi
    mix.add("strings_high", winds.ensemble(p(hi, "nh.hi", 0.008, 0.04), N, "nh.hi", players=5, attack=0.14, release=0.30, bright=0.0, trem=0.42), -23.5, send=-9)
    os = []
    for (t0, _, _), v in zip(ch.items, voicings(ch, 50, 65, 3)):
        os += [Note(t0 + 0.5 * k, 0.42, v[(0, 1, 2, 0, 1, 2, 0, 2)[k]], 0.64 * (1.0 if k in (0, 3, 6) else 0.70)) for k in range(8)]
    parts["ostinato"] = os
    mix.add("ostinato", strings.play("pizz", p(os, "nh.os", 0.004, 0.07), N), -23.0, at=0.30, send=-12)

    # 4段の壁は、下から重なる声で厚く。反撃は、ふるえる長い歌
    wall = [n for n in city_hook(RANKS_HERE, W2, 0.58, IN_F)]
    low = melody("A4:1.5 G4:.5_ A4:1' r:1 | E5:1.5 C5:.5_ E5:1' r:1 | C5:1.5 Bb4:.5_ C5:1' r:1 | D5:1.5 C5:.5_ D5:1' r:1", W2, 0.56, 4)
    tr = melody("D5:3.5 F5:.5 | A5:4 | Bb5:3.5 G5:.5 | D5:4 | F5:2 Bb5:2 | E5:2 G5:2 | A5:4 | C#6:3 r:1", W3, 0.68, 4)
    parts["mandolin_trem"] = wall + low + tr
    mix.add("mandolin_trem", _tremolo(wall + low + tr, tempo, "nh.tr", N, 14.0), -20.5, at=0.20, send=-10)
    cl = [Note(t0 + k, 0.4, 60, v) for t0 in range(W3, DUEL_END, 4) for k, v in ((1, 0.50), (3, 0.56))]
    mix.add("clap", perc.play("clap", p(cl, "nh.cl", 0.005, 0.08), N, -0.35, 0.3), -31.0, send=-11)
    return Song("napoli_duel_hot", "Dm", DUEL_BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=1.5)


# ---------------------------------------------------------------- 海と鈴


@sfx("napoli_sea", -35, stereo=True, loop=14.0, kbps=40, out_sr=24000)
def napoli_sea(k):
    """夕方の、しずかな湾。橋の石に、水がちゃぷんと当たる"""
    n = secs(14.0)
    th = _turn(n)
    flow = [(80, -14), (200, -5), (420, -2), (900, -5), (1800, -13), (3500, -23), (7000, -36), (12000, -48)]
    core = shaped_noise(n, rng("napoli.sea"), flow)
    slow = 1 + 0.26 * np.sin(2 * th + 0.4) + 0.12 * np.sin(5 * th + 1.1)
    out = np.column_stack([(0.6 * core + 0.7 * shaped_noise(n, rng("napoli.sea", c), flow)) * slow for c in range(2)]) * 0.018
    for i, (at, g, side) in enumerate(((0.8, 0.8, -0.4), (3.9, 0.5, 0.45), (6.6, 0.9, 0.1), (10.6, 0.6, -0.25))):
        q = rng("napoli.lap", i)
        m = secs(2.4)
        t = np.arange(m) / SR
        e = smoothstep(t / 0.35) * np.exp(-np.maximum(t - 0.35, 0) / 0.5)
        wrap_place(out, pan(sweep_noise(m, q, 380 + 700 * e, 0.6) * e * (1 + 0.2 * wander(m, q, 9)), side) * g * 0.13, secs(at))
        for _ in range(int(16 * g)):
            wrap_place(out, pan(_bubble(q, 420, 1500), side + q.uniform(-0.3, 0.3)) * min(q.exponential(0.04), 0.12) * g, secs(at + 0.3 + abs(q.normal(0, 0.5))))
    return _settle(_settle(out, send=-16), ("hp", 100), ("pk", 3200, -2, 0.8), ("hs", 6000, -4))


@sfx("napoli_bell", -21, kbps=64)
def napoli_bell(k):
    """目かくし歩きの、手にさげた鈴。ちりん、と短く2つ"""
    n = secs(0.95)
    q = rng("napoli.bell")
    t = np.arange(n) / SR
    out = np.zeros(n)
    for at, g in ((0.0, 1.0), (0.115, 0.62)):
        for f, a, d in ((2093, 1.0, 0.42), (2093 * 2.01, 0.42, 0.24), (2093 * 2.93, 0.22, 0.15), (2093 * 4.1, 0.10, 0.08)):
            s = np.maximum(t - at, 0)
            out += g * a * np.sin(2 * np.pi * f * s + q.uniform(0, 6)) * np.exp(-s / (d * 0.55)) * smoothstep(s / 0.002) * (t >= at)
    return out * 0.2 * smoothstep((0.95 - t) / 0.08)
