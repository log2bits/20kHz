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

peqDB and AutoEQ re-host measurers who also run their own sites. So a peqDB curve is dropped when a direct source has the same product from the same measurer within 0.5 dB, and an AutoEQ curve when a direct source or peqDB does. A curve under another measurer's name only counts as a copy within 0.1 dB, as when a site reposts someone else's file. At 0.5 dB that rule dropped 394 real measurements, 81 of them oratory1990's, that just sat close to someone else's. One person's other names, like peqDB's "Paul Wasabii" or "Sai" for Unheard Lab, are under `measurers` in `aliases.json`, and a note in brackets like "(Headphones)" doesn't count. That drops 7,207 copies, 1,857 of them from AutoEQ, along with 50 whose names a site cut short (like "M"). That leaves 40,370 measurements in 21,157 products and 11,519 models.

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
- A lone digit in brackets stays in the model, since Nothing names generations that way: Ear (1), Ear (2) and Ear (3) are three products. A one-word bracket on a model that has those, like Ear (a) or Ear (open), is a product too. Two digits like "(02)" are switch settings, and letters like QDC 8Pro's "(H)" are filters, so both stay variants.
- Tuning switch settings written into the model are variants of it, in every way sites write them: codes like "Krila DDUD", "AS24 DDDD UDDD", "Polaris 0011", "AS24 Switch 0000-0100", "BA16 SW-010" or "Castor-SW0011", and states like "Polaris ALL ON", "Shine 2 ON", "ZS10 Pro 2 S1 S2 On", "Artha Argentum OFF+ON", "Talos BA ON" or "Duonic No Switch". Words after the setting, like the tips in "D-Fi DDDU FINAL E", go to the variant too. A bare "On" or a short code like "10" only counts when the brand has that model with other settings, so "Samsung Level On" and "Ultrasone Edition 10" stay models (`crates/eq-db-pack/src/switch_settings.rs`). A variant's key keeps switch states in their order, so "on-off" and "off-on" are two products. It used to treat them as a set of words, which filed 150 curves under the wrong setting, all six of ToneDeafMonk's CCA Rhapsody settings under one.
- Variants written into the model come off it too: "Chu 2 DSP", "Rays Jack 3.5", "Kadenz B Nozzle Spring Tips", "Blessing 3 300 MESH", "Golden Ages MONITOR". A model only splits where what's before is a model of the brand, or the model several names split to (there's no plain "Rays"), and what's after is one of that model's variants written another way, or made of words variants are made of: DSP, USB, analog, 3.5mm, cable, foam, tips, nozzle, mod, mesh, plug, standard, "Bass+". "TWS", "Edition", a page marker like "Cosmo 1/2" and a repeated number like "Chu 2 / II" just come off. A generation or year only does when the model also has it as a variant, and a tier like Plus, Pro, Lite or II never does, so "Galaxy Buds Plus" and "Blessing 2 Dusk" stay models (`crates/eq-db-pack/src/model_variants.rs`).
- Roman numerals after a model's first word count as their digits, so "Chu II" and "Chu 2" are one model.
- One variant written several ways is one variant: "EQ: Monitor", "preset: monitor", "monitor mode" and "MONITOR" are the same, as are "DSP Harman" and "USB Harman", and "3.5mm" and "cable: analog". Label words like EQ, preset, mode and cable don't count, USB is DSP, a plug size is analog, and word order doesn't matter.
- A sample number leading a variant, like "S1 w/ Spring tips", is the sample.
- "sample 2", "unit 2" and a bracketed "S2" mark a second unit of the same product. A last "S2" in the model only counts when the same site also has the plain model or another S number, so "Dunu Titan S2" stays a model.
- A collaborator comes off the front of the model when the brand also has the model without it. "Truthear x Crinacle Zero: Red" and "Truthear Zero Red" both become Zero Red, which now has 85 measurements, or 107 with its variants. A variant that only names a collaborator, like "(x crinacle)", comes off too, but only a whole name that came off a model. Matching any first word used to wipe 85 tunings like "(Bass+)", "(Treble)" and "(Balanced)", since "x Bass Audio" starts with "Bass".
- A variant's key reads "Bass +" as "Bass+", and "earpads" and "eartips" as "pads" and "tips", so "(Suede Pad)" and "(suede earpads)" are one product.
- `crates/eq-db-pack/aliases.json` merges models names can't, like "Z1R" and "IER-Z1R", and brands, like the typo "Letshouer" and the old name Shuoer into Letshuoer.

