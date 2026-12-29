"""対局の曲。calm（考える）と tense（際どい局面）の2つで1組。

テンポ・長さ・小節割り・和音がまったく同じなので、同時に再生して音量だけ入れ替えればそのまま移れる。
ギターとベースは同じ演奏データを両方に使う。切り替えの途中で二重に聞こえないのはそのため。

盤の上の隠し味: 17小節目から、1小節に1段ずつ Do Re Mi Fa Sol La Si と登り、25小節目の頭で高い Do に着く。
calm ではビブラフォンが、tense では弦が、その「8段目へ向かうポーン」を受け持つ。
"""

from __future__ import annotations

from functools import lru_cache

from .. import mallets, perc, strings, winds
from ..arrange import low_line, pick, voicings
from ..core import secs, smoothstep
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, midi, perform
from . import Song

BAR = 4
BARS = 28
BPM = 84
CHORDS = (
    "Am9 | Em7/G | Fmaj7 | C/E | Dm7 | Am/C | Fmaj7 | E7sus4 E7 |"
    "Am9 | Em7/G | Fmaj7 | C/E | Dm7 | G | Cmaj7 | Cadd9 |"
    "Fmaj7 | G/F | Em7 | Dm7 | C/E | Fmaj7 | E7sus4 | E7 |"
    "Am9 | Fmaj7 | Dm7 | E7sus4 E7"
)
S2, S3, S4 = 32, 64, 96
CLIMB = ["C5", "D5", "E5", "F5", "G5", "A5", "B5"]


@lru_cache(maxsize=1)
def _shared():
    """両方の曲で使う、ギターとベースの演奏。"""
    tempo = Tempo(BPM, BAR * BARS)
    ch = Changes.parse(CHORDS, BAR)
    n = tempo.samples + secs(2.4)

    def pattern(k, c):
        t0, d, _ = ch.items[k]
        if d < 4:
            return "B 3 2 3"
        if t0 < S2:
            return "B . 3 2 1 2 3 ." if k % 2 == 0 else "B . 4 3 2 3 . 3"
        if t0 < S3:
            return "B 4 3 2 1 2 3 4" if k % 2 == 0 else "B . 3 2 1 2 3 2"
        if t0 < S4:
            return "B 4 3 2 3 1 2 3"
        return "B . 3 2 1 . 3 ."

    g = pick(ch, pattern, vel=0.50, top_vel=0.85, bass_vel=1.1, soft=0.25)
    shape = lambda b: 0.94 + 0.10 * float(smoothstep((b - 56) / 36)) - 0.10 * float(smoothstep((b - 96) / 8))
    guitar = strings.play("guitar", perform(g, tempo, "m.gt", 0.007, 0.09, shape=shape), n)
    bass = []
    line = low_line(ch, lo=33, hi=45)
    for i, (t0, d, p, c) in enumerate(line):
        bass.append(Note(t0, d * 0.9 if d < 4 else 2.7, p, 0.56))
        if d >= 4 and i % 2:
            nxt = line[(i + 1) % len(line)][2]
            s = [m for m in range(min(p, nxt) + 1, max(p, nxt)) if m % 12 in (0, 2, 4, 5, 7, 9, 11)]
            bass.append(Note(t0 + 3, 0.9, s[-1] if s and nxt > p else s[0] if s else p, 0.42))
    b = strings.play("bass", perform(bass, tempo, "m.bs", 0.006, 0.05, lean=0.003), n)
    return tempo, ch, g, bass, guitar, b


def _pad_notes(ch, lo, hi, v):
    out = []
    for (t0, d, _), vv in zip(ch.items, voicings(ch, lo, hi, 3)):
        out += [Note(t0, d, p, v) for p in vv]
    return out


def calm() -> Song:
    tempo, ch, g, bass, guitar, b = _shared()
    mix = Mix(tempo.samples, secs(2.4))
    N = mix.n
    mix.add("guitar", guitar, -23.0, at=-0.22, send=-11, bands=[("pk", 260, -1.0, 1.0)])
    mix.add("bass", b, -25.5, send=-20, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 4.5, 0.7)])

    # ビブラフォン: 1小節に1〜2音だけ。考えごとの邪魔をしない
    vb = melody(
        "r:2 B4:2 | r:2.5 D5:1.5 | r:2 E5:2 | r:2.5 G4:1.5 | r:2 C5:2 | r:2.5 E5:1.5 | r:2 C5:2 | A4:2 G#4:2 |"
        "r:2 B4:.5 E5:1.5 | r:2.5 B4:1.5 | r:2 A4:.5 C5:1.5 | r:4 | r:2 F5:.5 D5:1.5 | r:2.5 B4:1.5 | r:2 E5:2 | r:2 D5:.5 G4:1.5",
        0, 0.52, BAR,
    )  # fmt: skip
    step = [Note(S3 + 4 * i, 3.6, midi(p), 0.56) for i, p in enumerate(CLIMB)] + [Note(S3 + 28 + 2, 1.8, midi("B4"), 0.40)]
    end = melody("C6:2 B5:2 | A5:4 | F5:2 D5:2 | E5:4", S4, 0.52, BAR)
    parts = {"guitar": g, "bass": bass, "vibes": vb + step + end}
    x = mallets.play("vibes", perform(vb + step + end, tempo, "m.vb", 0.010, 0.06), N, center=72)
    mix.add("vibes", x, -25.5, at=0.24, send=-8)

    pad = _pad_notes(ch, 55, 71, 0.42)
    parts["pad"] = pad
    x = winds.ensemble(perform(pad, tempo, "m.pad", 0.01, 0.04), N, "m.pad", attack=0.7, release=0.8, bright=-3.0)
    mix.add("pad", x, -29.5, send=-9)

    # ブラシは時計のように規則的だと気が散る。4小節で1回りする、不ぞろいな息づかいで
    br = []
    swirl = ([(1, 0.40), (3, 0.44)], [(3, 0.46)], [(1, 0.36), (2.5, 0.28), (3, 0.42)], [(1.5, 0.36)])
    for k in range(8, 24):
        br += [Note(4 * k + t, 1, 60, v, "~") for t, v in swirl[k % 4]]
    mix.add("brush", perc.play("brush", perform(br, tempo, "m.br", 0.006, 0.10), N, 0.15), -40.0, send=-14)
    return Song("match_calm", "Am", BPM, tempo, mix, ch, parts, bus_bands=(("hp", 38, 0.7), ("pk", 300, -1.0, 0.8), ("pk", 2600, 2.5, 0.6), ("hs", 2900, 3.0, 0.6)), room_gain=2.5)


