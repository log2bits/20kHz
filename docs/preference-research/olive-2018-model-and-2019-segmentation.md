# Olive, Welti, Khonsaripour: AE/OE preference model (AES 144, 2018, paper 9919) and listener segmentation (AES 146, 2019, paper 10156)

Both papers use the same data. 130 listeners rated 31 around-ear/on-ear headphones (virtualized), the Harman target and a low anchor. Paper 2 re-clusters those ratings.

## How the numbers here were made

I read every page of both PDFs. Then I pulled the embedded figure images out with PyMuPDF and digitized them by pixel color, with axis calibration from the gridlines. Checks that came back clean:

- **Fig 5 scatter (predicted vs measured) is vector art.** The dot positions are exact. Matching the 32 dots to headphones by rank gives Pearson r = 0.861, the paper's Table 3 value exactly. The Target dot sits at predicted 114.5, the model intercept (SD = AS = 0).
- **Appendix 2 error curves.** I recomputed SD and |slope| from my digitized curves (50 Hz to 10 kHz, 1/24 octave grid) and ran them through the paper's equation. That lands within 0.95 points RMS (max 1.8) of the paper's own Fig 5 predictions.
- **Paper 2 Fig 6** (class top-5/bottom-5 mean error curves). Averaging my digitized Appendix 2 curves for the same headphones reproduces Fig 6 within about 0.1 to 0.2 dB at every frequency below 10 kHz.
- **Trained/untrained (Fig 3).** (28 x trained + 102 x untrained)/130 matches the Fig 2 means within about 0.3 points for every headphone.

Digitizing accuracy:

| Data | Accuracy |
|---|---|
| Fig 2 means | exact, printed on the bars |
| Fig 2 95% CI half-widths | +-0.3 points (bars are 5 to 7 px tall) |
| Fig 5 predicted / rescaled values | +-0.1 (vector) |
| Fig 3 trained/untrained | +-0.5 points; Target and LA cells marked ~ were partly hidden and back-solved from the weighted mean |
| Paper 2 Fig 3 class means | +-0.5 points; cells marked * were hidden under another marker and read by eye, +-1.5 |
| Appendix 2 error curves, smooth regions (20 Hz to ~3 kHz) | +-0.5 to 1 dB |
| Appendix 2 error curves, 4 to 8 kHz peaks/notches | +-2 to 3 dB (each value is a 1/12 octave mean; narrow features are only 2 to 3 px wide) |
| Error at 10 kHz | +-3 dB. It's the last point of each red trace and often sits on a steep edge |
| Error at 12k/15k/20k (in parentheses) | not in the paper's error curves. I derived them as (blue response minus target response). +-3 to 5 dB, and the paper says data above 10 kHz is unreliable |
| Paper 2 Fig 6 class curves | +-0.3 dB below 4 kHz, +-1 dB 4 to 8 kHz, 10 kHz endpoint +-2 dB |

The digitized data lives in the scratchpad's `olive_ae/` folder: `digitized.json` holds the dense per-pixel traces, `profile.json` and `fig6_classes.json` the rest.

---

# Paper 1. A Statistical Model that Predicts Listeners' Preference Ratings of Around-Ear and On-Ear Headphones (Olive, Welti, Khonsaripour, AES 144th Convention, Milan, May 2018, Convention Paper 9919)

## Listeners
- 130 Harman employees in Novi, Michigan and Northridge, California. All paid.
- 28 trained and 102 untrained. Trained listeners had normal audiometric hearing and had passed level 8 of every task in Harman How to Listen.
- 78% male, 22% female.
- Ages 13 to 65: about 37% under 30, 33% aged 30 to 45, 15% aged 45 to 65, and 15% didn't report an age. Paper 2's discriminant analysis used the 110 who did: 20s 48, 30s 31, 40s 21, 50+ 10; F 25, M 85; trained 27, untrained 83.

## Headphones
- 31 models from 18 manufacturers. The Appendix 1 list has 18 brands, but the conclusions and paper 2 say 19.
- $60 to $4000. Open and closed. 26 dynamic and 5 planar. 10 Bluetooth, 5 ANC.

## Method
- **Virtual headphone method.** Each headphone was measured on a **G.R.A.S. 45CA** coupler fitted with **Harman's custom pinnae**, made to simulate leakage on real ears (Welti, AES 138, 2015). Each measurement is the average of 3 re-seats.
- The magnitude and minimum-phase response was reproduced with an FIR filter on a **replicator headphone, the AKG K712** (open back). A stiff curved wire was added to raise clamping force and cut leakage variance.
- Match to the real headphone was +-1 dB up to 12 kHz. They didn't EQ aggressively above that, because of coupler and positioning errors.
- Nonlinear distortion and excess phase were not simulated.
- Earlier validation: virtual vs real ratings r = 0.85 for AE/OE (Olive 2013) and r = 0.98 for IE recordings.
- **Levels.** Loudness-matched with ITU-R BS.1770-4, then fine-tuned by ear. Absolute level was 85 dB (slow, C-weighted), equivalent diffuse-field level.
- **Software.** MAX/MSP, MUSHRA-style multiple stimulus. 8 headphones per trial on a 100-point preference scale, with a sort button.
- **Design.** Five tests run in two sessions of about 30 min each (2 tests, then 3), usually on separate days. Each test is 6 trials (3 programs x 2 repeats) of 8 headphones: 6 test models, the hidden high anchor (the new Harman AE/OE target) and the low anchor.
- That's 240 ratings per listener and 31,200 in total. Order was randomized.
- **Programs.** Steely Dan "Cousin Dupree", Jennifer Warnes "Bird on a Wire", and Stu Phillips "Battlestar Galactica" theme, as 15 to 25 s loops. A pilot picked these three as the most discriminating of 10.
- **Analysis.** Repeated-measures ANOVA per test, with Headphone, Program, Training and Gender as factors. Headphone F = 164 to 369 and Training F = 87 to 137. Gender was small but significant in all 5 tests. Program was significant in 3 of 5. Every interaction with Headphone was significant.
- **Untrained listeners rated about 10 points higher**: 8.6 points higher in Test 5, 10.7 in Test 1. They also used a narrower range of the scale.

