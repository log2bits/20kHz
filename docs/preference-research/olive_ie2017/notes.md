# Olive, Welti and Khonsaripour 2017, in-ear model, digitized

Per-item data from AES Convention Papers 9840 (Part 1, listening tests and measurements) and 9878 (Part 2, the model). Same job as `../olive_ae/` did for the 2018 over-ear paper, and the scripts follow it.

## What was rated

Five tests of 8 items each, 40 ratings in all:

- HP1 to HP29, each in one test. Part 1 says 30 models and Appendix 1 lists 30, but the figures only ever show HP1 to HP29. Nothing in the paper says which code is which model.
- Target2, in Test 5 only. A "slightly modified version of the Target", rated 65.8 against the Target's 66.2. Its error curve is within about 2 dB of the Target's everywhere below 10 kHz.
- The Target (the replicator EQ'd to the Harman IE 2017 target) and the low anchor in every test, each one curve rated five times.

So 32 distinct curves: Target, Target2, LA and HP1 to HP29. Part 2's fit uses exactly 32 points. Matching its scatter to the bar means shows it took the Target and LA from Test 1 (70.3 and 21.9) and dropped their other four ratings.

## Coupler

Every curve is a G.R.A.S. RA0045 coupler with a GR0408 nozzle, IEC 60318-4 (a 711 type), left and right averaged. Insertion depth was held with a standard downward force because it moves the coupler's resonance near 10 kHz. The curves are of the virtual headphones (the replicator, a Sennheiser Momentum M2IEi, EQ'd to each headphone), matched within 1 dB of the real ones up to about 12 kHz and not EQ'd hard above that.

## table_ratings.md

One row per bar of Part 1's Fig. 2, so the Target and LA show up five times each.

- **Mean** is the number printed in the bar, exact.
- **95% CI half-width** is the whisker above the bar, measured in pixels (`ci_measure.py`). The page images are 660 px wide with about 3 px per rating point. The scale comes from fitting the bar tops to the printed means, and the fitted bar tops land within 0.15 of the printed values. Call the half-widths good to about 0.3. HP14 (6.8) and HP17 (5.8) really are that wide in the figure.
- **Predicted in paper** is the x of each point in Part 2's Fig. 2. That figure is vector, so the points come straight out of the PDF (`scatter_part2.py`), calibrated from the tick label positions. They're exact to about 0.3. The y values read that way sit 0.3 above the printed means, so x may carry a similar offset. The 32 points give r 0.904 and RMSE 5.48, against the 0.91 and 5.505 in Part 2's Table 1. Points were paired to items by measured value, with my prediction breaking the near ties (40.0 vs 39.9, 38.4 vs 38.3, 50.6 vs 50.5).
- **SD, AS, ME and Predicted from dig.** are the model run on my traces (below).

## table_errors.md

Each curve's error (headphone minus Target) at the 2018 table's 23 frequencies, read off the red curves in Appendix 2 (`digitize_appendix.py`), averaged over 1/24 octave each side.

- **Normalization.** It's whatever the plot shows, with no offset added. Every error comes out 0.0 +-0.2 dB at 500 Hz, so the curves were aligned at 500 Hz, same as 2018. I checked that red is plain HP minus Target with no other offset by subtracting the Target plot's blue curve from each headphone's blue curve. That matches the red trace within a median 0.1 dB (spread about 0.1 dB) from 50 Hz to 8 kHz. That's two independent traces from two different images, so it also checks each plot's dB scale.
- **Accuracy.** About 0.3 dB on smooth stretches. The plots are 320 to 410 px wide with 21 to 29 px per 10 dB. At 20 and 30 Hz, LA and HP1 to HP6 disagree with the blue check by about 1 dB, so read those as +-1 dB. Near 10 kHz the curves are steep and stop at 9.8 to 10.1 kHz, so the 10k column is good to about 1 to 2 dB.
- **Parentheses.** The red curves stop at 10 kHz, because the paper cuts its error there. The 12k and 15k values are guesses, worked out as headphone blue minus Target blue plus the 0.1 dB bias. The 20k column is empty because the Target's blue curve stops at 18 kHz. These guesses describe the virtual headphones, which the paper says weren't EQ'd to follow the real ones above about 12 kHz. The Target's blue falls 20 dB between 12 and 15 kHz, so the 15k guesses are big and positive and mostly say how the Target was rolled off. I wouldn't use them for anything.
- **HP25 at 10k** is in parentheses because its red curve runs off the top of the plot from 9.2 to 9.9 kHz. It's the only clipped curve.
- The Target row is all zero up to 10 kHz, since it's plotted as a flat line. Target2 and LA have their own plots.

