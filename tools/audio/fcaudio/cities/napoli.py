"""ナポリの曲と、海と鈴の音。

曲: マンドリン2本の掛け合い。1本目が Do、Re、Mi、Fa と4段登り、2本目がころころと下りて返す。
ひとやすみは、窓の下で歌うような、ふるえる長い音の二重奏。さいごはタンバリンといっしょに、みんなの輪になる。
（A 掛け合い 8 → B 窓の下の歌 8 → A' みんなで 8 → C ベースのまね 4）
"""

from __future__ import annotations

import numpy as np

from .. import mallets, perc, strings, winds
from ..arrange import block, low_line, pick, strum, voicings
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

BGM = (Track("napoli_walk", "napoli", "walk", gain=0.72, quality=7.5, out_sr=24000),)

BAR = 4
BARS = 28
BPM = 118
RANKS_HERE = 4  # ナポリで登れる段の数

CH_A = "C | G/B | C/E | F | Dm7 | G | C/E | F G"
CH_B = "Am | Dm | E7 | Am | F | C/E | Dm7 | G7"
CH_C = "C | F | Dm7 | G7"

# 2本目の返事（4小節で、下り坂）
ANSWER = "A5:.5' F5:.5' D5:.5' F5:.5' A5:.5' F5:.5' D5:1' | B5:.5' G5:.5' D5:.5' G5:.5' B5:.5' A5:.5' G5:1' | G5:.5' E5:.5' C5:.5' E5:.5' G5:1' E5:1' | A5:.5' F5:.5' C5:.5' F5:.5' D5:.5' B4:.5' G4:1'"
# 窓の下の歌。上の声と、3度下の声
SONG_1 = "E5:2_ C5:1_ E5:1 | F5:3 E5:.5_ D5:.5 | E5:2_ G#4:1_ B4:1 | A4:3 r:1 | A5:2_ G5:1_ F5:1 | G5:2_ E5:2 | F5:1.5_ E5:.5_ D5:1_ C5:1 | B4:2.5 r:1.5"
SONG_2 = "C5:2_ A4:1_ C5:1 | D5:3 C5:.5_ A4:.5 | B4:2_ E4:1_ G#4:1 | E4:3 r:1 | F5:2_ E5:1_ C5:1 | E5:2_ C5:2 | D5:1.5_ C5:.5_ A4:1_ A4:1 | G4:2.5 r:1.5"