## Error curve definition
- Error = headphone response minus Harman AE/OE target, with left and right channels averaged.
- **Normalization.** In every Appendix 2 error curve the error is 0.0 dB at 500 Hz (+-0.1 dB in my digitizing). So the curves are aligned at 500 Hz, and there's no mean removal or broadband alignment. The red error curve also equals (blue response minus target) with no extra offset.
- Error curves are plotted 20 Hz to 10 kHz. The paper says it didn't use data above 10 kHz, because coupler and seating errors make it unreliable.
- Resolution and smoothing aren't stated. The plotted curves look lightly smoothed with some fine ripple below 100 Hz, so probably 1/12 to 1/24 octave or finer. The model is "the y-values" from 50 Hz to 10 kHz, and n isn't given. My log-spaced 1/24-octave resampling reproduces their predictions within about 1 point, so log spacing is a safe assumption.
- **Band for the model: 50 Hz to 10 kHz.** Errors below 50 Hz were dropped because they "contributed little to the underlying variance". There's a pasted leftover from the IE paper on page 7 that says ME used 40 Hz to 10 kHz and SD/AS used 20 Hz to 10 kHz. That's the in-ear model's ranges, and it isn't this paper's.

## Variables
- **ME** = sum(|y_i|)/n. Tested but dropped, since it added little and made the model worse.
- **SD** = sqrt( sum (y - ybar)^2 / (n - 1) ). Sample standard deviation of the error curve, 50 Hz to 10 kHz.
- **AS** = |slope| of the least-squares line of error y against **ln(f)**, 50 Hz to 10 kHz. Units are dB per natural-log unit of frequency, so multiply by ln(2) = 0.693 for dB/octave.
- The printed equation 3 has a square root over the slope formula. That's a typo. Plain |slope| reproduces the paper's predictions (RMS 0.95 points) and the square root doesn't (errors up to 15 points).

## Model
- Fit with partial least squares regression.
- **Predicted Preference Rating = 114.49 - 12.62*SD - 15.52*AS**
- Standardized coefficients are SD -0.47 and AS -0.434.
- The model predicts **rescaled** ratings, where listener ratings were "linearly transformed to occupy the entire 100-point scale". From Fig 5, rescaled = 1.9685 x raw - 32.16. That maps HP18 (raw 16.4, lowest) to 0 and the Target (raw 67.2, mean of its 5 tests) to 100. Max residual of that fit is 1.6.

| Fit statistic (Table 3) | Value |
|---|---|
| Observations | 32 (31 HPs + target; LA included, so 30 HP + Target + LA) |
| DF | 29 |
| R | 0.861 |
| R^2 | 0.741 |
| Std. deviation | 6.933 |
| MSE | 44.962 |
| RMSE | 6.705 |

- **Outliers.** HP6 and HP30 fall outside the 95% limits. The model predicts about 68 and 59, against measured 38.8 and 27.9. Both have 1 to 2 large medium-Q resonances above 1 kHz that SD and AS don't catch.
- Without those two, r = 0.90 and RMSE = 5.8.
- Price vs preference: r = 0.17. Sound quality doesn't improve much past about $300.
- The Target was preferred by trained listeners in every test. Untrained listeners preferred it in 2 tests and rated it about equal to 4 headphones in the other 3. My Fig 3 readings put those 4 at HP13 (Test 3: 67.4 vs Target about 67), HP19 (Test 4: 66.7 vs about 64), and HP25 and HP26 (Test 5: 63.8 and 65.8 vs 64.0). The paper also flags HP22 (Test 4) as a headphone where trained and untrained listeners disagreed most: trained 23.9, untrained 49.4. Overall the Target tied with HP19 in Test 4 and with HP25 and HP26 in Test 5.

## Fig 4 sound-quality categories (described, not digitized)
- Ratings fall in four bands: Excellent 90 to 100, Good 65 to 76, Fair 42 to 54, Poor 0 to 39.
- **Excellent** headphones are close to target except a roll-off below 50 Hz.
- **Good** ones lack treble above 1 kHz and are flat below 100 Hz, missing the target's bass rise.
- **Fair** ones have too much 100 to 500 Hz.
- **Poor** ones have too much below 500 Hz plus a treble deficit above 1 kHz. Listeners called that boomy and dull.

## Headphone identities
- The paper never maps HP codes to models. Appendix 1 lists the 31 models: AKG K712, K812, K845BT, N90Q, Y50BT; Audeze LCD-4; AudioQuest NightOwl; Beats Solo2 Wireless; Beyerdynamic DT 990 Pro; Bose QC-35; Focal Utopia; Grado SR325e; HIFIMAN HE400S; JBL E55BT, Everest 710BT, Everest Elite 750NC, T450BT; Meze 99 Classics; Mr. Speaker Ether Flow; Oppo PM-3, PM-1; Philips Fidelio X1; Pioneer SE-Master 1; Sennheiser HD-25, HD-650, HD-800S; Shure SRH840, SRH1540; Sony MDR-1000X, MDR-100ABN, MDR-7506.
- There are 31 models but only HP1 to HP30 plus a low anchor. So the low anchor is very likely one of the 31 real models. Paper 2 calls it "heavily colored, boomy and dull". The K712 replicator may itself be one of the HPs.
- **Clues from the curves.** These are my inferences and are low confidence.
  - Strong sub-bass roll-off (-15 dB or more at 20 Hz, re 500 Hz) points to an open-back dynamic with a leaky seal: HP16 (-19 dB), HP22 (-17 dB) and HP20 (-11 dB).
  - HP22 also has +7 dB at 2 kHz and no bass. That fits a Grado SR325e-type on-ear-ish open design.
  - Bass shelf boosts of +6 to +9 dB at 100 to 150 Hz point to closed consumer or Bluetooth models: HP4, HP11, HP12, HP17, HP24, HP28 and the LA.
  - A big 1 to 1.5 kHz bump (HP30, +6 dB at 1.5k) is unusual.
  - None of this is enough to name a model with confidence.

