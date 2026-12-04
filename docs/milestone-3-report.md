# Milestone 3 report

Work in progress on the `milestone-3-presets` branch.

## Preset import

- **Import a preset** is in the EQ tab, under the filter table. Paste or upload an Equalizer APO, AutoEQ, Peace or squig.link preset, and it becomes the EQ with every filter pinned where the preset has it. Unpin a filter in the table and the solver moves it. "Unlock all and re-solve" starts over.
- eq-core's `place_preset` puts each filter in the free slot of the same type whose frequency range fits it best. When none is free and the app lets slots switch type (both Equalizer APO profiles), the closest free slot switches. Filters at 0 dB are dropped. Spare slots stay free and get settled.
- Values the device can't do (a 9 dB boost on Nothing X, say) are pinned at the nearest allowed value, with a warning per value.
- Errors: more filters than the device has, a shelf on a device without shelf slots, low and high pass filters, and GraphicEQ presets, which have no filters to load.
- eq-core's `evaluate` also scores GraphicEQ presets now, by interpolating their gains onto the grid. The CLI's `preset` jobs take either kind.

Checked in headless Chromium: oratory1990's FT1 preset loads onto Equalizer APO with its 4 shelves and exports the same filters back. An 8-filter Ear (3) preset loads onto Nothing X with its 0 dB filter left as a free slot.

### Rough

- On Equalizer APO, switched shelf slots land after the peaks, so the FT1's low shelves are filters 7 and 8.
- A device with fewer slots than the preset can't load it. Merging or dropping the weakest filters would be the fix.

## New layout

I looked at AutoEQ, squig.link and PEQdb before changing anything. AutoEQ keeps it to one search box and a few knobs, but its graph is a picture. squig.link has a big graph, band names under the axis and a "measured on" credit, but its toolbars are cryptic and the EQ hides in a tab. PEQdb works like an app with side tabs, but its icons have no labels.

So the app now has:

- A top bar with **Open a measurement**, the dev examples and the status line. Files can also be dropped anywhere on the page.
- The main graph on the left, always visible, with band names under the axis and a credit line from the measurement's source, measurer and rig.
- One lower view under it, picked with chips: Filters (drag), Position in band, Difference, Knockout and L and R.
- Side tabs on the right: Setup, EQ, Curves, Listen and Export. Setup holds what the old left panel had, split into Measurement, Compensation, Goal, Device and Options.
- On a phone (800 px and under) the graph sticks to the top with the views as chips, Response included, and the tabs move to a bar at the bottom.
- Planned features show as dashed boxes with a name, what it'll do and when, in the tab where they'll live. Nothing is a dead button.

Checked in headless Chromium at 1300 and 390 px wide: no sideways scroll, the filter graph doesn't move during a drag, an example switches to the EQ tab, and the export fills in.

### Rough

- The credit line says "Source and rig not set" for every file until the rig and source fields exist.
- L and R is a placeholder. Two files are still averaged.
- On a phone the sticky graph takes about 45% of the screen.

## Filters and device by hand

After the first pass the panel moved to the left, and the filter table sits under the graphs where it's always visible. The Import tab took over what was left of the EQ tab.

- **Device fields by hand.** Picking a device or app under Device now just fills in fields you can change: sample rate, max boost, preamp, cuts only, which types a filter can switch to, and the Hz, dB and Q limits for every filter. Each limit is a range with an optional step, or a list of values. "Custom, start blank" starts from scratch. Any change renames the profile to "(edited)", and "Save as JSON" downloads it.
- **Per-filter limits.** Each row in the filter table has a Limits button that opens that filter's type and ranges, plus "Use these limits for every filter".
- **Add, remove and reorder.** "Add a filter" copies the last filter's limits. The x on a row removes it. Dragging a row by its grip moves it, and pins and values move with it.
- eq-core has a new profile field, `keep_order`. By default the answer lists same-limit filters by frequency, which would undo a drag, so reordering turns it on. It shows in the device fields as "List filters by frequency".
- Edits keep the EQ on screen as the warm start, with pins following their filters. A reorder only settles. Other edits search again from there.

Checked in headless Chromium: add, remove, pin then drag filter 6 to the top (it lands as filter 1, still pinned, with the same values), and changing the dB limit for every filter. The Device menu and the filter count now line up at 32 px tall.

### Rough

- A drag-reorder doesn't scroll the table, so it only works within what's on screen.
- The table's type menu still goes through the Equalizer APO style switch, which caps a shelf's Q at 1. The Limits editor doesn't.