`--review` writes pairs of models from one brand with near names and shapes within 0.6 dB, for adding to the alias list by hand. Most of the 499 are real variants like colors and switch settings.

## Similarity

Each measurement is compensated by its own Diffuse Field, the one on the list below for the rig its site states. A measurement on a site that doesn't say gets the DF guesser's pick when the guesser is at least 70% sure, with its run's mix of rigs as the prior (see "Checking stated rigs" below for runs). The mix is learned from the run's own curves, so in a run of 300 curves on a 711 a lone odd one needs very strong evidence to be called a 5128. Before, a curve's own sure guess beat its run's, and 905 IEMs were guessed 5128, 763 of them alone in runs on a 711. Most of those sat closer to other people's measurements read through ISO 11904-1. Now 252 are. Scored on stated sites held out by person, the prior took IEMs from 97.1% to 99.0% right and headphones from 89.4% to 95.0% (`tools/rig-labels/context.py`). A headphone's guess also hears from other people's measurements of the same product on sites that state their rig. Its curve is read through each DF, with that rig's conversion to the 5128, and each dB RMS closer to the median of theirs counts 2.1 log odds (`product_check.rs`). Held out by person that took headphones from 95.0% to 95.7% right, and the share it was 99% sure of from 81% to 87%. It changed 45 headphone DFs, most of them on Headphone.com Legacy, whose old graphs mix two rigs, and VSG. Each other person's curves alone agree with 42 of them. In-ears don't take it. They were 99.1% right with it or without it, and on a 711 site it called 22 lone in-ears 5128 again, since a seal that changes the bass looks like the gap between the two rigs. Most of the 95% to 98% I first measured for this came from shrinking the guesser's own odds, which a held-out test can't judge fairly, since no stated site mixes rigs and so a stronger prior always looks better there. Below that it has no DF, so it has no shape and is left out of similar products and the measurement spread. The app shows a check for a DF from the rig, a note for a stand-in, the guesser's sureness for a guessed one, and a warning for none.

Earbuds count as IEMs. Only 14 site folders file them apart, the same earbud often lands on both lists (the EarPods got 5 earbud votes and 4 IEM ones), and the label used to switch an earbud on a head rig to a headphone DF.

## Diffuse Fields

Sites publish DF files, but a site's file doesn't decide anything. 65 sites ship squig.link's stock "Diffuse Field" whatever they measure on, and some publish a target as their "DF". So the app takes one DF off per rig, each from the best source I found. When two sources fit the data about the same, the newer one with its method written down wins, which mostly means Headphones.com's. The built-in list also keeps DFs no rig takes by default, so the database carries them for anyone to pick or experiment with. Each name says the rig, then whose version it is, like "B&K 5128, community" or "B&K 5128 for IEMs, JM-1".

| DF | IEMs and earbuds on | Headphones on | Source |
| --- | --- | --- | --- |
| ISO 11904-1, human eardrum average | IEC 711, 43AG, 43AC, 45BC, KEMAR, HMS II.3 | HMS II.3, as a stand-in | The ISO 11904-1 eardrum average. squig.link's stock DF and AutoEQ's "Diffuse field ISO 11904-1" to 0.16 dB. |
| B&K 5128 for IEMs, Headphones.com | 5128 | none | The 5128's measured ear canal behind the average human blocked-canal DF. Headphones.com's IEM bounds are drawn with it off. Within 0.8 dB RMS of JM-1. |
| B&K 5128, Headphones.com | none | 5128 | B&K's free-field data, averaged by oratory1990 with Blaine LaCross. Within 0.3 dB RMS of the community one. |
| KEMAR KB500x on RA0045, Headphones.com | none | KB50xx pinna, 43AG, oratory1990's 45BC KEMAR, and KB006x pinna as a stand-in | From HRTFs oratory1990 measured in a lab, for the RA0045, GRAS's standard 711-type ear simulator. Within 0.55 dB RMS of their earlier KB50xx file. |
| B&K 5128 for IEMs, JM-1 | none | none | Crinacle's population-average DF for IEMs on a 5128, by Joel Merrifield. Fox Told Me So's copy matches to 0.16 dB. |
| B&K 5128, community | none | none | The 5128 community's DF, AutoEQ's "Diffuse field 5128" to 0.28 dB. Nobody documents who calculated it. |
| KEMAR KB50xx, Headphones.com (earlier) | none | none | Headphones.com's earlier calculation from oratory1990's free-field measurements. |
| KEMAR KB006x, squig.link sites | none | none | As Gadgetry Tech, listener, JaRaBa and Filk publish it, all within 0.05 dB. None of them says who calculated it. |
| IEC 711 for IEMs, Headphones.com delta | none | none | Their 5128 IEM DF moved to a 711 by the average gap between IEMs measured on both. The squig.link copies called "Delta Headphones.com IEM DF" are this one. |
| KEMAR KB500x on RA0402, Headphones.com | none | none | The same lab HRTFs, only for the RA0402 coupler. |
| B&K 4128C, Headphones.com | none | none | From B&K's sparse free-field data, smoothed a fair bit. |
| B&K 5128, B&K's manual | none | none | Read from the vector curve in the 5128's manual. |
| GRAS KEMAR, AutoEQ | none | none | AutoEQ's "Diffuse field GRAS KEMAR", within 0.5 dB of ISO 11904-1. |