## Table: every headphone

Mean, CI and trained/untrained values are raw 0 to 100 ratings. "Rescaled" and "Predicted" are on the model's stretched scale. "Pred. from dig." is my recomputation from the digitized error curve. Class columns are paper 2's per-class mean ratings (raw scale, all tests pooled, Fig 3 of paper 2).

Fig 5 had ties at measured 93.5, 76.0 and 74.5. I resolved them by matching each tied dot to the headphone whose recomputed prediction was closest (the match was within 1.6 points in every case):
- HP13 = 92.2, HP7 = 69.9
- HP15 = 74.0, HP1 = 64.8, HP8 = 55.6
- HP27 = 75.6, HP2 = 73.1, HP20 = 69.6

Target and LA appear in every test, so I list their per-test values (Test 1/2/3/4/5).

| Code | Test | Mean (Fig 2) | 95% CI half-width | Trained | Untrained | Rescaled 0-100 (Fig 5 y) | Predicted (Fig 5 x) | SD (dig.) | Slope dB/ln(Hz) (dig.) | Pred. from dig. | Class 1 | Class 2 | Class 3 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Target | all | 67.2 (69.4/71.2/67.3/63.5/64.7) | ~1.4 | 70.0/71.9/68.7/62.5/68.1 | ~69/~71/~67/~64/64.0 | 100.1 | 114.5 | 0.00 | +0.00 | 114.5 | 69.8 | 56.7 | 67.5 |
| HP1 | 1 | 55.0 | 1.6 | 46.5 | 57.4 | 76.0 | 64.8 | 2.81 | -0.86 | 65.7 | 55.5 | 36.8 | 66.0 |
| HP2 | 1 | 54.2 | 1.9 | 40.6 | 58.1 | 74.5 | 73.1 | 3.07 | -0.12 | 73.9 | 53.7 | 24.0 | 76.0 |
| HP3 | 1 | 49.4 | 1.4 | 43.5 | 51.1 | 65.2 | 61.9 | 3.00 | -0.88 | 63.0 | 49.0 | 36.8 | 58.9 |
| HP4 | 1 | 38.1 | 1.6 | 32.4 | 39.9 | 42.7 | 35.2 | 3.74 | -1.98 | 36.6 | 35.1 | 47.5 | 42.9 |
| HP5 | 1 | 36.2 | 1.9 | 20.6 | 40.7 | 39.2 | 58.4 | 3.03 | -1.16 | 58.2 | 30.9 | 24.4 | 59.8 |
| HP6 | 1 | 36.1 | 1.7 | 23.7 | 39.7 | 38.8 | 68.0 | 3.30 | -0.21 | 69.6 | 31.5 | 18.4 | 61.6 |
| HP7 | 2 | 63.9 | 1.6 | 53.9 | 66.9 | 93.5 | 69.9 | 2.71 | -0.60 | 71.0 | 65.4 | 33.6 | 78.5 |
| HP8 | 2 | 55.0 | 1.4 | 48.7 | 56.8 | 76.0 | 55.6 | 2.98 | -1.33 | 56.3 | 54.9 | 42.4 | 63.4 |
| HP9 | 2 | 46.9 | 1.4 | 35.2 | 50.1 | 60.1 | 47.3 | 3.65 | -1.33 | 47.8 | 46.0 | 35.1 | 56.9 |
| HP10 | 2 | 43.4 | 1.9 | 24.4 | 49.0 | 53.2 | 42.5 | 3.62 | -1.69 | 42.6 | 39.0 | 26.7 | 67.5 |
| HP11 | 2 | 34.8 | 1.6 | 22.6 | 38.1 | 36.1 | 33.3 | 4.22 | -1.78 | 33.7 | 29.6 | 38.0 | 47.4 |
| HP12 | 2 | 33.5 | 1.4 | 29.0 | 34.5 | 33.7 | 26.9 | 4.27 | -2.06 | 28.7 | 29.3 | 39.2 | 41.1 |
| HP13 | 3 | 64.0 | 1.8 | 52.4 | 67.4 | 93.5 | 92.2 | 1.48 | +0.21 | 92.5 | 66.7 | 29.4 | 79.3 |
| HP14 | 3 | 62.0 | 1.4 | 55.2 | 64.1 | 90.0 | 85.5 | 2.18 | +0.08 | 85.8 | 63.5 | 36.3 | 75.3 |
| HP15 | 3 | 54.9 | 1.4 | 45.8 | 57.7 | 76.0 | 74.0 | 2.27 | -0.66 | 75.6 | 52.6 | 42.8 | 70.1 |
| HP16 | 3 | 50.0 | 1.4 | 41.9 | 53.6 | 67.9 | 75.0 | 2.91 | -0.14 | 75.6 | 49.8 | 27.8 | 70.5 |
| HP17 | 3 | 32.1 | 1.4 | 25.2 | 34.4 | 31.0 | 29.1 | 4.17 | -2.10 | 29.3 | 26.9 | 45.7 | 37.5 |
| HP18 | 3 | 16.4 | 1.1 | 12 | 18 | 0.0 | 14.2 | 4.93 | -2.35 | 15.8 | 11.9 | 26.0* | 24.9 |
| HP19 | 4 | 63.8 | 1.4 | 52.9 | 66.7 | 93.1 | 76.3 | 2.20 | -0.59 | 77.6 | 65.1 | 43.8 | 70.2 |
| HP20 | 4 | 54.3 | 1.4 | 46.8 | 56.3 | 74.5 | 69.6 | 2.74 | -0.62 | 70.2 | 54.7 | 32.8 | 68.1 |
| HP21 | 4 | 53.0 | 1.4 | 49.4 | 54.0 | 72.2 | 64.8 | 2.68 | -0.98 | 65.5 | 53.8 | 42.8 | 58.5 |
| HP22 | 4 | 43.9 | 2.1 | 23.9 | 49.4 | 54.3 | 66.1 | 2.51 | +1.10 | 65.7 | 40.4 | 13.0 | 74.8 |
| HP23 | 4 | 42.7 | 1.6 | 32.4 | 45.6 | 52.0 | 65.8 | 3.01 | -0.60 | 67.1 | 39.0* | 38.8 | 56.0 |
| HP24 | 4 | 37.7 | 1.4 | 31.8 | 39.4 | 41.9 | 47.0 | 3.20 | -1.71 | 47.6 | 32.9 | 52.8 | 44.1 |
| HP25 | 5 | 62.7 | 1.4 | 59.7 | 63.8 | 91.2 | 72.1 | 2.16 | -0.96 | 72.3 | 64.6 | 44.2 | 68.0 |
| HP26 | 5 | 62.4 | 1.7 | 50.6 | 65.8 | 90.8 | 87.4 | 1.97 | -0.05 | 89.0 | 62.8 | 40.0 | 76.5 |
| HP27 | 5 | 54.2 | 1.7 | 41.6 | 57.8 | 74.5 | 75.6 | 2.46 | -0.45 | 76.4 | 52.6 | 30.8 | 74.8 |
| HP28 | 5 | 47.5 | 1.6 | 41.6 | 49.4 | 61.3 | 59.4 | 2.84 | -1.19 | 60.2 | 44.2 | 49.3 | 55.9 |
| HP29 | 5 | 43.6 | 1.4 | 37.4 | 45.6 | 53.5 | 58.8 | 3.05 | -1.10 | 59.0 | 39.3 | 41.9 | 56.0 |
| HP30 | 5 | 30.5 | 1.4 | 18.4 | 34.1 | 27.9 | 59.4 | 3.11 | -0.96 | 60.4 | 24.0* | 23.4 | 54.9 |
| LA | all | 19.0 (20.2/20.5/20.1/17.2/17.1) | ~1.4 | 15.2/18.1/13.9/12.7/13.2 | 22.0/~21/22.3/18.7/18.6 | 5.4 | 12.3 | 4.91 | -2.55 | 12.9 | 13.0 | 38.6 | 23.1 |

