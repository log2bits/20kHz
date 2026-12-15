# Preferred bass/treble spread and audibility of response errors

Notes from four papers, read in full (every page, figures included). Numbers printed in the paper are marked **(text)** or **(printed on bar)**. Numbers I read off a plot are marked **(digitized)** with an accuracy estimate.

Accuracy legend for digitized values:
- Bar charts with the value printed on the bar: exact to the printed digit.
- Error bars and line plots in the Harman papers: about +-0.3 dB (CI bars) and +-0.5 to 1 dB (Fig. 14 points).
- Buecklein (1962, scanned, low resolution): about +-10 percentage points. With 10 listeners the true resolution is 10% steps anyway.

---

## 1. Olive & Welti 2015, "Factors that Influence Listeners' Preferred Bass and Treble Balance in Headphones"

AES 139th Convention, paper 9382, 12 pages.

### Setup

| Item | Value |
| --- | --- |
| Listeners | 249, 89% male (n=222), 11% female (n=27) |
| Age | 18 to 70, median 32, SD 11.5. Female median 25 (SD 10), male median 33 (SD 11.5) |
| Experience (self-reported, total) | None 19%, Little 19%, Medium 32%, A lot 30% |
| Experience by gender | None 33% F vs 17% M, Little 22% vs 19%, Medium 15% vs 34%, A lot 30% vs 30% |
| Hearing | Only Harman trained listeners screened for normal audiometric hearing. Everyone else unscreened |
| Headphone | Sennheiser HD518 (open), 10 matched pairs |
| Baseline | HD518 EQ'd at DRP (GRAS 45CA, KB0071 pinna, RA0045 ear sim) to the *flat in-room* response of a Revel F208 in the Harman reference room. This baseline is the Harman 2013 "flat room" curve (DRP), with no bass shelf and no tilt |
| Method | Method of adjustment on an iPad, two endless wheels (no markers), random start, 0.25 dB steps |
| Bass filter | 2nd-order low shelf, 105 Hz, range -5 to +15 dB |
| Treble filter | 2nd-order high shelf, 2.5 kHz, range -10 to +5 dB |
| Filter Q | Not stated. Fig. 2 shape (digitized): bass shelf is at full gain below ~50 Hz, about half gain near 105 Hz, near 0 by ~300 Hz. Treble shelf is very gradual: the -10 dB setting is about -1 dB at 1 kHz, -5 dB near 4 kHz, -8 dB at 10 kHz, -9.5 dB at 20 kHz. Consistent with Q around 0.5 to 0.7 (my estimate, +-0.2) |
| Programs | ES (Estelle/Kanye "American Boy", hip hop), JW (Jennifer Warnes "Bird on a Wire"), SD (Steely Dan "Cousin Dupree"), 15-20 s loops |
| Level | 82 dB(C) slow |
| Trials | 3 programs x 5 repeats = 15 per listener, ~15 min |
| Stats | MANOVA, factors program, experience (4), gender, country (4), age (4 in model, 5 in Fig. 9) |

### Listener groups (Table 2, text)

| Group | Country | n | M / F % | Median age | Age SD | None | Little | Medium | A lot |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Harman NR | USA | 9 | 78 / 22 | 39.4 | 10.4 | 0% | 11% | 22% | 67% |
| Harman FH | USA | 24 | 83 / 17 | 36.0 | 12.9 | 29% | 13% | 17% | 42% |
| Harman KB | Germany | 72 | 93 / 7 | 38.0 | 9.1 | 33% | 26% | 25% | 15% |
| Harman SZ | China | 20 | 80 / 20 | 31.5 | 6.0 | 10% | 35% | 5% | 50% |
| Citrus College | USA | 24 | 75 / 25 | 23.0 | 6.0 | 21% | 25% | 38% | 17% |
| LMU | USA | 15 | 93 / 7 | 21.0 | 6.0 | 0% | 20% | 80% | 0% |
| Harris Institute | Canada | 48 | 90 / 10 | 23.0 | 6.0 | 8% | 8% | 31% | 52% |
| JBL Dealers | Varied | 37 | 100 / 0 | 40.0 | 9.3 | 11% | 14% | 51% | 24% |
| Total | | 249 | 89 / 11 | | | 19% | 19% | 32% | 30% |

