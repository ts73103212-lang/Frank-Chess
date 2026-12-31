"""フィレンツェの曲と、丘にとどく鐘。

ほかの街と聞きちがえないように、作りから変えてある。**ギター・マンドリン・タンバリンと、「タータ・タン」の足どりは使わない。**
散歩（firenze_walk）: 古い宮廷の踊り。3拍子のニ調ドリア（シがナチュラル）。主役はチェンバロ。レとラを鳴らしつづける低音、太鼓、縦笛。石の広間の響き。
  かくした主題は、ホルンの長い音。2小節ずつ Re Mi Fa Sol La と5段登る（昔の作曲家が、長い節を低い声にかくしたやり方）。
一局（firenze_duel）: 低い弦が、レからラまで半音ずつ沈む（バスは8小節でひとまわり）。心音のような太鼓、ふるえる高い弦、頭の拍を休んで跳び上がる節。
  弦どうしの追いかけ合いは、1小節ずつの受けわたし → 重なり合い、とつまっていく。
丘（firenze_colle）: 散歩の節を、ずっとゆっくり。ハープと縦笛と弦。
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

from .. import mallets, perc, strings, winds
from ..arrange import low_line, voicings
from ..catalog import Track
from ..core import SR, db, eq, hz, lufs, pan, place, rng, secs
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, perform
from ..sfx import sfx, wrap_place
from ..sfx.town import _settle
from ..songs import Song

BGM = (
    Track("firenze_walk", "firenze", "walk", gain=0.72, quality=7.5, out_sr=24000),
    Track("firenze_duel", "firenze", "duel", gain=0.72, quality=7.5, out_sr=24000),
    Track("firenze_duel_hot", "firenze", "duel_hot", gain=0.72, quality=8, out_sr=24000),
    Track("firenze_colle", "firenze", "colle", gain=0.72, quality=7.5, out_sr=24000),
)

BAR = 3


def part(ch, a, b):
    return Changes([x for x in ch.items if a <= x[0] < b])


# ---------------------------------------------------------------- この街だけの楽器

# 縦笛。息の音が少なめで、しゃくらず、まっすぐ。口笛よりうつろな音（2倍音がほとんど無い）
winds.PRESETS["recorder"] = dict(
    table=winds._table([(60, [0, -30, -15, -36, -27, -44]), (74, [0, -27, -19, -38, -34, -48]), (88, [0, -24, -27, -44, -46, -58])], 6),
    attack=0.022, release=0.045, vib=5, vrate=4.6, scoop=-9, glide=0.016, soft=-2.0, noise=0.030, chiff=0.16, dip=0.45,
    body=(("hp", 300), ("pk", 1500, 1.5, 0.8), ("hs", 5000, -3)),
)  # fmt: skip


def _jack(pitch, dur, vel, r):
    """チェンバロの1音。鳥の羽の軸のつめが、弦のはし近くをはじく。2本の弦と、1オクターブ上の弦。離すと、つめが戻って「カチ」。"""
    f0 = float(hz(pitch))
    n = secs(dur + 0.30)
    t0 = float(np.interp(pitch, [38, 50, 62, 74, 86], [5.0, 4.0, 2.8, 1.8, 1.1]))
    out = np.zeros(n)
    for mul, cents, g, beta in ((1, -1.2, 0.60, 0.11), (1, 1.4, 0.45, 0.16), (2, 0.6, 0.34, 0.13)):
        f = f0 * mul * 2 ** ((cents + r.normal(0, 0.5)) / 1200)
        p = strings._pulse(SR / f, beta, max(8200, f * 2.5), 0.07, r, noise_ms=1.4)
        out += g * strings.ring(f, n, [(int(r.uniform(0, 0.0015) * SR), p)], t0=t0 / mul**0.5, th=0.62, fh=5200, planes=((0.0, 1.0, 1.0),), off=secs(dur), t_off=0.07)
    k = secs(0.018)
    place(out, eq(r.standard_normal(k) * np.exp(-np.arange(k) / (0.003 * SR)), ("bp", 2600, 0.8)), secs(dur), 0.05)
    return out * 10 ** ((vel - 1) * 9 / 20)  # つめではじくので、強く弾いてもあまり大きくならない


@lru_cache(maxsize=None)
def _jack_level(pitch):
    return db((-20.0 - lufs(strings.through("harp", _jack(pitch, 0.7, 0.7, rng("cembalo", "level", pitch)))[: secs(0.6)])) * 0.85)


def cembalo(events, n):
    dry = np.zeros(n)
    for i, e in enumerate(events):
        d = e.dur * (0.55 if "'" in e.art else 0.96)
        place(dry, _jack(e.pitch, d, e.vel, rng("cembalo", i, e.pitch, round(e.t, 4))), secs(e.t), _jack_level(e.pitch))
    return eq(strings.through("harp", dry), ("hp", 90, 0.7), ("pk", 260, -2.5, 0.9), ("pk", 2400, 2.5, 0.8), ("pk", 4800, 2.0, 0.8))


# ---------------------------------------------------------------- 散歩

# 踊りの節: 5度跳んでから、ころころ下りる
DANZA = (
    "D5:1 A5:1 A5:.5_ G5:.5 | F5:.5_ G5:.5 A5:1 D5:1 | E5:1 G5:1 G5:.5_ F5:.5 | E5:.5_ F5:.5 G5:1 C5:1 |"
    "D5:1 A5:1 B5:.5_ C6:.5 | D6:1.5 C6:.5_ B5:1 | A5:.5_ G5:.5 E5:.5_ D5:.5 C5:1 | D5:2 r:1"
)
SOTTO = (  # その下の声（3度と6度）
    "A4:1 F5:1 F5:.5_ E5:.5 | D5:.5_ E5:.5 F5:1 A4:1 | C5:1 E5:1 E5:.5_ D5:.5 | C5:.5_ D5:.5 E5:1 G4:1 |"
    "A4:1 F5:1 G5:.5_ A5:.5 | B5:1.5 A5:.5_ G5:1 | E5:.5_ E5:.5 C5:.5_ B4:.5 A4:1 | A4:2 r:1"
)
GIRO = (  # 縦笛の、くるくる回る変奏。節と重ねても濁らない
    "A5:.5_ B5:.5 A5:.5_ G5:.5 F5:1 | D5:.5_ E5:.5 F5:.5_ G5:.5 A5:1 | G5:.5_ A5:.5 G5:.5_ F5:.5 E5:1 | C5:.5_ D5:.5 E5:.5_ F5:.5 G5:1 |"
    "A5:.5_ B5:.5 C6:.5_ B5:.5 A5:1 | B5:.5_ C6:.5 D6:1 B5:1 | C6:.5_ B5:.5 A5:.5_ G5:.5 E5:1 | D5:2 r:1"
)
CH_A = "Dm | Dm | C | C | Dm | G | Am | Dm"
SCALA = "D4:3_ | D4:3 | E4:3_ | E4:3 | F4:3 | G4:3 | A4:3_ | A4:3"  # かくした5段
# まん中の、広い歌
SALA = "C6:2 A5:1 | G5:2 E5:1 | A#5:2_ G5:1 | F5:1.5_ E5:.5_ D5:1 | A5:1 C6:1 F5:1 | E5:1 G5:1 C5:1 | A#5:1.5_ A5:.5_ G5:1 | E5:2 C#5:1"
CH_B = "F | C | Gm | Dm | F | C | Em7b5 | A7"


def walk() -> Song:
    bars, bpm = 40, 120
    A, A2, B, C, D, end = 0, 24, 48, 72, 96, 120
    tempo = Tempo(bpm, BAR * bars)
    ch = sum((Changes.parse(CH_A, BAR, t) for t in (A2,)), Changes.parse(CH_A, BAR, A)) + Changes.parse(CH_B, BAR, B) + Changes.parse(CH_A, BAR, C) + Changes.parse(CH_A, BAR, D)
    mix = Mix(tempo.samples, secs(2.6), room="hall")
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.006, d=0.05: perform(ev, tempo, tag, t, d)

    # ---- チェンバロ: 右手が節、左手がレとラの鳴りつづける低音
    right = melody(DANZA, A, 0.74, BAR) + melody(DANZA, A2, 0.78, BAR) + melody(DANZA, D, 0.86, BAR)
    parts["cembalo"] = right
    mix.add("cembalo", cembalo(p(right, "f2.rh"), N), -19.5, at=0.12, send=-13)
    left = []
    for t0 in [*range(A, B, BAR), *range(D, end, BAR)]:
        left += [Note(t0, 1.9, 50, 0.62), Note(t0 + 1, 0.9, 57, 0.48), Note(t0 + 1, 0.9, 62, 0.46), Note(t0 + 2, 0.9, 57, 0.50)]
    # まん中は、右手が休まず走る
    mid = part(ch, B, C)
    for (t0, d, _), v in zip(mid.items, voicings(mid, 57, 74, 3)):
        left += [Note(t0 + 0.5 * k, 0.46, v[j], 0.60 if k in (0, 3) else 0.46) for k, j in enumerate((0, 2, 1, 2, 0, 1))]
    left += [Note(t0, 2.6, q, 0.62) for t0, d, q, _ in low_line(mid, lo=41, hi=53)]
    parts["cembalo_left"] = left
    mix.add("cembalo_left", cembalo(p(left, "f2.lh"), N), -24.0, at=-0.10, send=-13)

    # ---- 弦: まん中の広い歌と、終わりの節の重ね
    vn = melody(SALA, B, 0.70, BAR) + melody(DANZA, D, 0.62, BAR)
    parts["violin"] = vn
    mix.add("violin", winds.ensemble(p(vn, "f2.vn", 0.010, 0.04), N, "f2.vn", players=5, attack=0.09, release=0.25, bright=-0.5), -22.0, at=-0.24, send=-9)
    va = melody(SOTTO, D, 0.56, BAR)
    parts["viola"] = va
    mix.add("viola", winds.ensemble(p(va, "f2.va", 0.010, 0.04), N, "f2.va", players=4, attack=0.09, release=0.22, bright=-1.0), -28.0, at=0.30, send=-10)
    # 鳴りつづける低音（まん中だけ、動く）
    dr = [Note(t0, BAR * 2, q, v) for a, b, v in ((A2, B, 0.40), (C, D, 0.44), (D, end, 0.52)) for t0 in range(a, b, BAR * 2) for q in (38, 45, 50)]
    dr += [Note(t0, d, q, 0.50) for t0, d, q, _ in low_line(mid, lo=38, hi=50)]
    parts["drone"] = dr
    mix.add("drone", winds.ensemble(p(dr, "f2.dr", 0.010, 0.03), N, "f2.dr", players=3, attack=0.16, release=0.30, bright=1.0, width=0.5, low=True), -25.5, send=-12)

    # ---- 縦笛: 2回目は下の声、4つめはひとり舞台、終わりは上でくるくる
    rec = melody(SOTTO, A2, 0.62, BAR) + melody(GIRO, C, 0.74, BAR) + melody(GIRO, D, 0.72, BAR)
    parts["recorder"] = rec
    mix.add("recorder", winds.line("recorder", p(rec, "f2.rc", 0.007, 0.05), N), -22.5, at=0.30, send=-9)
    # ---- ホルン: かくした5段
    hn = melody(SCALA, A2, 0.50, BAR) + melody(SCALA, D, 0.66, BAR)
    parts["horn"] = hn
    mix.add("horn", winds.line("horn", p(hn, "f2.hn", 0.010, 0.04), N), -26.0, at=-0.32, send=-8)

    # ---- 太鼓: ドン・トト・ドン。はじめの4小節は、チェンバロひとり
    tb, kn = [], []
    for t0 in range(A + 12, end, BAR):
        if B <= t0 < C - 6:
            continue
        v = 0.66 if t0 >= C else 0.50
        tb += [Note(t0, 0.6, 60, v), Note(t0 + 2, 0.5, 60, v * 0.72)]
        kn += [Note(t0 + 1, 0.3, 60, v * 0.80, "k"), Note(t0 + 1.5, 0.3, 60, v * 0.62, "k")]
        if t0 % 12 == 9:
            kn += [Note(t0 + 2.5, 0.3, 60, v * 0.76, "k")]
    q = lambda ev, tag: perform(ev, tempo, tag, 0.004, 0.06)
    mix.add("drum", perc.play("drum", q(tb, "f2.tb"), N, 0.0), -26.5, send=-11)
    mix.add("rim", perc.play("drum", q(kn, "f2.kn"), N, 0.22), -31.0, send=-11)
    return Song("firenze_walk", "Dm", bpm, tempo, mix, ch, parts, bus_bands=(("hp", 40, 0.7), ("pk", 320, -1.0, 0.8), ("pk", 2600, 1.0, 0.7), ("hs", 2900, 2.0, 0.6)), room_gain=1.0)


# ---------------------------------------------------------------- 橋の上の一局

D_BPM, D_BARS = 144, 48
GROUND = "Dm | A/C# | F/C | G/B | Gm/Bb | Em7b5/Bb | A7 | A7"  # 低音が レ・ド#・ド・シ・シ♭・シ♭・ラ・ラ と沈む
GELO = "Dm | Eb/D | Dm | Eb/D | Gm/D | Eb/D | A7 | A7"  # 沈まずに、半音だけ上がっては戻る
SALITA = "Dm/A | A7 | F/A | G/A | Dm/A | Gm/A | A7 | A7"  # 低音はラのまま、上だけが登る
CH_D = " | ".join([GROUND, GROUND, GROUND, GELO, GROUND, SALITA])
S1, S2, S3, S4, S5, S6 = (24 * i for i in range(6))
# 頭の拍を休んで跳び上がり、半音でくずれる。最後の小節は、息を止める
CACCIA = (
    "r:.5 D5:.5' A5:1> G#5:.5_ A5:.5", "r:.5 C#5:.5' G5:1> F5:.5_ E5:.5", "r:.5 C5:.5' F5:1> E5:.5_ F5:.5", "r:.5 B4:.5' F5:1> E5:.5_ D5:.5",
    "r:.5 A#4:.5' D5:1> C#5:.5_ D5:.5", "r:.5 A#4:.5' E5:1> D5:.5_ C#5:.5", "C#5:.5' E5:.5' G5:.5' A#5:.5' A5:1>", "r:3",
)  # fmt: skip
# それに下からからむ、長い声
OMBRA = "F4:3 | E4:3 | A4:2 G4:1 | G4:3 | G4:2 F4:1 | E4:3 | E4:1.5 G4:1.5 | C#4:3"


@lru_cache(maxsize=1)
def _duel():
    return Tempo(D_BPM, BAR * D_BARS), Changes.parse(CH_D, BAR)


def _caccia(at, vel, bars, semis=0):
    """CACCIA のうち、bars 番目の小節だけ"""
    return [x for b in bars for x in melody(CACCIA[b], at + BAR * b, vel, BAR, semis)]


def duel() -> Song:
    """考えるじゃまをしない小ささで、ずっと落ちつかない曲"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(2.4), room="hall")
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.005, d=0.05: perform(ev, tempo, tag, t, d)
    lows = low_line(ch, lo=39, hi=50)

    # 足もと: 短く刻む低い弦。2拍目の裏で、半音だけ上か下をのぞく
    os = []
    for b, (t0, d, q, c) in enumerate(lows):
        peek = q + (1 if b % 2 == 0 else -1)
        v = 0.56 if t0 < S2 else 0.62
        if b % 8 == 7 and t0 < S6:  # 息を止める小節: 頭だけ
            os += [Note(t0, 0.36, q, v)]
            continue
        os += [Note(t0 + k, 0.36, m, v * g) for k, m, g in ((0, q, 1.0), (1, q, 0.62), (1.5, q, 0.86), (2, peek, 0.80), (2.5, q, 0.60))]
    parts["ostinato"] = os
    mix.add("ostinato", winds.ensemble(p(os, "fd.os"), N, "fd.os", players=4, attack=0.030, release=0.09, bright=2.5, width=0.35, low=True), -21.5, at=-0.08, send=-15)
    parts["pizz"] = [Note(x.at, 0.4, x.pitch + 12, x.vel * 0.9) for x in os if (x.at % BAR) in (0, 1.5)]
    mix.add("pizz", strings.play("pizz", p(parts["pizz"], "fd.pz"), N), -27.0, at=0.24, send=-12)

    # 心音: ドッ・クン
    hb = [Note(t0 + k, 0.5, 60, v, "h") for t0 in range(0, 144, BAR) for k, v in ((0, 0.66), (0.5, 0.44))]
    mix.add("heart", perc.play("drum", p(hb, "fd.hb", 0.003, 0.05), N, 0.0), -27.0, send=-16)

    # 高い弦: ふるえたまま動かない音。半音ずつ、ゆっくり息をつめる
    hi = []
    for at, text, v in (
        (S1, "A5:6 | A5:6 | A#5:6 | A5:3 r:3", 0.46), (S2, "D6:3 | C#6:3 | C6:3 | B5:3 | A#5:6 | A5:3 r:3", 0.44),
        (S4, "A5:3 | A#5:3 | A5:3 | A#5:3 | D6:3 | D#6:3 | C#6:3 | A5:2 r:1", 0.60), (S5, "D6:3 | C#6:3 | C6:3 | B5:3 | A#5:6 | A5:3 r:3", 0.50),
    ):  # fmt: skip
        hi += melody(text, at, v)
    parts["tremolo"] = hi
    mix.add("tremolo", winds.ensemble(p(hi, "fd.hi", 0.008, 0.03), N, "fd.hi", players=5, attack=0.5, release=0.35, bright=1.5, trem=0.75), -26.0, at=0.10, send=-9)

    # 追いかけ合い: 低い声が1小節、高い声が1小節 → 全部をひとりで → 2人が重なる
    va = _caccia(S2, 0.68, (0, 2, 4, 6), -12) + melody(OMBRA, S3, 0.54, BAR) + _caccia(S5, 0.66, range(7), -12)
    vn = _caccia(S2, 0.68, (1, 3, 5)) + _caccia(S3, 0.72, range(7))
    # 重なり: 半小節おくれて、上の声が長い音で押さえる
    vn += melody("r:1.5 F5:1.5 | r:1.5 E5:1.5 | r:1.5 A5:1.5 | r:1.5 G5:1.5 | r:1.5 G5:1.5 | r:1.5 A#5:1.5 | r:1.5 G5:1.5 | r:3", S5, 0.72, BAR)
    # 登り: かくした5段（Re Mi Fa Sol La）を1小節ずつ、その先の半音まで
    vn += melody("D5:2.5' r:.5 | E5:2.5' r:.5 | F5:2.5' r:.5 | G5:2.5' r:.5 | A5:2.5' r:.5 | A#5:2.5' r:.5 | C#6:3 | r:3", S6, 0.78, BAR)
    va += melody("A4:.5' A4:.5' r:1 A4:.5' A4:.5' | G4:.5' G4:.5' r:1 G4:.5' G4:.5' | A4:.5' A4:.5' r:1 A4:.5' A4:.5' | B4:.5' B4:.5' r:1 B4:.5' B4:.5' |"
                 "D5:.5' D5:.5' r:1 D5:.5' D5:.5' | D5:.5' D5:.5' r:1 D5:.5' D5:.5' | E5:.5' E5:.5' E5:.5' E5:.5' G5:1> | r:3", S6, 0.62, BAR)  # fmt: skip
    parts["viola"], parts["violin"] = va, vn
    short = lambda ev: [Note(x.at, x.dur * (0.6 if "'" in x.art else 1), x.pitch, x.vel) for x in ev]
    mix.add("viola", winds.ensemble(p(short(va), "fd.va", 0.006), N, "fd.va", players=4, attack=0.04, release=0.13, bright=1.0), -22.5, at=-0.34, send=-12)
    mix.add("violin", winds.ensemble(p(short(vn), "fd.vn", 0.006), N, "fd.vn", players=4, attack=0.04, release=0.14, bright=1.0), -22.5, at=0.26, send=-11)
    return Song("firenze_duel", "Dm", D_BPM, tempo, mix, ch, parts, bus_bands=(("hp", 40, 0.7), ("pk", 300, -1.0, 0.8), ("pk", 2600, 1.0, 0.7), ("hs", 2900, 2.0, 0.6)), room_gain=1.0)


