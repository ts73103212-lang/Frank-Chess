"""ローマの散歩。

庭の床は Do〜Do の音が鳴る。どのマスを踏んでも濁らないよう、和音も低音もハ長調の7音だけで書いた。
口笛（フランク）が Do、Re と2段だけ登っては、クラリネット（兄）の合いの手でころころ下りてくる。3段目はまだ踏めない。

  A 8小節: 掛け合い  → B 8小節: ひとやすみ（音をぐっと減らす）→ A' 8小節: にぎやかに → C 4小節: ベースが Do, Re をまねる
"""

from __future__ import annotations

from .. import mallets, perc, strings, winds
from ..arrange import block, low_line, ornament, pick, strum, voicings
from ..core import secs
from ..mixer import Mix
from ..motifs import city_hook
from ..score import Changes, Note, Tempo, melody, midi, perform
from . import Song

BAR = 4
BARS = 28
BPM = 105
RANKS_HERE = 2  # ローマで登れる段の数

CH_A = "C | G/B | Am | Em/G | F | G | C/E F | G7"
CH_B = "F | C/E | Dm7 | C | F | C/E | Dm7 | G"
CH_C = "C | Dm7 | F | G7"

# 兄の合いの手（ころころ下りる）
ANSWER_1 = "r:.5 E5:.5' D5:.5' C5:.5' A4:1_ C5:1 | B4:1.5_ A4:.5_ G4:1' r:1"
ANSWER_2 = "r:.5 G5:.5' E5:.5' D5:.5' C5:1' A4:1' | G4:1' B4:1' D5:1' r:1"
ANSWER_2_LOW = "r:.5 E5:.5' C5:.5' B4:.5' A4:1' F4:1' | r:4"