Ranks by overall mean, Target excluded: HP13 64.0, HP7 63.9, HP19 63.8, HP25 62.7, HP26 62.4, HP14 62.0. Then a gap to HP1 and HP8 at 55.0. Bottom: HP18 16.4, LA 19.0, HP30 30.5, HP17 32.1, HP12 33.5.

## Harman AE/OE target (2018), G.R.A.S. 45CA with Harman pinna

This is the blue curve of the "High Anchor" panel in Appendix 2, digitized at +-0.5 dB. Absolute level is as plotted, which is arbitrary. It's in the GRAS 45CA (Harman pinna) domain, so it is **not** B&K 5128, and it is **not** diffuse-field-removed. Shape check: the bass shelf is about +5.4 dB from 200 Hz down to 30 Hz, and the ear-gain peak is +8.4 dB at 3 kHz re 1 kHz.

| Freq | 20 | 30 | 50 | 70 | 100 | 150 | 200 | 300 | 500 | 700 | 1k | 1.5k | 2k | 3k | 4k | 5k | 6k | 7k | 8k | 10k | 12k | 15k | 20k |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| As plotted (dB) | -30.3 | -29.8 | -30.4 | -31.4 | -32.7 | -34.7 | -35.8 | -35.5 | -34.6 | -34.1 | -33.8 | -31.8 | -28.5 | -25.4 | -25.5 | -27.4 | -28.7 | -29.9 | -31.3 | -34.2 | -38.0 | -41.6 | -52.0 |
| Re 1 kHz (dB) | +3.4 | +4.0 | +3.3 | +2.4 | +1.1 | -1.0 | -2.0 | -1.7 | -0.9 | -0.3 | +0.0 | +1.9 | +5.3 | +8.4 | +8.3 | +6.4 | +5.1 | +3.9 | +2.5 | -0.4 | -4.2 | -7.8 | -18.2 |
| Re 500 Hz (dB) | +4.3 | +4.8 | +4.2 | +3.3 | +1.9 | -0.1 | -1.2 | -0.9 | +0.0 | +0.6 | +0.9 | +2.8 | +6.1 | +9.3 | +9.2 | +7.3 | +6.0 | +4.8 | +3.3 | +0.4 | -3.3 | -7.0 | -17.3 |

The 20 kHz value is the edge of the plot, where the curve dives off the bottom, so treat it as only "falls steeply above 12 kHz".

## Error curves (headphone minus target, dB, 0 at 500 Hz), Appendix 2

Values at 20 Hz to 10 kHz are the paper's red error curves. Values in parentheses at 12k, 15k and 20k are my own (blue response minus target). They're outside the paper's error band and only good to +-3 to 5 dB. Each value is a 1/12-octave mean centered on the frequency, so narrow notches read shallower than their true depth. The paper's model also uses only 50 Hz to 10 kHz.