Country medians in text: Germany 38, Canada 23, USA 30, China 31.5. Germans had 59% with little or no experience.

### ANOVA main effects (Table 3, text)

| Factor | Bass F; p | Treble F; p |
| --- | --- | --- |
| Experience | 7.2; <.0001 | 7.1; <.0001 |
| Gender | 18; <.0001 | 77.0; <.0001 |
| Program | 11.8; <.0001 | 1.3; .26 (not significant) |
| Age category | 19.1; <.0001 | 4.6; <.0012 |
| Listening group | 8.3; <.0001 | 21.9; <.0001 |

### Mean preferred shelf gains, relative to the flat-room DRP baseline

All values printed on the bars unless noted. 95% CIs are drawn but not printed. I give my read of the CI half-width.

| Grouping | Level | n | Bass dB | Treble dB | CI half-width (digitized) |
| --- | --- | --- | --- | --- | --- |
| All | all | 249 | **+6.44** (text; conclusion says 6.6) | **-1.41** (conclusion says -1.4) | bass ~0.1, treble ~0.15 |
| Program | ES | 249 | 6.46 | -1.48 | ~0.2 |
| Program | JW | 249 | 5.80 | -1.22 | ~0.2 |
| Program | SD | 249 | 7.07 | -1.53 | ~0.2 |
| Gender | Male | 222 | 6.5 | -1.2 | ~0.15 |
| Gender | Female | 27 | 5.6 | -3.1 | ~0.45 bass, ~0.5 treble |
| Experience | None | ~19% | 7.00 | -1.11 | ~0.3 |
| Experience | Little | ~19% | 6.86 | -1.32 | ~0.3 |
| Experience | Medium | ~32% | 6.40 | -1.37 | ~0.25 |
| Experience | A lot | ~30% | 5.88 | -1.71 | ~0.25 |
| Age | 15-25 | not given | 7.3 | -1.1 | ~0.25 |
| Age | 26-35 | not given | 6.5 | -1.6 | ~0.25 |
| Age | 36-45 | not given | 5.8 | -1.7 | ~0.3 |
| Age | 46-55 | not given | 5.7 | -1.7 | ~0.4 |
| Age | 56+ | 11 | 5.0 | -0.6 | ~0.8 bass, ~0.5 treble |
| Country | Canada | 48 | 6.7 | -1.0 | ~0.3 |
| Country | China | 20 | 6.6 | -1.6 | ~0.5 |
| Country | USA | ~72 (+ some dealers) | 6.6 | -1.3 | ~0.3 |
| Country | Germany | 72 | 5.9 | -1.9 | ~0.3 |
| Group | Harman NR | 9 | 6.0 | -3.4 | ~0.8 bass, ~0.8 treble |
| Group | Harman FH | 24 | 5.5 | -2.0 | ~0.5 |
| Group | Harman KB | 72 | 5.9 | -1.9 | ~0.3 |
| Group | Harman SZ | 20 | 6.6 | -1.6 | ~0.5 |
| Group | Citrus College | 24 | 7.5 | **+0.6** | ~0.4 |
| Group | LMU | 15 | 7.1 | -2.3 | ~0.6 |
| Group | Harris Institute | 48 | 6.7 | -1.0 | ~0.3 |
| Group | JBL Dealers | 37 | 6.8 | -1.1 | ~0.3 |

Notes from the text:
- Text says Harman FH and NR gave "the lowest preferred bass (5.5 dB) and treble (-3.4 dB)". On the chart, 5.5 is FH's bass and -3.4 is NR's treble.
- Students wanted "as much as 2 dB more bass and 4 dB more treble" than other groups (Citrus +0.6 vs NR -3.4).
- Females: "about 1 dB less bass and almost 2 dB less treble" than males, even though they were younger and less experienced.
- Experience: "A lot" vs "None" is 1.1 dB less bass and 0.6 dB less treble.
- Age: 15-25 vs 56+ is 2.3 dB more bass. 15-25 vs 46-55 is 1.6 dB more bass and 0.6 dB more treble. 56+ wanted the least bass and the most treble (possibly compensating for hearing loss, not controlled).
- Germany ~0.5 dB less bass and treble than the others, confounded with age and experience.

### Spread across listeners

**Paper 1 does not report a per-listener SD, range or histogram.** Every figure is a mean with a 95% CI. The only way to get spread is to back out an SD from the CI widths, which is shaky.

