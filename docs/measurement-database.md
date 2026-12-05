# Measurement database

The scraper collects 40,813 measurements from squig.link, Hangout Audio, headphonedatabase.com and peqDB, with permission from each. `eq-db-pack` turns them into three files the app loads, and `eq-db` reads them in the browser through eq-wasm's `MeasurementDatabase`.

```bash
cargo run --release -p eq-db-pack -- --scrape scraper/out --dest web/public/db --review /tmp/review.txt
```

It takes about 11 seconds.

## What comes out

| File | Size | What it holds |
| --- | --- | --- |
| `curves.bin` | 5.39 MB | 63,141 curves (L and R) |
| `catalog.json.zst` | 0.57 MB | Products, sites, measurers, rigs, credit and source links |
| `shapes.bin.zst` | 0.47 MB | One 48-point shape per product, for similarity |

From the 40,813 measurements, 5,353 peqDB copies of curves another source already has are dropped, along with 50 whose names a site cut short (like "M"). That leaves 35,409 measurements in 18,226 products and 10,006 models.

## Curves

Every curve is resampled onto one 384-point log grid from 20 Hz to 20 kHz. Where a source has more than one point per grid step (headphonedatabase.com has 54,585), they're averaged over the step so the curve doesn't alias.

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

The catalog also holds targets and bounds, listed by hand in `crates/eq-db-pack/targets.json`. Each names its files, upper then lower for bounds, in any format the app reads. Their curves go in `curves.bin` after the measurements', on the same grid, with any Diffuse Field already out.

The two preference bounds are traced from a Headphones.com article, which can't ship until Headphones.com says yes. They're marked `dev_only`. The packer leaves them out unless it gets `--include-dev-only`, and a production build hides them even if they're in the files. So build the dev copy with the flag and anything you deploy without it:

```bash
cargo run --release -p eq-db-pack -- --scrape scraper/out --dest web/public/db --include-dev-only
```

## In the app

The search bar at the top finds products as you type, ahead of the DF curves and other entries. Picking one opens it in the dropdown: every measurement with who made it, the rig, the sample and a link to where it was published, each with an Add button. Below that are up to 8 products that sound similar, and picking one opens it.

Add averages left and right and picks a DF from the rig: 5128 for a 5128, IEM for a 711, KEMAR for a GRAS 43AG, and for an unknown rig IEM or KEMAR by what was measured. It can be changed in the curve's settings like any other.

The catalog and shapes load with the app. The curve file only loads on the first Add, which took 82 ms from the dev server and 52 ms after that.

Search used to list the fixtures by hand too. The database has every one of them but the prototype measurement (FiiO FT1 with 23 measurements, Nothing Ear (3), several Logitech headsets), so those entries are gone. The dev Examples menu still loads the fixture files directly.

`web/public/db` is gitignored, since it's built from `scraper/out`, which isn't in git either. A deploy needs the three files copied there.
