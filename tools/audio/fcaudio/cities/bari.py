"""バーリの曲と波の音。どれもイ短調。

歩く曲（bari_walk）: 6/8 の速い踊り。マンドリンがくるくる回り、タンバリンが鳴りつづける。口笛（フランク）が Do、Re、Mi と3段登る。
港の曲（bari_porto）: 夕方の、ゆっくりした4拍子。同じ3段を、ずっと長い息で登る。
ルカとの一局（bari_duel と bari_duel_hot）: もっと速い踊り。マンドリンが、とつぜん1オクターブ跳び上がる（クイーンが飛び出す）。
  盤が熱くなるほど、_hot の太鼓・タンバリン・弦・ふるえるマンドリンが重なる。2つは、長さも小節も和音も同じ。
6/8 の曲は、8分音符を1拍と数えて書く（1小節 = 6拍）。
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

from .. import mallets, perc, strings, winds
from ..arrange import block, low_line, pick, strum, voicings
from ..catalog import Track
from ..core import SR, eq, pan, rng, secs, shaped_noise, smoothstep, wander
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, midi, perform
from ..sfx import sfx, wrap_place
from ..sfx.garden import _bubble
from ..sfx.hits import sweep_noise
from ..sfx.town import _gull, _settle, _turn
from ..songs import Song

BGM = (
    Track("bari_walk", "bari", "walk", gain=0.72, quality=7.5, out_sr=24000),
    Track("bari_porto", "bari", "porto", gain=0.72, quality=7.9, out_sr=24000),
    Track("bari_duel", "bari", "duel", gain=0.64, quality=7.7, out_sr=24000),
    Track("bari_duel_hot", "bari", "duel_hot", gain=0.60, quality=7.7, out_sr=24000),
)
BUS = (("hp", 40, 0.7), ("pk", 320, -1.0, 0.8), ("pk", 2600, 1.5, 0.7), ("hs", 2900, 3.0, 0.6))

# 足どり（Do・Re・Mi の3段。下をちょっとのぞいて戻る）を、6/8 の「長・短・長」で踏む
STEPS = "C5:2 B4:1 C5:2' r:1 | D5:2 C5:1 D5:2' r:1 | E5:2 D5:1 E5:2' r:1"


def _part(ch, a, b):
    return Changes([x for x in ch.items if a <= x[0] < b])


def _low(ch, lo=36, hi=50):
    """低い音は、1拍めに和音の根っこ、4拍めに5度。"""
    out = []
    for t0, d, p, c in low_line(ch, lo=lo, hi=hi):
        fifth = (c.root + 7) % 12
        q = min((m for m in range(lo, hi + 1) if m % 12 == fifth and m != p), key=lambda m: abs(m - p))
        out.append((t0, d, p, q))
    return out


def _tremolo(notes, tempo, tag, n, rate=13.0):
    ev = perform(notes, tempo, tag, 0.008, 0.04)
    for i, e in enumerate(ev):
        if e.dur > 0.24:
            e.extra["strokes"] = strings.tremolo_strokes(e.dur, e.vel, rng(tag, i), rate=rate)
    return strings.play("mandolin", ev, n)


def _spin(bars, v=0.5, first=1.0):
    """ピッツィカのタンバリン。1拍めと4拍めを手のひらで打ち、あいだは振りつづける。"""
    out = []
    for t0 in bars:
        out += [Note(t0, 0.5, 60, v * 1.15 * first), Note(t0 + 3, 0.5, 60, v)]
        out += [Note(t0 + k, 0.5, 60, v * q, "s") for k, q in ((1, 0.52), (2, 0.70), (4, 0.50), (5, 0.74))]
    return out


def walk() -> Song:
    bar, bpm = 6, 330
    A, B, A2, end = 0, 16 * 6, 32 * 6, 48 * 6
    tempo = Tempo(bpm, end)
    ch = Changes.parse("Am | G | C | E7 | Am | Dm | E7 | Am |" "Am | G | F | E7 | Am | G | F E7 | Am", bar, A)
    ch += Changes.parse("F | C/E | G | Am | F | C/E | E7 | Am |" "Dm | Am | E7 | Am | Dm | Am | Dm/F | E7", bar, B)
    ch += Changes.parse("Am | G | C | E7 | Am | Dm | E7 | Am |" "Am | G | F | E7 | Am | G | F E7 | Am", bar, A2)
    mix = Mix(tempo.samples, secs(2.2))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.005, d=0.07: perform(ev, tempo, tag, t, d)

    # ---------------------------------------------------- 口笛: 3段登る。返事はマンドリンの、下りと上りの早口
    w = melody(STEPS, A, 0.66, bar) + melody(STEPS, A + 24, 0.70, bar)
    w2 = melody(STEPS, A2, 0.62, bar, 12) + melody(STEPS, A2 + 24, 0.66, bar, 12)
    parts["whistle"], parts["whistle_high"] = w, w2
    mix.add("whistle", winds.line("whistle", p(w, "bw.wh", 0.010, 0.05), N), -21.5, at=0.20, send=-10)
    mix.add("whistle_high", winds.line("whistle", p(w2, "bw.wh2", 0.010, 0.05), N), -26.0, at=0.24, send=-8, bands=[("hs", 2600, -3.0)])

    # ---------------------------------------------------- マンドリン: 主役。くるくる回って、少しずつ下りる
    run = "E5:1' F5:1' E5:1' D5:1' B4:1' G#4:1'"
    up = "A4:1' B4:1' C5:1' D5:1' E5:1' A5:1'"
    spin = (
        "A4:1' C5:1' E5:1' A5:2> G5:1 | G5:1' D5:1' B4:1' G5:2> F5:1 | F5:1' C5:1' A4:1' F5:2> E5:1 | E5:1' D5:1' B4:1' G#4:2 B4:1 |"
        "C5:1' E5:1' A5:1' C6:2> B5:1 | B5:1' G5:1' D5:1' B5:2> A5:1 | A5:1' F5:1' C5:1' G#5:1' E5:1' D5:1' | C5:1' B4:1' C5:1' A4:2' r:1"
    )
    md = []
    for t, v in ((A, 0.62), (A2, 0.70)):
        md += melody(run, t + 18, v, bar) + melody(up, t + 42, v, bar) + melody(spin, t + 48, v, bar)
    parts["mandolin"] = md
    mix.add("mandolin", strings.play("mandolin", p(md, "bw.md", 0.007, 0.05), N), -20.0, at=-0.18, send=-11)
    # にぎやかな所だけ、もう1本が3度下で回る
    under = (
        "E4:1' A4:1' C5:1' E5:2 E5:1 | D5:1' B4:1' G4:1' D5:2 D5:1 | C5:1' A4:1' F4:1' C5:2 C5:1 | B4:1' G#4:1' E4:1' E4:2 G#4:1 |"
        "A4:1' C5:1' E5:1' A5:2 G5:1 | G5:1' D5:1' B4:1' G5:2 F5:1 | F5:1' C5:1' A4:1' E5:1' B4:1' G#4:1' | A4:1' G#4:1' A4:1' E4:2' r:1"
    )
    m2 = melody(under, A2 + 48, 0.56, bar)
    parts["mandolin_fill"] = m2
    mix.add("mandolin_fill", strings.play("mandolin", p(m2, "bw.m2", 0.009, 0.06), N), -26.0, at=0.36, send=-10)

    # ---------------------------------------------------- ひとやすみ: 海の風。ふるえる長い音
    tr = melody(
        "A4:3_ C5:3 | G5:5 E5:1 | D5:3_ B4:3 | C5:5 r:1 | F5:3_ A5:3 | G5:4_ E5:2 | D5:3_ B4:3 | A4:5 r:1 |"
        "F5:3_ D5:3 | E5:5 C5:1 | B4:3_ D5:3 | C5:5 r:1 | A5:3_ F5:3 | E5:4 C5:2 | D5:3_ F5:3 | E5:5 r:1", B, 0.58, bar,
    )  # fmt: skip
    parts["mandolin_trem"] = tr
    mix.add("mandolin_trem", _tremolo(tr, tempo, "bw.tr", N), -23.0, at=-0.10, send=-9)

    # ---------------------------------------------------- ギター: ずん・ちゃっ・ちゃっ
    gt = []
    for lo, hi, v in ((A, B, 0.50), (B, A2, 0.38), (A2, end, 0.54)):
        part = _part(ch, lo, hi)
        gt += strum(part, [(1, 0.6, 0.72, "u"), (2, 0.7, 1.0, "d"), (4, 0.6, 0.68, "u"), (5, 0.7, 0.94, "d")], v, "432", 0.03)
        gt += pick(part, "B . . . . .", 1.0, v)
    parts["guitar"] = gt
    mix.add("guitar", strings.play("guitar", p(gt, "bw.gt", 0.005, 0.09), N), -24.0, at=-0.32, send=-14, bands=[("pk", 260, -1.5, 1.0)])

    bs = []
    for t0, d, a, b in _low(ch):
        soft = 0.8 if B <= t0 < A2 else 1.0
        bs += [Note(t0, 2.0, a, 0.66 * soft)] + ([Note(t0 + 3, 1.8, b, 0.54 * soft)] if d >= 6 else [])
    parts["bass"] = bs
    mix.add("bass", strings.play("bass", p(bs, "bw.bs", 0.004, 0.05), N), -23.5, send=-22, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 2.5, 0.7)])

    # ---------------------------------------------------- アコーディオン: ひとやすみは敷物、もどったら裏の合いの手
    rest = _part(ch, B, A2)
    pad = [Note(t0, d * 0.92, q, 0.34) for (t0, d, _), vv in zip(rest.items, voicings(rest, 52, 65, 2)) for q in vv]
    back = _part(ch, A2, end)
    stab = block(back, voicings(back, 57, 71, 3), [(2, 0.8, 1.0, "'"), (5, 0.8, 0.9, "'")], 0.50)
    parts["accordion_low"] = pad + stab
    mix.add("accordion", winds.accordion(p(pad, "bw.ac", 0.010, 0.05), N, reeds=(0.0, 8.0), bright=-1.0, seed="bw.ac"), -27.5, at=0.10, send=-9)
    mix.add("accordion_stab", winds.accordion(p(stab, "bw.st"), N, reeds=(0.0, 8.0), bright=-0.5, seed="bw.st"), -30.0, at=0.14, send=-13)

    # ---------------------------------------------------- 打楽器: タンバリンが踊りの芯
    ta = _spin(range(A + 24, B, 6), 0.48) + _spin(range(A2, end, 6), 0.58)
    ta += [Note(t, 0.5, 60, 0.36, "s") for t0 in list(range(A, A + 24, 6)) + list(range(B, A2, 6)) for t in (t0 + 2, t0 + 5)]
    dr = [Note(t0 + k, 0.5, 60, v, a) for t0 in list(range(A + 48, B, 6)) + list(range(A2, end, 6)) for k, v, a in ((0, 0.60, ""), (3, 0.44, ""), (5, 0.34, "k"))]
    dr += [Note(t0 + k, 0.5, 60, v, "k") for t0 in range(B, A2, 6) for k, v in ((0, 0.40), (3, 0.30))]
    cl = [Note(t0 + k, 0.5, 60, v) for t0 in range(A2 + 48, end, 6) for k, v in ((2, 0.42), (5, 0.52))]
    mix.add("tambourine", perc.play("tambourine", p(ta, "bw.ta", 0.004, 0.08), N, 0.38), -32.0, send=-14)
    mix.add("drum", perc.play("drum", p(dr, "bw.dr", 0.004, 0.08), N, 0.0), -30.0, send=-18)
    mix.add("clap", perc.play("clap", p(cl, "bw.cl", 0.006, 0.08), N, -0.35, 0.3), -36.0, send=-11)
    return Song("bari_walk", "Am", bpm, tempo, mix, ch, parts, bus_bands=BUS, room_gain=2.0, strong=3.0)


def porto() -> Song:
    """夕方の港。1小節に1つずつの和音と、遠い口笛。最後の1段は、ふるえるマンドリンが支える。"""
    bar, bpm = 4, 76
    A, B, end = 0, 32, 64
    tempo = Tempo(bpm, end)
    ch = Changes.parse("Am | Fmaj7 | C/E | G | Dm7 | Am/C | Fmaj7 | E7sus4 E7", bar, A)
    ch += Changes.parse("Fmaj7 | C/E | Dm7 | Am7 | Fmaj7 | G | Am | E7sus4 E7", bar, B)
    mix = Mix(tempo.samples, secs(2.6))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.010, d=0.06: perform(ev, tempo, tag, t, d)

    gt = pick(ch, lambda k, c: "B . 3 2 1 2 3 ." if ch.items[k][1] >= 4 else "B 3 2 3", vel=0.50, top_vel=0.85, bass_vel=1.1, soft=0.3)
    parts["guitar"] = gt
    mix.add("guitar", strings.play("guitar", p(gt, "bp.gt", 0.008, 0.09), N), -20.5, at=-0.24, send=-10, bands=[("pk", 260, -1.0, 1.0)])

    # 口笛: Do……Re……Mi……。1段ごとに、長くとまって海を見る
    w = melody("r:1 C5:2_ B4:1 | C5:3 r:1 | r:1 D5:1_ C5:1_ D5:1 | D5:3 r:1 | r:1 E5:2_ D5:1 | E5:3 r:1 | r:4 | r:4", A, 0.56, bar)
    parts["whistle"] = w
    mix.add("whistle", winds.line("whistle", p(w, "bp.wh", 0.012, 0.05), N), -23.0, at=0.24, send=-6)

    tr = melody("A4:3_ C5:1 | G4:3 E4:1 | F4:2_ A4:2 | G4:3 r:1 | C5:3_ E5:1 | D5:2_ B4:2 | C5:4 | B4:2_ G#4:1 r:1", B, 0.52, bar)
    parts["mandolin_trem"] = tr
    mix.add("mandolin_trem", _tremolo(tr, tempo, "bp.tr", N, 11.5), -23.5, at=-0.08, send=-7)

    pad = [Note(t0, d, q, 0.36) for (t0, d, _), vv in zip(ch.items, voicings(ch, 52, 67, 3)) for q in vv]
    parts["pad"] = pad
    mix.add("pad", winds.accordion(p(pad, "bp.ac", 0.012, 0.04), N, reeds=(0.0, 6.0), bright=-2.0, seed="bp.ac"), -29.0, at=0.12, send=-7)

    bs = [Note(t0, d * 0.8, q, 0.54) for t0, d, q, _ in low_line(ch, lo=33, hi=47)]
    parts["bass"] = bs
    mix.add("bass", strings.play("bass", p(bs, "bp.bs", 0.006, 0.05), N), -25.0, send=-20, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 3.5, 0.7)])

    # 灯台のように、間をおいて光る
    gl = melody("r:3 E6:1 | r:4 | r:3 G5:1 | r:4 | r:3 A5:1 | r:4 | r:2 C6:2 | r:4 | r:3 C6:1 | r:4 | r:3 A5:1 | r:4 | r:3 E6:1 | r:4 | r:2 C6:2 | r:4", 0, 0.40, bar)
    parts["glock"] = gl
    mix.add("glock", mallets.play("glock", p(gl, "bp.gl"), N, center=80), -33.0, at=0.30, send=-5)
    br = [Note(4 * k + t, 1, 60, v, "~") for k in range(4, 16) for t, v in ((1, 0.34), (3, 0.40))]
    mix.add("brush", perc.play("brush", p(br, "bp.br", 0.008, 0.10), N, 0.15), -39.0, send=-12)
    return Song("bari_porto", "Am", bpm, tempo, mix, ch, parts, bus_bands=BUS, room_gain=2.5)


# ---------------------------------------------------------------- ルカとの一局

DUEL_BPM = 396
P1, P2, P3, P4, P5, P6, DUEL_END = (48 * i for i in range(7))
DUEL_CHORDS = (
    "Am | Am | G | G | F | F | E7 | E7 |" "Am | Am | G | G | F | E7 | Am | Am |"
    "Dm | Dm | Am | Am | E7 | E7 | Am | Am |" "Dm | Dm | Am | Am | F | F | E7 | E7 |"
    "F | G | Am | Am | F | G | E7 | E7 |" "Am | G | F | E7 | Am | G | F | E7"
)
# 駆けこむ踊りの歌（P3 と P4）
SONG = (
    "F5:3 E5:2 F5:1 | D5:5 r:1 | E5:3 D5:2 E5:1 | C5:5 r:1 | D5:3 B4:3 | G#4:5 r:1 | A4:3 B4:2 C5:1 | A4:5 r:1 |"
    "A5:3 F5:3 | D5:5 r:1 | E5:3 C5:3 | A4:5 r:1 | C5:3 A4:2 C5:1 | F5:5 r:1 | E5:3 D5:3 | B4:5 r:1"
)


@lru_cache(maxsize=1)
def _duel():
    return Tempo(DUEL_BPM, DUEL_END), Changes.parse(DUEL_CHORDS, 6)


def duel() -> Song:
    """考えるじゃまをしない、もとの曲。ギターが細かく走り、マンドリンが、ときどき跳び上がる。"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(2.0))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.005, d=0.07: perform(ev, tempo, tag, t, d)

    shapes = ("B 3 2 1 2 3", "B 2 3 1 3 2")
    gt = pick(ch, lambda k, c: shapes[k % 2], 1.0, 0.48, bass_vel=1.2, top_vel=0.86, soft=0.2)
    parts["guitar"] = gt
    mix.add("guitar", strings.play("guitar", p(gt, "bd.gt", 0.004, 0.08), N), -21.0, at=-0.24, send=-13, bands=[("pk", 260, -1.0, 1.0)])

    bs = []
    for t0, _, a, b in _low(ch, 33, 47):
        bs += [Note(t0, 2.4, a, 0.62), Note(t0 + 3, 1.6, b, 0.42)]
    parts["bass"] = bs
    mix.add("bass", strings.play("bass", p(bs, "bd.bs", 0.004, 0.05), N), -23.0, send=-20, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 4.0, 0.7)])

    # クイーンの一跳び: 低い所から、和音をかけ上がって、上で着地
    jump = (
        "r:6 | r:3 A4:1' E5:1' A5:1' | G5:2' r:4 | r:3 G4:1' D5:1' G5:1' | F5:2' r:4 | r:3 F4:1' C5:1' F5:1' | E5:2' r:1 D5:1' B4:1' G#4:1' | E4:2' r:4 |"
        "r:6 | r:3 A4:1' C5:1' E5:1' | D5:2' r:4 | r:3 G4:1' B4:1' D5:1' | C5:2' r:1 A4:1' C5:1' F5:1' | E5:2' r:1 B4:1' D5:1' G#5:1' | A5:3 r:3 | r:6"
    )
    low = "A4:1' r:2 E4:1' r:2 | G4:1' r:2 D4:1' r:2 | F4:1' r:2 C5:1' r:2 | E5:1' r:2 B4:1' r:2 | A4:1' r:2 E5:1' r:2 | G5:1' r:2 D5:1' r:2 | F5:1' r:2 C5:1' r:2 | B4:1' r:2 G#4:1' r:2"
    md = melody(jump, P1, 0.58, 6) + melody(low, P6, 0.50, 6)
    parts["mandolin"] = md
    mix.add("mandolin", strings.play("mandolin", p(md, "bd.md", 0.006, 0.05), N), -21.5, at=0.24, send=-10)

    # 歌は、低めのクラリネット。登りはフランクの口笛
    cl = melody(SONG, P3, 0.52, 6)
    parts["clarinet"] = cl
    mix.add("clarinet", winds.line("clarinet", p(cl, "bd.cl", 0.009, 0.05), N), -22.5, at=0.10, send=-9)
    w = melody("C5:2 B4:1 C5:2' r:1 | D5:2 C5:1 D5:2' r:1 | E5:2 D5:1 E5:2' r:1 | r:6 | C5:2 B4:1 C5:2' r:1 | D5:2 C5:1 D5:2' r:1 | E5:2 D5:1 E5:2' r:1 | r:6", P5, 0.58, 6)
    parts["whistle"] = w
    mix.add("whistle", winds.line("whistle", p(w, "bd.wh", 0.010, 0.05), N), -23.0, at=0.18, send=-8)

    sh = [Note(t0 + k, 0.5, 60, v, "b" if k % 3 else "") for t0 in range(0, DUEL_END, 6) for k, v in enumerate((0.50, 0.26, 0.38, 0.44, 0.26, 0.40))]
    mix.add("shaker", perc.play("shaker", p(sh, "bd.sh", 0.003, 0.08), N, 0.36), -37.0, send=-16)
    kk = [Note(t0 + k, 0.5, 60, v, "k") for t0 in range(0, DUEL_END, 6) for k, v in ((0, 0.46), (3, 0.34))]
    mix.add("drum", perc.play("drum", p(kk, "bd.kk", 0.003, 0.06), N, -0.05), -34.0, send=-16)
    return Song("bari_duel", "Am", DUEL_BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=1.5, strong=3.0)


