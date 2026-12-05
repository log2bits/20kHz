# Measurement database

The scraper collects 40,813 measurements from squig.link, Hangout Audio, headphonedatabase.com and peqDB, with permission from each. `eq-db-pack` turns them into four files the app loads, and `eq-db` reads them in the browser through eq-wasm's `MeasurementDatabase`.

```bash
cargo run --release -p eq-db-pack -- --scrape scraper/out --dest web/public/db --review /tmp/review.txt
```

It takes about 12 seconds.

## What comes out

| File | Size | What it holds |
| --- | --- | --- |
| `curves.bin` | 5.42 MB | 63,147 curves (L and R) |
| `catalog.json.zst` | 0.57 MB | Products, sites, measurers, rigs, targets, credit and source links |
| `shapes.bin.zst` | 0.46 MB | One 48-point shape per product, for similarity |
| `targets.bin` | 0.09 MB | 623 curves: targets, bounds, site Diffuse Fields and measurement spreads |

From the 40,813 measurements, 5,350 peqDB copies of curves another source already has are dropped, along with 50 whose names a site cut short (like "M"). That leaves 35,412 measurements in 18,226 products and 10,006 models.

## Curves

Every curve is resampled onto one 384-point log grid from 20 Hz to 20 kHz. Where a source has more than one point per grid step (headphonedatabase.com has 54,585), they're averaged over the step so the curve doesn't alias. Where it has fewer, a monotone cubic bends through its points without a corner at each one or overshooting them.

Values are rounded to 0.2 dB steps (max error 0.1 dB), stored as the change from point to point as zigzag varints, and zstd'd in blocks of 256 curves. Most changes on this grid are 0, which is why it packs to 85 B a curve. The compression benchmark in `scraper/compress/RESULTS.md` has the alternatives I tried.

Blocks decode on their own, so the app only unpacks the 256 curves around the one someone picks. Bigger blocks compress a bit better (5.16 MB at 2,048) but each lookup decodes eight times as much.

## Products

A product is a brand, a model and a variant like tips or pads. Variants of one model share a family. A few rules line the names up across sources:

- The brand is the longest brand name known from squig.link that the name starts with, so "KIWI EARS QUARTET" gets "Kiwi Ears".
- Keys ignore case, spacing, punctuation and accents. "BLESSING2:DUSK" and "Blessing 2 Dusk" match.
- A leading "*", which earphonesarchive uses for fakes and mods, comes off.
- Brackets, peqDB's variant field and "w/ ..." become the variant. Words in peqDB's variant field that only repeat the model are dropped.
- "sample 2", "unit 2" and a bracketed "S2" mark a second unit of the same product. A last "S2" in the model only counts when the same site also has the plain model or another S number, so "Dunu Titan S2" stays a model.
- A collaborator comes off the front of the model when the brand also has the model without it. "Truthear x Crinacle Zero: Red" and "Truthear Zero Red" both become Zero Red, which now has 85 measurements, or 107 with its variants.
- `crates/eq-db-pack/aliases.json` merges models names can't, like "Z1R" and "IER-Z1R".

`--review` writes pairs of models from one brand with near names and shapes within 0.6 dB, for adding to the alias list by hand. Most of the 499 are real variants like colors and switch settings.

## Similarity

Each measurement is compensated by its own site's Diffuse Field target. The target is picked by name, skipping deltas, tilts and targets with added bass or treble. 53 sites ship no plain Diffuse Field target. For those with at least 20 measurements, the target is estimated as their median measurement minus how far a median measurement sits above Diffuse Field on the sites that have one. Each site in the catalog records which it got.

A product's shape is its measurements' average from 20 Hz to 10 kHz in 48 bins, minus its own mean. Similar products are the closest shapes by RMS dB in the same category (IEM, earbuds or headphones), leaving out the product's own variants. The HD 600's nearest are the HD 6XX, HD 650 and HD 580. Over 18,226 products it takes about 1 ms in wasm.

## Timing in wasm

Opening the catalog and shapes takes 45 ms, a search 3 ms, similar products 1 ms, and one measurement's curves 2.3 ms. The database adds 219 KB to the wasm before wasm-opt, mostly ruzstd and the catalog's serde code.

## Targets and bounds

`targets.bin` is a curve blob like `curves.bin`, at 0.02 dB steps instead of 0.2. Targets are smooth and few, so the finer steps cost little, and at 0.2 dB a slow slope like a bound's turned into stairs.

It holds four kinds of curve:

- **Site Diffuse Fields.** Each site's own DF target, or the estimate from Similarity below. A site records which, and its curve. The app takes a measurement's own site DF off it.
- **Site targets.** Every target the sites publish, 448 kept from 1,333. Many sites carry the same files, so a copy is merged when it matches another of the same name within 0.5 dB RMS, raw or with each site's DF off. The most widely carried keeps the plain name, and other versions get their site's name after it. A target is stored as its site drew it, with that site's DF to take off, except deltas (names with a delta mark), which are drawn against DF already. A site's own DF target isn't listed, since it's flat once off.
- **Listed targets.** `crates/eq-db-pack/targets.json` lists targets and bounds by hand. Each names its files, upper then lower for bounds, in any format the app reads. The two preference bounds there are traced from a Headphones.com article, which has said yes. An entry marked `dev_only` is left out unless the packer gets `--include-dev-only`.
- **Measurement spreads.** How far measurements of one headphone sit apart at each frequency, per category. For every product measured on two or more sites, each measurement's distance from the product's average, with site DFs off and curves leveled at 200 Hz to 2 kHz, is pooled into a median absolute deviation, scaled to an SD and smoothed over about 1/6 octave. IEMs come from 3,054 products and headphones from 642. Earbuds have too few. The app adds it either side of a target curve to make bounds, so an EQ doesn't chase what nobody can pin down for one listener.

| Hz | 30 | 100 | 500 | 1k | 3k | 6k | 10k | 16k |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| IEM SD, dB | 1.1 | 0.7 | 0.2 | 0.3 | 0.8 | 1.4 | 2.4 | 3.4 |
| Headphones SD, dB | 2.3 | 1.5 | 0.5 | 0.7 | 1.3 | 2.0 | 3.8 | 3.4 |

## In the app

With nothing typed, the search bar shows the five most measured products, the most widely carried targets, the bounds and the DF curves, each with a row that lists all of its kind. Typing finds products ahead of everything else. Picking a product opens it in the dropdown: every measurement with who made it, the rig, the sample and a link to where it was published, each with an Add button, and "Average all", which adds every measurement faint plus an expression curve averaging them.

Add averages left and right and takes off the site's own DF. A warning shows when that DF is estimated. Sites with neither fall back to a built-in DF picked from the rig. It can be changed in the curve's settings like any other.

Similar products moved out of the dropdown. Every curve on the graph has a button that finds the ten products closest to it as drawn, so custom curves and expressions work too.

The catalog, shapes and targets load with the app. The curve file only loads on the first Add, which took 82 ms from the dev server and 52 ms after that.
