"""会話のうしろで鳴る、ギターひとりの曲。主題のかけらを、思い出すようにゆっくり弾く。"""

from __future__ import annotations

from .. import mallets, strings, winds
from ..arrange import pick, voicings
from ..core import secs
from ..mixer import Mix
from ..score import Changes, Note, Tempo, melody, perform
from . import Song

BAR = 4
BARS = 12
BPM = 72
CHORDS = "Cadd9 | Em7/B | Am7 | G6 | Fmaj7 | C/E | Dm7 | G7sus4 | Fmaj7 | Em7 | Dm7 G7 | Cadd9"


def build() -> Song:
    tempo = Tempo([(0, 71), (4, 73), (13, 72), (16, 69), (18, 73), (30, 72), (32, 69), (34, 73), (42, 71), (48, 67)], BAR * BARS)
    ch = Changes.parse(CHORDS, BAR)
    mix = Mix(tempo.samples, secs(2.6))
    N = mix.n
    # 上の声: Do ti Do / Re … と主題の足どりをたどっては、途中で話に戻る
    mel = melody(
        "C5:1.5 B4:.5 C5:2 | D5:1.5 B4:.5 G4:2 | r:1 E4:1 G4:1 C5:1 | B4:3 r:1 |"
        "A4:1.5 G4:.5 A4:2 | G4:1.5 E4:.5 C4:2 | r:1 D4:1 F4:1 A4:1 | G4:3 r:1 |"
        "C5:1.5 B4:.5 A4:2 | G4:1.5 A4:.5 B4:2 | A4:1 F4:1 D4:1 F4:1 | E4:4",
        0, 0.62, BAR,
    )  # fmt: skip
    for x in mel:
        x.extra = {"vib": 6.0} if x.dur >= 1.5 else {}
    under = pick(ch, lambda k, c: "B . 4 3 . 4 3 ." if k % 2 == 0 else "B 4 3 . 4 3 . .", vel=0.40, soft=0.3)
    parts = {"guitar_melody": mel, "guitar": under}
    mix.add("guitar_melody", strings.play("guitar", perform(mel, tempo, "w.me", 0.012, 0.06), N), -20.0, at=-0.06, send=-10)
    mix.add("guitar", strings.play("guitar", perform(under, tempo, "w.gt", 0.010, 0.10), N), -25.0, at=-0.14, send=-11, bands=[("pk", 250, -1.5, 1.0)])
    vb = melody("r:4 | r:2.5 B4:1.5 | r:4 | r:2 D5:.5 G5:1.5 | r:4 | r:2.5 E5:1.5 | r:4 | r:2 D5:.5 C5:1.5 | r:4 | r:2.5 E5:1.5 | r:4 | r:1.5 G4:.5 D5:.5 E5:1.5", 0, 0.46, BAR)
    parts["vibes"] = vb
    mix.add("vibes", mallets.play("vibes", perform(vb, tempo, "w.vb", 0.012, 0.06), N, center=74), -28.5, at=0.26, send=-7)
    pad = []
    for (t0, d, _), vv in zip(ch.items, voicings(ch, 55, 69, 3)):
        pad += [Note(t0, d, p, 0.34) for p in vv]
    parts["pad"] = pad
    x = winds.ensemble(perform(pad, tempo, "w.pad", 0.01, 0.04), N, "w.pad", attack=0.8, release=0.9, bright=-3.0)
    mix.add("pad", x, -34.0, send=-8)
    return Song("talk_warm", "C", BPM, tempo, mix, ch, parts, bus_bands=(("hp", 40, 0.7), ("pk", 300, -1.0, 0.8), ("pk", 2600, 2.0, 0.6), ("hs", 2900, 3.0, 0.6)), room_gain=3.0)
