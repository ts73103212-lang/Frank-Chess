"""曲の節と、場面の音を、こまの番号どおりに重ねて、1本の音にする。

  python sound.py <曲の節の置き場> <撮った絵の置き場> <出す wav>

対局やリフティングの音は、撮影のときにゲームが鳴らした時刻（log.json）のまま。ほかは、下の表で置く。
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import numpy as np
import scipy.io.wavfile as wav

sys.path.insert(0, str(Path(__file__).resolve().parent))
import music as M  # noqa: E402
from fcaudio.core import SR, db, eq, fades, lufs, place, rng, secs, true_peak  # noqa: E402
from fcaudio.export import decode  # noqa: E402
from fcaudio.mixer import master_shot  # noqa: E402

B, FPS, FRAMES = 16, 30, 2560
ROOT = Path(__file__).resolve().parents[2] / "public/assets/audio"
LIST = {}
for f in ("manifest", "milano", "venezia", "napoli", "bari"):
    base = "" if f == "manifest" else f"{f}/"
    for k, v in json.loads((ROOT / f"{f}.json").read_text()).get("sfx", {}).items():
        LIST[k] = v
CACHE = {}
LOOSE = bool(os.environ.get("LOOSE"))  # 撮りかけのまま、ためしに重ねる


def clip(name, i=0, rate=1.0):
    d = LIST[name]
    src = d["src"][i % len(d["src"])]
    if src not in CACHE:
        x = decode(ROOT / src)
        CACHE[src] = np.stack([x, x], 1) if x.ndim == 1 else x
    x = CACHE[src] * d["gain"]
    if rate != 1:
        t = np.arange(0, len(x) - 1, rate)
        x = np.stack([np.interp(t, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1)
    return x


def main(seg, shots, out):
    n = secs(FRAMES / FPS)
    bgm, fx = np.zeros((n + secs(4), 2)), np.zeros((n + secs(4), 2))
    for k, b in {**{k: v[0] for k, v in M.PARTS.items()}, "tail": 154}.items():
        sr, x = wav.read(seg / f"{k}.wav")
        assert sr == SR
        place(bgm, x.astype(float), secs(b * B / FPS), db({"hush": -3, "open": 1.5, "tail": -1}.get(k, 0)))

    count = {}

    def at(frame, name, g=0.0, pan=0.0, rate=1.0, i=None):
        j = count[name] = count.get(name, -1) + 1
        x = clip(name, j if i is None else i, rate)
        a = (pan + 1) * np.pi / 4
        place(fx, x * np.array([np.cos(a), np.sin(a)]) * np.sqrt(2), secs(frame / FPS), db(g))

    def bed(a, b, name, g=0.0, fin=0.5, fout=0.5):
        """場所の音。輪になっている音を、a から b こままで敷く"""
        x = clip(name)
        loop = secs(LIST[name].get("loopLength", len(x) / SR))
        m = secs((b - a) / FPS)
        y = np.resize(x[:loop], (m, 2)) if loop <= len(x) else np.resize(x, (m, 2))
        place(fx, fades(y.copy(), fin, fout), secs(a / FPS), db(g))

    def logged(shot, start, off, length, g=0.0, skip=()):
        """撮ったときにゲームが鳴らした音。off こまめから length こまぶんを、start へ"""
        log = shots / shot / "log.json"
        if LOOSE and not log.exists():
            return print("まだ無い音:", shot)
        for t, name, o in json.loads(log.read_text()):
            f = t * FPS - off + (o.get("delay") or 0) * FPS
            if 0 <= f < length and name not in skip and name in LIST:
                at(start + f, name, g + 20 * np.log10(o.get("gain") or 1), o.get("pan") or 0, o.get("rate") or 1)

    # ---- 始まり
    bed(0, 24 * B, "birds_loop", 1.0, 1.2, 1.2)
    at(9 * B + 12, "idea", -5)
    for i in range(6):
        at(18 * B + B * (i + 1), "piece_place", -7 + i * 0.6, -0.15 + 0.06 * i)
    # ---- 地図
    at(24 * B - 3, "page_turn", 2)
    at(24 * B + 12, "train_whistle", 3, 0.3)
    for i in range(7):
        at(24 * B + 10 + (i + 0.72) * 66 / 7, "stamp", -13 + i * 0.5, 0.2)
    # ---- 8つの街。1マスに1音
    for i in range(8):
        f = (30 + 3 * i) * B
        at(f + 8, "floor_note", 1.0, 0.45, 1.0, i)
        at(f + 9, "piece_place", -9, 0.45)
    bed(33 * B, 36 * B, "bari_wave", 2)
    bed(45 * B, 48 * B, "amb_river", 2)
    at(54 * B - 24, "floor_promote", -4, 0.4)
    # ---- 友だち。影がならび、1匹ずつ、首の駒が立つ
    for i in range(7):
        at(54 * B + 5 + 1.8 * i, "hop", -7 + 0.5 * i, -0.6 + 0.2 * i, 0.9 + 0.05 * i, 0)
    for i, (r, side) in enumerate(((0.60, -1), (None, 1), (1.18, -1), (0.74, 1), (None, -1), (0.56, 1), (0.92, -1))):
        at((57 + 3 * i) * B + 9, "stamp", -7, 0.3 * side)
        at((57 + 3 * i) * B + 10, "piece_place", -2, -0.45 * side)
        if r:
            at((57 + 3 * i) * B + 10, "woof_frank", -4, 0.3 * side, r, i % 2)
    at(78 * B + 5, "woof_frank", 0, 0, 1.0, 0)
    # ---- 対局
    logged("../fp/g_move", 81 * B, 0, 72, 1)
    at(81 * B + 10, "piece_lift", 2, 0.3)
    at(81 * B + 72, "ui_open", 2, 0.3)
    at(81 * B + 82, "idea", -6, 0.3)
    logged("g_check", 90 * B, 0, 72, 1)
    logged("g_mate", int(94.5 * B), 0, 72, -1.5)
    # ---- リフティングと、寄り道
    bed(99 * B, 108 * B, "birds_loop", -2)
    logged("l_special", 99 * B, 7, 144, 1)  # 得意技は、103.5拍め
    at(108 * B + 4, "paper", 2, 0.2)
    at(111 * B + 8, "meow", 1, 0.1)
    # ---- 暗い盤
    logged("t_move", 121 * B, 0, 32, 1)
    at(130 * B + 45, "idea", -9)
    at(135 * B + 32, "promotion", 2)
    at(135 * B + 33, "piece_place", 3)
    # ---- しめくくり
    at(139 * B + 5, "woof_frank", -3, 0, 1.0, 0)
    for i in range(8):  # 首の駒が、まん中から外へ下りてくる
        at(139 * B + 8 + 4 * i, "piece_place", -3 - 0.4 * i, (-1, 1)[i % 2] * (0.25 + 0.15 * (i // 2)))
    at(148 * B + 2, "stamp", -5)
    at(151 * B + 1, "woof_frank", -5, 0, 1.08, 1)
    at(151 * B + 11, "piece_place", 0)
    # ---- おまけ。窓のラジオ
    bed(154 * B + 2, 160 * B - 6, "radio_murmur", 12, 0.25, 0.15)
    r, m = rng("tr.static"), secs(0.55)
    hiss = eq(r.standard_normal((m, 2)), ("bp", 2400, 0.6)) * (0.4 + 0.6 * (np.sin(np.arange(m) / SR * 2 * np.pi * 9) > 0))[:, None]
    place(fx, fades(hiss, 0.02, 0.2) * 0.035, secs((154 * B + 2) / FPS))
    at(154 * B + 16, "hop", -2, -0.1)
    at(160 * B - 20, "woof_frank", -8, -0.1, 1.12, 0)

    x = (bgm + fx)[:n]
    x = master_shot(x, -14.0, ceiling=-1.2, thr=-16.0, ratio=1.5, fade=0.25)
    wav.write(out, SR, (np.clip(x, -1, 1) * 32767).astype(np.int16))
    print(f"{len(x) / SR:.2f}秒 {lufs(x):.1f} LUFS 頂点 {true_peak(x):.1f} dB")
    for k, a, b in (("始まり", 0, 24), ("街", 30, 54), ("友だち", 54, 81), ("対局", 81, 99), ("リフティング", 99, 114), ("暗い盤", 114, 130), ("静けさ", 130, 135), ("しめ", 137, 154), ("おまけ", 154, 160)):
        y = x[secs(a * B / FPS) : secs(b * B / FPS)]
        e = fx[secs(a * B / FPS) : secs(b * B / FPS)]
        print(f"  {k}: {lufs(y):.1f} LUFS（場面の音だけ {lufs(e):.1f}）")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]))
