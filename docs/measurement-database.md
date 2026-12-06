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
| `targets.bin` | 0.05 MB | Targets, bounds, Diffuse Fields, measurement spreads and populations |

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

Each measurement is compensated by its own Diffuse Field, the one on the list below for the rig its site states. A measurement on a rig without one, or on a site that doesn't say, gets the DF guesser's pick from its own curve when the guesser is at least 70% sure. Below that it has no DF, so it has no shape and is left out of similar products and the measurement spread. The app shows a check for a DF from the rig, the guesser's sureness for a guessed one, and a warning for none.

## Diffuse Fields

Sites publish DF files, but a site's file doesn't decide anything. 65 sites ship squig.link's stock "Diffuse Field" whatever they measure on, and some publish a target as their "DF". So the app has one DF per rig, each from the best source I found:

| DF | IEMs on | Headphones and earbuds on | Source |
| --- | --- | --- | --- |
| ISO 11904-1 DF | IEC 711, 43AG, 43AC, 45BC, KEMAR | none | The ISO 11904-1 eardrum average. squig.link's stock DF and AutoEQ's "Diffuse field ISO 11904-1" to 0.16 dB. |
| B&K 5128 DF | none | 5128 | The 5128 community's DF, AutoEQ's "Diffuse field 5128" to 0.28 dB. |
| JM-1 DF (5128) | 5128 | none | Crinacle's population-average DF for IEMs on a 5128, by Joel Merrifield. Fox Told Me So's copy matches to 0.16 dB. |
| KEMAR KB50xx DF | none | KB50xx pinna, 43AG | Headphones.com's calculation from oratory1990's free-field measurements. |
| KEMAR KB006x DF | none | KB006x pinna | As Gadgetry Tech, listener, JaRaBa and Filk publish it, all within 0.05 dB. None of them says who calculated it. |

An IEM goes past the pinna, so IEMs on any 711-type coupler take the eardrum DF whatever head they sit in. The 5128 has its own ear canal, so its IEMs take JM-1, which weights that canal against the ISO average and lands within 0.4 dB of the ISO curve. That's what Crinacle's 2025 IEF write-up says to use. I checked it on the 202 IEMs Crinacle measured on both a 711 and a 5128. They differ by about 1.9 dB RMS whichever DF comes off, so the pairs can't pick between JM-1 and the community 5128 DF. I left out B&K's own 5128 curve from its manual, which runs 5 dB above the community one at 15 kHz, AutoEQ's GRAS KEMAR DF, which sits within 0.5 dB of the ISO one and so can't be a head with a pinna, a 4128 DF no 4128 in the data uses, and Bry Audio Reviews' "DF", which is the Etymotic target. The list is `BUILTIN_COMPENSATIONS` in eq-core, and the catalog lists it as `diffuse_fields`. The site's Diffuse fields page (`web/diffuse-fields.html`) writes up all of this for readers, with a chart and a card for each DF.

A product's shape is its measurements' average from 20 Hz to 10 kHz in 48 bins, minus its own mean. Similar products are the closest shapes by RMS dB in the same category (IEM, earbuds or headphones), leaving out the product's own variants. The HD 600's nearest are the HD 6XX, HD 650 and HD 580. Over 18,226 products it takes about 1 ms in wasm.

## Timing in wasm

Opening the catalog and shapes takes 45 ms, a search 3 ms, similar products 1 ms, and one measurement's curves 2.3 ms. The database adds 219 KB to the wasm before wasm-opt, mostly ruzstd and the catalog's serde code.

## Targets and bounds

`targets.bin` is a curve blob like `curves.bin`, at 0.02 dB steps instead of 0.2. Targets are smooth and few, so the finer steps cost little, and at 0.2 dB a slow slope like a bound's turned into stairs.

It holds four kinds of curve:

- **Diffuse Fields.** The DF list above. The app takes each measurement's DF off it.
- **Site targets.** Every target the sites publish besides their DFs, from sites that publish a DF (a raw target needs one to come off), 368 kept from 1,333. Many sites carry the same files, so a copy is merged when it matches another of the same name within 0.5 dB RMS, raw or with each site's DF off. The most widely carried keeps the plain name, and other versions get their site's name after it. A target is stored as its site drew it, with the DF of the rig it was drawn on. Deltas (names with a delta mark) are raw too. Plain DFs aren't listed here, since they're in the DF list.
- **Well-known targets.** `crates/eq-db-pack/target_registry.json` lists the targets people use most, like Harman IE 2019, IEF Preference 2025 and Harman OE 2018, each with who made it, the rig it was drawn on, that rig's DF, a source for the rig, a rank and the names sites give it. A target's shape can't say its rig, since a preference tilt hides the gap between DFs (ISO 11904-1 and JM-1 differ by 0.3 dB once a smooth curve is off), so for these the list decides. Site copies under one of an entry's names that match the most widely carried of them within 0.5 dB merge into one target with the entry's name, and it lists ahead of every other target in rank order. A copy under one of those names that's drawn differently stays separate, with its site's name after it. 15 entries cover 56 copies.
- **Conversions to the 5128.** Rigs still disagree after their DFs come off. An IEM on a 711 coupler reads 3 to 4 dB louder from 60 to 250 Hz than the same IEM on a B&K 5128 with JM-1 off. So the packer measures, per category, what to add after each DF to read like a 5128 with its DF off: JM-1 for IEMs and the 5128 DF for headphones. Products measured both ways, on sites that state their rig, each give the gap between their average curves, set to 0 dB at 800 to 1250 Hz, and the median across products is the conversion, smoothed over about 1/6 octave. Above 6 kHz the gap turns on insertion depth and pad seal more than the rig, so it fades out by 10 kHz. Two DFs for the 5128 convert exactly, by the gap between their curves. IEMs on ISO 11904-1 come from 674 products, headphones on KEMAR KB50xx from 161 and on KB006x from 117. The app folds a conversion into the DF it takes off, so the graph and the EQ both see it, and similar headphones are worked out on converted curves.
- **Listed targets.** `crates/eq-db-pack/targets.json` lists targets and bounds by hand. Each names its files, upper then lower for bounds, in any format the app reads. The two preference bounds there are traced from a Headphones.com article, which has said yes. An entry marked `dev_only` is left out unless the packer gets `--include-dev-only`.
- **Measurement spreads.** How far one measurement of a headphone sits from the truth, per category. Each product measured on two or more sites under the same DF gives each measurement's difference from the group's average. Curves under different DFs are kept apart, since the gap between rigs is the conversion's to fix. Each curve is leveled by its mean, weighted by how steady each frequency is, and the pooled differences give a variance at each frequency, smoothed over about 1/6 octave and shipped as an SD. IEMs come from 3,286 products and headphones from 823. Earbuds have too few.
- **Populations.** What a product of each category typically measures like, and how real products differ from it. Each product's measurements that are on its category's reference rig, or converted to it, are leveled and averaged. The average of those is the typical product. Their variance around it at each frequency, less the measurement spread each average still carries (the spread's variance over how many measurements went in), is how products differ. It ships as two curves, the typical product and that SD. IEMs come from 13,692 products and headphones from 4,599, each needing at least 100.

| Hz | 30 | 100 | 500 | 1k | 3k | 6k | 10k | 16k |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| IEM SD, dB | 1.2 | 0.6 | 0.3 | 0.6 | 1.0 | 1.6 | 2.8 | 3.8 |
| Headphones SD, dB | 1.9 | 0.9 | 0.7 | 0.8 | 1.5 | 2.1 | 3.8 | 4.0 |

## In the app

With nothing typed, the search bar shows the five most measured products, the most widely carried targets, the bounds and the DF curves, each with a row that lists all of its kind. Typing finds products ahead of everything else. Picking a product opens it in the dropdown: every measurement with who made it, the rig, the sample and a link to where it was published, each with an Add button, and Average, which adds one curve: the measurements' average, each with its DF off and converted to the 5128.

Add averages left and right and picks the site's own DF in the curve's DF menu. When the site publishes none but names its rig, the curve gets that rig's DF and its note says why. Otherwise it comes in raw with a warning saying so, and a DF can be picked in its settings like any other.

Similar products moved out of the dropdown. Every curve on the graph has a button that finds the ten products closest to it as drawn, so custom curves and expressions work too.

The catalog, shapes and targets load with the app. The curve file only loads on the first Add, which took 82 ms from the dev server and 52 ms after that.

## Trusting a measurement

A measurement is the product plus measurement spread from the unit, the rig and the seat. I don't want the EQ chasing the spread, and I don't want a hand-picked frequency where it starts backing off either. So with Estimated on, the EQ fits the product's likeliest response instead of the measurement. That's the typical product plus the share of the measurement's difference from it that's product. At each frequency the share is between^2 / (between^2 + within^2 / n), with between the population's SD, within the spread's, and n how many measurements were averaged. A level offset is matched first, weighted by how sure each point is, since a measurement's level is arbitrary.

Per frequency, that share comes out like this for one measurement, from the spread and population SDs:

| | 100 Hz | 1 kHz | 3 kHz | 6 kHz | 10 kHz | 16 kHz |
| --- | --- | --- | --- | --- | --- | --- |
| IEM | 0.88 | 0.88 | 0.89 | 0.81 | 0.64 | 0.64 |
| Headphones | 0.85 | 0.86 | 0.81 | 0.77 | 0.54 | 0.59 |

In EQ mode a strip under the graph draws that share as "Measurement believed", and hovering reads it out at that frequency. The Estimate toggle draws the curve the EQ actually fits, dashed, so you can see where it parts from the measurement.

I first used the whole covariances, with the top 10 shapes the spread comes in. That way a bump shaped like a common measurement error, like a seal leak, would be believed less. It went wrong. Anything a real product did outside those 10 shapes counted as measurement spread, so a bass-heavy Logitech headset had its bass pulled down 1.6 to 2.2 dB and its mids up 1.5 dB, and the EQ looked weak everywhere. The share also jumped around, 0.21 at 60 Hz and 1.11 at 100 Hz for a 1/3 octave bump. Per frequency, the same headset's estimate sits within 0.8 dB of the measurement below 2 kHz and backs off about 2 dB at 16 kHz.

Averaging many measurements cuts the within part, so a product's average is trusted nearly all the way. A measured target is estimated the same way. A curve that isn't on its kind's reference rig or converted to it stays as measured, since the populations live there. The solve runs on the estimate, and After EQ is drawn on the measurement, so the bumps the EQ left alone show.

The spread is how far measurements of one headphone disagree, from rigs, units and seating, not how far real ears differ. No coupler database can show that part. It wouldn't change the best EQ anyway: a listener's own difference averages out to nothing, so under squared error the best EQ is still the one for the product's likeliest response.