**Which DFs fit.** Products measured on two rigs should agree once each rig's DF is off, so whatever gap is left says how well a pair of DFs fits. Swapping one DF moves every product's gap by the difference between the two DFs, so the packer scores every pair of built-in DFs for the two rigs and the same kind of headphone from one measured median, and the report lists them under each conversion. From the pack before the switch:

| Rigs, products | DFs off | RMS gap below 6 kHz, dB | 6 to 12 kHz, dB |
| --- | --- | --- | --- |
| IEMs, 711 and 5128, 669 | ISO 11904-1 and JM-1 (before) | 2.20 | 1.92 |
| | ISO 11904-1 and Headphones.com IEM (now) | 2.44 | 2.57 |
| | Headphones.com delta and Headphones.com IEM | 0.34 | 1.59 |
| Headphones, KEMAR and 5128, 253 | KB50xx earlier and community 5128 (before) | 0.85 | 1.25 |
| | KB500x on RA0045 and Headphones.com 5128 (now) | 0.55 | 1.64 |
| | KB500x on RA0402 and community 5128 | 0.79 | 3.66 |

The test can't pick between close DFs on its own. JM-1 was made by pulling the 5128 toward the ISO average, the DF on the 711 side, so it agrees with ISO partly by construction, the same way Headphones.com's delta agrees with their 5128 IEM DF. And the conversion to the 5128 takes out whatever gap a pair leaves below 6 kHz. So for 5128 IEMs and headphones I went with how each DF was made, and Headphones.com's are measured parts with the method written down. The treble gap for IEMs grows by 0.65 dB RMS. 711 IEMs keep ISO 11904-1, since it's the real-ear standard and Headphones.com say their delta is the file they trust least. The RA0402 file fits the KEMAR sites far worse in the treble, so they're likely not on that coupler. With the new pair, the KEMAR to 5128 conversion shrank from +1.2 dB at 3 kHz to -0.1.

**Stand-ins.** Two rigs have no published DF that fits. For each site that states a rig, I compared how close each DF on the list brings its curves to other sites' measurements of the same products. On every site that names a KB006x pinna, the KB006x DF lost. Against the earlier KB50xx file, ISO 11904-1 won on Gadgetry Tech (2.13 dB against 2.25), Filk and Super Review, and KB50xx won on listener and Kuulokenurkka. The RA0045 file won on Super Review too, and with it as the stand-in no KB006x site fails the label check, where ISO left out 3 runs of 128 curves. Most of those rigs are a 711 clone behind a KEMAR-style pinna, so a KEMAR DF makes sense. RTINGS' old HMS II.3 head has no DF on the list either. The guesser used to split its curves across four DFs, with 174 headphones left raw, and ISO 11904-1 beat that on every group of them. A learned HMS DF did 0.2 to 0.3 dB better again, but it would be learned from RTINGS alone and take on how they seat headphones, so I left it out. jaraba's "HMSii.3 DF (RTINGS)" has no known source and did worse than ISO 11904-1, at 2.71 dB against 2.54 for headphones.

