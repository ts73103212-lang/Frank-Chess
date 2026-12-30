"""伴奏の型。ギターの指使い、和音の並べ方、低音の動きなど、どの街の曲でも使い回す部品。"""

from __future__ import annotations

from dataclasses import replace
from itertools import combinations

from .score import Changes, Note, midi

OPEN = (40, 45, 50, 55, 59, 64)

# 6弦→1弦のフレット。x は鳴らさない
SHAPES = {
    "C": "x32010",
    "C/E": "032010",
    "C/G": "332010",
    "Cadd9": "x32030",
    "Cmaj7": "x32000",
    "G": "320003",
    "G/B": "x20003",
    "G/F": "1x0003",
    "G6": "320000",
    "G7": "320001",
    "G7sus4": "330011",
    "Gsus4": "330013",
    "D": "xx0232",
    "D/F#": "2x0232",
    "D7": "xx0212",
    "Dm": "xx0231",
    "Dm/F": "1x0231",
    "Dm7": "xx0211",
    "Dm7/G": "3x0211",
    "Am": "x02210",
    "Am7": "x02010",
    "Am9": "x02410",
    "Am/G": "3x2210",
    "Am/C": "x32210",
    "Em": "022000",
    "Em/G": "322000",
    "Em7": "022030",
    "Em7/G": "322030",
    "Em7/B": "x22030",
    "E7": "020130",
    "E7sus4": "020230",
    "F": "133211",
    "F/C": "x33211",
    "F/A": "x03211",
    "Fmaj7": "1x2210",
    "Fmaj7/C": "x33210",
    "Fadd9": "xx3213",
    "Bm7b5": "x2323x",
}


MAJOR = (0, 2, 4, 5, 7, 9, 11)


def neighbor(pitch, step=1, key=0):
    """長音階での隣の音。key は主音 (ハ長調=0, ト長調=7)。"""
    q = pitch + step
    while (q - key) % 12 not in MAJOR:
        q += step
    return q


def ornament(notes, beats, kind="grace", key=0, step=-1, size=0.1, vel=0.72):
    """beats の拍で始まる音に、民謡ふうの飾りを付ける。

    grace: 隣の音をちょんと踏んでから本体へ。mordent: 音 → 隣 → 音 と細かく揺らす。size は飾り1つの拍数。
    """
    out = []
    for n in notes:
        if not any(abs(n.at - b) < 1e-6 for b in beats):
            out.append(n)
            continue
        q = neighbor(n.pitch, step, key)
        if kind == "grace":
            out.append(replace(n, dur=size, pitch=q, vel=n.vel * vel, art="_", extra={}))
            out.append(replace(n, at=n.at + size, dur=n.dur - size))
        else:
            out.append(replace(n, dur=size, art="_", extra={}))
            out.append(replace(n, at=n.at + size, dur=size, pitch=q, vel=n.vel * vel, art="_", extra={}))
            out.append(replace(n, at=n.at + 2 * size, dur=n.dur - 2 * size, vel=n.vel * 0.96))
    return out


def frets(sym: str) -> list:
    """[(弦番号 0..5, MIDI), …] 低い弦から。"""
    s = SHAPES[sym]
    return [(i, OPEN[i] + int(c)) for i, c in enumerate(s) if c != "x"]


def pick(changes: Changes, pattern, unit=0.5, vel=0.5, bass_vel=1.18, top_vel=1.0, spill=0.06, soft=0.0, start=None, end=None):
    """指弾き。pattern は文字列か、小節（和音）ごとに文字列を返す関数。

    'B' = その和音のいちばん低い弦、1..6 = 弦（1 が細い弦）、'+' で同時、'.' は休み。
    同じ弦を次に弾くか、和音が変わるまで音は伸びる（実際のギターと同じ）。
    """
    hits = []
    for k, (t0, d, c) in enumerate(changes.items):
        if (start is not None and t0 < start - 1e-6) or (end is not None and t0 >= end - 1e-6):
            continue
        fr = dict(frets(c.name))
        low = min(fr)
        toks = (pattern(k, c) if callable(pattern) else pattern).split()
        steps = int(round(d / unit))
        for i in range(steps):
            tok = toks[i % len(toks)]
            if tok == ".":
                continue
            for s in tok.split("+"):
                quiet = s.endswith("-")
                s = s.rstrip("-")
                st = low if s == "B" else 6 - int(s)
                if st not in fr:
                    # その弦を押さえていなければ、近い弦で代える
                    st = min((x for x in fr if x != low or s == "B"), key=lambda x: abs(x - st))
                v = vel * (bass_vel if s == "B" else top_vel if st == 5 else 1.0) * (0.75 if quiet else 1)
                hits.append((t0 + i * unit, st, fr[st], v, t0 + d))
    out = []
    for i, (t, st, p, v, stop) in enumerate(hits):
        nxt = next((h[0] for h in hits[i + 1 :] if h[1] == st and h[0] > t + 1e-6), 1e9)
        out.append(Note(t, max(0.1, min(nxt - 0.02, stop + spill) - t), p, min(v, 1.0), "", {"string": st, "soft": soft}))
    return out


