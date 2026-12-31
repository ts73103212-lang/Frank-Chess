"""トリノの曲。金管と小太鼓だけの街。弦・ギター・蛇腹・タンバリンは使わない。

歩く曲（torino_walk）: 変ホ長調の、まっすぐで品のよい行進。朝もやの遠くから楽隊が近づいてくる。
  まん中で、トランペットが Do から上の Do まで、はじめて8段すべてを登りきる。どの街でも鳴る足どりではなく、ファンファーレの形で踏む。
ジャンルイジとの一局（torino_duel と torino_duel_hot）: ハ短調。時計がこち、こち。低い金管は Do のまま、びくとも動かない。
  その上の和音だけが、半音ずつせまってくる。8小節ごとに1小節、時計だけを残して息を止める。
  _hot は、小太鼓と大太鼓、むき出しのトランペット、ふるえる高い音。長さも小節も和音も、もとの曲と同じ。
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

from .. import perc, winds
from ..arrange import low_line, voicings
from ..catalog import Track
from ..core import SR, colored, eq, fades, modal, rng, secs, smoothstep
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, perform
from ..songs import Song

BGM = (
    Track("torino_walk", "torino", "walk", gain=0.70, quality=9.0, out_sr=24000),
    Track("torino_duel", "torino", "duel", gain=0.64, quality=8.3, out_sr=24000),
    Track("torino_duel_hot", "torino", "duel_hot", gain=0.60, quality=8.9, out_sr=24000),
)
BUS = (("hp", 42, 0.7), ("pk", 300, -1.0, 0.8), ("pk", 1700, 1.5, 0.7), ("hs", 5200, 1.0, 0.6))

# ---------------------------------------------------------------- 楽器（この街だけの金管と小太鼓）


def _tromba_curve(f):
    """トランペット。1200 Hz のあたりが張り、吹くほど上が開く。"""
    return -5.0 * np.log10(1 + (f / 1700) ** 4.0) - 12 * np.log10(1 + (260 / f) ** 3) + winds._peaks(f, (1180, 6.0, 0.45), (2500, 2.0, 0.30))


def _sorda_curve(f):
    """弱音器のトランペット。下が細く、2 kHz あたりが金物のように鼻にかかる。"""
    return -20 * np.log10(1 + (820 / f) ** 1.6) - 8 * np.log10(1 + (f / 3600) ** 5) + winds._peaks(f, (1900, 9.0, 0.30), (3100, 5.0, 0.18), (950, -4.0, 0.20))


def _trombone_curve(f):
    return -6.5 * np.log10(1 + (f / 1050) ** 3.6) - 10 * np.log10(1 + (110 / f) ** 3) + winds._peaks(f, (520, 5.0, 0.42), (1500, 2.5, 0.30))


def _tuba_curve(f):
    return -8 * np.log10(1 + (f / 520) ** 3.4) - 8 * np.log10(1 + (55 / f) ** 3) + winds._peaks(f, (250, 4.0, 0.45), (640, 4.0, 0.30))


_BRASS = dict(vib=4, vrate=5.2, scoop=-14, glide=0.030, soft=-6.5, swell=8.0, dip=0.55, air=(("bp", 1600, 0.6), ("hs", 5000, -6)))
winds.PRESETS.update(
    to_tromba=dict(_BRASS, table=winds._resonant(50, 86, 22, _tromba_curve), attack=0.034, release=0.085, noise=0.008, chiff=0.06, body=(("hp", 150), ("hs", 6500, -3))),
    to_sorda=dict(_BRASS, table=winds._resonant(50, 86, 26, _sorda_curve), attack=0.030, release=0.070, noise=0.014, chiff=0.05, body=(("hp", 330), ("pk", 2000, 2.0, 0.9), ("hs", 6500, -4))),
    to_trombone=dict(_BRASS, table=winds._resonant(36, 74, 26, _trombone_curve), attack=0.044, release=0.090, noise=0.008, chiff=0.05, body=(("hp", 70), ("hs", 4500, -4))),
    to_tuba=dict(_BRASS, table=winds._resonant(26, 60, 26, _tuba_curve), attack=0.052, release=0.110, noise=0.010, chiff=0.05, vib=0, body=(("hp", 45), ("hs", 2600, -5))),
)


def snare(vel, r, art=""):
    """響き線のある小太鼓。'~' は、つぶ立ちの細かい巻き打ち。"""
    if "~" in art:
        n = secs(0.62)
        t = np.arange(n) / SR
        x = np.zeros(n)
        for i, at in enumerate(np.arange(0, 0.50, 0.031)):
            m = secs(0.09)
            u = np.arange(m) / SR
            y = colored(m, r, -1.0, 900, 9500) * np.exp(-u / 0.016)
            a = secs(at + r.uniform(0, 0.003))
            k = min(m, n - a)
            x[a : a + k] += y[:k] * (0.72 + 0.55 * at / 0.5) * r.uniform(0.85, 1.1)
        x = eq(x, ("hp", 420, 0.7), ("pk", 1900, 3, 0.8), ("hs", 6500, -4)) * 0.20
        return fades(x, 0, 0.06) * 10 ** ((vel - 1) * 24 / 20)
    n = secs(0.30)
    t = np.arange(n) / SR
    d = 1 + r.normal(0, 0.008)
    head = modal(n, [(196 * d, 0.10, 0), (322 * d, 0.075, -3), (455 * d, 0.05, -8)])
    wire = colored(n, r, -1.0, 1100, 10000) * (np.exp(-t / 0.020) + 0.32 * np.exp(-t / 0.065)) * smoothstep(t / 0.0015)
    x = 0.42 * head * (0.6 + 0.6 * vel) + 0.30 * eq(wire, ("pk", 2300, 3, 0.8), ("hs", 7000, -3))
    return fades(x, 0, 0.05) * 10 ** ((vel - 1) * 26 / 20)


perc.KINDS["to_snare"] = snare
perc._TIMPANI.update(y=77.8, b=58.3)  # 変ホと変ロ


def _choir(kind, voices, n, seeds=("a",)):
    """1声ずつを1人（か何人か）で吹く。"""
    return sum(winds.line(kind, ev, n, s + str(i)) for i, ev in enumerate(voices) for s in seeds) / len(seeds) ** 0.5


def _voices(items, vs, size, beats, vel):
    """和音の並びを、声部ごとの線にする。beats = [(拍, 長さ, 強さ, 記号), …]"""
    out = [[] for _ in range(size)]
    for (t0, d, _), v in zip(items, vs):
        for at, dur, k, art in beats:
            if at < d - 1e-6:
                for i in range(size):
                    out[i].append(Note(t0 + at, min(dur, d - at), v[i], vel * k, art))
    return out


def _part(ch, a, b):
    return Changes([x for x in ch.items if a <= x[0] < b])


def _march(bars, v, busy=1.0):
    """ダン、タタ・タン。行進の小太鼓"""
    out = []
    for t0 in bars:
        for at, k in ((0, 1.0), (0.5, 0.46), (0.75, 0.52), (1, 0.74), (2, 0.92), (2.5, 0.46), (2.75, 0.52), (3, 0.74), (3.5, 0.40 * busy), (3.75, 0.44 * busy)):
            out.append(Note(t0 + at, 0.2, 60, v * k))
    return out


def _step(n, tail="r:1"):
    """ファンファーレの1段: タン・タタ・ターン"""
    return f"{n}:.75' {n}:.25' {n}:2 {tail}"


# ---------------------------------------------------------------- 散歩

THEME = (
    "Bb4:1 Eb5:1.5_ F5:.5 G5:1 | F5:1.5_ Eb5:.5 C5:2 | Ab4:1 C5:1 Eb5:1.5_ D5:.5 | Bb4:3 r:1 |"
    "G4:1 Bb4:1.5_ Eb5:.5 G5:1 | Ab5:1.5_ G5:.5 F5:2 | G5:1 Eb5:1 D5:1 F5:1 | Eb5:3 r:1"
)
THEME_CH = "Eb | Fm7 | Ab Fm7 | Bb | Eb/G | Fm7 | Eb/Bb Bb7 | Eb"


def walk() -> Song:
    bar, bpm = 4, 108
    I, A, B, C, A2, end = (32 * i for i in range(6))
    tempo = Tempo(bpm, end)
    ch = Changes.parse("Eb | Eb | Ab | Eb/G | Cm | Ab | Bb7sus4 | Bb", bar, I) + Changes.parse(THEME_CH, bar, A)
    ch += Changes.parse("Eb | Bb/D | Cm | Ab | Eb/G | Fm7 | Bb7 | Eb", bar, B)
    ch += Changes.parse("Ab | Eb/G | Fm | Cm | Db | Ab/C | Fm7 | Bb7sus4 Bb7", bar, C) + Changes.parse(THEME_CH, bar, A2)
    mix = Mix(tempo.samples, secs(2.4), room="hall")
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.008, d=0.05: perform(ev, tempo, tag, t, d)

    # ---- 朝もや: 遠くの角笛と、弱音器のこたえ。響きだけが先に届く
    far = melody("Bb3:1.5' Bb3:.5' Eb4:2 | r:2 G3:1 Bb3:1 | C4:1.5_ Eb4:.5 Ab4:2 | G4:3 r:1 | r:4 | C4:1 Eb4:3 | Eb4:2 F4:2 | F4:3 r:1", I, 0.46, bar)
    parts["horn"] = far
    mix.add("horn_far", winds.line("horn", p(far, "tw.far", 0.012), N), -26.5, at=-0.30, send=-3, bands=[("hs", 1800, -3.0)])
    ans = melody("r:4 | r:4 | r:4 | r:4 | G4:.75' G4:.25' C5:2 r:1 | r:4 | r:4 | r:2 Bb4:.5' Bb4:.5' D5:1'", I, 0.44, bar)

    # ---- 主題: ホルン3人。もどったら、トランペットが上を歌い、ホルンは下から支える
    th = melody(THEME, A, 0.66, bar, -12)
    under = melody(
        "G3:4 | Ab3:2 C4:2 | C4:2 Ab3:2 | F4:3 r:1 | Eb4:4 | C4:2 Ab3:2 | Bb3:2 Ab3:2 | G3:3 r:1", A2, 0.60, bar)
    parts["horn"] = parts["horn"] + th + under
    hv = p(th + under, "tw.hn")
    mix.add("horn", sum(winds.line("horn", hv, N, s) for s in ("x", "y", "z")), -20.0, at=-0.16, send=-10)
    tr = melody(THEME, A2, 0.68, bar)
    # ---- 8段。Do から上の Do まで、1小節に1段
    ranks = ("Eb4", "F4", "G4", "Ab4", "Bb4", "C5", "D5")
    fan = melody(" | ".join(_step(n) for n in ranks) + " | Eb5:4", B, 0.66, bar)
    for i, n in enumerate(fan):
        n.vel = min(1.0, n.vel * (0.86 + 0.012 * i))
    parts["to_tromba"] = fan + tr
    mix.add("tromba", winds.line("to_tromba", p(fan + tr, "tw.tr"), N, "a") + 0.7 * winds.line("to_tromba", p(fan + tr, "tw.tr2"), N, "b"), -20.5, at=0.18, send=-10)
    # 段と段のあいだを、ホルンの3つの音がつなぐ
    link = melody(
        "r:3 Eb4:.33' Eb4:.33' Eb4:.34' | r:3 F4:.33' F4:.33' F4:.34' | r:3 Eb4:.33' Eb4:.33' Eb4:.34' | r:3 Eb4:.33' Eb4:.33' Eb4:.34' |"
        "r:3 G4:.33' G4:.33' G4:.34' | r:3 Ab4:.33' Ab4:.33' Ab4:.34' | r:3 F4:.33' F4:.33' F4:.34' | r:4", B, 0.60, bar)
    parts["horn_2"] = link
    mix.add("horn_2", winds.line("horn", p(link, "tw.lk"), N, "k"), -24.0, at=-0.34, send=-9)

    # ---- ひとやすみ: 弱音器のトランペットひとり。下はトロンボーンの合わせ
    mu = melody(
        "C5:1.5_ Db5:.5_ Eb5:2 | Eb5:1_ Bb4:2 r:1 | Ab4:1.5_ Bb4:.5_ C5:2 | G4:3 r:1 | Ab4:1_ Db5:2_ C5:1 | C5:1_ Eb5:2 r:1 | F5:1_ Eb5:1_ C5:2 | Eb5:2_ D5:1 r:1", C, 0.60, bar)
    parts["to_sorda"] = ans + mu
    mix.add("sorda", winds.line("to_sorda", p(ans + mu, "tw.mu"), N, "a"), -24.0, at=0.26, send=-7)

    vs = voicings(ch, 48, 63, 3)
    pos = {t0: v for (t0, _, _), v in zip(ch.items, vs)}
    lay = lambda part, beats, vel: _voices(part.items, [pos[t0] for t0, _, _ in part.items], 3, beats, vel)
    soft = lay(_part(ch, C, A2), [(0, 4, 1.0, "")], 0.44)
    off = [(1, 0.5, 1.0, "'"), (3, 0.5, 0.94, "'")]
    hits = [a + b for a, b in zip(lay(_part(ch, A, B), off, 0.50), lay(_part(ch, A2, end), off, 0.60))]
    held = lay(_part(ch, B, C), [(0, 2.9, 1.0, "")], 0.50)
    tb = [a + b + c for a, b, c in zip(soft, hits, held)]
    parts["trombone"] = [n for v in tb for n in v]
    mix.add("trombone", _choir("to_trombone", [p(v, f"tw.tb{i}") for i, v in enumerate(tb)], N), -24.0, at=0.06, send=-11)

    bs = []
    for t0, d, q, c in low_line(ch, lo=34, hi=46):
        if t0 < A:
            bs += [Note(t0, d * 0.9, q, 0.34)] if t0 >= 16 else []
        elif C <= t0 < A2:
            bs += [Note(t0, d * 0.9, q, 0.42)]
        else:
            five = min((m for m in range(31, 47) if m % 12 == (c.root + 7) % 12), key=lambda m: abs(m - q + 4))
            bs += [Note(t0, 0.9, q, 0.62, "'")] + ([Note(t0 + 2, 0.9, five, 0.52, "'")] if d >= 4 else [])
    parts["tuba"] = bs
    mix.add("tuba", winds.line("to_tuba", p(bs, "tw.tu", 0.005), N), -23.0, send=-16)

    # ---- 小太鼓: もやの中では遠く、だんだん近くなる
    sf = [Note(n.at, n.dur, 60, n.vel * (0.45 + 0.55 * n.at / 32), n.art) for n in _march(range(I, A, 4), 0.40)]
    mix.add("snare_far", perc.play("to_snare", p(sf, "tw.sf", 0.004, 0.08), N, -0.2), -34.0, send=-3, bands=[("hs", 3000, -5.0)])
    sn = _march(range(A, C, 4), 0.52) + _march(range(A2, end - 4, 4), 0.62)
    sn += [Note(t, 0.5, 60, v, "~") for t, v in ((A - 1, 0.40), (A - 0.5, 0.52), (B - 1, 0.50), (B - 0.5, 0.60), (A2 - 2, 0.32), (A2 - 1.5, 0.40), (A2 - 1, 0.50), (A2 - 0.5, 0.62), (C - 1, 0.42))]
    sn += [Note(t0 + 3, 0.2, 60, 0.26) for t0 in range(C, A2 - 4, 4)] + [Note(end - 4, 0.3, 60, 0.60), Note(end - 2, 0.3, 60, 0.36)]
    mix.add("snare", perc.play("to_snare", p(sn, "tw.sn", 0.004, 0.08), N, 0.12), -26.5, send=-12)
    ti = [Note(A, 2, 60, 0.60, "y"), Note(B, 2, 60, 0.58, "y"), Note(C - 4, 2, 60, 0.70, "y"), Note(A2 - 2, 1, 60, 0.42, "b"), Note(A2, 2, 60, 0.72, "y"), Note(A2 + 12, 2, 60, 0.50, "b"), Note(end - 4, 2, 60, 0.60, "y")]
    mix.add("timpani", perc.play("timpani", p(ti, "tw.ti", 0.004, 0.05), N, -0.1), -29.0, send=-10)
    return Song("torino_walk", "Eb", bpm, tempo, mix, ch, parts, bus_bands=BUS, room_gain=1.0)


# ---------------------------------------------------------------- ジャンルイジとの一局

DUEL_BPM = 126
Q1, Q2, Q3, Q4, Q5, Q6, DUEL_END = (32 * i for i in range(7))
# 低い Do は、さいごまで動かない。上だけが、せまってくる
DUEL_CHORDS = (
    "Cm | Cm | Fm/C | Cm | Db/C | Dm7b5/C | Cm | Cm |" "Cm | Cm | Fm/C | Cm | Db/C | Dm7b5/C | Cm | Cm |"
    "Ab/C | Ab/C | Db/C | Db/C | Fm/C | Fm/C | Dm7b5/C | Dm7b5/C |" "Cm | Db/C | Dm7b5/C | Cm | Fm/C | Db/C | Dm7b5/C | Cm |"
    "Cm | Dm7b5/C | Cm | Fm/C | Cm | Ab/C | Bb/C | Cm |" "Cm | Cm | Fm/C | Cm | Db/C | Dm7b5/C | Cm | Cm"
)
HOLD = [Q2 - 4, Q3 - 4, Q5 - 4, DUEL_END - 4]  # 息を止める小節
# せまってくる3つの声。上は半音ずつ
CLOSE = ((55, 60, 63), (56, 61, 65), (56, 62, 65), (55, 63, 67), (60, 65, 68), (61, 65, 68), (62, 65, 68), (63, 67, 72))
CLIMB = ("C5", "D5", "Eb5", "F5", "G5", "Ab5", "Bb5", "C6")


@lru_cache(maxsize=1)
def _duel():
    return Tempo(DUEL_BPM, DUEL_END), Changes.parse(DUEL_CHORDS, 4)


def _free(bar):
    return bar not in HOLD


def duel() -> Song:
    """はじめから張りつめた、もとの曲。時計、動かない低音、心音、頭の拍を休む節。"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(2.2), room="hall")
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.004, d=0.05: perform(ev, tempo, tag, t, d, lean=0.004)
    bars = range(0, DUEL_END, 4)

    ck = [Note(t0 + k, 0.2, 60, (0.62 if k % 2 == 0 else 0.50) * (1.25 if not _free(t0) else 1.0), "" if k % 2 == 0 else "l") for t0 in bars for k in range(4)]
    mix.add("clock", perc.play("tick", p(ck, "td.ck", 0.0015, 0.04), N, 0.22), -29.0, send=-11)

    # 低い Do が 3+3+2 で、短く、休まず。テューバとトロンボーンが同じ音
    pd = [Note(t0 + a, 0.42, 36, v, "'") for t0 in bars if _free(t0) for a, v in ((0, 0.74), (0.5, 0.40), (1, 0.42), (1.5, 0.66), (2, 0.40), (2.5, 0.42), (3, 0.62), (3.5, 0.44))]
    parts["pedal"] = pd
    mix.add("pedal", winds.line("to_tuba", p(pd, "td.pd"), N, "a"), -22.0, send=-17)
    p2 = [n.moved(semis=12, vel=n.vel * 0.9) for n in pd if n.vel > 0.5]
    mix.add("pedal_2", winds.line("to_trombone", p(p2, "td.p2"), N, "a"), -24.5, at=-0.18, send=-15)

    hb = [Note(t0 + a, 0.4, 60, v, "h") for t0 in bars if _free(t0) for a, v in ((0, 0.62), (0.5, 0.42))]
    mix.add("heart", perc.play("drum", p(hb, "td.hb", 0.003, 0.05), N, 0.0), -28.0, send=-18)

    # 和音は、弱音器のトロンボーンの低い息。息を止める小節だけ、消える
    vs = voicings(ch, 51, 66, 3)
    items = [(x, v) for x, v in zip(ch.items, vs) if _free(x[0]) and not Q4 <= x[0] < Q5]
    pad = _voices([x for x, _ in items], [v for _, v in items], 3, [(0, 3.8, 1.0, "")], 0.46)
    parts["trombone"] = [n for v in pad for n in v]
    mix.add("trombone", _choir("to_trombone", [p(v, f"td.tb{i}") for i, v in enumerate(pad)], N), -25.5, at=0.14, send=-9)
    # 4つめのまとまり: 和音が、せまる。打つ間が、4拍、2拍、1拍とつまっていく
    stab = [[], [], []]
    for b, v in enumerate(CLOSE):
        gaps = (0,) if b < 2 else (0, 2) if b < 4 else (0, 1, 2, 3) if b < 7 else ()
        for i in range(3):
            stab[i] += [Note(Q4 + 4 * b + g + 0.5, 0.45, v[i], 0.56 + 0.05 * b, "'") for g in gaps]
    parts["to_sorda_low"] = [n for v in stab for n in v]
    mix.add("sorda_low", _choir("to_sorda", [p(v, f"td.st{i}") for i, v in enumerate(stab)], N), -23.0, at=0.20, send=-9)

    # 節: ホルン。頭の拍を休んで、半音だけ外をのぞいて、もどる
    look = "r:1 G3:1_ Ab3:.5_ G3:1.5 | r:1 G3:1_ C4:.5_ G3:1.5 | r:1 Ab3:1_ C4:.5_ Ab3:1.5 | r:1 G3:1_ Eb3:2 | r:1 Ab3:1_ Db4:.5_ Ab3:1.5 | r:1 Ab3:1_ D4:.5_ C4:1.5 | r:1 Eb4:1_ D4:.5_ C4:1.5 | r:4"
    hn = melody(look, Q2, 0.64, 4) + melody(look, Q6, 0.58, 4)
    # 8段は、短調で。1段ごとに、足をふみかためる
    cl = melody(" | ".join(f"r:.5 {n[:-1]}{int(n[-1]) - 1}:.5' {n[:-1]}{int(n[-1]) - 1}:3" for n in CLIMB), Q5, 0.66, 4)
    parts["horn"] = hn + cl
    hv = p(hn + cl, "td.hn")
    mix.add("horn", sum(winds.line("horn", hv, N, s) for s in ("x", "y")), -21.5, at=-0.22, send=-9)
    mu = melody("r:.5 Eb4:1.5_ C4:2 | r:4 | r:.5 F4:1.5_ Db4:2 | r:4 | r:.5 Ab4:1.5_ F4:2 | r:.5 C5:1.5_ Ab4:2 | r:.5 D5:1.5_ C5:1_ Ab4:1 | F4:3 r:1", Q3, 0.62, 4)
    parts["to_sorda"] = mu
    mix.add("sorda", winds.line("to_sorda", p(mu, "td.mu", 0.006), N, "a"), -23.5, at=0.24, send=-8)
    return Song("torino_duel", "Cm", DUEL_BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=1.0)


