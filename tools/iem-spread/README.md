# IEM spread

How much people's ears change what an in-ear sounds like, from the Hearpiece database. The EQ
averages in-ear curves over how far ears move their peaks and dips, and the In-ear workspace lists
each ear.

```bash
cd tools/iem-spread && python -m venv .venv && .venv/bin/pip install -r requirements.txt
./download.sh
.venv/bin/python -I curves.py
.venv/bin/python -I shifts.py
.venv/bin/python -I catalog.py
```

- `download.sh` pulls the driver responses and their notes from the Hearpiece database on Zenodo
  (record 4280526, version 3.0) into `data/`. That's about 69 MB. F. Denk and B. Kollmeier,
  University of Oldenburg, published it under CC BY-SA 4.0, so everything made from it here is
  shared under the same license.
- The Hearpiece is an in-ear earpiece. They measured its inner driver with a probe microphone at
  the eardrum of 25 people and a KEMAR, and took it out and put it back in 5 times per ear.
- `curves.py` turns each ear and insertion into a curve, smoothed to 1/12 octave and leveled to
  its 500 Hz to 1 kHz mean. It drops the 3 measurements `Known_Data_issues.pdf` flags and the ones
  with a telephone held to the ear. That leaves 247 curves from 50 ears.
- `shifts.py` finds, in one-octave bands, how far each curve moves features up or down from the
  median, with the band's level left free, and writes the spread to
  `crates/eq-core/assets/tolerance/iem_ear_shifts.csv`. It's 0.07 octaves at 2 kHz, 0.03 at
  4 kHz, where the driver's own peak sits and doesn't move, then 0.13 at 8 kHz and 0.19 at
  16 kHz. About two thirds of that variance is the person and one third is the insertion. A shift explains
  23 to 51% of how curves differ, less than for over-ears, since a different seal also changes
  the level. Below 2 kHz the median has nothing sharp to line up, so the bands start there.
- `catalog.py` writes each ear, averaged over its insertions, into
  `web/public/catalog/ears/canals.json`. It runs 100 Hz to 16 kHz, since past 16 kHz the probe
  tube's distance from the eardrum matters more than the ear. The app draws each ear against the
  median ear, so the Hearpiece's own sound drops out, and its + adds the 10th to 90th percentile
  band.

## How sure this is

It's one earpiece with one kind of dome, in 25 people. The shifts land where the physics says
they should. The canal between the tip and the eardrum is a closed tube with a resonance at
c / 2L, and 1.5 mm more or less than 12 mm of canal moves it about 0.18 octaves. But a different
in-ear that sits shallower or deeper will move things somewhat differently.
