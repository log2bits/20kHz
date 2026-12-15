# Olive, Welti, Khonsaripour 2017 (IE model Part 1) and Olive et al. 2018 (headphone survey)

Read both PDFs in full, all pages, through the Read tool. No PDF renderer (pdftoppm, mutool, PyMuPDF) is installed, so I only saw figures at the page resolution the Read tool gives (about 900 px per page). Bar values printed inside bars are exact. Everything read off a curve or an error bar is an estimate, with the accuracy stated next to it.

## Big caveat for 20kHz

Both papers measure IEMs in an **IEC 60318-4 (711) coupler** (G.R.A.S. RA0045 with GR0408 nozzle in 2017, 43AG with RA0045 in 2018). Over-ears in 2018 are on a **GRAS 45CA with custom leakage pinnae**. Nothing is on a B&K 5128, and nothing is in "diffuse field removed" form. The Harman IE 2017 target below is a raw 711-coupler curve. To use it in 20kHz it has to go through the same 711 -> 5128 conversion as everything else, and the 711's 8 to 10 kHz resonance and insertion-depth sensitivity make the top octave unreliable (the authors say so themselves and cut the model off at 10 kHz).

---

# Paper 1: AES Convention Paper 9840 (143rd, Oct 2017)

"A Statistical Model That Predicts Listeners' Preference Ratings of In-Ear Headphones: Part 1, Listening Test Results and Acoustic Measurements." Won the convention's best peer-reviewed paper award. 12 pages. Part 1 has **no model equation**. The model is in Part 2 (Convention paper, same convention), which is not in `docs/papers/`.

## Listeners

| Item | Value |
| --- | --- |
| Count | 71 Harman employees (Novi, MI and Northridge, CA) |
| Trained | 36. Normal audiometric hearing, passed level 8 on all tasks of "Harman How to Listen" |
| Untrained | 35. No self-reported hearing loss |
| Sex | 82% male |
| Age | 20 to 59, median 35, SD 5 (as printed, SD 5 looks too small for that range) |
| Pay | All paid |

## Method

