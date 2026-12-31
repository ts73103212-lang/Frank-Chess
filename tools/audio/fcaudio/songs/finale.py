"""城の上の、さいごの一局。「時計が、走りだす」。

ゲームの側では、本物の時計が1秒に1つ鳴っている。1拍が 0.5 秒なので、時計は、いつも曲の拍の上に乗る
（duel.ts が、曲の秒に合わせて鳴らす）。3つは同じ長さ・同じ小節・同じ和音で、いっしょに鳴らし始め、
何段めまで聞かせるかは、局面で決める（audio.ts の stems と depth）。

  low    はじめの2手のあとから。刻む低い弦（3+3+2）と、ひとりのチェロ。はじめは半音だけ上をのぞいてもどり、つぎに、兄の節（Do Si La…）を歌う
  mid    駒がぶつかると。16分音符で走る弦が「Do Do Si Do」の足どりをくり返し、低い金管と太鼓が押す
  theme  勝負どころで。ホルンのよび声、フランクの答え。まん中で、低音が半音ずつ登り、旅の8段が1小節に1段ずつ、いちばん上の Do まで

32小節・64秒。さいごの1秒は、みんなが止まって、時計だけになる。
本人が3案（時計が走りだす / 兄と弟のかけあい / 夕日の決闘）を聞いて、これに決めた。
"""

from __future__ import annotations

from .. import perc, strings, winds
from ..arrange import voicings
from ..cities import torino  # 金管と小太鼓は、トリノの物
from ..core import secs
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, midi, perform
from . import Song

BPM, BAR, END = 120, 4, 128
S1, S2, S3, S4 = 0, 32, 64, 96
CHORDS = (
    "Am | Am | F/A | F/A | Dm/A | Dm/A | E7/G# | E7 |"
    "Am | Am/G | F | C/E | Dm | Am/C | Bb | E7 |"
    "Am | Gm/Bb | Em/B | F/C | A7/C# | Dm | B7/D# | Am/E |"
    "F | G | Am | D/F# | F | Dm7 | E7sus4 | E7"
)
BASS = "A2 A2 A2 A2 A2 A2 G#2 E2 A2 G2 F2 E2 D3 C3 Bb2 E2 A2 Bb2 B2 C3 C#3 D3 D#3 E3 F2 G2 A2 F#2 F2 D3 E2 E2".split()
BUS = (("hp", 38, 0.7), ("pk", 300, -1.5, 0.8), ("pk", 2300, 2.0, 0.6), ("hs", 5000, 1.5, 0.6))
STOP = END - 2  # ここで、息を止める

PEEK = "r:2 E3:1.5_ F3:.5_ | E3:4 | r:2 F3:1.5_ G3:.5_ | F3:4 | r:2 A3:1.5_ Bb3:.5_ | A3:4 | r:2 B3:1.5_ C4:.5_ | B3:3 r:1"
BROTHER = "C4:2_ B3:1_ A3:1_ | G3:3_ E3:1 | A3:2_ G3:1_ F3:1_ | E3:3_ G3:1 | F3:1_ G3:1_ A3:2_ | A3:1_ B3:1_ C4:2_ | D4:3_ C4:1_ | B3:3 r:1"
DOWN = "E4:4_ | D4:3_ C4:1_ | B3:4_ | A3:4_ | G3:3_ E3:1_ | F3:4_ | F#3:4_ | E3:3 r:1"
PRESS = "A3:1.5_ G3:.5_ A3:2 | B3:1.5_ A3:.5_ B3:2 | C4:1.5_ B3:.5_ C4:2 | D4:1.5_ C4:.5_ D4:2 | C4:3_ A3:1_ | F3:2_ A3:2_ | A3:4_ | G#3:2 r:2"
CALL = "A3:1.5' A3:.5' E4:2_ | E4:3_ D4:1_ | C4:1.5' C4:.5' F4:2_ | F4:3_ E4:1_ | D4:1.5' D4:.5' A4:2_ | A4:3_ G4:1_ | E4:1.5' E4:.5' B4:2_ | B4:3 r:1"
FRANK = "C5:1.5_ B4:.5_ C5:2 | E5:3 C5:1 | F5:1.5_ E5:.5_ F5:2 | G5:3 E5:1 | F5:1.5_ E5:.5_ D5:2 | E5:1.5_ D5:.5_ C5:2 | D5:1.5_ C5:.5_ Bb4:2 | B4:3 r:1"
UP = "C5:1.5_ B4:.5_ C5:2 | D5:1.5_ C5:.5_ D5:2 | E5:1.5_ D5:.5_ E5:2 | F5:1.5_ E5:.5_ F5:2 | G5:1.5_ F5:.5_ G5:2 | A5:1.5_ G5:.5_ A5:2 | B5:1.5_ A5:.5_ B5:2 | C6:4"
TOP = "A5:3_ C6:1_ | B5:3_ D6:1_ | C6:3_ B5:1_ | A5:4 | A5:3_ G5:1_ | F5:3_ E5:1_ | E5:4 | E5:2 r:2"
# 走る弦が、1拍ごとに踏む音。はさまるのは、いつも半音下
RUN = (
    "C5 A4 E4 A4|C5 A4 E4 C5|C5 A4 F4 A4|C5 A4 F4 C5|D5 A4 F4 A4|D5 A4 F4 D5|D5 B4 G#4 B4|E5 D5 B4 G#4|"
    "E5 C5 A4 C5|E5 C5 A4 C5|F5 C5 A4 C5|E5 C5 G4 C5|F5 D5 A4 D5|E5 C5 A4 C5|F5 D5 Bb4 D5|E5 D5 B4 G#4|"
    "C5 A4 E4 A4|D5 Bb4 G4 Bb4|E5 B4 G4 B4|F5 C5 A4 C5|G5 E5 C#5 E5|A5 F5 D5 F5|A5 F#5 D#5 B4|A5 E5 C5 E5|"
    "A5 F5 C5 F5|B5 G5 D5 G5|C6 A5 E5 A5|A5 F#5 D5 F#5|A5 F5 C5 F5|A5 F5 D5 C5|A5 E5 D5 B4|G#5 E5 D5 B4"
)
KETTLE = "a a a a a a gs e a g f e d c bb e a bb bn c cs d ds e f g a fs f d e e".split()