def walk() -> Song:
    tempo = Tempo(BPM, BAR * BARS, swing=0.56)
    A, B, A2, C = 0, 32, 64, 96
    ch = Changes.parse(CH_A, BAR, A) + Changes.parse(CH_B, BAR, B) + Changes.parse(CH_A, BAR, A2) + Changes.parse(CH_C, BAR, C)
    sec = lambda a, b: Changes([x for x in ch.items if a <= x[0] < b])
    mix = Mix(tempo.samples, secs(2.2))
    N = mix.n
    parts = {}

    # ---------------------------------------------------- マンドリン1: 4段登る
    m1 = city_hook(RANKS_HERE, A, 0.68) + city_hook(RANKS_HERE, A2, 0.72)
    m1 += melody("C5:.5' E5:.5' G5:1' r:2 | r:4 | D5:.5' F5:.5' A5:1' r:2 | r:4", C, 0.60, BAR)
    parts["mandolin"] = m1
    mix.add("mandolin", strings.play("mandolin", perform(m1, tempo, "n.m1", 0.008, 0.05), N), -21.0, at=0.30, send=-11)
    # 口笛は、にぎやかな所だけ、そっと重なる
    w = city_hook(RANKS_HERE, A2, 0.60)
    parts["whistle"] = w
    mix.add("whistle", winds.line("whistle", perform(w, tempo, "n.wh", 0.010, 0.05), N), -24.5, at=0.10, send=-9)

    # ---------------------------------------------------- マンドリン2: 返事
    m2 = melody(ANSWER, A + 16, 0.56, BAR) + melody(ANSWER, A2 + 16, 0.62, BAR)
    m2 += melody("r:4 | F5:.5' A5:.5' C6:1' r:2 | r:4 | G5:.5' F5:.5' D5:.5' B4:.5' G4:1' r:1", C, 0.58, BAR)
    parts["mandolin_2"] = m2
    mix.add("mandolin_2", strings.play("mandolin", perform(m2, tempo, "n.m2", 0.008, 0.05), N), -23.0, at=-0.34, send=-11)

    # ---------------------------------------------------- 窓の下の歌: ふるえる二重奏
    for key, text, v, lv, at in (("trem_1", SONG_1, 0.56, -23.5, 0.22), ("trem_2", SONG_2, 0.46, -26.5, -0.28)):
        tr = melody(text, B, v, BAR)
        parts[key] = tr
        ev = perform(tr, tempo, "n." + key, 0.008, 0.04)
        for i, e in enumerate(ev):
            e.extra["strokes"] = strings.tremolo_strokes(e.dur, e.vel, rng("napoli." + key, i))
        mix.add(key, strings.play("mandolin", ev, N), lv, at=at, send=-9)

    # ---------------------------------------------------- ギター
    gtr = []
    for lo, hi, v in ((A, B, 0.50), (A2, C, 0.54), (C, 112, 0.48)):
        gtr += strum(sec(lo, hi), [(1, 0.30, 1.0, "d"), (2.5, 0.2, 0.5, "u"), (3, 0.30, 0.92, "d")], v, "432", 0.012)
        gtr += pick(sec(lo, hi), "B . . .", 1.0, v * 0.92)
    gtr += pick(sec(B, A2), "B 3 2 1 2 3 2 3", 0.5, 0.44)
    parts["guitar"] = gtr
    mix.add("guitar", strings.play("guitar", perform(gtr, tempo, "n.gt", 0.006, 0.09), N), -25.0, at=-0.12, send=-14, bands=[("pk", 260, -1.5, 1.0)])

    # ---------------------------------------------------- ベース
    bass = []
    line = low_line(sec(A, C), lo=36, hi=50)
    for t0, d, p, cd in line:
        q = min((m for m in range(36, 51) if m % 12 == (cd.root + 7) % 12 and m != p), key=lambda m: abs(m - p))
        if d >= 4:
            quiet = B <= t0 < A2
            bass += [Note(t0, 1.6 if quiet else 0.9, p, 0.54 if quiet else 0.66), Note(t0 + 2, 1.2 if quiet else 0.9, q, 0.42 if quiet else 0.56)]
        else:
            bass.append(Note(t0, 0.9, p, 0.62))
    bass += melody("C3:1.5 B2:.5 C3:1' r:1 | F3:1.5 E3:.5 F3:1' r:1 | D3:1.5 C3:.5 D3:1' r:1 | G2:1 B2:.5 D3:.5 G2:1' r:1", C, 0.72, BAR)
    parts["bass"] = bass
    mix.add("bass", strings.play("bass", perform(bass, tempo, "n.bs", 0.005, 0.05, lean=0.003), N), -23.5, send=-22, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 2.5, 0.7)])

    # ---------------------------------------------------- アコーディオン: 輪の仲間
    under = [Note(t0, 3.4, p, 0.30) for (t0, d, _), vv in zip(sec(B, A2).items, voicings(sec(B, A2), 50, 62, 2)) for p in vv]
    stab = block(sec(A2, C), voicings(sec(A2, C), 58, 72, 3), [(1, 0.45, 1.0, "'"), (3, 0.45, 0.9, "'")], 0.48)
    parts["accordion_low"] = under + stab
    mix.add("accordion", winds.accordion(perform(under, tempo, "n.ac", 0.010, 0.05), N, reeds=(0.0, 8.0), bright=-1.0, seed="n.ac"), -29.0, at=0.08, send=-9)
    mix.add("accordion_stab", winds.accordion(perform(stab, tempo, "n.st", 0.006, 0.07), N, reeds=(0.0, 8.0), bright=-0.5, seed="n.st"), -30.5, at=0.12, send=-13)

    # ---------------------------------------------------- 鉄琴: 踏めた段にだけ小さく灯る
    gl = [Note(A2 + 4 * i, 2, midi(p), 0.42) for i, p in enumerate(["C6", "D6", "E6", "F6"][:RANKS_HERE])] + [Note(B + 30, 2, midi("G5"), 0.30)]
    parts["glock"] = gl
    mix.add("glock", mallets.play("glock", perform(gl, tempo, "n.gl", 0.006, 0.05), N, center=80), -33.0, at=0.25, send=-8)

    # ---------------------------------------------------- 打楽器: タンバリンが主役
    ta, sh, dr, cl = [], [], [], []
    for b in range(BARS):
        t0 = 4 * b
        calm = B <= t0 < A2
        if not calm:
            for j, v in enumerate((0.46, 0.26, 0.50, 0.30, 0.44, 0.28, 0.54, 0.34) if t0 < C else (0.40, 0, 0.46, 0, 0.38, 0, 0.50, 0.30)):
                if v:
                    ta.append(Note(t0 + j * 0.5, 0.4, 60, v, "" if j % 2 == 0 else "s"))
        else:
            sh += [Note(t0 + 1, 0.4, 60, 0.36), Note(t0 + 3, 0.4, 60, 0.38, "b")]
        if A2 <= t0 < C:
            dr += [Note(t0, 0.5, 60, 0.56), Note(t0 + 1.5, 0.5, 60, 0.32), Note(t0 + 2, 0.5, 60, 0.44)]
            cl += [Note(t0 + 1, 0.4, 60, 0.46), Note(t0 + 3, 0.4, 60, 0.50)]
    p = lambda ev, s: perform(ev, tempo, s, 0.004, 0.08)
    mix.add("tambourine", perc.play("tambourine", p(ta, "n.ta"), N, -0.38), -37.0, send=-14)
    mix.add("shaker", perc.play("shaker", p(sh, "n.sh"), N, 0.40), -40.0, send=-18)
    mix.add("drum", perc.play("drum", p(dr, "n.dr"), N, 0.0), -33.0, send=-18)
    mix.add("clap", perc.play("clap", p(cl, "n.cl"), N, 0.30), -37.0, send=-10)

    return Song("napoli_walk", "C", BPM, tempo, mix, ch, parts, bus_bands=(("hp", 40, 0.7), ("pk", 320, -1.0, 0.8), ("pk", 2600, 1.0, 0.7), ("hs", 2900, 2.5, 0.6)), room_gain=2.0)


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
