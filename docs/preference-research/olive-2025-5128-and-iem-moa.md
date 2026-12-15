# Olive 2025: 5128 Harman-equivalent AE target, and IEM method-of-adjustment target

Notes on two 2025 Sean Olive AES papers, read in full (all pages, tables and figures).

- Paper 1: Olive and Clark, "A Preferred Headphone Target Curve Defined for the B&K 5128 and GRAS 45CA-10 Test Fixtures", AES 159th Convention, Express Paper 394, Long Beach, Oct 2025. 8 pages.
- Paper 2: Olive, "Determining the Preferred In-ear Headphone Target Response using a Method of Adjustment", AES Int. Conf. on Headphone Technology, Conference Paper 2, Espoo, Aug 2025. 7 pages. (The file name says "The Preferred In-Ear Headphone Target Curve Based on Method of Adjustments".)

## How I digitized

Both papers' plots are embedded raster images. I pulled them out at native resolution with PyMuPDF (roughly 800 px wide for paper 1, 1150 px wide for paper 2). Then I traced each curve by color pixel by pixel and calibrated the axes off the detected gridlines (log x from the 100 Hz/1 kHz/10 kHz lines, linear y from the labeled dB lines). Paper 1's Fig 6 box plots are vector graphics, so I read those straight from the PDF drawing coordinates.

Accuracy, honestly:

- Paper 1 Fig 2 and Fig 7 (about 10 px/dB and 240 px/decade). The Harman reference curve shows up in 9 separate panels. My readings of it agree across panels within +/-0.3 dB below 8 kHz. So call it **+/-0.3 dB from 20 Hz to 8 kHz**. Above 8 kHz it's **+/-0.5 to 1 dB**, because the curves are steep there and a 1 px frequency error moves the value a lot. 20 kHz sits right on the plot edge, so treat it as **+/-1.5 dB**. Where curves sit on top of each other (all curves meet near 700 Hz to 1.5 kHz) I interpolated across the hidden stretch. Those cells are marked `*`.
- Paper 2 Fig 8/9 (about 20 px/dB). I checked whether each curve equals the plotted 5128 DF plus the paper's bass and treble shelf filters, with one fitted gain each (RBJ cookbook shelves, the paper's f0 and Q). They match with **0.03 to 0.18 dB rms residual**. So the tables are good to about **+/-0.3 dB below 10 kHz** and **+/-0.5 dB above**. 20 kHz on the SoundGuys/Har2019 curves sits on a cliff, so **+/-3 dB** there.
- Paper 2 Fig 7 per-listener means (20.6 px/dB). About **+/-0.15 dB**. My cluster means reproduce the paper's Fig 6 cluster means within 0.05 dB, which is a good check.

---

# Paper 1: Harman AE/OE target equivalents for the B&K 5128 and GRAS 45CA-10 (KB5000)

## What and why

The Harman AE/OE target was defined on a GRAS 45CA with RA0045-S1 (IEC 60318-4 / "711", Type 3.3) ear simulator and the custom modified "Welti" pinna (a modified KB0070). That pinna isn't widely available, and people apply the Harman curve to other fixtures anyway. This paper builds "Harman target equivalents" for two newer fixtures:

