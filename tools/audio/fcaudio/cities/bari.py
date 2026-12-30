"""バーリの曲と波の音。

曲: 口笛（フランク）が Do、Re、Mi と3段登る。返事はルカのマンドリンで、せっかちに1小節だけ。
ローマの散歩とおなじ形（A 掛け合い 8 → B ひとやすみ 8 → A' にぎやかに 8 → C ベースのまね 4）を、少し速く、ギターとマンドリンで。
"""

from __future__ import annotations

import numpy as np

from .. import mallets, perc, strings, winds
from ..arrange import block, low_line, ornament, pick, strum, voicings
from ..catalog import Track
from ..core import SR, eq, pan, rng, secs, shaped_noise, smoothstep, wander
from ..mixer import Mix
from ..motifs import city_hook
from ..score import Changes, Note, Tempo, melody, midi, perform
from ..sfx import sfx, wrap_place
from ..sfx.garden import _bubble
from ..sfx.hits import sweep_noise
from ..sfx.town import _gull, _settle, _turn
from ..songs import Song

BGM = (Track("bari_walk", "bari", "walk", gain=0.72, quality=7.5, out_sr=24000),)

BAR = 4
BARS = 28
BPM = 114
RANKS_HERE = 3  # バーリで登れる段の数

CH_A = "C | G/B | Am | F G | C | G/B | C/E | F G"
CH_B = "F | C/E | Dm7 | Am | F | C/E | Dm7 | G"
CH_C = "C | Dm7 | C/E | G7"

# ルカの合いの手（1小節で、ころころ）
ANSWER_1 = "r:.5 A5:.5' F5:.5' C5:.5' D5:.5' B4:.5' G4:1'"
ANSWER_2 = "r:.5 C5:.5' F5:.5' A5:.5' G5:.5' D5:.5' B4:1'"