Back-calculation, assuming the CI was computed over all trials (n listeners x 15) as SD x 1.96 / sqrt(N):

| Subgroup | Trials | CI half-width read | Implied SD (dB) |
| --- | --- | --- | --- |
| Male, bass | 3330 | ~0.12 | ~3.5 |
| Male, treble | 3330 | ~0.12 | ~3.5 |
| Female, bass | 405 | ~0.45 | ~4.5 |
| Female, treble | 405 | ~0.5 | ~5 |
| Age 56+, bass | 165 | ~0.8 | ~5 |

If instead the CIs were over listener means, the implied SD would be ~1 to 1.5 dB, which is far below what paper 2 measured directly (4.7 dB bass between listeners). So I trust the trial-level reading. Treat these as **SD about 3.5 to 5 dB for both shelves, including within-listener repeat noise**, with maybe +-1 dB on the estimate itself.

### Fig. 12 comparison (printed on bars)

| Study | Playback | Bass dB | Treble dB |
| --- | --- | --- | --- |
| Olive & Welti 2015 (n=249) | Headphone | 6.6 | -1.41 |
| Olive et al. 2014 [paper 2] (n=11) | Headphone | 4.8 | -4.4 |
| Olive et al. 2014 [paper 2] | Loudspeaker | 6.6 | -2.4 |

The 2015 panel wanted +1.8 dB more bass and +3 dB more treble than the 2013 panel. The authors blame a younger, less trained panel.

### Fig. 13 target curves (DRP, GRAS 45CA)

Three curves: the flat-room baseline (green dashed), the 2013 Harman target (solid), and the 2015 target (red dotted). Digitized at about +-1 dB:

| Freq | Flat-room baseline | 2013 target | 2015 target |
| --- | --- | --- | --- |
| 20-50 Hz | ~0 | ~+5 | ~+6.5 |
| 100 Hz | ~0 | ~+4 | ~+5.5 |
| 200 Hz | ~0 | ~+1 | ~+1.5 |
| 1 kHz | ~+2 | ~+2 | ~+2.5 |
| ~3 kHz peak | ~+15 | ~+13 | ~+14.5 |
| 10 kHz | ~+6 | ~+3 | ~+4.5 |

The 2015 curve sits about 1.5 dB above the 2013 curve in the bass and about 1.5 to 3 dB above it in the treble. That matches the shelf difference.

---

## 2. Olive, Welti & McMullin 2013, "Listener Preferences for In-Room Loudspeaker and Headphone Target Responses"

AES 135th Convention, paper 8994, 16 pages. This is the study the 2013 Harman over-ear target comes from.

### Setup

| Item | Value |
| --- | --- |
| Listeners | 11 (8 M, 3 F), age 23 to 53, median 34, SD 10.1 |
| Training | 8 trained Harman staff (normal audiograms, level 8+ in Harman How to Listen). 3 untrained externals aged 21-30 (a pro bass player and two junior film recording engineers). Section 3.2.4 says *four* untrained (IDs 359, 400, 401, 402), so the paper contradicts itself |
| Headphone | Sennheiser HD 800. Reseat SD on GRAS 45CA never above 3 dB from 20 Hz to 5 kHz over 8 reseats |
| Loudspeaker | Revel Performa F208 pair, Harman reference room (7.32 x 6.4 x 2.74 m, RT60 ~0.4 s), EQ'd flat in-room (9-mic average) |
| Headphone baseline | HD 800 EQ'd at DRP (GRAS 45CA, KB0071) to the flat in-room loudspeaker response. Fit good to 9 kHz |
| Filters | Same as paper 1: 2nd-order low shelf 105 Hz (-5 to +15 dB), 2nd-order high shelf 2.5 kHz (-10 to +5 dB), 0.25 dB steps |
| Controls | Griffin PowerMate endless knobs, random start, dead zones at the range ends |
| Level | 82 dB(C) slow, matched between speakers and headphones |
| Programs | JW, SD, ES (same as paper 1) |
| Trials | 3 programs x 9 repeats = 27 per task, 5 tasks (4 single-parameter + 1 two-parameter), 2 playback modes = 270 per listener |

### Single-parameter tasks (Fig. 9 and 10)

Task definitions:

