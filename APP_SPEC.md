# EQ Studio spec and handoff

EQ Studio is a working name. I want one website that does all the headphone EQ work I've been doing by hand. That means fitting to a target, fitting to preference bounds, matching one headphone to another, DF compensation, curve math, device-specific PEQ limits and listening tests. It should be fast and run entirely in the browser.

I wrote this so a fresh agent can start cold. The prototype it grew out of is in `~/dev/bounded_autoeq` (see "Files to carry over from the prototype").

## Ground rules

- **All client side.** The only server is static hosting like Cloudflare Pages or GitHub Pages. No backend, accounts or database server. The site bundle stays small, and the measurement database is static files loaded as needed.
- **Rust core compiled to WASM.** The solver, parsers, smoothing and curve math live in one Rust crate. The browser calls it through wasm-bindgen, and the solver runs in Web Workers so the UI never freezes.
- **Good-looking graphs.** Dark mode first, thin lines, a quiet grid. The prototype's matplotlib plots are the reference (see "Visual style").
- **Deterministic.** The same inputs and seed give the same EQ, so share links reproduce exactly.
- **Credit every measurement.** Source, measurer and rig show on every graph.

## Dev environment

- Develop in WSL, in the Linux filesystem (`~/dev/<project>`). Don't work under `/mnt/c`, builds across that boundary are really slow.
- Toolchain is `rustup` stable with `rustup target add wasm32-unknown-unknown`, `wasm-pack` (or `wasm-bindgen-cli`), Node LTS and Vite.
- The Windows browser reaches the WSL dev server at `http://localhost:5173`.
- Only the custom audio driver needs native Windows, and that's out of scope here.

## Repo layout

```
eq-studio/
	Cargo.toml              # workspace
	crates/
		eq-core/            # pure Rust, no wasm deps: curves, parse, smooth, filters, solver, profiles, scoring
		eq-wasm/            # wasm-bindgen wrappers, JSON in and out
		eq-cli/             # native CLI over eq-core, for tests and batch runs
		dbtool/             # builds the compressed measurement database (native only)
	web/                    # Vite + TypeScript + Svelte front end
		src/workers/        # solver worker
	fixtures/               # known inputs and expected results for regression tests
```

These are my picks. Change one if there's a good reason, and write down why.

- **Front end.** Vite, TypeScript and Svelte. Small bundle, simple reactivity.
- **Graphs.** Custom SVG or canvas on `d3-scale` and `d3-shape` instead of a chart library, so the look matches the prototype exactly. Log frequency axis from 20 Hz to 20 kHz, with a crosshair hover readout on every graph.
- **Parallelism.** A solve takes about 80 ms single-threaded natively, so one Web Worker per solve is enough, with no SharedArrayBuffer or COOP/COEP headers. The worker streams a progress report for every step back to the page, which draws the filters moving. rayon stays in the native CLI behind a cargo feature, where it spreads the basin-hopping tries over threads.
- **Audio.** Web Audio API. Each EQ is a chain of `BiquadFilterNode`s, which use the same RBJ cookbook math as the solver. A/B runs both chains at once and crossfades in about 10 ms, so switching never cuts out.
- **State in the URL.** Serialize the whole session (curve IDs or inline curves, target, profile, filters, seed), deflate it, base64url it and put it in the URL hash. That gives share links with no server.

## What the site does

**P0** is the first usable release, **P1** comes next, **P2** is later.