def _start():
    tempo = Tempo(BPM, END)
    p = lambda ev, tag, t=0.004, d=0.05: perform(ev, tempo, tag, t, d)
    return tempo, Changes.parse(CHORDS, BAR), Mix(tempo.samples, secs(2.4), room="hall"), {}, p


def low() -> Song:
    tempo, ch, mix, parts, p = _start()
    N = mix.n
    chug = [Note(4 * b + k / 2, 0.36, midi(q), 0.72 * v) for b, q in enumerate(BASS) for k, v in enumerate((1.0, 0.50, 0.55, 0.92, 0.50, 0.55, 0.90, 0.60)) if 4 * b + k / 2 < STOP]
    parts["celli"] = chug
    mix.add("celli", winds.ensemble(p(chug, "da.ch", 0.003), N, "da.ch", players=4, attack=0.016, release=0.060, bright=1.0, width=0.45, low=True), -20.5, send=-15)
    bs = [Note(4 * b + a, d, midi(q) - 12, v) for b, q in enumerate(BASS) for a, d, v in ((0, 1.3, 0.66), (1.5, 1.3, 0.50), (3, 0.9, 0.56)) if 4 * b + a < STOP]
    parts["bass"] = bs
    mix.add("bass", strings.play("bass", p(bs, "da.bs", 0.004), N), -23.5, send=-20, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 4.0, 0.7)])
    vc = melody(PEEK, S1, 0.60, BAR) + melody(BROTHER, S2, 0.66, BAR) + melody(DOWN, S3, 0.60, BAR) + melody(PRESS, S4, 0.68, BAR)
    parts["cello"] = vc
    ev = p(vc, "da.vc", 0.008, 0.04)
    mix.add("cello", winds.line("cello", ev, N, 1) + 0.7 * winds.line("cello", ev, N, 2), -19.5, at=-0.18, send=-9)
    # 時計の間に、もう1つの小さな時計。後ろの半分では、その間にも
    tk = [Note(t, 0.2, 60, 0.60, "l") for t in range(1, STOP, 2)] + [Note(t + 0.5, 0.2, 60, 0.40) for t in range(S3, STOP)]
    mix.add("ticks", perc.play("tick", p(tk, "da.tk", 0.0015, 0.05), N, 0.25), -31.0, send=-12)
    hb = [Note(8 * i + o, 1, 60, v, "a") for i in range(8) for o, v in ((0, 0.58), (0.75, 0.40))]
    mix.add("heart", perc.play("timpani", p(hb, "da.hb", 0.003, 0.04), N, -0.05), -27.0, send=-13)
    return Song("finale_low", "Am", BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=0.5)