def strum(changes: Changes, rhythm, vel=0.5, strings="54321", gap=0.03, spill=0.02):
    """かき鳴らし。rhythm = [(拍, 長さ, 強さの倍率, 'd'か'u'), …] を和音の頭から繰り返さずに置く。"""
    out = []
    for t0, d, c in changes.items:
        fr = dict(frets(c.name))
        use = [6 - int(s) for s in strings if (6 - int(s)) in fr]
        for at, dur, k, way in rhythm:
            if at >= d - 1e-6:
                continue
            order = sorted(use, reverse=(way == "u"))
            if way == "u":
                order = order[: max(2, len(order) - 1)]
            for j, st in enumerate(order):
                out.append(Note(t0 + at + j * gap, max(0.08, min(dur, d - at) - j * gap + spill), fr[st], min(1, vel * k * (1 - 0.05 * j)), "", {"string": st}))
    return out


def voicings(changes: Changes, lo: int, hi: int, size=3, prefer=None, avoid=()):
    """なめらかに動く和音の並び。動きが小さく、3度と7度を落とさない積み方を選ぶ。"""
    out = []
    prev = None
    center = (lo + hi) / 2
    for _, _, c in changes.items:
        tones = [t for t in c.tones if t not in avoid]
        cand = [m for m in range(lo, hi + 1) if m % 12 in tones]
        best, score = None, 1e9
        third = next((t for t in c.tones if (t - c.root) % 12 in (3, 4, 5, 2)), None)
        seventh = next((t for t in c.tones if (t - c.root) % 12 in (10, 11, 9)), None)
        for v in combinations(cand, size):
            if v[-1] - v[0] > 14 or min(b - a for a, b in zip(v, v[1:])) < (2 if len(c.tones) > 3 else 3):
                continue
            pcs = {m % 12 for m in v}
            s = 0.25 * abs(sum(v) / size - center)
            s += 6 * (third is not None and third not in pcs) + 3 * (seventh is not None and seventh not in pcs)
            s += 1.5 * (size - len(pcs))
            if prev:
                s += 0.9 * sum(abs(a - b) for a, b in zip(v, prev))
            if s < score:
                best, score = v, s
        out.append(best)
        prev = best
    return out


def block(changes: Changes, voices, rhythm, vel=0.5):
    """和音を rhythm = [(拍, 長さ, 強さの倍率, 記号), …] の形で刻む。"""
    out = []
    for (t0, d, _), v in zip(changes.items, voices):
        for at, dur, k, art in rhythm:
            if at >= d - 1e-6:
                continue
            for p in v:
                out.append(Note(t0 + at, min(dur, d - at), p, min(1, vel * k), art))
    return out


def low_line(changes: Changes, table=None, lo=31, hi=45):
    """和音の低音を、前の音に近い高さで並べる。"""
    out = []
    prev = None
    for t0, d, c in changes.items:
        cand = [m for m in range(lo, hi + 1) if m % 12 == c.bass]
        p = min(cand, key=lambda m: abs(m - (prev if prev is not None else (lo + hi) / 2)))
        out.append((t0, d, p, c))
        prev = p
    return out


def arpeggio(at, notes, order, vel, unit=0.5, accent=4, soft=0.86):
    """ハープなどの分散和音。notes は低い順の音名、order はその番号の並び（'.' は休み）。

    長さは仮のもの。並べ終えてから let_ring で、和音が変わるところまで鳴らす。
    """
    ps = [midi(p) for p in notes.split()]
    out = []
    for i, k in enumerate(order.split()):
        if k != ".":
            out.append(Note(at + i * unit, unit, ps[int(k)], vel * (1.0 if i % accent == 0 else soft)))
    return out


def roll(at, notes, vel, gap=0.09, dur=3.6):
    """下から一度だけかき上げる和音。"""
    return [Note(at + gap * j, dur - gap * j, midi(p), vel) for j, p in enumerate(notes.split())]


def let_ring(notes, changes: Changes, keep=1.2, cut=0.05, least=0.5):
    """弦を押さえずに鳴らし続ける。次の和音にもある音は keep 拍だけ残し、無い音は変わり目で止める。

    最後の和音だけは、次の周の頭へはみ出さないうちに止める。
    """
    out = []
    items = changes.items
    last = items[-1][0] + items[-1][1] + 0.25
    for n in notes:
        k = next((i for i, (t, d, _) in enumerate(items) if t - 1e-6 <= n.at < t + d - 1e-6), len(items) - 1)
        t, d, _ = items[k]
        after = items[(k + 1) % len(items)][2]
        end = t + d + (keep if n.pitch % 12 in after.tones or n.pitch % 12 == after.bass else cut)
        out.append(replace(n, dur=max(least, min(end, last) - n.at), extra=dict(n.extra)))
    return out
