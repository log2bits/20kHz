# Database label audit, December 2026

I went through the measurement database looking for wrong labels: brand and model names, in-ear against headphone, and the rig and DF each curve is said to be on. Clean labels matter most for the DF fingerprint, which only learns from stated rigs. This covers what I checked, what I fixed with the evidence for each, what I found but left alone, and the guesser's held-out numbers before and after.

## How I checked

- Packed the database from the same scrape before and after, with `--report` and `--review`, and read the report's left-out runs, rig changes, kind votes and seed disagreements.
- Dumped every measurement's curve from the pack (a throwaway `eq-db` example, not committed) and ran small numpy scripts over it:
  - Brand pairs whose keys are one or two letters apart or contain each other, and which share model names. That found 140 or so pairs, and I checked the unclear ones online.
  - The review file's near-duplicate model pairs, filtered to the ones that differ by a typo, a filler word ("Edition", "Version", "Remaster") or a model prefix ("BL-", "HA-"), with each pair's DF-compensated shape distance.
  - Products named for a collaboration ("A x B Model") that turn up under both brands.
  - A held-out-by-site logistic regression on the raw curve for in-ear against headphone, and another for IEMs on a 711 against a 5128. Products whose curves strongly disagree with their kind, and stated 5128 IEM sites that look like a 711, were checked by hand.
  - Curves of one product from two site names that match within 0.15 dB RMS, which means one site has a copy of the other's file.
- Looked up products and rigs online where the data couldn't settle it. Sources are below with each fix.

## Fixes

### Brands (90 brand aliases, a new `brands` map in `aliases.json`)

`aliases.json` only merged model keys before, so a misspelled brand split every one of its products. I added a `brands` map from a brand's key to how the right brand is written. It's applied right after a name is parsed, in `identify.rs`, with a test. That took the catalog from 1,387 brands to 1,298 and from 20,669 products to 20,320.

