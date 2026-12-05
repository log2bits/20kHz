"""Load every scraped curve onto one common log-frequency grid.

Curves come on different grids per source (384, 480, 526, ... points), so to
compare and compress them together we resample each onto a shared 384-point log
axis from 20 Hz to 20 kHz. That axis is ~128 points per decade, far finer than
the ear resolves, so the resampling itself loses almost nothing (reported by
measure_resample_loss).

Outputs to the scratch dir:
  curves.npy   float32 [N, 384]  the resampled dB matrix
  rows.json    per-row metadata: source, model, channel, group (its directory)
"""

import os
import sys
import json
import numpy as np

ROOT = "out/curves"
GRID_N = 384
F_MIN = 20.0
F_MAX = 20000.0
GRID = np.exp(np.linspace(np.log(F_MIN), np.log(F_MAX), GRID_N))
LOG_GRID = np.log(GRID)


def read_curve(path):
    freqs = []
    vals = []
    with open(path) as fh:
        for line in fh:
            line = line.strip()
            if not line or line[0] in "*#":
                continue
            parts = line.replace(",", ".").split()
            if len(parts) < 2:
                continue
            try:
                f = float(parts[0])
                v = float(parts[1])
            except ValueError:
                continue
            if f > 0:
                freqs.append(f)
                vals.append(v)
    if len(freqs) < 2:
        return None
    return np.array(freqs), np.array(vals)


def resample(freqs, vals):
    # Interpolate in log-frequency; hold the edge value past each end.
    order = np.argsort(freqs)
    lf = np.log(freqs[order])
    v = vals[order]
    return np.interp(LOG_GRID, lf, v).astype(np.float32)


def main():
    scratch = sys.argv[1]
    paths = []
    for dirpath, _, files in os.walk(ROOT):
        for name in files:
            if name.endswith(".txt"):
                paths.append(os.path.join(dirpath, name))
    paths.sort()

    matrix = np.empty((len(paths), GRID_N), dtype=np.float32)
    rows = []
    kept = 0
    for path in paths:
        parsed = read_curve(path)
        if parsed is None:
            continue
        matrix[kept] = resample(*parsed)
        rel = os.path.relpath(path, ROOT)
        group = os.path.dirname(rel)
        channel = os.path.splitext(os.path.basename(path))[0]
        source = rel.split(os.sep, 1)[0]
        rows.append({"source": source, "group": group, "channel": channel})
        kept += 1
    matrix = matrix[:kept]

    np.save(os.path.join(scratch, "curves.npy"), matrix)
    with open(os.path.join(scratch, "rows.json"), "w") as fh:
        json.dump(rows, fh)
    print(f"loaded {kept} curves -> {matrix.shape}, {matrix.nbytes/1e6:.1f} MB float32")


if __name__ == "__main__":
    main()