An IEM goes past the pinna, so IEMs on any 711-type coupler take the eardrum DF whatever head they sit in. The 5128 has its own ear canal, so its IEMs take Headphones.com's IEM DF, which puts that canal behind the average human blocked-canal DF. Crinacle's 2025 IEF write-up uses JM-1 for the same job, which is within 0.8 dB RMS. I checked both on the 202 IEMs Crinacle measured on both a 711 and a 5128. They differ by about 1.9 dB RMS whichever DF comes off, so the pairs can't pick. No rig takes B&K's own 5128 curve from its manual, which runs 5 dB above the community one at 15 kHz, AutoEQ's GRAS KEMAR DF, which sits within 0.5 dB of the ISO one and so can't be a head with a pinna, or the 4128 DF, since no measurement is on a 4128. They're listed for picking by hand. Bry Audio Reviews' "DF" is left out, since it's the Etymotic target. The 5128 IEM DF and ISO 11904-1 are close, but picking one for an IEM picks its rig, and the conversion to the 5128 after the DF differs by up to 3.8 dB around 100 Hz. So the guesser has to tell a 711 IEM from a 5128 one by the rig's own shape, mostly the bass and the canal. For a while it couldn't. Each site counted the same, and 8 sites against 64 taught it a 5128 IEM is rare, so every 5128 IEM run failed the label check and it never learned them at all. Now each DF within a kind counts the same too. The list is `BUILTIN_COMPENSATIONS` in eq-core, and the catalog lists it as `diffuse_fields`. The site's Diffuse fields page (`web/diffuse-fields.html`) writes up all of this for readers, with a chart and a card for each DF.

A product's shape is its measurements' average from 20 Hz to 10 kHz in 48 bins, minus its own mean. Similar products are the closest shapes by RMS dB in the same category (IEMs or headphones), leaving out the product's own variants. The HD 600's nearest are the HD 6XX, HD 650 and HD 580. Over 18,226 products it takes about 1 ms in wasm.

In the app the guesser is called the rig fingerprint. Its calibrated chances show as they are, so 98% means right about 98 times in 100 on sites it never saw.

## Checking stated rigs

The guesser has to work on graphs people upload, so it only learns from labels I'm confident in. A label is a stated rig: AutoEQ's rig for each curve, a squig.link site's rig description, RTINGS, or a site I looked up. Looked-up rigs live in `crates/eq-db-pack/site_rigs.json`, each with its source, and only fill in curves the scrape left on an unknown rig. Innerfidelity's AutoEQ folders are the first, on a HEAD acoustics HMS II.3. peqDB never says, so it never teaches the guesser.

A stated rig can still be wrong. Gadgetry Tech's headsets folder says "clone IEC 711 + KB006x ear", and Headphone Database moved from that rig to a 5128 partway through. So before training, each site's curves with one stated DF are put in the order they were measured and cut into runs where what the guesser makes of them shifts. The order comes from the date REW writes in a curve's header, which 47% of curves have, or from Headphone Database's ids. A cut needs 20 curves on each side and the average guess moving by 0.4. Each run then has to pass two checks.

- **Held out.** Networks trained on every stated DF, but never on this fold of sites, have to name the stated DF, giving it at least 50% on average.
- **Fit.** On at least 10 curves of products other sites measured, no other stated DF may bring the run closer to them by more than 0.15 dB. This one doesn't lean on the guesser.

A run that fails keeps its stated DF in the database but doesn't train the guesser. If another run of the same site passes, and this one is at least 70% sure of another DF, that's a rig change, and it takes that DF. Inside runs that pass, a curve the held-out networks are 97% sure is something else, like a compensated file, is left out too. HMS II.3 headphones never train it. The code is `segments.rs` and `label_trust.rs` in eq-db-pack, and the pack log lists every run it leaves out.

In the December 2026 pack, 162 runs of 14,647 curves were checked and 3 runs of 37 curves left out, plus 43 single curves:
- Kuulokenurkka's curves marked as from its KB006x pinna, where the KB50xx DF fits 0.34 dB better.
- HypetheSonics' AutoEQ earbud folder, which looks compensated.
- One Regan Cipher curve.

Headphone Database splits at id 425. Before that it looks like the ISO 11904-1 class at 88%, after it like the 5128 at 70%. That's Gadgetry Tech moving from the 711 clone to a 5128.