def duel_hot() -> Song:
    """重ねる熱い層。"""
    tempo, ch = _duel()
    mix = Mix(tempo.samples, secs(2.2), room="hall")
    N = mix.n
    parts = {}
    p = lambda ev, tag, t=0.004, d=0.06: perform(ev, tempo, tag, t, d, lean=0.004)
    bars = range(0, DUEL_END, 4)

    sn = []
    for t0 in bars:
        if _free(t0):
            sn += [Note(t0 + k / 4, 0.2, 60, 0.62 * (1.15 if k in (0, 6, 12) else 0.62 if k % 2 == 0 else 0.42)) for k in range(16)]
        else:  # 息を止める小節は、終わりの1拍だけ巻いて、なだれこむ
            sn += [Note(t0 + 3, 0.5, 60, 0.46, "~"), Note(t0 + 3.5, 0.5, 60, 0.66, "~")]
    mix.add("snare", perc.play("to_snare", p(sn, "th.sn", 0.003, 0.07), N, 0.16), -23.5, send=-13)
    ti = [Note(t0 + a, 1, 60, v, "c") for t0 in bars if _free(t0) for a, v in ((0, 0.80), (1.5, 0.58), (3, 0.66))]
    mix.add("timpani", perc.play("timpani", p(ti, "th.ti", 0.003, 0.05), N, -0.08), -23.5, send=-13)

    # 高い所で、ふるえて動かない音
    hi = melody("G5:16 | Ab5:8 G5:4 r:4", Q1, 0.50, 16) + melody("G5:16 | Ab5:8 G5:4 r:4", Q2, 0.54, 16) + melody("Ab5:16 | Ab5:16", Q3, 0.58, 16)
    hi += melody("G5:4 Ab5:4 Ab5:4 G5:4 | Ab5:4 Ab5:4 Ab5:4 r:4", Q4, 0.62, 16) + melody("G5:8 Ab5:4 G5:4 | Ab5:8 G5:4 r:4", Q6, 0.56, 16)
    parts["strings_high"] = hi
    mix.add("strings_high", winds.ensemble(p(hi, "th.hi"), N, "th.hi", players=5, attack=0.20, release=0.30, trem=0.55), -25.0, at=0.10, send=-8)

    # むき出しのトランペット: せまる和音の頭と、8段
    hit = [[], [], []]
    for b, v in enumerate(CLOSE[:7]):
        for i in range(3):
            hit[i] += [Note(Q4 + 4 * b + g, 0.45, v[i] + 12, 0.62 + 0.04 * b, "'>") for g in ((0,) if b < 4 else (0, 1.5, 3))]
    parts["to_tromba_low"] = [n for v in hit for n in v]
    mix.add("tromba_hit", _choir("to_tromba", [p(v, f"th.h{i}") for i, v in enumerate(hit)], N), -21.5, at=0.20, send=-10)
    cl = melody(" | ".join(f"r:.5 {n}:.5' {n}:.75' {n}:.25' {n}:2" for n in CLIMB), Q5, 0.74, 4)
    parts["to_tromba"] = cl
    mix.add("tromba", winds.line("to_tromba", p(cl, "th.cl"), N, "a") + 0.7 * winds.line("to_tromba", p(cl, "th.c2"), N, "b"), -20.0, at=-0.10, send=-10)

    # 低い金管の、短い打ちこみ。動かない Do を、下から打ちつける
    kk = [Note(t0 + a, 0.4, q, v, "'>") for t0 in bars if _free(t0) for a, q, v in ((0, 48, 0.72), (1.5, 48, 0.62), (3, 48, 0.66))]
    parts["trombone_hit"] = kk
    mix.add("trombone_hit", winds.line("to_trombone", p(kk, "th.kk"), N, "a") + winds.line("to_trombone", p([n.moved(semis=-12) for n in kk], "th.k2"), N, "b"), -23.0, at=-0.20, send=-13)
    return Song("torino_duel_hot", "Cm", DUEL_BPM, tempo, mix, ch, parts, bus_bands=BUS, room_gain=1.0)
