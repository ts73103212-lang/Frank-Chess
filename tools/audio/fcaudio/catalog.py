"""作る音の一覧と、書き出しの設定。新しい曲やジングルはここに1行足す。

音源そのものは 曲 -18 LUFS、ジングル -16 LUFS にそろえてある。gain は再生するときに掛ける音量。
ゲーム側 (src/audio/audio.ts) は曲の音量つまみの初期値が 0.8 で、実際には 0.8^1.6 ≒ 0.70 倍になるため、
それを掛けたあとで 曲 ≒ -23 LUFS、ジングル ≒ -20 LUFS、効果音 = sfx/__init__.py の level で並ぶように決めた。
quality は LAME の VBR 品質（小さいほど高音質）。全体で 9.3 MB に収める。
out_sr=24000 は、書き出すときだけ標本化周波数を落とす印。11.5 kHz より上にほとんど音の無い曲なら、
44.1 kHz の quality 6 とほぼ同じ粗さのまま、3割ほど小さくなる（音域ごとの雑音を測って確かめた）。
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Track:
    name: str
    module: str  # fcaudio.songs の中のファイル名
    func: str = "build"
    gain: float = 0.74
    quality: float = 6.0
    out_sr: int | None = None


BGM = (
    Track("title", "title", gain=0.80, quality=5.9),
    Track("rome_walk", "rome_walk", gain=0.72, quality=6.1),
    # calm と tense は同時に鳴らして音量だけ入れ替えるので、必ず同じ gain にする
    Track("match_calm", "match", "calm", 0.70, 6.0),
    Track("match_tense", "match", "tense", 0.70, 6.1),
    Track("lifting", "lifting", gain=0.76, quality=6.1),
    Track("talk_warm", "talk_warm", gain=0.64, quality=5.7),
    # 広いローマ。城の前庭と門、屋上の一局、ねことの対局
    Track("castle", "castle", gain=0.72, quality=7.5, out_sr=24000),
    Track("terrace", "terrace", gain=0.74, quality=8.0, out_sr=24000),
    Track("cats", "cats", gain=0.68, quality=8.0, out_sr=24000),
    # さいごの一局。3つ同時に鳴らして、形勢で重ねる。重なると大きくなるので、1つずつは小さめ
    Track("finale_low", "finale", "low", 0.57, 9.2, 24000),
    Track("finale_mid", "finale", "mid", 0.51, 9.2, 24000),
    Track("finale_theme", "finale", "theme", 0.59, 9.2, 24000),
)

JINGLE_GAIN = {
    "win": 0.66,
    "lose": 0.60,
    "draw": 0.58,
    "lesson_clear": 0.60,
    "ticket": 0.60,
    "chapter": 0.60,
    "lift_win": 0.64,
    "lift_lose": 0.60,
    "paw": 0.60,
    "gate": 0.62,
    "duel": 0.60,
}
JINGLE_QUALITY = 5.3
# 石のうなりが続くジングルは、粗めにしても分からない
JINGLE_ENCODING = {"gate": {"quality": 7.0, "out_sr": 24000}, "duel": {"quality": 9.0, "out_sr": 24000}}
SFX_QUALITY = 4.4