Held out, the guesser gets 90% of IEMs on a 711 right and 81% on a 5128, and 90% of the ISO 11904-1 class of over-ears, 79% of 5128 and 85% of KB50xx. It gets every site right by majority. Before each DF counted the same, it got 86%, 72% and 92% of over-ears, and IEMs had one class, since 5128 ones never passed the label check. A quick logistic regression on the raw curve alone tells 711 from 5128 IEMs 93% balanced, held out by site, so there's a few points left to find. At 70% sure or more it gives a DF to 95% of raw curves and 99% of those are right. 446 curves have no DF, down from 2,648. The 5128 class is the smallest, 7 sites, and moves a few points between packs.

## Timing in wasm

Opening the catalog and shapes takes 45 ms, a search 3 ms, similar products 1 ms, and one measurement's curves 2.3 ms. The database adds 219 KB to the wasm before wasm-opt, mostly ruzstd and the catalog's serde code.

## Targets and bounds

`targets.bin` is a curve blob like `curves.bin`, at 0.02 dB steps instead of 0.2. Targets are smooth and few, so the finer steps cost little, and at 0.2 dB a slow slope like a bound's turned into stairs.

It holds four kinds of curve:

- **Diffuse Fields.** The DF list above. The app takes each measurement's DF off it.
- **Site targets.** Every target the sites publish besides their DFs, from sites that publish a DF (a raw target needs one to come off), 368 kept from 1,333. Many sites carry the same files, so a copy is merged when it matches another of the same name within 0.5 dB RMS, raw or with each site's DF off. The most widely carried keeps the plain name, and other versions get their site's name after it. A target is stored as its site drew it, with the DF of the rig it was drawn on. Deltas (names with a delta mark) are raw too. Plain DFs aren't listed here, since they're in the DF list.
- **Well-known targets.** `crates/eq-db-pack/target_registry.json` lists the targets people use most, like Harman IE 2019, IEF Preference 2025 and Harman OE 2018, each with who made it, the rig it was drawn on, that rig's DF, a source for the rig, a rank and the names sites give it. A target's shape can't say its rig, since a preference tilt hides the gap between DFs (ISO 11904-1 and JM-1 differ by 0.3 dB once a smooth curve is off), so for these the list decides. Site copies under one of an entry's names that match the most widely carried of them within 0.5 dB merge into one target with the entry's name, and it lists ahead of every other target in rank order. A copy under one of those names that's drawn differently stays separate, with its site's name after it. 15 entries cover 56 copies.
- **Conversions to the 5128.** Rigs still disagree after their DFs come off. An IEM on a 711 coupler reads 3 to 4 dB louder from 60 to 250 Hz than the same IEM on a B&K 5128 with its IEM DF off. So the packer measures, per category, what to add after each DF to read like a 5128 with its DF off: Headphones.com's 5128 IEM DF for IEMs and their 5128 DF for headphones. Products measured both ways, on sites that state their rig, each give the gap between their average curves, set to 0 dB at 800 to 1250 Hz, and the median across products is the conversion, smoothed over about 1/6 octave. A mean predicts held-out products just as well, within 0.01 dB, but a median from half the products matches the other half's a little better (0.24 against 0.26 dB RMS for KEMAR), since a mislabeled or modded unit can't pull it. It's one curve over the whole range, treble included. It used to fade out from 6 to 10 kHz, but a held-out test in `tools/learned-offsets` showed the treble gap is consistent, like KB006x KEMAR reading about 2 dB off the 5128 around 8 kHz. Two DFs for the 5128 convert exactly, by the gap between their curves. A DF no measurement takes off, for a rig that has a measured conversion through another of its DFs, converts through that one: the exact gap between the two DFs, then the measured conversion. That's how Harman's OE targets, drawn on Headphones.com's earlier KEMAR DF, read like a 5128. It brought Harman OE 2018 from 2.2 to 1.5 dB RMS off the database's other copy of Harman 2018, which is how far apart the two raw traces are. A DF only converts this way if it fits the measured gap within 1 dB RMS of the DF in use, below and above 6 kHz, so the RA0402 DF, about 2 dB worse in the treble, doesn't. IEMs on ISO 11904-1 come from 668 products, headphones on the KEMAR RA0045 DF from 253 and on ISO 11904-1 from 227. The app folds a conversion into the DF it takes off, so the graph and the EQ both see it, and similar headphones are worked out on converted curves.
- **Listed targets.** `crates/eq-db-pack/targets.json` lists targets and bounds by hand. Each names its files, upper then lower for bounds, in any format the app reads. The first bounds listed for a category are the ones the app scores, draws vs preference and aims the EQ at. Those are 20kHz's own, fit to published listener ratings by `tools/preference-fit`. The other two are traced from a Headphones.com article, which has said yes, and are there to look at. The article draws them with Headphones.com's own DFs off, the IEM bounds with their 5128 IEM DF and the over-ear bounds with their 5128 DF. Each entry names that built-in DF in `drawn_with_df`, and the packer adds that DF minus its category's reference to the traced curves, so they line up with the measurements. Those are the references now, so nothing moves, but a bound set drawn on another DF can still be listed. Before the switch the references were JM-1 and the community 5128 DF, and an in-ear read up to 3.8 dB dark at 8 to 10 kHz against its bounds. The squig.link copies called "Delta Headphones.com IEM DF" are their 711 version, not the 5128 one. An entry marked `dev_only` is left out unless the packer gets `--include-dev-only`.
- **Measurement spreads.** How far one site's view of a headphone sits from the product, per category. Every curve on its category's reference rig or converted to it is grouped by product and site. A site's curves of one product are averaged first, since one measurer's units, seating and rig agree with each other more than with other measurers. Each product seen by two or more sites gives each site's difference from the product's average. Each curve is leveled by its mean, weighted by how steady each frequency is, and the pooled differences give a variance at each frequency, smoothed over about 1/6 octave and shipped as an SD. That counts the rig conversion as spread, which is what the app faces, since most curves are converted. Curves measured on the reference rig scatter about as much as converted ones, 4.0 dB against 3.4 dB at 10 kHz for headphones, so one spread serves both. IEMs come from 3,357 products and headphones from 787.
- **Populations.** What a product of each category typically measures like, and how real products differ from it. Each product's site averages are averaged into its consensus. The average of those is the typical product. Their variance around it at each frequency, less the site spread each consensus still carries (the spread's variance over how many sites went in), is how products differ. It ships as two curves, the typical product and that SD. IEMs come from 13,824 products and headphones from 4,593, each needing at least 100.

