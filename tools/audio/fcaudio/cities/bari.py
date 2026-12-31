"""バーリの曲と波の音。どれも、ラの音が鳴りつづける上で動く。

ほかの街と聞きちがえないように、楽器から変えてある。**ギター・マンドリン・口笛・アコーディオンは、散歩の曲に使わない**（重なる層 _hot のマンドリンだけは、クイーンの役で残す）。
歩く曲（bari_walk）: 南の村祭りの、6/8 の速い踊り。太鼓とタンバリンが先に鳴りだし、袋笛の低い音がラとミを鳴らしつづけ、短い縦笛（チャルメラに似た木の笛）が踊る。
  音の並びは、ラ・シ♭・ド・レ・ミ・ファ・ソ。2つめが半音だけなので、海のむこうの街のように聞こえる。Do、Re、Mi と3段登る。
港の曲（bari_porto）: 夕方の、ゆっくりした4拍子。同じ3段を、ずっと長い息で登る。水のゆれは鉄琴（ビブラフォン）、歌はアコーディオン。
ルカとの一局（bari_duel と bari_duel_hot）: もとの曲は、マリンバが休まず走り、4つごとの強い音が6つの足どりとずれていく。鳴りつづけるラの低音、太鼓、チェロ。
  縦笛が、とつぜん1オクターブ跳び上がる（クイーンが飛び出す）。盤が熱くなるほど、_hot の太鼓・タンバリン・弦・ふるえるマンドリンが重なる。2つは、長さも小節も和音も同じ。
6/8 の曲は、8分音符を1拍と数えて書く（1小節 = 6拍）。
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

from .. import mallets, perc, strings, winds
from ..arrange import block, low_line, voicings
from ..catalog import Track
from ..core import SR, eq, pan, rng, secs, shaped_noise, smoothstep, wander
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, perform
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


def _shawm_curve(f):
    """木の短い縦笛（2枚リード）。もとの高さはやせていて、1.2 kHz と 2.9 kHz のあたりが、鼻にかかって鳴る"""
    return -1.6 * np.log2(f / 300) + winds._peaks(f, (1250, 15, 0.30), (2900, 16, 0.24)) - 10 * np.log10(1 + (f / 4600) ** 5)


def _bag_curve(f):
    """袋笛の、鳴りっぱなしの低い管。こもった、ざらっとした音"""
    return -4.0 * np.log2(f / 200) + winds._peaks(f, (520, 11, 0.30), (1300, 7, 0.26)) - 10 * np.log10(1 + (f / 2600) ** 4)


winds.PRESETS["shawm"] = dict(
    table=winds._resonant(55, 86, 26, _shawm_curve), attack=0.018, release=0.045, vib=12, vrate=5.6, scoop=-45, glide=0.018, soft=-3.0, swell=3.0, noise=0.010, chiff=0.05, dip=0.35,
    air=(("bp", 2000, 0.6), ("hs", 5000, -6)), body=(("hp", 220), ("hs", 5200, -4)),
)  # fmt: skip
winds.PRESETS["bag"] = dict(
    table=winds._resonant(33, 70, 30, _bag_curve), attack=0.30, release=0.30, vib=0, vrate=5.0, scoop=0, glide=0.02, soft=-2.0, swell=0.0, noise=0.012, chiff=0.0, dip=0.9,
    air=(("bp", 1100, 0.6), ("hs", 4000, -6)), body=(("hp", 70), ("hs", 4500, -4)),
)  # fmt: skip


def _drone(spans, pitches, tempo, tag, n, vel=0.6):
    """袋笛の低音。管が2本ずつ、わずかにずれて、うなる"""
    out = np.zeros(n)
    for i, q in enumerate(pitches):
        for k in range(2):
            out += winds.line("bag", perform([Note(a, b - a, q, vel) for a, b in spans], tempo, f"{tag}{i}{k}", 0.0, 0.0), n, seed=f"{tag}{i}{k}")
    return out


def _part(ch, a, b):
    return Changes([x for x in ch.items if a <= x[0] < b])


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


# 踊りの節。Do・Re・Mi の3段を、足を踏みならして登る。1段ごとに、ころがり下りて息をつく
DANCE = (
    "C5:1' C5:1' Bb4:1' C5:3 | A4:1' Bb4:1' C5:1' A4:2 r:1 | D5:1' D5:1' C5:1' D5:3 | Bb4:1' C5:1' D5:1' Bb4:2 r:1 |"
    "E5:1' E5:1' D5:1' E5:3 | F5:1_ E5:1_ D5:1 E5:2 r:1 | F5:1' E5:1' D5:1' C5:1' D5:1' Bb4:1' | A4:4 r:2"
)
DANCE_LOW = (
    "A4:1' A4:1' G4:1' A4:3 | F4:1' G4:1' A4:1' E4:2 r:1 | Bb4:1' Bb4:1' A4:1' Bb4:3 | G4:1' A4:1' Bb4:1' G4:2 r:1 |"
    "C5:1' C5:1' Bb4:1' C5:3 | D5:1_ C5:1_ Bb4:1 C5:2 r:1 | D5:1' C5:1' Bb4:1' A4:1' Bb4:1' G4:1' | E4:4 r:2"
)
CALL = (
    "A5:3> G5:1 F5:1 E5:1 | F5:1' E5:1' D5:1' E5:2 r:1 | G5:3> F5:1 E5:1 D5:1 | E5:1' D5:1' C5:1' D5:2 r:1 |"
    "F5:1' E5:1' D5:1' F5:1' E5:1' D5:1' | D5:1' C5:1' Bb4:1' D5:1' C5:1' Bb4:1' | Bb4:2 C5:1 D5:1' C5:1' Bb4:1' | A4:4 r:2"
)
CALL_LOW = (
    "E5:3 E5:1 D5:1 C5:1 | D5:1' C5:1' Bb4:1' C5:2 r:1 | D5:3 D5:1 C5:1 Bb4:1 | C5:1' Bb4:1' A4:1' Bb4:2 r:1 |"
    "D5:1' C5:1' Bb4:1' D5:1' C5:1' A4:1' | Bb4:1' A4:1' G4:1' Bb4:1' A4:1' G4:1' | G4:2 A4:1 Bb4:1' A4:1' G4:1' | E4:4 r:2"
)
CH_DANCE = "Am | Am | Bb/A | Gm/A | Am | Am | Bb/A | Am"
CH_CALL = "Am | Am | Gm/A | Gm/A | Dm/A | Bb/A | Gm/A | Am"


def walk() -> Song:
    bar, bpm = 6, 336
    I, A, B, C, A2, B2, end = (48 * i for i in range(7))
    tempo = Tempo(bpm, end)
    ch = Changes.parse("Am | Am | Am | Am | Am | Am | Am | Am", bar, I)
    ch += Changes.parse(CH_DANCE, bar, A) + Changes.parse(CH_CALL, bar, B) + Changes.parse("Am | Am | Am | Am | Bb/A | Bb/A | Am | Am", bar, C)
    ch += Changes.parse(CH_DANCE, bar, A2) + Changes.parse(CH_CALL, bar, B2)
    mix = Mix(tempo.samples, secs(2.0))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.004, d=0.07: perform(ev, tempo, tag, t, d)

    # ---------------------------------------------------- 袋笛の低音。ラとミが、ずっと鳴っている
    mix.add("drone", _drone([(I + 12, C), (C + 24, end)], (45, 52, 57), tempo, "bw.dr", N), -23.5, at=-0.12, send=-13)

    # ---------------------------------------------------- 縦笛: ひとりで踊り、もどったら2本で
    sh = melody(DANCE, A, 0.66, bar) + melody(CALL, B, 0.70, bar) + melody(DANCE, A2, 0.70, bar) + melody(CALL, B2, 0.74, bar)
    # ひとやすみは、太鼓のあいまに、低い所でぽつぽつ
    sh += melody("r:6 | r:3 A4:1' Bb4:1' A4:1' | r:6 | r:3 C5:1' Bb4:1' A4:1' | r:6 | r:3 D5:1' C5:1' Bb4:1' | r:3 C5:1' Bb4:1' G4:1' | A4:4 r:2", C, 0.56, bar)
    parts["shawm"] = sh
    mix.add("shawm", winds.line("shawm", p(sh, "bw.sh", 0.006, 0.06), N), -21.5, at=0.16, send=-11)
    s2 = melody(DANCE_LOW, A2, 0.58, bar) + melody(CALL_LOW, B2, 0.60, bar)
    parts["shawm_low"] = s2
    mix.add("shawm_low", winds.line("shawm", p(s2, "bw.s2", 0.009, 0.06), N), -26.5, at=-0.34, send=-10)

    # ---------------------------------------------------- 太鼓: ドン・ツク・ドコ。踊りの芯
    dr, rim, cl = [], [], []
    for i, t0 in enumerate(range(0, end, bar)):
        v = 0.62 if t0 < B or t0 >= A2 else 0.56
        dr += [Note(t0, 0.5, 60, v), Note(t0 + 2, 0.4, 60, v * 0.55), Note(t0 + 3, 0.5, 60, v * 0.86)]
        rim += [Note(t0 + k, 0.3, 60, v * g, "k") for k, g in ((1, 0.56), (4, 0.70), (5, 0.92))]
        if i % 4 == 3:
            dr += [Note(t0 + 4, 0.3, 60, v * 0.76), Note(t0 + 5, 0.3, 60, v * 0.94)]
        if i % 8 == 7:
            rim += [Note(t0 + k + 0.5, 0.2, 60, v * 0.70, "k") for k in (3, 4, 5)]
    for t0 in [*range(C, A2, bar), *range(B2, end, bar)]:  # 輪になった手拍子は、足どりと食いちがう 2・2・2
        cl += [Note(t0 + k, 0.4, 60, g) for k, g in ((0, 0.46), (2, 0.38), (4, 0.42))]
    q = lambda ev, tag: perform(ev, tempo, tag, 0.004, 0.07)
    mix.add("drum", perc.play("drum", q(dr, "bw.dm"), N, 0.0), -23.5, send=-15)
    mix.add("rim", perc.play("drum", q(rim, "bw.rm"), N, 0.26), -28.0, send=-13)
    ta = _spin([t for t in range(I + 24, end, bar) if not C <= t < C + 24], 0.52)
    mix.add("tambourine", perc.play("tambourine", q(ta, "bw.ta"), N, 0.38), -26.0, send=-14)
    mix.add("clap", perc.play("clap", q(cl, "bw.cl"), N, -0.35, 0.3), -32.0, send=-10)
    return Song("bari_walk", "Am", bpm, tempo, mix, ch, parts, bus_bands=(("hp", 45, 0.7), ("pk", 200, 2.0, 0.8), ("pk", 560, -4.5, 0.8), ("hs", 5500, 1.5, 0.6)), room_gain=0.0, strong=3.0)


def porto() -> Song:
    """夕方の港。水のゆれは鉄琴、歌はアコーディオン。後ろの半分は、遠い縦笛が受ける。"""
    bar, bpm = 4, 76
    A, B, end = 0, 32, 64
    tempo = Tempo(bpm, end)
    ch = Changes.parse("Am | Fmaj7 | C/E | G | Dm7 | Am/C | Fmaj7 | E7sus4 E7", bar, A)
    ch += Changes.parse("Fmaj7 | C/E | Dm7 | Am7 | Fmaj7 | G | Am | E7sus4 E7", bar, B)
    mix = Mix(tempo.samples, secs(2.6))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.010, d=0.06: perform(ev, tempo, tag, t, d)

    # 水のゆれ: 2つずつ寄せては返す、鉄琴の和音
    vb = []
    for (t0, d, _), v in zip(ch.items, voicings(ch, 57, 76, 4)):
        steps = [(0, (0, 2)), (1.5, (1, 3))] if d >= 4 else [(0, (0, 2, 3))]
        vb += [Note(t0 + t, d - t, v[k], 0.52 if t == 0 else 0.42) for t, ks in steps for k in ks]
    parts["vibes"] = vb
    mix.add("vibes", mallets.play("vibes", p(vb, "bp.vb", 0.010), N, center=68), -20.5, at=-0.10, send=-9)

    # 歌: Do……Re……Mi……。1段ごとに、長くとまって海を見る
    sg = melody("r:1 C5:2_ A4:1 | C5:3 r:1 | r:1 D5:1_ C5:1_ D5:1 | D5:3 r:1 | r:1 E5:2_ D5:1 | E5:3 r:1 | r:1 C5:1 A4:1 C5:1 | B4:2 G#4:1 r:1", A, 0.60, bar)
    parts["accordion"] = sg
    mix.add("accordion", winds.accordion(p(sg, "bp.sg", 0.012, 0.05), N, reeds=(0.0, 7.0), octave=0.35, bright=-1.5, seed="bp.sg"), -22.5, at=0.18, send=-8)
    tr = melody("A4:3_ C5:1 | G4:3 E4:1 | F4:2_ A4:2 | G4:3 r:1 | C5:3_ E5:1 | D5:2_ B4:2 | C5:4 | B4:2_ G#4:1 r:1", B, 0.48, bar)
    parts["shawm"] = tr
    mix.add("shawm", winds.line("shawm", p(tr, "bp.tr", 0.012, 0.05), N), -26.5, at=-0.30, send=-3, bands=[("lp", 3200, 0.7)])

    pad = [Note(t0, d, q, 0.36) for (t0, d, _), vv in zip(ch.items, voicings(ch, 52, 67, 3)) for q in vv]
    parts["pad"] = pad
    mix.add("pad", winds.accordion(p(pad, "bp.ac", 0.012, 0.04), N, reeds=(0.0, 6.0), bright=-2.0, seed="bp.ac"), -28.0, at=0.12, send=-7)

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
    """もとの曲。静かだが、足もとが止まらない。低いラが鳴りつづけるので、和音が変わるたびに、こすれる。"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(2.0))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.004, d=0.07: perform(ev, tempo, tag, t, d)
    hush = lambda t0: t0 % 48 == 42 and t0 < P6  # 8小節の終わりは、太鼓が消えて、息をのむ

    mix.add("drone", _drone([(P1, P3), (P3, P5), (P5, DUEL_END)], (45, 52), tempo, "bd.dr", N), -24.5, at=-0.10, send=-14)

    # マリンバ: 休まず走る。強い音は4つごとなので、6つの足どりと、いつもずれている
    mb = []
    for (t0, _, _), v in zip(ch.items, voicings(ch, 57, 72, 3)):
        for k in range(6):
            g = int(t0 + k) % 8
            hit = g % 4 == 0
            mb.append(Note(t0 + k, 0.8, v[2] if g == 0 else v[1] if g == 4 else v[0], 0.66 if hit else 0.40))
    parts["marimba"] = mb
    mix.add("marimba", mallets.play("marimba", p(mb, "bd.mb", 0.003, 0.06), N, center=66), -20.5, at=0.10, send=-14)

    bs = [Note(t0 + k, w, a, g) for t0, _, a, _ in low_line(ch, lo=33, hi=47) for k, w, g in ((0, 1.4, 0.66), (3, 0.9, 0.44), (5, 0.8, 0.52)) if not (hush(t0) and k)]
    parts["bass"] = bs
    mix.add("bass", strings.play("bass", p(bs, "bd.bs", 0.004, 0.05), N), -23.0, send=-20, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 4.0, 0.7)])

    # 縦笛: 低い所で、半音をゆらゆら。そこから、とつぜん跳び上がる（クイーン）
    snake = (
        "A4:1' Bb4:1' A4:1' G#4:1' A4:1' r:1 | r:3 A4:1' E5:1' A5:1'> | G5:2' r:4 | r:6 | A4:1' Bb4:1' A4:1' G4:1' F4:1' r:1 | r:3 F4:1' C5:1' F5:1'> | E5:2' r:4 | r:6 |"
        "A4:1' Bb4:1' A4:1' C5:1' A4:1' r:1 | r:3 A4:1' E5:1' A5:1'> | G5:2' r:4 | r:3 G4:1' D5:1' G5:1'> | F5:2' r:1 F4:1' C5:1' F5:1' | E5:2' r:1 B4:1' D5:1' G#5:1'> | A5:2' r:4 | r:6"
    )
    fall = "A5:2' r:4 | G5:2' r:4 | F5:2' r:1 E5:1' F5:1' E5:1' | G#4:1' B4:1' D5:1' E5:2' r:1 | A5:2' r:1 G5:1' A5:1' G5:1' | G5:2' r:1 F5:1' G5:1' F5:1' | F5:2' r:1 E5:1' F5:1' E5:1' | E5:1' D5:1' B4:1' G#4:2' r:1"
    sh = melody(snake, P1, 0.60, 6) + melody("C5:2_ B4:1_ C5:3 | r:6 | D5:2_ C5:1_ D5:3 | r:6 | E5:2_ D5:1_ E5:3 | F5:2_ E5:1_ F5:3 | G#5:6_ | G#5:4 r:2", P5, 0.66, 6) + melody(fall, P6, 0.62, 6)
    parts["shawm"] = sh
    mix.add("shawm", winds.line("shawm", p(sh, "bd.sh", 0.005, 0.05), N), -23.5, at=0.22, send=-10)

    # 歌は、低いチェロ
    ce = melody(SONG, P3, 0.60, 6, -12)
    parts["cello"] = ce
    mix.add("cello", winds.line("cello", p(ce, "bd.ce", 0.009, 0.05), N), -21.5, at=-0.18, send=-10)

    kk = [Note(t0 + k, 0.5, 60, g, a) for t0 in range(0, DUEL_END, 6) if not hush(t0) for k, g, a in ((0, 0.62, "h"), (2, 0.36, "k"), (3, 0.40, "h"), (5, 0.50, "h"))]
    mix.add("drum", perc.play("drum", p(kk, "bd.kk", 0.003, 0.06), N, 0.0), -26.5, send=-15)
    return Song("bari_duel", "Am", DUEL_BPM, tempo, mix, ch, parts, bus_bands=(("hp", 45, 0.7), ("pk", 320, -1.0, 0.8), ("pk", 2400, 1.0, 0.7)), room_gain=1.0, strong=3.0)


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
