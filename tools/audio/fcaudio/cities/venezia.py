"""ヴェネツィアの曲。散歩の曲と、リーノとの一局の曲、その上に重なる曲。

楽器は、ガラス。ぬれた指でコップのふちをこする「ガラスのハーモニカ」と、小さなガラスの鐘は、ムラーノ島のガラスのつもりで、ここで作った。
散歩: ト短調、6/8 の、水のゆれ。太鼓も、刻む楽器も鳴らない。ハープが、舟のように上がって下りる。
      足どりは Do から Si まで、7段。ここでは走らず、1小節に1つの長い音に隠した。あと1段で高い Do、という所で、すっと水に下りる。
一局: ト短調、4/4。せかせかした3つの音が、4拍子の上を、ずれながら、まとわりつく。高い弦のさざ波は、はじめから鳴りやまず、
      低い弦は、ソと、半音上のラ♭の間を、ゆれつづける。
重ね: 一局の曲とまったく同じ長さ・小節・和音。低い弦の駆け足と、太鼓と、ガラスのさけび。
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

from .. import perc, strings, winds
from ..arrange import low_line, voicings
from ..catalog import Track
from ..core import SR, TAU, eq, fades, hz, modal, pan, place, rng, secs, smoothstep, wander
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, perform
from ..sfx import air, sfx
from ..sfx.hits import puff, strike
from ..songs import Song

BGM = (
    Track("venezia_walk", "venezia", "walk", gain=0.72, quality=7.0, out_sr=24000),
    # 重ねる2つは、必ず同じ gain にする
    Track("venezia_duel", "venezia", "duel", gain=0.68, quality=7.5, out_sr=24000),
    Track("venezia_duel_hot", "venezia", "duel_hot", gain=0.68, quality=7.8, out_sr=24000),
)
RANKS_HERE = 7  # 足どりが登る段の数


# ================================================================ ガラス


def armonica(events, n: int, tag: str, at=0.0, attack=0.20, release=0.55, shine=0.0) -> np.ndarray:
    """ガラスのハーモニカ。ほとんど混じりけのない音が、すうっと立ち上がり、ふちの回る速さで、かすかにゆれる。"""
    out = np.zeros((n, 2))
    for i, e in enumerate(events):
        r = rng(tag, i, e.pitch, round(e.t, 3))
        f = float(hz(e.pitch))
        a, rel = e.extra.get("attack", attack), e.extra.get("release", release)
        m = secs(e.dur + rel * 2.0)
        t = np.arange(m) / SR
        s = smoothstep(t / a)
        k = min(secs(e.dur), m - 1)
        s[k:] *= np.exp(-(t[k:] - t[k]) / (rel / 2.4))
        s = fades(s, 0, 0.05)
        ph = TAU * np.cumsum(f * 2 ** ((1.6 * wander(m, r, 1.5) - 9 * np.exp(-t / 0.05)) / 1200)) / SR
        turn = 1 + 0.13 * np.sin(TAU * r.uniform(3.6, 4.4) * t + r.uniform(0, TAU)) * smoothstep((t - 0.2) / 0.6)
        x = np.sin(ph) * turn
        x += 10 ** ((-19 + shine) / 20) * np.sin(2 * ph + 0.7) * turn**2
        x += 10 ** ((-23 + shine) / 20) * np.sin(3 * ph + 1.9)
        x += 0.35 * np.sin(ph * 1.0016 + r.uniform(0, TAU))  # となりのふちも、少し鳴る
        x += 0.020 * eq(r.standard_normal(m), ("bp", min(2.0 * f, 5200), 3.0)) * (1 + 3 * np.exp(-t / 0.09))  # こする指
        lv = 10 ** ((e.vel - 1) * 20 / 20) * float(np.interp(f, [200, 500, 1000, 2000], [1.5, 1.0, 0.72, 0.5]))
        place(out, pan(x * s * lv * 0.4, float(np.clip(at + (e.pitch - 76) / 60, -0.9, 0.9))), secs(e.t))
    return out


def clink(events, n: int, at=0.0, spread=0.5, ring=1.0) -> np.ndarray:
    """小さなガラスの鐘。コップを軽くはじいた音で、上の倍音が2乗の間隔でならぶ。ring を下げると、指で止めた短い音。"""
    out = np.zeros((n, 2))
    for i, e in enumerate(events):
        r = rng("clink", i, e.pitch, round(e.t, 3))
        f = float(hz(e.pitch))
        long = float(np.interp(f, [400, 900, 1800, 3600], [2.6, 2.0, 1.3, 0.8])) * ring
        m = secs(min(long * 1.1, e.dur + 1.6 * ring))
        hi = min(0, -(f * 2.32 - 2600) / 240)
        x = modal(m, [(f, long, 0), (f * 1.0022, long * 0.9, -7), (f * 2.32, long * 0.45, -10 + hi), (f * 4.25, long * 0.20, -17 + 1.6 * hi), (f * 6.63, long * 0.08, -25 + 2 * hi)])
        k = secs(0.004)
        place(x, eq(r.standard_normal(k) * np.hanning(k), ("bp", 4200, 1.0)), 0, 0.16 * e.vel)
        a = secs(0.0008)
        x[:a] *= np.linspace(0, 1, a)
        place(out, pan(fades(x, 0, 0.05) * 10 ** ((e.vel - 1) * 22 / 20) * 0.4, float(np.clip(at + r.uniform(-spread, spread), -0.9, 0.9))), secs(e.t))
    return out


# ================================================================ 散歩
BPM = 134  # 8分音符で数える
BAR, BARS = 6, 32
CH_0 = "Gm | Gm/F | Eb | D7sus4"
CH_A = "Gm | D7/F# | Gm/Bb | Cm7 | Gm/D | Cm/Eb | D7/F# | Gm"
CH_B = "Eb | Bb/D | Cm7 | Gm/Bb | Eb/G | F | Dm7 | D7"
CH_Z = "Eb | Cm7 | D7sus4 | D7"
CLIMB = "G4:5 F#4:1_ | A4:5 G4:1_ | Bb4:5 A4:1_ | C5:5 Bb4:1_ | D5:5 C5:1_ | Eb5:5 D5:1_ | F#5:6 | D5:4 r:2"
SONG = "Bb4:3_ G4:2 Bb4:1_ | D5:3_ F5:3 | Eb5:3_ D5:2 C5:1_ | D5:4 r:2 | Bb4:3_ Eb5:2 G5:1_ | F5:3_ C5:3 | D5:3_ F5:2 A5:1_ | F#5:4 r:2"
UNDER = "G4:3_ Eb4:3 | Bb4:6 | G4:6 | Bb4:4 r:2 | G4:3_ Bb4:3 | A4:6 | A4:6 | A4:4 r:2"


def _sway(ch, vel=0.5):
    """舟のゆれ。1小節で、低い音から上がって、また下りる。"""
    out = []
    for (t0, d, lo, c), v in zip(low_line(ch, lo=36, hi=50), voicings(ch, 57, 72, 3)):
        line = (lo, lo + 12 if lo + 12 < v[0] else v[0], v[1], v[2], v[1], v[0])
        for k, p in enumerate(line):
            out.append(Note(t0 + k, min(6 - k, 6 if k in (0, 3) else 2.2) - 0.02, p, vel * (1.15, 0.72, 0.80, 0.98, 0.74, 0.66)[k]))
    return out


def walk() -> Song:
    tempo = Tempo(BPM, BAR * BARS)
    A, B, A2, Z = 24, 72, 120, 168
    ch = Changes.parse(CH_0, BAR, 0) + Changes.parse(CH_A, BAR, A) + Changes.parse(CH_B, BAR, B) + Changes.parse(CH_A, BAR, A2) + Changes.parse(CH_Z, BAR, Z)
    mix = Mix(tempo.samples, secs(3.2), room="hall")
    N = mix.n
    parts = {}
    # 検算（analyze.py --score）は、知っている名前だけを見るので、歌うガラスは vibes、鐘は glock と書いておく
    lead = melody(CLIMB, A, 0.62, BAR) + melody(SONG, B, 0.68, BAR) + melody(CLIMB, A2, 0.70, BAR, 12)
    lead += melody("Bb4:6 | G4:6 | G4:6 | F#4:4 r:2", Z, 0.52, BAR)
    parts["vibes"] = lead
    mix.add("glass", armonica(perform(lead, tempo, "ve.gl", 0.020, 0.05), N, "ve.gl", at=0.10, shine=3), -20.5, send=-9)
    low = melody("D4:6 | D4:6 | G4:6 | G4:6", 0, 0.46, BAR)
    low += melody(UNDER, B, 0.50, BAR) + melody(CLIMB, A2, 0.56, BAR)
    parts["under"] = low
    mix.add("glass_low", armonica(perform(low, tempo, "ve.gu", 0.025, 0.05), N, "ve.gu", at=-0.30, attack=0.32, release=0.8), -25.0, send=-8)

    hp = _sway(ch)
    parts["harp"] = hp
    mix.add("harp", strings.play("harp", perform(hp, tempo, "ve.hp", 0.012, 0.08), N), -21.5, at=-0.12, send=-12)

    # ガラスの鐘は、しずく。歌の切れ目に、ぽつ、ぽつと落ちる
    drip = melody("r:3 G5:1 D6:2 | r:4 Bb5:2 | r:2 G5:1 Bb5:1 D6:2 | r:3 A5:1 G5:2", 0, 0.52, BAR)
    drip += melody("r:6 | r:4 D6:2 | r:6 | r:4 G6:2 | r:6 | r:4 G6:2 | r:3 D6:1 C6:1 A5:1 | r:2 Bb5:1 D6:1 G6:2", A, 0.46, BAR)
    drip += melody("r:6 | r:6 | r:6 | r:3 Bb5:1 D6:1 G6:1 | r:6 | r:6 | r:6 | r:2 A5:1 C6:1 D6:2", B, 0.46, BAR)
    drip += melody("r:1 D6:1 r:1 G6:1 r:1 Bb6:1 | r:1 D6:1 r:1 A6:1 r:2 | r:1 D6:1 r:1 G6:1 r:2 | r:1 Eb6:1 r:1 G6:1 r:2 | r:1 D6:1 r:1 G6:1 r:1 Bb6:1 | r:1 G6:1 r:1 C6:1 r:2 | r:1 A6:1 r:1 D6:1 r:1 C6:1 | r:1 Bb5:1 D6:1 G6:1 r:2", A2, 0.40, BAR)
    drip += melody("r:2 G6:1 Eb6:1 Bb5:2 | r:2 G6:1 Eb6:1 C6:2 | r:3 D6:1 A5:2 | r:4 D6:2", Z, 0.44, BAR)
    parts["glock"] = drip
    mix.add("bells", clink(perform(drip, tempo, "ve.dr", 0.014, 0.08), N, at=0.15), -26.5, send=-7)
    return Song("venezia_walk", "Gm", BPM, tempo, mix, ch, parts, bus_bands=(("hp", 44, 0.7), ("pk", 300, -1.0, 0.8), ("hs", 3000, 2.0, 0.6)), room_gain=2.5, strong=3.0)


# ================================================================ リーノとの一局
D_BPM = 128
D_BARS = 32
D_A = "Gm | Ab | Gm | D7/F# | Gm | Ab | Cm/G | D7"
D_B = "Eb | D7/F# | Gm | Ab | Cm | Gm/D | Ab/C | D7"
D_C = "Gm | D7/F# | Gm/Bb | Cm | Gm/D | Eb | D7/F# | D7"  # 足どりが登る所
CLIMB_D = "G4:1.5 F#4:.5_ G4:1 r:1 | A4:1.5 G4:.5_ A4:1 r:1 | Bb4:1.5 A4:.5_ Bb4:1 r:1 | C5:1.5 Bb4:.5_ C5:1 r:1 | D5:1.5 C5:.5_ D5:1 r:1 | Eb5:1.5 D5:.5_ Eb5:1 r:1 | F#5:1.5 Eb5:.5_ F#5:2_ | A5:2_ F#5:1 r:1"


@lru_cache(maxsize=1)
def _d():
    ch = Changes([])
    for i, c in enumerate((D_A, D_A, D_B, D_C)):
        ch = ch + Changes.parse(c, 4, 32 * i)
    return Tempo(D_BPM, 4 * D_BARS), ch


def _cling(ch, lo, hi, vel, unit=0.5, semis=0):
    """まとわりつく3つの音: 和音の音 → 半音下 → 和音の音の、となりの和音の音。3つで1組なので、4拍子の頭から、ずれていく。"""
    out, i, prev = [], 0, (lo + hi) / 2
    for t0, d, c in ch.items:
        tones = [m for m in range(lo, hi + 1) if m % 12 in c.tones]
        top = min(tones, key=lambda m: abs(m - prev) + (4 if m % 12 == c.root else 0))
        prev = top
        low = max((m for m in tones if m < top), default=top - 3)
        for k in range(int(round(d / unit))):
            p = (top, top - 1, low)[i % 3] if t0 % 32 < 28 else (top, top + 1, low)[i % 3]
            out.append(Note(t0 + k * unit, unit * 0.9, p + semis, vel * (1.0, 0.66, 0.78)[i % 3]))
            i += 1
    return out


def _throb(ch, lo=34, hi=48):
    """心臓の音のような、低い弦。どくん、どくん"""
    out = []
    for t0, _, p, _ in low_line(ch, lo=lo, hi=hi):
        for at, dur, v in ((0, 0.45, 0.80), (0.5, 0.40, 0.56), (2, 0.45, 0.72), (2.5, 0.40, 0.52)):
            out.append(Note(t0 + at, dur, p, v))
    return out


def duel() -> Song:
    tempo, ch = _d()
    mix = Mix(tempo.samples, secs(2.4))
    N = mix.n
    parts = {}
    p = lambda ev, s, t=0.004, d=0.06: perform(ev, tempo, s, t, d)
    # まとわりつく3つの音。はじめのひと回りは、止めたガラスだけ。2回目から、はじく弦が影のようについてくる
    cl = _cling(ch, 67, 79, 0.66)
    parts["cling"] = cl
    mix.add("cling", clink(p(cl, "vd.cl", 0.003, 0.05), N, at=0.12, spread=0.12, ring=0.16), -21.0, send=-14)
    sh = [n for n in _cling(ch, 55, 67, 0.60) if n.at >= 32]
    mix.add("shadow", strings.play("pizz", p(sh, "vd.sh"), N), -25.0, at=-0.30, send=-13)

    # 高い弦のさざ波。ひとつの音と、その半音上を、行ったり来たり
    hi = melody("D6:4 | Eb6:4 | D6:4 | C6:4 | D6:4 | Eb6:4 | Eb6:4 | D6:4", 0, 0.52, 4)
    hi += melody("D6:4 | Eb6:4 | D6:4 | C6:4 | D6:4 | Eb6:4 | Eb6:4 | F#6:4", 32, 0.60, 4)
    hi += melody("Bb5:4 | C6:4 | D6:4 | Eb6:4 | Eb6:4 | D6:4 | C6:4 | C6:4", 64, 0.58, 4) + melody("G5:4 | F#5:4 | G5:4 | G5:4 | Bb5:4 | Bb5:4 | C6:4 | C6:4", 64, 0.50, 4)
    hi += melody("D6:4 | D6:4 | D6:4 | Eb6:4 | D6:4 | Eb6:4 | D6:4 | F#6:4", 96, 0.66, 4)
    parts["ripple"] = hi
    mix.add("ripple", winds.ensemble(p(hi, "vd.hi", 0.008, 0.04), N, "vd.hi", players=5, attack=0.22, release=0.35, bright=1.0, trem=0.62), -23.5, send=-10)

    # 低い弦。どくん、どくん、と、沈まない長い音
    th = _throb(ch)
    parts["throb"] = th
    mix.add("throb", winds.ensemble(p(th, "vd.th"), N, "vd.th", players=4, attack=0.022, release=0.14, bright=5.0, low=True), -20.5, send=-15)
    lg = [Note(t0, d, q + 12 if q < 43 else q, 0.44) for t0, d, q, _ in low_line(ch, lo=34, hi=48)]
    parts["cello_long"] = lg
    mix.add("long", winds.ensemble(p(lg, "vd.lg"), N, "vd.lg", players=3, attack=0.25, release=0.3, bright=2.0, low=True), -27.0, at=0.2, send=-12)

    # ガラスの、ため息。2回目は、細く下りてくる。最後は、足どりが1段ずつ登る
    gl = melody("r:4 | r:4 | r:2 D5:1_ C#5:1_ | D5:3 r:1 | r:4 | r:4 | r:2 G5:1_ Eb5:1_ | D5:3 r:1", 32, 0.60, 4)
    gl += melody("G5:3_ F5:1_ | F#5:3 r:1 | G5:2_ D5:2 | Eb5:3 r:1 | G5:2_ Eb5:2_ | D5:3 Bb4:1_ | C5:2_ Eb5:2_ | D5:3 r:1", 64, 0.66, 4)
    gl += melody(CLIMB_D, 96, 0.72, 4)
    parts["glass"] = gl
    mix.add("glass", armonica(p(gl, "vd.gl", 0.008), N, "vd.gl", at=0.0, attack=0.06, release=0.35, shine=7), -20.5, send=-9)
    ti = [Note(t, 2, 60, v, a) for t0 in range(0, 128, 16) for t, v, a in ((t0, 0.52, "g"), (t0 + 14, 0.34, "d"), (t0 + 15, 0.44, "d"))]
    mix.add("timpani", perc.play("timpani", p(ti, "vd.ti"), N, -0.1), -28.0, send=-13)
    return Song("venezia_duel", "Gm", D_BPM, tempo, mix, ch, parts, bus_bands=(("hp", 38, 0.7), ("pk", 300, -1.0, 0.8), ("pk", 2400, 1.5, 0.7), ("hs", 3000, 2.0, 0.6)), room_gain=1.5)


def duel_hot() -> Song:
    tempo, ch = _d()
    mix = Mix(tempo.samples, secs(2.4))
    N = mix.n
    parts = {}
    p = lambda ev, s, t=0.003, d=0.06: perform(ev, tempo, s, t, d)
    # 低い弦が、休まず駆ける
    run = []
    for t0, d, q, c in low_line(ch, lo=34, hi=48):
        for j in range(8):
            run.append(Note(max(0.02, t0 + j * 0.5), 0.36, q + (12 if j in (3, 6) else 0), 0.78 * (1.0 if j in (0, 3, 6) else 0.74)))
    parts["run"] = run
    mix.add("run", winds.ensemble(p(run, "vh.rn"), N, "vh.rn", players=4, attack=0.018, release=0.12, bright=6.0, low=True), -20.0, send=-15)
    # まとわりつく音が、倍の速さの弓になって、上からも来る
    fast = [n for n in _cling(ch, 74, 86, 0.62, 0.25)]
    parts["fast"] = fast
    mix.add("fast", winds.ensemble(p(fast, "vh.fs"), N, "vh.fs", players=3, attack=0.016, release=0.10, bright=3.0), -24.5, at=0.28, send=-13)
    # ガラスのさけび: 登る足どりを、1オクターブ上で
    cry = melody("G5:4 | Ab5:4 | G5:4 | F#5:4 | G5:4 | Ab5:4 | G5:4 | F#5:4", 32, 0.60, 4) + melody(CLIMB_D, 96, 0.74, 4, 12)
    parts["cry"] = cry
    mix.add("cry", armonica(p(cry, "vh.cr", 0.006), N, "vh.cr", attack=0.05, release=0.3, shine=8), -24.5, send=-9)
    dr, ti = [], []
    for b in range(D_BARS):
        t0 = 4 * b
        dr += [Note(max(0.02, t0 + t), 0.4, 60, v) for t, v in ((0, 0.80), (1.5, 0.62), (3, 0.70), (3.5, 0.46))]
        ti += [Note(max(0.02, t0), 1.5, 60, 0.66, "g" if ch.at(t0).root == 7 else "c" if ch.at(t0).root in (0, 3, 8) else "d")]
        if b % 8 == 7:
            ti += [Note(t0 + 1 + 0.25 * i, 0.25, 60, 0.36 + 0.04 * i, "d") for i in range(12)]
    mix.add("drum", perc.play("drum", p(dr, "vh.dr"), N, 0.0), -23.0, send=-14)
    mix.add("timpani", perc.play("timpani", p(ti, "vh.ti"), N, -0.1), -23.5, send=-12)
    return Song("venezia_duel_hot", "Gm", D_BPM, tempo, mix, ch, parts, bus_bands=(("hp", 38, 0.7), ("hs", 3200, 1.5, 0.6)), room_gain=1.5)


# ================================================================ 木の橋げた


@sfx("venezia_deck", -33, count=4, punch=1.6)
def venezia_deck(k):
    """船着き場の板。下が水なので、こつ、と軽く、うつろに鳴る。"""
    r = rng("venezia_deck", k)
    q = (1.0, 1.09, 0.93, 1.15)[k]
    x = strike(secs(0.20), [(205 * q, 0.090, -4), (338 * q, 0.070, -1), (560 * q, 0.050, -3), (905 * q, 0.030, -6), (1480 * q, 0.018, -11)], 1.0, r, 0.03)
    x += 0.07 * puff(len(x), r, 400, 2200, 0.002, 0.012)
    return air(x, -15, tail=0.16)
