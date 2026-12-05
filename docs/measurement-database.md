# Measurement database

The scraper collects 47,628 measurements from squig.link, Hangout Audio, headphonedatabase.com, peqDB and AutoEQ, with permission from each. `scripts/update-database.sh` scrapes what's new and repacks, for a daily timer (see `server-update.md`). `eq-db-pack` turns them into four files the app loads, and `eq-db` reads them in the browser through eq-wasm's `MeasurementDatabase`.

```bash
cargo run --release -p eq-db-pack -- --scrape scraper/out --dest web/public/db --review /tmp/review.txt
```

It takes about 12 seconds.

## What comes out

| File | Size | What it holds |
| --- | --- | --- |
| `curves.bin` | 5.91 MB | 68,105 curves (L and R, or one averaged curve from AutoEQ) |
| `catalog.json.zst` | 0.66 MB | Products, sites, measurers, rigs, targets, DFs, credit and source links |
| `shapes.bin.zst` | 0.22 MB | One 48-point shape per product with a DF, for similarity |
| `targets.bin` | 0.05 MB | 387 curves: targets, bounds, Diffuse Fields and measurement spreads |

peqDB and AutoEQ re-host measurers who also run their own sites. So a peqDB curve is dropped when a direct source has the same product within 0.5 dB, and an AutoEQ curve when a direct source or peqDB does. That drops 7,207 copies, 1,857 of them from AutoEQ, along with 50 whose names a site cut short (like "M"). That leaves 40,370 measurements in 21,157 products and 11,519 models.

14,841 of those come from sites that have no DF, so they're raw.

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

Each measurement is compensated by its own site's Diffuse Field, from the DF list below. A site's DF is picked by name, skipping deltas, tilts and targets with added bass or treble. A site that publishes no DF but measures everything on one named rig gets the DF its rig's sites take off. Among the sites on that rig that publish a DF, the DF with the most measurements wins, but a DF only counts on its home rig, the rig most of the sites using it measure on. That keeps squig's stock DF, which some KEMAR sites left in place, from spreading to other KEMAR sites, since its home is the 711. That gives 73 sites and 9,444 measurements a DF: 5128 DF for the 5128 (Headphone Database and Earphones Archive among them), ISO 11904-1 DF for the 711, GRAS KEMAR DF for the KB501X, KEMAR DF (KB006x) for the KB006X and the 43AG DF for the 43AG. I picked this over a lookup table by name, since the name that fits the KB501X, "KEMAR DF (KB50xx)", belongs to a file with a 10 dB notch at 9.4 kHz that its own sites' curves don't show. The HMS II.3 stays raw, since no site on it publishes a DF. So do sites that don't name their rig or mix rigs. I used to estimate one: the site's median measurement minus how far a median measurement sits above DF on the sites that publish one. Tried on the 74 sites that do publish one, each left out of its own estimate, it lands within 0.9 dB RMS (20 Hz to 16 kHz) on the median site, but only because most of them share squig's stock DF. On a site with a different rig it misses by 2 to 4.7 dB RMS and up to 14 dB in the treble: crinacle's 5128 and 711 databases, the KEMAR headphone sites and foxtoldmeso's 5128. A site's median also depends on what it reviews. Those misses fall where an EQ works, so estimates stay off. They have no shape, so they're left out of similar products and the measurement spread, and the app asks for a DF when one is added.

## Diffuse Fields

74 sites publish a DF, but there are only 13 distinct curves. 65 sites ship squig.link's stock "Diffuse Field", which is the app's built-in IEM curve to 0.01 dB and AutoEQ's ISO 11904-1 to 0.16 dB. So the packer keeps each distinct curve once:

- Every plain DF any site publishes is compared with the built-ins and with each other, leveled from 200 Hz to 2 kHz. Within 0.5 dB RMS from 20 Hz to 16 kHz is the same curve.
- One that matches a built-in takes the built-in's name and id. The app lists the built-in once and adds who publishes it to its note. That covers 5128 DF, ISO 11904-1 DF and GRAS KEMAR DF.
- Others take their most common name that says which rig, like "KEMAR DF (KB50xx)". One only ever called "Diffuse Field" is named for the rig its site measures on, or the site.
- Different versions under one name, like Aquaphobic's and JaRaBa's 4128 DFs (1.0 dB RMS apart), are averaged into one curve with the plain name. Both sites then take the average off.
- A name gets the rig of the sites that take it off their own curves, by measurement count, unless it already says it. So squig's stock curve is "ISO 11904-1 DF (IEC 711)", and the averaged 4128 is "4128 DF (IEC 711)", since the sites using it measure on 711s. Without that, a measurement from a site that says "clone IEC 711" showed an ISO DF, which looked like a mistake.
The catalog lists them as `diffuse_fields`, and a site or target points into that list. The app shows the same list in every DF dropdown and in search. The built-in AutoEQ ISO 11904-1 curve was dropped, since the squig one is the same within 0.16 dB.

A product's shape is its measurements' average from 20 Hz to 10 kHz in 48 bins, minus its own mean. Similar products are the closest shapes by RMS dB in the same category (IEM, earbuds or headphones), leaving out the product's own variants. The HD 600's nearest are the HD 6XX, HD 650 and HD 580. Over 18,226 products it takes about 1 ms in wasm.

## Timing in wasm

Opening the catalog and shapes takes 45 ms, a search 3 ms, similar products 1 ms, and one measurement's curves 2.3 ms. The database adds 219 KB to the wasm before wasm-opt, mostly ruzstd and the catalog's serde code.

## Targets and bounds

`targets.bin` is a curve blob like `curves.bin`, at 0.02 dB steps instead of 0.2. Targets are smooth and few, so the finer steps cost little, and at 0.2 dB a slow slope like a bound's turned into stairs.

It holds four kinds of curve:

- **Diffuse Fields.** The DF list above. The app takes a measurement's own site DF off it.
- **Site targets.** Every target the sites publish besides their DFs, from sites that publish a DF (a raw target needs one to come off), 368 kept from 1,333. Many sites carry the same files, so a copy is merged when it matches another of the same name within 0.5 dB RMS, raw or with each site's DF off. The most widely carried keeps the plain name, and other versions get their site's name after it. A target is stored as its site drew it, with that site's DF to take off, except deltas (names with a delta mark), which are drawn against DF already. Plain DFs aren't listed here, since they're in the DF list.
- **Listed targets.** `crates/eq-db-pack/targets.json` lists targets and bounds by hand. Each names its files, upper then lower for bounds, in any format the app reads. The two preference bounds there are traced from a Headphones.com article, which has said yes. An entry marked `dev_only` is left out unless the packer gets `--include-dev-only`.
- **Measurement spreads.** How far measurements of one headphone sit apart at each frequency, per category. For every product measured on two or more sites, each measurement's distance from the product's average, with site DFs off and curves leveled at 200 Hz to 2 kHz, is pooled into a median absolute deviation, scaled to an SD and smoothed over about 1/6 octave. IEMs come from 2,018 products and headphones from 152, now that sites without a DF are left out. Earbuds have too few. The app adds it either side of a target curve to make bounds, so an EQ doesn't chase what nobody can pin down for one listener.

| Hz | 30 | 100 | 500 | 1k | 3k | 6k | 10k | 16k |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| IEM SD, dB | 1.1 | 0.7 | 0.2 | 0.3 | 0.8 | 1.4 | 2.4 | 3.4 |
| Headphones SD, dB | 2.3 | 1.5 | 0.5 | 0.7 | 1.3 | 2.0 | 3.8 | 3.4 |

## In the app

With nothing typed, the search bar shows the five most measured products, the most widely carried targets, the bounds and the DF curves, each with a row that lists all of its kind. Typing finds products ahead of everything else. Picking a product opens it in the dropdown: every measurement with who made it, the rig, the sample and a link to where it was published, each with an Add button, and "Average all", which adds every measurement faint plus an expression curve averaging them.

Add averages left and right and picks the site's own DF in the curve's DF menu. When the site publishes none but names its rig, the curve gets that rig's DF and its note says why. Otherwise it comes in raw with a warning saying so, and a DF can be picked in its settings like any other.

Similar products moved out of the dropdown. Every curve on the graph has a button that finds the ten products closest to it as drawn, so custom curves and expressions work too.

The catalog, shapes and targets load with the app. The curve file only loads on the first Add, which took 82 ms from the dev server and 52 ms after that.