| Code | 20 | 30 | 50 | 70 | 100 | 150 | 200 | 300 | 500 | 700 | 1k | 1.5k | 2k | 3k | 4k | 5k | 6k | 7k | 8k | 10k | 12k | 15k | 20k |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| LA | 5.9 | 5.4 | 6.8 | 7.5 | 8.6 | 9.1 | 8.8 | 0.9 | -0.1 | -0.6 | -3.1 | -1.2 | -0.6 | -1.4 | -9.6 | -1.4 | -2.2 | -0.0 | 1.0 | -0.1 | (-1) | (-3) | (-3) |
| HP1 | -6.1 | -6.1 | -5.3 | -4.4 | -2.9 | -0.7 | 0.4 | 0.3 | 0.0 | 0.1 | -1.5 | -1.3 | -6.1 | -4.1 | -9.2 | -6.0 | -4.1 | -6.7 | -2.3 | -5.8 | (-6) | (1) | (10) |
| HP2 | -0.1 | -1.0 | -2.2 | -2.7 | -2.2 | -1.3 | -1.0 | -1.6 | -0.1 | -1.8 | 1.2 | -0.5 | -3.6 | 0.5 | 0.8 | -5.9 | -4.5 | -9.8 | -13.2 | 5.5 | (4) | (11) | (-5) |
| HP3 | -7.9 | -6.5 | -4.4 | -3.0 | -1.7 | 0.2 | 1.4 | 1.2 | -0.0 | -2.1 | -5.5 | -6.6 | -2.5 | -9.1 | -3.7 | -4.1 | -2.2 | -4.1 | -6.8 | 3.6 | (-1) | (-1) | (3) |
| HP4 | 6.6 | 6.0 | 5.8 | 5.4 | 7.9 | 7.6 | 6.3 | 1.7 | 0.0 | -0.3 | 0.6 | 3.4 | 0.1 | 1.8 | -3.1 | -3.6 | 0.1 | -5.8 | -3.1 | 3.9 | (3) | (1) | (7) |
| HP5 | 6.3 | 4.9 | 5.2 | 4.2 | 2.4 | -1.1 | -3.1 | 0.5 | 0.1 | 2.3 | 3.1 | 3.4 | 0.1 | -0.9 | -5.9 | -5.9 | -4.0 | -3.1 | -3.2 | -4.8 | (-4) | (5) | (6) |
| HP6 | -4.9 | -4.9 | -3.8 | -2.9 | -1.3 | 0.8 | 1.9 | 1.3 | 0.0 | -0.9 | -1.8 | -3.9 | -5.0 | -2.4 | 5.4 | -4.8 | 3.0 | -6.6 | -11.9 | 6.9 | (-5) | (1) | (5) |
| HP7 | -5.9 | -5.7 | -4.6 | -3.5 | -1.9 | 0.3 | 1.6 | 0.7 | 0.0 | 1.6 | 1.7 | -0.8 | -2.6 | -2.0 | -7.0 | -8.0 | -4.1 | -3.9 | -5.0 | 2.4 | (2) | (-8) | (-3) |
| HP8 | -1.6 | -2.1 | -1.4 | -0.2 | 1.6 | 3.3 | 3.3 | 1.8 | -0.0 | 0.2 | -3.9 | -4.2 | -4.2 | -3.7 | -3.5 | -5.5 | 0.3 | -2.0 | -6.2 | 1.0 | (1) | (-10) | (-14) |
| HP9 | 1.0 | 0.6 | 0.6 | 2.5 | 4.4 | 6.2 | 4.0 | -5.9 | -0.0 | 2.8 | 2.9 | 0.7 | -0.9 | 1.3 | -3.3 | -4.4 | -4.7 | -7.9 | -3.2 | -0.3 | (2) | (-9) | (-4) |
| HP10 | 3.1 | 2.7 | 3.1 | 2.2 | 1.0 | 0.6 | 1.0 | 0.3 | -0.1 | 0.9 | 0.1 | -2.8 | 0.1 | 1.4 | -1.4 | -3.4 | -3.7 | -11.8 | -9.7 | -8.9 | (-4) | (-4) | (5) |
| HP11 | 4.7 | 6.2 | 8.2 | 8.1 | 9.1 | 6.6 | 2.5 | -3.1 | 0.0 | 2.4 | 3.9 | 5.1 | 1.3 | 0.1 | -4.9 | -5.2 | 0.6 | -3.7 | 0.5 | 2.3 | (3) | (7) | (2) |
| HP12 | -5.4 | -0.8 | 2.2 | 5.3 | 7.6 | 9.1 | 7.7 | 3.8 | 0.0 | 1.3 | 2.6 | 1.7 | -0.9 | -1.4 | -4.1 | -7.9 | -6.0 | 1.0 | 6.0 | -0.7 | (-1) | (-3) | (-7) |
| HP13 | -8.0 | -3.4 | -1.2 | -0.5 | 0.2 | 0.3 | -0.7 | 0.4 | -0.1 | -0.4 | -0.4 | 0.9 | 2.2 | 3.8 | 0.3 | 1.0 | -0.2 | 1.5 | -4.4 | 3.7 | (0) | (-6) | (-9) |
| HP14 | -7.4 | -6.8 | -4.8 | -3.7 | -1.9 | 0.4 | 1.5 | 1.0 | 0.1 | -0.4 | -0.5 | -3.3 | -2.7 | -2.7 | -1.5 | -1.6 | 0.9 | -2.0 | -1.2 | 6.5 | (-6) | (2) | (7) |
| HP15 | 0.0 | -0.2 | 0.9 | 1.4 | 2.0 | 2.6 | 2.9 | 1.8 | 0.0 | -0.9 | -1.8 | -0.3 | -0.3 | 2.6 | -0.5 | -3.9 | 5.4 | -2.8 | -7.0 | 1.5 | (5) | (0) | (1) |
| HP16 | -19.4 | -15.0 | -9.6 | -6.0 | -2.5 | 0.6 | 1.7 | 0.8 | 0.0 | -2.1 | 0.4 | -0.6 | -1.5 | -1.3 | -1.9 | -7.4 | -5.8 | -1.6 | -2.4 | -1.0 | (2) | (-4) | (2) |
| HP17 | 3.2 | 4.6 | 6.5 | 7.4 | 9.3 | 9.5 | 7.6 | 2.3 | -0.1 | 0.5 | 1.2 | 1.5 | 2.5 | 4.4 | 0.8 | -1.7 | 3.0 | -2.2 | -6.7 | -0.7 | (-0) | (-4) | (-3) |
| HP18 | 0.0 | -1.2 | -2.2 | -1.9 | 1.8 | 4.1 | 4.1 | 1.8 | 0.0 | -0.3 | -0.1 | -6.7 | -10.0 | -8.1 | -9.8 | -8.6 | -5.4 | -9.0 | -10.2 | 1.9 | (-8) | (-3) | (6) |
| HP19 | -4.3 | -4.1 | 0.3 | 4.1 | 4.0 | 3.5 | 2.5 | 1.4 | 0.0 | -0.6 | -0.1 | 1.2 | 3.3 | 5.0 | 0.4 | -0.7 | -2.2 | -1.3 | 2.5 | 3.4 | (4) | (1) | (-4) |
| HP20 | -11.1 | -8.1 | -4.8 | -2.8 | -0.5 | 1.6 | 2.3 | 1.2 | 0.1 | -0.4 | -0.4 | -0.3 | -1.7 | 0.9 | -2.1 | -2.0 | -1.5 | -10.8 | -7.9 | 0.2 | (0) | (-4) | (5) |
| HP21 | -3.7 | -3.1 | -2.2 | -1.0 | 0.9 | 3.1 | 4.1 | 3.5 | -0.1 | -1.2 | -0.6 | -3.0 | -2.7 | -2.1 | -3.4 | -4.3 | 1.0 | -3.1 | -4.8 | 2.6 | (4) | (4) | (-5) |
| HP22 | -16.8 | -14.0 | -6.5 | -3.4 | -1.5 | -0.1 | 0.4 | -0.6 | -0.1 | -0.3 | 0.4 | 1.8 | 7.0 | 2.4 | 0.3 | -2.1 | 0.4 | 4.0 | 1.3 | 6.9 | (5) | (2) |  |
| HP23 | -4.9 | -3.7 | -1.4 | 0.5 | 2.4 | 4.1 | 4.6 | 2.6 | 0.1 | -1.4 | -2.5 | -4.0 | -4.9 | 0.4 | -1.6 | -0.5 | 6.7 | -1.5 | -0.5 | 7.4 | (-2) | (2) | (16) |
| HP24 | 3.7 | 3.8 | 4.2 | 5.6 | 6.7 | 7.2 | 6.4 | 3.5 | 0.2 | -1.4 | -0.4 | 1.1 | 0.1 | 1.4 | 0.1 | -0.1 | -2.2 | -2.9 | -2.5 | -5.1 | (-1) | (-3) | (-0) |
| HP25 | -7.7 | -4.4 | -0.5 | 0.4 | 0.4 | 0.7 | 0.9 | 1.0 | -0.1 | 0.0 | -0.9 | -0.4 | -1.3 | -3.8 | -3.7 | -3.1 | -0.8 | -7.8 | -8.8 | 0.7 | (-2) | (3) | (-1) |
| HP26 | -5.4 | -3.6 | -0.7 | 0.9 | 2.1 | 3.7 | 3.6 | 1.6 | -0.0 | -1.4 | 0.5 | 0.2 | 0.0 | 2.7 | 0.5 | -0.1 | 5.6 | 0.8 | -0.1 | 8.9 | (12) | (5) | (13) |
| HP27 | -6.0 | -5.5 | -3.9 | -2.5 | -1.0 | 0.8 | 1.8 | 1.0 | 0.0 | 0.0 | 1.6 | 0.3 | -3.9 | 1.3 | -2.3 | -4.4 | 2.9 | -8.1 | -7.4 | -2.5 | (0) | (4) | (9) |
| HP28 | 3.9 | 2.8 | 2.5 | 3.1 | 5.0 | 7.1 | 6.4 | 1.7 | 0.0 | 2.4 | 1.9 | 2.8 | 1.2 | 0.6 | -2.3 | -2.8 | -2.2 | 5.5 | 1.7 | -1.8 | (7) | (-7) | (3) |
| HP29 | -4.3 | -3.0 | 0.8 | 2.6 | 4.2 | 5.0 | 4.6 | 3.3 | 0.0 | -0.3 | 1.0 | 1.9 | 2.0 | 2.1 | -2.3 | -6.6 | -8.7 | 0.3 | 3.9 | -0.1 | (-5) | (-15) |  |
| HP30 | -1.5 | -0.4 | 1.0 | 1.8 | 3.2 | 4.5 | 4.4 | 2.4 | 0.0 | 0.4 | 4.3 | 6.1 | -0.4 | -2.4 | 0.0 | 0.1 | -4.1 | 0.7 | -2.4 | 1.7 | (3) | (3) |  |

