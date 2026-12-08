# Headphone fit spread

How much people's ears move an over-ear headphone's peaks and dips, from three headphones
measured on 648 people's ears. The EQ averages over-ear curves over these shifts, and the
Headphones and Raw modes list every ear as Human Headphone Fits.

```bash
cd tools/hptf-spread && python -m venv .venv && .venv/bin/pip install -r requirements.txt
./download.sh
.venv/bin/python -I curves.py
.venv/bin/python -I shifts.py
.venv/bin/python -I catalog.py
```

- `download.sh` pulls about 330 MB into `data/`:
  - SONICOM HpEQ from the SONICOM Ecosystem: a Sennheiser HD 650 on 364 people, 5 fits each.
    Its SOFA files say CC BY-SA 4.0, though the Ecosystem page says all rights reserved and the
    SONICOM paper says MIT.
  - ARI Headphones from the SONICOM Ecosystem: an open over-ear, usually the HD 580, on 188
    people, 5 or 10 fits. CC BY-SA 3.0. A few people also wore other headphones, one or two per
    model, which is too few to compare, so curves.py skips them.
  - HUTUBS's HpIRs.zip from TU Berlin: an HD 650 on 64 people and an HD 800S on 96, 10 fits each.
    The HD 800S came in two batches of people, each with its own unit. CC BY 4.0.

  Every one has a microphone in the blocked ear canal, and the headphones came off and went back
  on between fits.
- `curves.py` turns each person, ear and fit into a curve, smoothed to 1/12 octave and leveled to
  its 500 Hz to 1 kHz mean. That's 9,470 curves.
- `shifts.py` finds, in one-octave bands, the shift that best lines each curve up with the median
  of its headphone unit, with the band's level left free so a looser fit doesn't count as a
  shift. It writes the spread of those shifts to `crates/eq-core/assets/tolerance/ear_shifts.csv`:

  | Band | Shift SD | Explains | HRTF diffuse fields said |
  | --- | --- | --- | --- |
  | 2 kHz | 0.15 oct | 37% | 0.13 oct |
  | 2.8 kHz | 0.11 oct | 41% | 0.14 oct |
  | 4 kHz | 0.08 oct | 43% | 0.12 oct |
  | 5.6 kHz | 0.12 oct | 43% | 0.17 oct |
  | 8 kHz | 0.17 oct | 37% | 0.19 oct |
  | 11.3 kHz | 0.18 oct | 29% | 0.25 oct |

  The fits themselves move features 0.02 to 0.05 octaves, a quarter or less of what the ears do.
  Below 2 kHz the curves are smooth, so a shift lines up noise. It explained 5% at 500 Hz, so the
  table says no shift at 1 kHz and eases up to the 2 kHz band. Past 16 kHz ARI's sweep ends and
  SONICOM's response falls off a cliff that doesn't move, so the last band stops at 16 kHz.
- `catalog.py` writes each ear, averaged over its fits and taken against its unit's median, into
  `web/public/catalog/ears/fits.json` on a 1/24 octave grid from 100 Hz to 16 kHz. That's 1,424
  ears in 1.2 MB.

## How sure this is

The three datasets don't agree band by band. At 4 kHz SONICOM's shifts spread 0.29 octaves and
ARI's 0.04, since SONICOM's HD 650 has few sharp features there to line up, and its mic seems to
sit differently from HUTUBS's. Pooling them and taking the SD from the middle half keeps any one
dataset's odd bands from taking over. All three headphones are open-backs that seal easily, so
closed-backs and on-ears probably vary more. It's still a better guess than the diffuse fields,
which describe speakers far away rather than a headphone on the ear.