| Task | Adjusted | Fixed |
| --- | --- | --- |
| Bass 1 | bass | treble 0 dB |
| Bass 2 | bass | treble -4 dB |
| Treble 1 | treble | bass +6 dB |
| Treble 2 | treble | bass +2 dB |

Means, all listeners (Fig. 9, digitized +-0.5 dB, deltas from text):

| Task | Loudspeaker | Headphone | Text |
| --- | --- | --- | --- |
| Bass 1 | ~8.9 | ~6.7 | speakers +2.2 dB more bass |
| Bass 2 | ~6.9 | ~6.2 | lowering fixed treble by 4 dB lowered bass 2 dB on speakers, only 0.5 dB on headphones |
| Treble 1 | ~-0.8 | ~-3.7 | speakers +2.7 dB |
| Treble 2 | ~-0.3 | ~-3.3 | speakers +3 dB. Lowering fixed bass from 6 to 2 *raised* treble 0.5 dB |

By training (Fig. 10, printed on bars):

| Task | HP trained | HP untrained | LS trained | LS untrained |
| --- | --- | --- | --- | --- |
| Bass 1 | 7.3 | 6.6 | 7.5 | 10.5 |
| Bass 2 | 6.3 | 6.2 | 5.3 | 9.8 |
| Treble 1 | -4.0 | -2.0 | -1.4 | 0.8 |
| Treble 2 | -3.5 | -2.2 | -1.3 | 2.7 |

Pooled over playback modes, untrained wanted +2.2 (Bass 1), +1.1 (Bass 2), +2.1 (Treble 1), +2.7 (Treble 2) dB more. On headphones only, untrained wanted *less* bass (-0.7, -0.1 dB) but still more treble.

### Two-parameter task (both knobs at once), the main result

| Condition | Bass mean | Bass SD | Treble mean | Treble SD | Bass minus treble |
| --- | --- | --- | --- | --- | --- |
| Loudspeaker | **+6.6** | **5.9** | **-2.4** | **4.5** | 9.0 |
| Headphone | **+4.8** | **5.0** | **-4.4** | **3.4** | 9.2 |

All text values. The SD is over trials (11 listeners x 3 programs x 9 repeats = 297), so it includes within-listener noise. The Fig. 11 CIs (about +-0.5 dB) fit that.

By training (Fig. 12, 13, printed on bars):

| Condition | Trained bass | Trained treble | Untrained bass | Untrained treble |
| --- | --- | --- | --- | --- |
| HP + LS pooled | 4.7 | -4.4 | 8.3 | -0.8 |
| Headphone | 4.6 | -4.8 | 5.4 | -3.4 |
| Loudspeaker | 4.9 | -4.0 | 11.2 | 1.8 |

Text: on headphones, untrained +0.8 dB bass and +1.4 dB treble vs trained. On speakers, +6.3 and +5.8.

Program effect was not significant here. Range across programs: speakers 2 dB bass, 0.6 dB treble. Headphones 0.8 dB bass, 0.3 dB treble.

### Per-listener means (Fig. 14, digitized, +-0.5 to 1 dB)

| Listener | Trained? | HP bass | HP treble | LS bass | LS treble |
| --- | --- | --- | --- | --- | --- |
| 1 | yes | 5.0 | -7.8 | 4.0 | -7.0 |
| 4 | yes | 0.5 | -6.2 | -2.0 | -5.0 |
| 53 | yes | 13.8 | -0.5 | 12.8 | -3.5 |
| 58 | yes | -0.5 | -8.0 | 1.5 | -7.5 |
| 345 | yes | 2.5 | -6.0 | 7.3 | -1.8 |
| 346 | yes | 0.2 | -6.0 | -3.0 (text) | -8.8 (text) |
| 357 | yes | 10.0 | 0.3 | 6.3 | 0.0 |
| 359 | no | 6.0 | -3.5 | 12.0 | 2.2 |
| 400 | no (bass player) | 10.0 | -5.7 | 14.1 (text) | 1.5 |
| 401 | no | 4.5 | -2.0 | 10.0 | 1.6 |
| 402 | no | 2.0 | -2.5 | 9.5 | 2.4 (text) |

Stats I computed from these 11 digitized listener means:

| Quantity | Mean | SD of listener means | Min | Max | Median | Paper's own numbers |
| --- | --- | --- | --- | --- | --- | --- |
| HP bass | 4.9 | **4.7** | -0.5 | 13.8 | 4.5 | mean 4.8, range "14 dB" |
| HP treble | -4.4 | **2.9** | -8.0 | +0.3 | -5.7 | mean -4.4, range "9 dB" |
| LS bass | 6.6 | 5.9 | -3.0 | 14.1 | 7.3 | mean 6.6, range 17 dB (-3 to 14.1) |
| LS treble | -2.4 | 4.2 | -8.8 | +2.4 | -1.8 | mean -2.4, range 11 dB (-8.8 to 2.4) |
| HP bass minus treble | 9.3 | 3.6 | 4.5 | 15.7 | | mean 9.2 |

The means match the paper to 0.1 dB, so the digitizing is sound. HP bass and treble listener means correlate at r = 0.64. Comparing the between-listener SD (4.7, 2.9) with the trial SD (5.0, 3.4) puts the within-listener repeat SD at about 1.8 dB for each shelf. **Most of the spread is real taste, not noise.**

Fig. 15 plots bass minus treble per listener. Its "Loudspeaker" and "Headphones" series look swapped relative to Fig. 14: the Fig. 15 headphone points match my Fig. 14 loudspeaker deltas and vice versa. Both means are about 9 dB either way.

### Target curves

- Fig. 16: the preferred in-room loudspeaker target (black) is flat with +6.6 dB below 105 Hz and -2.4 dB above 2.5 kHz. The headphone target (cyan) is +4.8 / -4.4 on the same shelves. Digitized: HP curve ~+4.5 at 20-60 Hz, 0 near 300 Hz to 1 kHz, ~-2 at 5 kHz, ~-4 at 20 kHz.
- Fig. 17: the preferred headphone target at DRP vs the flat-room DRP baseline. This is the 2013 Harman over-ear curve, same as the solid line in paper 1 Fig. 13: ~+4.5 dB at 20-100 Hz, about 0 at 200-500 Hz, ~+12.5 dB peak near 3 kHz, falling to ~-8 dB near 17 kHz then back to about -6 at 20 kHz (+-1 dB).
- The authors tie this to an earlier target, RR1_G, from Olive et al. 2013 (AES 134): about +4 dB bass and -5 dB treble, a 9 dB tilt from 20 Hz to 20 kHz.

---

## 3. Buecklein 1962 (English translation 1981), "The Audibility of Frequency Response Irregularities"

JAES vol. 29 no. 3, 1981 March, pp. 126-131. Translated from Frequenz vol. 16, 1962.

### Method

- 10 listeners, 5 of them blind with musical training (Bavarian Institute for the Blind). The blind listeners had normal audiograms. The others are not described.
- Headphone playback (dynamic headphones).
- Music and speech: 11 music clips (solo instruments, orchestra, choir, singers) and 2 speech clips (male and female). Ordered pairs of distorted vs undistorted, 2 x 13 trials. A listener "detects" if at least 10 of 13 are right (77%, 5% chance by guessing).
- White noise: ~6 s excerpts, 10 trials, criterion 8 of 10.
- Results are **% of the 10 listeners who met the criterion** at a fixed size of irregularity. The paper gives no dB thresholds. The authors take 50% of listeners as their audibility criterion.
- Filters: twin-T RC with feedback, 110 frequencies from 60 Hz to 16 kHz. Widths are given as Delta f / f (relative bandwidth). My Q equivalent is Q ~ 1 / (Delta f / f), so 0.55 ~ Q 1.8, 0.35 ~ Q 2.9, 0.2 ~ Q 5, 0.15 ~ Q 6.7, 0.1 ~ Q 10. Octave-wide ~ Q 1.4. The paper doesn't say at what level Delta f is measured, so treat these Q values as rough.

### Table A. Octave-wide troughs, music and speech averaged over 13 programs (Fig. 3)

Digitized +-10 points. Text anchors in bold.

| Freq (Hz) | 10 dB trough, % detecting | 5 dB trough, % detecting |
| --- | --- | --- |
| 150 | ~75 | ~45 |
| 300 | ~100 | **100 (text)**. The plot looks lower; text and plot disagree |
| 500 | ~100 | ~10 |
| 700 | ~90 | ~35 |
| 1000 | ~80 | ~50 |
| 2000 | ~100 | ~30 |
| 3000 | ~100 | ~30 |
| 5000 | ~100 | ~50 |
| 7500 | ~100 | ~30 |
| 11000 | **60 (text: 40% failed)** | ~10 |