def duel_hot() -> Song:
    """上に重ねる、太鼓と低い弦。長さと小節と和音は duel とおなじ"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(2.4))
    N = mix.n
    dr, ti, wd, lo = [], [], [], []
    for b, (t0, d, p, c) in enumerate(low_line(ch, lo=39, hi=50)):
        dr += [Note(t0, 0.5, 60, 0.74), Note(t0 + 1, 0.4, 60, 0.42), Note(t0 + 1.5, 0.4, 60, 0.62), Note(t0 + 2.5, 0.4, 60, 0.50)]
        if b % 4 == 3:
            dr += [Note(t0 + 2, 0.3, 60, 0.50), Note(t0 + 2.75, 0.2, 60, 0.56)]
        if b % 8 in (0, 6):
            ti.append(Note(t0, 2, 60, 0.62, "a" if b % 8 == 6 or t0 >= S6 else "d"))
        wd += [Note(t0 + 2, 0.2, 60, 0.42, "l" if b % 2 else "")]
        lo += [Note(t0 + j * 0.5, 0.42, p, 0.62 if j in (0, 3) else 0.44) for j in range(6)]
    for k in range(6):  # 終わりの2小節は、せり上がる
        ti.append(Note(S6 + 21 + k * 0.5, 0.5, 60, 0.40 + 0.06 * k, "a"))
    mix.add("drum", perc.play("drum", perform(dr, tempo, "fh.dr", 0.004, 0.06), N, 0.0), -24.0, send=-14)
    mix.add("timpani", perc.play("timpani", perform(ti, tempo, "fh.ti", 0.004, 0.05), N, -0.1), -24.0, send=-12)
    mix.add("wood", perc.play("wood", perform(wd, tempo, "fh.wd", 0.004, 0.07), N, 0.4), -35.0, send=-10)
    mix.add("low", winds.ensemble(perform(lo, tempo, "fh.lo", 0.005, 0.05), N, "fh.lo", players=4, attack=0.05, release=0.12, bright=1.0, width=0.3), -23.0, send=-16)
    return Song("firenze_duel_hot", "Dm", D_BPM, tempo, mix, ch, {"low": lo}, bus_bands=(("hp", 40, 0.7), ("pk", 420, 2.0, 0.7)), room_gain=1.0)


# ---------------------------------------------------------------- 夕焼けの丘


def colle() -> Song:
    """散歩の節を、ゆっくり。縦笛がひとりで歌い、弦が受ける。ハープと、遠い鉄琴"""
    bars, bpm = 16, 80
    tempo = Tempo(bpm, BAR * bars)
    ch = Changes.parse(CH_A, BAR) + Changes.parse("F | C | Gm | Dm | F | C | Asus4 | Dm", BAR, 24)
    mix = Mix(tempo.samples, secs(3.0), room="hall")
    N = mix.n
    p = lambda ev, tag, t=0.012, d=0.05: perform(ev, tempo, tag, t, d)
    vo = voicings(ch, 52, 69, 3)
    hp = [Note(t0 + 0.5 * j, min(2.0, 3 - 0.5 * j), q, 0.46 - 0.03 * j) for (t0, d, c), v in zip(ch.items, vo) for j, q in enumerate((v[0] - 12, v[0], v[1], v[2], v[1]))]
    solo = melody(DANZA, 0, 0.56, BAR)
    st = melody("C6:2 A5:1 | G5:2 E5:1 | A#5:2_ G5:1 | F5:2 D5:1 | A5:1 C6:1 F5:1 | E5:1 G5:1 C5:1 | E5:1.5_ D5:.5_ E5:1 | D5:3", 24, 0.60, BAR)
    pad = [Note(t0, d, q, 0.36) for (t0, d, _), v in zip(ch.items, vo) for q in v]
    gl = [Note(t, 2, q, 0.34) for t, q in ((10, 79), (22, 86), (34, 81), (45.9, 86))]
    parts = {"harp": hp, "recorder": solo, "violin": st, "pad": pad, "glock": gl}
    mix.add("harp", strings.play("harp", p(hp, "fc.hp"), N), -23.0, at=-0.22, send=-9)
    mix.add("recorder", winds.line("recorder", p(solo, "fc.rc", 0.015), N), -22.0, at=0.16, send=-6)
    mix.add("violin", winds.ensemble(p(st, "fc.st", 0.015, 0.04), N, "fc.st", players=4, attack=0.25, release=0.6, bright=-1.5), -23.0, at=0.05, send=-7)
    mix.add("pad", winds.ensemble(p(pad, "fc.pd", 0.012, 0.04), N, "fc.pd", attack=0.8, release=1.0, bright=-3.0), -27.5, send=-8)
    mix.add("glock", mallets.play("glock", p(gl, "fc.gl", 0.010), N, center=80), -34.0, at=0.3, send=-6)
    return Song("firenze_colle", "Dm", bpm, tempo, mix, ch, parts, bus_bands=(("hp", 40, 0.7), ("pk", 320, -1.0, 0.8), ("pk", 2600, 1.0, 0.7), ("hs", 2900, 2.0, 0.6)), room_gain=1.5)


# ---------------------------------------------------------------- 鐘


@sfx("firenze_campane", -33, stereo=True, loop=16.0, kbps=40, out_sr=24000)
def campane(k):
    """丘の下の街から、とどく鐘。大きい鐘がゆっくり、小さい鐘が2つ。曲の Re と La に合わせてある"""
    n = secs(16.0)
    out = np.zeros((n, 2))
    for i, (at, m, g, side) in enumerate(((0.4, 50, 1.0, -0.15), (3.1, 57, 0.5, 0.3), (5.7, 50, 0.85, -0.15), (8.3, 62, 0.34, 0.45), (9.4, 57, 0.42, 0.3))):
        x = mallets.bell(m, 5.0, 0.8, rng("fi.bell", i))
        wrap_place(out, pan(eq(x, ("lp", 2000), ("hs", 1200, -5)), side) * g * 0.3, secs(at))
    return _settle(out, send=-5, room="far")
