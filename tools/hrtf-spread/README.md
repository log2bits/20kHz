# HRTF spread

How much real ears differ, from 1042 ears in 8 public HRTF databases. The `sd` column is the
listener SD for over-ear EQ tolerance, and the Headphones workspace lists the ears.

```bash
cd tools/hrtf-spread && python -m venv .venv && .venv/bin/pip install -r requirements.txt
./download.sh
.venv/bin/python -I spread.py --plot /tmp/spread.png
.venv/bin/python -I catalog.py
.venv/bin/python -I shifts.py
```

- `download.sh` pulls every measured human SOFA file from ARI, HUTUBS, CIPIC, RIEC, Aachen,
  LISTEN, BiLi and Crossmod on sofacoustics.org into `data/`. That's 521 people and 4.2 GB.
- `spread.py` turns each ear into a diffuse-field response. It power-averages every direction
  from -30 to 80 degrees elevation, the band all 8 databases cover, in equal-area bins so uneven
  grids still count like a sphere. Then it smooths to 1/6 octave and levels each curve to its
  500 Hz to 1 kHz mean. It writes the 5th to 95th percentiles and the listener SD to
  `crates/eq-core/assets/tolerance/hrtf_spread.csv` and every ear to `data/curves.csv`. It takes
  about 40 seconds.
- `catalog.py` writes the ears from the six databases whose licenses allow it into
  `web/public/catalog/`. The app draws each against the median ear and works out the 10th to
  90th band itself. Aachen is CC BY-NC-SA and RIEC is for non-profit academic use only, so they
  count toward the spread but don't ship as curves.
- `shifts.py` finds, in one-octave bands, how far each ear moves features up or down from its
  database's median, and writes the spread of those shifts to
  `crates/eq-core/assets/tolerance/ear_shifts.csv`. It's about 0.04 octaves at 500 Hz, 0.13 at
  2 kHz, 0.19 at 8 kHz and 0.36 at 16 kHz, where a few ears hit the 0.5 octave search limit. A
  shift explains 40 to 75% of how ears differ from 1 to 16 kHz. The EQ fits the measurement
  averaged over these shifts, so a sharp peak gets fixed the way most people hear it.

## Where LTT Labs' plot comes from

I started this to figure out the spaghetti plot in LTT Labs' "We Promise These Lines Mean
Something" article. I couldn't read the article, since Cloudflare blocks scripts. But this
rebuilds the plot closely. The peak is +5 to +12 dB around 3 to 5 kHz, and the curves fan out to
about +/-8 dB past 7 kHz. ARI's HRIRs are only 256 taps long and band-passed, so they fall off
under 400 Hz. That's probably why LTT's curves start around 630 Hz.

## What the spread looks like

The listener SD, from the 10th to 90th percentiles over 2.563, which is how far apart they sit
in SDs for a normal distribution. Pooled counts every ear together. Within database takes each
database's own median off first, and that's the `sd` column.

| Hz | 700 | 1k | 2k | 3k | 4k | 5k | 7k | 10k | 13k | 16k |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| pooled, dB | 0.15 | 0.48 | 0.80 | 1.70 | 1.83 | 1.89 | 2.51 | 3.51 | 3.33 | 3.52 |
| within database, dB | 0.06 | 0.23 | 0.69 | 1.36 | 1.45 | 1.22 | 1.93 | 2.86 | 2.99 | 2.89 |

The databases' medians differ by up to 4 dB at the 4 to 5 kHz peak (BiLi +11, RIEC +7). That's
mostly how each lab measured, not how people differ, so the within-database SD is the one to use.

The plan is a per-frequency tolerance of sqrt(estimate_sd^2 + listener_sd^2 + floor^2) for
over-ears, sent to the solver as `Tolerance::PerFrequency`. Independent spreads add as
variances. The floor keeps the bass, where both spreads are near 0, from getting huge weights.

These are blocked-canal responses, so they show how heads and pinnas differ but not ear canals
or eardrums. That makes them a fair guide for over-ears and a loose one for IEMs, which go past
the pinna, so IEMs leave the listener SD out. They also don't show seal or how a headphone sits on different pinnas, so the bass
gets no extra room from this.