Text: the 10 dB troughs are "easily heard". For 5 dB, under 50% at most frequencies. **Author's verdict: the threshold is about a 5 dB dip one octave wide.**

### Table B. 20 dB antiresonant (narrow) dips, music and speech (Fig. 4)

Digitized +-10 points.

| Freq (Hz) | Delta f/f 0.55 (~Q 1.8) | 0.35 (~Q 2.9) | 0.2 (~Q 5) |
| --- | --- | --- | --- |
| 150 | ~40 | ~30 | ~10 |
| 200-300 | **70 (text)** | ~40 | **30 at 300 (text)** |
| 500 | ~60 | ~30 | ~20 |
| 700 | ~40 | ~30 | ~10 |
| 1000-2000 | ~40 ("poorly heard", text) | ~10-20 | ~0-10 |
| 3000 | **100 (text: all heard)** | **~50 (text: criterion just reached)** | **30 (text)** |
| 5000 | **100** | **~50** | ~20 |
| 7500 | ~40 | ~30 | ~10 |
| 11000 | ~20 | ~10 | ~0 |

So even a 20 dB dip at Q ~3 only reaches 50% detection at 3 to 5 kHz. At Q ~5 it is inaudible everywhere (30% at best).

### Table C. Peaks vs dips, music

| Figure | Program | Freq | Shape | Size | % detecting peak | % detecting equal dip |
| --- | --- | --- | --- | --- | --- | --- |
| Fig. 5 | organ | ~1.5 kHz (digitized) | Delta f/f 0.15 | 6 dB peak | **60 (text)** | n/a |
| Fig. 5 | organ | ~1.5 kHz | 0.2 | 10 dB peak | ~70 to 100 (label hard to read) | n/a |
| Fig. 5 | organ | ~1.5 kHz | 0.35 | 15 dB peak | **100 (text)** | 20 dB dip: **50 (text)** |
| Fig. 5 | organ | ~1.5 kHz | 0.55 | 20 dB peak | **100** | 20 dB dip: label reads "30%" or "90%", too blurry to tell |
| Fig. 6 | 13 programs | 90 Hz | broad (~Q 2-3) | 10 dB peak | **40 (text)** | 25 dB dip: **30 (text)** |
| Fig. 7 | music, 3-way order task | 3.2 kHz | narrow | 20 dB / 10 dB peak | **100 / 100** | 20 dB dip **40**, narrower 10 dB dip **10** (text) |

Flute and cello gave "very similar" results to organ. Solo instruments only revealed an irregularity when notes landed in its band.

At 90 Hz even a 10 dB peak was heard by only 40%. Low-bass errors are hard to hear on music.

### Table D. White noise, resonant peaks and dips of equal width (Fig. 9)

Frequencies: 85, 300, 500, 770, 1300, 3000, 5000, 7500, 10500 Hz. Two presentation modes: direct comparison and a 9 s pause (6 s for 5 dB). Digitized +-10 points. Widths: 10 dB in two steps, 5 dB in four steps. The figure doesn't say which width goes with which panel.

| Size | Peaks | Dips |
| --- | --- | --- |
| 15 dB | ~100% at all 9 frequencies | Direct: ~100 at 85-300 Hz, ~80 at 500-1300 Hz, 100 at 3-5 kHz, ~60-70 at 10.5 kHz. Pause: ~60-70 most places. Text: only reliably detected at 3 and 5 kHz |
| 10 dB | ~100% nearly everywhere | ~60 to 100, dipping to ~60-70 between 500 Hz and 1.3 kHz |
| 5 dB | ~70 to 100, varies with frequency | ~40 to 80, lowest ~40-50 near 3 kHz in one mode |

### Table E. Narrow 5 dB peaks and dips, Delta f/f = 0.1 (~Q 10), white noise (Fig. 10)

Digitized +-10 points.

| Freq (Hz) | Peak % | Dip % |
| --- | --- | --- |
| 85 | ~55 | ~40 |
| 300 | ~100 | ~60 |
| 500 | ~90 | ~55 |
| 770 | ~100 | ~60 |
| 1300 | ~100 | ~45 |
| 3000 | ~100 | ~40 |
| 5000 | ~70-100 | ~30 |
| 7500 | ~50 | ~10-20 |
| 10500 | ~50 | ~20 |