def build() -> Song:
    tempo = Tempo(BPM, BAR * BARS, swing=0.585)
    A, B, A2, C = 0, 32, 64, 96
    ch = Changes.parse(CH_A, BAR, A) + Changes.parse(CH_B, BAR, B) + Changes.parse(CH_A, BAR, A2) + Changes.parse(CH_C, BAR, C)
    sec = lambda a, b: Changes([x for x in ch.items if a <= x[0] < b])
    mix = Mix(tempo.samples, secs(2.2))
    N = mix.n
    parts = {}

    # ---------------------------------------------------- 口笛: 登れるのは2段だけ
    w = city_hook(RANKS_HERE, A, 0.66) + city_hook(RANKS_HERE, A + 16, 0.70)
    w += melody(ANSWER_2, A + 24, 0.60, BAR)
    w2 = city_hook(RANKS_HERE, A2, 0.66, 12) + city_hook(RANKS_HERE, A2 + 16, 0.72, 12)
    w2 += melody("r:.5 G5:.5' E5:.5' D5:.5' C5:1' A4:1' | B4:.5 D5:.5 G5:1' r:2", A2 + 24, 0.62, BAR)
    parts["whistle"] = w
    parts["whistle_high"] = w2
    x = winds.line("whistle", perform(w, tempo, "r.wh", 0.010, 0.05), N)
    mix.add("whistle", x, -22.0, at=0.22, send=-10)
    # 1オクターブ上の口笛は耳につきやすいので、小さく遠くから
    x = winds.line("whistle", perform(w2, tempo, "r.wh2", 0.010, 0.05), N)
    mix.add("whistle_high", x, -26.0, at=0.26, send=-8, bands=[("hs", 2600, -3.0)])

    # ---------------------------------------------------- クラリネット: 兄の返事
    c = melody(ANSWER_1, A + 8, 0.66, BAR) + melody(ANSWER_2_LOW, A + 24, 0.55, BAR)
    c += melody("E4:3 r:1 | G4:3 r:1", A2, 0.42, BAR) + melody(ANSWER_1, A2 + 8, 0.70, BAR)
    c += melody("A4:3 r:1 | B4:3 r:1", A2 + 16, 0.44, BAR) + melody(ANSWER_2_LOW, A2 + 24, 0.58, BAR)
    # 返事の頭に、下から引っかける小さな飾り
    c = ornament(c, [A + 8.5, A2 + 8.5], "grace", step=-1, size=0.10)
    c = ornament(c, [A + 12, A2 + 12], "mordent", step=1, size=0.11)
    parts["clarinet"] = c
    x = winds.line("clarinet", perform(c, tempo, "r.cl", 0.010, 0.05), N)
    mix.add("clarinet", x, -23.5, at=-0.20, send=-11)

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
    x = strings.play("guitar", perform(gtr, tempo, "r.gt", 0.006, 0.09), N)
    mix.add("guitar", x, -25.0, at=-0.30, send=-14, bands=[("pk", 260, -1.5, 1.0)])

    # ひとやすみの間の、ギターのつぶやき
    lick = melody("r:2 A4:.5 C5:.5 E5:1' | r:2 G4:.5 E4:.5 C4:1' | r:2 F4:.5 A4:.5 C5:1' | r:3 G4:.5 E4:.5 |", B, 0.46, BAR)
    lick += melody("r:.5 E4:.5 D4:.5 C4:.5 A3:1 C4:1 | B3:1 D4:.5 F4:.5 G4:1' r:1", C + 8, 0.62, BAR)
    parts["guitar_lick"] = lick
    x = strings.play("guitar", perform(lick, tempo, "r.lick", 0.008, 0.06), N)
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
    bass += melody("C3:1.5 B2:.5 C3:1' r:1 | D3:1.5 C3:.5 D3:1' r:1 | F2:1.5 C3:.5 A2:1' r:1 | G2:1 B2:.5 D3:.5 G2:1' r:1", C, 0.72, BAR)
    parts["bass"] = bass
    x = strings.play("bass", perform(bass, tempo, "r.bs", 0.005, 0.05, lean=0.003), N)
    mix.add("bass", x, -23.5, send=-22, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 2.5, 0.7)])

    # ---------------------------------------------------- 弦のピチカート: 裏拍のはずみ
    pz = []
    for part, v, lo, hi in ((sec(A2, C), 0.50, 60, 74), (sec(A + 16, B), 0.40, 60, 74)):
        for (t0, d, _), vv in zip(part.items, voicings(part, lo, hi, 3)):
            for k in range(int(d)):
                pz.append(Note(t0 + k + 0.5, 0.35, vv[(k * 2 + 1) % 3], v * (1.0 if k % 2 else 0.86)))
    # 口笛の足どりに、つま先立ちでそっと重なる
    pz += city_hook(RANKS_HERE, A, 0.46) + city_hook(RANKS_HERE, A + 16, 0.48)
    # 小さな足音のような合いの手
    pz += melody("r:3 G5:.5 E5:.5 | r:4 | r:2 E5:.5 G5:.5 C5:1 | r:4 | r:3 E5:.5 G5:.5 | r:4 | r:1 D5:.5 B4:.5 G4:1 r:1", B + 4, 0.50, BAR)
    pz += melody("r:3 E5:.5 G5:.5 | r:3 F5:.5 A5:.5 | r:4 | r:4", C, 0.46, BAR)
    parts["pizz"] = pz
    x = strings.play("pizz", perform(pz, tempo, "r.pz", 0.006, 0.08), N)
    mix.add("pizz", x, -28.0, at=0.30, send=-10)

    # ---------------------------------------------------- アコーディオン
    ac = melody("A4:3_ C5:1 | G4:3 r:1 | F4:2_ A4:2 | G4:3 r:1 | A4:2_ C5:2 | E5:3 r:1 | D5:2_ C5:1_ A4:1 | B4:2.5 r:1.5", B, 0.52, BAR)
    under = []
    for (t0, d, _), vv in zip(sec(B, A2).items, voicings(sec(B, A2), 52, 64, 2)):
        under += [Note(t0, 3.4, p, 0.32) for p in vv]
    stab = block(sec(A2, C), voicings(sec(A2, C), 60, 74, 3), [(1, 0.5, 1.0, "'"), (3, 0.5, 0.9, "'")], 0.50)
    parts["accordion"] = ac
    parts["accordion_low"] = under + stab
    x = winds.accordion(perform(ac + under, tempo, "r.ac", 0.010, 0.05), N, reeds=(0.0, 8.0), bright=-1.0, seed="r.ac")
    mix.add("accordion", x, -28.5, at=0.08, send=-9)
    x = winds.accordion(perform(stab, tempo, "r.st", 0.006, 0.07), N, reeds=(0.0, 8.0), bright=-0.5, seed="r.st")
    mix.add("accordion_stab", x, -31.0, at=0.12, send=-13)

    # ---------------------------------------------------- 鉄琴: 踏めた段にだけ小さく灯る
    gl = [Note(A2 + 16 * k + 4 * i, 2, midi(p), 0.42) for k in range(2) for i, p in enumerate(["C6", "D6"][:RANKS_HERE])]
    gl += [Note(B + 28 + 2, 2, midi("G5"), 0.30), Note(C + 15, 1, midi("G5"), 0.34)]
    parts["glock"] = gl
    x = mallets.play("glock", perform(gl, tempo, "r.gl", 0.006, 0.05), N, center=80)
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
    mix.add("shaker", perc.play("shaker", p(sh, "r.sh"), N, 0.40), -39.0, send=-18)
    mix.add("brush", perc.play("brush", p(br, "r.br"), N, -0.10), -36.0, send=-14)
    mix.add("tambourine", perc.play("tambourine", p(ta, "r.ta"), N, -0.42), -37.0, send=-14)
    mix.add("drum", perc.play("drum", p(dr, "r.dr"), N, 0.0), -33.0, send=-18)
    mix.add("wood", perc.play("wood", p(wd, "r.wd"), N, 0.35), -36.0, send=-12)

    return Song("rome_walk", "C", BPM, tempo, mix, ch, parts, bus_bands=(("hp", 40, 0.7), ("pk", 320, -1.0, 0.8), ("pk", 2600, 1.5, 0.7), ("hs", 2900, 3.0, 0.6)), room_gain=2.0)
