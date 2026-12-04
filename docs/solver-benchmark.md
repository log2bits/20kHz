# Solver benchmark

Output of `RAYON_NUM_THREADS=1 cargo run --release --bin eq-bench` on 2026-12-03. "Cost vs old" compares with the 128-multistart solver this one replaced, saved in `fixtures/bench_reference.json`. The EQ difference is the SD and max of the summed EQ difference over 50 Hz to 10 kHz, after removing the level difference. "Within 1% at" is when a progress report first came within 1% of the final cost.

| case | within 1% at ms | total ms | cost vs old | outside after | EQ diff SD | EQ diff max |
|---|---|---|---|---|---|---|
| Logitech, bounds, G Hub | 10 | 70 | 1.000 | 0.0% | 0.01 dB | 0.03 dB |
| Ear (3), IEM bounds, Nothing X | 13 | 47 | 1.020 | 0.3% | 0.17 dB | 0.38 dB |
| Ear (3) L only, Nothing X | 5 | 40 | 1.005 | 0.3% | 0.14 dB | 0.25 dB |
| Logitech to FT1, G Hub | 40 | 80 | 1.001 | 0.0% | 0.31 dB | 1.08 dB |
| Logitech, bounds, APO shelves | 94 | 134 | 1.008 | 0.0% | 0.17 dB | 0.49 dB |
| Synthetic V, bounds, G Hub | 120 | 167 | 1.303 | 0.0% | 0.27 dB | 0.64 dB |
| FT1, bounds, APO (preamp) | 8 | 72 | 1.009 | 0.0% | 0.10 dB | 0.23 dB |
| Logitech, keep shape, G Hub | 14 | 190 | 1.005 | 0.0% | 0.04 dB | 0.09 dB |
| Logitech, zero mean, fit to 10k | 155 | 160 | 1.002 | 0.0% | 0.06 dB | 0.23 dB |

median 80 ms (worst 190), within 1% at 14 ms (worst 155), cost vs old: median 1.005, worst 1.303

On 16 threads:

```
median 41 ms (worst 102), within 1% at 13 ms (worst 96), cost vs old: median 1.005, worst 1.303
```
