"""MP3 と manifest.json への書き出し。"""

from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path

import numpy as np

from .core import SR

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "public" / "assets" / "audio"
CITY = os.environ.get("FC_CITY", "")  # 街の分だけを作るとき。目録は <街>.json、音は <街>/ の下
LIST = OUT / f"{CITY or 'manifest'}.json"
SUB = f"{CITY}/" if CITY else ""


def _ffmpeg(args, data=None):
    p = subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", *args], input=data, capture_output=True)
    if p.returncode:
        raise RuntimeError(p.stderr.decode(errors="replace"))
    return p.stdout


def encode(x: np.ndarray, path: Path, quality: float | None = None, kbps: int | None = None, out_sr: int | None = None) -> int:
    """float の波形を MP3 にする。quality なら VBR、kbps なら平均ビットレート指定。バイト数を返す。

    out_sr を渡すと、その標本化周波数に落としてから圧縮する。24000 なら 11.5 kHz から上は消えるが、
    そこに音がほとんど無い曲や環境音では、ほぼ同じ粗さのまま3割ほど小さくなる。

    先頭の Xing/LAME ヘッダーは残す。ブラウザはこれを読んで、MP3 特有の頭の無音（約25ミリ秒）を取り除く。
    """
    x = np.asarray(x)
    if np.abs(x).max() >= 1.0:
        raise ValueError(f"{path.name}: 音が割れています")
    ch = 1 if x.ndim == 1 else 2
    rate = ["-abr", "1", "-b:a", f"{kbps}k"] if kbps else ["-q:a", f"{quality:g}"]
    path.parent.mkdir(parents=True, exist_ok=True)
    _ffmpeg(
        ["-y", "-f", "f32le", "-ar", str(SR), "-ac", str(ch), "-i", "-", "-c:a", "libmp3lame", *rate]
        + (["-ar", str(out_sr)] if out_sr else [])
        + ["-joint_stereo", "1", "-compression_level", "0", "-map_metadata", "-1", "-fflags", "+bitexact"]
        + ["-id3v2_version", "0", "-write_id3v1", "0", "-write_xing", "1", str(path)],
        x.astype("<f4").tobytes(),
    )
    return path.stat().st_size


def decode(path: Path) -> np.ndarray:
    """MP3 を float に戻す。モノラルは1次元、ステレオは2次元。"""
    ch = int(
        subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", str(path)],
            capture_output=True, text=True, check=True,
        ).stdout.strip()
    )  # fmt: skip
    y = np.frombuffer(_ffmpeg(["-i", str(path), "-f", "f32le", "-ar", str(SR), "-"]), "<f4").astype(float)
    return y if ch == 1 else y.reshape(-1, ch)


def load_manifest() -> dict:
    p = LIST
    if p.exists():
        return json.loads(p.read_text("utf-8"))
    return {"bgm": {}, "jingle": {}, "sfx": {}}


def save_manifest(m: dict) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    LIST.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
