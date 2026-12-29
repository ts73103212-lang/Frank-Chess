"""この物語の音楽の芯。

ポーンは8つのマスを歩いて、いちばん奥で別の駒になる。フランクは8つの街を旅する。
イタリア語の音名も Do Re Mi Fa Sol La Si Do の8つ。だから主題には「1小節に1段ずつ上がる8つの音」を隠してある。

  旅のはじまり（タイトル） … 8段すべてを登りきる
  ローマの散歩            … まだ Do と Re の2段だけ。3歩目へ行かず、ころころと転がり落ちて遊ぶ
  次の街からは RANKS を1段ずつ増やす（バーリは Mi まで、ナポリは Fa まで…）

どの段も「その音 → ちょっと下をのぞく → その音」という同じ足どり STEP で踏む。
"""

from __future__ import annotations

from .score import melody

SOLFEGE = ("Do", "Re", "Mi", "Fa", "Sol", "La", "Si", "Do")
RANKS = ("C", "D", "E", "F", "G", "A", "B", "C")

# ---- 主題 A（3拍子・8小節）: 1段登っては少し戻り、次はもう1段上へ
THEME_A = """
C5:1.5 B4:.5_ C5:1  | D5:2 G4:1        |
E5:1.5_ D5:.5_ E5:1 | F5:2 C5:1        |
G5:1.5_ F5:.5_ E5:1 | A5:1_ G5:.5_ F5:.5_ D5:1 |
B5:1.5_ A5:.5_ G5:1 | C6:3
"""
CHORDS_A = "C | G/B | Am | F | C/E | Dm7 | G7 | C"

# ---- 主題 B（3拍子・8小節）: 登った先からの、ゆるやかな下り坂
THEME_B = """
C5:1.5_ B4:.5_ A4:1 | G4:2 E4:1        |
A4:1.5_ G4:.5_ F4:1 | E4:2 C4:1        |
D4:1.5_ E4:.5_ F4:1 | E4:1.5_ D4:.5_ C4:1 |
A3:1.5_ B3:.5_ C4:1 | D4:2 G3:1
"""
CHORDS_B = "F | C/E | Dm7 | Am7 | Dm/F | C/E | F | Gsus4 G7:1"


def theme_a(at=0.0, vel=0.7, semis=0, last=None):
    """last を渡すと最後の小節を差し替える。"""
    text = THEME_A
    if last:
        head = text.strip().split("|")
        text = "|".join(head[:-1] + [last])
    return melody(text, at, vel, 3, semis)


def theme_b(at=0.0, vel=0.7, semis=0):
    return melody(THEME_B, at, vel, 3, semis)


def climb(at, unit=0.5, octave=5, vel=0.6, first=0, last=8, grow=0.0):
    """Do から Do までの8段を音階で駆け上がる。ジングルや装飾に使う。"""
    from .score import Note, midi

    out = []
    for i in range(first, last):
        o = octave + (1 if i == 7 else 0)
        out.append(Note(at + (i - first) * unit, unit, midi(f"{RANKS[i]}{o}"), min(1.0, vel + grow * (i - first))))
    return out


def city_hook(ranks: int, at=0.0, vel=0.7, semis=0):
    """4拍子の散歩曲用。登れる段までを STEP の足どりで1小節ずつ踏む。

    ローマは ranks=2。街が進むごとに1つずつ増やすと、同じ節が少しずつ先へ伸びる。
    """
    out = []
    names = ["C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6"]
    below = ["B4", "C5", "D5", "E5", "F5", "G5", "A5", "B5"]
    for i in range(ranks):
        out += melody(f"{names[i]}:1.5 {below[i]}:.5_ {names[i]}:1' r:1", at + 4 * i, vel, 4, semis)
    return out
