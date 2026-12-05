"""Benchmark compression schemes for the resampled FR curve matrix.

Reports, per scheme: total bytes, bytes per curve, ratio vs the float32 matrix,
and reconstruction error in dB (mean / p99 / max absolute) measured on the
384-point grid. Run stages by name as argv, e.g. `bench.py <scratch> baselines`.
"""

import os
import sys
import gzip
import subprocess
import numpy as np

GRID_N = 384


def zstd_size(data, level=19):
    p = subprocess.run(["zstd", f"-{level}", "--long=27", "-q", "-c"],
                       input=data, stdout=subprocess.PIPE)
    return len(p.stdout)


def xz_size(data, level=9):
    p = subprocess.run(["xz", f"-{level}e", "-T0", "-q", "-c"],
                       input=data, stdout=subprocess.PIPE)
    return len(p.stdout)


def gzip_size(data):
    return len(gzip.compress(data, 9))


def errors(original, recon):
    d = np.abs(original - recon)
    return d.mean(), np.percentile(d, 99), d.max()


def fmt(name, nbytes, n_curves, float_bytes, err):
    ratio = float_bytes / nbytes
    line = (f"{name:<34} {nbytes/1e6:8.2f} MB  {nbytes/n_curves:7.1f} B/curve"
            f"  {ratio:6.1f}x")
    if err is not None:
        line += f"   mean {err[0]:.4f}  p99 {err[1]:.3f}  max {err[2]:.3f} dB"
    print(line)


def quantize_per_row(M, bits):
    """Per-curve linear quantization to signed ints of `bits` bits."""
    lo = M.min(axis=1, keepdims=True)
    hi = M.max(axis=1, keepdims=True)
    span = np.maximum(hi - lo, 1e-6)
    levels = (1 << bits) - 1
    q = np.round((M - lo) / span * levels).astype(np.int32)
    recon = q / levels * span + lo
    return q, recon, lo.astype(np.float32), span.astype(np.float32)


def main():
    scratch = sys.argv[1]
    stage = sys.argv[2] if len(sys.argv) > 2 else "baselines"
    M = np.load(os.path.join(scratch, "curves.npy"))
    n = M.shape[0]
    float_bytes = M.nbytes
    raw_text_bytes = 1.2e9  # the on-disk out/curves size, for context
    print(f"matrix {M.shape}  float32 {float_bytes/1e6:.1f} MB  "
          f"(on-disk text ~{raw_text_bytes/1e9:.1f} GB)\n")

    if stage == "baselines":
        print("=== baselines (float32 grid as ground truth) ===")
        fmt("float32 raw", float_bytes, n, float_bytes, (0, 0, 0))
        fmt("float32 + gzip", gzip_size(M.tobytes()), n, float_bytes, (0, 0, 0))
        fmt("float32 + zstd-19", zstd_size(M.tobytes()), n, float_bytes, (0, 0, 0))
        fmt("float16 + zstd-19", zstd_size(M.astype(np.float16).tobytes()),
            n, float_bytes, errors(M, M.astype(np.float16).astype(np.float32)))

        for bits, dt in [(16, np.int16), (8, np.int8)]:
            q, recon, lo, span = quantize_per_row(M, bits)
            blob = q.astype(dt).tobytes() + lo.tobytes() + span.tobytes()
            fmt(f"int{bits}/row raw", len(blob), n, float_bytes, errors(M, recon))
            fmt(f"int{bits}/row + zstd-19", zstd_size(blob), n, float_bytes, errors(M, recon))
            # Delta along frequency then zstd (curves are smooth).
            dq = np.diff(q.astype(np.int32), axis=1, prepend=0).astype(dt)
            dblob = dq.tobytes() + lo.tobytes() + span.tobytes()
            fmt(f"int{bits}/row delta-f + zstd", zstd_size(dblob), n, float_bytes, errors(M, recon))


if __name__ == "__main__":
    main()