### Getting data in
- **P0** A text parser that finds frequency and value pairs in anything. CSV, tabs, spaces, REW exports, squig.link txt, AutoEQ csv and nested JSON (walk the tree, look for numeric arrays or pair lists). It has to handle decimal commas like "-10,6", Hz vs kHz, header lines, extra columns (phase, or L and R side by side), unsorted rows, and linear magnitude or Pa instead of dB. Show the user what it detected and let them correct it.
- **P0** EQ preset import for Equalizer APO (PK, LSC, HSC, LP, HP), Peace, Wavelet GraphicEQ, AutoEQ ParametricEQ.txt and squig.link EQ exports.
- **P1** oratory1990 PDF import. The PDFs have real text, and the filter table parses cleanly.
- **P1** Image digitizer. Load a graph image, click two reference points per axis and type their values, pick log or linear per axis, then click along the curve. Fit a spline in log frequency and export it. Auto-tracing by line color is a stretch goal.
- **P0** Left and right channels. Keep both, average them in dB or power, show the imbalance, and allow per-ear EQ.
- **P0** Metadata on every curve. Name, rig (5128, 711, GRAS 43AG, 45CA, 45CC or other), raw or already compensated, IEM or over-ear, pads or tips, unit, source, measurer and date.

### Measurement database (P2)
- Static files, loaded per brand as needed. I want nearly everything public in it, but only with permission from each source (see "Data and legal").
- Compression plan. Resample every curve to a fixed 1/48 octave grid, which is about 480 points from 20 Hz to 20 kHz. Store dB as int16 in 0.05 dB steps, delta-encode along frequency, then compress with zstd or brotli. That should land at a few hundred bytes per curve, or about 20 MB for 50k curves. A shared PCA basis plus residual could go smaller. Only try it if the simple version is too big.
- A small fuzzy search index on brand and model, separate from the curve data.
- Several measurements per model, drawn as a spread for unit and seating variation instead of one line.
- Attribution on every curve and a way for measurers to opt out.
- **Fetch on demand** as an option instead of rehosting. The user pastes a squig.link URL and their browser loads it directly. This only works where CORS allows it.

### Compensation and targets
- **P0** DF compensation with a DF per rig. Ship the 5128 over-ear DF and the IEM DF from the prototype.
- **P1** Rig guesser. A small classifier (logistic regression or a tiny MLP, in Rust or plain JS) trained on database curves where the rig is known. It predicts the rig, raw vs compensated and IEM vs over-ear, with a confidence. Always show the guess and let the user override it. Raw vs compensated (from the roughly +10 dB ear gain peak) and IEM vs over-ear can start as plain rules.
- **P0** Fitting to preference bounds, over-ear and IEM, with user-uploaded bounds too.
- **P1** Target builder. Start from any target and adjust the bass shelf, tilt and ear gain.
- **P1** Convert a target between rigs by swapping DF curves.
- Don't tilt the DF when fitting to the bounds. The bounds already include the preference tilt, which I confirmed in the prototype.

### Solver
- **P0** Four modes. Fit to a target curve, fit to the bounds center (gentle), keep shape (stay inside the bounds without centering), and match headphone A to headphone B.
- **P0** Device profiles, the detailed limits that apps like Nothing X and G Hub impose. JSON files, editable in the UI and shareable. A profile sets:
  - how many filters, and the filter type per slot (peak, low shelf or high shelf)
  - the frequency range per slot, gain range and step, and Q range and step (or a list of allowed values)
  - whether there's a preamp, max total boost, and cuts only
  - sample rate
- **P0** Built-in profiles for Equalizer APO (unlimited), Nothing X (8 bands, see the example below) and Logitech G Hub. Add others like Qudelix, FiiO, Poweramp, Wavelet, Peace and Moondrop as people ask.
- **P1** Graphic EQ output for fixed-band devices like Wavelet (127 bands) and Android (10 bands). This needs its own, simpler solver.
- **P1** Lock and re-solve. Drag filters on the graph, lock the ones you like, and let the solver redo the rest.
- **P0** Fit range and weighting. A max fit frequency (often 10 kHz) and an optional weighting curve.
- **P1** Preference score from the Olive et al. models (over-ear 2018, IEM 2017), shown before and after.
- **P0** Preamp and clipping headroom when the profile has a preamp.