def tense() -> Song:
    tempo, ch, g, bass, guitar, b = _shared()
    mix = Mix(tempo.samples, secs(2.4))
    N = mix.n
    mix.add("guitar", guitar, -26.0, at=-0.22, send=-11, bands=[("pk", 260, -1.0, 1.0)])
    mix.add("bass", b, -24.5, send=-20, bands=[("pk", 170, 1.0, 0.9), ("pk", 430, 4.5, 0.7)])
    parts = {"guitar": g, "bass": bass}

    # 心音: 「トッ・トン」。登りの終わりでは1拍ごとに速まる
    hd = []
    for k in range(BARS):
        t0 = 4 * k
        every = 1 if 22 <= k < 24 else 2
        for q in range(0, 4, every):
            hd += [Note(t0 + q, 0.4, 60, 0.74 if q == 0 else 0.64, "h"), Note(t0 + q + 0.42, 0.4, 60, 0.50, "h")]
    mix.add("heart", perc.play("drum", perform(hd, tempo, "m.hd", 0.003, 0.05), N, 0.0), -28.0, send=-16, bands=[("pk", 400, 5.0, 0.6)])

    # はじく弦の刻み（3+3+2 のアクセント）
    os = []
    va = voicings(ch, 57, 71, 3)
    for (t0, d, c), v in zip(ch.items, va):
        lowp = v[0] - 12 if v[0] - 12 >= 48 else v[0]
        seq = (lowp, v[1], v[2], v[0], v[2], v[1], v[2], v[1])
        for j in range(int(d * 2)):
            acc = 1.0 if j % 8 in (0, 3, 6) else 0.74
            os.append(Note(t0 + j * 0.5, 0.42, seq[j % 8], 0.60 * acc))
    parts["ostinato"] = os
    x = strings.play("pizz", perform(os, tempo, "m.os", 0.005, 0.07), N)
    mix.add("ostinato", x, -24.5, at=0.26, send=-12)

    # 高い弦: 動かない Mi の上で息を詰め、やがて1段ずつ登る
    hi = melody("E5:16 | E5:8 E5:8", 0, 0.50)
    lo2 = melody(
        "B4:4 B4:4 A4:4 G4:4 | A4:4 A4:4 A4:4 A4:2 G#4:2 | C5:4 B4:4 A4:4 G4:4 | A4:4 B4:4 B4:4 G4:4", 0, 0.46, 16)
    hi += melody("E5:4 E5:4 E5:4 E5:4 | F5:4 D5:4 E5:4 D5:4", S2, 0.54, 16)
    steps = [Note(S3 + 4 * i, 4, midi(p), 0.56 + 0.05 * i) for i, p in enumerate(CLIMB)] + [Note(S3 + 28, 4, midi("B5"), 0.90)]
    under = melody("A4:4 B4:4 B4:4 A4:4 | C5:4 C5:4 A4:4 G#4:4", S3, 0.56, 16)
    fall = melody("C6:4 A5:4 F5:4 E5:4", S4, 0.62) + melody("E5:4 C5:4 A4:4 A4:2 G#4:2", S4, 0.52)
    parts["strings_high"] = hi + steps + fall[:4]
    parts["strings_low"] = lo2 + under + fall[4:]
    ev = perform(hi + lo2 + steps + under + fall, tempo, "m.hi", 0.010, 0.04)
    x = winds.ensemble(ev, N, "m.hi", players=5, attack=0.30, release=0.45, bright=-0.5, trem=0.42)
    mix.add("strings_high", x, -25.0, send=-9)

    # 低い弦の持続音
    cello = [Note(t0, d, p + 12, 0.50) for t0, d, p, _ in low_line(ch, lo=33, hi=45)]
    parts["cello"] = cello
    x = winds.ensemble(perform(cello, tempo, "m.ce", 0.010, 0.04), N, "m.ce", players=4, attack=0.35, release=0.5, bright=-1.0, width=0.35)
    mix.add("cello", x, -28.0, send=-14)

    # 際どさの合図: 拍の裏で小さく鳴る木
    wd = [Note(4 * k + 3.5, 0.2, 60, 0.42, "l" if k % 2 else "") for k in range(BARS) if k % 2 == 1 or k >= 16]
    mix.add("wood", perc.play("wood", perform(wd, tempo, "m.wd", 0.004, 0.08), N, 0.4), -38.0, send=-9)
    return Song("match_tense", "Am", BPM, tempo, mix, ch, parts, bus_bands=(("hp", 38, 0.7), ("pk", 300, -1.0, 0.8), ("pk", 2600, 0.5, 0.6), ("hs", 2900, 3.0, 0.6)), room_gain=2.0)