- **Welti** (original): GRAS 45CA + RA0045-S1 + Welti pinna.
- **KB5000**: GRAS 45CA-10 + RA0402 high-frequency ear simulator + KB5000 anthropometric pinna. The paper says differences from Welti are mostly pinna up to 8 to 10 kHz, and the RA0402 cuts the 13.5 kHz resonance by 14 dB.
- **5128**: B&K Type 5128-B HATS with the Type 4620 Type 4.3 ear simulator. (Fig 1's caption says "Type 4260", a typo.) Its impedance falls off below 400 Hz, where Type 3.3 stays flat. It also differs a lot at high frequencies.

## Method for the target (Section 4)

1. Measure the headphone on Welti and on the new fixture. RMS-average 5 reseats per channel, L and R separately (REW, RME UCX II).
2. B = new fixture / Welti (complex division, so a dB difference).
3. Target for new fixture = conj(Harman target) x B, then 1/2-octave smoothing.

So the 5128 target is the Harman target plus that headphone's (5128 minus Welti) transfer, smoothed by 1/2 octave. They made it per headphone, and also from the average B of 7 headphones ("_7") and of 20 headphones ("_20"). The 20 come from Olive's 2021 HBK seminar (ref [7]): 16 closed and 4 open. The Noire X/XO were **not** among the 20, and different operators and a different Welti pinna sample were used.

Headphones measured on all three fixtures (Table 1): DCA Noire XO (planar, open), DCA Noire X (planar, closed), DCA Corina (electrostatic, open), DCA Stealth (planar, closed), HiFiMan Susvara (planar, open), HiFiMan HE100 (planar, open; Fig 7 calls it HE1000), Sennheiser HD518 (dynamic, open).

## What the curves are relative to

- **Raw fixture SPL at the ear simulator mic (eardrum reference point), not DF-compensated.** No DF or HRTF is removed anywhere in paper 1. The Harman target is itself a raw-fixture curve. The 5128 equivalents are raw 5128 readings, with the 5128's own ear and pinna gain included.
- y axis is "SPL" in dB. Every curve passes through **about 80 dB at 1 kHz** (the Harman curve reads 80.0). The paper never says how it normalized. The FIR EQ in the listening test matched "frequency response and level", and playback was loudness-matched with BS.1770.
- All curves are 1/2-octave smoothed (REW "1/2" badge in the legends).
- To use these in a DF-removed 5128 database, subtract the 5128 DF HRTF yourself. Paper 1 doesn't give one. I did a rough version below using paper 2's plotted 5128 DF.

## Target curves, Fig 2 (dB SPL, raw 5128 / KB5000 / Welti)

Fig 2(a) uses the Noire X single-headphone calibration and Fig 2(b) the Noire XO. The legend in Fig 2(b) gives the colors: green = Harman AE (Welti), blue = single-headphone KB5000, red = single-headphone 5128, cyan = KB5000_7, yellow = KB5000_20, magenta = 5128_7, dark purple = 5128_20. The Harman, _7 and _20 curves are the same in both panels. I averaged my two readings, which agreed within 0.3 dB, and used the Fig 7 reading for Harman because it's the cleanest. 1 kHz is the meeting point of all curves and reads 80.0 to 80.4. I report 80.0.

| Hz | Harman (Welti) | 5128_7 | 5128_20 | KB5000_7 | KB5000_20 |
|---|---|---|---|---|---|
| 20 | 83.9 | 82.1 | 79.1 | 84.2 | 82.3 |
| 30 | 84.0 | 82.4 | 79.9 | 84.4 | 82.8 |
| 50 | 83.4 | 81.9 | 80.1 | 83.7 | 82.5 |
| 70 | 82.5 | 81.3 | 80.0 | 82.9 | 81.8 |
| 100 | 81.1 | 79.9 | 78.6 | 81.5 | 80.4 |
| 150 | 79.2 | 77.9 | 76.7 | 79.6 | 78.7 |
| 200 | 78.2 | 77.0 | 76.5 | 78.5 | 77.8 |
| 300 | 78.4 | 77.2 | 77.3 | 78.5 | 78.3 |
| 500 | 79.2 | 78.5 | 78.6 | 79.5 | 79.3 |
| 700 | 79.7 | 79.6 | 79.4 | 79.9 | 79.8 |
| 1000 | 80.0 | 80.0* | 80.0* | 80.0* | 80.0* |
| 1500 | 82.5 | 83.0 | 82.6 | 82.2 | 82.4 |
| 2000 | 85.5 | 85.8 | 85.6 | 84.7 | 85.9 |
| 3000 | 88.4 | 88.2 | 88.6 | 88.5 | 88.3 |
| 4000 | 88.2 | 89.0 | 89.1 | 90.0 | 88.6 |
| 5000 | 86.7 | 88.9 | 88.5 | 89.3 | 88.2 |
| 6000 | 85.2 | 88.8 | 88.4 | 87.8 | 87.1 |
| 7000 | 84.0 | 88.2 | 89.4 | 85.8 | 86.0 |
| 8000 | 82.6 | 87.1 | 89.8 | 83.9 | 85.2 |
| 10000 | 79.7 | 83.4 | 85.4 | 79.1 | 80.1 |
| 12000 | 76.6 | 80.7 | 81.1 | 76.0 | 77.6 |
| 15000 | 72.5 | 78.2 | 78.4 | 73.1 | 75.7 |
| 20000 | 66.9 | 72.2 | 68.0 | 69.4 | 66.0 |

Single-headphone calibrations from Fig 2 (the ones rated closest to the reference):

| Hz | Noire X 5128 (2a) | Noire X KB5000 (2a) | Noire XO 5128 (2b) | Noire XO KB5000 (2b) |
|---|---|---|---|---|
| 20 | 81.3 | 84.4 | 81.7 | 84.4 |
| 30 | 81.7 | 84.3 | 82.0 | 84.7 |
| 50 | 80.9 | 83.4 | 81.4 | 84.0 |
| 70 | 80.7 | 83.0 | 81.0 | 83.0 |
| 100 | 79.3 | 81.7 | 79.6 | 81.7 |
| 150 | 76.7 | 79.6 | 77.3 | 79.9 |
| 200 | 75.9 | 78.5 | 76.2 | 78.9 |
| 300 | 76.6 | 78.5 | 76.4 | 78.8 |
| 500 | 79.2 | 79.7 | 78.8 | 79.9 |
| 700 | 80.1 | 80.2 | 80.5 | 80.1 |
| 1000 | 80.3 | 80.3* | 80.4 | 80.1* |
| 1500 | 82.0 | 82.3 | 82.5* | 82.1* |
| 2000 | 84.5* | 84.5 | 85.6* | 84.4 |
| 3000 | 88.5* | 88.8 | 88.2* | 88.5* |
| 4000 | 88.4* | 90.7 | 88.8 | 90.8 |
| 5000 | 87.9 | 89.8 | 88.3* | 90.2 |
| 6000 | 86.8 | 87.9 | 87.6* | 87.4 |
| 7000 | 85.9* | 85.5 | 87.0 | 85.1 |
| 8000 | 84.3 | 82.8 | 86.6 | 83.2 |
| 10000 | 78.4 | 78.0 | 83.0 | 78.6 |
| 12000 | 75.1 | 74.6 | 76.8 | 74.7 |
| 15000 | 72.2 | 70.1 | 71.4 | 70.5 |
| 20000 | 62.3 | 63.5 | 66.5 | 68.5 |

What stands out: the 5128 equivalent sits 1.5 to 2.5 dB **below** Harman/Welti from 20 to 300 Hz for the single-headphone and _7 targets (5128_20 is 3 to 5 dB below at 20 to 30 Hz). It sits 2 to 7 dB **above** from 5 to 15 kHz. The 3 kHz peak is about the same height. The KB5000 equivalent is within about 0.5 dB of Harman below 3 kHz, then has a bigger 4 to 5 kHz peak and falls faster above 8 kHz.

### Harman minus 5128 deltas (the fixture transfer that turns Harman into 5128_7 / 5128_20)

| Hz | 20 | 50 | 100 | 200 | 300 | 500 | 1k | 2k | 3k | 4k | 5k | 6k | 7k | 8k | 10k | 12k | 15k | 20k |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 5128_7 minus Harman | -1.8 | -1.5 | -1.2 | -1.2 | -1.2 | -0.7 | 0 | +0.3 | -0.2 | +0.8 | +2.2 | +3.6 | +4.2 | +4.5 | +3.7 | +4.1 | +5.7 | +5.3 |
| 5128_20 minus Harman | -4.8 | -3.3 | -2.5 | -1.7 | -1.1 | -0.6 | 0 | +0.1 | +0.2 | +0.9 | +1.8 | +3.2 | +5.4 | +7.2 | +5.7 | +4.5 | +5.9 | +1.1 |

## Per-headphone targets, Fig 7 (dB SPL raw, 1/2-oct smoothed)

Fig 7 has seven panels: Harman (green), that headphone's KB5000 equivalent (red) and 5128 equivalent (blue, or the "A times Bconj" copy of it). These look less smoothed above 10 kHz than Fig 2. For the Noire XO, Fig 7's 5128 curve is 1 to 1.5 dB higher at 7 to 8 kHz than the Fig 2(b) one. `<65` means the curve runs off the bottom of the plot.

5128 equivalents:

| Hz | HE1000 | Susvara | Corina | Noire X | Noire XO | Stealth | HD518 |
|---|---|---|---|---|---|---|---|
| 20 | 82.8 | 81.2 | 83.3 | 81.6 | 82.0 | 82.0 | 82.0 |
| 30 | 83.3 | 82.0 | 83.8 | 81.9 | 82.2 | 82.0 | 81.8 |
| 50 | 83.2 | 81.8 | 83.3 | 81.1 | 81.5 | 81.3 | 80.7 |
| 70 | 82.1 | 80.8 | 82.5 | 81.0 | 81.2 | 81.3 | 80.5 |
| 100 | 80.6 | 79.4 | 81.0 | 79.3 | 79.6 | 80.2 | 79.0 |
| 150 | 78.6 | 77.3 | 79.2 | 76.8 | 77.1 | 78.5 | 76.9 |
| 200 | 77.8 | 76.1 | 78.2 | 76.0 | 76.1 | 77.4 | 76.0 |
| 300 | 78.2 | 76.6 | 78.5 | 76.6 | 76.4 | 77.3 | 76.3 |
| 500 | 78.7 | 76.7 | 78.8 | 79.3 | 78.9 | 79.0 | 77.5 |
| 700 | 79.4 | 77.8 | 79.7 | 80.4 | 80.7 | 79.9 | 78.9 |
| 1000 | 80.3 | 79.9 | 80.1 | 80.1 | 80.3 | 80.4 | 80.1 |
| 1500 | 83.2 | 82.7 | 82.4 | 82.4 | 82.4 | 82.7 | 83.7 |
| 2000 | 86.3 | 84.9 | 85.3 | 85.8 | 85.7 | 85.0 | 87.0 |
| 3000 | 88.3 | 86.3 | 89.1 | 88.8 | 88.3 | 87.3 | 88.8 |
| 4000 | 89.1 | 87.4 | 90.6 | 89.0 | 89.1 | 88.0 | 90.1 |
| 5000 | 90.3 | 88.0 | 89.4 | 88.1 | 88.9 | 87.6 | 90.1 |
| 6000 | 90.7 | 89.5 | 86.5 | 87.6 | 87.7 | 88.4 | 90.5 |
| 7000 | 89.7 | 89.2 | 83.8 | 87.1 | 87.8 | 88.7 | 89.9 |
| 8000 | 88.5 | 88.4 | 81.6 | 84.0 | 88.1 | 87.4 | 88.8 |
| 10000 | 82.6 | 83.4 | 81.4 | 78.6 | 83.1 | 81.8 | 83.7 |
| 12000 | 84.6 | 80.5 | 80.5 | 79.0 | 75.7 | 76.9 | 77.0 |
| 15000 | 82.4 | 81.5 | 78.7 | 74.5 | 72.7 | 72.2 | 69.8 |
| 20000 | 69.4 | 73.3 | 68.8 | <65 | <65 | 66.0 | <65 |

KB5000 equivalents:

| Hz | HE1000 | Susvara | Corina | Noire X | Noire XO | Stealth | HD518 |
|---|---|---|---|---|---|---|---|
| 20 | 84.1 | 84.0 | 83.0* | 84.5 | 84.7 | 84.3 | 84.3 |
| 30 | 84.5 | 84.2 | 83.3* | 84.2 | 84.8 | 84.2 | 84.7 |
| 50 | 83.8 | 83.6 | 83.5 | 83.4 | 84.1 | 83.4 | 84.2 |
| 70 | 82.8 | 82.6 | 82.6 | 83.0 | 83.2 | 82.7 | 83.4 |
| 100 | 81.3 | 81.3 | 81.2 | 81.6 | 81.8 | 81.2 | 81.8 |
| 150 | 79.4 | 79.4 | 78.8* | 79.4 | 79.9 | 79.5 | 79.6 |
| 200 | 78.4 | 78.5 | 78.0 | 78.3 | 78.8 | 78.5 | 78.5 |
| 300 | 78.6 | 78.7 | 78.3 | 78.4 | 78.9 | 78.4 | 78.3 |
| 500 | 79.3 | 79.5 | 78.9 | 79.6 | 80.0 | 79.5 | 79.0 |
| 700 | 79.8 | 79.8 | 79.6* | 80.1 | 80.2 | 79.8 | 79.6 |
| 1000 | 80.3 | 79.8 | 80.3 | 80.2 | 80.1 | 80.1 | 80.1 |
| 1500 | 82.2 | 82.1 | 81.5 | 81.7 | 82.0 | 82.0 | 82.6 |
| 2000 | 84.9 | 84.3 | 83.6 | 84.4 | 84.5 | 84.4 | 85.5 |
| 3000 | 88.5 | 88.0 | 87.4 | 88.9 | 88.8 | 88.4 | 89.1 |
| 4000 | 89.6 | 89.3 | 89.9 | 91.1 | 91.2 | 89.7 | 91.2 |
| 5000 | 89.1 | 88.4 | 89.1 | 89.9 | 90.2 | 88.9 | 90.3 |
| 6000 | 88.4 | 87.8 | 86.0 | 87.6 | 87.2 | 87.6 | 88.7 |
| 7000 | 86.8 | 86.6 | 83.5 | 85.0 | 85.0 | 86.5 | 86.3 |
| 8000 | 84.7 | 84.9 | 80.8 | 81.9 | 83.0 | 84.4 | 84.3 |
| 10000 | 76.5 | 79.0 | 74.7 | 77.5 | 78.0 | 78.6 | 77.4 |
| 12000 | 77.2 | 75.7 | 76.5 | 77.1 | 74.1 | 75.0 | 73.4 |
| 15000 | 73.9 | 74.5 | 73.5 | 72.0 | 69.2 | 72.9 | 67.8 |
| 20000 | 66.0 | 71.8 | 67.5 | <65 | 65.6 | 71.0 | <65 |

The bass on the 5128 equivalent depends on the headphone. Corina (electrostatic, open) and HE1000 are within 0.5 to 1 dB of Harman. Susvara, Noire X/XO, HD518 and Stealth are 1.5 to 2.5 dB lower from 20 to 300 Hz, and Susvara stays 2.5 dB low up to 500 Hz. That's the leakage/impedance interaction the paper is about. Above 5 kHz the 5128 equivalents spread over about 10 dB between headphones.

### Derived (mine, not in the paper): 5128 targets minus paper 2's plotted 5128 DF

This takes paper 1's 5128_7 and 5128_20 minus the 5128 DF curve from paper 2 (Fig 8), and sets the result to 0 dB at 1 kHz. Caveats: different smoothing, unknown DF level reference, and an over-ear target compared against an IEM-paper DF. Use it as a shape hint only. It does say that in a DF-removed 5128 frame the Harman AE equivalent is roughly +6 dB of bass shelf below 100 Hz, flat from 200 Hz to 2 kHz, and a dip of about 4 dB at 3 kHz.

| Hz | 20 | 30 | 50 | 70 | 100 | 150 | 200 | 300 | 500 | 700 | 1k | 1.5k | 2k | 3k | 4k | 5k | 6k | 7k | 8k | 10k | 12k | 15k | 20k |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 5128_7 minus DF | 6.2 | 6.5 | 5.9 | 5.2 | 3.7 | 1.5 | 0.4 | 0.0 | 0.2 | 0.0 | 0 | 0.1 | -0.5 | -4.3 | -1.4 | -0.3 | 0.6 | 0.4 | -1.2 | -1.1 | -1.3 | -1.3 | -4.0 |
| 5128_20 minus DF | 3.3 | 4.1 | 4.2 | 4.0 | 2.4 | 0.4 | 0.0 | 0.2 | 0.4 | 0.0 | 0 | -0.2 | -0.6 | -3.8 | -1.2 | -0.6 | 0.3 | 1.7 | 1.6 | 1.0 | -0.8 | -1.0 | -8.1 |

## Fig 3: EQ filters

Fig 3 shows the inverse FIR magnitude needed to EQ the Noire X to each of the 7 targets. It's not a target, so I didn't digitize it in full. All filters sit within about +/-3 dB from 20 Hz to 8 kHz, with +2 dB of bass and a peak of about +4.5 dB near 8 kHz on the 5128_20 filter. Above 10 kHz they roll off to about -8 dB at 20 kHz. Before inversion, the headphone response was smoothed by 1/2 octave.

## Listening test

- **Purpose:** similarity, not preference. Does Noire X/XO EQ'd to each fixture's equivalent target sound like Noire X/XO EQ'd to the original Harman target on Welti?
- **Listeners:** 13. All were DCA employees except Olive. 12 male and 1 female, ages 20 to 66 (mean 40.2, SD 14.2). Self-reported experience: none 2, a little 1, moderate 2, expert 8. Not a formally trained panel. They also thank pilot listeners at SoCal CanJAM, but those results aren't reported.
- **Replicator headphones:** DCA Noire X (closed planar) and Noire XO (open planar). These have nearly identical drivers and responses but different acoustic output impedance. The EQ was a per-channel inverse FIR, convolved into the music. In-ear mics (electrets in a 3D-printed holder at the ear canal entrance, taped to the cheek) checked leakage before each test.
- **Method:** modified MUSHRA (BS.1534) without anchors, in webMUSHRA. Reference = Welti Harman target. 7 conditions = 6 targets plus a hidden reference. The scale was 0 to 100 similarity: identical 80 to 100, very similar 60 to 80, similar 40 to 60, different 20 to 40, very different 0 to 20. 6 trials per headphone (3 programs x 2 repeats), two tests (X and XO). Everything was randomized. Loudness matched per BS.1770, playback about 78 dB(B).
- **Programs:** Steely Dan "Jack of Speed", Steely Dan "Cousin Dupree" (Two Against Nature), Tracy Chapman "Fast Car".

### Results

Shapiro-Wilk showed non-normal ratings, so they used Friedman tests.

- Noire X: Q(6) = 80.417, p < 0.0001. Noire XO: Q(6) = 77.949, p < 0.0001.
- Nemenyi pairwise at 5%: 14 significant pairs (Noire X).

Table 4, Noire X (n = 78 per target, i.e. 13 x 6):

| Target | Sum of ranks | Mean rank | Groups |
|---|---|---|---|
| 5128_20 | 223.5 | 2.865 | A |
| 5128_7 | 245.5 | 3.147 | A |
| KB5000_20 | 270.5 | 3.468 | A B |
| KB5000_7 | 324.5 | 4.160 | A B C |
| KB5000 | 357.5 | 4.583 | B C |
| 5128 | 366.5 | 4.699 | B C |
| Reference (Welti) | 396.0 | 5.077 | C |

Table 5, Noire XO:

| Target | Sum of ranks | Mean rank | Groups |
|---|---|---|---|
| KB5000_20 | 237.5 | 3.045 | A |
| 5128_20 | 250.0 | 3.205 | A |
| 5128_7 | 267.5 | 3.429 | A |
| KB5000_7 | 303.5 | 3.891 | A B |
| 5128 | 336.5 | 4.314 | A B C |
| KB5000 | 378.5 | 4.853 | B C |
| Reference (Welti) | 410.5 | 5.263 | C |

Three-way repeated-measures ANOVA (Target 7 x Program 3 x Headphone 2): only Target is significant, F(6,60) = 27.94, p < 0.001. There's a weak Program x Target interaction, F(12,20) = 2.48, p = 0.003 (the degrees of freedom are as printed, and look off). Headphone (open vs closed) isn't significant. Bonferroni post hoc: the 5128 and KB5000 single-headphone targets are not significantly different from the reference.

Fig 6 box plots, similarity 0 to 100, read from the PDF vector data (+/-0.5). Whisker high was 100 for all.

| Target | Noire X mean | median | Q1 | Q3 | low whisker | Noire XO mean | median | Q1 | Q3 | low whisker |
|---|---|---|---|---|---|---|---|---|---|---|
| KB5000 | 79.0 | 85.1 | 67.8 | 100 | 26.0 | 78.0 | 85.7 | 63.4 | 100 | 18.1 |
| 5128 | 80.9 | 86.9 | 70.0 | 100 | 26.9 | 73.1 | 80.1 | 58.2 | 90.0 | 30.1 |
| KB5000_7 | 74.7 | 84.0 | 61.3 | 95.9 | 11.0 | 67.9 | 77.6 | 40.9 | 94.1 | 2.9 |
| KB5000_20 | 69.1 | 75.9 | 54.9 | 89.9 | 4.9 | 61.1 | 61.6 | 41.2 | 79.8 | 3.9 |
| 5128_7 | 65.5 | 70.5 | 42.2 | 89.7 | 13.9 | 64.5 | 69.1 | 42.1 | 86.3 | 0 |
| 5128_20 | 62.0 | 65.4 | 39.0 | 87.8 | 0 | 61.1 | 61.0 | 37.4 | 84.1 | 0 |
| Hidden reference | 83.3 | 88.6 | 74.0 | 100 | 41.9 | 83.4 | 91.9 | 72.4 | 100 | 36.0 |

No SDs or CIs are given. The IQRs are wide, about 25 to 50 points.

### Conclusions (as stated)

- The equivalent targets sound "near identical" to Harman on the original fixture. Per-headphone calibration works best. Averages over 7 or 20 headphones score lower but stay "very similar" (means of 61 to 75).
- Most fixture differences fall below 500 Hz and above 3 kHz, and simple bass and treble shelves could cover them.
- The method works for any fixture. Generalizing to other headphones is future work.
- It's a similarity test, not a preference test. Nothing here shows that the 5128 equivalent is preferred. It's assumed to inherit Harman's preference.

Typos and inconsistencies: "Type 4260" for 4620; "[8." for ref [7]; HE100 vs HE1000; F(12,20).

---

# Paper 2: IEM preferred target by method of adjustment, relative to 5128 DF

## Setup

- **Listeners:** 36 Harman employees in Novi, Michigan, from the automotive audio trained listening panel. Table 3:

| Gender | n | Age mean | Age SD | Age range | Experience | Self-reported hearing loss |
|---|---|---|---|---|---|---|
| Male | 30 | 33.9 | 8.6 | 21 to 53 | significant 25, moderate 4, none 1 | none 26, mild 4 |
| Female | 6 | 23.7 | 3.2 | 21 to 24 (as printed; SD 3.2 can't happen with a 3-year range) | significant 4, moderate 1, some 1 | none 6 |

  83% male, so mostly trained listeners.
- **Replicator headphone:** Sennheiser Momentum IE (single dynamic driver), with a MEMS mic inside the nozzle to check the seal on each listener. The listener reinserted the IEM or changed tips if there was leakage.
- **Baseline:** the IEM was measured on a B&K 5128 (REW) and EQ'd with an inverse FIR to the **5128 diffuse-field (DF) response**. "Baseline target = 5128 DF." Filtering was done in Reaper ("Cockus" = Cockos). Playback: MacBook Air M2, RME ADI-2/4 Pro SE, about 78 dB SPL (B).
- **Programs:** Jennifer Warnes "Bird on a Wire", Steely Dan "Gaslighting Abbey", Steely Dan "Cousin Dupree", as 15 to 20 s loops. Program had no significant effect.
- **Procedure:** 12 trials per listener (3 programs x 4 repeats), about 15 minutes. Each trial started from a randomized tilt of +/-2 dB/oct (the same as bass shelf +/-10 dB with treble shelf -/+10 dB). The midband filter always started at 0 dB. Steps were 0.25 dB. A Drok USB knob without detents drove the custom macOS app.
  - Step 1: tilt (bass and treble shelves moved opposite).
  - Step 2: fine-tune bass and treble separately.
  - Step 3: 3 kHz peak/dip.

## Filters (Table 1)

| Filter | f0 | Q | Range |
|---|---|---|---|
| Bass shelf | 164 Hz | 0.4 | +/-12 dB |
| Treble shelf | 4.304 kHz | 0.41 | +/-12 dB |
| Mid peak/dip | 3 kHz | 2 | +6 to -10 dB |

The filter type isn't named. Standard RBJ cookbook biquads (low shelf, high shelf and peaking, with these f0 and Q) reproduce Figs 1 and 8, with 0.03 to 0.18 dB rms residual in Fig 8. So the cluster targets are exactly "DF + these shelves". Shelf response as a fraction of the gain:

| Hz | 10 | 20 | 50 | 100 | 200 | 300 | 500 | 1k | 2k | 3k | 4k | 5k | 8k | 10k | 15k | 20k |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Bass shelf | 0.99 | 0.97 | 0.85 | 0.66 | 0.43 | 0.31 | 0.17 | 0.06 | 0.02 | 0.01 | 0 | 0 | 0 | 0 | 0 | 0 |
| Treble shelf | 0 | 0 | 0 | 0 | 0.01 | 0.01 | 0.03 | 0.09 | 0.24 | 0.38 | 0.48 | 0.55 | 0.73 | 0.81 | 0.93 | 0.98 |

The 3 kHz Q2 peak at +6 dB gives +1.6 at 2 kHz, +6.0 at 3 kHz, +2.5 at 4 kHz and +1.0 at 5 kHz.

## All 36 listeners (Fig 4 box plots, all trials, read +/-0.1 dB)

| Control | Mean | Median | Q1 | Q3 | Whiskers | Min / max |
|---|---|---|---|---|---|---|
| Step 1 tilt (dB/oct) | -0.77 | -0.89 | -1.48 | -0.19 | | -2.19 / +1.63 |
| Step 1 bass | +4.25 | +4.74 | +1.08 | +8.00 | | -8.5 / +11.7 |
| Step 1 treble | -3.39 | -3.79 | -6.28 | -0.83 | | -9.3 / +6.8 |
| Step 2 bass | +5.45 | +5.94 | +2.62 | +8.65 | -5.8 to (max) | -8.5 / +12.0 (hits the limit) |
| Step 2 treble | -1.69 | -2.19 | -4.71 | +0.59 | -10.75 to +8.4 | -10.75 / +11.1 |
| Step 3 3 kHz | +0.15 | +0.22 | -1.26 | +1.51 | -5.2 to +5.0 | -10.0 / +6.0 (both limits) |

The text says Step 1 averaged "-1 dB/oct, the same as +5 / -2 dB" and Step 2 "5 dB and -2 dB". The figure shows Step 1 at +4.25 / -3.4. The 3 kHz mean is "+0.1 dB" in the text, and only 5 of 36 listeners went as far as +/-2 dB.

From my per-listener digitization (each listener's mean over 12 trials), SD across listeners: **bass 5.46 +/- 3.07 dB** (range -1.6 to +10.4), **treble -1.68 +/- 2.84 dB** (-5.7 to +6.7), **3 kHz +0.11 +/- 1.41 dB** (-2.9 to +2.9).

## Clusters (AHC on the filter settings, Figs 5, 6, 7)

Cluster membership comes from the Fig 7 x axis, so the listener IDs are exact.

| Cluster | Share | n | Listener IDs |
|---|---|---|---|
| C1 | 36% | 13 | 1, 3, 4, 8, 12, 15, 22, 28, 34, 36, 38, 39, 41 |
| C2 | 31% | 11 | 2, 6, 9, 10, 13, 17, 23, 27, 29, 31, 40 |
| C3 | 16.5% | 6 | 5, 14, 16, 30, 32, 35 |
| C4 | 16.5% | 6 | 7, 18, 19, 20, 24, 26 |

Filter settings per cluster. "Fig 6" means are as plotted (+/-0.1). The SD and range columns are mine, computed from the digitized Fig 7 per-listener means (95% CI error bars per listener are about +/-1 dB). The text values come from Section 4.3 and are as printed.

| Cluster | Bass mean (Fig 6) | Bass SD | Bass range | Treble mean (Fig 6) | Treble SD | Treble range | 3 kHz mean (Fig 6) | 3 kHz SD | Text (bass / treble) |
|---|---|---|---|---|---|---|---|---|---|
| C1 | +5.3 | 1.15 | 4.1 to 7.4 | -3.2 | 0.87 | -5.0 to -2.2 | +0.2 | 1.44 | +4.2 / -3.4 |
| C2 | +1.9 | 1.78 | -1.6 to 3.7 | +0.1 | 1.78 | -2.2 to 3.6 | -0.1 | 1.30 | +2 / "little" |
| C3 | +8.1 | 0.86 | 6.7 to 9.2 | +1.8 | 2.55 (one outlier at +6.7) | -0.7 to 6.7 | -0.3 | 1.74 | +8.6 / "little" |
| C4 | +9.4 | 0.70 | 8.5 to 10.4 | -5.1 | 0.48 | -5.7 to -4.3 | +1.0 | 1.05 | +9 / -4.8 |

Gains that reproduce the Fig 8 curves (my least-squares fit of the RBJ shelves on top of the plotted DF):

| | Avg 36 | C1 | C2 | C3 | C4 |
|---|---|---|---|---|---|
| Bass | 5.25 | 4.3 | 2.1 | 7.9 | 8.9 |
| Treble | -1.75 | -3.2 | +0.25 | +0.75 | -4.8 |

The Fig 8 curves don't fully match the Fig 6 means. They match the text instead, for C1 at 4.2 / -3.4 and C3 with little treble. They show no visible 3 kHz boost for C4. So treat Fig 6 (filter means) and Fig 8 (curves) as two slightly different summaries.

Fig 7's 3 kHz series is shifted right by one listener in the plot. It has 37 points for 36 listeners. With the shift applied, its cluster means match Fig 6 (C3 -0.33, C4 +0.97). Without it they don't (C4 +0.38). The 3 kHz SDs above use the shifted assignment.

Per-listener data I digitized (mean over 12 trials, dB):

| ID | Cl | Bass | Treble | 3k | ID | Cl | Bass | Treble | 3k |
|---|---|---|---|---|---|---|---|---|---|
| 1 | C1 | 4.1 | -2.6 | 0.3 | 2 | C2 | 2.6 | -1.1 | 0.9 |
| 3 | C1 | 7.4 | -4.0 | 0.2 | 6 | C2 | 3.2 | -2.1 | -0.2 |
| 4 | C1 | 6.7 | -2.6 | 1.4 | 9 | C2 | 2.3 | 0.4 | 0.1 |
| 8 | C1 | 5.8 | -2.2 | 1.6 | 10 | C2 | 3.7 | 1.3 | -2.8 |
| 12 | C1 | 6.0 | -2.6 | -1.1 | 13 | C2 | 2.3 | -2.2 | -0.2 |
| 15 | C1 | 4.6 | -2.9 | 1.1 | 17 | C2 | 2.2 | -1.0 | 0.4 |
| 22 | C1 | 4.1 | -5.0 | -1.5 | 23 | C2 | 2.9 | -1.2 | -2.5 |
| 28 | C1 | 5.0 | -4.3 | -2.4 | 27 | C2 | -1.4 | 0.9 | -0.1 |
| 34 | C1 | 4.2 | -3.7 | -0.8 | 29 | C2 | 1.9 | 3.6 | 1.2 |
| 36 | C1 | 5.4 | -2.4 | 1.6 | 31 | C2 | -1.6 | 1.5 | 0.8 |
| 38 | C1 | 4.9 | -2.6 | 2.5 | 40 | C2 | 3.2 | 1.1 | 0.2 |
| 39 | C1 | 7.1 | -3.9 | -0.9 | 5 | C3 | 6.7 | 1.1 | -2.0 |
| 41 | C1 | 4.4 | -3.4 | 0.3 | 14 | C3 | 8.0 | 1.7 | 1.4 |
| 7 | C4 | 9.1 | -5.0 | 1.2 | 16 | C3 | 9.2 | -0.7 | 1.2 |
| 18 | C4 | 9.9 | -4.3 | 0.6 | 30 | C3 | 8.6 | 1.6 | 0.2 |
| 19 | C4 | 8.5 | -5.4 | 0.7 | 32 | C3 | 7.8 | 6.7 | 0.1 |
| 20 | C4 | 10.4 | -5.7 | 2.9 | 35 | C3 | 8.5 | 0.5 | -2.9 |
| 24 | C4 | 9.8 | -5.1 | -0.2 | | | | | |
| 26 | C4 | 9.0 | -4.8 | 0.6 | | | | | |

### Demographics per cluster

The paper doesn't give demographics per cluster. Discriminant analysis on age, hearing loss, gender and experience: two functions explained 90% of the variance, but the centroids overlapped a lot. Overall correct classification was only 31%. C4 classified 100%. C4 was "all male, trained and with normal hearing and some with hearing loss" (contradictory as printed). Program had no significant effect. No other statistics (F, p) are reported.

## Target curves, Fig 8 (and Fig 9), 5128 frame, DF baseline

Fig 8 plots the 5128 DF and the five preferred curves on one dB axis. **The DF isn't 0 dB at low frequencies.** It reads -2.4 dB from 10 to 50 Hz and +1.9 dB at 1 kHz. The paper doesn't say how it's normalized. All curves meet at about +1.9 to +2.0 dB at 1 kHz. Figs 8 and 9 agree within 0.2 dB.

Absolute values as plotted (DF digitized; cluster curves = DF + fitted shelves, which match the traced pixels within +/-0.2 dB):

| Hz | 5128 DF | Avg 36 | C1 | C2 | C3 | C4 |
|---|---|---|---|---|---|---|
| 10 | -2.4 | 2.8 | 1.9 | -0.3 | 5.4 | 6.4 |
| 20 | -2.4 | 2.7 | 1.8 | -0.4 | 5.3 | 6.2 |
| 30 | -2.4 | 2.5 | 1.6 | -0.4 | 5.0 | 5.9 |
| 50 | -2.3 | 2.2 | 1.4 | -0.5 | 4.4 | 5.3 |
| 70 | -2.2 | 1.8 | 1.1 | -0.6 | 3.9 | 4.6 |
| 100 | -2.1 | 1.4 | 0.7 | -0.7 | 3.1 | 3.8 |
| 150 | -1.9 | 0.9 | 0.4 | -0.8 | 2.3 | 2.8 |
| 200 | -1.6 | 0.6 | 0.2 | -0.7 | 1.8 | 2.2 |
| 300 | -1.1 | 0.5 | 0.2 | -0.5 | 1.3 | 1.6 |
| 500 | 0.0 | 0.8 | 0.6 | 0.3 | 1.3 | 1.4 |
| 700 | 1.3 | 1.7 | 1.6 | 1.5 | 2.1 | 2.0 |
| 1000 | 1.9 | 2.0 | 1.8 | 2.0 | 2.4 | 2.0 |
| 1500 | 4.6 | 4.4 | 4.2 | 4.7 | 4.9 | 4.0 |
| 2000 | 8.0 | 7.6 | 7.3 | 8.1 | 8.3 | 7.0 |
| 3000 | 14.2 | 13.6 | 13.0 | 14.3 | 14.5 | 12.5 |
| 4000 | 12.1 | 11.3 | 10.6 | 12.2 | 12.5 | 9.9 |
| 5000 | 10.9 | 9.9 | 9.1 | 11.0 | 11.3 | 8.3 |
| 6000 | 9.8 | 8.8 | 7.9 | 10.0 | 10.3 | 6.9 |
| 7000 | 9.5 | 8.3 | 7.3 | 9.7 | 10.0 | 6.3 |
| 8000 | 10.0 | 8.7 | 7.7 | 10.2 | 10.6 | 6.5 |
| 10000 | 6.2 | 4.8 | 3.6 | 6.4 | 6.8 | 2.3 |
| 12000 | 3.7 | 2.2 | 0.9 | 3.9 | 4.4 | -0.5 |
| 15000 | 1.2 | -0.4 | -1.7 | 1.5 | 2.0 | -3.2 |
| 20000 | -2.1 | -3.9 | -5.3 | -1.9 | -1.4 | -6.9 |

The DF at 500 Hz to 4 kHz and at 12 kHz is hidden under other curves in the plot. I recovered it as (each curve minus its fitted shelves), averaged. The 4 or 5 curves agree within +/-0.2 dB.

**The same targets relative to the 5128 DF.** This is the form your DF-removed database wants. It's only the shelves. The left block is the fitted Fig 8 curves. The right block is built from the Fig 6 mean filter settings, including the 3 kHz peak, using Fig 4 Step 2 for the average.

| Hz | Avg 36 | C1 | C2 | C3 | C4 | Fig6 avg | Fig6 C1 | Fig6 C2 | Fig6 C3 | Fig6 C4 |
|---|---|---|---|---|---|---|---|---|---|---|
| 20 | 5.1 | 4.2 | 2.0 | 7.7 | 8.6 | 5.3 | 5.1 | 1.8 | 7.9 | 9.1 |
| 30 | 4.9 | 4.0 | 2.0 | 7.4 | 8.3 | 5.1 | 5.0 | 1.8 | 7.6 | 8.8 |
| 50 | 4.5 | 3.7 | 1.8 | 6.7 | 7.6 | 4.6 | 4.5 | 1.6 | 6.9 | 8.0 |
| 70 | 4.0 | 3.3 | 1.6 | 6.1 | 6.8 | 4.2 | 4.1 | 1.5 | 6.2 | 7.2 |
| 100 | 3.5 | 2.8 | 1.4 | 5.2 | 5.9 | 3.6 | 3.5 | 1.3 | 5.3 | 6.2 |
| 150 | 2.8 | 2.3 | 1.1 | 4.2 | 4.7 | 2.9 | 2.8 | 1.0 | 4.3 | 5.0 |
| 200 | 2.3 | 1.9 | 0.9 | 3.5 | 3.9 | 2.4 | 2.3 | 0.8 | 3.5 | 4.1 |
| 300 | 1.6 | 1.3 | 0.6 | 2.4 | 2.7 | 1.7 | 1.6 | 0.6 | 2.5 | 2.8 |
| 500 | 0.8 | 0.6 | 0.3 | 1.3 | 1.4 | 0.9 | 0.8 | 0.3 | 1.4 | 1.4 |
| 700 | 0.4 | 0.3 | 0.2 | 0.8 | 0.7 | 0.5 | 0.4 | 0.2 | 0.9 | 0.7 |
| 1000 | 0.1 | -0.1 | 0.1 | 0.5 | 0.1 | 0.1 | 0.0 | 0.1 | 0.6 | 0.1 |
| 1500 | -0.2 | -0.4 | 0.1 | 0.3 | -0.6 | -0.1 | -0.4 | 0.1 | 0.5 | -0.5 |
| 2000 | -0.4 | -0.7 | 0.1 | 0.3 | -1.0 | -0.3 | -0.7 | 0.0 | 0.5 | -0.8 |
| 3000 | -0.6 | -1.2 | 0.1 | 0.3 | -1.7 | -0.4 | -1.0 | -0.1 | 0.4 | -0.8 |
| 4000 | -0.8 | -1.5 | 0.1 | 0.4 | -2.2 | -0.7 | -1.4 | 0.0 | 0.8 | -2.0 |
| 5000 | -1.0 | -1.8 | 0.1 | 0.4 | -2.6 | -0.9 | -1.7 | 0.0 | 1.0 | -2.6 |
| 6000 | -1.1 | -2.0 | 0.2 | 0.5 | -3.0 | -1.0 | -2.0 | 0.1 | 1.1 | -3.1 |
| 7000 | -1.2 | -2.2 | 0.2 | 0.5 | -3.2 | -1.1 | -2.2 | 0.1 | 1.2 | -3.4 |
| 8000 | -1.3 | -2.3 | 0.2 | 0.6 | -3.5 | -1.2 | -2.3 | 0.1 | 1.3 | -3.7 |
| 10000 | -1.4 | -2.6 | 0.2 | 0.6 | -3.9 | -1.4 | -2.6 | 0.1 | 1.5 | -4.1 |
| 12000 | -1.5 | -2.8 | 0.2 | 0.7 | -4.2 | -1.5 | -2.8 | 0.1 | 1.6 | -4.4 |
| 15000 | -1.6 | -3.0 | 0.2 | 0.7 | -4.5 | -1.6 | -3.0 | 0.1 | 1.7 | -4.8 |
| 20000 | -1.7 | -3.2 | 0.2 | 0.7 | -4.7 | -1.7 | -3.2 | 0.1 | 1.8 | -5.0 |

These are relative to the DF with the DF's level taken as 0 at all frequencies. To renormalize, for example to 0 at 1 kHz, subtract the 1 kHz row.

### Fig 9 comparison curves (same 36 listeners, earlier study [Olive 2024, ref 15])

Har2019 = Harman IE 2019 target and SoundGuys target, as drawn in Fig 9 (same axis as Fig 8). Both were "highest rated and equally preferred" in that earlier test. They differ by up to 5 dB between 2 and 8 kHz. The paper says Cluster 3 comes closest to them, then the 36-listener average.

| Hz | Har2019 | SoundGuys | Har2019 minus DF | SoundGuys minus DF |
|---|---|---|---|---|
| 10 | 7.0 | 5.5 | 9.4 | 7.9 |
| 20 | 7.0 | 5.5 | 9.4 | 7.9 |
| 30 | 7.1 | 5.4 | 9.5 | 7.8 |
| 50 | 6.2 | 4.8 | 8.5 | 7.1 |
| 70 | 4.6 | 3.6 | 6.8 | 5.8 |
| 100 | 3.3 | 2.3 | 5.4 | 4.4 |
| 150 | -0.6 | 0.7 | 1.3 | 2.6 |
| 200 | -1.0 | 0.2 | 0.6 | 1.8 |
| 300 | -1.6 | 0.0 | -0.5 | 1.1 |
| 500 | -0.9 | 0.1 | -0.9 | 0.1 |
| 700 | 0.6 | 1.0 | -0.7 | -0.3 |
| 1000 | 2.0 | 1.9 | 0.1 | 0.0 |
| 1500 | 4.6 | 3.4 | 0.0 | -1.2 |
| 2000 | 8.2 | 6.8 | 0.2 | -1.2 |
| 3000 | 11.7 | 10.4 | -2.5 | -3.8 |
| 4000 | 11.6 | 8.8 | -0.5 | -3.3 |
| 5000 | 11.3 | 6.3 | 0.4 | -4.6 |
| 6000 | 11.4 | 5.3 | 1.6 | -4.5 |
| 7000 | 8.8 | 5.7 | -0.7 | -3.8 |
| 8000 | 5.5 | 6.6 | -4.5 | -3.4 |
| 10000 | -0.4 | 5.1 | -6.6 | -1.1 |
| 12000 | -0.2 | 3.4 | -3.9 | -0.3 |
| 15000 | -4.2 | 1.9 | -5.5 | 0.6 |
| 20000 | -14.2 (+/-3) | -15.2 (+/-3) | -12.0 | -13.0 |

Har2019 has a dip of about -1.5 to -2 dB at 170 Hz and 400 Hz that the plain shelves don't have. My Har2019 bass readings from 100 to 300 Hz are +/-0.5 dB.

## Paper 2 conclusions (as stated) and inconsistencies

1. Four listener segments. Relative to DF, bass ranged from +2 to +9 dB. Treble ranged from -5 to +2 dB in the conclusions and -5 to +1 in the abstract.
2. The mean 3 kHz adjustment was negligible (+0.1 dB). 5 of 36 listeners went to about +/-2 dB. The author suggests this may be partly methodological, since only bass and treble started randomized and the mid started at 0. Lorho (2009) found a +4 dB preferred 3 kHz level, "almost 10 dB lower" than here, which is garbled as printed.
3. Demographics don't predict cluster membership, except C4.
4. "None of the clusters found the DF target acceptable unless the bass was increased by +2 to +9 dB." Most tastes fit within +/-3 dB of bass and treble adjustment around a good target. The ranges between segments: bass about 7 dB (6.7 dB in 4.2) and treble 6.3 dB in 4.2. Fig 6 gives bass 7.5 and treble 6.9. The "3 kHz range < 1 dB" claim contradicts Fig 6, which spans -0.3 to +1.0.
5. Comparison with Olive 2019 segmentation (OE headphones): 64% / 21% / 15% clusters with about 7 to 8 dB bass range and 1 to 2 dB treble range. The IEM MOA treble range here is much bigger.

Other glitches: female age SD vs range, "B&K 512", "Cockus", the text sentence in 4.2 cut off mid-word ("much greater than the"), and the text's C1/C3 numbers don't match Fig 6.