- Typos, where both spellings share models: Letshouer (20 curves), Arpgear, ARRTI, ARTIPICAL, Ashida, ASTELL N KERN, Audiosence, Cat Ears, CHIKYUU SEKAI, Craft Ear, CrinEars, Geek World, Hidisz, Hidizis, Intaura, INTUARA, Jaybirds, JoyAudio, Kiwi (for Kiwi Ears), LYEPERTEK, Meyer Audio, Meyr Audio, Night Oblivon, Nostaglgia Audio, OopusX, OpusX, Orivetti, Paiaduio, Phillips, Quidelix, Quill Ascoustics, SEENHEISER, SHUSE, Tansio Mira, Theiaudio, Treckstor, Truthears, Turn Zone, Vison Ears, Zigaat and Ziigat. I checked the spelling online where both looked plausible: [Geek Wold](https://www.head-fi.org/showcase/geek-wold-gk10s-1ba-2-piezoelectric-2-dynamic-driver-iem.26980/), [ooopusX](https://hangout.audio/products/ooopusx-op-22) and [Artpical](https://www.iemranking.com/show/artpical-raphael).
- Longer or shorter forms of one brand: Acoustune Monitor, Audeo Phonak and Phonak Audeo, BirdDance/ZhuLinNiao, Drop / Massdrop, Ear Acoustics and EarAcoustics Audio (into EarAcoustic), Elysian Acoustical Labs, The Eminent Ears, EPOS Sennheiser, ES Lab, Etymotic Research, FatFrequency, Fractal and Fractal Designs, Genesis Sound Technology, HiBy Digital, JIALAI by NICEHCK, MIRPH Designs, MUSE, Mysticraft Acoustic Research, Nectar Sound, NF Acous/Audio, Openaudio Studio, RAAL Requisite, Rosson, Samsung AKG, Strauss and Strauss and Wagner, Tago, Venture Electronics VE and VE, ZEMPIREAUDIO, and Salnotes (into 7Hz Salnotes).
- Renamed brands, where the sites file the same products under both names:
  - Shuoer into Letshuoer, 28 shared models. Shuoer's list has the S12 2024 and the Cadenza 12 2025 Edition, both made after the rename. [Dongguan Shuoer Acoustic Technology holds the LETSHUOER mark](https://trademark.justia.com/owners/dongguan-shuoer-acoustic-technology-co-ltd-4926758). The S12 under the two brands is 0.24 dB apart.
  - NF Audio into NF Acous, 18 shared models. [PhileWeb reports the rename](https://www.phileweb.com/news/d-av/202410/25/61394.html). The NA2 under both is 0.33 dB apart.
  - Rose, Rose Technics, Rose Technics Roseselsa and ROSESESA into Roseselsa, with 11 models shared between Rose and Rose Technics alone. [Retailers list the same products under both names](https://www.headphonezone.in/collections/roseselsa).
  - Massdrop into Drop, Mangird, Mangird Xenns and XENNS Mangrid into Xenns Mangird, and Wgzblon into Blon (it shares the A6 and BL-Max). Anker Soundcore and Soundcore by Anker into Soundcore.

Hand-kept keys that named an old brand moved with it: `nfaudio/nh20` to `nfacous/nh20` and `ventureelectronicsve/monk` to `ventureelectronics/monk` in the seed (that one was already there, so the copy went), and `phillips/fideliox2hr` to `philips/fideliox2hr` in `kinds.json`.

### Models (66 new model aliases)

From the review file and the collaboration search, each a typo, filler word or the same collaboration under two brands, with the shape distance between the two names in brackets:

- Typos: Kinera Celeste Wyvern Abyss, Whizzer Kylin HEO3D (0.31 dB), Yanyin Cannon Pro (0.42), Tangzu Zetian Wu Hayday (0.48), Oriolus Trailli JP (0.49), SeeAudio Mappo Tofu (0.49), Kiwi Ears Airioso (0.51) and Singnolo (0.52), Symphonium Crimsom (0.55), Elysian Annhilator 2023 (0.56), Myer Slivo SL41 MK2 (0.56), QoA Magarita (0.59), CCA Xyraa ([Xyrra](https://www.iemranking.com/compare/cca-xyrra--vs--harmonic-empire-cai-wenji), 0.55), CVJ Gemine and Jamine ([Jemine](https://www.iemranking.com/show/cvj-jemine), 0.72 and 0.64), Tin HiFi Elf CO ([C0](https://www.iemranking.com/show/tin-hifi-elf-c0), 0.59), YU9 Que Mercury (0.43), LZ A4 Pro Red N Black, and KZ Krilla and five of its switch settings (0.29 to 0.61).
- Filler words: CMF Buds Pro (0.01), MEE M6 Pro 2nd Generation, Letshuoer Cadenza 12 2024 Edition and EJ07M Kinda Lava Edition, Kinera Celest Wyvern Remaster and Wyvern Black Remaster, Tangzu Waner SG 2 Red Lion Edition, Hisenior Mega5-EST 7th Anniversary Edition, KZ EDA High Resolution Version, Saga Balanced Version and Saga Bass Version, Campfire Audio Polaris V1 (0.14).
- Model prefixes: JVC HA-FX7 Gumy and HA-FDX1, Blon 01, 03, 03 II, 05 into BL-01 and so on, and Blon A8, BL-A8 and BL-A8 Prometheus into A8 Prometheus.
- One collaboration under two brands: CVJ x Celest Iris (from Celest and Kinera), Kinera x Elise Audio Dark Phoenix (from Elise Audio, and Kinera's "Celest Dark Phoenix"), Elysian Pilgrim Noir (from two Effect Audio spellings), Angelears x TFZ Athena (from three spellings), Tago Studio x Moondrop Harmon SP, Volk Audio x Astell&Kern Stella, EPZ x Tipsy Star One, Rossi & Wing Lua Synchronicity, and QKZ x HBB Hades and Khan into QKZ Hades and Khan (0.50 and 0.36 dB).

`kinds.json` dropped `kiwiears/singnolo`, since that model is now the Singolo.

### Kinds (3 seed rules)

- TRN Atoll was in the seed as an in-ear through the `trn/` rule. It's an [open-back over-ear headphone](https://www.iemranking.com/show/trn-atoll). Headphone Database, which only measures headphones, files it, and my curve model gave it 93% headphone.
- OneOdio Studio Max 1 was filed as an in-ear by Joyce's Review. It's an [over-ear DJ headphone](https://www.techradar.com/audio/wireless-headphones/oneodio-studio-max-1-review), and its curve looks 99% headphone.
- Sony MDR-H600A was filed as an in-ear by Hu-Fi. It's the [h.ear on 2, a closed over-ear](https://www.sony.com.tw/en/electronics/headband-headphones/mdr-h600a), and its curve looks 99% headphone.

### Rigs (2)

- **Innerfidelity on AutoEQ is on a HEAD acoustics HMS II.3.** [InnerFidelity's own procedures page](https://www.stereophile.com/content/innerfidelity-headphone-measurement-procedures) says so. AutoEQ's folder has no rig, so 318 of its headphone curves had no DF and the rest were guessed across three DFs. I added `crates/eq-db-pack/site_rigs.json`, a short list of looked-up rigs with a source for each. It only fills in curves the scrape left on an unknown rig, and it's loaded by the new `site_rigs.rs` with a test. Innerfidelity's headphones now take the ISO 11904-1 stand-in like RTINGS' HMS II.3 ones, and don't train the guesser. Its in-ears take ISO 11904-1 and pass the label check. Its earbud folder is left out of training, like every other earbud folder on a head.
- **oratory1990's headphones on a GRAS 45BC KEMAR take the KB50xx DF.** 405 curves on `gras-45bc` had no DF of their own, since no DF listed that rig for headphones. 123 had none at all and the rest were guessed, 232 of 282 as KB50xx. The 45BC [ships with KB5000 and KB5001 pinnae](https://grasacoustics.com/45BC-9.html), and the KB50xx DF itself is Headphones.com's calculation from oratory1990's free-field measurements, so it was measured on that head. I added `gras-45bc` to the KB50xx DF's headphone rigs in `eq-core/src/compensation.rs`. IEMs on the 45BC still take ISO 11904-1.

Between them, curves with no DF went from 770 to 302, and stated DFs from 14,494 curves to 15,729.

## Settled after the audit

- **Headphone Database's rigs.** Its list call gives each variant's rig, "5128" or "KB006x+IEC711", and the scraper now reads it, so its curves state a B&K 5128 or a KB006x clone on an IEC 711. The same call lists every variant with a label like "Stock Pads - ANC Off". The old scraper read the homepage, which links one variant per headphone, so it had 312 of the site's 687. It now scrapes them all, with each rig in its own folder, `/5128` and `/kb006x`. 147 variants are the same pads measured on both rigs, so a variant is named by its label only when a headphone has more than one label, and a pair lands as two measurements of one product. All 687 are in, 270 on the 5128 and 417 on the KB006x. `node scrape.js --relabel headphonedatabase` relabels without downloading curves.
- **One measurement on two sites counts once.** CSI-ZONE and Soundignity share curves with the same REW timestamp to the second, and so do The Audio Store and Treble Well Xtended, so they're the same files posted twice. The packer now keeps one curve when two direct sites have the same product measured at the same moment within 0.5 dB, from the site with more curves. It's one rule for every site, in `identify.rs`.
- **The 5128 in-ear class is steady.** Earphones Archive's undated run (93 curves) and RTINGS' 5128 in-ears (87) sat just under the 50% held-out line and flipped in and out of training between packs. Their fit to other sites confirms their stated 5128 on 50 and 52 shared products, so a run with that confirmation now needs 30% from the guesser. Both stay in, and the JM-1 class goes from 1,011 curves to 1,183. Its held-out score drops from 78% to 72%, because the harder runs are now in the test. I also tried weighting each DF the same for in-ears only, leaving headphones by site. In-ears went up 1 to 2 points and KB50xx headphones up 6, but ISO 11904-1 headphones lost 6, so I left it out.
- **A label that fails the check isn't trusted.** When unsure, the curve takes its fingerprint and shows as unverified. Each run that fails the label check now takes the DF its fingerprint is sure of, or keeps its stated DF when the fingerprint isn't sure, and either way it's marked guessed instead of stated. That's 205 curves in 26 runs. Kuulokenurkka's unmarked 2022 to 2023 run (21 curves) keeps ISO 11904-1, as a guess. The earbud runs of Super* Review, Regan Cipher and HypetheSonics take the B&K 5128, JM-1. Headphone.com Legacy, VSG and Hore state no rig, so they were already guessed.
- **Earbuds stay in-ears.** Earbuds on a pinna rig still fail the label check run by run and don't train the guesser, and they're filed as in-ears either way.

## Found, not fixed

- **Earbuds and IEMs on a pinna look like a 5128.** Super* Review's earbuds (KB006x ear), kr0mka's and therollo9's in-ears in their headphone folders (KB501x pinna), and the earbud folders of RTINGS HMS, Regan Cipher, Super Review, Innerfidelity and HypetheSonics all fail the label check. Most look like the 5128 class, 0% to 32% their stated ISO 11904-1. An earbud sits in the concha, so the pinna is in the path, and none of these is a typo. Maybe earbuds on a head shouldn't train the guesser at all, which is what the check does now, run by run.
- **Headphone.com Legacy has no rig.** 112 of its headphones have no DF. HeadRoom and InnerFidelity shared people and gear, so it may be an HMS II.3 too, but I found no source.
- **VSG's headphone folder** is guessed as KB50xx 24, ISO 20, 5128 11, with 39 none. Its config names no rig. **Hore** is guessed ISO 23 and JM-1 15 with 10 none, and its config names no rig either. Either could be two rigs.
- **Brand splits I left:** FiiO Snowsky against Snowsky (a FiiO line, so it's a call on whether it folds into FiiO), Halo Acoustics, Halo Acoustics/Hongshu and Hongshu Audio (all with an EH1), Intuaura View against Intuaura, Snowy against Snowy88, 4ACOUSTIC against 4th Acoustic (both have a Unison, but I found neither online), NUR against Nur Headphones (their Harmonia curves are 2.59 dB apart), Anker against Soundcore (Anker also sells non-Soundcore models), and Zhe Wu Yusheng against Zhewu.
- **Model pairs I left:** HyperX Cloud and Cloud I (0.16 dB, but HyperX may have renamed the original), Campfire Audio Supermoon and Supermoon Universal, HiFiMan HE6se and HE6se V1, Tangzu Wan'er and Waner 2nd Gen, SeeAudio Bravery AE and Bravery ALE, TFZ Athena and Angelears x TFZ Athena (0.51 dB), and Elysian x Effect Audio Pilgrim, which sits between Pilgrim and Pilgrim Noir.
- **Kind:** Kiwi Ears "ELLIPSE HP" from Hawaii Bad Boy is seeded a headphone through the `kiwiears/ellipse` rule, but its curve looks 59% in-ear and I found no product by that name. Moondrop "Arya Snow" from boizoff is filed an in-ear and looks like one, but Arya is a HiFiMan headphone name, so the label may be wrong in another way.

## Guesser before and after

Both packs used the same scrape, `--include-dev-only`. Held-out numbers, each site counting the same.

| | Before | After |
| --- | --- | --- |
| Raw measurements right, among their kind's DFs | 88% | 87% |
| Raw measurements right, among every DF | 80% | 78% |
| Raw measurements put down as the right kind | 93% | 91% |
| Given a DF at 70% sure, and right | 78%, 93% | 79%, 93% |
| Curves with no DF | 770 | 302 |
| IEMs on ISO 11904-1 named right | 90% (9,831 curves) | 88% (9,997) |
| IEMs on the 5128, JM-1 named right | 81% (1,204) | 78% (1,026) |
| Headphones on ISO 11904-1 named right | 90% (760) | 90% (758) |
| Headphones on the 5128 named right | 79% (493) | 89% (496) |
| Headphones on KEMAR KB50xx named right | 85% (1,589) | 84% (1,978) |
| Sites named right by majority | 100 of 100 | 100 of 100 |

These move by a few points with changes that don't touch the labels. Packing with only the 45BC change gave 87% and 79% overall and 82% for JM-1. Packing with the name fixes but not Innerfidelity gave 87% and 80%, with 78% for JM-1. The pack is deterministic, so that's real sensitivity, not noise between runs. The JM-1 row is the clearest case. Its drop is the two borderline 5128 runs above falling out of training, which leaves about 180 fewer curves to learn from. The KB50xx class grew by 389 curves with oratory1990's 45BC headphones, and the 5128 headphone row rose 10 points. The rest is within the swing I saw between packs.
