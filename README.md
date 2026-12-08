# 20kHz

A browser app for headphone EQ work: fitting to a target or to another headphone, under the limits of a real EQ app. `APP_SPEC.md` has the full plan. Milestones 1 and 2 are done: the Rust core, a native CLI, the wasm bindings and a first web app.

## Layout

```
crates/eq-core/   curves, parsers, smoothing, curve math, filters, device profiles, solver
crates/eq-cli/    the `eq` command, a JSON job format, and the regression tests
crates/eq-wasm/   wasm-bindgen wrappers over eq-core, JSON strings in and out
web/              Vite, TypeScript and Svelte front end, with the solver in a Web Worker
fixtures/         prototype inputs, job files with expected results, and the prototype's EQ curves
```

`dbtool` comes with milestone 6, so it isn't in the workspace yet.

## Running it

```bash
cargo build --release
```

```bash
./target/release/eq run fixtures/nothing_ear3_to_iem_bounds_center.json --out /tmp/ear3
```

```bash
./target/release/eq solve --measurement fixtures/data/Logitech.txt --compensation 5128 --match fixtures/data/FT1.txt --profile "logitech g hub"
```

`eq help` lists every flag. Add `--watch` to `run` or `solve` to print every step of the solve as it happens. `eq parse FILE` shows what the parser detected in a file, and `eq profiles` lists the built-in device profiles.

```bash
cargo test --release
```

The tests run every fixture through a full solve, which takes under a second.

```bash
RAYON_NUM_THREADS=1 cargo run --release --bin eq-bench
```

That times the solver on 9 cases and compares each answer with the old 128-multistart solver's, saved in `fixtures/bench_reference.json`. The latest results are in [docs/solver-benchmark.md](docs/solver-benchmark.md).

### The web app

It needs `wasm-bindgen-cli` at the same version as the crate:

```bash
cargo install wasm-bindgen-cli --version 0.2.130 --locked
```

```bash
cd web && npm install && npm run dev
```

Then open http://localhost:5173. `npm run dev` builds the wasm first. Add curves with the search box at the top, the Curves panel, or by dropping files on the page, and turn on the EQ panel to fit one to another. While developing, the Dev examples menu loads the fixtures' data, which the dev server serves from `fixtures/data`. A production build (`npm run build`) leaves them out, so the traced bounds never ship.

The live site is at 20khz.app. Pushing to main deploys it, and `docs/server-update.md` covers hosting and how the database gets updated.

```bash
cd web && node scripts/bench-wasm.mjs
```

That times the wasm build under Node (the same V8 as Chrome) on 4 fixtures, including drag refits.

## Results against the prototype

| Fixture | Prototype cost | eq-core cost | Fit | Time, all threads |
|---|---|---|---|---|
| Logitech to the middle of the bounds (G Hub) | none | 0.0133 | 76% to 0.3% outside tolerance | 39 ms |
| Nothing Ear (3) to the middle of the IEM bounds (Nothing X) | none | 0.0432 | 78% to 11% outside tolerance | 20 ms |
| Logitech to FT1 (G Hub) | 0.0179 | 0.0173 | error SD 2.14 to 0.57 dB | 34 ms |
| oratory1990 FT1 preset to the middle of the bounds | apply only | apply only | 62% to 28% outside tolerance | |

The tests fail if a cost goes more than 3% over the fixture's or the summed EQ's shape drifts more than 0.5 dB SD from the prototype's over 50 Hz to 10 kHz, where the prototype saved one. The two bounds fixtures used to fit inside the preference bounds. Bounds are only for comparing curves now, so they fit the middle of the bounds as a plain target, and their costs are eq-core's own.

## How the solver works

One solver, in four stages. `Solver` runs them one small step per call (a pursuit pick, an LM iteration, or a round of hop screening), so the browser worker can yield between steps and drop a solve when the user grabs a filter. `solve_watched` wraps it and reports every step.

1. **Pursuit.** Pick filters one at a time from a dictionary of shapes (1/12 octave centers times 8 Q values). Each pick is the shape whose best gain lowers the linearized cost the most. After each pick a short LM refits every picked gain on the real cost.
2. **Fit.** Levenberg-Marquardt moves every frequency, gain and Q at once. Steps 1 and 2 run twice, scoring picks against the real cost and against least squares toward the band's center, and the better fit goes on.
3. **Refine.** Basin hopping frees idle or crowded filters plus one or two random ones, reseeds them where the fit is worst, and screens 16 tries with a short LM that only moves the freed filters. The best try gets a full fit. It stops after two rounds that don't lower the cost by 0.1%.
4. **Polish and snap.** Steps 1 to 3 run on a 160-point grid. The polish refits on the full 320 points, then the answer snaps to the device's grid.

On the 9 benchmark cases it takes a median of 80 ms on one thread (worst 190 ms) and 41 ms on 16. The answer shown is within 1% of the final cost after a median of 14 ms. The old solver ran 128 random multistarts plus heavy basin hopping and took 6 to 66 s on one thread. The new one's costs are a median of 0.5% higher, and its summed EQ is within 0.31 dB SD of the old one's on every case. The worst cost is a synthetic V shape at 30% higher, where the new EQ cuts up to 2 dB less above 8 kHz.

Dragging uses two more pieces. A `Lock` pins a slot where the user put it, snapped to the device grid, so every stage fits the other filters around it. Dragging a filter pins it. `Refitter` runs 12 LM iterations with the locked filters held, which takes about 1 ms in wasm. Letting go runs `Solver::settle`, which only polishes and snaps from the dragged EQ.

## Decisions and differences from the prototype

- **Filter magnitude uses the sin^2(w/2) form** of the RBJ formula instead of cos(w) and cos(2w). The cos form cancels badly near DC. A 30 Hz high-pass was off by more than 1e-6 dB at 20 Hz.
- **The Jacobian is exact.** Each filter's derivatives come from its three power terms, and the cost's own slopes chain them through. The summed EQ takes one log per point instead of one per filter per point. With a few other fixes, an LM iteration on 320 points went from 0.33 ms to 0.13 ms.
- **LM stops at a 1e-5 relative step.** The problem is ill-conditioned when filters sit idle, and tighter stops spent 10 to 20 times the iterations creeping toward a cost within 1% of this one. A 1e-9 polish spent 300 ms changing the fifth digit.
- **Idle filters fade out of the repulsion.** The prototype repelled every pair of peaks, so a filter parked at 0 dB still claimed 1/3 octave around itself, and a new filter nearby paid for it. Now a pair's repulsion scales with how active both filters are, full strength at 1 dB.
- **Every random draw comes from (seed, try index).** Spreading the hop's tries over threads gives exactly the same answer as running them on one, which a test checks. Ties go to the lower index.
- **Boost penalty follows the profile.** It defaults to 0.1 with a preamp and 0 without, as the spec says. The Logitech fixture was rerun on the prototype with `BAEQ_REG_BOOST=0` to match, which moved its cost from 0.0043 to 0.0041.
- **One level alignment everywhere.** Before and after curves are aligned by minimizing the goal's own band cost, like the prototype solver did. The prototype's `apply_peq.py` used weighted least squares instead, which is why it reported 32% to 6% for the oratory1990 preset. Aligned that way, eq-core's curves give the same 32% and 6%.
- **Curves carry their domain.** A curve marked raw gets the DF subtracted, a compensated one doesn't. In match mode the other headphone gets the same smoothing and DF as the measurement.
- **Repulsion only applies between peaks.** Shelves don't have a bandwidth in the same sense.
- **The bounds files are fixtures only.** They aren't shipped as built-ins until Headphones.com says yes.
