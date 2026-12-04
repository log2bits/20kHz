# Milestone 2 report

Everything is on the `milestone-2-web` branch, in 5 commits on top of `main`. To try it:

```bash
cargo install wasm-bindgen-cli --version 0.2.130 --locked
```

```bash
cd web && npm install && npm run dev
```

Then open http://localhost:5173 and click one of the dev example buttons at the top of the inputs.

## What works

- **Inputs.** Upload a measurement (pick two files and they're averaged in dB as left and right), pick a DF (none, the built-in 5128 or IEM one, or an upload), pick a goal (bounds center, keep shape, target or match) and upload its curves, and pick a device profile. Uniform profiles like Equalizer APO get a filter count box, and you can upload a profile JSON. Fit range, zero-mean and seed are there too. Each file shows what the parser found ("2 channels averaged, 480 points, 20 Hz to 20.2 kHz (table)"), and a bad file shows the parser's error.
- **Solving.** It solves on its own as soon as the inputs are complete. The solve runs in a Web Worker in 8 ms slices and streams every step, so the curves and filters move as it works. Changing any input cancels the solve in progress and starts a new one.
- **Graphs.** Custom SVG on d3-scale and d3-shape in the spec's dark colors: the main graph (bounds band, dashed center, before in orange, after in blue), the z panel under it, and the filter breakdown (thin gray filters, combined EQ in blue). Every graph has a hover crosshair readout and a legend that toggles curves. The main graph saves as SVG or PNG.
- **Dragging.** Each filter has a numbered handle on the filter graph. Dragging it refits the other filters every animation frame, about 1 ms each. Letting go locks the filter (it turns amber) and runs a full solve around it, warm-started from what you dragged to. Scrolling on a handle changes its Q. The table lets you type exact values, which lock the filter the same way, and its Lock buttons lock or unlock.
- **Replay.** "Replay the solve" plays back every step of the last solve over about 3 seconds. A scrubber under it, colored by stage, jumps to any step. You can see the pursuit picking filters one at a time, then the fit pulling them into place.
- **Export.** Equalizer APO (also Peace, AutoEQ and squig.link), Wavelet GraphicEQ, and a table for typing into phone apps, with copy and download.
- **Phone width.** At 390 px the layout stacks into one column with no sideways scroll. The type column hides and the table tightens.

In eq-core:

- **`Solver`** runs the same solve one step per call: a pursuit pick, one LM iteration, or one round of hop screening. `solve_watched` is now a loop over it, and the answers are identical to before (I reran `eq-bench`).
- **`Lock`** pins a slot's bounds to a value, snapped to the device grid. Pursuit, basin hopping and the quantizer all skip locked slots.
- **`Refitter`** does the quick LM while dragging and gives the curves for any EQ.
- There's a new test file, `crates/eq-cli/tests/dragging.rs`, with 5 tests. All 50 Rust tests pass, and so do clippy and the wasm build.

## Browser timings

I couldn't reach your Chrome, because the extension wasn't connected. So I measured in Playwright's headless Chromium (playwright-core 1.65.1) on this machine. Each time is from the click to the last report arriving on the page, worker messaging included.

| Case | Solve | First filters on screen | Native, one thread |
|---|---|---|---|
| Logitech to bounds, G Hub | 130 to 145 ms | 13 to 22 ms | 70 ms |
| Nothing Ear (3) to IEM bounds, Nothing X | 88 to 90 ms | 12 to 13 ms | 50 ms |
| Logitech matched to FT1, G Hub | 103 to 163 ms | 14 ms | 80 ms |
| Ear (3) to a target, APO, 10 filters | 82 ms | 23 ms | |
| Same, 5 filters | 34 ms | 15 ms | |
| Re-solve after a drag, 1 filter locked | 125 to 238 ms | 14 to 15 ms | |

So the browser runs about 1.7 to 2 times slower than native. That's in line with my guess of 100 to 200 ms.

`web/scripts/bench-wasm.mjs` runs the wasm directly under Node, which has the same V8. It gives the same costs as native (0.00384, 0.00848, 0.01732). Each drag refit, plus computing the curves, takes a median of 0.6 to 0.9 ms and at most 3.5 ms. Equalizer APO with shelves has more filters, and there the median is 2.7 ms.

Bundle size is 44 KB of gzipped JS plus 260 KB of gzipped wasm (720 KB raw). wasm-opt isn't installed. The build script runs it when it's there.

## What's rough

- **Filter numbers don't match the export for APO-style profiles.** Handles and the table number filters by slot. The export sorts them by frequency, which is how eq-core outputs uniform profiles. On G Hub, filter 7 on the graph can be filter 3 in the APO text.
- **Idle filters pile up.** A slot the solver leaves at 0 dB still gets a handle, and several can sit on top of each other on the 0 dB line.
- **Letting go of a drag can move the other filters a lot.** The full solve starts from scratch, with your drag only as a warm-start candidate. It's the better answer, but filters can jump. The locked re-solve is also slower, at up to 238 ms and 376 steps, because the warm start adds a fit.
- **Not tested in a real browser or on a phone.** I tested in headless Chromium at 1300 px and 390 px only, with simulated mouse drags. Touch dragging, the scroll wheel for Q, and the Windows to WSL dev server path are untested.
- **Knockout is a table column, not a chart.** The spec lists a knockout chart and a separate difference panel. I did the z panel, and the knockout numbers sit in the filter table.
- **Measurement credit and metadata.** The spec wants source, measurer and rig on every graph. Graphs show the curve name only, and there's no UI to set metadata.
- **No parser overrides.** The UI shows what the parser detected, but you can't correct a column or unit yet. eq-core and eq-wasm support it through `ParseOptions`.
- **No preset import or scoring in the UI.** `parse_preset` and `evaluate` are in eq-wasm, but nothing calls them yet. That's milestone 3 territory anyway.
- **No light mode.**
- **On a phone the inputs come first.** You scroll past the whole inputs panel to reach the graphs.

## Calls I made for you

- **wasm-bindgen-cli 0.2.130, not wasm-pack.** It's one fewer tool, and `scripts/build-wasm.sh` is 10 lines.
- **JSON strings across the wasm boundary**, not serde-wasm-bindgen. The profile format uses untagged and flattened serde enums, which serde-wasm-bindgen handles less reliably, and a JSON string is cheap at these sizes.
- **No bounds in the bundle.** The dev server serves `fixtures/data` at `/dev-fixtures/` through a small Vite plugin, and the example buttons only exist in dev. `npm run build` leaves them out, as the spec says.
- **The examples use the built-in IEM DF** rather than the fixture's DF file.
- **Drag refits run on the main thread.** Full solves run in the worker. A refit is about 1 ms, and running it in the worker would add a message round trip per frame.
- **Dragging a filter locks it,** and it stays locked until you click Locked in the table or "Unlock all".
- **Letting go runs a full solve with the lock,** warm-started from the drag, so the final answer is never worse than the drag left it (checked on the coarse grid).
- **Constants I picked:**
  - 12 LM iterations per drag refit.
  - 8 ms work slices in the worker.
  - Replay over about 3 s, with at least 25 ms per step.
  - A 350 ms pause after the last scroll notch before re-solving.
- **It solves automatically** when the inputs are complete, so there's no Solve button.
- **TypeScript 6.0.3, not 7.** svelte-check 4.7.8 only supports TypeScript 5 and 6.
- **Dependency versions** are all at least two weeks old:
  - vite 8.3.8, svelte 5.57.3, @sveltejs/vite-plugin-svelte 7.3.1
  - d3-scale 4.0.3, d3-shape 3.2.1
  - wasm-bindgen 0.2.130
- **Fit range is a dropdown** of 20, 16, 10 and 8 kHz rather than a free number.
- **CI got a `web` job.** It installs wasm-bindgen-cli, builds the wasm, type-checks, builds the site and runs the Node bench.

Screenshots from the headless run are in `docs/screenshots/`.