| Item | Value |
| --- | --- |
| Method | Virtual headphone method. Each IEM's measured magnitude response (minimum phase) is simulated over one replicator IEM with an FIR filter. Double blind |
| Validation of virtual method | Earlier paper [13] got r = 0.98 between ratings of real and virtualized IEMs |
| Replicator | **Sennheiser Momentum M2IEi**, with a MEMS mic in its sound port to check leakage at the start and end of each test. Listeners reinserted until sealed |
| Match accuracy | +-1 dB up to 12 kHz. No aggressive EQ above 12 kHz (coupler errors, ear canal variation, replicator output drops above 15 kHz) |
| Measurement rig | G.R.A.S. RA0045 externally polarized coupler, GR0408 nozzle, IEC 60318-4. Standard downward force to hold insertion depth (affects ~10 kHz resonance). L and R averaged |
| Scale | 100-point preference scale, MUSHRA-style multiple stimulus with hidden reference (replicator EQ'd to Harman IE target) and a low anchor. Semantic labels: 50-70 "Neutral to Like", 30-49 "Dislike to Neutral", 16-29 "Strongly Dislike to Dislike" |
| Software | Custom MAX/MSP app |
| Programs | Steely Dan "Cousin Dupree", Jennifer Warnes "Bird on a Wire", Stu Phillips "Battlestar Galactica theme". 10-20 s loops. Picked in a pilot [8] as the most discriminating of 10 programs |
| Levels | Loudness matched with ITU-R BS.1770-4, checked by ear. 82 dB equivalent diffuse-field level (slow, C-weighted) |
| Design | 5 tests in 2 sessions on separate days (2 tests then 3), 30-40 min each. Each test: 8 headphones (incl. Target and low anchor) x 3 programs x 2 observations = 6 trials |
| Ratings | 240 per listener, 17,040 total |
| Stats | Per-test repeated-measures ANOVA, Headphone (8) x Program (3) x Trained (2), alpha 0.05 |

## Headphones

30 models, 19 brands, $26 to $1000, single and multi-way dynamic and BA. The paper **never maps HP codes to product names**. Appendix 1 lists the 30 models alphabetically, and the HP numbering (HP1-HP29) follows rating order inside each test, so the alphabetical list gives no clue to which is which.

Count check: HP1 to HP29 is 29 products, plus Target, Target 2 and the low anchor. The appendix lists 30 models including the Sennheiser Momentum M2IEi, which is the replicator. My guess is the M2IEi is one of the HPs too (or the list counts the replicator), but the paper doesn't say. The low anchor's response in Appendix 2 looks like a real product (bass heavy, -8 dB around 3 kHz), but it's not identified either.

### Appendix 1, the 30 models (alphabetical, as printed)

| Brand / model | Drivers | Price |
| --- | --- | --- |
| AKG H300 | D | N/A |
| AKG K3003 (Reference filter) | 1 D + 2 BA | $1,000 |
| AKG N20 | D | $130 |
| AKG Y20 | D | $30 |
| Audio-Technica ATH-CKR10 | D | $202 |
| B&O BeoPlay H3 | D | $150 |
| B&W C5 S2 | D | $180 |
| Beats urBeats | D | $63 |
| Beyerdynamic iDX 160iE | D | $134 |
| Bose QuietComfort 20 | D | $300 |
| Bose SoundSport | D | $100 |
| Etymotic ER4P | BA | $200 |
| Flare (Flare Audio) | D | $250 |
| Focal Sphear | D | $149 |
| HIFIMAN RE-400 | D | $79 |
| JBL Synchros S100 | D | N/A |
| Klipsch R6 | D | $79 |
| LG/HK HBS-1100 BT | D | N/A |
| Philips TX2 | D | $40 |
| PSB M4U-4 | D + BA | $300 |
| RHA MA750i | D | $130 |
| Sennheiser IE80 | D | $308 |
| Sennheiser Momentum M2IEi | D | $100 |
| Shure SE215 | D | $100 |
| Shure SE535 | 3 micro drivers | $500 |
| Shure SE846 (Neutral setting) | 4 micro drivers | $990 |
| Sony MDR-7550 | D | $230 |
| Sony XBA-H1 | D + BA | $97 |
| Soul by Ludacris | D | $90 |
| Symphonized NRG 2.0 | D | $26 |

### Mean preference ratings (Fig. 2), all 71 listeners

Means are the numbers printed inside the bars, so they're exact. The 95% CI half-widths are my reads of the error bars on a small figure, good to about +-1 point. Most are +-1.5 to +-2.5, which fits ~426 ratings per item with an SD near 20. Two bars (HP14, HP17) have clearly wider bars. "Fig. 5 value" is the rounded value the paper's Fig. 5 legend gives, where it differs.

| Test | Item | Mean | 95% CI half-width (est.) | Fig. 5 value | Error shape vs target, read from Appendix 2 (+-2 to 3 dB) |
| --- | --- | --- | --- | --- | --- |
| 1 | Target | 70.3 | ~2 | 68 (avg) | 0 by definition |
| 1 | HP1 | 59.2 | ~2 | 59 | -3 at 20 Hz to +3 at 200 Hz, ~0 mids, -5 near 6 kHz |
| 1 | HP2 | 52.1 | ~2 | 52 | ~0 bass, +3 near 300 Hz, -8 near 8 kHz |
| 1 | HP3 | 39.3 | ~2.5 | | ~0 to 3 kHz, -6 dip 5-6 kHz, big rise above 10 kHz |
| 1 | HP4 | 38.3 | ~2 | | +2 to +4 bass and low mids, -9 near 5 kHz |
| 1 | HP5 | 35.4 | ~2 | | +4 around 200-300 Hz, down to -7 at 3-4 kHz |
| 1 | Low anchor | 21.9 | ~1.5 | 19.6 (avg of 5) | +4 bass, down to -8 near 3 kHz |
| 1 | HP6 | 17.4 | ~1.5 | 17 | +6 at 200 Hz, -12 near 5 kHz |
| 2 | Target | 66.4 | ~2 | | |
| 2 | HP7 | 56.3 | ~2 | | +2 to +3 low mids, otherwise near flat |
| 2 | HP8 | 53.1 | ~2.5 | 53 | -8 at 20 Hz to +3 at 200 Hz, -5 near 5 kHz |
| 2 | HP9 | 49.3 | ~2 | 49 | -5 at 20 Hz, +2 at 200 Hz, small dips |
| 2 | HP10 | 48.2 | ~2.5 | | -8 at 20 Hz, ~0 mids, -8 at 5-6 kHz |
| 2 | HP11 | 39.9 | ~2.5 | 39.9 | -9 at 20 Hz, +1 at 300 Hz, -10 near 8 kHz |
| 2 | HP12 | 35.8 | ~2.5 | 35.8 | -3 at 20 Hz, ~+1 mids, -8 near 8 kHz |
| 2 | Low anchor | 14.9 | ~2 | | |
| 3 | Target | 70.2 | ~2 | | |
| 3 | HP13 | 61.0 | ~1.5 | 61 | -3 at 20 Hz, +3 at 200 Hz, near flat above |
| 3 | HP14 | 50.2 | **~6** | | -6 at 20 Hz, +2 at 300 Hz, -8 near 4 kHz |
| 3 | HP15 | 46.1 | ~2 | | -8 at 20 Hz (steep bass rolloff), ripple above |
| 3 | HP16 | 40.0 | ~2 | | -3 bass, -15 dip near 6 kHz |
| 3 | HP17 | 31.0 | **~5** | 31 | +5 bass and low mids, -12 near 3 kHz |
| 3 | HP18 | 29.4 | ~2 | 29 | +6 bass, down to -5 at 2-4 kHz |
| 3 | Low anchor | 21.7 | ~1.5 | | |
| 4 | Target | 67.2 | ~2 | | |
| 4 | HP19 | 51.1 | ~2 | 51 | -6 at 20 Hz, +2 mids, -10 near 9 kHz |
| 4 | HP20 | 50.6 | ~1.5 | | -3 at 20 Hz, ~0, -13 near 8 kHz |
| 4 | HP21 | 42.5 | ~2.5 | | -12 at 20 Hz rising to 0 at 300 Hz, +2 at 2 kHz |
| 4 | HP22 | 39.0 | ~1.5 | | -3 bass, +2 low mids, -10 dips at 6-8 kHz |
| 4 | HP23 | 38.4 | ~1.5 | | -1 at 20 Hz, +5 at 200 Hz, -5 at 2-3 kHz |
| 4 | HP24 | 25.7 | ~1.5 | 26 | +8 at 20 Hz, about -5 at 2 kHz |
| 4 | Low anchor | 18.6 | ~1 | | |
| 5 | Target | 66.2 | ~2 | | |
| 5 | Target 2 | 65.8 | ~2 | | ~+1 dB nearly everywhere, "a slightly modified version of the Target" |
| 5 | HP25 | 50.5 | ~1.5 | | +2 bass, +5 at 200 Hz, then ~-2 with peaks |
| 5 | HP26 | 45.5 | ~1.5 | 45.5 | +1 bass, +5 at 200 Hz, -10 near 3 kHz |
| 5 | HP27 | 41.9 | ~1.5 | | 0 bass, +4 at 200 Hz, -11 near 3 kHz |
| 5 | HP28 | 37.6 | ~2 | | -11 at 20 Hz, ~0 mids, -11 near 4-5 kHz |
| 5 | Low anchor | 20.7 | ~1.5 | | |
| 5 | HP29 | 16.3 | ~1.5 | 16 | -8 at 20 Hz, +4 at 200 Hz, -18 near 4 kHz |

Pattern in the error shapes: the top products are within a few dB to ~5 kHz. The worst ones combine a +4 to +6 dB low-mid bump around 200 Hz with a -10 to -18 dB hole at 3 to 5 kHz (too dark), or a -10 dB bass shortfall with a treble dip.

Each test has its own Target and low anchor, so ratings aren't strictly on one shared scale across tests. Target ranged 66.2 to 70.3 and low anchor 14.9 to 21.9. If you pool all 29, normalizing per test (e.g. subtract that test's Target, or rescale Target to anchor) is worth trying.