def duel_hot() -> Song:
    """重ねる熱い層。太鼓とタンバリン、刻む弦、歌を高く重ねるマンドリン。これだけでは曲にならなくてよい。"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(2.0))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.004, d=0.07: perform(ev, tempo, tag, t, d)

    mix.add("tambourine", perc.play("tambourine", p(_spin(range(0, DUEL_END, 6), 0.60), "bh.ta", 0.003, 0.08), N, 0.40), -28.5, send=-14)
    dr = []
    for i, t0 in enumerate(range(0, DUEL_END, 6)):
        dr += [Note(t0, 0.5, 60, 0.78), Note(t0 + 3, 0.5, 60, 0.60), Note(t0 + 2, 0.5, 60, 0.34, "k"), Note(t0 + 5, 0.5, 60, 0.44, "k")]
        if i % 8 == 7:  # 8小節の終わりは、なだれこむ
            dr += [Note(t0 + k, 0.4, 60, 0.42 + 0.07 * k) for k in (1, 2, 4, 5)]
    mix.add("drum", perc.play("drum", p(dr, "bh.dr", 0.003, 0.06), N, 0.0), -24.0, send=-16)

    # 刻む弦。2つずつのまとまりにずらして、足もとをゆらす
    va = voicings(ch, 57, 72, 3)
    os = []
    for (t0, _, _), v in zip(ch.items, va):
        os += [Note(t0 + k, 0.8, v[(0, 2, 1, 2, 0, 2)[k]], 0.62 * (1.0 if k in (0, 2, 4) else 0.72)) for k in range(6)]
    parts["ostinato"] = os
    mix.add("ostinato", strings.play("pizz", p(os, "bh.os", 0.004, 0.07), N), -23.0, at=0.28, send=-12)

    # 高い弦: 駆けこむ踊りの間じゅう、息をのむ長い音
    hi = melody("A5:12 | G5:12 | F5:12 | E5:12", P1, 0.50, 12) + melody("A5:12 | G5:12 | F5:6 E5:6 | A5:12", P2, 0.54, 12)
    hi += melody("C5:6 D5:6 | E5:12 | F5:6 G5:6 | G#5:12", P5, 0.66, 12)
    lo = melody("E5:12 | D5:12 | C5:12 | B4:12", P1, 0.46, 12) + melody("E5:12 | D5:12 | C5:6 B4:6 | E5:12", P2, 0.50, 12)
    lo += melody("A4:6 B4:6 | C5:12 | C5:6 D5:6 | E5:12", P5, 0.60, 12)
    parts["strings_high"], parts["strings_low"] = hi, lo
    mix.add("strings_high", winds.ensemble(p(hi + lo, "bh.hi", 0.008, 0.04), N, "bh.hi", players=5, attack=0.16, release=0.35, bright=0.0, trem=0.42), -24.0, send=-9)

    # 歌は、ふるえるマンドリン。前の半分は1オクターブ上、後ろの半分は、もとの高さで太く。さいごは、くるくる回って下りる
    tr = [n.moved(semis=12) if n.at < P4 else n for n in melody(SONG, P3, 0.66, 6)]
    parts["mandolin_trem"] = tr
    mix.add("mandolin_trem", _tremolo(tr, tempo, "bh.tr", N, 14.0), -21.5, at=-0.16, send=-10)
    turn = (
        "A5:1' E5:1' C5:1' A5:1' E5:1' C5:1' | G5:1' D5:1' B4:1' G5:1' D5:1' B4:1' | F5:1' C5:1' A4:1' F5:1' C5:1' A4:1' | E5:1' B4:1' G#4:1' E5:1' D5:1' B4:1' |"
        "C6:1' A5:1' E5:1' C6:1' A5:1' E5:1' | B5:1' G5:1' D5:1' B5:1' G5:1' D5:1' | A5:1' F5:1' C5:1' A5:1' F5:1' C5:1' | G#5:1' E5:1' D5:1' B4:1' D5:1' G#5:1'"
    )
    tn = melody(turn, P6, 0.66, 6)
    parts["mandolin_fill"] = tn
    mix.add("mandolin_fill", strings.play("mandolin", p(tn, "bh.tn", 0.005, 0.06), N), -20.5, at=-0.16, send=-11)

    late = _part(ch, P5, DUEL_END)
    stab = block(late, voicings(late, 57, 71, 3), [(2, 0.8, 1.0, "'"), (5, 0.8, 0.92, "'")], 0.62)
    parts["accordion_low"] = stab
    mix.add("accordion_stab", winds.accordion(p(stab, "bh.st"), N, reeds=(0.0, 9.0), seed="bh.st"), -26.0, at=0.10, send=-12)
    cl = [Note(t0 + k, 0.5, 60, v) for t0 in range(P6, DUEL_END, 6) for k, v in ((2, 0.50), (5, 0.60))]
    mix.add("clap", perc.play("clap", p(cl, "bh.cl", 0.005, 0.08), N, -0.35, 0.3), -31.0, send=-11)
    return Song("bari_duel_hot", "Am", DUEL_BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=1.5, strong=3.0)


# ---------------------------------------------------------------- 波


@sfx("bari_wave", -33, stereo=True, loop=16.0, kbps=42, out_sr=24000)
def bari_wave(k):
    """石の岸の、ゆっくりした波。ざあ、と寄せて、しゅわしゅわ引いていく。ときどき、遠くにかもめ。"""
    n = secs(16.0)
    th = _turn(n)
    flow = [(80, -16), (200, -6), (420, -2), (900, -3), (1800, -9), (3500, -18), (7000, -30), (12000, -44)]
    core = shaped_noise(n, rng("bari.sea"), flow)
    slow = 1 + 0.22 * np.sin(3 * th + 0.4) + 0.12 * np.sin(5 * th + 2.1)
    out = np.column_stack([(0.6 * core + 0.7 * shaped_noise(n, rng("bari.sea", c), flow)) * slow for c in range(2)]) * 0.018
    for i, (at, g, side) in enumerate(((0.5, 0.9, -0.35), (5.6, 0.7, 0.35), (10.4, 1.0, -0.05))):
        q = rng("bari.wave", i)
        m = secs(5.4)
        t = np.arange(m) / SR
        e = smoothstep(t / 1.5) * np.exp(-np.maximum(t - 1.5, 0) / 1.05)
        wash = sweep_noise(m, q, 480 + 1300 * e, 0.5) * e * (1 + 0.20 * wander(m, q, 9))
        wrap_place(out, pan(wash, side) * g * 0.19, secs(at))
        for _ in range(int(70 * g)):  # 引いていく泡
            b = 1.7 + abs(q.normal(0, 1.1))
            wrap_place(out, pan(_bubble(q, 600, 2600), side + q.uniform(-0.4, 0.4)) * min(q.exponential(0.035), 0.12) * g, secs(at + b))
    far = np.zeros((n, 2))
    for i, (at, cries, side) in enumerate(((3.6, 3, -0.6), (12.9, 2, 0.55))):
        wrap_place(far, pan(eq(_gull(rng("bari.gull", i), cries, 1120 + 90 * i), ("lp", 2600, 0.6)), side), secs(at))
    y = _settle(out, send=-17) + _settle(far, send=-8, room="far") * 0.050
    return _settle(y, ("hp", 110), ("pk", 3200, -2, 0.8), ("hs", 6500, -4))