### Curve math (P0)
- Smoothing by fractional octave (1/48 to 1/1), ERB (power-domain Gaussian, already in the prototype) or variable.
- Average in dB or power, subtract, add, normalize (at 1 kHz, at 500 Hz, or best fit over a range), tilt, average loudness over a range, and align one curve to another.
- Every derived curve keeps a visible history, like "FT1 minus 5128 DF, 1 ERB smoothed, plus EQ," with undo.

### Listening
- **P1** Built-in license-free test tracks plus uploads, with the EQ applied in real time.
- **P1** Instant A/B between EQs or bypass, with automatic level matching. Without it the louder EQ always wins.
- **P2** Blind ABX mode.
- **P1** Tone generator. Sine sweep or pink noise in full, octave or third-octave bands, on the left, both or right channel. Click to add a correction filter at that frequency.

### Graphs (P0)
- Overlay many curves, with hover readouts and a legend that toggles curves.
- Bounds view with the "position in band" (z) panel under it.
- Filter breakdown panel with each filter in gray and numbered, and the combined EQ in blue.
- Difference panel against the target.
- Knockout chart showing how much worse the fit gets without each filter.
- PNG and SVG export.

### Export and sharing
- **P0** Equalizer APO, Peace, Wavelet, AutoEQ and squig.link formats, plus a plain table for apps you type numbers into.
- **P1** Share links (state in the URL hash).

### Plumbing
- **P1** Works offline as a PWA, with projects in IndexedDB and project file import and export.
- **P0** Works at phone width. Lots of people set up Nothing and Logitech EQ from a phone.
- **P0** Regression tests. `fixtures/` holds known inputs with expected cost and filters, checked within a tolerance on a fixed seed. CI runs them against eq-core natively.

## Milestones

1. **eq-core.** Port the prototype solver (see below), make the filter count dynamic, and add shelf filters, device profiles, the parser, smoothing and math. Build the native CLI and regression tests against the prototype's results.
2. **eq-wasm and a web skeleton.** Upload curves, pick a DF, pick a target or bounds, pick a profile, solve in a worker, draw graphs, export.
3. Curve math UI, preset import and the target builder.
4. Listening, meaning A/B, level matching and the tone generator.
5. Share links and the PWA.
6. Database, rig guesser and image digitizer.

After milestones 1 and 2 it already beats AutoEQ for the way I use it.

## How the prototype solver works

The prototype is `~/dev/bounded_autoeq/src/main.rs`. It's about 725 lines of Rust, driven by environment variables, with a fixed 10 filters. `~/dev/bounded_autoeq/HANDOFF.md` has the history of what I tried and why. Port the ideas, not the env vars.

**Signal path**
- Measurement and target sit on a 320-point log grid from 20 Hz to 20 kHz.
- The response is the measurement (ERB smoothed at 1 ERB FWHM, in the power domain) minus the DF for that rig.
- Filters are RBJ biquads at 48 kHz. Magnitude comes from the closed form of |H|^2, so the hot loop has no complex math.
- A free level offset is part of the fit. It's alignment, not EQ.