| Hz | 30 | 100 | 500 | 1k | 3k | 6k | 10k | 16k |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| IEM SD, dB | 1.2 | 0.6 | 0.3 | 0.6 | 1.0 | 1.6 | 2.8 | 3.8 |
| Headphones SD, dB | 1.9 | 0.9 | 0.7 | 0.8 | 1.5 | 2.1 | 3.8 | 4.0 |

## In the app

With nothing typed, the search bar shows the five most measured products, the most widely carried targets, the bounds and the DF curves, each with a row that lists all of its kind. Typing finds products ahead of everything else. Picking a product opens it in the dropdown: every measurement with who made it, the rig, the sample and a link to where it was published, each with an Add button, and Average, which adds one curve: the measurements' average, each with its DF off and converted to the 5128.

Add averages left and right and picks the site's own DF in the curve's DF menu. When the site publishes none but names its rig, the curve gets that rig's DF and its note says why. Otherwise it comes in raw with a warning saying so, and a DF can be picked in its settings like any other.

Similar products moved out of the dropdown. Every curve on the graph has a button that finds the ten products closest to it as drawn, so custom curves and expressions work too.

Hovering a product in the library shows its sound percentile, the share of its kind it sounds better than. I rank a product's average by how close it sits to the middle of its kind's preference bounds, after averaging over how ears move peaks and dips. Each miss counts in half-widths of the bounds there, so it's measured against how much listeners disagree at that frequency, with a 1 dB floor since smaller misses are hard to hear. A miss of z half-widths costs ln(1 + z^2 / 2), not z squared. Near the middle that's about the same, but far outside each doubling only adds about 1.4, where a square would quadruple. So one wild region, like the Moondrop MOCA TWS's deep bass and top treble, can't sink a product on its own. A cost that stopped growing past the bounds forgave headphones with a huge bass boost over a wide range, like the Razer Kraken V4, which listeners rate low, so I didn't use that. The best volume is fit the same way, so a wild region can't pull the volume off the rest. Each octave from 20 Hz to 20 kHz counts the same. I tried weighting by ERB, the width of the ear's own filters, which cuts the bass from 20 to 250 Hz to 16% of the score. That let products with almost no bass off too easily. Apple's EarPods scored 23 by ERB, 6 by octave and 7 by Harman's model. The bounds widen a lot in the top octaves, where measurements get unreliable, so misses up there cost little. To check the score against something listener-tested, `web/scripts/compare-scores.mjs` also ranks every product by Harman's predicted preference, with the middle of the bounds as its target. Headphones use Olive, Welti and McMullin's 2013 model, 114.49 - 12.62 x SD - 15.52 x slope over 50 Hz to 10 kHz. In-ears use the 2017 in-ear model as Harman's patent US 11,197,095 gives it, 68.685 - 3.238 x SD - 4.473 x slope - 2.658 x mean error, with SD and slope over 20 Hz to 10 kHz and the mean absolute error over 40 Hz to 10 kHz, level at 500 Hz. The rank agreement is 0.80 for headphones and 0.93 for in-ears. With the headphone model on in-ears it was 0.85. ERB weighting agreed a little more with the headphone model, 0.85 and 0.86, but Harman ignores everything above 10 kHz, and below 50 Hz on headphones, so it doesn't see a missing sub bass. That's where most disagreements are. The in-ears ranked furthest apart, like Huawei's Freebuds 7i (16 ours, 80 Harman's), have 72% to 95% of our misses outside Harman's range. The EQ screen shows the percentile before the EQ and with it. A percentile needs every product to compare against, so `web/scripts/score-cutoffs.mjs` scores the whole database once through the app's own code in a headless browser and saves the distance at each percentile to `web/src/lib/scoreCutoffs.ts`. A brand is scored by the average of its products' curves, the same curve the main graph draws for it, and ranked against other brands, so every brand gets the same smoothing from averaging. Its card's tone graph draws that curve too. The average is robust at each frequency, in `web/src/lib/robustAverage.ts`. It starts from the plain average, then gives each product a say of 1 / (1 + z^2 / 2), where z is how far it sits from the average in half-widths of the bounds, until it settles. That's the same cost the score uses, so there's nothing new to tune. A few products far off at one frequency count for little there and fully everywhere else. Apple's unsealed earbuds, for one, pulled its in-ear average's bass down, and it ranked 55th percentile among brands with a plain average and 96th with this one. A plain average also flattered brands with a scattered lineup, since their peaks and dips cancel into something smoother than any of their products. Sennheiser's in-ears went from 95 to 78. I tried scoring a brand by the average percentile of its best quarter of products instead, but that trusts the ranking it's built on and squeezed most brands inside the bounds. `web/src/lib/brandPercentiles.ts` also keeps a small density curve of how each brand's products spread, for brands with 3 or more products. How it sounds comes from the same curve, in `web/src/lib/soundProfile.ts`. Seven bands from sub bass to air are each compared to the middle of the bounds. The bass and treble against the mids pick a label, from Neutral through Warm neutral, V-shaped, Mid-forward and Dark. The three bands most off, by 1.5 dB or more, each add a plain sentence, with stronger wording past 3.5 dB. It only says what a frequency response can show, so there's nothing about soundstage or detail. The last run had 2233 headphones and 8824 in-ears. The table ships with the app, so the daily update doesn't refresh it. I rerun it with the dev server up when the database has grown a lot:

```
cd web && node scripts/score-cutoffs.mjs
```

The catalog, shapes and targets load with the app. The curve file only loads on the first Add, which took 82 ms from the dev server and 52 ms after that.

## Trusting a measurement

One site's measurement is the product plus that site's spread, from its units, rig, seating and the conversion to the reference rig. I don't want the EQ chasing the spread, and I don't want a hand-picked frequency where it starts backing off either.

The solver minimizes squared error against the target. The listener hears some response `H` we can't know exactly, so the EQ that minimizes the expected squared miss is the one that fits `E[H]`, the likeliest response. Uncertainty never weakens the EQ by itself. It only changes the best guess of what's there. So with Estimated on, the EQ fits that guess instead of the measurement.

The guess is the typical product plus the share of the measurement's difference from it that's product. At each frequency the share is between^2 / (between^2 + within^2 / n), with between the population's SD, within the spread's, and n how many sites measured it. It depends only on the frequency and n, never on the curve, so a measurement that lands near the typical product by chance isn't trusted more. Its estimate just has less distance to move. A level offset is matched first, weighted by how sure each point is, since a measurement's level is arbitrary. Any curve on its kind's reference rig or converted to it works, uploads included.

For one site, the share comes out like this:

| | 100 Hz | 1 kHz | 3 kHz | 6 kHz | 10 kHz | 16 kHz |
| --- | --- | --- | --- | --- | --- | --- |
| IEM | 0.86 | 0.88 | 0.88 | 0.81 | 0.64 | 0.66 |
| Headphones | 0.84 | 0.85 | 0.78 | 0.71 | 0.35 | 0.43 |