The high anchor (Target) is 0 everywhere by definition.

---

# Paper 2. Segmentation of Listeners Based on Their Preferred Headphone Sound Quality Profiles (Olive, Welti, Khonsaripour, AES 146th Convention, Dublin, March 2019, Convention Paper 10156)

## Method
- Same 130 listeners and 31 headphones. All 5 tests were pooled into one analysis, which works because the shared hidden high and low anchors anchor the scale.
- Each listener's rating per headphone is the mean over programs and repeats.
- Clustering: agglomerative hierarchical (AHC), Euclidean distance, Ward's linkage, truncated automatically by entropy (XLStat 2018.1). K-means gave essentially the same clusters.
- Variance split: 70% within class, 30% between.
- Ratings are on the raw scale (Target in Class 1 is about 70), not the rescaled model scale.

## Classes

| | Class 1 "Harman Target Lovers" | Class 2 "More Bass is Better" | Class 3 "Less Bass is Better" |
|---|---|---|---|
| Listeners | 83 (64%) | 19 (15%) | 28 (21%) |
| Within-class variance | 7258 | 11211 | 5634.9 |
| Distance to centroid min / avg / max | 45.5 / 82.9 / 135.7 | 60.0 / 100.5 / 146.8 | 37.7 / 72.1 / 106.9 |
| Scale use | wide, middle of scale | low and compressed (least discriminating) | wide, high end |
| Target rank | 1st | 1st | 15th |
| Share of males / females in this class | 69% / 56% | 18% / 4% | 13% / 40% |
| Share of trained / untrained | 70% / 65% | 30% / 10% | 0% / 25% |
| Share of age 20s / 30s / 40s / 50+ | 69 / 74 / 67 / 30% | 17 / 13 / 10 / 20% | 15 / 13 / 24 / 50% |
| Summary | even mix of all groups except 50+ | mostly male, younger (<30), includes 30% of trained listeners | entirely untrained, skews female and 50+ |