def walk() -> Song:
    tempo = Tempo(BPM, BAR * BARS, swing=0.585)
    A, B, A2, C = 0, 32, 64, 96
    ch = Changes.parse(CH_A, BAR, A) + Changes.parse(CH_B, BAR, B) + Changes.parse(CH_A, BAR, A2) + Changes.parse(CH_C, BAR, C)
    sec = lambda a, b: Changes([x for x in ch.items if a <= x[0] < b])
    mix = Mix(tempo.samples, secs(2.2))
    N = mix.n
    parts = {}

    # ---------------------------------------------------- 口笛: 登れるのは2段だけ
    w = city_hook(RANKS_HERE, A, 0.66) + city_hook(RANKS_HERE, A + 16, 0.70)
    w2 = city_hook(RANKS_HERE, A2, 0.66, 12) + city_hook(RANKS_HERE, A2 + 16, 0.72, 12)
    parts["whistle"] = w
    parts["whistle_high"] = w2
    x = winds.line("whistle", perform(w, tempo, "b.wh", 0.010, 0.05), N)
    mix.add("whistle", x, -22.0, at=0.22, send=-10)
    # 1オクターブ上の口笛は耳につきやすいので、小さく遠くから
    x = winds.line("whistle", perform(w2, tempo, "b.wh2", 0.010, 0.05), N)
    mix.add("whistle_high", x, -26.0, at=0.26, send=-8, bands=[("hs", 2600, -3.0)])

    # ---------------------------------------------------- マンドリン: ルカの返事。ひとやすみの間は、ふるえる長い音
    md = []
    for t, v in ((A, 0.62), (A2, 0.68)):
        md += melody(ANSWER_1, t + 12, v, BAR) + melody(ANSWER_2, t + 28, v, BAR)
    parts["mandolin"] = md
    mix.add("mandolin", strings.play("mandolin", perform(md, tempo, "b.md", 0.008, 0.05), N), -22.5, at=-0.20, send=-11)
    tr = melody("A4:2_ C5:2 | E5:3 r:1 | D5:2_ C5:1_ A4:1 | C5:3 r:1 | F5:2_ E5:1_ C5:1 | E5:3 r:1 | F5:2_ D5:2 | B4:2.5 r:1.5", B, 0.54, BAR)
    parts["mandolin_trem"] = tr
    ev = perform(tr, tempo, "b.tr", 0.008, 0.04)
    for i, e in enumerate(ev):
        e.extra["strokes"] = strings.tremolo_strokes(e.dur, e.vel, rng("bari.trem", i))
    mix.add("mandolin_trem", strings.play("mandolin", ev, N), -25.0, at=-0.10, send=-9)

    # ---------------------------------------------------- ギター: ブン・チャッ
    gtr = []
    for lo, hi, v in ((A, B, 0.50), (B, A2, 0.40), (A2, C, 0.54), (C, 112, 0.50)):
        gtr += strum(
            sec(lo, hi),
            [(1, 0.34, 1.0, "d"), (3, 0.34, 0.92, "d")] + ([(3.5, 0.22, 0.55, "u")] if lo != B else []),
            v, "432", 0.012,
        )  # fmt: skip
        gtr += pick(sec(lo, hi), "B . . .", 1.0, v * 0.92)
    parts["guitar"] = gtr
    x = strings.play("guitar", perform(gtr, tempo, "b.gt", 0.006, 0.09), N)
    mix.add("guitar", x, -25.0, at=-0.30, send=-14, bands=[("pk", 260, -1.5, 1.0)])

    # ひとやすみの間の、ギターのつぶやき
    lick = melody("r:2 F4:.5 A4:.5 C5:1' | r:2 G4:.5 E4:.5 C4:1' | r:2 F4:.5 D4:.5 A3:1' | r:3 C4:.5 E4:.5 |", B, 0.46, BAR)
    lick += melody("r:.5 E4:.5 G4:.5 E4:.5 C4:1 E4:1 | B3:1 D4:.5 F4:.5 G4:1' r:1", C + 8, 0.62, BAR)
    parts["guitar_lick"] = lick
    x = strings.play("guitar", perform(lick, tempo, "b.lick", 0.008, 0.06), N)
    mix.add("guitar_lick", x, -26.5, at=-0.12, send=-11)

    # ---------------------------------------------------- ベース（ピチカート）
    bass = []
    line = low_line(sec(A, C), lo=36, hi=50)
    for i, (t0, d, p, cd) in enumerate(line):
        quiet = B <= t0 < A2
        fifth = (cd.root + 7) % 12
        q = min((m for m in range(36, 51) if m % 12 == fifth and m != p), key=lambda m: abs(m - p))
        if d >= 4:
            bass.append(Note(t0, 1.0 if not quiet else 1.6, p, 0.66 if not quiet else 0.54))
            if not quiet:
                bass.append(Note(t0 + 2, 0.9, q, 0.56))
                if i % 2:
                    nxt = line[i + 1][2] if i + 1 < len(line) else 48
                    if nxt != p:
                        s = [m for m in range(min(p, nxt) + 1, max(p, nxt)) if m % 12 in (0, 2, 4, 5, 7, 9, 11)]
                        if s:
                            bass.append(Note(t0 + 3.5, 0.4, s[-1] if nxt > p else s[0], 0.44))
            elif i % 2:
                bass.append(Note(t0 + 2, 1.2, q, 0.44))
        else:
            bass.append(Note(t0, 0.9, p, 0.62))
    # C: ベースが足どりをまねる
    bass += melody("C3:1.5 B2:.5 C3:1' r:1 | D3:1.5 C3:.5 D3:1' r:1 | E3:1.5 D3:.5 E3:1' r:1 | G2:1 B2:.5 D3:.5 G2:1' r:1", C, 0.72, BAR)
    parts["bass"] = bass
    x = strings.play("bass", perform(bass, tempo, "b.bs", 0.005, 0.05, lean=0.003), N)
    mix.add("bass", x, -23.5, send=-22, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 2.5, 0.7)])

    # ---------------------------------------------------- 弦のピチカート: 裏拍のはずみ
    pz = []
    for part, v, lo, hi in ((sec(A2, C), 0.50, 60, 74), (sec(A + 16, B), 0.40, 60, 74)):
        for (t0, d, _), vv in zip(part.items, voicings(part, lo, hi, 3)):
            for k in range(int(d)):
                pz.append(Note(t0 + k + 0.5, 0.35, vv[(k * 2 + 1) % 3], v * (1.0 if k % 2 else 0.86)))
    # 口笛の足どりに、つま先立ちでそっと重なる
    pz += city_hook(RANKS_HERE, A, 0.46) + city_hook(RANKS_HERE, A + 16, 0.48)
    parts["pizz"] = pz
    x = strings.play("pizz", perform(pz, tempo, "b.pz", 0.006, 0.08), N)
    mix.add("pizz", x, -28.0, at=0.30, send=-10)

    # ---------------------------------------------------- アコーディオン
    under = []
    for (t0, d, _), vv in zip(sec(B, A2).items, voicings(sec(B, A2), 52, 64, 2)):
        under += [Note(t0, 3.4, p, 0.32) for p in vv]
    stab = block(sec(A2, C), voicings(sec(A2, C), 60, 74, 3), [(1, 0.5, 1.0, "'"), (3, 0.5, 0.9, "'")], 0.50)
    parts["accordion_low"] = under + stab
    x = winds.accordion(perform(under, tempo, "b.ac", 0.010, 0.05), N, reeds=(0.0, 8.0), bright=-1.0, seed="b.ac")
    mix.add("accordion", x, -28.5, at=0.08, send=-9)
    x = winds.accordion(perform(stab, tempo, "b.st", 0.006, 0.07), N, reeds=(0.0, 8.0), bright=-0.5, seed="b.st")
    mix.add("accordion_stab", x, -31.0, at=0.12, send=-13)

    # ---------------------------------------------------- 鉄琴: 踏めた段にだけ小さく灯る
    gl = [Note(A2 + 16 * k + 4 * i, 2, midi(p), 0.42) for k in range(2) for i, p in enumerate(["C6", "D6", "E6"][:RANKS_HERE])]
    gl += [Note(B + 28 + 2, 2, midi("G5"), 0.30), Note(C + 15, 1, midi("G5"), 0.34)]
    parts["glock"] = gl
    x = mallets.play("glock", perform(gl, tempo, "b.gl", 0.006, 0.05), N, center=80)
    mix.add("glock", x, -33.0, at=0.25, send=-8)

    # ---------------------------------------------------- 打楽器
    sh, br, ta, dr, wd = [], [], [], [], []
    for b in range(BARS):
        t0 = 4 * b
        if t0 < B or A2 <= t0 < C:
            for j in range(8):
                sh.append(Note(t0 + j * 0.5, 0.4, 60, (0.48, 0.34, 0.56, 0.36, 0.46, 0.34, 0.58, 0.40)[j], "" if j % 2 == 0 else "b"))
        else:
            br += [Note(t0 + 1, 0.5, 60, 0.50), Note(t0 + 3, 0.5, 60, 0.46)]
            if b % 2:
                br.append(Note(t0 + 2, 1, 60, 0.34, "~"))
        if A2 <= t0 < C:
            ta += [Note(t0 + 1, 0.5, 60, 0.56), Note(t0 + 3, 0.5, 60, 0.60), Note(t0 + 3.5, 0.5, 60, 0.36, "s")]
            dr += [Note(t0, 0.5, 60, 0.56), Note(t0 + 2, 0.5, 60, 0.42), Note(t0 + 2.5, 0.5, 60, 0.30)]
        if t0 >= C:
            wd += [Note(t0 + 1, 0.3, 60, 0.50), Note(t0 + 1.5, 0.3, 60, 0.36, "l"), Note(t0 + 3, 0.3, 60, 0.52), Note(t0 + 3.5, 0.3, 60, 0.36, "l")]
    p = lambda ev, s: perform(ev, tempo, s, 0.004, 0.08)
    mix.add("shaker", perc.play("shaker", p(sh, "b.sh"), N, 0.40), -39.0, send=-18)
    mix.add("brush", perc.play("brush", p(br, "b.br"), N, -0.10), -36.0, send=-14)
    mix.add("tambourine", perc.play("tambourine", p(ta, "b.ta"), N, -0.42), -37.0, send=-14)
    mix.add("drum", perc.play("drum", p(dr, "b.dr"), N, 0.0), -33.0, send=-18)
    mix.add("wood", perc.play("wood", p(wd, "b.wd"), N, 0.35), -36.0, send=-12)

    return Song("bari_walk", "C", BPM, tempo, mix, ch, parts, bus_bands=(("hp", 40, 0.7), ("pk", 320, -1.0, 0.8), ("pk", 2600, 1.5, 0.7), ("hs", 2900, 3.0, 0.6)), room_gain=2.0)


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
