"""街だけの曲と効果音。1つの街に1ファイル（<街>.py）。`build.py --city <街>` で、その街の分だけを作る。

ファイルには、次の2つを書く。どちらも無くてよい。
- 曲: `BGM = (Track("bari_walk", "bari", "walk", gain=0.72, quality=7.5, out_sr=24000),)` と、`Song` を返す関数 `walk`
  （書き方は ../songs/rome_walk.py と README の「次の街の曲を足す」。Track は `from ..catalog import Track`、Song は `from ..songs import Song`）
- 効果音: `from ..sfx import sfx` の `@sfx("bari_wave", 大きさ, …)` を付けた関数。名前は街の id で始める
"""

from __future__ import annotations

import importlib
import os

from .. import catalog, jingles, sfx

CITY = os.environ.get("FC_CITY", "")


def pick():
    """(曲, ジングル, 効果音)。FC_CITY があるときは、その街の分だけ"""
    base = dict(sfx.load_all())
    if not CITY:
        return catalog.BGM, jingles.ALL, base
    m = importlib.import_module(f"{__name__}.{CITY}")
    return getattr(m, "BGM", ()), {}, {k: v for k, v in sfx.ALL.items() if k not in base}