The shares are from Table 3. Each row is the fraction of that demographic group that landed in the class. They're not class compositions.

- Discriminant analysis on Age, Gender and Training: Wilks' lambda = 0.744, F(10,206) = 3.29, p = 0.001.
- F1 explains 87.26% of the variance and F2 12.74%. Gender and Training load on F1: male/trained negative, female/untrained positive. Age 50+ is the only age group strongly correlated with F1.

## Each class's favorite headphones (mean ratings, raw scale, digitized from Fig 3 of paper 2, +-0.5)

- **Class 1.** Target 69.8, HP13 66.7, HP7 65.4, HP19 65.1, HP25 64.6, HP14 63.5, HP26 62.8.
  - Least liked: HP18 11.9, LA 13.0, HP30 about 24, HP17 26.9, HP12 29.3.
  - The text lists the top as "Target, HP's 13, 19, 25, 14 and 26" and leaves HP7 out. But both the profile plot and Fig 6 say HP7 belongs: averaging Target + 13 + 7 + 19 + 25 reproduces Fig 6 within 0.1 dB RMS, and the text's set misses by 0.5. So the text is wrong.
- **Class 2.** Target 56.7, HP24 52.8, HP28 49.3, HP4 47.5, HP17 45.7. Then HP25 44.2, HP19 43.8.
  - Least liked: HP22 13.0, HP6 18.4, HP30 23.4, HP2 24.0, HP5 24.4.
  - The low anchor ranked 14th at 38.6.
- **Class 3.** HP13 79.3, HP7 78.5, HP26 76.5, HP2 76.0, HP14 75.3, HP22 74.8, HP27 74.8. The Target is 15th at 67.5.
  - The text's top 5 is 13, 7, 26, 2, 22. HP14, HP22 and HP27 are within my reading error of each other. Fig 6 matches 13, 7, 26, 2, 22 within 0.05 dB.
  - Least liked: LA 23.1, HP18 24.9, HP17 37.5, HP12 41.1, HP4 42.9.
  - The text's "31" in the least-liked lists for Classes 1 and 3 is the low anchor. Fig 6 matches only with LA included.

## Class preference curves (Fig 6 of paper 2): mean error re Harman target, dB, 0 at 500 Hz

- Top 5 for Classes 1 and 2 **includes the Target itself** (a flat 0 curve). That pulls their mean 20% toward zero: Class 1 is Target + HP13, 7, 19, 25 and Class 2 is Target + HP24, 28, 4, 17. I verified this against Appendix 2 to 0.1 dB RMS.
- Class 3's top 5 has no Target: HP13, 7, 26, 2, 22.
- Bottom 5: Class 1 is HP12, 17, 30, LA, 18. Class 2 is HP5, 2, 30, 6, 22. Class 3 is HP12, 4, 17, 18, LA.
- The parenthesized 12k, 15k and 20k values are my extension from Appendix 2 (response minus target, same members). The paper plots only to 10 kHz. They're good to +-3 dB or worse.

