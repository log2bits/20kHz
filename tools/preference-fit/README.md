# Preference fit

20kHz's own preference targets and bounds, fit to published listener ratings instead of traced
from someone else's figure.

```bash
cd tools/preference-fit && python -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python build.py
```

It writes the bounds for over-ears and in-ears to `fixtures/data/20khz_*bound_*.txt`, on a 5128
with the database's DF off and 0 dB at 1 kHz, where `crates/eq-db-pack/targets.json` lists them
as the app's preference bounds. The (Headphones.com) bounds stay listed after them, to look at.
It also writes `out/`: each target, the weight a miss gets at each frequency, and `compare.png`,
which draws them over the Headphones.com bounds. After a change, repack the database and run
`web/scripts/score-cutoffs.mjs` so the percentiles follow.

## What it's fit to

The papers and the numbers taken from them are in `docs/preference-research`.

- **SenseLab and the University of Aizu, 2023.** 56 untrained listeners in Denmark and Japan
  rated 32 curves on a B&K 5128, 16,128 ratings in all (Zenodo record 8388242). The curves are
  8 closed headphones, 2 changes to each of them, and 8 published targets.
- **Harman, 2018.** 130 listeners rated 30 over-ears through a replicator headphone, measured on a
  GRAS 45CA. The ratings and each headphone's error against Harman's target were read off the
  paper's figures. Reading them back through Harman's own model gives the paper's r of 0.861.
- **Olive, 2025.** 36 listeners from Harman's car audio panel, 29 of them experienced, each set a bass shelf, a treble shelf and a 3 kHz
  peak on an IEM EQ'd to the 5128's over-ear DF.

Every rated curve becomes its error against Harman's 2018 over-ear target on a 5128, as Olive and
Clark moved it there in 2025, with the database's DF off. Harman's errors were measured on their
own rig against their own target, so they carry over as they are. SenseLab's curves were measured
on a 5128, so they go in as measured. SenseLab also made their own 5128 version of Harman's
target, but it sits 2.3 dB under Olive and Clark's at 2 kHz, and Olive and Clark's is the one
Harman published.

## The model

A curve's predicted rating is its session's best minus a scale times its distance from an ideal.
The distance is the average miss at each frequency, with a weight per frequency and the volume
that fits best, and each miss costs ln(1 + (miss / 2 dB)^2 / 2), like the app's score does. The
ideal and the weights are smooth curves fit to the ratings, both studies at once. The ideal is
pulled toward Harman's, and held there above 10 kHz, where the weights fall near zero and the
ratings can't place it. That's Harman's model with two things fit instead of fixed: where each
frequency's ideal sits, and how much a miss there costs.

The fit puts 31 Hz about 6 dB under Harman. That comes from Harman's ratings: their paper says
the best-rated group falls off below 50 Hz, and the ones I could match to products are mostly
open-backs, which roll off there whatever their listeners wanted. Holding the ideal at Harman's
there bent the mids by up to 2.2 dB and cut held-out r from 0.81 and 0.87 to 0.75 and 0.81, so
the model keeps it, but the bounds and target don't lean on it (see below).

## The target and bounds

The studies don't agree everywhere. Fit alone, SenseLab's listeners want 2.5 to 3.5 dB less than
Harman at 2 to 3 kHz, and Harman's want about Harman's level. So the bounds hold the middle 80% of
Olive's 36 listeners' preferred curves either side of wherever the joint fit and each study alone
put the ideal, reaching up to Harman's level below 50 Hz too. They're widened wherever a
one-octave miss would cost the model less than 3 rating points. Olive's is the only study with
every listener's settings, so the over-ear bounds borrow its spread.

The over-ear target is the middle of those bounds, since the app scores against the middle and
EQs to it. Everything is on Olive and Clark's 5128 version of Harman's target, smoothed to 1/2
octave like theirs.

Each study alone has only 30 to 42 rated curves, too few to score with. An earlier version made
misses between the two studies' ideals free. With a clean start in every held-out fold it
predicted Harman's ratings at r = 0.42, so the studies' gap only sets the bounds now.

The IEM target is Olive's 2025 average listener: the over-ear 5128 DF plus their mean shelves,
with the database's 5128 IEM DF off, since that's the DF the database takes off 5128 IEMs. It's
smoothed to 1/2 octave, since the two DFs' gap zigzags by 2 dB past 8 kHz. Its bounds are the
same listener spread around it.

## Checking it

`compare.py` ranks every product in the database by today's score and by the new model and lists
who moves most. It also matches Harman's anonymous codes to the database's products by curve
(HP13 is the Sony MDR-7506), and checks how well each score, run on the database's own
measurements, ranks the ones Harman's listeners rated. It needs each
product's curve from the app first:

```bash
node dump-averages.mjs   # with the dev server up
.venv/bin/python compare.py
```

## Where it stands

`held_out.py` predicts each rated product's rating from a fit without it, starting every fit from
the same neutral point. Starting from a fit that had seen the held-out curve made an earlier
version look far better than it was.

| Score | Harman r | SenseLab r |
| --- | --- | --- |
| Today's score, today's bounds | 0.75 | 0.74 |
| Harman's model (fit on Harman's data) | 0.83 | 0.66 |
| New model | 0.81 | 0.87 |
| Today's score, new bounds built without the curve | 0.80 | 0.85 |

The settings (how hard the ideal is pulled, and so on) were picked looking at these numbers, but
every setting tried for one joint fit landed between 0.81 and 0.88.

On the database's own measurements of the 19 products matched to Harman's codes, no score is
clearly better. Ranked against Harman's ratings, today's score gets 0.61 with today's bounds and
0.59 with the new ones, and Harman's model 0.56. With 19 products each is good to about 0.2 either
way. The same headphone on Harman's rig and on a 5128 differs by 1 dB in the mids, 2.1 dB at
5 kHz and 3.2 dB at 8 kHz, about as much as the studies' listeners disagree.

In-ears are checked against Olive's 2017 in-ear test, 29 in-ears rated by 71 listeners on a 711
coupler, digitized from the paper. Read back through Olive's own in-ear model, the digitized
curves give r 0.905 against the paper's 0.91. Only the bounds' widths carry over, since the
errors are against Harman's 2017 in-ear target:

| In-ears, Olive 2017, each against its own test | r |
| --- | --- |
| Today's score, Headphones.com widths | 0.80 |
| Today's score, 20kHz widths | 0.85 |
| Olive's in-ear model (fit on this data) | 0.87 |
| New model, fit only on over-ears | 0.84 |

So the in-ear bounds borrowing the over-ear weights holds up. Fit on the in-ear ratings alone,
29 in-ears were too few, and held out it got 0.68. Its weights came out close to the over-ear
ones anyway, highest from 3 to 5 kHz.

## What didn't help

All held out on the over-ear studies, against 0.81 and 0.87:

- Ridge regression on the band errors: 0.44 and -0.17. With their squares too: 0.75 and 0.78.
- A squared cost, like Harman's model: 0.77 and 0.80.
- Peaks costing more than dips, fit in each fold: 0.78 and 0.89. Each study alone fit it at about 1.
- A penalty on the miss's tilt, or on its slope from band to band: 0.62 to 0.82 for SenseLab.
- Moore and Tan's 2004 naturalness model, against an ideal fit without the curve: 0.74 and 0.81.
