"""Turns the test tracks in source/ into what the player streams, in web/public/music:

- <id>.m4a, AAC at 256 kbps, what plays by default.
- <id>.flac, lossless. A file at 48 kHz or under is copied as it is, minus its cover. A
  high-res one is resampled to 48 kHz, keeping its bit depth, since the browser plays
  everything at the sound card's rate anyway, usually 48 kHz.
- <id>.jpg, the embedded cover, at most 600 pixels square, and <id>.thumb.jpg at 128, which
  is what lists and the player dock draw, at twice their size for sharp screens.
- tracks.json, which tracks there are, with their files and lengths.

Each source file is named by its track's id in web/src/lib/audio/tracks.ts, like september.flac.
Files that are already built are skipped, so adding a track only builds that one.

    .venv/bin/python -I build.py
"""

import json
import struct
import subprocess
import sys
from pathlib import Path

import imageio_ffmpeg

HERE = Path(__file__).resolve().parent
SOURCE = HERE / "source"
OUT = HERE.parent.parent / "web" / "public" / "music"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

LOSSY_BITRATE = "256k"
MOST_LOSSLESS_RATE = 48000
COVER_PIXELS = 600
THUMB_PIXELS = 128
COVER_QUALITY = "3"
STREAMINFO = 0


def stream_info(path: Path) -> tuple[int, int, float]:
    """The sample rate, bit depth and length in seconds, from the FLAC's STREAMINFO block."""
    with path.open("rb") as file:
        if file.read(4) != b"fLaC":
            raise ValueError(f"{path.name} isn't a FLAC file")
        header = file.read(4)
        if header[0] & 0x7F != STREAMINFO:
            raise ValueError(f"{path.name} doesn't start with STREAMINFO")
        block = file.read(int.from_bytes(header[1:4], "big"))
    packed = struct.unpack(">Q", block[10:18])[0]
    rate = packed >> 44
    bits = ((packed >> 36) & 0x1F) + 1
    samples = packed & 0xFFFFFFFFF
    return rate, bits, samples / rate


def ffmpeg(*arguments: str) -> None:
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", *arguments], check=True)


def build_lossy(source: Path, target: Path, rate: int) -> None:
    resample = [] if rate <= MOST_LOSSLESS_RATE else ["-ar", str(MOST_LOSSLESS_RATE)]
    ffmpeg("-i", str(source), "-map", "0:a", "-c:a", "aac", "-b:a", LOSSY_BITRATE, *resample, "-movflags", "+faststart", str(target))


def build_lossless(source: Path, target: Path, rate: int, bits: int) -> None:
    if rate <= MOST_LOSSLESS_RATE:
        ffmpeg("-i", str(source), "-map", "0:a", "-c:a", "copy", str(target))
        return
    # soxr is the best resampler ffmpeg has. 24 bits stay 24 bits, stored as 32 bit samples.
    depth = ["-sample_fmt", "s32", "-bits_per_raw_sample", "24"] if bits > 16 else ["-sample_fmt", "s16"]
    ffmpeg("-i", str(source), "-map", "0:a", "-af", f"aresample={MOST_LOSSLESS_RATE}:resampler=soxr:precision=28", *depth, "-c:a", "flac", "-compression_level", "8", str(target))


def build_cover(source: Path, target: Path, pixels: int) -> bool:
    fit = f"scale='min({pixels},iw)':'min({pixels},ih)':force_original_aspect_ratio=decrease"
    try:
        ffmpeg("-i", str(source), "-map", "0:v:0", "-vf", fit, "-frames:v", "1", "-q:v", COVER_QUALITY, str(target))
    except subprocess.CalledProcessError:
        return False
    return True


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    tracks = {}
    for source in sorted(SOURCE.glob("*.flac")):
        track_id = source.stem
        rate, bits, seconds = stream_info(source)
        files = {"lossy": OUT / f"{track_id}.m4a", "lossless": OUT / f"{track_id}.flac", "cover": OUT / f"{track_id}.jpg", "thumb": OUT / f"{track_id}.thumb.jpg"}
        if not files["lossy"].exists():
            build_lossy(source, files["lossy"], rate)
        if not files["lossless"].exists():
            build_lossless(source, files["lossless"], rate, bits)
        has_cover = files["cover"].exists() or build_cover(source, files["cover"], COVER_PIXELS)
        has_thumb = files["thumb"].exists() or build_cover(source, files["thumb"], THUMB_PIXELS)
        entry = {"seconds": round(seconds, 2), "lossy": files["lossy"].name, "lossless": files["lossless"].name}
        if has_cover:
            entry["cover"] = files["cover"].name
        if has_thumb:
            entry["thumb"] = files["thumb"].name
        tracks[track_id] = entry
        sizes = ", ".join(f"{kind} {path.stat().st_size / 1e6:.1f} MB" for kind, path in files.items() if path.exists())
        print(f"{track_id}: {rate} Hz {bits} bit, {int(seconds // 60)}:{int(seconds % 60):02d}, {sizes}")
    (OUT / "tracks.json").write_text(json.dumps(tracks, indent="\t", ensure_ascii=False) + "\n")
    print(f"listed {len(tracks)} tracks in {OUT / 'tracks.json'}", file=sys.stderr)


if __name__ == "__main__":
    main()
