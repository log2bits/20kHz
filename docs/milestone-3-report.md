# Milestone 3 report

Work in progress on the `milestone-3-presets` branch.

## Preset import

- **Import a preset** sits under the filter table. Paste or upload an Equalizer APO, AutoEQ, Peace or squig.link preset, and it becomes the EQ with every filter pinned where the preset has it. Unpin a filter in the table and the solver moves it. "Unlock all and re-solve" starts over.
- eq-core's `place_preset` puts each filter in the free slot of the same type whose frequency range fits it best. When none is free and the app lets slots switch type (both Equalizer APO profiles), the closest free slot switches. Filters at 0 dB are dropped. Spare slots stay free and get settled.
- Values the device can't do (a 9 dB boost on Nothing X, say) are pinned at the nearest allowed value, with a warning per value.
- Errors: more filters than the device has, a shelf on a device without shelf slots, low and high pass filters, and GraphicEQ presets, which have no filters to load.
- eq-core's `evaluate` also scores GraphicEQ presets now, by interpolating their gains onto the grid. The CLI's `preset` jobs take either kind.

Checked in headless Chromium: oratory1990's FT1 preset loads onto Equalizer APO with its 4 shelves and exports the same filters back. An 8-filter Ear (3) preset loads onto Nothing X with its 0 dB filter left as a free slot.

### Rough

- On Equalizer APO, switched shelf slots land after the peaks, so the FT1's low shelves are filters 7 and 8.
- A device with fewer slots than the preset can't load it. Merging or dropping the weakest filters would be the fix.
