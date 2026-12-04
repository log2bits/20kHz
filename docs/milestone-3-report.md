# Milestone 3 report

Work in progress on the `milestone-3-presets` branch.

## Preset import and scoring

- **Compare with other presets** sits under the filter table. Paste or upload any number of Equalizer APO, AutoEQ, Peace or squig.link presets, or a Wavelet GraphicEQ line. Each one is drawn on the main graph and the z panel in its own color.
- A table lists outside %, error SD and rms z for no EQ, this solve and every preset, all scored against the same goal. Presets are scored again whenever the inputs change.
- eq-core's `evaluate` now takes a `ParsedPreset`, so GraphicEQ presets are scored too, by interpolating their gains onto the grid. The CLI's `preset` jobs take either kind.
- Checks: the solver's own APO export scores exactly like the solve (rms z 0.259 on the Ear (3)), and its GraphicEQ export within 0.002. There's a regression test for that.

### Rough

- Presets are scored against the goal without tweaks, while the main graph draws the goal with them.
- A compared preset can't be loaded into the editor yet.
- Comparisons aren't saved. Reloading the page drops them.