Text: "Nearly all subjects detected the very narrow 5 dB peaks (Delta f/f = 0.1), whereas the corresponding valleys were perceived by only 60% or fewer." **A single narrow 5 dB peak is easy to hear in noise. The matching dip is at or below threshold.**

### Table F. Speech intelligibility, telephone band (<4 kHz), 4 listeners (Table 1)

% drop from the flat baseline:

| Condition | Dip phoneme | Dip syllable | Peak phoneme | Peak syllable |
| --- | --- | --- | --- | --- |
| Fig. 11: one broad 30 dB dip / 25 dB peak, 1-2 kHz | 1.3 (text also says 1.1) | 1.7 | 4.3 | 10.8 |
| Fig. 12: two adjacent, 1-2 kHz | 0.7 | 2 | 3.7 | 8.8 |
| Fig. 13: two at 300/380 Hz and 2.7 kHz | 1.3 | 3 | 2.0 | 5.8 |
| Fig. 14: ten 20 dB dips / ten 15 dB peaks, 200-3200 Hz | +0.5 / +1.8 (improved) | | 4.5 | 11.3 |

### What I take from it for bounds

- Dips can be about twice as deep as peaks for the same audibility, sometimes more. A 20 dB narrow dip often goes unnoticed. A 5-6 dB narrow peak is heard by most listeners.
- Broad (octave) errors of ~5 dB are at threshold for dips on music. Peaks of that size are more audible.
- Audibility is highest at 3-5 kHz and lowest below 150 Hz and above ~7.5 kHz.
- Narrower dips (Q 3 and up) are much less audible than wide ones of the same depth.
- Caveats: 10 listeners, 1962 headphones, coarse percentages, no adaptive threshold. It shows the peak/dip asymmetry well but is weak for absolute dB thresholds.

---

## 4. Unknown PDF, identified: Engel, Alon, Scheumann & Mehra 2020, "Listener-Preferred Headphone Frequency Response for Stereo and Spatial Audio Content"

AES Conference on Audio for Virtual and Augmented Reality, Redmond, 2020 August 17-19. Facebook Reality Labs, 7 pages.

### Setup

