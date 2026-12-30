"""猫たちとの対局。コロッセオの広場のティトと、城の門番アドリアーノ。

いつもの足どり「その音 → ちょっと下 → その音」を、忍び足の半音にしたのがアドリアーノの節（低いリード）。
ティトの節（高いクラリネット）は、それを上下さかさまにして、はしゃいだもの。チェスの時計がずっと拍を数えている。

  A  8小節: 忍び足で1段ずつ La Do Mi と上がり、止まり、跳び、転がり下りる。最後の小節は、時計だけが残る
  B  8小節: ティトがからかい、アドリアーノがのどを鳴らして受け流す
  C  4小節: にらみ合い。時計と、低いのどの音と、つま先の音だけ
  A' 8小節: ふたり一緒に。ティトはすき間に顔を出す
"""

from __future__ import annotations

import numpy as np

from .. import mallets, perc, strings, winds
from ..core import SR, TAU, rng, secs, wander
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, midi, perform
from . import Song

BAR = 4
BARS = 28
BPM = 112
A, B, C, A2, END = 0, 32, 64, 80, 112

CHORDS = "Am | Am | F | Dm | Am | F | E7 | Am | F | F | G | G | Am | Dm | E7 | E7 | E7 | E7 | E7 | E7 | Am | Am | F | Dm | Am | F | E7 | Am"

ADRIANO = """
A2:1' G#2:.5' A2:.5' r:1 E3:1'> | r:.5 D3:.5' C3:.5' B2:.5' A2:1' r:1 |
C3:1' B2:.5' C3:.5' r:1 A3:1'>  | r:.5 G3:.5' F3:.5' E3:.5' D3:1' r:1 |
E3:1' D#3:.5' E3:.5' r:1 C4:1'> | r:.5 B3:.5' A3:.5' G3:.5' F3:1' r:1 |
E3:.5' F3:.5' E3:.5' D3:.5' C3:.5' B2:.5' A2:.5' G#2:.5' | A2:1' r:3
"""
TITO = """
C5:.5' D5:.5' C5:.5' r:.5 A4:.5' r:.5 F5:1> | r:4 |
D5:.5' E5:.5' D5:.5' r:.5 B4:.5' r:.5 G5:1> | r:4 |
E5:.5' D5:.5' C5:.5' B4:.5' C5:.5' B4:.5' A4:1' | r:3 D5:1> |
r:1 B4:.5' C5:.5' B4:.5' r:.5 G#4:.5' r:.5 | r:.5 B4:.5' D5:.5' B4:.5' E5:1.5> r:.5
"""
PURR = "r:4 | r:1 F2:1_ C3:1_ A2:1 | r:4 | r:1 G2:1_ D3:1_ B2:1 | r:4 | r:.5 D2:.5' F2:.5' A2:.5' D3:1 r:1 | E3:1' r:1 D3:1' r:1 | E2:1' r:3"
PEEK = """
r:2 C5:.5' D5:.5' C5:1' | r:3 E5:1> | r:2 A4:.5' B4:.5' A4:1' | r:3 D5:1> |
r:2 C5:.5' D5:.5' E5:1' | r:3 C5:1> | r:2 A4:.5' B4:.5' D5:.5' E5:.5' | A4:1' r:1.5 E5:.5' r:1
"""


def _slides(notes, cents=-190, slide=0.10):
    """'>' の付いた音は、猫の声のように下からすくい上げる。"""
    for n in notes:
        if ">" in n.art:
            n.extra.update(scoop=cents, slide=slide)
    return notes