### Trained vs untrained

| Test | Untrained mean (all HPs) | Trained mean |
| --- | --- | --- |
| One | 47.3 | 35.7 |
| Two | 50.3 | 40.4 |
| Three | 47.7 | 39.6 |
| Four | 47.6 | 35.3 |
| Five | 48.3 | 37.9 |

- Untrained rate everything about **10.4 points higher** on average. Training is significant in every test (F = 18.6 to 110.7, p < 0.0001).
- Headphone x Training interaction is small but significant in all 5 tests (F = 3.75 to 11.4). In Test Five it's mostly HP28.
- Untrained listeners discriminate less among mediocre products (HP26 to HP28 nearly flat for them).
- Both groups put the Target first in every test, and their rank orders are similar in most tests.
- Fig. 4 (Test Five split by group), read off the plot to about +-2 points:

| Item | Untrained | Trained |
| --- | --- | --- |
| Target | ~69 | ~63 |
| Target 2 | ~68 | ~64 |
| HP25 | ~57 | ~45 |
| HP26 | ~50 | ~41 |
| HP27 | ~48 | ~36 |
| HP28 | ~48 | ~28 |
| HP29 | ~27 | ~15 |
| Low anchor | ~21 | ~13 |

### ANOVA (Table 2)

| Test | Headphone F | Trained F | Program F (p) | HP x Trained F | HP x Program F (p) |
| --- | --- | --- | --- | --- | --- |
| One | 435.2 | 96.14 | 1.88 (0.153) | 11.4 | 4.07 (<0.0001) |
| Two | 271.53 | 80.11 | 2.62 (0.074) | 11.2 | 4.18 (<0.0001) |
| Three | 91.29 | 18.56 | 8.56 (0.648, as printed) | 8.59 | 0.75 (0.729) |
| Four | 271.37 | 110.68 | 0.97 (0.38) | 3.75 | 3.9 (<0.0001) |
| Five | 408.46 | 86.94 | 1.13 (0.325) | 6.87 | 2.12 (0.009) |

