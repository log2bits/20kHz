# Compressing the FR curve dataset

I scraped 40,813 headphone/IEM measurements (72,740 curve files once you count L
and R separately). On disk that's ~1.2 GB of `freq<TAB>dB` text. This is a
writeup of the schemes I tried to pack it down, how they did, and what I'd ship.

## Setup

Every source uses its own frequency grid (384, 480, 526, 688 points), so first I
resample every curve onto one shared 384-point log grid from 20 Hz to 20 kHz.
That's ~128 points per decade, far finer than the ear resolves, and it's the
same grid peqDB uses. As a raw float32 matrix that's 72,740 x 384 = 111.7 MB,
which is the baseline I measure compression ratios against (ratios vs the 1.2 GB
text are ~11x higher again).

Error is the absolute difference in dB between a curve and its reconstruction, on
that 384-point grid. I report mean, p99, and max over all curves and points.
Human level JND is roughly 0.5-1 dB broadband, so anything under ~0.2 dB is
effectively lossless to the ear.

The benchmark harness is Rust (`src/main.rs`); the one-off curve loader and the
catalog analysis are Python (`load_data.py`). The original `out/` is never
modified, and there's a `out-original-backup.tar.zst` snapshot.

## Results

| scheme | size | B/curve | ratio vs f32 | mean | p99 | max dB |
|---|---|---|---|---|---|---|
| float32 raw | 111.7 MB | 1536 | 1.0x | 0 | 0 | 0 |
| float32 + zstd | 89.2 MB | 1226 | 1.3x | 0 | 0 | 0 |
| int16/row + freq-delta + zstd | 36.3 MB | 499 | 3.1x | 0.0001 | 0.000 | 0.001 |
| int8/row + freq-delta + zstd | 7.3 MB | 100 | 15.4x | 0.030 | 0.094 | 0.204 |
| **global step 0.1 + freq-delta + xz** | **6.79 MB** | **93** | **16.5x** | 0.025 | 0.050 | 0.050 |
| **global step 0.2 + freq-delta + xz** | **5.29 MB** | **73** | **21.1x** | 0.050 | 0.100 | 0.100 |
| global step 0.3 + freq-delta + xz | 4.54 MB | 62 | 24.6x | 0.075 | 0.148 | 0.150 |
| global step 0.5 + freq-delta + xz | 3.72 MB | 51 | 30.0x | 0.125 | 0.247 | 0.250 |
| PCA k=16 (global basis, no residual) | 0.90 MB | 12 | 124x | 0.507 | 2.94 | 75 |
| PCA k=16 + global-step residual | 5.6 MB | 84 | 18x | 0.050 | 0.099 | 0.100 |
| reduced grid 128 + step 0.2 | 3.4 MB | 47 | 33x | 0.090 | 0.879 | 83 |
| reorder-by-shape + vertical delta + zstd | 7.8 MB | 107 | 14x | 0.100 | 0.100 | 0.100 |
| static rANS, order-0, step 0.1 | 11.9 MB | 164 | 9.4x | 0.025 | 0.050 | 0.050 |

## What won

**A global fixed dB step, delta along frequency, then a general entropy coder
(xz or zstd).** No per-curve parameters, uniform bounded error, and the decoder
is a cumulative sum. It's the simplest scheme and nothing beat it.

The trick that makes it work: on a 384-point grid, adjacent points differ by
less than the quantization step most of the time, so the frequency-delta stream
is ~90% zeros. The entropy coder crushes that.

Operating points (pick by ear budget):

- step 0.1: 93 B/curve (6.8 MB), max error 0.05 dB. Effectively lossless.
- step 0.2: 73 B/curve (5.3 MB), max error 0.10 dB. My recommendation, transparent.
- step 0.3: 62 B/curve (4.5 MB), max error 0.15 dB.
- step 0.5: 51 B/curve (3.7 MB), max error 0.25 dB, still under broadband JND.

## What didn't work, and why

- **PCA / learned basis.** Tiny (12 B/curve at k=16) but the max error is
  catastrophic (75 dB). A few curves are genuine outliers (deep driver nulls, and
  one curve that spans 104 dB, probably raw SPL or a scrape artifact) that a
  shared basis can't represent. Adding a quantized residual fixes the error but
  then it's no smaller than the plain scheme, because the wiggly PCA basis makes
  the residual *less* smooth, so its deltas compress worse.
- **L/R delta.** 78% of curves are stereo pairs differing by ~0.6 dB, so encoding
  R as R-L looked promising. It came out worse (114 B/curve), because a
  per-sample varint has a 1-byte floor even for a near-zero residual, and
  splitting into two streams lost the entropy sharing. zstd already dedups the
  near-identical R against L inside its match window.
- **Reducing the grid** below 384 points shrinks things (47 B/curve at 128
  points) but smears sharp nulls into 60-90 dB max errors. Fine on average, not
  safe.
- **A custom rANS coder.** I built a static order-0 rANS (it round-trips). It
  lands exactly at the order-0 entropy floor (164 B/curve), which is *worse* than
  zstd. Measuring the entropy floor at higher orders explains it: zstd and xz
  already sit at about the order-2 conditional entropy of the delta stream
  (step 0.1: order-2 floor 96 B ≈ zstd 96, xz 93). So the off-the-shelf coders
  are already near-optimal for this representation; a custom coder would only pay
  off with expensive high-order context modeling, not worth it in WASM.
- **Reorder-by-shape + vertical delta.** Sorting similar curves adjacent and
  predicting each from the previous (to exploit the many near-duplicate
  measurements of the same model) also lost to plain zstd, for the same reason:
  the match window already finds those duplicates wherever they are.

The theme: zstd/xz with a big window is already exploiting the cross-curve
redundancy and the delta structure. The win is in the representation (fixed-step
freq-delta), not in a fancier coder.

## The catalog (metadata)

Separate from the curves, the manifest of all 40,813 entries (source, measurer,
rig + confidence, model, brand, source link, channels) is 20.85 MB of JSON.

- zstd alone: 1.00 MB
- columnar + LUT (dictionary-encode the low-cardinality fields: 6 rigs, 122
  sources, 137 measurers, etc. to small integer ids) + zstd: **0.61 MB**

`url` (0.29 MB) and `model` (0.20 MB) dominate what's left; `url` is templated
from source+folder+model, so storing the template would cut most of it, landing
near 0.4 MB.

## Bottom line

A full packed dataset is roughly:

- curves: 5.3 MB (step 0.2, transparent) down to 3.7 MB (step 0.5)
- catalog: ~0.6 MB

So the whole thing is **~4.3-6 MB**, from 1.2 GB of text, in a handful of files,
decodable in the browser with a cumulative-sum loop. That's what I'd commit and
what the app would load.