| Curve | 20 | 30 | 50 | 70 | 100 | 150 | 200 | 300 | 500 | 700 | 1k | 1.5k | 2k | 3k | 4k | 5k | 6k | 7k | 8k | 10k | 12k | 15k | 20k |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| C1 top5 | -5.3 | -3.6 | -1.3 | 0.0 | 0.6 | 1.0 | 0.9 | 0.7 | 0.0 | 0.1 | 0.0 | 0.0 | 0.3 | 0.5 | -2.0 | -2.2 | -1.5 | -2.3 | -2.8 | 1.6 | (1) | (-2) | (-3) |
| C2 top5 | 3.4 | 3.3 | 3.8 | 4.3 | 5.7 | 6.2 | 5.3 | 1.7 | 0.1 | 0.2 | 0.5 | 1.7 | 0.8 | 1.6 | -0.9 | -1.8 | -0.4 | -1.0 | -2.2 | -0.6 | (2) | (-3) | (1) |
| C3 top5 | -7.2 | -5.5 | -3.0 | -1.8 | -0.6 | 0.6 | 0.8 | 0.1 | -0.0 | -0.5 | 0.7 | 0.3 | 0.6 | 1.5 | -1.0 | -3.0 | -0.6 | -1.4 | -4.3 | 5.5 | (4) | (1) |  |
| C1 bottom5 | 0.6 | 1.5 | 2.9 | 4.0 | 6.1 | 7.3 | 6.5 | 2.6 | 0.0 | 0.4 | 1.0 | 0.2 | -2.1 | -1.9 | -4.4 | -3.7 | -2.9 | -1.9 | -2.0 | -0.8 | (-1) | (-2) |  |
| C2 bottom5 | -3.4 | -3.0 | -1.2 | -0.6 | 0.2 | 0.7 | 0.5 | 0.3 | -0.2 | -0.1 | 1.4 | 1.4 | -0.4 | -0.5 | 0.1 | -3.8 | -1.8 | -2.8 | -6.3 | 3.2 | (1) | (4) |  |
| C3 bottom5 | 1.9 | 2.8 | 3.8 | 4.7 | 6.9 | 7.9 | 7.0 | 2.2 | -0.0 | 0.1 | 0.2 | -0.3 | -1.8 | -1.0 | -5.0 | -4.9 | -2.1 | -3.3 | -2.5 | 0.1 | (-1) | (-2) | (-0) |
| C1 top5, HPs only (13,7,19,25,14), from Appendix 2 | -6.7 | -4.9 | -2.2 | -0.6 | 0.2 | 1.0 | 1.2 | 0.9 | -0.0 | 0.0 | -0.1 | -0.5 | -0.2 | 0.1 | -2.3 | -2.5 | -1.3 | -2.7 | -3.4 | 3.3 | (-1) | (-2) | (-2) |
| C2 top5, HPs only (24,28,4,17,25), from Appendix 2 | 1.9 | 2.6 | 3.7 | 4.4 | 5.9 | 6.4 | 5.5 | 2.0 | 0.0 | 0.2 | 0.5 | 1.7 | 0.5 | 0.9 | -1.6 | -2.3 | -0.4 | -2.7 | -3.9 | -0.6 | (1) | (-2) | (1) |
| Mean of all 30 HPs, from Appendix 2 | -3.3 | -2.4 | -0.6 | 0.6 | 2.0 | 3.0 | 2.8 | 1.1 | -0.0 | -0.0 | 0.2 | -0.2 | -1.2 | -0.4 | -2.3 | -3.8 | -1.2 | -3.5 | -3.8 | 1.3 | (0) | (-1) | (2) |

The last three rows aren't in the paper. I computed them from my Appendix 2 digitization.

The 10 kHz column is the end of each curve and swings a lot from one headphone to the next. For example, Class 3's top-5 mean of +5.5 dB at 10 kHz comes from a few bright endpoints (HP26 +8.9, HP22 +6.9, HP2 +5.5). It's not a stable preference.

## Bass and treble differences between classes

Text claims:
- The differences are "mostly isolated to the bass below 300 Hz".
- Class 1 dislikes 4 dB or more of extra bass.
- Class 2 likes 3 to 6 dB more bass below 300 Hz and dislikes a roll-off below 100 Hz plus extra treble above 1 kHz.
- Class 3 likes 2 to 4 dB less bass below 100 Hz.

What the curves show:
- **Bass.** At 100 to 150 Hz, Class 2's favorites are +5.7 to +6.2 dB (+6 to +8 for the HPs alone). Class 1's are +0.6 to +1.0 and Class 3's -0.6 to +0.6.
- **Sub-bass.** At 20 to 30 Hz the favorites sit at Class 1 -5.3/-3.6, Class 2 +3.4/+3.3 and Class 3 -7.2/-5.5.
- **Mids, 300 Hz to 3 kHz.** All three top-5 curves sit within about +-1.7 dB of target. Class 2's has small bumps at 1.5 kHz (+1.7) and 3 kHz (+1.6). Class 3's has +1.5 at 3 kHz.
- **Treble, 4 to 8 kHz.** All three top-5 curves are 1 to 4 dB below target, and the class spread is small, about 2 dB:
  - Class 1: -2.0 / -2.2 / -1.5 / -2.3 / -2.8 at 4k / 5k / 6k / 7k / 8k
  - Class 2: -0.9 / -1.8 / -0.4 / -1.0 / -2.2
  - Class 3: -1.0 / -3.0 / -0.6 / -1.4 / -4.3
- **Least-liked headphones.** For Classes 1 and 3 these combine a +6 to +8 dB bass bump at 100 to 200 Hz with a 4 to 5 kHz deficit of -4 to -5 dB. For Class 2 they have rolled-off sub-bass (-3.4 dB at 20 Hz), a flat 100 Hz region, +1.4 dB at 1 to 1.5 kHz and a deep 8 kHz notch (-6.3 dB). That fits "dislikes bass roll-off and extra upper mids", but treble alone doesn't separate the classes much.

## Table 4: correlation of class ratings with error metrics (50 Hz to 10 kHz)

| Metric | Class 1 | Class 2 | Class 3 |
|---|---|---|---|
| Slope (signed) | 0.67 | -0.35 | 0.86 |
| Abs. slope | -0.77 | 0.17 | -0.87 |
| Average error | -0.77 | -0.06 | -0.77 |
| Standard deviation | -0.84 | -0.19 | -0.76 |
| Bass/treble balance (positive = more bass) | -0.68 | 0.39 | -0.90 |

The deviation metrics predict Classes 1 and 3 well and Class 2 poorly. The authors put that down to the metrics or to Class 2's noisy, compressed ratings. Signed slope correlates positively for Classes 1 and 3, meaning they prefer less negative tilt (less bass, more treble). For Class 2 the sign flips.

## Small inconsistencies in the papers
- The manufacturer count is 18 in the paper 1 body and Appendix 1, but 19 in its conclusions and in paper 2.
- Conclusions say the target was "preferred to 28 of the 31 models" with "four other models equally preferred", which doesn't add up.
- Paper 2 section 2.1 says each session rated "6 different models". That's right: 6 models plus Target plus LA.
- Paper 1 page 7 has pasted text from the IE paper with different frequency ranges (40 Hz/20 Hz to 10 kHz) and "Table 1". The real AE/OE band is 50 Hz to 10 kHz.
