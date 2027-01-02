"""予告編の曲。1拍 = 16こま（112.5 BPM・30こま）。絵の切りかわりは、みんな拍の上にある。

  python music.py <出す所> [節…]     節ごとに wav を書く（重ねるのは cut.py）

芯は、いつもの「1小節に1段ずつ、Do から Do まで」。8つの街で1段ずつ登り、暗い所で止まり、さいごに、いちばん上の Do へ着く。
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "audio"))

from fcaudio import mallets, perc, strings, winds  # noqa: E402
from fcaudio.arrange import block, low_line, pick, strum, voicings  # noqa: E402
from fcaudio.cities import firenze, milano, torino  # noqa: E402,F401  笛・鐘・金管は、街の物
from fcaudio.core import SR, colored, db, eq, fades, modal, pan, place, rng, secs, smoothstep  # noqa: E402
from fcaudio.mixer import Mix, master_shot  # noqa: E402
from fcaudio.motifs import THEME_A, climb, theme_a, theme_b  # noqa: E402
from fcaudio.score import Changes, Note, Tempo, melody, midi, perform  # noqa: E402

BPM = 112.5
# 節の始まり（拍）と長さ
PARTS = {"open": (0, 24), "trip": (24, 57), "play": (81, 33), "dark": (114, 16), "hush": (130, 7), "last": (137, 22)}


class Stage:
    """1つの節。拍は、節の頭を 0 として書く"""

    def __init__(self, tag, beats, tail=3.2, room="hall"):
        self.tag, self.beats, self.tempo = tag, beats, Tempo(BPM, beats)
        self.mix = Mix(self.tempo.samples, secs(tail), room=room)
        self.N = self.mix.n

    def p(self, notes, who, t=0.005, d=0.05, **kw):
        return perform([n for n in notes if n.at < self.beats + 1e-6], self.tempo, f"tr.{self.tag}.{who}", t, d, **kw)

    def add(self, name, x, level, **kw):
        self.mix.add(name, x, level, **kw)

    def tremolo(self, notes, who, rate=12.6, over=1.4, k=0.9):
        """長い音だけ、マンドリンの細かい返しで"""
        ev, r = self.p(notes, who), rng("tr", self.tag, who)
        for e, n in zip(ev, sorted(notes, key=lambda n: (n.at, n.pitch))):
            if n.dur >= over:
                e.dur *= 0.95
                e.extra["strokes"] = strings.tremolo_strokes(e.dur, e.vel * k, r, rate=rate, swell=0.18)
        return strings.play("mandolin", ev, self.N)

    def bus(self, target, room=0.0, bands=(("hp", 36, 0.7), ("pk", 320, -1.5, 0.8), ("pk", 2600, 1.5, 0.7), ("hs", 5000, 2.0, 0.6))):
        return master_shot(self.mix.bus(bands, room), target, ceiling=-1.5, fade=0.4)


# ---------------------------------------------------------------- 曲のほかの、場面の音


def crash(vel, seed="a", ring=2.6):
    """シンバル"""
    r, n = rng("tr.crash", seed), secs(ring + 0.6)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for c in range(2):
        hiss = eq(colored(n, r, -1.5, 400, 17000), ("hp", 2600, 0.7)) * (0.55 * np.exp(-t / 0.10) + 0.45 * np.exp(-t / (ring / 3.2)))
        f = np.exp(r.uniform(np.log(420), np.log(9500), 70))
        gong = modal(n, [(q, ring * (1.15 - 0.75 * (np.log(q / 420) / np.log(9500 / 420))) * r.uniform(0.7, 1.2), r.uniform(-16, -6)) for q in f])
        out[:, c] = 0.9 * hiss + 0.16 * gong
    return fades(out * 0.28 * 10 ** ((vel - 1) * 22 / 20), 0.0008, 0.4)


def swell(sec, vel, seed="s"):
    """シンバルの、ふくらむほう。終わりが頂点"""
    x = crash(vel, seed, ring=sec * 1.5)[: secs(sec)][::-1].copy()
    return fades(x * np.linspace(0, 1, len(x))[:, None] ** 1.6, 0.05, 0.012)


def boom(vel, lo=41.0, hi=96.0, ring=1.5):
    """低い、ひと打ち。スマホでも分かるよう、出だしに中くらいの音を足す"""
    n = secs(ring + 0.4)
    t = np.arange(n) / SR
    f = lo + (hi - lo) * np.exp(-t / 0.055)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (ring / 3.4))
    r = rng("tr.boom")
    knock = eq(r.standard_normal(n) * np.exp(-t / 0.018), ("bp", 420, 0.7))
    x = x + 0.5 * eq(np.tanh(x * 3) * np.exp(-t / 0.16), ("hp", 150, 0.7)) + 0.9 * knock
    return fades(np.stack([x, x], 1) * 0.5 * vel, 0.0008, 0.3)


def whoosh(sec, vel, up=True, seed="w"):
    r, n = rng("tr.whoosh", seed), secs(sec)
    u = np.linspace(0, 1, n)
    out = np.zeros((n, 2))
    for k, (a, b) in enumerate(((350, 1400), (900, 3600), (2000, 8000))):
        band = eq(r.standard_normal((n, 2)), ("bp", (a * b) ** 0.5, 0.8))
        at = (0.35, 0.55, 0.72)[k] if up else (0.72, 0.55, 0.35)[k]
        out += band * np.exp(-0.5 * ((u - at) / 0.17) ** 2)[:, None]
    return fades(out * 0.10 * vel, 0.02, 0.05)


def puts(st, name, hits, level, send=-12):
    """[(拍, 波形, 音量)] をならべる"""
    x = np.zeros((st.N, 2))
    for b, y, g in hits:
        place(x, y if y.ndim == 2 else pan(y, 0), secs(st.tempo.sec(b)), g)
    st.add(name, x, level, send=send)


# ---------------------------------------------------------------- 節


def open_():
    """盤の上の、小さな駒。ギターひとり → 兄（クラリネット） → 1マスずつ歩く"""
    s = Stage("open", 24)
    ch = Changes.parse("C | G/B | Am | F | F | C/E | Dm7 | G7", 3)
    solo = [n for n in theme_a(0, 0.72, -12) if n.at < 12]
    for n in solo:
        n.extra = {"vib": 6.0} if n.dur >= 1.5 else {}
    s.add("solo", strings.play("guitar", s.p(solo, "solo", 0.008), s.N), -22.0, at=-0.05, send=-9)
    under = pick(ch, lambda k, c: "B . 4 3 4 3" if k < 4 else "B 4 3 2 1 2" if k < 6 else "B . . . . .", vel=0.42)
    s.add("guitar", strings.play("guitar", s.p(under, "gtr", 0.006), s.N), -27.0, at=-0.25, send=-11)
    bells = [Note(9.79, 1, midi("E6"), 0.55), Note(10.0, 1, midi("G6"), 0.6), Note(10.2, 2.4, midi("C7"), 0.66)]
    step = [Note(18 + i, 1.0, midi(q), 0.46 + 0.07 * i) for i, q in enumerate("D5 E5 F5 G5 A5 B5".split())]
    s.add("bells", mallets.play("glock", s.p(bells, "ting", 0.001) + s.p([n.moved(semis=12) for n in step], "st", 0.002), s.N, center=84), -29.0, at=0.1, send=-5)
    s.add("steps", strings.play("pizz", s.p(step + [n.moved(semis=-12) for n in step], "pz", 0.003), s.N), -21.5, send=-9)
    cl = [n for n in theme_b(12, 0.66) if n.at < 18]
    s.add("clarinet", winds.line("clarinet", s.p(cl, "cl", 0.008), s.N), -21.5, at=-0.16, send=-8)
    pad = [Note(t0, d, m, 0.30 + 0.02 * k) for k, ((t0, d, _), v) in enumerate(zip(ch.items, voicings(ch, 55, 71, 3))) if k >= 2 for m in v]
    s.add("pad", winds.ensemble(s.p(pad, "pad", 0.01), s.N, "tr.pad", attack=0.5, release=0.6, bright=-2.0), -29.0, send=-7)
    run = [Note(21 + k / 2, 0.3, 60, 0.20 + 0.09 * k, "b" if k % 2 else "") for k in range(6)]
    s.add("shaker", perc.play("shaker", s.p(run, "sh", 0.003), s.N, 0.3), -36.0, send=-14)
    low = [Note(18, 2.9, midi("D2"), 0.6), Note(21, 2.9, midi("G2"), 0.66)]
    s.add("bass", strings.play("bass", s.p(low, "bs"), s.N), -26.0, send=-18)
    return s.bus(-21.5, 1.0)


def trip():
    """地図 → 8つの街（1小節に1段ずつ） → 影がならんで「だれ？」 → 友だちが1小節ずつ歌う → フランク"""
    s = Stage("trip", 57)
    M, C, Q, P = 0, 6, 30, 33
    ch_m, ch_q, ch_c, ch_p = Changes.parse("C | G7", 3, M), Changes.parse("E7", 3, Q), Changes.parse("C | G/B | Am | F | C/E | Dm7 | G7 | C", 3, C), Changes.parse("Am7 | F | Dm/F | C/E | Dm7 | C/E | F | G7", 3, P)
    ch = ch_m + ch_c + ch_q + ch_p
    grow = lambda b: 0.70 + 0.30 * float(smoothstep((b - C) / 21)) if b < P else 0.80
    # マンドリン（フランク）
    head = melody("C6:1.5_ B5:.5_ C6:1 | G4:.5 A4:.5 B4:.5 D5:.5 F5:.5 B4:.5", M, 0.70, 3)
    mel = [n for n in theme_a(C, 0.80) if n.at < C + 18] + melody("B5:1.5_ A5:.5_ G5:1 | C6:1.5 C6:.5' C6:1'", C + 18, 0.86, 3)
    mine = melody("D5:.5 E5:.5 F5:.5 G5:.5 A5:.5 B5:.5", P + 21, 0.84, 3)
    s.add("mandolin", s.tremolo(head + mel + mine, "md", over=1.5), -19.5, at=0.20, send=-10)
    low8 = [n.moved(semis=-12) for n in mel if n.at >= C + 9]
    s.add("mandolin2", s.tremolo(low8, "m2", over=1.5), -25.0, at=0.42, send=-9)
    # ギター: ズン・チャッ・チャ
    st = strum(ch_m + ch_c, [(1, 0.8, 0.9, "d"), (1.5, 0.4, 0.5, "u"), (2, 0.8, 0.8, "d"), (2.5, 0.4, 0.55, "u")], 0.60, "4321", 0.02)
    st += pick(ch_m + ch_c, "B . . . . .", vel=0.62)
    st += pick(ch_p, "B 4 3 2 1 2", vel=0.54)
    s.add("guitar", strings.play("guitar", s.p(st, "gt", 0.005, shape=grow), s.N), -23.0, at=-0.28, send=-13)
    # 低音
    bs = []
    for t0, d, q, _ in low_line(ch, lo=33, hi=48):
        bs += [Note(t0, 1.7, q, 0.74), Note(t0 + 2, 0.8, q + 7 if q + 7 <= 48 else q - 5, 0.52)]
    s.add("bass", strings.play("bass", s.p(bs, "bs", 0.004, lean=0.003), s.N), -21.5, send=-20, bands=[("pk", 160, 1.0, 0.9), ("pk", 430, 4.0, 0.7)])
    # 街が進むごとに、仲間がふえる
    ac = block(Changes(ch_c.items[1:]), voicings(Changes(ch_c.items[1:]), 60, 75, 3), [(1, 0.7, 1.0, "'"), (2, 0.7, 0.86, "'")], 0.62)
    ac += block(ch_p, voicings(ch_p, 57, 72, 3), [(1, 0.6, 1.0, "'"), (2, 0.6, 0.8, "'")], 0.44)
    s.add("accordion", winds.accordion(s.p(ac, "ac", 0.006), s.N, bright=-1.0), -25.0, at=0.08, send=-12)
    cnt = melody("G4:3_ | A4:3_ | G4:1.5_ A4:.5_ C5:1_ | D5:3_ | D5:1.5_ E5:.5_ F5:1_ | E5:2 r:1", C + 6, 0.60, 3)
    s.add("counter", winds.line("clarinet", s.p(cnt, "ct", 0.008), s.N), -24.0, at=-0.2, send=-9)
    hi = []
    for (t0, d, _), v in zip(ch_c.items[4:], voicings(Changes(ch_c.items[4:]), 62, 79, 3)):
        hi += [Note(t0, d * 0.98, m, 0.40 + 0.03 * (t0 - C) / 3) for m in v]
    s.add("strings", winds.ensemble(s.p(hi, "st", 0.008), s.N, "tr.st", players=6, attack=0.16, release=0.35, bright=0.0), -24.0, send=-7)
    hn = melody("G4:1.5' G4:.5' A4:1 | B4:1.5' B4:.5' D5:1 | E5:1.5_ D5:.5' E5:1'", C + 15, 0.74, 3)
    ev = s.p(hn, "hn")
    s.add("horn", sum(winds.line("horn", ev, s.N, k) for k in "xyz"), -22.5, at=-0.18, send=-8)
    gl = [Note(C + 3 * i, 2.6, midi(q), 0.52 + 0.02 * i) for i, q in enumerate("C6 D6 E6 F6 G6 A6 B6 C7".split())] + climb(C + 20, 1 / 8, 5, 0.34, grow=0.02)
    gl += [Note(M, 2.4, midi("C7"), 0.5)]
    s.add("glock", mallets.play("glock", s.p(gl, "gl", 0.003), s.N, center=86), -28.5, at=0.2, send=-6)
    # 打つ物
    dr, ta, sh, cl = [], [], [], []
    for b in range(C, P + 24, 3):
        if b == Q:  # 影がならぶ間は、打つ物がみんな、だまる
            continue
        full = C + 12 <= b < Q
        dr += [Note(b, 1, 60, 0.74)] + ([Note(b + 1.5, 0.5, 60, 0.46), Note(b + 2.5, 0.4, 60, 0.40)] if full else [])
        if C + 6 <= b:
            ta += [Note(b + 1, 0.5, 60, 0.50, "s"), Note(b + 2, 0.5, 60, 0.54, "s")]
        if full:
            cl += [Note(b + 1, 0.3, 60, 0.50), Note(b + 2, 0.3, 60, 0.56)]
        sh += [Note(b + k / 2, 0.3, 60, (0.58, 0.32, 0.50, 0.32, 0.48, 0.34)[k], "b" if k % 2 else "") for k in range(6)]
    ta += [Note(P + 21 + k / 4, 0.2, 60, 0.20 + 0.04 * k) for k in range(12)]
    s.add("drum", perc.play("drum", s.p([n for n in dr if n.at < P + 21], "dr", 0.003), s.N), -25.0, send=-15)
    s.add("tambourine", perc.play("tambourine", s.p(ta, "ta", 0.003), s.N, -0.35), -31.0, send=-13)
    s.add("shaker", perc.play("shaker", s.p(sh, "sh", 0.003), s.N, 0.35), -33.0, send=-16)
    s.add("clap", perc.play("clap", s.p(cl, "cl", 0.004), s.N, 0.1), -30.0, send=-11)
    roll = [Note(C + 18 + k / 4, 0.3, 60, 0.30 + 0.05 * k, "g") for k in range(12)] + [Note(C + 21, 2, 60, 0.9, "c"), Note(P, 1, 60, 0.7, "a")]
    s.add("timpani", perc.play("timpani", s.p(roll, "ti", 0.002), s.N), -25.0, send=-12)
    puts(s, "cymbal", [(C - swb(1.5), swell(1.5, 0.8, "a"), 0.8), (C, crash(0.8, "b"), 0.9), (C + 21 - swb(1.6), swell(1.6, 0.9, "c"), 0.9), (C + 21, crash(0.95, "d"), 1.0), (P - swb(0.9), swell(0.9, 0.9, "q"), 0.8), (P + 24 - swb(1.0), swell(1.0, 0.8, "e"), 0.7)], -28.0)

    # ---- 影が、ぴょこぴょこと7つ。さいごは、問いかけるように上がって止まる
    who = [Note(Q + 0.09 + 0.1125 * k, 1.2, midi(q), 0.56 + 0.04 * k) for k, q in enumerate("E4 G#4 B4 D5 E5 G#5 B5".split())]
    s.add("q_mar", mallets.play("marimba", s.p(who, "qm", 0.002), s.N), -21.0, at=0.1, send=-9)
    s.add("q_harp", strings.play("harp", s.p(who, "qh", 0.002), s.N), -24.0, at=-0.2, send=-7)
    ask = melody("r:1 G#4:.5' B4:.5' D5:1", Q, 0.74, 3)
    s.add("q_cl", winds.line("clarinet", s.p(ask, "qc", 0.004), s.N), -20.5, at=-0.1, send=-8)
    s.add("q_pz", strings.play("pizz", s.p([n.moved(semis=-12) for n in ask], "qp", 0.003), s.N), -22.0, at=0.15, send=-9)

    # ---- 友だちの一節。声だけが1小節ずつ変わる。ならびは、絵と同じ（街の順ではない）
    b = [[n for n in theme_b(P, 0.80) if P + 3 * i <= n.at < P + 3 * i + 3] for i in range(8)]
    bar = lambda i: P + 3 * i
    mar = s.p(melody("E3:1' E3:.5' D3:.5' C3:1'", bar(0), 0.9, 3), "marco")
    s.add("f_marco", winds.line("to_trombone", mar, s.N, "a") + winds.line("to_tuba", mar, s.N, "b"), -20.5, at=0.1, send=-12)
    ev = s.p(melody("A3:1.5_ B3:.5_ C4:1_ | D4:1 r:2", bar(1), 0.8, 3), "andrea")
    s.add("f_andrea", winds.line("cello", ev, s.N, 1) + 0.7 * winds.line("cello", ev, s.N, 2), -20.5, at=-0.1, send=-6)
    rino = [Note(bar(2) + k / 4, 0.23, midi(q), 0.78 if k % 4 == 0 else 0.56) for k, q in enumerate("D5 C#5 D5 A5 E5 D5 E5 A5 F5 E5 F5 A5".split())]
    s.add("f_rino", winds.ensemble(s.p(rino, "rino", 0.002), s.N, "tr.rino", players=3, attack=0.010, release=0.05, bright=1.5, width=0.4), -19.5, at=-0.12, send=-11)
    s.add("f_fabio", s.tremolo(melody("G5:2 E5:1", bar(3), 0.85, 3) + melody("E5:2 C5:1", bar(3), 0.7, 3), "fabio", over=0.9), -19.5, at=0.15, send=-10)
    ale = [n.moved(beats=6, semis=12) for n in b[2]]
    s.add("f_ale", winds.line("recorder", s.p(ale, "ale"), s.N), -21.0, at=-0.15, send=-8)
    harp = [Note(bar(4) + k / 4, 1.5, midi(q), 0.5 + 0.02 * k) for k, q in enumerate("D4 F4 A4 C5 D5 F5 A5 C6 D6".split())]
    s.add("f_ale2", strings.play("harp", s.p(harp, "harp"), s.N), -25.0, at=0.3, send=-8)
    ev = s.p(melody("E4:1.5_ D4:.5_ C4:1", bar(5), 0.85, 3), "gigi")
    s.add("f_gigi", sum(winds.line("horn", ev, s.N, k) for k in "xyz"), -20.5, at=0.1, send=-7)
    ev = s.p([n.moved(beats=18) for n in b[0]], "luca")
    s.add("f_luca", winds.line("to_tromba", ev, s.N, "a") + 0.6 * winds.line("to_tromba", ev, s.N, "b"), -22.0, at=-0.1, send=-10)
    return s.bus(-15.5, 0.5)


def swb(sec):
    """秒 → 拍"""
    return sec * BPM / 60


def play_():
    """対局（3つずつはねる速い踊り）→ リフティング → 寄り道"""
    s = Stage("play", 33)
    U = 1.5
    ch = Changes([(i * U, U, c) for i, c in enumerate(Changes.parse("Am Am E7 Am | Dm E7 F G7 | E7 C G7 C", 4).items) for c in [c[2]]])
    L = Changes.parse("C | F | G7", 3, 18)
    D = Changes.parse("Am | G7", 3, 27)
    run = "A4 B4 C5 E5 D5 C5 B4 C5 D5 C5 D5 E5 F5 E5 D5 E5 D5 B4 A5 G5 F5 G5 F5 E5 E5 F5 G#5 C6 G5 E5 D6 B5 G5 C6".split()
    vn = [Note(k / 2, 0.46 if k < 33 else 1.4, midi(q), 0.84 if k % 3 == 0 else 0.60) for k, q in enumerate(run)]
    s.add("violins", winds.ensemble(s.p(vn, "vn", 0.003), s.N, "tr.vn", players=5, attack=0.012, release=0.06, bright=1.5, width=0.7), -19.5, at=0.1, send=-10)
    s.add("mandolin", strings.play("mandolin", s.p(vn, "md", 0.003), s.N), -20.5, at=0.25, send=-11)
    st = strum(ch, [(0, 0.45, 1.0, "d"), (0.5, 0.4, 0.45, "u"), (1, 0.45, 0.62, "d")], 0.62, "54321", 0.014)
    bo = []
    for t0, d, c in L.items:
        bo += strum(Changes([(t0, d, c)]), [(0, 0.4, 0.9, "d"), (0.75, 0.25, 0.6, "u"), (1.5, 0.4, 0.9, "d"), (2, 0.4, 0.6, "u"), (2.5, 0.4, 0.8, "d")], 0.56, "4321", 0.014)
    va = strum(D, [(1, 0.8, 0.9, "d"), (2, 0.8, 0.8, "d")], 0.5, "4321", 0.02)
    s.add("guitar", strings.play("guitar", s.p(st + bo + va, "gt", 0.004), s.N), -22.5, at=-0.28, send=-13)
    bs = [Note(t0, 1.1, q, 0.78) for t0, _, q, _ in low_line(ch, lo=33, hi=48)]
    for t0, d, q, _ in low_line(L, lo=33, hi=48):
        bs += [Note(t0, 0.7, q, 0.78), Note(t0 + 0.75, 0.6, q + 12, 0.56), Note(t0 + 1.5, 0.7, q + 7 if q + 7 < 50 else q - 5, 0.70), Note(t0 + 2.5, 0.4, q, 0.6)]
    bs += [Note(t0, 1.8, q, 0.66) for t0, _, q, _ in low_line(D, lo=33, hi=48)]
    s.add("bass", strings.play("bass", s.p(bs, "bs", 0.004), s.N), -21.0, send=-20, bands=[("pk", 160, 1.0, 0.9), ("pk", 430, 4.0, 0.7)])
    hit = [Note(9, 0.5, 60, 0.9, "f"), Note(13.5, 0.5, 60, 0.9, "c"), Note(16.5, 1, 60, 1.0, "c")] + [Note(12 + k / 4, 0.3, 60, 0.4 + 0.07 * k, "e") for k in range(6)]
    s.add("timpani", perc.play("timpani", s.p(hit, "ti", 0.002), s.N), -24.0, send=-12)
    br = melody("E4:.5' G4:.5' C5:.5' D5:.5' D5:.5' D5:.5' E5:1.5", 13.5, 0.84)
    ev = s.p(br, "br", 0.004)
    s.add("brass", winds.line("to_tromba", ev, s.N, "a") + 0.7 * winds.line("to_tromba", ev, s.N, "b") + 0.8 * winds.line("horn", ev, s.N, "c"), -20.5, at=0.1, send=-9)
    # 手をたたきたくなる、リフティング
    wh = melody("r:.5 G5:.5' E5:.5' G5:.5' C6:1_ | A5:.5' F5:.5' A5:.5' C6:.5_ D6:1 | B5:.5' G5:.5' B5:.5' D6:.5_ E6:1", 18, 0.80, 3)
    s.add("whistle", winds.line("whistle", s.p(wh, "wh", 0.006), s.N), -21.5, at=-0.12, send=-9)
    mr = []
    for (t0, d, c) in L.items:
        t = [m for m in range(60, 80) if m % 12 in c.tones][:5]
        mr += [Note(t0 + k / 2, 0.45, t[i], 0.62) for k, i in enumerate((0, 2, 1, 3, 2, 4))]
    s.add("marimba", mallets.play("marimba", s.p(mr, "mr", 0.004), s.N), -23.0, at=0.3, send=-12)
    cl = [Note(t0 + a, 0.3, 60, v) for t0, _, _ in L.items for a, v in ((1, 0.7), (2, 0.74), (2.5, 0.5))]
    s.add("clap", perc.play("clap", s.p(cl, "cl", 0.004), s.N), -26.5, send=-11)
    wd = [Note(t0 + a, 0.2, 60, v, k) for t0, _, _ in L.items for a, v, k in ((0, 0.7, "l"), (0.75, 0.6, ""), (1.5, 0.7, ""), (2.25, 0.55, "l"))]
    s.add("wood", perc.play("wood", s.p(wd, "wd", 0.003), s.N, -0.3), -30.0, send=-12)
    # 寄り道。手回しのような、気ままな3拍子
    ac = melody("E5:.5_ F5:.5_ E5:.5_ C5:.5_ A4:1_ | F5:1.5_ D5:.5_ B4:1", 27, 0.80, 3)
    ac += block(D, voicings(D, 55, 70, 3), [(1, 0.6, 1.0, "'"), (2, 0.6, 0.85, "'")], 0.46)
    s.add("accordion", winds.accordion(s.p(ac, "ac", 0.006), s.N), -20.5, at=0.1, send=-10)
    dr = [Note(t0, 0.5, 60, 0.78) for t0, _, _ in ch.items] + [Note(t0 + a, 0.5, 60, v) for t0, _, _ in L.items for a, v in ((0, 0.8), (1.5, 0.64))] + [Note(27 + 3 * i, 0.5, 60, 0.6) for i in range(2)]
    ta = [Note(k / 2, 0.3, 60, 0.66 if k % 3 == 0 else 0.34, "s") for k in range(33)] + [Note(28 + 3 * i + j, 0.3, 60, 0.42, "s") for i in range(2) for j in range(2)]
    sh = [Note(18 + k / 4, 0.2, 60, 0.5 if k % 4 == 0 else 0.3, "b" if k % 2 else "") for k in range(36)]
    s.add("drum", perc.play("drum", s.p(dr, "dr", 0.003), s.N), -23.5, send=-15)
    s.add("tambourine", perc.play("tambourine", s.p(ta, "ta", 0.003), s.N, -0.35), -28.5, send=-13)
    s.add("shaker", perc.play("shaker", s.p(sh, "sh", 0.003), s.N, 0.35), -34.0, send=-16)
    puts(s, "cymbal", [(0, crash(0.8, "f"), 0.8), (9 - swb(0.8), swell(0.8, 0.8, "g"), 0.6), (16.5, crash(0.95, "h"), 1.0)], -28.0)
    return s.bus(-15.0, 0.5)


def dark():
    """暗い盤。時計と低い弦。H 拍めから、1拍ごとに、7匹の目"""
    s = Stage("dark", 16, tail=3.6)
    H = 9
    bass = "A2 F2 D3 E2".split()
    RISE = [midi(q) for q in "A2 A#2 B2 C3 C#3 D3 E3".split()]  # 相手の目が1匹ずつ写るあいだ、みんなで半音ずつ登る
    chug = [Note(4 * b + k / 2, 0.36, midi(q), 0.78 * v * (0.82 + 0.06 * b)) for b, q in enumerate(bass) for k, v in enumerate((1.0, 0.5, 0.55, 0.92, 0.5, 0.55, 0.9, 0.6)) if 4 * b + k / 2 < H]
    chug += [Note(H + i + k / 2, 0.36, m, 0.86 if k == 0 else 0.62) for i, m in enumerate(RISE) for k in range(2)]
    s.add("celli", winds.ensemble(s.p(chug, "ch", 0.003), s.N, "tr.ch", players=5, attack=0.014, release=0.06, bright=1.2, width=0.45, low=True), -19.0, send=-13)
    bs = [Note(4 * b + a, d, midi(q) - (12 if midi(q) > 42 else 0), v) for b, q in enumerate(bass) for a, d, v in ((0, 1.3, 0.8), (1.5, 1.3, 0.6), (3, 0.9, 0.68)) if 4 * b + a < H]
    bs += [Note(H + i, 0.9, m - 12 if m > 42 else m, 0.84) for i, m in enumerate(RISE)]
    s.add("bass", strings.play("bass", s.p(bs, "bs"), s.N), -22.0, send=-20, bands=[("pk", 430, 4.0, 0.7)])
    run = []
    for b, t in enumerate("C5 A4 E4 A4|C5 A4 F4 C5|D5 A4 F4 D5|E5 D5 B4 G#4".split("|")):
        for i, q in enumerate(t.split()):
            run += [Note(4 * b + i + k / 4, 0.23, midi(q) - (k == 2) + (12 if b == 3 else 0), (0.74 if k == 0 else 0.46) * (0.55 + 0.15 * b)) for k in range(4) if 4 * b + i < H]
    run += [Note(H + i + k / 4, 0.23, m + (36, 31, 36, 31)[k], (0.84 if k == 0 else 0.62) * (0.86 + 0.03 * i)) for i, m in enumerate(RISE) for k in range(4)]
    s.add("violins", winds.ensemble(s.p(run, "vn", 0.0025), s.N, "tr.dv", players=5, attack=0.010, release=0.045, bright=1.5, width=0.75), -21.0, at=0.12, send=-10)
    call = melody("A3:1.5' A3:.5' E4:2_ | F4:3_ E4:1 | D4:.5' D4:.5'", 0, 0.78) + [Note(H + i, 0.72, midi(q), 0.76 + 0.03 * i, ">'") for i, q in enumerate("E4 F4 F#4 G4 G#4 A4 B4".split())]
    ev = s.p(call, "hn")
    s.add("horn", sum(winds.line("horn", ev, s.N, k) for k in "xyz"), -18.5, at=-0.15, send=-7)
    hits = [Note(H + i, 0.6, midi(q), 0.70 + 0.05 * i, "'>") for i, q in enumerate("A2 A#2 B2 C3 C#3 D3 E3".split())]
    ev = s.p(hits, "tb")
    s.add("trombone", winds.line("to_trombone", ev, s.N, "a") + winds.line("to_tuba", ev, s.N, "b"), -20.5, at=0.1, send=-10)
    tr = s.p([n.moved(semis=12) for n in call if n.at >= H], "tr")
    s.add("tromba", winds.line("to_tromba", tr, s.N, "a"), -22.5, at=0.2, send=-9)
    oo = [Note(4 * b, 3.9 if b < 2 else 0.95, midi(q), 0.5 + 0.08 * b, "_") for b, v in enumerate(("A3 E4", "A3 F4", "A3 F4")) for q in v.split()]
    oo += [Note(H + i, 0.98, m + d, 0.66 + 0.03 * i, "_") for i, m in enumerate(RISE) for d in (12, 19)]
    s.add("coro", sum(milano.coro("mi_oo", s.p(oo[i::2], f"co{i}", 0.01), s.N, 4, f"t{i}") for i in range(2)), -24.0, send=-4)
    ti = [Note(4 * b + a, 1, 60, v, k) for b, k in enumerate("afde") for a, v in ((0, 0.9), (1.5, 0.62), (3, 0.72)) if 4 * b + a < H]
    ti += [Note(H + i, 0.8, 60, 0.74 + 0.05 * i, k) for i, k in enumerate(("a", "bb", "bn", "c", "cs", "d", "e"))] + [Note(14 + k / 4, 0.3, 60, 0.34 + 0.07 * k, "e") for k in range(8)]
    s.add("timpani", perc.play("timpani", s.p(ti, "ti", 0.002), s.N), -20.5, send=-11)
    tk = [Note(k, 0.2, 60, 0.7, "l" if k % 2 else "") for k in range(8)] + [Note(8 + k / 2, 0.2, 60, 0.6, "l" if k % 2 else "") for k in range(16)]
    s.add("ticks", perc.play("tick", s.p(tk, "tk", 0.001), s.N, 0.2), -28.0, send=-10)
    puts(s, "hit", [(0, boom(1.0), 1.0), (H, boom(0.7), 0.7), (H + 3.5, boom(0.8), 0.8)], -23.0)
    puts(s, "bell", [(0, pan(mallets.bell(midi("A3"), 5.0, 0.8, rng("tr.bell")), 0) * 0.3, 1.0)], -26.0, -5)
    puts(s, "cymbal", [(16 - swb(2.4), swell(2.4, 1.0, "i"), 1.0)], -25.0)
    x = s.bus(-14.5, 0.8)
    # ぴたりと止まる。ひびきだけが、少し残る
    k = secs(s.tempo.sec(16))
    x[k:] *= (np.exp(-np.arange(len(x) - k) / SR / 0.5) * 0.5)[:, None]
    x[k - secs(0.004) : k] *= np.linspace(1, 0.5, secs(0.004))[:, None]
    return x


def hush():
    """時計だけ。耳が立つ。息を吸って、8つめのマスへ"""
    s = Stage("hush", 7, tail=1.0)
    gl = [Note(2.86, 1, midi("G6"), 0.5), Note(3.05, 1, midi("C7"), 0.6), Note(3.25, 2, midi("E7"), 0.55)]
    s.add("glock", mallets.play("glock", s.p(gl, "gl", 0.001), s.N, center=86), -28.0, at=0.1, send=-3)
    hp = melody("C4:1.5 B3:.5 C4:1.4", 0.5, 0.6)
    s.add("guitar", strings.play("guitar", s.p(hp, "gt", 0.004), s.N), -27.0, send=-6)
    tk = [Note(k, 0.2, 60, 0.75, "l" if k % 2 else "") for k in range(5)]
    s.add("ticks", perc.play("tick", s.p(tk, "tk", 0.001), s.N), -30.0, send=-6)
    hb = [Note(b + o, 0.5, 60, v, "a") for b in (0, 2, 4) for o, v in ((0.5, 0.5), (0.9, 0.36))]
    s.add("heart", perc.play("timpani", s.p(hb, "hb", 0.001), s.N), -28.0, send=-12)
    up = [Note(5 + k / 8, 0.14, 55 + k, 0.28 + 0.035 * k) for k in range(16)]
    s.add("rise", winds.ensemble(s.p(up, "up", 0.001), s.N, "tr.up", players=6, attack=0.02, release=0.08, bright=1.0), -25.0, send=-6)
    puts(s, "cymbal", [(7 - swb(1.9), swell(1.9, 1.0, "j"), 1.0)], -22.0)
    x = s.bus(None, 0.5)
    k = secs(s.tempo.sec(7))
    x[k:] *= np.exp(-np.arange(len(x) - k) / SR / 0.06)[:, None]
    return x


def last():
    """いちばん上の Do。みんなで"""
    s = Stage("last", 22, tail=3.0)
    A = 2
    ch = Changes.parse("C | Dm7 | G7 | C | C", 3, A)
    flight = climb(0, 0.25, 5, 0.62, grow=0.04)[:8]
    top = melody("G5:1.5_ F5:.5_ E5:1 | A5:1_ G5:.5_ F5:.5_ D5:1 | B5:1.5_ A5:.5_ G5:1 | C6:3 | r:3", A, 0.88, 3)
    s.add("mandolin", s.tremolo(flight + top, "md", over=0.9), -19.0, at=0.24, send=-10)
    vn = [n.moved(semis=12) for n in flight] + top + [n.moved(semis=-12) for n in top]
    s.add("violins", winds.ensemble(s.p(vn, "vn", 0.004), s.N, "tr.fv", players=7, attack=0.035, release=0.25, bright=1.0), -18.5, send=-8)
    rise = [Note(0, 1.95, midi(q), 0.8) for q in "G3 C4 D4 G4".split()]
    s.add("sus", winds.ensemble(s.p(rise, "su", 0.003), s.N, "tr.su", players=6, attack=0.02, release=0.15, bright=0.8) + 0.5 * sum(winds.line("horn", s.p([n], f"s{i}"), s.N, f"s{i}") for i, n in enumerate(rise[:3]))[:, None], -22.0, send=-6)
    ev = s.p([n.moved(semis=-12) for n in top], "hn")
    s.add("horn", sum(winds.line("horn", ev, s.N, k) for k in "xyz"), -19.0, at=-0.18, send=-8)
    ev = s.p(top, "tr")
    s.add("tromba", winds.line("to_tromba", ev, s.N, "a") + 0.7 * winds.line("to_tromba", ev, s.N, "b"), -19.5, at=0.15, send=-9)
    vs = voicings(ch, 50, 67, 3)
    vo = [[Note(t0 + a, d, v[i], k) for (t0, _, _), v in list(zip(ch.items, vs))[:3] for a, d, k in ((0, 1.8, 0.72), (2, 0.8, 0.6))] + [Note(A + 9, 2.9, vs[3][i], 0.84)] for i in range(3)]
    s.add("trombone", torino._choir("to_trombone", [s.p(v, f"tb{i}") for i, v in enumerate(vo)], s.N), -21.0, at=-0.1, send=-10)
    ah = [Note(t0, 2.95 if t0 < A + 9 else 5.0, v[i], 0.7, "_") for i in range(3) for (t0, _, _), v in list(zip(ch.items, voicings(ch, 57, 74, 3)))[:4]]
    s.add("coro", sum(milano.coro("mi_ah", s.p(ah[i * 4 : i * 4 + 4], f"co{i}", 0.01), s.N, 4, f"f{i}") for i in range(3)), -23.0, send=-5)
    st = strum(Changes(ch.items[:3]), [(0, 0.9, 1.0, "d"), (1, 0.45, 0.8, "d"), (1.5, 0.45, 0.55, "u"), (2, 0.45, 0.8, "d"), (2.5, 0.45, 0.6, "u")], 0.72, "54321", 0.016)
    st += strum(Changes(ch.items[3:]), [(0, 2.9, 1.0, "d")], 0.74, "54321", 0.03)[:5]
    s.add("guitar", strings.play("guitar", s.p(st, "gt", 0.004), s.N), -22.0, at=-0.3, send=-12)
    ac = block(Changes(ch.items[:3]), voicings(Changes(ch.items[:3]), 60, 76, 3), [(0, 0.9, 1.0, ""), (1, 0.7, 0.9, "'"), (2, 0.7, 0.8, "'")], 0.68) + [Note(A + 9, 3.2, midi(q), 0.66) for q in "G4 C5 E5".split()]
    s.add("accordion", winds.accordion(s.p(ac, "ac", 0.005), s.N), -23.5, at=0.1, send=-11)
    bs = [Note(0, 1.9, midi("G1") + 12, 0.8)]
    for t0, d, q, _ in low_line(ch, lo=33, hi=47)[:4]:
        bs += [Note(t0, 1.8 if t0 < A + 9 else 5, q, 0.86)] + ([Note(t0 + 2, 0.9, q + 7 if q + 7 < 50 else q - 5, 0.66)] if t0 < A + 9 else [])
    s.add("bass", strings.play("bass", s.p(bs, "bs"), s.N), -20.5, send=-20, bands=[("pk", 160, 1.0, 0.9), ("pk", 430, 4.0, 0.7)])
    gl = [n.moved(semis=12) for n in flight] + [Note(A + 3 * i, 2.8, midi(q), 0.6) for i, q in enumerate("G6 A6 B6 C7".split())] + [Note(A + 9 + 0.5 * k, 1.5, midi(q), 0.5 - 0.04 * k) for k, q in enumerate("G6 E6 C6 G5".split(), 1)]
    s.add("glock", mallets.play("glock", s.p(gl, "gl", 0.003), s.N, center=86), -26.0, at=0.2, send=-5)
    ti = [Note(0, 1.8, 60, 1.0, "g"), Note(A, 1, 60, 1.0, "c"), Note(A + 2, 1, 60, 0.7, "c"), Note(A + 3, 1, 60, 0.9, "d"), Note(A + 5, 1, 60, 0.7, "d")] + [Note(A + 6 + k / 4, 0.3, 60, 0.50 + 0.04 * k, "g") for k in range(12)] + [Note(A + 9, 2, 60, 1.0, "c"), Note(A + 12, 2, 60, 0.9, "c")]
    s.add("timpani", perc.play("timpani", s.p(ti, "ti", 0.002), s.N), -21.0, send=-11)
    sn = [Note(A - 1 + k / 4, 0.2, 60, 0.4 + 0.08 * k) for k in range(4)] + [Note(A + 3 * b + a, 0.2, 60, v) for b in range(3) for a, v in ((0, 0.7), (0.5, 0.4), (1, 0.62), (1.5, 0.42), (1.75, 0.42), (2, 0.66), (2.5, 0.46))] + [Note(A + 9, 0.2, 60, 0.8)]
    s.add("snare", perc.play("to_snare", s.p(sn, "sn", 0.003), s.N, 0.15), -26.5, send=-11)
    ta = [Note(A + 3 * b + a, 0.3, 60, v, "s") for b in range(3) for a, v in ((0, 0.6), (1, 0.7), (1.5, 0.4), (2, 0.72), (2.5, 0.45))] + [Note(A + 9, 1, 60, 0.8)]
    s.add("tambourine", perc.play("tambourine", s.p(ta, "ta", 0.003), s.N, -0.35), -27.5, send=-12)
    # しめの、ジャン
    end = [Note(A + 12, 0.7, midi(q), 0.9) for q in "C3 G3 E4 C5 G5".split()]
    s.add("stab", winds.ensemble(s.p(end, "en", 0.002), s.N, "tr.en", players=5, attack=0.01, release=0.3, bright=1.0) + strings.play("mandolin", s.p(end[2:], "em", 0.003), s.N) * 0.5, -23.0, send=-7)
    puts(s, "hit", [(0, boom(1.0), 1.0), (A, boom(0.9), 0.9), (A + 9, boom(0.9), 0.9)], -21.0)
    puts(s, "cymbal", [(0, crash(1.0, "k", 3.2), 0.9), (A, crash(0.9, "l"), 0.8), (A + 9, crash(1.0, "m", 3.4), 1.0)], -23.5)
    for k in ("C4", "G4"):
        puts(s, "bell", [(A, pan(mallets.bell(midi(k), 5.0, 0.8, rng("tr.b2", k)), 0) * 0.3, 1.0), (A + 9, pan(mallets.bell(midi(k), 5.0, 0.9, rng("tr.b3", k)), 0) * 0.3, 1.0)], -26.0, -6)
    return s.bus(-13.2, 0.5)


def tail():
    """おまけ。ラジオのそば"""
    s = Stage("tail", 5, tail=1.6, room="courtyard")
    n = melody("C5:.75 B4:.25_ C5:1 r:1.5 G5:.5", 0.6, 0.6)
    s.add("pizz", strings.play("pizz", s.p(n, "pz"), s.N), -26.0, send=-9)
    return s.bus(None, 0.0)


if __name__ == "__main__":
    import scipy.io.wavfile as wav

    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    todo = {"open": open_, "trip": trip, "play": play_, "dark": dark, "hush": hush, "last": last, "tail": tail}
    for k in sys.argv[2:] or todo:
        x = todo[k]()
        wav.write(out / f"{k}.wav", SR, x.astype(np.float32))
        from fcaudio.core import lufs, true_peak

        print(k, f"{len(x) / SR:.2f}秒 {lufs(x):.1f} LUFS 頂点 {true_peak(x):.1f} dB", flush=True)
