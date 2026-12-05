# Measurement database

The scraper collects 40,813 measurements from squig.link, Hangout Audio, headphonedatabase.com and peqDB, with permission from each. `eq-db-pack` turns them into three files the app loads, and `eq-db` reads them in the browser through eq-wasm's `MeasurementDatabase`.

```bash
cargo run --release -p eq-db-pack -- --scrape scraper/out --dest web/public/db --review /tmp/review.txt
```

It takes about 11 seconds.

## What comes out

| File | Size | What it holds |
| --- | --- | --- |
| `curves.bin` | 5.40 MB | 63,230 curves (L and R) |
| `catalog.json.zst` | 0.57 MB | Products, sites, measurers, rigs, credit and source links |
| `shapes.bin.zst` | 0.47 MB | One 48-point shape per product, for similarity |

From the 40,813 measurements, 5,354 peqDB copies of curves another source already has are dropped, leaving 35,459 measurements in 18,272 products and 10,039 models.

## Curves

Every curve is resampled onto one 384-point log grid from 20 Hz to 20 kHz. Where a source has more than one point per grid step (headphonedatabase.com has 54,585), they're averaged over the step so the curve doesn't alias.

Values are rounded to 0.2 dB steps (max error 0.1 dB), stored as the change from point to point as zigzag varints, and zstd'd in blocks of 256 curves. Most changes on this grid are 0, which is why it packs to 85 B a curve. The compression benchmark in `scraper/compress/RESULTS.md` has the alternatives I tried.

Blocks decode on their own, so the app only unpacks the 256 curves around the one someone picks. Bigger blocks compress a bit better (5.16 MB at 2,048) but each lookup decodes eight times as much.

## Products

A product is a brand, a model and a variant like tips or pads. Variants of one model share a family. A few rules line the names up across sources:

- The brand is the longest brand name known from squig.link that the name starts with, so "KIWI EARS QUARTET" gets "Kiwi Ears".
- Keys ignore case, spacing, punctuation and accents. "BLESSING2:DUSK" and "Blessing 2 Dusk" match.
- Brackets, peqDB's variant field and "w/ ..." become the variant. Words in peqDB's variant field that only repeat the model are dropped.
- "sample 2", "unit 2" and a bracketed "S2" mark a second unit of the same product. A last "S2" in the model only counts when the same site also has the plain model or another S number, so "Dunu Titan S2" stays a model.
- A collaborator comes off the front of the model when the brand also has the model without it. "Truthear x Crinacle Zero: Red" and "Truthear Zero Red" both become Zero Red, which now has 85 measurements, or 107 with its variants.
- `crates/eq-db-pack/aliases.json` merges models names can't, like "Z1R" and "IER-Z1R".

`--review` writes pairs of models from one brand with near names and shapes within 0.6 dB, for adding to the alias list by hand. Most of the 499 are real variants like colors and switch settings.

## Similarity

Each measurement is compensated by its own site's Diffuse Field target. The target is picked by name, skipping deltas, tilts and targets with added bass or treble. 53 sites ship no plain Diffuse Field target. For those with at least 20 measurements, the target is estimated as their median measurement minus how far a median measurement sits above Diffuse Field on the sites that have one. Each site in the catalog records which it got.

A product's shape is its measurements' average from 20 Hz to 10 kHz in 48 bins, minus its own mean. Similar products are the closest shapes by RMS dB in the same category (IEM, earbuds or headphones), leaving out the product's own variants. The HD 600's nearest are the HD 6XX, HD 650 and HD 580. Over 18,272 products it takes about 1 ms in wasm.

## Timing in wasm

Opening the catalog and shapes takes 45 ms, a search 3 ms, similar products 1 ms, and one measurement's curves 2.3 ms. The database adds 219 KB to the wasm before wasm-opt, mostly ruzstd and the catalog's serde code.