def mid() -> Song:
    tempo, ch, mix, parts, p = _start()
    N = mix.n
    run = []
    for b, text in enumerate(RUN.split("|")):
        for i, q in enumerate(text.split()):
            t0, m = 4 * b + i, midi(q)
            if t0 < STOP:
                run += [Note(t0 + k / 4, 0.23, m - (k == 2), (0.72 if k == 0 else 0.46) * (0.86 + 0.16 * b / 31)) for k in range(4)]
    parts["violins"] = run
    mix.add("violins", winds.ensemble(p(run, "da.vn", 0.0025), N, "da.vn", players=4, attack=0.010, release=0.045, bright=1.5, width=0.75), -20.0, at=0.12, send=-12)
    # 低い金管。前の半分は、息の長い和音。後ろの半分は、3+3+2 で打つ
    vs = voicings(ch, 48, 64, 3)
    long = [(0, 3.7, 1.0, "")]
    hit = [(0, 0.8, 1.0, "'>"), (1.5, 0.8, 0.88, "'"), (3, 0.7, 0.94, "'")]
    vo = torino._voices(ch.items[:16], vs[:16], 3, long, 0.46)
    for a, b in zip(vo, torino._voices(ch.items[16:], vs[16:], 3, hit, 0.62)):
        a += [n for n in b if n.at < STOP]
    parts["trombone"] = [n for v in vo for n in v]
    mix.add("trombone", torino._choir("to_trombone", [p(v, f"da.tb{i}") for i, v in enumerate(vo)], N), -22.5, at=-0.16, send=-10)
    dr = [Note(4 * b + a, 0.5, 60, v * (0.85 + 0.15 * b / 31), "h") for b in range(32) for a, v in ((0, 0.84), (1.5, 0.60), (3, 0.70)) if 4 * b + a < STOP]
    mix.add("drum", perc.play("drum", p(dr, "da.dr", 0.003, 0.05), N, 0.0), -23.5, send=-13)
    sn = [Note(4 * b + k / 4, 0.2, 60, 0.50 * (1.0 if k in (0, 6, 12) else 0.55 if k % 2 == 0 else 0.36)) for b in range(16, 32) for k in range(16) if 4 * b + k / 4 < STOP]
    sn += [Note(4 * b + 3 + k / 4, 0.2, 60, 0.18 + 0.05 * k) for b in range(1, 16, 2) for k in range(4)]
    mix.add("snare", perc.play("to_snare", p(sn, "da.sn", 0.003, 0.07), N, 0.18), -27.0, send=-12)
    return Song("finale_mid", "Am", BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=0.5)


def theme() -> Song:
    tempo, ch, mix, parts, p = _start()
    N = mix.n
    up = melody(UP, S3, 0.72, BAR)
    for n in up:
        n.vel *= 0.90 + 0.18 * (n.at - S3) / 32
    top = melody(TOP, S4, 0.78, BAR)
    hn = melody(CALL, S1, 0.70, BAR) + [n.moved(semis=-12) for n in up + top]
    parts["horn"] = hn
    ev = p(hn, "da.hn", 0.006, 0.04)
    mix.add("horn", sum(winds.line("horn", ev, N, s) for s in "xyz"), -19.5, at=-0.15, send=-9)
    parts["to_tromba"] = up + top
    tr = p(up + top, "da.tr", 0.006, 0.04)
    mix.add("tromba", winds.line("to_tromba", tr, N, "a") + 0.7 * winds.line("to_tromba", tr, N, "b"), -20.5, at=0.16, send=-10)
    hi = melody(FRANK, S2, 0.66, BAR) + up + top
    parts["strings_high"] = hi
    ev = p(hi, "da.hi", 0.008, 0.04)
    mix.add("strings_high", winds.ensemble(ev, N, "da.hi", players=6, attack=0.07, release=0.20, bright=0.5), -20.5, at=0.08, send=-8)
    # 兄の節の頭を、ホルンの下で、低い金管がもう一度
    ti = [Note(4 * b + a, 1, 60, v * (0.86 + 0.14 * b / 31), k) for b, k in enumerate(KETTLE) for a, v in ((0, 0.86), (1.5, 0.62), (3, 0.70)) if 4 * b + a < STOP]
    ti += [Note(S3 - 1 + k / 4, 0.3, 60, 0.44 + 0.10 * k, "e") for k in range(4)] + [Note(S4 - 1 + k / 4, 0.3, 60, 0.50 + 0.10 * k, "e") for k in range(4)]
    mix.add("timpani", perc.play("timpani", p(ti, "da.ti", 0.003, 0.05), N, -0.08), -22.5, send=-12)
    return Song("finale_theme", "Am", BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=0.8)