The estimate also comes with how unsure it is. At each frequency its SD is sqrt(between^2 * (within^2 / n) / (between^2 + within^2 / n)), which also depends only on the frequency and n. For one site that's about 0.6 dB at 1 kHz and 2.2 dB at 10 kHz for IEMs, and 0.7 and 2.3 dB for headphones. In EQ mode the Estimate toggle draws a band where the real headphone likely lands with the EQ on: the estimate with the EQ applied, one SD each side, so about 68% of the time. It's in the After EQ color with a faint outline, like every band on the graph, and hovering reads it out, like -1.9 +/- 1.9. After EQ itself stays on the measurement, so the gap between the two is the bumps the EQ chose not to chase. I first drew the believed share as a strip under the graph, but a percentage has to be turned into dB in your head, and the band is already in dB.

### Which estimate

I tried several, and scored each on products held out of the statistics. For each held-out product seen by two or more sites, one site's curve is the input and the average of the other sites' curves is the answer. The numbers are RMS dB from the answer, which carries its own spread too, so none can reach 0.

| | 20 Hz+ | 200 Hz+ | 2 kHz+ | 6 kHz+ | 10 kHz+ | all |
| --- | --- | --- | --- | --- | --- | --- |
| IEM, as measured | 1.06 | 0.77 | 1.22 | 2.54 | 3.77 | 1.67 |
| IEM, typical product | 1.89 | 1.47 | 2.16 | 2.73 | 4.50 | 2.30 |
| IEM, 1/3 octave smoothing past 6 kHz | 1.06 | 0.77 | 1.22 | 2.14 | 3.33 | 1.52 |
| IEM, per frequency | 0.98 | 0.72 | 1.14 | 2.07 | 3.15 | 1.43 |
| IEM, per frequency and bandwidth | 0.98 | 0.72 | 1.13 | 2.01 | 3.05 | 1.40 |
| IEM, full covariance | 0.96 | 0.71 | 1.12 | 1.92 | 2.99 | 1.37 |
| Headphones, as measured | 1.81 | 1.15 | 1.85 | 3.17 | 4.70 | 2.26 |
| Headphones, typical product | 2.94 | 1.85 | 2.76 | 3.59 | 4.32 | 2.85 |
| Headphones, 1/3 octave smoothing past 6 kHz | 1.81 | 1.15 | 1.85 | 2.74 | 3.81 | 2.03 |
| Headphones, per frequency | 1.67 | 1.05 | 1.68 | 2.62 | 3.59 | 1.89 |
| Headphones, per frequency and bandwidth | 1.66 | 1.04 | 1.68 | 2.58 | 3.55 | 1.88 |
| Headphones, full covariance | 1.71 | 1.06 | 1.68 | 2.55 | 3.53 | 1.89 |

Every estimate from the database beats the usual hand-tuned treble smoothing, and I tried four of those. For headphones above 10 kHz, the typical product is closer than the measurement itself. Per frequency and bandwidth splits each curve into dyadic bands so narrow treble peaks, which move with seating, can be doubted more than broad tilts. Full covariance is the exact Gaussian answer, with correlations shrunk by an amount worked out from the data. Both gain 0.03 to 0.06 dB on IEMs and nothing on headphones, where they do worse in the bass. Full covariance would also ship two 384 by 384 matrices per kind. So the app uses per frequency.

An earlier full covariance kept only the top 10 shapes the spread comes in. Anything a real product did outside them counted as spread, so a bass-heavy Logitech headset had its bass pulled down 1.6 to 2.2 dB and the EQ looked weak everywhere.

An average counts sites, not measurements, since one site's curves share its rig and seating. Ten measurements from two sites are believed like two views of the product. A measured target is estimated the same way. A curve that isn't on its kind's reference rig or converted to it stays as measured, since the populations live there. After EQ is drawn on the measurement, so the bumps the EQ left alone show.

The spread is how far sites disagree about one headphone, not how far real ears differ. No coupler database can show that part. It wouldn't change the best EQ anyway, since under squared error a listener's own difference adds the same miss whatever the EQ does.