**Cost** (least squares residuals, solved with Levenberg-Marquardt)
- Error is measured in band units, `z = (resp + eq + offset - center) / half_width`. For a plain target, center is the target and half_width is a tolerance. The prototype used 1.5 dB, widening to 3 dB between 6 and 16 kHz.
- The band term is `w * |z|^p`. For bounds p = 4, which is nearly flat near the center and steep outside, so it nudges gently. For target matching p = 2.
- Keep-shape mode uses the hinge `max(|z| - 0.85, 0)^2` plus a small, roughly L1 cost on the EQ itself. It needs REG_Q around 0.03, or it reaches for narrow filters.
- The zero-mean option holds the ERB-weighted average of the EQ at 0 dB.
- Gain cost is `|g|^0.5`. It's concave, so one bigger filter beats several small ones. A linear cost made a comb of filters.
- REG_Q = 0.0003 pulls Q toward q_min. At 0.01 it dominated the cost and pinned every filter at the Q floor, which caused filters to stack on top of each other.
- Filters repel each other based on width. Separation has to be at least max(1/3 octave, half the narrower filter's bandwidth), where RBJ bandwidth in octaves is 2/ln2 * asinh(1/(2Q)).
- The boost penalty only makes sense when there's a preamp. With no preamp and a DSP that handles boosts, set it to 0.
- Don't force every filter to be used. An "idle filter" penalty made filters park at +/-1 dB. The filter count is a limit, not a quota.

**Search**
- Matching pursuit starts the solve. It picks filters one at a time from a dictionary of shapes (1/12 octave centers times 8 Q values), scoring each by how much its best gain would lower the linearized cost, and refits every picked gain on the real cost after each pick. It runs twice, once scoring the real cost and once scoring least squares toward the band's center, since a |z|^4 band has almost no slope inside the band.
- Bounded LM with an active set and an exact Jacobian (each filter's derivatives in closed form, chained through the cost) fits each start. The better fit goes on.
- Basin hopping frees idle or crowded filters plus one or two random working ones, reseeds them where the residual is worst (gain sign taken from the residual), and screens 16 such tries with a short LM that only moves the freed filters. The best try gets a full fit and is kept if the cost drops. It stops after two rounds that don't lower the cost by 0.1%.
- The search runs on a 160-point grid and the polish on 320. After 1 ERB smoothing nothing in the curves is narrower than about 1/5 octave.
- Zero-mean can't be met one filter at a time, so the pursuit runs without it and the fit brings it in.
- In banded profiles each slot has its own fc range. Picks and reseeds stay inside the slot's range. A filter below 1 dB fades out of the repulsion, so idle slots don't block anything.
- Quantized profiles solve continuously first, then snap to the grid (fc to whole Hz inside the range, gain and Q to their steps). Then coordinate descent tries neighboring grid values (gain by 1 or 2 steps, Q by 1 to 3 steps or times or divided by 1.15, fc times 0.9 to 1.1) and re-optimizes the offset by golden-section search each time. Snapping cost 0 to 5% over the continuous fit.
- Natively a solve takes 40 to 190 ms single-threaded, and the answer is within 1% of final after a median of 14 ms. The old 128-multistart solver took 6 to 66 s single-threaded for costs within 1% of these (`docs/solver-benchmark.md`).

**Known problems**
- 5128 treble above 8 to 10 kHz shifts with fit, seating and unit. Offer a fit cap and a treble Q cap, or the solver spends filters chasing narrow features between 10 and 15 kHz.
- Presets made on another rig can misplace narrow features on the 5128. oratory1990 uses a GRAS 45CC, and his FT1 band 9 (-7 dB at 5.18 kHz) cuts a GRAS peak that's a dip on the 5128.
- The level offset drifts toward big boosts if nothing anchors it. The boost penalty or zero-mean mode handles that when it matters.

## Regression fixtures

Copy these from `~/dev/bounded_autoeq/data/` and `out/`. Record the prototype's results as expected values, with cost inside a tolerance and filters roughly matching.

| Fixture | Inputs | Profile | Prototype result |
|---|---|---|---|
| Logitech to bounds | `measurement_5128_LR_average.txt`, `df_5128.json`, `bound_upper.txt`, `bound_lower.txt` | 10 PK, +/-6 dB, Q 0.2 to 6, no preamp | 0% outside bounds after |
| Nothing Ear (3) to IEM bounds | `nothing_ear3_LR_average.txt`, `Diffuse Field Target IEM.txt`, `iem_bound_upper.txt`, `iem_bound_lower.txt` | Nothing X 8 band (below) | 51% to 0% outside, cost 0.00884 |
| Logitech to FT1 | `Logitech.txt`, `FT1.txt`, `5128 DF.txt` | 10 PK, +/-6 dB, Q 0.2 to 6, no preamp | error SD 2.14 to 0.51 dB (50 Hz to 10 kHz) |
| oratory1990 FT1 preset | `FT1.txt`, `ft1_oratory1990_EqualizerAPO.txt` | apply only | 32% to 6% outside bounds |

## Device profile format (draft)

```json
{
	"name": "Nothing X (Ear 3)",
	"sample_rate": 48000,
	"preamp": false,
	"slots": [
		{ "type": "peak", "fc": [20, 100],     "gain": [-6, 6, 0.5], "q": [0.1, 10, 0.1] },
		{ "type": "peak", "fc": [100, 200],    "gain": [-6, 6, 0.5], "q": [0.1, 10, 0.1] },
		{ "type": "peak", "fc": [200, 400],    "gain": [-6, 6, 0.5], "q": [0.1, 10, 0.1] },
		{ "type": "peak", "fc": [400, 1000],   "gain": [-6, 6, 0.5], "q": [0.1, 10, 0.1] },
		{ "type": "peak", "fc": [1000, 3000],  "gain": [-6, 6, 0.5], "q": [0.1, 10, 0.1] },
		{ "type": "peak", "fc": [3000, 6000],  "gain": [-6, 6, 0.5], "q": [0.1, 10, 0.1] },
		{ "type": "peak", "fc": [6000, 12000], "gain": [-6, 6, 0.5], "q": [0.1, 10, 0.1] },
		{ "type": "peak", "fc": [12000, 20000],"gain": [-6, 6, 0.5], "q": [0.1, 10, 0.1] }
	]
}
```

```json
{
	"name": "Logitech G Hub",
	"sample_rate": 48000,
	"preamp": false,
	"slots": { "count": 10, "type": "peak", "fc": [20, 20000], "gain": [-6, 6], "q": [0.2, 6] }
}
```

`gain` and `q` take `[min, max]` for continuous values or `[min, max, step]` for quantized ones. I never checked G Hub's real Q range. 0.2 to 6 was the prototype default, so confirm it against the app.

## Visual style

These are the prototype's dark mode colors. Light mode still needs its own set built from the same hues.

| Role | Color |
|---|---|
| Background | `#1a1a19` |
| Primary text | `#f0efec` |
| Secondary text | `#c3c2b7` |
| Muted text and axes | `#8a8980` |
| Grid | `#2c2c2a` |
| Bounds band fill | `#6b6a63` at 35% opacity |
| Before, or the measured curve | `#d95926` |
| After EQ | `#3987e5` |
| More series, in this order | `#199e70`, `#c98500`, `#d55181`, `#9085e9` |

Lines run 1.5 to 2.2 px. The band center is dashed gray. Individual filters are thin gray lines with a bold number at each peak, and the combined EQ is blue. Titles are bold and left-aligned, with one line of stats under each. Reference images are `~/dev/bounded_autoeq/out/nothing_ear3/iem_center_8band_plot.png`, `out/logitech_to_ft1/eq_match.png` and `out/ft1_oratory/ft1_oratory_bounds.png`.

## Data and legal

- In the US, measurements are facts and generally not copyrightable. Site terms and the EU database right still matter, and the measuring community cares a lot about credit. Ask each source before rehosting, credit everything, honor takedowns, and never take paywalled data.
- I hand-traced the preference bounds files from a Headphones.com article, accurate to about 0.5 dB. Ask them before shipping the bounds. Otherwise ship without them and let users upload their own.
- Test tracks have to be license-free (CC0, or CC-BY with credit) or uploaded by the user.

## Files to carry over from the prototype

All of these are in `~/dev/bounded_autoeq`.
- `src/main.rs` is the reference solver.
- `HANDOFF.md` is the history of what I tried in the solver and why.
- `data/` has every measurement, DF and bounds file used in the fixtures.
- `plot_result.py`, `plot_match.py`, `apply_peq.py` and `make_target_band.py` are the reference for graph layout, shelf filter math (RBJ LSC and HSC, matching Equalizer APO) and building a target band.