## table_target.md

The Target plot's blue curve, the Harman IE 2017 target as the paper drew it on the 711 coupler, in the plot's own dB, and re 1 kHz. Above 10 kHz it's the replicator rolling off, not the target.

## Model check

Part 2's equation 4 is Preference = 68.685 - 3.238 SD - 4.473 AS - 2.658 ME, on the error curve:

- SD is the standard deviation (n - 1) of the error from 20 Hz to 10 kHz.
- AS is the absolute slope of a regression of the error on ln(frequency), from 20 Hz to 10 kHz.
- ME is the mean of the absolute error from 40 Hz to 10 kHz.

The paper doesn't say how its points are spaced. Log spacing at 1/12, 1/24 or 1/48 octave all give the same answer within 0.03 dB of RMS difference. Linear spacing is far off (r 0.71). `model_check.py` uses 1/24 octave. Its output is in `model_check.txt`.

| | Mine | Paper |
| --- | --- | --- |
| r against mean rating, the 32 fitted items | 0.905 | 0.91 (0.904 from its plotted points) |
| RMSE | 5.45 | 5.505 |

My predictions against the paper's plotted ones give r 0.991, a mean difference of +0.4 and an RMS difference of 1.6 points. The biggest differences are HP29 +4.0, HP3 +3.3, HP25 -3.3, HP27 -3.3, HP28 +3.1 and HP14 +2.8. I overlaid the traces on HP3, HP14, HP25, HP27, HP28 and HP29 (`overlay.py`) and they follow the curves. My guess is the gap comes from the paper's raw data having finer ripple and sharper peaks than the small plots show. Moving the ranges away from what the paper states only made the match worse (40 Hz for SD and AS gives 3.1 RMS, 50 Hz for everything gives 4.2).

Part 2's Table 2 gives r per test of 0.96, 0.95, 0.89, 0.90 and 0.98. On all 8 items of each test I get 0.94, 0.94, 0.93, 0.95 and 0.97. They don't match closely, and the paper doesn't say what went into its per-test numbers. That table also lists Test 5 twice, the second time with Test 1's numbers. On the 29 headphones alone I get r 0.86. On all 40 bars it's 0.94.

## Odd things

- Fig. 4 (trained vs untrained, Test 5) labels its last two points HP29 then Low Anchor, the other way round from Fig. 2. The means under those points match Fig. 2's numbers in Fig. 2's order (about 21 then 17), and the text says the anchor came second lowest in Tests 1 and 5. So Fig. 4's labels are swapped and Fig. 2 is right.
- Part 2's Fig. 2 caption says 30 headphones and its validation text says 29. The fit has 32 points.
- Part 1's Fig. 3 gives each test's mean rating by group. Untrained: 47.3, 50.3, 47.7, 47.6 and 48.3. Trained: 35.7, 40.4, 39.6, 35.3 and 37.9. Per-item trained and untrained values are only plotted for Test 5 (Fig. 4), and I didn't digitize them.
- Appendix 2's y axes run +10 to -60 or -70 dB, except HP3, which runs +20 to -60. `digitize_appendix.py` has that written in.

## Rerunning

Page images and crops stay out of the repo. `extract_images.py` and `scatter_part2.py` need pymupdf (`tools/rig-labels/.venv/bin/python`). The rest need numpy, PIL and scipy (system `python3`).

```
extract_images.py <Part 1 pdf> <imgdir>
digitize_appendix.py <imgdir> digitized.json
ci_measure.py <imgdir>                     # writes <imgdir>/ci.json
scatter_part2.py <Part 2 pdf> scatter.json
tables.py digitized.json scatter.json ci.json
model_check.py digitized.json scatter.json > model_check.txt
```
