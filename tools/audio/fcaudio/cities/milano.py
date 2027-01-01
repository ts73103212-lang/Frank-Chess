"""ミラノの曲。パイプオルガンと、ことばのない低い声の街。大きな石の広間の響き。太鼓も、はじく弦も使わない（エンドロールだけ、旅の楽器がみんな集まる）。

歩く曲（milano_walk）: ホ短調。金物の管がゆっくり分散和音を鳴らし、リードの管がうしろで和音をのばし、低い声が歌う。まん中で、声が1小節に1段ずつ、8段を登る。
アンドレアとの一局（milano_duel と milano_duel_hot）: ロ短調。3つずつの音型が、4つずつの拍とずれながら、休まず回る。
  2つめのまとまりでは、声が節を先に言い、オルガンはそのあとを、そのとおりになぞる。先に読まれている一局。
  _hot は、全部の管を開いたオルガン、大太鼓、高い声、ふるえる弦。長さも小節も和音も、もとの曲と同じ。
エンドロール（milano_fine）: ハ長調へ帰ってくる。隠してきた「1段ずつ上がる8つの音」（motifs.py の主題 A）が、はじめて堂々と鳴る。
  1つの駅が4小節 = 8.6 秒（src/cities/milano/titoli.ts の TAPPA）。駅ごとに、その街の楽器が前に出る。
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

from .. import mallets, motifs, perc, strings, winds
from ..arrange import low_line, voicings
from ..catalog import Track
from ..core import SR, TAU, colored, db, eq, fades, hz, modal, pan, place, rms, rng, secs, smoothstep
from ..mixer import Mix, fold
from ..room import reverb
from ..score import Changes, Event, Note, Tempo, melody, perform
from ..sfx import air, sfx
from ..sfx.chess import _place
from ..sfx.vocal import person, shout
from ..songs import Song

BGM = (
    Track("milano_walk", "milano", "walk", gain=0.68, quality=9.0, out_sr=24000),
    Track("milano_duel", "milano", "duel", gain=0.64, quality=8.6, out_sr=24000),
    Track("milano_duel_hot", "milano", "duel_hot", gain=0.60, quality=9.0, out_sr=24000),
    Track("milano_fine", "milano", "fine", gain=0.80, quality=7.0, out_sr=24000),
)
BUS = (("hp", 34, 0.7), ("pk", 260, -1.5, 0.8), ("pk", 1500, 1.0, 0.7), ("hs", 6000, 0.5, 0.6))

# ---------------------------------------------------------------- 楽器: パイプオルガンと、ことばのない声

# 管の種類。(何倍の高さか, 強さdB) を足し合わせる
STOPS = {
    "flauto": ((1, 0), (2, -22), (3, -17), (5, -34)),  # ふたをした木の笛
    "flauto4": ((1, 0), (2, -8), (3, -19), (4, -21), (6, -34)),  # 8と4フィートの笛
    "principale": ((1, 0), (2, -4), (3, -9), (4, -8), (5, -17), (6, -16), (8, -16), (10, -27)),
    "pieno": ((1, 0), (2, -2), (3, -5), (4, -3), (5, -11), (6, -7), (7, -17), (8, -6), (9, -19), (10, -16), (12, -12), (16, -14)),  # 全部開く
    "pedale": ((0.5, -3), (1, 0), (1.5, -13), (2, -5), (3, -10), (4, -13), (5, -20), (6, -20)),
    "ancia": ((1, -4), (2, 0), (3, -1), (4, -4), (5, -5), (6, -8), (7, -11), (8, -13), (9, -16), (10, -18), (12, -22)),  # 低いリードの管
}


def organo(stop, events, n, seed="org", chiff=0.05, attack=0.022, release=0.075, width=0.5):
    """管は、鍵を押している間、ずっと同じ強さで鳴る。出だしに、ぷっと息が混じる。低い管は左右の外がわ、高い管はまん中に。"""
    out = np.zeros((n, 2))
    for i, e in enumerate(events):
        r = rng("organo", seed, stop, e.pitch, i % 5)
        held = e.dur * (0.55 if "'" in e.art else 0.97)
        m = secs(held + release * 5)
        t = np.arange(m) / SR
        f0 = float(hz(e.pitch)) * 2 ** (r.normal(0, 1.6) / 1200)
        a = attack * float(np.interp(e.pitch, [36, 60, 84], [2.0, 1.0, 0.6]))
        x = np.zeros(m)
        for k, g in STOPS[stop]:
            f = f0 * k
            if f > 9500:
                continue
            tilt = -6 * max(0, np.log2(f / 2600))
            s = 1 - np.exp(-((t / (a * (0.6 + 0.5 / max(k, 1)))) ** 1.5))
            x += 10 ** ((g + tilt) / 20) * s * np.sin(TAU * f * (1 + r.normal(0, 0.00025)) * t + r.uniform(0, TAU))
        if chiff:
            q = min(m, secs(0.07))
            u = np.arange(q) / SR
            x[:q] += chiff * 3 * eq(r.standard_normal(q), ("bp", min(7000, f0 * 3), 1.2)) * np.exp(-u / 0.018) * smoothstep(u / 0.004)
        k = secs(held)
        x[k:] *= np.exp(-(t[k:] - t[k]) / (release / 2.2))
        lv = 10 ** ((e.vel - 1) * 18 / 20) * float(np.interp(e.pitch, [30, 55, 90], [1.25, 1.0, 0.62]))
        side = (1 if e.pitch % 2 else -1) * width * float(np.interp(e.pitch, [36, 84], [0.9, 0.35]))
        place(out, pan(x * lv * 0.2, side), secs(e.t))
    return out


perc._TIMPANI.update(b=61.7, k=46.25)  # シと、ファ♯


def _voce(f1, f2, f3, scuro):
    """母音の色。喉の山3つと、歌う声の 2.7 kHz の山"""
    return lambda f: -3.2 * np.log2(np.maximum(f, 80) / 100) + winds._peaks(f, (f1, 13, 0.30), (f2, 10, 0.20), (f3, 7, 0.16), (2750, 6, 0.18)) - scuro * np.log10(1 + (f / 1500) ** 3)


_CANTO = dict(vib=26, vrate=5.0, scoop=-34, glide=0.085, soft=-3.0, swell=5.0, noise=0.012, chiff=0.0, dip=0.80, air=(("bp", 1500, 0.5), ("hs", 4500, -8)))
winds.PRESETS.update(
    mi_oo=dict(_CANTO, table=winds._resonant(33, 80, 30, _voce(330, 760, 2300, 13)), attack=0.16, release=0.24, body=(("hp", 70), ("hs", 4000, -5))),
    mi_ah=dict(_CANTO, table=winds._resonant(33, 80, 30, _voce(660, 1090, 2500, 5)), attack=0.11, release=0.20, body=(("hp", 80), ("hs", 5000, -3))),
    mi_dom=dict(_CANTO, table=winds._resonant(33, 80, 30, _voce(430, 880, 2400, 9)), attack=0.030, release=0.10, vib=0, body=(("hp", 70), ("hs", 4000, -5))),
)


def coro(kind, ev, n, size=4, seed="c", width=0.55):
    """同じ節を size 人で。1人ずつ左右に離す"""
    out = np.zeros((n, 2))
    for i in range(size):
        out += pan(winds.line(kind, ev, n, f"{seed}{i}"), (i / max(1, size - 1) * 2 - 1) * width)
    return out / size**0.5


def _voices(ch, vs, vel, k=0.96, keep=lambda t: True):
    out = [[] for _ in vs[0]]
    for (t0, d, _), v in zip(ch.items, vs):
        if keep(t0):
            for i, m in enumerate(v):
                out[i].append(Note(t0, d * k, m, vel, "_"))
    return out


def _flat(vs):
    return [n for v in vs for n in v]


def campana(ev, n, at=0.0, dur=4.5):
    out = np.zeros((n, 2))
    for i, e in enumerate(ev):
        place(out, pan(mallets.bell(e.pitch, dur, e.vel, rng("mi_bell", i % 4)), at), secs(e.t))
    return out


# ---------------------------------------------------------------- 散歩


def walk() -> Song:
    bar, bpm = 4, 76
    A, B, C, end = (32 * i for i in range(4))
    tempo = Tempo(bpm, end)
    cha = "Em | C/E | Am/E | B7sus4 B7 | Em | G/D | C | D"
    ch = Changes.parse(cha, bar, A) + Changes.parse("Em | D/F# | G | Am | Em/B | C | D | Em", bar, B)
    ch += Changes.parse("Em | C/E | Am/E | B7sus4 B7 | C | G/B | Am B7 | Em", bar, C)
    mix = Mix(tempo.samples, secs(3.0), room="hall")
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.010, d=0.05: perform(ev, tempo, tag, t, d)

    vs = voicings(ch, 59, 76, 3)
    # 金物の管。8分音符で、行って、もどる
    ar = []
    for (t0, d, _), v in zip(ch.items, vs):
        order = (0, 1, 2, 1, 2, 1, 0, 1)
        for k in range(int(d * 2)):
            ar.append(Note(t0 + k / 2, 0.62, v[order[k % 8]] + (12 if B <= t0 < C and k % 4 == 2 else 0), 0.52 + (0.10 if k % 4 == 0 else 0)))
    parts["flauto"] = ar
    mix.add("flauto", organo("principale", p(ar, "mw.fl", 0.007), N, "fl", chiff=0.12), -25.0, at=0.10, send=-5)
    # うしろで、ずっと鳴っている和音。低いリードの管の、ざらっとした響き（ガラスの楽器のヴェネツィアと、はっきり分ける）
    ac = _voices(ch, voicings(ch, 55, 71, 3), 0.55)
    parts["principale"] = _flat(ac)
    mix.add("principale", organo("ancia", p(_flat(ac), "mw.ac", 0.004), N, "ac", chiff=0.0, attack=0.07, release=0.16), -23.0, at=-0.12, send=-5)
    pd = [Note(t0, d * 0.97, q, 0.6) for t0, d, q, _ in low_line(ch, lo=33, hi=45)]
    parts["pedale"] = pd
    mix.add("pedale", organo("pedale", p(pd, "mw.pd", 0.0), N, "pd", chiff=0.0, attack=0.06, release=0.14), -26.0, send=-9)

    # 低い声。はじめと終わりは、ひと節ずつ息をつぐ。まん中は、8段
    s1 = "E3:1.5 F#3:.5_ G3:2 | E3:3 r:1 | A3:1.5 G3:.5_ E3:2 | F#3:3 r:1 | G3:1.5 A3:.5_ B3:2 | B3:1.5_ A3:.5_ G3:2 | E3:1.5 G3:.5_ C4:2 | A3:3 r:1"
    s2 = " | ".join(f"{n}:2.5_ {m}:.5_ {n}:1" for n, m in zip(("E3", "F#3", "G3", "A3", "B3", "C4", "D4"), ("D3", "E3", "F#3", "G3", "A3", "B3", "C4"))) + " | E4:3 r:1"
    s3 = "E3:1.5 F#3:.5_ G3:2 | E3:3 r:1 | A3:1.5 G3:.5_ E3:2 | F#3:3 r:1 | G3:1.5_ A3:.5_ C4:2 | B3:1.5_ A3:.5_ G3:2 | E3:2_ F#3:1_ D#3:1 | E3:3 r:1"
    lo = melody(s1, A, 0.62, bar) + melody(s2, B, 0.66, bar) + melody(s3, C, 0.62, bar)
    parts["voce"] = lo
    mix.add("voce", coro("mi_oo", p(lo, "mw.vo", 0.016), N, 5, "w"), -20.0, at=-0.08, send=-6)
    # 上の声は、2回目から。遠くで、長い音だけ
    up = melody("B4:4 | A4:4 | B4:4 | C5:4 | B4:4 | C5:2_ E5:2 | F#5:4 | E5:4", B, 0.46, bar) + melody("G4:4 | G4:4 | E4:4 | E4:2_ D#4:2 | E4:4 | D4:4 | C4:2_ B3:2 | B3:3 r:1", C, 0.42, bar)
    parts["voce_su"] = up
    mix.add("voce_su", coro("mi_ah", p(up, "mw.up", 0.02), N, 4, "u", 0.8), -28.0, at=0.10, send=-1)
    bl = [Note(t, 4, q, v) for t, q, v in ((A + 12, 59, 0.5), (A + 28, 57, 0.45), (B, 64, 0.6), (C - 4, 64, 0.55), (C + 12, 59, 0.5), (end - 4, 52, 0.55))]
    mix.add("campana", campana(p(bl, "mw.bl"), N, 0.35), -35.0, send=2)
    return Song("milano_walk", "Em", bpm, tempo, mix, ch, parts, bus_bands=BUS, room_gain=1.0)


# ---------------------------------------------------------------- アンドレアとの一局

DUEL_BPM = 138
Q1, Q2, Q3, Q4, Q5, Q6, DUEL_END = (32 * i for i in range(7))
DUEL_CHORDS = (
    "Bm | Bm | G/B | Bm | C/B | Em/B | F#7 | F#7 |" "Bm | Bm | G/B | G/B | C/B | C/B | F#7 | F#7 |"
    "Em | Em | C/E | C/E | G/D | G/D | F#sus4 | F# |" "Bm | A | G | F# | Em | D | C | F#7 |"
    "Bm | F#/C# | D | Em | Bm/F# | G | A | Bm |" "Bm | Bm | G/B | Bm | C/B | Em/B | F#7 | F#7"
)
CLIMB = ("B", "C#", "D", "E", "F#", "G", "A", "B")
# 声が先に言う4つのことば。オルガンが、すぐあとに同じことを言う
DETTO = ("F#4:1.5 G4:.5_ F#4:1_ D4:1", "G4:1.5 A4:.5_ G4:1_ D4:1", "G4:1.5 E4:.5_ C4:1_ E4:1", "C#5:1.5 A#4:.5_ F#4:1_ E4:1")


@lru_cache(maxsize=1)
def _duel():
    return Tempo(DUEL_BPM, DUEL_END), Changes.parse(DUEL_CHORDS, 4)


def _giro(ch, lo, hi, vel, su=0):
    """3つずつの音型を、16分音符で。4つずつの拍と、ずれながら回る"""
    out = []
    for (t0, d, _), v in zip(ch.items, voicings(ch, lo, hi, 3)):
        for k in range(int(d * 4)):
            out.append(Note(t0 + k / 4, 0.27, v[2 - k % 3] + su, vel * (1.0 if k % 3 == 0 else 0.86)))
    return out


def duel() -> Song:
    """はじめから張りつめた、もとの曲。"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(3.0), room="hall")
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.003, d=0.04: perform(ev, tempo, tag, t, d, lean=0.003)
    bars = range(0, DUEL_END, 4)

    g = _giro(ch, 58, 74, 0.62)
    parts["giro"] = g
    mix.add("giro", organo("flauto4", p(g, "md.gi"), N, "gi", chiff=0.13, attack=0.010, release=0.045), -22.0, at=0.08, send=-11)
    # 足で踏む低い管。8分で刻み、2小節に1度、半音上をのぞく
    pd = []
    for t0, d, q, _ in low_line(ch, lo=33, hi=45):
        b = int(t0 // 4)
        pd += [Note(t0 + k / 2, 0.42, q + (1 if b % 2 and k == 7 and q % 12 in (11, 6) else 0), 0.74 if k in (0, 3, 6) else 0.50, "'") for k in range(8)]
    parts["pedale"] = pd
    mix.add("pedale", organo("pedale", p(pd, "md.pd"), N, "pd", chiff=0.05, attack=0.018, release=0.05), -22.0, send=-15)
    # 低い声の短いことば。3つめの前に、つんのめる
    dm = [Note(t0 + a, 0.4, q + 12 if q < 40 else q, v, "'") for t0, d, q, _ in low_line(ch, lo=33, hi=45) for a, v in ((0, 0.78), (1.5, 0.66), (2.5, 0.60))]
    parts["dom"] = dm
    mix.add("dom", coro("mi_dom", p(dm, "md.dm", 0.008), N, 5, "d", 0.7), -22.5, send=-9)

    # 節
    say = [n for i, w in enumerate(DETTO) for n in melody(w, Q2 + 8 * i, 0.74, 4, -12)]
    ans = [n for i, w in enumerate(DETTO) for n in melody(w, Q2 + 8 * i + 4, 0.70, 4)]
    sigh = "r:1 F#3:1_ G3:1_ F#3:1 | D3:3 r:1 | r:1 G3:1_ A3:1_ G3:1 | F#3:3 r:1 | r:1 G3:1_ E3:1_ C3:1 | E3:3 r:1 | r:1 F#3:1_ G3:1_ F#3:1 | A#3:3 r:1"
    disc = "G4:3 F#4:1 | E4:4 | E4:3 G4:1 | C5:4 | B4:3 A4:1 | G4:4 | F#4:2 B4:2 | A#4:3 r:1"
    lam = "F#4:2 D4:2 | E4:2 C#4:2 | D4:2 B3:2 | C#4:2 A#3:2 | B3:2 G3:2 | A3:2 F#3:2 | G3:2 E3:2 | F#3:1 G3:1_ F#3:1_ E3:1"
    climb = " | ".join(f"{c}{3 if i < 1 else 4 if i < 7 else 4}:3 r:1" for i, c in enumerate(("B", "C#", "D", "E", "F#", "G", "A", "B")))
    vo = melody(sigh, Q1, 0.60, 4) + say + melody(lam, Q4, 0.70, 4, -12) + melody(climb, Q5, 0.72, 4, -12) + melody(sigh, Q6, 0.66, 4)
    parts["voce"] = vo
    mix.add("voce", coro("mi_oo", p(vo, "md.vo", 0.012), N, 5, "v"), -20.0, at=-0.12, send=-6)
    an = ans + melody(disc, Q3, 0.66, 4) + melody(lam, Q4, 0.60, 4)
    parts["ancia"] = an
    mix.add("ancia", organo("ancia", p(an, "md.an", 0.004), N, "an", chiff=0.03, attack=0.030, release=0.07), -23.5, at=0.22, send=-8)
    bl = [Note(t, 4, 59 if i % 2 == 0 else 54, 0.62) for i, t in enumerate(range(0, DUEL_END, 16))]
    mix.add("campana", campana(p(bl, "md.bl"), N, 0.30, 3.8), -31.0, send=-2)
    return Song("milano_duel", "Bm", DUEL_BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=1.0)


def duel_hot() -> Song:
    """重ねる熱い層。"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(3.0), room="hall")
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.003, d=0.05: perform(ev, tempo, tag, t, d, lean=0.003)
    vs = voicings(ch, 58, 74, 3)
    # 全部の管を開いた和音が、3つに2つの間で打ちこむ
    hit = [Note(t0 + a, 0.62, m + o, v, "'") for (t0, _, _), c in zip(ch.items, vs) for a, v in ((0, 0.80), (1.5, 0.70), (3, 0.74)) for m in c for o in (0, 12)]
    parts["pieno"] = [n for n in hit if n.pitch < 75]
    mix.add("pieno", organo("pieno", p(hit, "mh.pi"), N, "pi", chiff=0.05, attack=0.014, release=0.06), -21.5, send=-9)
    g = [n for n in _giro(ch, 58, 74, 0.58, 12) if n.at < Q3 or n.at >= Q4]
    parts["giro_su"] = g
    mix.add("giro_su", organo("principale", p(g, "mh.gi"), N, "gs", chiff=0.05, attack=0.008, release=0.035), -25.5, at=-0.15, send=-11)
    lo = [Note(t0 + a, 0.9, q, v) for t0, _, q, _ in low_line(ch, lo=33, hi=45) for a, v in ((0, 0.85), (1.5, 0.7), (3, 0.75))]
    parts["ancia_bassa"] = lo
    mix.add("ancia_bassa", organo("ancia", p(lo, "mh.lo"), N, "lo", chiff=0.02, attack=0.03, release=0.06), -23.0, send=-13)
    tn = {11: "b", 7: "g", 4: "e", 6: "k", 0: "c", 2: "d", 9: "a"}
    ti = [Note(t0 + a, 1, 60, v, tn[c.root]) for t0, _, c in ch.items for a, v in ((0, 0.84), (1.5, 0.58), (3, 0.64), (3.5, 0.54))]
    mix.add("timpani", perc.play("timpani", p(ti, "mh.ti", 0.003, 0.05), N, -0.08), -23.5, send=-12)

    hi = "F#5:4 | F#5:4 | G5:4 | F#5:4 | G5:4 | G5:4 | A#5:4 | F#5:3 r:1"
    cl = " | ".join(f"{c}{4 if i < 1 else 5}:3 r:1" for i, c in enumerate(CLIMB))
    up = melody(hi, Q1, 0.60, 4, -12) + melody(hi.replace("G5:4 | F#5:4 |", "G5:4 | B5:4 |", 1), Q2, 0.64, 4, -12)
    up += melody("B4:4 | G4:4 | G4:4 | E4:4 | D5:4 | B4:4 | B4:4 | A#4:3 r:1", Q3, 0.70, 4) + melody("F#5:4 | E5:4 | D5:4 | C#5:4 | B4:4 | A4:4 | G4:4 | A#4:3 r:1", Q4, 0.72, 4)
    up += melody(cl, Q5, 0.80, 4) + melody(hi, Q6, 0.68, 4, -12)
    parts["voce_su"] = up
    mix.add("voce_su", coro("mi_ah", p(up, "mh.up", 0.012), N, 6, "s", 0.8), -20.5, at=0.06, send=-6)
    parts["archi"] = tr = [n.moved(semis=12, vel=0.6) for n in up if n.at < Q5 or n.at >= Q6] + [n.moved(vel=0.7) for n in up if Q5 <= n.at < Q6]
    mix.add("archi", winds.ensemble(p(tr, "mh.ar"), N, "mh.ar", players=5, attack=0.10, release=0.25, trem=0.6), -26.5, at=-0.10, send=-8)
    return Song("milano_duel_hot", "Bm", DUEL_BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=1.0)


# ---------------------------------------------------------------- エンドロール

def fine() -> Song:
    """駅ごとに、その街の楽器。さいごのローマで、口笛とギターに帰り、みんなで8段を登りきる。"""
    bar = 3
    bpm = 60 * 12 / 8.6
    T1, T2, T3, T4, T5, T6, RO, MU = (12 * i for i in range(8))
    end = MU + 12 + 6
    tempo = Tempo([(0, bpm), (MU + 3, bpm), (MU + 9, bpm * 0.86), (end, bpm * 0.86)], end)
    # ト長調で出発し、あとの半分で、ハ長調へ帰る
    ch = Changes.parse("G | D/F# | Em | C | G/B | Am7 | D7 | G", bar, T1) + Changes.parse("C | G/B | Am7 | Em7 | Am/C | G/B | C | G7sus4:2 G7:1", bar, T3)
    ch += Changes.parse(motifs.CHORDS_B, bar, T5) + Changes.parse(motifs.CHORDS_A, bar, RO) + Changes.parse("C | C", bar, MU + 12)
    mix = Mix(tempo.samples, secs(3.2), room="hall")
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.008, d=0.05: perform(ev, tempo, tag, t, d)
    A1 = motifs.theme_a(T1, 0.70, -5)
    B1 = motifs.theme_b(T3, 0.68, -5)[:-2] + melody("C4:2 B3:1", T5 - 3, 0.66, bar)
    B2 = motifs.theme_b(T5, 0.72)
    A2 = motifs.theme_a(RO, 0.80)
    tune = A1 + B1 + B2 + A2
    seg = lambda a, b, s=0, v=1.0: [n.moved(semis=s, vel=min(1, n.vel * v)) for n in tune if a <= n.at < b]

    # トリノ: 金管 / ヴェネツィア: ガラスの鐘 / ボローニャ: 低い木管 / フィレンツェ: 木の笛の管 / ナポリ: ふるえるマンドリン / バーリ: 葦笛（低いリード）
    hn = seg(T1, T2)
    mix.add("corno", sum(winds.line("horn", p(hn + seg(RO, end, -12), "mf.hn"), N, s) for s in "xy"), -21.0, at=-0.2, send=-9)
    gl = seg(T2, T3, 12) + [Note(T2 + i, 1.6, m, 0.42) for i, m in enumerate((83, 79, 74, 84, 81, 76, 84, 78, 74, 83, 79, 74))]
    mix.add("vetro", mallets.play("vibes", p(gl, "mf.gl"), N), -22.5, at=0.15, send=-6)
    mix.add("violoncello", winds.line("cello", p(seg(T2, T3, -12) , "mf.vc"), N, "a"), -23.0, at=-0.2, send=-9)
    mix.add("fagotto", winds.line("bassoon", p(seg(T3, T4, -12), "mf.fg"), N, "a"), -21.5, at=-0.15, send=-11)
    mix.add("fisa", winds.accordion(p(seg(T3, T4), "mf.fi"), N), -24.0, at=0.2, send=-12)
    fl = seg(T4, T5, 12)
    mix.add("flauto", organo("flauto4", p(fl, "mf.fl"), N, "fl", chiff=0.12), -21.5, at=0.15, send=-8)
    ma = []
    for n in seg(T5, T6, 12):
        e = p([n], f"mf.ma{n.at}")[0]
        e.extra["strokes"] = strings.tremolo_strokes(e.dur, e.vel, rng("mf.ma", n.at))
        ma.append(e)
    mix.add("mandolino", strings.play("mandolin", ma, N), -21.5, at=-0.2, send=-12)
    mix.add("clarinetto", winds.line("clarinet", p(seg(T6, RO) + seg(RO, MU), "mf.cl"), N, "a"), -21.5, at=0.22, send=-10)
    wh = seg(RO, end)
    wh[-1].dur = 6
    mix.add("fischio", winds.line("whistle", p(wh, "mf.wh"), N, "a"), -21.0, at=0.0, send=-9)
    parts["tema"] = tune

    # 伴奏: ギターは、はじめから終わりまで、いっしょに旅をする
    vs = voicings(ch, 52, 67, 3)
    gt, ar = [], []
    for (t0, d, c), v in zip(ch.items, vs):
        if t0 >= MU + 9:
            gt += [Note(t0 + 0.12 * i, 3.0, m, 0.42) for i, m in enumerate(v)] if t0 < end - 3 else []
            continue
        for k in range(int(d * 2)):
            gt.append(Note(t0 + k / 2, 1.2, v[(0, 1, 2, 1, 2, 1)[k % 6]], 0.50 if k % 2 == 0 else 0.40))
    mix.add("chitarra", strings.play("guitar", p(gt, "mf.gt"), N), -25.0, at=0.18, send=-12)
    bs = [Note(t0, min(d, 3) * 0.95, q, 0.66) for t0, d, q, _ in low_line(ch, lo=31, hi=43) if t0 < end - 3]
    parts["basso"] = bs
    mix.add("basso", organo("pedale", p(bs, "mf.bs", 0.002), N, "bs", chiff=0.0, attack=0.05, release=0.12), -26.0, send=-12)
    # 弦とオルガンと声は、少しずつ厚く
    pad = [Note(t0, d * 0.98, m, 0.42 + 0.34 * min(1, t0 / RO)) for (t0, d, _), v in zip(ch.items, vs) for m in v if T3 <= t0 < end - 3]
    parts["archi"] = pad
    mix.add("archi", winds.ensemble(p(pad, "mf.ar"), N, "mf.ar", players=4, attack=0.30, release=0.45), -25.5, send=-8)
    vo = _voices(ch, voicings(ch, 55, 70, 3), 0.66, keep=lambda t: RO <= t < end - 3)
    parts["coro"] = _flat(vo)
    mix.add("coro", sum(coro("mi_ah", p(v, f"mf.co{i}", 0.014), N, 3, f"f{i}", 0.8) for i, v in enumerate(vo)), -22.5, send=-6)
    og = [Note(t0, d * 0.97, m, 0.6) for (t0, d, _), v in zip(ch.items, voicings(ch, 60, 76, 3)) for m in v if RO <= t0 < MU + 9]
    mix.add("organo", organo("principale", p(og, "mf.og", 0.002), N, "og", chiff=0.02, attack=0.05, release=0.1), -24.5, send=-8)
    ti = [Note(RO - 1, 1, 60, 0.46, "g"), Note(RO - 0.5, 1, 60, 0.58, "g"), Note(RO, 2, 60, 0.80, "c"), Note(RO + 9, 2, 60, 0.66, "f"), Note(MU + 5, 1, 60, 0.6, "g"), Note(MU + 6, 2, 60, 0.70, "g"), Note(MU + 8, 1, 60, 0.6, "g"), Note(MU + 9, 2, 60, 0.74, "c")]
    mix.add("timpani", perc.play("timpani", p(ti, "mf.ti", 0.003), N), -29.0, send=-9)
    bl = [Note(RO, 4, 60, 0.6), Note(MU, 4, 67, 0.5), Note(MU + 9, 4, 72, 0.6)]
    mix.add("campana", campana(p(bl, "mf.bl"), N, -0.3), -31.0, send=-3)
    st = [Note(MU + 10 + 0.5 * i, 3, m, 0.40 - 0.03 * i) for i, m in enumerate((79, 84, 88, 91, 96))]
    mix.add("stella", mallets.play("glock", p(st, "mf.st"), N), -33.0, send=-3)
    return Song("milano_fine", "C", round(bpm, 2), tempo, mix, ch, parts, bus_bands=BUS, room_gain=0.5, strong=3)


# ---------------------------------------------------------------- 効果音


def _folla(n, tag, gente, dur, vocali="eaAAO", curva=((0, -4), (0.18, 1.5), (0.55, 1), (1, -4)), alto=(1.35, 1.75), su=0.12, giu=1.0, soffio=1.4, sparsi=0.06):
    """人だかりの声（sfx/voices.py の cheer と同じ作り）。dur 秒ほどの声を、1人ずつずらして重ねる"""
    out = np.zeros((n, 2))
    for i in range(gente):
        q = rng(tag, i)
        h, s = person(q)
        d = dur * q.uniform(0.6, 1.1)
        x = shout(d, q, h * q.uniform(*alto), q.choice(list(vocali)), s, contour=curva, attack=q.uniform(0.03, 0.10), release=d * 0.6, breath=0.35)
        place(out, pan(x / (rms(x) + 1e-9), q.uniform(-0.95, 0.95)) * q.uniform(0.4, 0.9), secs(abs(q.normal(0, sparsi)) if i % 3 else abs(q.normal(0, sparsi * 6))))
    t = np.arange(n) / SR
    e = smoothstep(t / su) * np.exp(-np.maximum(t - su * 2 - dur * 0.2, 0) / giu)
    r = np.column_stack([colored(n, rng(tag, "r", c), -3.5, 300, 3800) for c in range(2)])
    return out * 0.35 * (30 / gente) ** 0.5 + soffio * eq(r, ("pk", 850, 5, 0.8)) * e[:, None]


@sfx("milano_roar", -11, stereo=True, kbps=96)
def roar(k):
    """街じゅうの歓声"""
    n = secs(7.0)
    r = rng("mi_roar")
    x = _folla(n, "mi_roar", 60, 4.2, su=0.16, giu=2.6, soffio=2.0, sparsi=0.14)
    f = np.zeros((n, 2))  # 口笛と、ラッパがいくつか
    t = np.arange(n) / SR
    for i in range(6):
        a, d = r.uniform(0.3, 3.4), r.uniform(0.35, 0.7)
        u = np.clip((t - a) / d, 0, 1)
        w = np.sin(np.cumsum(TAU * (1900 + 500 * r.random() + 700 * np.sin(np.pi * u)) / SR)) * np.sin(np.pi * u) ** 0.7
        f += pan(w, r.uniform(-0.9, 0.9)) * 0.22
    return fades(air(x / (np.abs(x).max() + 1e-9) + f * 0.4, -12), 0.01, 1.6)


@sfx("milano_wall", -21, out_sr=16000, quality=7)
def wall(k):
    """石のかべのむこうの歓声。低い所だけが届く"""
    x = _folla(secs(3.6), "mi_wall", 24, 2.0, su=0.2, giu=1.0).mean(axis=1)
    return fades(air(eq(x, ("lp", 520, 0.7), ("lp", 900, 0.7), ("pk", 240, 4, 0.8)), -6), 0.02, 0.9)


# 街の曲の、はじめの8小節
GIRO = secs(32 * 60 / 76)


@sfx("milano_fuori", -36, loop=GIRO / SR, out_sr=16000, quality=6)
def fuori(k):
    """厚い石の壁のむこうで鳴っている、街の曲。大聖堂の、とびらのそばでだけ聞こえる。高い所は壁に消えて、広い天井に、ぼんやり響く"""
    s = walk()
    x = fold(s.master(), s.loop_samples).mean(axis=1)
    m = secs(1.5)
    w = smoothstep(np.arange(m) / m)
    x[:m] = x[:m] * w**0.5 + x[GIRO : GIRO + m] * (1 - w) ** 0.5  # 8小節めの終わりから、頭へつなぐ
    x = eq(np.tile(x[:GIRO], 3), ("lp", 1000, 0.6), ("lp", 1800, 0.6), ("pk", 260, 2, 0.8))
    return (x + reverb(x, "far")[:, 0] * db(-5))[GIRO : 2 * GIRO]


@sfx("milano_sigh", -22, out_sr=16000, quality=7)
def sigh(k):
    """窓という窓から、いっせいに「ああ……」"""
    x = _folla(secs(2.8), "mi_sigh", 24, 1.6, "O", ((0, 0), (0.15, 2.2), (0.45, 0.5), (1, -5.5)), (1.0, 1.15), soffio=0.7).mean(axis=1)
    return fades(air(eq(x, ("lp", 2400, 0.7)), -8), 0.01, 0.7)


@sfx("milano_street", -18, out_sr=24000, quality=7)
def street(k):
    """通りのむこうの「わあっ」"""
    x = _folla(secs(3.4), "mi_street", 28, 2.0, giu=0.9).mean(axis=1)
    return fades(air(eq(x, ("lp", 3600, 0.7)), -8), 0.01, 0.8)


@sfx("milano_boom", -15, count=2, out_sr=24000, quality=7)
def boom(k):
    """空で開く花。どん、と、ぱらぱら"""
    n = secs(1.7)
    t = np.arange(n) / SR
    r = rng("mi_boom", k)
    f = 48 + 70 * np.exp(-t / 0.05)
    x = np.sin(np.cumsum(TAU * f / SR)) * np.exp(-t / 0.24) * smoothstep(t / 0.004)
    x += 0.55 * eq(r.standard_normal(n), ("lp", 500, 0.7)) * np.exp(-t / 0.15) * 2.2
    for _ in range(38):
        a = 0.10 + r.gamma(2.2, 0.16)
        m = secs(0.03)
        place(x, eq(r.standard_normal(m) * np.exp(-np.arange(m) / (0.004 * SR)), ("bp", r.uniform(1800, 5200), 1.0)), secs(a), 0.16 * np.exp(-a / 0.6)) if a < 1.5 else None
    return fades(air(x, -9), 0, 0.5)


@sfx("milano_clang", -19)
def clang(k):
    """遠くで、かたい棒に、球が当たった音。それだけ"""
    n = secs(2.0)
    x = modal(n, [(331, 1.6, -4), (612, 1.3, 0), (989, 0.9, -4), (1493, 0.6, -8), (2210, 0.35, -13), (3120, 0.2, -18)])
    r = rng("mi_clang")
    m = secs(0.05)
    place(x, eq(r.standard_normal(m) * np.exp(-np.arange(m) / (0.008 * SR)), ("lp", 900, 0.7)), 0, 0.8)
    return fades(air(eq(x, ("lp", 2600, 0.7)), -4, "far", 1.2), 0.001, 0.6)


@sfx("milano_net", -20)
def net(k):
    """球が、あみに入る音"""
    n = secs(0.6)
    t = np.arange(n) / SR
    r = rng("mi_net")
    x = colored(n, r, -2.0, 700, 8000) * np.exp(-0.5 * ((t - 0.10) / 0.045) ** 2)
    x += 0.5 * colored(n, r, -3.0, 500, 5000) * np.exp(-0.5 * ((t - 0.26) / 0.07) ** 2)
    return fades(air(x, -14), 0.005, 0.1)


@sfx("milano_bells", -17, stereo=True, kbps=80)
def bells(k):
    """大聖堂の鐘が、いくつも重なる"""
    n = secs(8.5)
    out = np.zeros((n, 2))
    r = rng("mi_bells")
    for q, step, a0, at in ((48, 1.62, 0.0, -0.3), (55, 1.21, 0.35, 0.3), (60, 0.97, 0.75, -0.1), (64, 0.83, 1.20, 0.5), (67, 0.71, 1.6, -0.5)):
        a = a0
        while a < 6.2:
            place(out, pan(mallets.bell(q, 3.4, 0.75 * r.uniform(0.85, 1.05), rng("mb", q, int(a * 10)), minor=False), at), secs(a), 1 - 0.09 * a)
            a += step * r.uniform(0.97, 1.03)
    return fades(air(out, -6, "far", 1.0), 0, 2.4)


@sfx("milano_stella", -21)
def stella(k):
    """星が1つ、ともる"""
    n = secs(3.4)
    x = np.zeros(n)
    for i, (q, a, v) in enumerate(((84, 0.0, 0.5), (91, 0.09, 0.5), (96, 0.18, 0.7), (103, 0.30, 0.45))):
        place(x, mallets.glock(q, 2.4, v, rng("mi_st", i), 0.6), secs(a))
    return fades(air(x, -5, "far", 1.0), 0, 0.8)


# 5つのことばが、暗やみに1つずつともる所の音。スマホの小さなスピーカーは 450Hz より下をほとんど出せないので、高さが分かる所を、そこより上に置く
# 1つずつ積み重なって、5つめで和音がそろう（シ・レ・ファ♯・ラ・ド♯）
CORDE = (71, 74, 78, 81, 85)
# 1段ずつ下がって、さいごは深いシ。一局の曲の、4つめのまとまりと同じ下り
GRAVI = (59, 57, 55, 54, 47)


def _corda(f0, n, r, ring=3.0, bright=1.0):
    """張った糸を、そっとはじく。2つの向きのゆれが、わずかにずれて、ゆっくりうなる"""
    t = np.arange(n) / SR
    x = np.zeros(n)
    for h in range(1, 13):
        f = f0 * h * (1 + 0.00022 * h * h)
        if f > 9000:
            break
        g = abs(np.sin(np.pi * h * 0.23)) / h**1.15 * 10 ** (-(1 - bright) * 5 * np.log2(h) / 20) / (1 + (f / 4200) ** 2)
        d = ring / (1 + 0.42 * (h - 1) ** 1.1) * float(np.interp(f0, [400, 1200], [1.1, 0.85]))
        p = r.uniform(0, TAU)
        x += g * 10 ** (-3 * t / d) * (0.72 * np.sin(TAU * f * t + p) + 0.28 * np.sin(TAU * (f + 0.9 * h**0.5) * t + p))
    x *= smoothstep(t / 0.0025)
    m = secs(0.010)
    tick = eq(r.standard_normal(m) * np.exp(-np.arange(m) / (0.0018 * SR)), ("bp", min(5200, f0 * 4), 0.9))
    place(x, tick, 0, 0.10 * np.abs(x).max() / np.abs(tick).max() * bright)
    return x


def _sotto(q, n):
    """下で支える、やわらかい低い音。イヤホンで分かる"""
    t = np.arange(n) / SR
    return np.sin(TAU * float(hz(q)) * t) * smoothstep(t / 0.05) * 10 ** (-3 * t / 2.6)


@sfx("milano_corda", -20, count=6, out_sr=32000)
def corda(k):
    """ことばの音 A。k 本めの糸が、ぴんと張られる。それまでの糸も、つられて小さく鳴る。6つめは、つなげた長いことば: 5本をつづけて"""
    r = rng("mi_corda", k)
    if k == 5:
        n = secs(4.6)
        x = 0.45 * _sotto(47, n) + 0.25 * _sotto(54, n)
        for i, q in enumerate(CORDE):
            place(x, _corda(float(hz(q)), secs(4.2), r, 3.4), secs(0.085 * i), 0.62 + 0.06 * i)
        return fades(air(x, -5, "hall", 1.0), 0, 1.4)
    n = secs(3.3)
    x = _corda(float(hz(CORDE[k])), n, r) + 0.30 * _sotto(CORDE[k] - 24, n)
    for q in CORDE[:k]:
        x += 0.17 * _corda(float(hz(q)), n, r, 3.6, 0.2) * smoothstep(np.arange(n) / SR / 0.22)
    return fades(air(x, -5, "hall", 0.8), 0, 1.1)


def _martello(q, n, r, ring=3.6):
    """低い弦を、重い槌でたたく。倍音が多いので、スマホでも高さが分かる"""
    t = np.arange(n) / SR
    f0 = float(hz(q))
    x = np.zeros(n)
    for h in range(1, 26):
        f = f0 * h * np.sqrt(1 + 0.00032 * h * h)
        if f > 5200:
            break
        g = abs(np.sin(np.pi * h / 8.3)) / h**0.55 / (1 + (f / 1150) ** 1.7) * 10 ** (-3 * t / (ring / (1 + 0.20 * (h - 1))))
        x += 0.5 * g * sum(np.sin(TAU * f * 2 ** (c / 1200) * t + r.uniform(0, 0.6)) for c in (-0.7, 0.9))
    return x * smoothstep(t / 0.004)


@sfx("milano_pezzo", -19, count=6, out_sr=32000)
def pezzo(k):
    """ことばの音 B。大きな駒が、静かな大聖堂の盤に置かれ、低い弦が1段ずつ下がる。6つめは、つなげた長いことば: 駒が5つ、つづけて並ぶ"""
    r = rng("mi_pezzo", k)
    top = lambda y: y / np.abs(y).max()
    if k == 5:
        n, a = secs(4.6), secs(0.46)
        x = np.zeros(n)
        for i in range(5):
            place(x, top(_place(r, 1.34 - 0.07 * i, 0.55, 0.040)), secs(0.115 * i), 0.42 + 0.08 * i)
        place(x, top(sum(g * _martello(q, n - a, r, 4.4) for q, g in ((47, 0.8), (54, 0.6), (59, 0.8), (62, 0.6), (66, 0.4)))), a)
        return fades(air(x, -6, "hall", 1.0), 0, 1.4)
    n = secs(3.3)
    x = top(_martello(GRAVI[k], n, r) if k < 4 else sum(g * _martello(q, n, r, 4.2) for q, g in ((47, 0.8), (54, 0.5), (59, 0.8))))
    place(x, top(_place(r, 1.3, 0.55, 0.040)), 0, 0.85)
    return fades(air(x, -6, "hall", 0.8), 0, 1.1)


@sfx("milano_filo", -20)
def filo(k):
    """張った糸が、ぴん、と鳴る"""
    n = secs(1.6)
    t = np.arange(n) / SR
    f = 740 * (1 + 0.012 * np.exp(-t / 0.03))
    ph = np.cumsum(TAU * f / SR)
    x = sum(np.sin(h * ph * (1 + 0.0006 * h * h)) * np.exp(-t * (1.6 + 1.1 * h)) * g for h, g in ((1, 1.0), (2, 0.7), (3, 0.5), (4, 0.22), (5, 0.18), (7, 0.08)))
    x *= smoothstep(t / 0.002)
    return fades(air(x, -7, "far", 0.6), 0, 0.5)
