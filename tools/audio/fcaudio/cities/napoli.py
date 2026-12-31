"""ナポリの曲と、海と鈴の音。どれも調は♭1つ（ヘ長調と、そのとなりのニ短調）。

ほかの街と聞きちがえないように、楽器から変えてある。**ギター・口笛・タンバリンは使わない。**主役は、街角の手回しピアノ（わざと少し狂った弦が、うなる）と、ふるえるマンドリンの歌。
歩く曲（napoli_walk）: 4拍子の、ゆっくり揺れる歌。伴奏は、低い音が「1・2裏・3・4」と打つ、南の港の歌の足どり。
  はじめは手回しピアノがひとりで歌い（節の長い音が、Fa・Sol・La・Si♭ と4段登る）、まん中は短調で、窓の下のマンドリンの二重奏。もどったら、いっしょに歌う。
卵城の曲（napoli_ovo）: 夕方の、ゆっくりした舟歌。ハープの波に、クラリネット。
ファビオとの一局（napoli_duel と napoli_duel_hot）: もとの曲は、手回しピアノの低い弦が 3+3+2 で石を積み、上で同じ音がふるえつづける。
  まん中は、低い音が Re から1段ずつ登って壁になり、いちばん上の Do# で止まってから、反撃に出る。盤が熱くなるほど、_hot の大太鼓・ホルン・高い弦・ふるえるマンドリンが重なる。2つは、長さも小節も和音も同じ。
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

from .. import mallets, perc, strings, winds
from ..arrange import low_line, voicings
from ..catalog import Track
from ..core import SR, db, eq, hz, lufs, pan, place, rng, secs, shaped_noise, smoothstep, wander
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


# ---------------------------------------------------------------- 手回しピアノ


def _tine(pitch, dur, vel, r):
    """手回しピアノの1音。木の小槌が、少しずつ狂った3本の弦を打つ。フェルトがうすいので、かたく明るい。"""
    f0 = float(hz(pitch))
    n = secs(min(dur, 2.6) + 0.45)
    t0 = float(np.interp(pitch, [36, 50, 62, 74, 88], [5.0, 3.6, 2.4, 1.5, 0.8]))
    out = np.zeros(n)
    wide = float(np.interp(pitch, [40, 60, 84], [3.0, 7.0, 9.0]))  # うなりは、高い音ほど速すぎないように
    for cents, g in ((-wide, 0.40), (0.0, 0.50), (wide * 1.15, 0.40)):
        f = f0 * 2 ** ((cents + r.normal(0, 0.6)) / 1200)
        p = strings._pulse(SR / f, 0.13, 1500 + 2600 * vel + f, 0.03, r, noise_ms=2.0)
        out += g * strings.ring(f, n, [(int(r.uniform(0, 0.0008) * SR), p)], t0=t0, th=0.34, fh=3000, planes=((0.0, 0.45, 0.72), (0.3, 1.4, 0.28)), off=secs(min(dur, 2.6)), t_off=0.12)
    k = secs(0.030)
    t = np.arange(k) / SR
    place(out, eq(r.standard_normal(k) * np.exp(-t / 0.005), ("bp", 1100, 0.7)), 0, 0.16 * vel)  # 小槌の「コッ」
    return out * 10 ** ((vel - 1) * 18 / 20)


@lru_cache(maxsize=None)
def _tine_level(pitch):
    return db((-20.0 - lufs(strings.through("harp", _tine(pitch, 0.7, 0.7, rng("pianino", "level", pitch)))[: secs(0.6)])) * 0.85)


def pianino(events, n):
    dry = np.zeros(n)
    for i, e in enumerate(events):
        place(dry, _tine(e.pitch, e.dur * (0.5 if "'" in e.art else 0.98), e.vel, rng("pianino", i, e.pitch, round(e.t, 4))), secs(e.t), _tine_level(e.pitch))
    return eq(strings.through("harp", dry), ("hp", 60, 0.7), ("pk", 480, -5.0, 0.7), ("pk", 2050, 6.0, 0.6), ("hs", 4800, -4))


def _roll(notes, unit=0.25, least=0.9):
    """手回しピアノの、長い音の弾き方: 同じ音を、細かく打ちつづける"""
    out = []
    for x in notes:
        if x.dur < least:
            out.append(x)
            continue
        k = int(round(x.dur / unit))
        out += [Note(x.at + j * unit, unit, x.pitch, x.vel * (1.0 if j == 0 else 0.66 + 0.10 * (j % 2 == 0)), "_") for j in range(k)]
    return out


# 街角の歌。長い音が、Fa・Sol・La・Si♭ と4段登り、ころがるように下りてくる
CANTO = (
    "r:.5 C5:.5 F5:2 E5:.5 F5:.5 | r:.5 C5:.5 G5:2 F5:.5 G5:.5 | r:.5 F5:.5 A5:2 G5:.5 A5:.5 | r:.5 F5:.5 Bb5:2 A5:.5 Bb5:.5 |"
    "D6:1.5 C6:.5 Bb5:1 G5:1 | C6:1.5 Bb5:.5 G5:1 E5:1 | A5:1.5 G5:.5 F5:1 C5:1 | E5:1 G5:1 Bb4:1 r:1"
)
# 窓の下の歌（ヘ短調）。上の声と、下の声
SONG_1 = "C5:3_ Ab4:1 | Db5:2_ Bb4:2 | G4:2_ Bb4:1 E4:1 | F4:3 r:1 | F5:3_ Ab5:1 | Db5:2_ Bb4:1 F4:1 | E5:3_ G5:1 | Bb5:3 r:1"
SONG_2 = "Ab4:3_ F4:1 | Bb4:2_ F4:2 | E4:2_ G4:1 C4:1 | Ab3:3 r:1 | Db5:3_ F5:1 | Bb4:2_ F4:1 Db4:1 | Bb4:3_ E5:1 | G5:3 r:1"


def walk() -> Song:
    bar, bpm = 4, 88
    A, B, A2, end = 0, 32, 64, 96
    tempo = Tempo(bpm, end)
    main = "F | C7 | F | Bb | Gm | C7 | F | C7"
    ch = Changes.parse(main, bar, A) + Changes.parse("Fm | Bbm | C7 | Fm | Db/F | Bbm | C7 | C7", bar, B) + Changes.parse(main, bar, A2)
    mix = Mix(tempo.samples, secs(2.4))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.006, d=0.06: perform(ev, tempo, tag, t, d)

    # ---------------------------------------------------- 手回しピアノの右手: 節。長い音は、同じ音を打ちつづける
    canto = melody(CANTO, A, 0.70, bar) + melody(CANTO, A2, 0.64, bar)
    parts["pianino"] = canto
    mix.add("pianino", pianino(p(_roll(canto), "nw.rh", 0.005), N), -19.5, at=0.10, send=-12)
    # 左手: 「1・2裏・3・4」の揺れる足どり。まん中は、和音をひとつずつ、そっとくずす
    lh = []
    for (t0, _, a, b, _), v in zip(_fifths(ch, 41, 54), voicings(ch, 57, 70, 3)):
        if B <= t0 < A2:
            lh += [Note(t0, 3.8, a, 0.50)] + [Note(t0 + 0.5 + 0.5 * k, 1.4, v[q], 0.36) for k, q in enumerate((0, 1, 2, 1, 2, 1))]
        else:
            lh += [Note(t0, 1.4, a, 0.64), Note(t0 + 1.5, 0.45, b, 0.50), Note(t0 + 2, 0.9, a, 0.54), Note(t0 + 3, 0.9, b, 0.52)]
            lh += [Note(t0 + k, 0.4, q, g, "'") for k, g in ((1, 0.34), (1.5, 0.46), (3, 0.44)) for q in v]
    parts["pianino_low"] = lh
    mix.add("pianino_low", pianino(p(lh, "nw.lh", 0.005), N), -23.0, at=-0.14, send=-13)

    # ---------------------------------------------------- 窓の下の歌: ふるえるマンドリン2本
    for key, text, v, lv, at in (("trem_1", SONG_1, 0.62, -20.0, 0.24), ("trem_2", SONG_2, 0.50, -23.5, -0.28)):
        parts[key] = melody(text, B, v, bar)
        mix.add(key, _tremolo(parts[key], tempo, "nw." + key, N), lv, at=at, send=-9)
    # もどったら、マンドリンも同じ歌を、1オクターブ下でうたう。ピアノは飾りにまわる
    back = [x.moved(semis=-12) for x in melody(CANTO, A2, 0.66, bar)]
    parts["trem_3"] = back
    mix.add("trem_3", _tremolo(back, tempo, "nw.t3", N), -21.0, at=-0.24, send=-9)
    # 弦: うしろの敷物。まん中から
    pad = [Note(t0, d, q, 0.40) for (t0, d, _), vv in zip(_part(ch, B, end).items, voicings(_part(ch, B, end), 53, 67, 3)) for q in vv]
    parts["pad"] = pad
    mix.add("pad", winds.ensemble(p(pad, "nw.pd", 0.010, 0.04), N, "nw.pd", attack=0.5, release=0.6, bright=-2.0), -26.5, send=-9)
    # クラリネット: もどった所で、下の返事
    cl = melody("r:4 | r:4 | r:4 | r:4 | Bb4:2_ D5:2 | C5:2_ Bb4:2 | A4:3 r:1 | G4:2 E4:1 r:1", A2, 0.50, bar)
    parts["clarinet"] = cl
    mix.add("clarinet", winds.line("clarinet", p(cl, "nw.cl", 0.010, 0.05), N), -25.5, at=0.34, send=-9)

    bs = []
    for t0, _, a, b, _ in _fifths(ch, 29, 43):
        bs += [Note(t0, 1.4, a, 0.60), Note(t0 + 2, 1.6, a if B <= t0 < A2 else b, 0.46)]
    parts["bass"] = bs
    mix.add("bass", strings.play("bass", p(bs, "nw.bs", 0.005, 0.05), N), -24.0, send=-22, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 2.5, 0.7)])
    # カスタネットのような木片だけ。太鼓もタンバリンも、鳴らさない
    wd = [Note(t0 + k, 0.3, 60, g, a) for t0 in [*range(A + 16, B, 4), *range(A2, end, 4)] for k, g, a in ((1.5, 0.44, "l"), (1.75, 0.30, "l"), (3, 0.40, ""))]
    mix.add("wood", perc.play("wood", perform(wd, tempo, "nw.wd", 0.004, 0.08), N, 0.36), -35.0, send=-11)
    return Song("napoli_walk", "F", bpm, tempo, mix, ch, parts, bus_bands=(("hp", 40, 0.7), ("pk", 430, -4.5, 0.7), ("pk", 2050, 4.0, 0.7), ("hs", 4500, -4.0, 0.6)), room_gain=1.5)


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
# まん中は、低い音が Re・Mi・Fa・Sol・Si♭・Do・Do# と、1段ずつ登る
DUEL_CHORDS = "Dm | Dm | Bb | A7 | Dm | Gm | A7 | Dm |" "Dm | C/E | F | Gm | Gm/Bb | F/C | A7/C# | A7 |" "Dm | Dm | Gm | Gm | Bb | C | A7 | A7"
STONES = "D3:3.5 F3:.5 | A3:3 r:1 | Bb3:2 F3:1 D3:1 | E3:3 r:1 | F3:3.5 A3:.5 | Bb3:3 r:1 | A3:2 G3:1 E3:1 | D3:3 r:1"
STRIKE = "D5:.5' r:.5 D5:.5' F5:.5' A5:1' r:1 | r:4 | G4:.5' r:.5 G4:.5' Bb4:.5' D5:1' r:1 | r:4 | D5:.5' r:.5 D5:.5' F5:.5' Bb5:1' r:1 | C5:.5' r:.5 C5:.5' E5:.5' G5:1' r:1 | C#5:.5' r:.5 C#5:.5' E5:.5' A5:1' r:1 | r:4"
DRUM_OF = {"D": "d", "A": "a", "G": "g", "C": "c", "F": "f", "B": "f"}


@lru_cache(maxsize=1)
def _duel():
    return Tempo(DUEL_BPM, DUEL_END), Changes.parse(DUEL_CHORDS, 4)


def duel() -> Song:
    """もとの曲。低い弦を小槌で打つ、せまい刻み。上では、同じ音が、ふるえたまま動かない。"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(2.0))
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.004, d=0.06: perform(ev, tempo, tag, t, d)
    lows = low_line(ch, lo=38, hi=50)

    # 石を積む刻み（3+3+2）。3つめの石だけ、半音ずれて、また戻る。8小節の終わりは、頭だけ打って止まる
    st = []
    for i, (t0, _, a, c) in enumerate(lows):
        if i % 8 == 7:
            st += [Note(t0, 2.4, a, 0.78), Note(t0, 2.4, a + 12, 0.60)]
            continue
        peek = a + (1 if i % 2 == 0 else -1)
        for k, q, g in ((0, a, 1.0), (0.5, a, 0.52), (1, a, 0.60), (1.5, a, 0.92), (2, a, 0.54), (2.5, a, 0.60), (3, peek, 0.90), (3.5, a, 0.62)):
            st += [Note(t0 + k, 0.44, q, 0.72 * g), Note(t0 + k, 0.44, q + 12, 0.56 * g)]
    parts["pianino_low"] = st
    mix.add("pianino_low", pianino(p(st, "nd.st", 0.003), N), -19.5, at=-0.08, send=-15)

    # ふるえつづける、上の1音。半音ずつ、せまってくる
    al = melody("A5:8 | A5:4 Bb5:4 | A5:8 | Bb5:4 r:4", W1, 0.46, 8) + melody("A5:4 G5:4 | A5:4 Bb5:4 | Bb5:4 C6:4 | C#6:7 r:1", W2, 0.50, 8)
    parts["pianino"] = al
    mix.add("pianino", pianino(p(_roll(al, 0.25), "nd.al", 0.004), N), -26.0, at=0.30, send=-9)

    bs = []
    for i, (t0, _, a, _) in enumerate(low_line(ch, lo=28, hi=43)):
        bs += [Note(t0, 1.4, a, 0.68)] + ([] if i % 8 == 7 else [Note(t0 + 1.5, 1.3, a, 0.52), Note(t0 + 3, 0.9, a, 0.56)])
    parts["bass"] = bs
    mix.add("bass", strings.play("bass", p(bs, "nd.bs", 0.004, 0.05), N), -22.5, send=-20, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 4.0, 0.7)])

    # 石を積む低い歌（チェロ）。壁の上の見張り（クラリネット）。反撃は、手回しピアノの右手
    ce = melody(STONES, W1, 0.64, 4)
    parts["cello"] = ce
    mix.add("cello", winds.line("cello", p(ce, "nd.ce", 0.008, 0.05), N), -21.5, at=0.16, send=-10)
    cl = city_hook(RANKS_HERE, W2, 0.52, IN_F - 12) + melody("D5:2 Bb4:1 G4:1 | A4:3 r:1 | C#5:2 E5:2 | A4:3 r:1", W2 + 16, 0.56, 4)
    cl += melody("r:4 | A4:2 F4:2 | r:4 | Bb4:2 G4:2 | r:4 | r:4 | r:4 | E4:2 G4:2", W3, 0.52, 4)
    parts["clarinet"] = cl
    mix.add("clarinet", winds.line("clarinet", p(cl, "nd.cl", 0.009, 0.05), N), -23.0, at=0.02, send=-9)
    sk = melody(STRIKE, W3, 0.62, 4)
    parts["strike"] = sk
    mix.add("strike", pianino(p(sk, "nd.sk", 0.005), N), -22.0, at=0.26, send=-11)

    # 石の「ゴッ」と、心音
    dr = [Note(t0 + k, 0.5, 60, v, a) for i, t0 in enumerate(range(0, DUEL_END, 4)) for k, v, a in ((0, 0.64, "h"), (1.5, 0.44, "h"), (3, 0.50, "h")) if not (i % 8 == 7 and k)]
    mix.add("drum", perc.play("drum", p(dr, "nd.dr", 0.003), N, 0.0), -25.5, send=-15)
    wd = [Note(t0 + 3, 0.3, 60, 0.44, "l") for i, t0 in enumerate(range(0, DUEL_END, 4)) if i % 8 != 7]
    mix.add("wood", perc.play("wood", p(wd, "nd.wd", 0.003), N, 0.34), -34.0, send=-8)
    return Song("napoli_duel", "Dm", DUEL_BPM, tempo, mix, ch, parts, bus_bands=(("hp", 38, 0.7), ("pk", 320, -1.0, 0.8), ("pk", 1300, 1.0, 0.7), ("hs", 4500, -1.0, 0.6)), room_gain=1.0)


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