Program main effect is never significant. HP x Program is small but significant in 4 of 5 tests.

## Harman IE target (2017), digitized

Source: the "Target" panel in Appendix 2 (page 10), cross-checked with the heavy black line in Fig. 5. Raw 711-coupler level, as plotted (absolute dB on the paper's axis, which is arbitrary). The third column is relative to 500 Hz, which is the useful one.

**Accuracy:** the panel is about 250 px wide for -70 to +10 dB, so one pixel is roughly 0.5 dB. Line width and my reading add more. Call it **+-1.5 dB from 100 Hz to 2 kHz, +-2 to 3 dB at the 3 kHz peak and in the 5-10 kHz shelf**, and frequency placement of the peak +-15%. Above 10 kHz the plotted target falls off a cliff (it's cut, not a real target), so 12 to 20 kHz values are meaningless. For a better target, use the later published Harman IE 2017v1/v2 data or the 5128 Harman paper in `docs/papers/` rather than this digitization.

| Hz | Plotted dB (est.) | Re 500 Hz |
| --- | --- | --- |
| 20 | -28 | +8.5 |
| 30 | -28 | +8.5 |
| 50 | -29 | +7.5 |
| 70 | -30.5 | +6 |
| 100 | -32 | +4.5 |
| 150 | -34 | +2.5 |
| 200 | -35.5 | +1 |
| 300 | -36.5 | 0 |
| 500 | -36.5 | 0 |
| 700 | -36 | +0.5 |
| 1k | -35 | +1.5 |
| 1.5k | -32 | +4.5 |
| 2k | -28 | +8.5 |
| 3k | -24 | +12.5 (peak near 2.7-3 kHz) |
| 4k | -25 | +11.5 |
| 5k | -27 | +9.5 |
| 6k | -28 | +8.5 |
| 7k | -28.5 | +8 |
| 8k | -29 | +7.5 |
| 10k | -30 | +6.5 |
| 12k | about -60 (cut) | not usable |
| 15k | off plot | not usable |
| 20k | off plot | not usable |

Shape in words: about +8 to +9 dB bass shelf below 50 Hz, easing down to the 300 to 700 Hz floor, a ~12 dB ear-gain peak near 3 kHz, then a fairly flat shelf about 7 to 9 dB above the mids out to 10 kHz.

## Model and mean error

Part 1 has no equation. It only says preference falls as the error curve grows and that "magnitude, slope, frequency and bandwidth" of deviations may matter. The 2018 survey (below) describes the IE and AE/OE models: up to three predictors, **absolute mean error, standard deviation of the error, and the absolute value of the slope of the error curve**, with error = headphone minus Harman target, **20 Hz to 10 kHz only**. So yes, the mean error is used as an absolute value (and so is the slope). IE model r = 0.91 against measured ratings.

From memory, not from these PDFs, so check against Part 2 before relying on it: the IE model is usually quoted as Pref = 100.0795 - 8.5 x SD(error) - 6.796 x |slope| - 3.475 x |mean error|, and the AE/OE model as 114.49 - 12.62 x SD - 15.52 x |slope|, with slope from a log-frequency regression of the error.

---

# Paper 2: AES Convention Paper 10048 (145th, Oct 2018)

"A Survey and Analysis of Consumer and Professional Headphones Based on Their Objective and Subjective Performances." Olive, Khonsaripour, Welti. Abstract and precis reviewed, full manuscript not peer reviewed. 13 pages.

## Sample

| Item | Value |
| --- | --- |
| Headphones | 156 models, 47 brands, $6 to $4000 (median $150, SD $593) |
| Categories | Around-ear (AE) 78, on-ear (OE) 22, in-ear (IE) 56. No earbuds |
| AE split | 53 closed, 25 open in Sec. 2. Elsewhere 56 closed and 25 open (Fig. 3, 4) |
| Transducers | 143 dynamic, 7 planar, 2 electrostatic, 2 BA, 4 hybrid |
| Class (AE only) | 32 professional, 49 consumer |
| ANC (AE only) | 14 ANC, 67 non-ANC |
| Bias | Picked for research and benchmarking, often as best or worst in class or as popular sellers. 34% Harman brands (H/K, JBL, AKG) |
| Extra entries | Fig. 1 shows AE n = 82, OE n = 21, IE n = 67. The text says 11 extra measurements of products with alternate filters or settings are included |
| Rigs | Over and on-ear: GRAS 45CA with custom leakage pinnae. IE: GRAS 43AG with GR0408 nozzle, IEC 60318-4. Both with RA0045 ear simulator. 48 log-spaced points, 20 Hz to 20 kHz |
| Ratings | All **predicted** by the IE and AE/OE models, not listened to |

**No table lists individual headphones or their scores.** The paper only shows scatterplots (preference vs price) without labels, and names no model. The only individual detail is that the two top-rated AE headphones cost $80 and $299.

## Predicted preference distribution

| Category | Mean | SD | Range read from Fig. 2 (+-5 points) |
| --- | --- | --- | --- |
| AE | 53.5 | 23.8 | about -35 to 95 |
| IE | 46.4 | 17.4 | about 0 to 78 |
| OE | 32.4 | 28.2 | about -35 to 77 |
| AE open back | 61.2 (66 in the conclusions) | 12.3 | |
| AE closed back | 47.4 | 25.4 | |
| AE professional | 61.4 | 16 | |
| AE consumer | 47.9 | 27 | |

Differences between AE, IE and OE are significant (Mann-Whitney, 5%). Open > closed (U = 366, p <= 0.05). Pro > consumer (U = 572, p = 0.04). Predicted scores go below 0 because the model is linear and unbounded. The spread narrows as price goes up.

Average error vs Harman target by category (Fig. 1, normalized at 500 Hz):
- AE: about +2 dB at 100-300 Hz, about -4 dB at 3-8 kHz.
- OE: upper-bass bump over 3 octaves centered at 150 Hz, -4 to -5 dB dip at 4-10 kHz.
- IE: **+4 dB over 3 octaves centered at 200 Hz, broad -4 to -6 dB dip from 1 to 9 kHz.**

RMSD of responses (Table 2): AE 3.7 dB (4.9 below 100 Hz), OE 3.6 (4.2), IE 3.4 (4.0). Breebaart 2017's numbers: AE 3.6 (5.1), OE 3.8 (7), IE 3.8 (4.7).

## Correlation with price

| Type | r | chi-square | p |
| --- | --- | --- | --- |
| AE | 0.23 | 4.23 | 0.04 (only significant one) |
| OE | 0.22 | 2.05 | 0.33 |
| IE | 0.18 | 2.05 | 0.15 |

Sec. 6.1 restates these as 0.23, 0.21 and 0.19. Of the three model predictors, |slope| correlates most with price, r = -0.23 to -0.26 (pricier ones have flatter error slope). The earlier listening tests had r = 0.11 (IE) and 0.13 (AE/OE) between price and **measured** listener preference (footnote 1).

## Correlation with review organizations (Fig. 10)

Pearson r between predicted preference and each outlet's sound score. Bar labels, exact.

| Source | n | r |
| --- | --- | --- |
| Consumer Reports, overall rating | 25 | 0.75 |
| Consumer Reports, sound quality | 25 | 0.67 |
| Sound & Vision | 17 | 0.61 |
| Rtings, frequency response score | 38 | 0.55 |
| Rtings, sound score | 43 | 0.54 |
| CNET | 16 | 0.24 |
| PC Magazine | 42 | 0.17 |

Average across five outlets r = 0.50. Sec. 6.3 says PC Magazine r = 0.11, which contradicts the 0.17 in the figure and Sec. 5.7. All are sighted reviews except Rtings, which scores from measurements. Reviews were pulled in July 2018.

## Diffuse-field and free-field targets scored by the models (Fig. 9)

| Target applied | AE/OE model | IE model |
| --- | --- | --- |
| Diffuse field (Moller) | 85.5 | 50.0 |
| Free field | 63.5 | 37.1 |
| Diffuse field (Moller & Hammershoi) | 53.8 | 33.9 |

The text's IE sentence assigns 37.1 to "the other DF" and 33.9 to FF, the reverse of the figure's color order. Read the figure as authoritative with some doubt. Fig. 8: DF and FF have far less bass below 200 Hz than Harman AE/OE and more at 1.5-4 kHz. From 3.5-10 kHz, FF and Moller DF are 2.5 dB below Harman, the other DF 2 dB above.

## Inconsistencies noticed

- Open-back mean 61.2 in Sec. 5.3 vs 66% in Conclusions.
- Closed-back n 53 (Sec. 2) vs 56 (Sec. 5.3, figs).
- PC Mag r 0.17 vs 0.11.
- Price r values differ slightly between Table 1 and Sec. 6.1.
- Paper 1 Table 2, Test Three Program F = 8.56 with p = 0.648 can't both be right.