def build() -> Song:
    tempo = Tempo([(0, 112), (62, 112), (66, 106), (78, 108), (80, 113), (108, 113), (112, 112)], BAR * BARS, swing=0.61)
    ch = Changes.parse(CHORDS, BAR)
    mix = Mix(tempo.samples, secs(2.2))
    N = mix.n
    parts = {}

    # ---------------------------------------------------- アドリアーノ
    ad = melody(ADRIANO, A, 0.62, BAR) + melody(PURR, B, 0.60, BAR) + melody(ADRIANO, A2, 0.66, BAR)
    parts["bassoon"] = ad
    mix.add("bassoon", winds.line("bassoon", perform(ad, tempo, "k.bn", 0.006, 0.05), N), -19.5, at=-0.12, send=-13)
    # のどを鳴らす長い音。リードの音量を1秒に24回ふるわせる
    pr = melody("E2:8 | r:8", C, 0.50)
    parts["purr"] = pr
    r = rng("k.purr")
    t = np.arange(N) / SR
    f = 24 * (1 + 0.04 * wander(N, r, 1.5))
    am = 0.62 + 0.38 * np.sin(TAU * np.cumsum(f) / SR)
    mix.add("purr", winds.line("bassoon", perform(pr, tempo, "k.pr", 0.004, 0.02), N) * am, -27.0, at=-0.12, send=-12)

    # ---------------------------------------------------- ティト
    ti = _slides(melody(TITO, B, 0.56, BAR) + melody(PEEK, A2, 0.52, BAR))
    parts["clarinet"] = ti
    mix.add("clarinet", winds.line("clarinet", perform(ti, tempo, "k.cl", 0.007, 0.05), N), -23.0, at=0.24, send=-11)

    # ---------------------------------------------------- つま先（マリンバ）。低いほうがアドリアーノの一歩、高いほうがティトの一歩。だんだん近づく
    toe = melody("r:2 B3:.5' A#3:.5' B3:.5' r:.5 | r:2 D5:.5' E5:.5' D5:.5' r:.5 | r:.5 G#4:.5' F#4:.5' G#4:.5' B4:.5' C5:.5' B4:.5' r:.5 | E3:.5' F#3:.5' G#3:.5' A3:.5' B3:.5' C4:.5' D4:.5' E4:.5'", C, 0.52, BAR)
    for n in toe[-8:]:
        n.vel *= 0.72 + 0.05 * (n.at - C - 12) * 2
    parts["marimba"] = toe
    mix.add("marimba", mallets.play("marimba", perform(toe, tempo, "k.mb", 0.006, 0.05), N, center=66), -27.0, at=0.16, send=-10)
    # 低い音はスマホで消えるので、倍音の多いピチカートを同じ高さで重ねる
    mix.add("toe_pizz", strings.play("pizz", perform(toe, tempo, "k.tp", 0.005, 0.05), N), -26.0, at=0.16, send=-10)

    # ---------------------------------------------------- ピチカートの和音（2・4拍）と、A' で節をなぞる上の声
    dy = {"Am": "C4 E4", "F": "A3 C4", "Dm": "A3 D4", "E7": "G#3 D4", "G": "B3 D4"}
    pz = []
    for i, (t0, _, c) in enumerate(ch.items):
        if B <= t0 < A2:
            continue
        for b in (1, 3):
            if i in (7, 27) and b == 3:
                continue  # 止まる小節
            v = "A3 C4" if i in (4, 24) else dy[c.name]
            # 節が半音ずれて通る拍では、ぶつからない音に替える
            v = {(2, 1): "F3 A3", (6, 3): "D4 E4"}.get((i % 20, b), v)
            pz += [Note(t0 + b, 0.5, midi(p), 0.42 if b == 1 else 0.36, "'") for p in v.split()]
    parts["pizz"] = pz
    mix.add("pizz", strings.play("pizz", perform(pz, tempo, "k.pz", 0.007, 0.06), N), -25.0, at=-0.30, send=-11)
    hi = [n.moved(semis=12, vel=0.46) for n in melody(ADRIANO, A2, 0.5, BAR)]
    parts["pizz_melody"] = hi
    mix.add("pizz_melody", strings.play("pizz", perform(hi, tempo, "k.ph", 0.007, 0.05), N), -26.0, at=0.05, send=-11)

    # ---------------------------------------------------- ギターの刻み（B だけ）
    gt = []
    shape = {"F": "C4 F4 A4", "G": "B3 D4 G4", "Am": "C4 E4 A4", "Dm": "A3 D4 F4", "E7": "G#3 D4 E4"}
    for i, (t0, _, c) in enumerate(ch.items):
        if not B <= t0 < C:
            continue
        for b, v in ((1, 1.0), (2.5, 0.72), (3, 0.9)):
            if i == 15 and b > 1:
                continue
            gt += [Note(t0 + b + 0.02 * j, 0.32, midi(p), 0.44 * v, "", {"mute": True}) for j, p in enumerate(shape[c.name].split())]
    parts["guitar"] = gt
    mix.add("guitar", strings.play("guitar", perform(gt, tempo, "k.gt", 0.006, 0.07), N), -26.5, at=-0.28, send=-12)

    # ---------------------------------------------------- ベース
    walk = "A1:1 r:1 E2:1 r:1 | A1:1 r:1 C2:1 r:1 | F2:1 r:1 C2:1 r:1 | D2:1 r:1 A1:1 r:1 | E2:1 r:1 A1:1 r:1 | F2:1 r:1 C2:1 r:1 | E2:1 r:1 E1:1 r:1 | A1:1 r:3"
    bs = melody(walk, A, 0.56, BAR) + melody(walk, A2, 0.60, BAR)
    bs += melody("F2:1 r:1 A1:1 C2:1 | F2:1 r:1 C2:1 r:1 | G2:1 r:1 B1:1 D2:1 | G2:1 r:1 D2:1 r:1 | A1:1 E2:1 A1:1 C2:1 | D2:1 r:1 A1:1 r:1 | E2:1 r:1 G#1:1 r:1 | E2:1 r:3", B, 0.56, BAR)
    bs += melody("E1:2 r:2 | r:4 | E1:2 r:2 | r:4", C, 0.44, BAR)
    parts["bass"] = bs
    x = strings.play("bass", perform(bs, tempo, "k.bs", 0.006, 0.05, lean=0.003), N)
    mix.add("bass", x, -23.5, send=-19, bands=[("ls", 90, -1.5, 0.7), ("pk", 430, 4.0, 0.7)])

    # ---------------------------------------------------- 時計とブラシ
    ck, br = [], []
    for i in range(BARS):
        t0 = BAR * i
        still = i in (7, 15, 16, 17, 18, 27)
        for b in range(4):
            if B <= t0 < C and i != 15 and b % 2 == 0:
                continue  # にぎやかな所では裏拍だけ
            ck.append(Note(t0 + b, 1, 60, (0.54 if still else 0.46) * (1.0 if b % 2 == 0 else 0.88), "" if b % 2 == 0 else "l"))
        if still:
            continue
        if i == 19:
            br += [Note(t0 + 2, 1, 60, 0.42, "~"), Note(t0 + 3, 1, 60, 0.50), Note(t0 + 3.5, 1, 60, 0.42)]
            continue
        br += [Note(t0, 1, 60, 0.42, "~"), Note(t0 + 2, 1, 60, 0.40, "~"), Note(t0 + 1, 1, 60, 0.50), Note(t0 + 3, 1, 60, 0.54)]
        if i % 2:
            br.append(Note(t0 + 3.5, 1, 60, 0.32))
    mix.add("clock", perc.play("tick", perform(ck, tempo, "k.ck", 0.0015, 0.04, lean=0.005), N, 0.36), -34.0, send=-10)
    mix.add("brush", perc.play("brush", perform(br, tempo, "k.br", 0.004, 0.06, lean=0.004), N, -0.10, 0.06), -36.0, send=-16)

    return Song("cats", "Am", BPM, tempo, mix, ch, parts, bus_bands=(("hp", 38, 0.7), ("pk", 300, -1.0, 0.8), ("pk", 2600, 2.5, 0.6), ("hs", 3000, 3.0, 0.6)), room_gain=1.5)
