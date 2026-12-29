"""旅のはじまり（タイトル）。

ギターひとりで始まり、マンドリンが続き、クラリネットが答え、最後はみんなで Do から Do まで登りきる。
マンドリンがフランク、低く温かいクラリネットが兄ダニエレの声、という役割で書いている。
"""

from __future__ import annotations

from .. import mallets, perc, strings, winds
from ..arrange import block, low_line, ornament, pick, voicings
from ..core import rng, secs, smoothstep
from ..mixer import Mix
from ..motifs import CHORDS_A, CHORDS_B, climb, theme_a, theme_b
from ..score import Changes, Note, Tempo, melody, midi, perform
from . import Song

BAR = 3
BARS = 36
BPM = 102


def build() -> Song:
    beats = BAR * BARS
    # 節の終わりで少しだけためる
    tempo = Tempo(
        [(0, 97), (6, 102), (18, 102), (23, 95), (24, 101), (42, 103), (47, 97), (48, 102), (66, 101), (71, 92), (72, 101), (88, 104), (93, 101), (96, 96), (103, 93), (108, 84)],
        beats,
    )
    A1, A2, B, A3, CODA = 0, 24, 48, 72, 96
    ch_a1 = Changes.parse(CHORDS_A, BAR, A1)
    ch_a2 = Changes.parse(CHORDS_A, BAR, A2)
    ch_b = Changes.parse(CHORDS_B, BAR, B)
    ch_a3 = Changes.parse(CHORDS_A, BAR, A3)
    ch_c = Changes.parse("Fmaj7 | C/E | Dm7 | G7sus4:2 G7:1", BAR, CODA)
    ch = ch_a1 + ch_a2 + ch_b + ch_a3 + ch_c

    n = tempo.samples
    mix = Mix(n, secs(2.6))
    N = mix.n
    parts = {}

    # ---------------------------------------------------- ギター
    solo = theme_a(A1, 0.74, -12)
    tail = melody("A4:1.5 G4:.5 E4:1 | G4:1.5 F4:.5 E4:1 | F4:1.5 E4:.5 D4:1 | D4:2 B3:1", CODA, 0.62, BAR)
    for x in solo + tail:
        x.extra = {"vib": 6.0} if x.dur >= 1.5 else {}
    solo[-1].dur = 2.8
    under = pick(ch_a1, lambda k, c: "B . 4 3 4 3" if k % 2 == 0 else "B . 3 4 3 .", vel=0.44)
    under += pick(ch_c, lambda k, c: "B . 4 3 4 3" if k < 3 else "B 4 3 . 4 .", vel=0.40)
    roll = pick(ch_a2, "B 4 3 2 1 2", vel=0.50, top_vel=0.9)
    roll += pick(ch_b, lambda k, c: "B 4 3 2 3 2" if k != 7 else "B 4 3 2", vel=0.50, top_vel=0.9)
    roll += pick(ch_a3, "B 3 2 1 2 3", vel=0.55, top_vel=0.9)
    parts["guitar_melody"] = solo + tail
    parts["guitar"] = under + roll
    g = strings.play("guitar", perform(solo + tail, tempo, "t.solo", 0.009, 0.05), N)
    mix.add("guitar_melody", g, -21.0, at=-0.05, send=-11)
    a = strings.play("guitar", perform(under + roll, tempo, "t.gtr", 0.007, 0.08), N)
    mix.add("guitar", a, -25.5, at=-0.28, send=-12, bands=[("pk", 250, -1.5, 1.0)])

    # ---------------------------------------------------- マンドリン（フランク）
    mel = theme_a(A2, 0.62) + theme_a(A3, 0.74)
    # 最後の登りは Si を伸ばして、鉄琴の駆け上がりと一緒に頂上へ
    mel = [x for x in mel if not (A3 + 18 <= x.at < A3 + 21)] + melody("B5:3", A3 + 18, 0.80)
    # 2回目からは、ひとつだけ飾りを付けて歌う
    mel = ornament(mel, [A2 + 12, A3 + 12], "grace", step=1, size=0.09)
    mel = ornament(mel, [A3 + 6], "grace", step=-1, size=0.09)
    mel.sort(key=lambda x: x.at)
    parts["mandolin"] = mel
    ev = perform(mel, tempo, "t.mando", 0.007, 0.05)
    r = rng("t.mando.trem")
    for e, x in zip(ev, mel):
        full = x.at >= A3
        if x.dur >= (1.5 if full else 2):
            d = e.dur * (0.96 if x.dur < 3 else 0.9)
            e.dur = d
            e.extra["strokes"] = strings.tremolo_strokes(d, e.vel * (0.92 if full else 0.85), r, rate=12.4, swell=0.16)
    m = strings.play("mandolin", ev, N)
    mix.add("mandolin", m, -21.5, at=0.24, send=-10)

    # B と最後で、合いの手の分散和音
    fill = []
    vb = voicings(ch_b, 64, 79, 3)
    for (t0, d, _), v in zip(ch_b.items, vb):
        if d >= 3:
            for k, i in enumerate((0, 1, 2, 1)):
                fill.append(Note(t0 + 1 + k * 0.5, 0.5, v[i], 0.40 + 0.03 * k))
    parts["mandolin_fill"] = fill
    f = strings.play("mandolin", perform(fill, tempo, "t.fill", 0.008, 0.08), N)
    mix.add("mandolin_fill", f, -29.0, at=0.34, send=-9)

    # ---------------------------------------------------- クラリネット（兄）
    cl = theme_b(B, 0.70)
    counter = melody(
        "r:3 | r:1 D4:.5_ E4:.5_ G4:1 | A4:3 | A4:1_ G4:.5_ F4:.5_ A4:1 |"
        "G4:2_ C5:1 | A4:2_ F4:1 | G4:1_ A4:1_ B4:1 | C5:2 r:1",
        A3, 0.58, BAR,
    )  # fmt: skip
    parts["clarinet"] = cl
    parts["clarinet_counter"] = counter
    c = winds.line("clarinet", perform(cl + counter, tempo, "t.clar", 0.010, 0.04), N)
    mix.add("clarinet", c, -22.0, at=-0.14, send=-10)

    # ---------------------------------------------------- アコーディオン
    acc = []
    va2 = voicings(ch_a2, 60, 74, 3)
    acc += block(ch_a2, va2, [(0, 2.9, 1.0, "")], 0.50)
    acc += block(ch_b, voicings(ch_b, 60, 74, 3), [(0, 2.9, 1.0, "")], 0.46)
    acc += block(ch_a3, voicings(ch_a3, 60, 74, 3), [(1, 0.8, 1.0, "'"), (2, 0.8, 0.86, "'")], 0.62)
    top = block(ch_a3, [(v[0] - 12 if v[0] - 12 >= 52 else v[0],) for v in voicings(ch_a3, 60, 74, 3)], [(0, 2.8, 1.0, "")], 0.42)
    parts["accordion"] = acc + top
    x = winds.accordion(perform(acc + top, tempo, "t.acc", 0.008, 0.05), N, octave=0.0, bright=-1.5)
    mix.add("accordion", x, -27.0, at=0.10, send=-12, width=1.1)

    # ---------------------------------------------------- ベース
    bass = []
    line = low_line(ch_a2 + ch_b + ch_a3 + ch_c, lo=33, hi=48)
    for i, (t0, d, p, c) in enumerate(line):
        hot = t0 >= A3
        bass.append(Note(t0, d * 0.93 if not hot else 1.9 if d >= 3 else d * 0.9, p, 0.62 if t0 < CODA else 0.5))
        nxt = line[i + 1][2] if i + 1 < len(line) else 36
        # 次の低音へ、音階でひとあし先に近づく
        if d >= 3 and i % 2 == 1 and t0 < CODA:
            step = [q for q in range(min(p, nxt) + 1, max(p, nxt)) if q % 12 in (0, 2, 4, 5, 7, 9, 11)]
            if step:
                q = step[-1] if nxt > p else step[0]
                bass.append(Note(t0 + 2, 0.9, q, 0.46))
        elif hot and d >= 3 and t0 < CODA:
            bass.append(Note(t0 + 2, 0.85, p + 7 if p + 7 <= 48 else p, 0.42))
    parts["bass"] = bass
    b = strings.play("bass", perform(bass, tempo, "t.bass", 0.006, 0.05, lean=0.004), N)
    mix.add("bass", b, -24.5, at=0.0, send=-22, bands=[("pk", 160, 1.0, 0.9), ("pk", 430, 4.5, 0.7)])

    # ---------------------------------------------------- 弦のパッド
    pad = []
    for sec, v, lo, hi in ((ch_b, 0.42, 55, 70), (ch_a3, 0.56, 55, 72), (ch_c, 0.36, 55, 70)):
        for (t0, d, _), vv in zip(sec.items, voicings(sec, lo, hi, 3)):
            pad += [Note(t0, d, p, v) for p in vv]
    # A1 の後半からそっと忍び込む
    for (t0, d, _), vv in zip(ch_a1.items[4:], voicings(ch_a1, 55, 70, 3)[4:]):
        pad += [Note(t0, d, p, 0.24) for p in vv]
    parts["pad"] = pad
    s = winds.ensemble(perform(pad, tempo, "t.pad", 0.01, 0.04), N, "t.pad", attack=0.45, release=0.55, bright=-2.0)
    mix.add("pad", s, -31.0, send=-10)

    # ---------------------------------------------------- 鉄琴: 1小節に1段、ポーンの足あと
    bells = [Note(A3 + 3 * i, 2.5, midi(p), 0.50) for i, p in enumerate(["C5", "D5", "E5", "F5", "G5", "A5"])]
    # Do…Do の8つの音を一息に（頂上の Do は次の小節の頭）
    run = climb(A3 + 17.5, 0.5, 5, 0.46, grow=0.03)
    bells += run
    bells += [Note(A2 + 21, 3, midi("C6"), 0.34), Note(A2 + 22, 2, midi("G5"), 0.28), Note(CODA + 3, 2.5, midi("E6"), 0.22), Note(CODA + 9.5, 2, midi("G5"), 0.22)]
    parts["glock"] = bells
    k = mallets.play("glock", perform(bells, tempo, "t.glock", 0.006, 0.05), N, center=78)
    mix.add("glock", k, -30.5, at=0.18, send=-7)

    # ---------------------------------------------------- 打楽器（最後の登りだけ）
    sh, ta, dr = [], [], []
    for i in range(8):
        t0 = A3 + 3 * i
        dr.append(Note(t0, 1, 60, 0.62))
        for j in range(6):
            sh.append(Note(t0 + j * 0.5, 0.4, 60, (0.52, 0.30, 0.46, 0.30, 0.44, 0.32)[j], "" if j % 2 == 0 else "b"))
        ta.append(Note(t0 + 1, 0.5, 60, 0.46, "s"))
        ta.append(Note(t0 + 2, 0.5, 60, 0.50 if i % 2 else 0.42, "s"))
    ta.append(Note(A3 + 21, 1, 60, 0.62))
    shape = lambda beat: 0.72 + 0.28 * float(smoothstep((beat - A3) / 18)) if beat < A3 + 21 else 0.75
    mix.add("shaker", perc.play("shaker", perform(sh, tempo, "t.sh", 0.004, 0.08, shape=shape), N, 0.35), -39.0, send=-16)
    mix.add("tambourine", perc.play("tambourine", perform(ta, tempo, "t.ta", 0.005, 0.08, shape=shape), N, -0.35), -38.0, send=-14)
    mix.add("drum", perc.play("drum", perform(dr, tempo, "t.dr", 0.004, 0.06, shape=shape), N, 0.0), -34.0, send=-16)

    return Song("title", "C", BPM, tempo, mix, ch, parts, bus_bands=(("hp", 38, 0.7), ("pk", 320, -1.5, 0.8), ("pk", 2600, 1.0, 0.7), ("hs", 2900, 3.5, 0.6)), room_gain=2.5)