| Item | Value |
| --- | --- |
| Device | Custom VR headset prototype with off-ear built-in speakers |
| Bandwidth | All targets band-passed 3rd order, 120 Hz to 11.3 kHz. So the Harman bass shelf and treble roll-off were *not reproduced* |
| Targets compared | Individual flat (EQ'd per listener), generic flat (KEMAR-based), Harman (Olive & Welti 2015, translated from DRP to ERP with an LCD-2 on KEMAR), 2x Harman (exaggerated), no EQ |
| Reference point | Blocked-ish ear canal entrance (ERP), B&K 4101-B binaural mics. Generic HpTF on GRAS 45BC KEMAR, KB5000/5001 pinnae, 10 reseats |
| Content | Stereo (dry) vs spatial (convolved with individual BRIRs of loudspeakers in two rooms: Apartment T30 499 ms with Genelec 8331A tuned to Olive et al., Studio T30 198 ms with Focal SM-9) |
| Programs | Jennifer Warnes "Bird on a Wire", Steely Dan "Cousin Dupree", Stu Phillips "Battlestar Galactica" theme, Harvard sentence speech |
| Method | MUSHRA-like, 5 stimuli per trial rated 0-100 (Really Dislike to Really Like), no hidden reference or anchor, double blind |
| Listeners | 21 (13 M, 8 F), 12 FB employees + 9 naive external, all screened for normal hearing, age 18-55 (12 aged 25-34). 16 passed post-screening for consistency |
| Trials | 5 stimuli x 2 repeats x 4 programs x 2 content types = 80 ratings each, ~21.6 min |

### Preference ratings (Fig. 6, estimated marginal means, 95% CI, digitized +-2 points)

| Target | Stereo mean | Stereo CI | Spatial mean | Spatial CI |
| --- | --- | --- | --- | --- |
| Individual flat | ~50 | ~38-62 | **~76** | ~69-84 |
| Generic flat | ~61 | ~47-76 | ~62 | ~52-72 |
| Harman | **~69** | ~60-80 | ~61 | ~55-68 |
| 2x Harman | ~38 | ~30-46 | ~35 | ~31-40 |
| No EQ | ~6 | ~2-11 | ~9 | ~4-14 |

Stats (text): target had a main effect, F(2.7, 40.6) = 80.5, p < .001. Content type had no main effect. Target x content interaction F(1.6, 24.2) = 13.3, p < .001. For stereo, Harman beat every other target (p < .05). For spatial, individual flat beat all others. Generic flat vs Harman wasn't significant for spatial content.

### Relevant to bounds

- **Doubling the Harman deviations cut the stereo rating from ~69 to ~38.** On ERP, within 120 Hz to 11.3 kHz, Harman is about +4 to +5 dB near 2.5-3 kHz and about +4 dB near 7-8 kHz relative to flat. 2x Harman is about +10 dB at both (Fig. 4, digitized +-1.5 dB). So overshooting the ear-gain region by ~5 dB is a large penalty.
- Inter-subject spread of the same device after generic EQ (Fig. 5, 44 people, both ears, 5th-95th percentiles, digitized +-1.5 dB):

| Band | 5th-95th spread around median |
| --- | --- |
| 150 Hz - 1 kHz | about +-1.5 to 2 dB |
| 1-3 kHz | about +-3 dB |
| 3-6 kHz | about -8 to +3 dB, median drifting to -3 to -5 |
| 6-11 kHz | about -15 to +3 dB, median -5 to -10 dB, deep notches |

  The authors say this spread is "comparable to the differences between generic flat and Harman targets". For an off-ear device, per-person variation above 3 kHz is as large as the gap between targets. That's useful when deciding how tight treble bounds should be.
- KEMAR's generic HpTF differed from the population median at the ERP.

---

## Cross-paper summary for target and bounds work

| Quantity | Value | Source |
| --- | --- | --- |
| Mean preferred bass shelf (105 Hz, Q~0.7) over flat-room DRP | +4.8 dB (11 mostly trained), +6.4 to 6.6 dB (249 mixed) | P2, P1 |
| Mean preferred treble shelf (2.5 kHz) | -4.4 dB (trained-heavy), -1.4 dB (249 mixed) | P2, P1 |
| Between-listener SD of preferred bass | 4.7 dB (listener means, n=11). Trial SD 5.0 | P2 |
| Between-listener SD of preferred treble | 2.9 dB (listener means). Trial SD 3.4 | P2 |
| Within-listener repeat SD | ~1.8 dB per shelf | P2, my calculation |
| Implied SD in the big panel | ~3.5 to 5 dB per shelf (from CI widths, rough) | P1 |
| Listener range, headphone | bass -0.5 to +13.8 (~14 dB), treble -8 to +0.3 (~9 dB) | P2 |
| Bass vs treble of each listener | r ~ 0.64, mean gap 9.2 dB, SD of gap 3.6 dB | P2 |
| Biggest group effects | Age 15-25 vs 56+: bass +2.3 dB. Female vs male: treble -1.9, bass -0.9. Student vs trained-staff groups: up to +2 bass, +4 treble. Experience none vs a lot: +1.1 bass, +0.6 treble. Program: 1.3 dB bass spread (JW 5.8 to SD 7.1), treble not significant | P1 |
| Peak vs dip audibility | Narrow 5 dB peak heard by ~all in noise, matching dip by <=60%. 15-20 dB music dips heard by only 30-50% | P3 |
| Broad dip threshold on music | ~5 dB, one octave wide | P3 |
| Most sensitive region | 3-5 kHz. Least: <150 Hz and >7.5 kHz | P3 |
| Overshooting the Harman ear gain by 2x | Rating 69 -> 38 of 100 | P4 |

Fixture note for a 5128 DF-removed database: papers 1 and 2 define everything as shelves over a DRP curve measured on a GRAS 45CA with KB0071 pinnae. The shelf gains are relative, so they carry over as shelf deltas onto any baseline. The baseline itself (the flat-room curve's ~3 kHz ear-gain shape) is 45CA-specific and doesn't map 1:1 onto a 5128 DF-removed view above ~1-2 kHz. Paper 4 is at the ERP of a VR headset, band-limited to 120 Hz to 11.3 kHz, so its curves are not directly comparable either.
