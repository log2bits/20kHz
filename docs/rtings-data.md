# RTINGS data

RTINGS gave us permission to use their measurements. Before this, everything we had from them came through AutoEQ. This covers what I fetched, how it went into the database, and how their data holds up. Numbers are from the 2026-12-06 run.

## What's there

Their headphone graph tool lists 939 products on test bench 2.3. In-ears and earbuds are in the same list, since RTINGS has one graph tool for all of them, and AutoEQ has only renamed copies of 4 products that aren't on it. Every one went through on the first run with no refusals or retries.

| What | Products |
|---|---|
| Current bench, B&K 5128, raw left and right | 227 (135 over-ear, 87 in-ear, 5 earbuds) |
| Old bench only (HEAD HMS II.3) | 502, all but 2 in AutoEQ |
| No frequency response graph | 210, all but 7 in AutoEQ |

The 7 with nothing anywhere are mostly bone conduction, like the Shokz OpenRun Air 2, which RTINGS doesn't graph. The 2 old-bench ones missing from AutoEQ, the Fairphone Fairbuds XL 2023 and HyperX Cloud II Wireless 2020, are left out for now.

A current-bench file holds the left and right channels, every reseat (5 for over-ears, 3 for in-ears), four targets and RTINGS' own DF. The sound profile's Left is identical to their raw left test, so it's the raw curve. On the old bench the sound profile is drawn against their target. Their raw old-bench tests match AutoEQ's files to 0.01 dB, so the AutoEQ source keeps covering those. No DF for the HMS II.3 is published as numbers, so its curves take ISO 11904-1 as a stand-in, which lines them up with other sites better than the four DFs the guesser used to split them across. They don't teach the guesser. The measurement database doc has the numbers.

## How it gets in

- `node scrape.js rtings` saves each product's graph under `scraper/out/rtings/headphones/` and turns current-bench graphs into L and R curves on the B&K 5128 rig. It's part of `node scrape.js all`, so `scripts/update-database.sh` runs it daily, after AutoEQ syncs.
- Names follow AutoEQ's tidied RTINGS names when AutoEQ has the product, like "Life Q20 Wireless" becoming "Life Q20". Otherwise a trailing "Truly Wireless" or "Wireless" is dropped, since RTINGS adds that and other sites don't.
- It goes at one request a second. It stops for the day after 10 refusals in a row, retries failures once, and only marks a product as having no graph when RTINGS says so. Saved graphs are checked again after a week, which picks up retests. A full first run takes about 30 minutes.
- In the pack, a re-hosted copy now also gives way when the same measurer has the product on their own site on the same known rig. AutoEQ's snapshot is from July 2025, and RTINGS has revised some 5128 results by 1 to 5 dB since, so 17 outdated RTINGS copies were counting RTINGS twice. The rule also drops 29 Super Review, 14 Kuulokenurkka, 8 Filk and 8 kr0mka copies for the same reason. I first tried dropping every copy whose measurer has their own site, but that threw out 680 real measurements from other units and rigs, so I backed it out.

The database went from 40,366 to 40,426 measurements.

## How it holds up

Each site is scored against the other sites that measured the same products, in the reference domain. 1.0 is a typical site, and lower is better.

| | Products shared | Score | Rank |
|---|---|---|---|
| RTINGS 5128, headphones | 87 | 1.04 | 26 of 40 |
| RTINGS HMS II.3 (AutoEQ), headphones | 65 | 1.23 | 36 of 40 |
| RTINGS 5128, in-ears | 54 | 1.51 | 141 of 145 |
| RTINGS HMS II.3 (AutoEQ), in-ears | 71 | 1.68 | 144 of 145 |

- **Headphones are fine.** With their steady offset taken out, the scatter is 0.98 times typical, and 2% of products look like a different unit or mode.
- **Their 5128 reads hot in the treble.** It's 3.7 dB above the other sites at 10 kHz, at the median of 89 shared over-ears. Their own published 5128 DF doesn't fix it. Taken off instead of ours, it cuts 10 kHz to 1.9 dB but adds 1.5 dB at 3 kHz and pulls 12 to 15 kHz 1 to 2 dB low, so the RMS offset only goes from 0.77 to 0.74 dB. Their in-ear JM-1 DF matches ours within 0.5 dB.
- **In-ears are weak.** The miss is mostly below 2 kHz (2.1 times typical from 200 Hz to 2 kHz), and 13% look like a different fit outright, like the AirPods 5 and Galaxy Buds 3. Many are earbuds and true wireless sets whose seal on a 5128 varies.
- **Reseats** move a single over-ear about 1.0 dB from 2 to 10 kHz and 2.3 dB above 10 kHz. In-ears move 0.3 dB through the mids and 1.4 dB above 10 kHz.

## Old bench against their own retests

Only 8 over-ears are in both AutoEQ's HMS II.3 folder and on the current bench, so this is thin. After the steady rig difference, a retest moves 1.9 dB RMS at the median and 4.9 dB at worst (Sony MDR-7506).

## The Life Q20

RTINGS lists two of them, "Life Q20 Wireless" (2019) and "Life Q20 2024". The curve that looked wrong was the 2024 model, which matches RTINGS' graph of it exactly. AutoEQ's file is the 2019 one. The gap between them, 6.6 dB RMS, is bigger than any real retest above, which fits two different products.

## Left to do

- Decide whether RTINGS' treble offset should be taken out, for example by a per-site correction learned from shared products.
- The AirPods Max 2 and Dan Clark Audio Aeon 2 Noire are filed as IEMs, since more sites list them under IEMs than headphones. That came before RTINGS, but it puts two RTINGS over-ears on the IEM DF. A product's category could weigh sites that state the form, like RTINGS, over a site's catch-all list.
