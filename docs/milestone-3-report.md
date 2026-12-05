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

## Before there's a target

The graph and the filter table are always on screen now.

- The app opens with a new built-in profile, "Equalizer APO, 2 shelves and 10 peaks". Its filters start at 0 dB: a low shelf at 105 Hz and a high shelf at 10 kHz at Q 0.71, and peaks an octave apart from 31.5 Hz to 16 kHz at Q 1.41. Other devices get the same kind of layout, with peaks that share a range spread out and a band with its own range centered in it.
- Opening a measurement draws it without solving. eq-core's new `preview` takes the DF off a raw measurement and levels it to 0 dB from 200 Hz to 2 kHz.
- With no target, dragging, typing, scrolling for Q, switching types, editing the device and importing a preset all just move the filters. Pins set this way carry into the first solve once a target is loaded. Position in band, Difference and Knockout say they need a target.
- The left column has a Measurement panel (file, DF compensation, its planned tools) and a Target panel (kind of target, its curves, the fit options), each with a line matching its curve on the graph. Device, Import, Export and Listen are tabs under them. The Curves tab is gone, and the phone's fixed tab bar went with it.

## Theme and fonts

- Colors are Catppuccin Mocha by default and Latte in light mode, switched from the top bar. The choice is saved in the browser and set before the first paint. Every color is a CSS variable now, the SVG graphs included. Saved SVG and PNG files get the current values copied in.
- Fira Sans for text and Fira Code for numbers, self-hosted from Fontsource 5.3.0, so the page makes no font requests to Google.

Checked in headless Chromium: Logitech.txt draws with no target, a hand-dragged and pinned filter keeps its values through the first solve after FT1 loads as the match target, both themes at 1300 and 390 px with no sideways scroll, the theme survives a reload, and a saved SVG carries the Latte colors.

## Device limits are the app's limits

The Equalizer APO profiles used to hold the low shelf to 20 to 400 Hz, the high shelf to 1 to 16 kHz, and shelf Q to 0.4 to 1. Equalizer APO has none of those limits. They were fitting preferences sitting in the device profile. Now they're split:

- **Device profiles** say what the app allows. Equalizer APO's are open: 20 Hz to 20 kHz, +-30 dB and Q 0.05 to 20 on every filter, shelves included.
- **Fit limits** are new solve options for free filters only, shown under Target as Fit: peak Q 0.2 to 6, shelf Q 0.4 to 1, and a 1 kHz split that keeps a low shelf below it and a high shelf above it. Without the split, one fit put a low shelf cutting at 2.1 kHz and a high shelf cutting at 40 Hz. That's the same curve, but nonsense to read. Pinned filters follow only the device. Switching a slot to a shelf no longer caps its Q.

On the three fixtures the open limits fit the same as the old ones, with error SD within 0.04 dB.

## Profiles from AutoEQ

autoeq.app lists 28 EQ apps. The 21 that take filters are built in now, plus a generic 31-band graphic EQ and Apple Music. Profiles have a `notes` field saying where the limits came from, shown under the device menu, which now groups parametric and fixed-band EQs. Fixed bands are slots whose frequency and Q are one-value lists, and the solver handles them as they are.

I checked AutoEQ's numbers against the apps where I could find a source:

- **Confirmed:** Equalizer APO has no limits (its configuration reference). Poweramp is +-15 dB, and presets with Q over 10 get ignored even though the app takes 12, so the profile stops at 10 (Poweramp forum). Moondrop Free DSP gives at most +3 dB per filter (reviews). Qudelix-5K has 10 bands per channel (Qudelix). Spotify's 6 bands are 60, 150, 400, 1k, 2.4k and 15k Hz. AUNBandEQ gain is -96 to +24 dB (Apple's AVAudioUnitEQ docs).
- **Different from AutoEQ:** Apple Music's bands are 32 Hz to 16 kHz in octaves, per Apple's forums, where AutoEQ uses its generic 31.25 Hz layout. Moondrop's lowest frequency is 40 Hz per AutoEQ and 60 Hz per one review.
- **Not app limits:** AutoEQ fixes shelves at 105 Hz and 10 kHz at Q 0.7 and stops peaks at 10 kHz in most configs. Those are its own fitting choices, so the profiles leave them out.
- **Unconfirmed:** the gain and Q ranges for miniDSP, Neutron, Qudelix, USB Audio Player PRO and the Q of Spotify's bands. Their notes say so.

The convolution apps (JamesDSP, Viper4Android) and the GraphicEQ curve formats (Wavelet, Equalizer APO GraphicEq) aren't filter sets, so they aren't profiles. Wavelet export already exists.

## Easier for people new to EQ

- **What DF compensation is.** The Measurement panel's DF menu is now "Measured on (DF compensation)", with a note under each choice saying which rig it's for and a "What's DF compensation?" section that explains the 3 kHz ear bump and when to tick Already DF-compensated.
- **A rig for the target.** A raw target, or the other headphone in match mode, gets its own "Target made on" menu. eq-core's `SolveRequest` has a new `goal_compensation`, the DF taken off raw goal curves. Left empty it's the measurement's DF, so nothing changes for old jobs. So a raw target made on a 5128 can be used with a 711 measurement: each curve loses its own rig's DF and the two line up. A compensated target and bounds don't show the menu, since they have no ear in them. The CLI takes `--target-compensation` and `target_compensation` in job files.
- **Two more DF curves** from AutoEQ, GRAS KEMAR and ISO 11904-1, under AutoEQ's MIT license (copied next to them). The built-in IEM DF's note says it's for 711-style couplers. That's my reading of where the fixture came from, not something I could confirm.
- **Filter numbers.** A filter's number is filled while it's in use and an outline when it sits at 0 dB. I tried giving every filter its own color from an OKLCH sweep, but it was too much, so the numbers, handles and lines are back to one neutral color.
- **Knobs in the filter table.** To the left of each Hz, dB and Q value is a small knob, like in a DAW. Drag up or down to turn it, hold Shift for fine steps, use the arrow keys, or double-click the dB knob to reset to 0. A knob goes through the same path as dragging a handle on the graph, so with a goal the other filters refit as it turns and settle on release. Each arc is lavender on a see-through track, so it reads the same on a selected row. Hz runs on a log scale from 20 Hz to 20 kHz, dB from the top both ways over the slot's range (at most +-12 dB), and Q on a log scale from 0.1 to 10. Knobs stay inside the slot's limits and are dimmed and locked for fixed values, like a graphic EQ's frequencies. On a phone the knobs shrink, the type menu says PK, LS and HS, and the Limits button says "...", so a 12-filter Equalizer APO row fits at 390 px.

Checked in headless Chromium: matching the Logitech to the FT1 with the FT1 marked as measured on the IEM DF changes the EQ, and switching back to the same rig gives the original filters. Both themes look right, and there's no sideways scroll at 390 px.

I also tried forcing every filter into use by changing the gain cost. On the 31-band graphic EQ a quadratic cost used 30 or 31 bands instead of 18 to 20 and fit slightly better. On parametric EQs it either made +27 dB filters fighting -22 dB ones (no cost) or added filters under 1 dB that didn't help. The cost stays as it is.

## Filter graph range

The filter graph used the device's largest gain limit plus 2 dB as its range. With Equalizer APO's +-30 dB that squashed everything, and stacked filters could still sum past one filter's limit and leave the graph. Now the range fits every filter curve, the combined EQ and the handles, with 1.5 dB to spare and never less than +-6 dB. It eases to each new range over 300 ms. My first try rounded it to 3 dB steps, and that jumped around during solves. While a handle is being dragged the range holds still, so the scale doesn't move under the pointer, and it refits on release.

## Hover box and the original target

- The hover box on the graphs was a fixed 122 px, so "Original bounds center: -5.6" ran past its edge. It's now measured from its text, at least 100 px, and flips to the left of the cursor when it would run off the right side.
- The main graph's range also covers the after curve now, so a big EQ change can't push it off the graph.

## Axis numbers inside the graphs

Every graph's axis numbers now sit inside the plot, which gives the curves the full width. Level numbers sit just above their grid line at the left edge, and the top one carries the unit (dB or z). Frequency numbers sit just right of their grid line along the bottom, with 20k tucked left of the right edge. Numbers that would hit the top, the bottom row or a neighbor are left out, so a phone shows 10k but not 20k. The plot has a thin frame now, since its edge isn't marked by the numbers anymore.

## One graph

The filters moved onto the main graph, the way most EQ apps do it, and the separate Filters view is gone. The main graph is 420 px tall now and shows the measurement, the goal and its band, the after curve, the combined EQ in green, each filter's own curve as a thin line, and the numbered handles to drag. Everything shares one dB axis. With a goal loaded, the response curves are shifted so the goal averages 0 dB from 200 Hz to 2 kHz, the same span the no-target preview is leveled over, which puts them around the line the EQ sits on. So the hover readout for those curves is relative to the goal's level, not the file's absolute numbers. The range fits all of it and eases between fits, and it holds still while a handle is dragged. The lower view starts on Position in band.

Before and EQ start hidden on the main graph, so it opens on the goal, its band and the after curve. Their legend keys turn them on. Without a target the measurement has its own key and still shows. Each filter is drawn as just its top: the part of its curve that's at least 30% of its peak, fading out toward that cutoff. A shelf's top runs to the edge of the graph, since that's where it's biggest. Filters under 0.1 dB get no line.

## Pins only

Tweaks are gone. A tweak was a lock that also moved the goal by its own curve, so the other filters left its effect alone, and dragging made them. Now a filter is pinned or it isn't. Dragging a handle, turning a knob, typing a value or scrolling for Q pins the filter there once a goal is loaded, and the others refit around it. Without a goal those edits just move the filter, and the Pin button pins it for the first solve. eq-core's `Lock` lost its `kind` field, and old JSON that still has one is read fine. The "with tweaks" and "Original target" curves went with it.

## Curves and the EQ panel

The Measurement and Target panels are gone. The app now works like peqDB: you add curves to the graph, and each one has its own settings. Comparing headphones no longer needs an EQ at all.

- **Curves panel.** Add a curve, Add a target and Add bounds put files on the graph, as many as you like. Two files for one curve get averaged as left and right. Dropping files on the page or using Add a curve in the top bar does the same. Each row has a color swatch that hides or shows the curve, its name, Settings and a remove button. The legend under the graph hides and shows curves too.
- **Per-curve settings.** Name, drawn as a response (solid) or a target (dashed), DF compensation with the explainer, smoothing (1/3 to 1/24 octave, drawing only), and Line up at 0 dB, which shifts the curve so it averages 0 dB from 200 Hz to 2 kHz. The rig guesser, curve math and the other planned tools sit in a closed Planned tools section, so they're there but out of the way.
- **Bounds** are one item made of an upper and a lower curve. They're drawn as a shaded band in their color with a dashed center, and they share one DF and one shift, so the pair stays lined up.
- **EQ panel.** Off by default. Turning it on picks a measurement and a goal from the curves, filling in the likeliest ones. A target or bounds goal fits to it, and a response goal means match that headphone. Bounds get a choice between pulling toward the middle and keeping the shape. The fit options moved into a closed Fit options section. Each curve's own DF goes to the solver, so the old Already DF-compensated box and the separate target rig menu are gone: a curve with a DF is raw and loses it, and one without is taken as compensated. That's the same thing `goal_compensation` did, with fewer ways to set it.
- **EQ results as curves.** Add the result as a curve copies the measurement with the EQ on it into the list, and Add the EQ as a curve copies the EQ itself, left unshifted so it stays around 0 dB. They stay put when the EQ changes, so you can compare a few tries.
- **What shows when.** With the EQ off the page is just the curves panel and the graph. With it on, the After EQ line, the filter tops and handles, the lower views, the filter table and the Device, Import, Export and Listen tabs come back.

Every curve is resampled onto one 480-point log grid for drawing, with its DF taken off and smoothing applied there (`lib/curveMath.ts`). The EQ's measurement is shifted to where the solver put it against the goal, so the After EQ line starts from it. The other curves line up on their own level. Curve colors are 8 Catppuccin colors with blue left out for After EQ, and targets start on the old gray.

Checked in headless Chromium: two files compared with the EQ off, DF and smoothing changed in settings, the EQ turned on with the FT1 picked as a match goal, the bounds example solved with both results added as curves, a curve hidden from the legend, and the EQ turned back off. No console errors and no sideways scroll at 390 px.

## Search

The top bar has one big search box now, with Upload built into its right end. Most people will find curves there, and Upload, the Curves panel buttons and dropping files cover everyone with their own. Press / anywhere to jump to it.

- It searches measurements, targets, bounds and DF curves together. The filter buttons narrow it to one kind, and an empty search lists everything with headphones first.
- Words match the start of any word in the name, keywords, source, measurer, kind or rig. Run-together text also matches, so "ear3" finds Nothing Ear (3).
- Arrow keys move through the results, Enter adds one, Escape closes the list. It stays open after adding, so you can add a few in a row, and anything already on the graph says so.
- A result arrives with its DF already picked from its rig, its name, and its source and measurer in the credit line under the graph. A DF curve from the search is added as a plain curve to look at.

The entries come from three places (`lib/catalog.ts`):

- `web/public/catalog/index.json`, the static database. It's empty. The spec says third-party measurements only go in with permission from each measurer, and with credit on each one, so I didn't fill it from squig.link or AutoEQ. Each entry is a name, a kind, the rig, the DF a raw curve loses, the source and measurer, and the paths of its files. The compressed per-brand format from the spec can replace the plain files once there's enough data for size to matter.
- The four built-in DF curves.
- In dev only, the fixtures' measurements and the traced bounds, so the bounds still never reach a build.

Until the database has measurements, the results end with a note that it isn't filled in yet and that you can upload your own.

Checked in headless Chromium: / focuses the search, "ear3", "5128" and "bounds over" find what they should, Enter adds the top result, the Logitech arrives with the 5128 DF picked and credited, the DF filter and Escape work, and the EQ picks the searched curves. No console errors and no sideways scroll at 390 px.

## The whole window

The page was capped at 1500 px wide and the main graph was a fixed 420 px tall, so on a big screen most of it was empty. Now:

- The page uses the full width. The side column is 300 to 360 px and the graph column takes the rest.
- The main graph fills the window under the top bar, at least 420 px tall, and follows the window when it's resized. A graph without a set height measures its container and sizes the plot to whatever the title, credit and legend leave.
- Save SVG and Save PNG moved up into the graph's title row.
- The lower views and the filter table sit below the graph, so the graph gets the whole first screen and you scroll for the rest.
- The side column sticks to the top with its own scroll, so the curve and EQ panels stay in reach while you scroll down to the filters.
- Phones keep the old layout, with the 230 px graph stuck to the top.

Checked in headless Chromium: at 2000 by 1630 the plot is 1588 by 1439 px with the legend still on screen, at 1300 by 820 it's 888 by 629, making the window 180 px taller grows it by 180, and the side column stays put when scrolling. No console errors and no sideways scroll, phone included.

## Filters under the graph

Turning on the EQ now puts the filters in a dark panel right under the graph, and the graph shrinks to make room, so both fit on the first screen without scrolling.

- The panel's top row has the device or app menu, the filter count, and the Has a preamp, Cuts only and List by frequency boxes. They moved out of the Device tab, which keeps the rarer settings: sample rate, max boost, filter types, limits for every filter, and profile upload and save.
- The panel takes up to 42% of the first screen. With more filters than fit, the table scrolls inside the panel. The graph keeps at least 300 px.
- The lower views (Position in band and the rest) sit below, a scroll away.
- On a phone the panel goes below the graph as before.

Checked in headless Chromium with the 10-filter Logitech example. At 2000 by 1630 the plot is 993 px tall and all 10 filters show. At 1300 by 820 the plot is 318 px and the panel shows 7 filters with the rest scrolling. At 1300 by 700 it's 252 and 252. Switching to Equalizer APO from the panel gives 12 rows, and Cuts only leaves no boosts. No console errors and no sideways scroll.

## Fewer views, device settings in the EQ panel

- The views under the graph are gone: Position in band, Difference, Knockout and the L and R placeholder. Each filter's knockout is still a column in the filter table. Graph lost the `guides` and `yUnit` props only they used, and `plot.ts` lost `niceDomain`.
- The Device tab is gone too. Its settings (sample rate, max boost, filter types, limits for every filter, profile upload and save) are behind a Device settings button in the filters panel under the graph. They sit side by side in the wide panel and wrap when it's narrow. The side column's tabs are now Import, Export and Listen.
- With nothing below the graph, the desktop page fits the window exactly and never scrolls. The side column is capped under the top bar, and the empty second grid row (and its 16 px gap) is phone only.

Checked in headless Chromium at 2000 by 1630, 1300 by 820 and 390 px wide: the page height equals the window on desktop, Max boost set from the panel re-solves the EQ, and there are no console errors and no sideways scroll.

## Volume modes

Cuts only and the zero-mean box are replaced by a Volume menu in the filters panel with two modes. What each does depends on Has a preamp, and a line under the menu says which case you're in.

- **Avoid clipping.** Without a preamp the filters only cut. With one, the preamp takes the EQ's highest point down to 0 dB.
- **Keep the volume the same.** With a preamp the filters fit freely and the preamp makes up whatever they add or take away. Without one, the filters are fitted so the EQ averages 0 dB.

The panel shows the preamp value when there is one, and the volume change after EQ always. Volume is the EQ's ERB-weighted average plus the preamp, so it weights frequencies the way hearing spreads them. It's in the graph's stats line too, and the exported preset carries the preamp.

In eq-core, `SolveOptions.zero_mean` became `volume`, with `free`, `avoid_clipping` and `keep_volume`. Free is the old behavior and stays the default for the CLI and job files, so the regression fixtures don't move. The web app always sends one of the other two and starts on Avoid clipping. The CLI's `--zero-mean` is now `--volume keep-volume`. The report has a new `volume_change_db`. `cuts_only` stays on profiles as a device limit, but no built-in profile sets it and the app no longer shows it.

On the Logitech bounds with a shelves-and-peaks profile:

| Mode | Preamp | EQ peak | Preamp | Volume change |
| --- | --- | --- | --- | --- |
| Avoid clipping | no | -0.4 dB | 0 | -3.7 dB |
| Avoid clipping | yes | +4.1 dB | -4.1 dB | -3.2 dB |
| Keep volume | no | +3.3 dB | 0 | 0.0 dB |
| Keep volume | yes | +4.1 dB | -0.85 dB | 0.0 dB |

At first Avoid clipping with a preamp still mostly cut, because a preamp also turned on a small cost for every dB of boost. The preamp landed near 0 and the mode barely differed from cuts only. That cost now only applies in the free mode, since the other two set the preamp from the result. Four new regression tests check each case, and all the Rust tests pass. In the browser the four cases match, with no console errors and no sideways scroll.

## Floating panels

A curve's Settings, a filter's Limits and Device settings used to open inline and push everything below them down. They now open a panel that floats next to the button, so nothing on the page moves. Escape, a click outside, the button again or the panel's own x closes it, and opening one closes any other. A panel opens under its button, or over it when there's more room there. It stays inside the window and scrolls inside itself when it's taller than the room. A curve added from a file still opens its settings right away.

It's one component, `FloatingPanel.svelte`, built on the browser's popover API. That gives the top layer, Escape and click-outside for free. JavaScript only does the placement, and redoes it when the window resizes, the page scrolls or the panel's contents change size. My first version measured the panel itself to decide between above and below. The panel's body scrolls inside it, so that height was already squeezed, and a Limits panel near the bottom opened below and got cut off. It now measures the body's full content. SlotLimits' `slot` prop became `limits`, since Svelte reads a `slot` attribute inside another component as its old slot syntax.

Checked in headless Chromium: the graph, filters panel and curve list don't move when a panel opens. A curve's panel stays open while its smoothing changes. A Limits panel near the bottom flips above its button and stays inside the window. Escape, clicking outside and clicking Settings again each close it. A phone gets a 374 px panel with no sideways scroll. No console errors.


## One EQ panel, plain curves and a flat reference

The EQ toggle and the left EQ panel are gone. The panel under the graph is the EQ now and is always there. Its top row has two menus, Measurement and Target, then Fit options (a floating panel), Add result, Add EQ and Device settings. Bounds picked as the target add the middle or keep-shape menu. The device row sits under that, then the filters.

There's no response or target kind anymore. Every curve is just a curve, and both menus list all of them, with the one picked in the other menu grayed out. Only bounds can't be a measurement. The curve picked as the target is the only dashed line, on the graph and in the curve list. A curve target is fitted in match mode, which smooths it like the measurement. A target file is already smooth, so that barely changes it. The "measurement" and "goal" tags, the Drawn as setting and the Add a target button went with this.

The app starts on a blank Custom device with 0 filters, so nothing solves until you add some or pick a device. The core turns down a profile with no slots, so the web app treats 0 filters as one more thing missing and doesn't send it. The filter count, the remove button and a blank Custom device all go down to 0.

Each curve row now has two icon buttons. A cog opens its settings. A flat line makes that curve the reference. The reference is drawn at 0 dB and every other curve, band and the After EQ line is drawn as its difference from it. That's handy for comparing two headphones, or for seeing the result relative to the target. The EQ line, the filter lines and the handles don't move, since they're already changes. Turning it on, off or onto another curve eases over 300 ms with the same easing as the range. Gaps where the reference curve has no data take the nearest value it does have.

Checked in headless Chromium at 1500 by 950: the page opens on 0 filters with the hint in the table. Two curves added show up in both menus. Picking Logitech and FT1 dashes only FT1, and setting 6 filters solves it. Pressing FT1's flat button slides its line to one height across the graph, with a frame in between. Removing FT1 clears the target and the dash. Both dev examples load with the right picks and solve. No console errors and no sideways scroll at 390 px.

## Smoother lines

Lines looked jagged in places. Most of it was the source files themselves. A measurement has a data point every 1/24 or 1/48 octave, and resampling drew straight lines between them, so each point was a small corner. Now curves are resampled with a monotone cubic (Fritsch and Carlson), which bends through every point without overshooting, and the graph draws its paths with d3's monotone curve. New curves also start with 1/24 octave smoothing, and smoothing runs a moving average twice for a triangle window instead of a box. Smoothing None and a new 1/48 are in each curve's settings.

## The solver picks filter types

On a device that lets any filter be any type, the solver now picks each filter's type itself. The Filters box is now Most filters, and a Filter types menu next to it sets the mix:

- **Any mix.** As many shelves of either kind as help.
- **Peaks, up to 1 shelf each.**
- **Peaks only.**
- **Custom.** Three boxes for the most peaks, low shelves and high shelves. Empty means no limit.

The solver uses as few filters as it needs, so unused ones drop out of the list after a solve and a line says "7 of up to 10 filters in use". The export leaves them out too. A graphic EQ's fixed bands always stay. Add a filter now puts a peak at 0 dB in the widest gap between the filters in use and pins it there, so you drag it where you want it. It takes an unused slot if there is one and only raises Most filters when there isn't. Removing a filter also removes the unused ones, so the list loses exactly that filter and the solver doesn't just refill it. Changing a filter's type in the table pins it with that type.

In eq-core, `SolveOptions` has a new `free_types` with a most-of-each limit per type. Without it every slot keeps its profile type, so the regression fixtures and the CLI don't change. With it, the matching pursuit is where types get chosen. Its dictionary holds every type's shapes for every free slot, inside the fit limits for that type, so a low shelf is only offered below the 1 kHz split. A pick also sets the slot's type, as long as that type has room. Slots the pursuit doesn't use are parked at 0 dB, then given whatever type still has room so the fit can still use them. A slot no type has room for stays parked. The fit, basin hopping and polish keep the types the winning pursuit chose, and each candidate carries its types along with its parameters. A lock has an optional `type` now, and a pinned filter keeps its type. The answer is sorted by frequency across types, and the problem is reordered along with the filters so each keeps its type. The wasm `profile_with_slot_type` is gone, since a type change is a pin now.

Two new regression tests solve the Logitech bounds and the FT1 match on plain Equalizer APO with 10 filters under each preset mix:

| Goal | Mix | Cost | Peaks | Low shelves | High shelves |
| --- | --- | --- | --- | --- | --- |
| Bounds | Any mix | 0.00395 | 3 | 2 | 1 |
| Bounds | 1 shelf each | 0.00392 | 5 | 1 | 0 |
| Bounds | Peaks only | 0.00410 | 5 | 0 | 0 |
| FT1 | Any mix | 0.01424 | 7 | 2 | 1 |
| FT1 | 1 shelf each | 0.01456 | 8 | 1 | 1 |
| FT1 | Peaks only | 0.01477 | 10 | 0 | 0 |

Every mix stays inside its limits. The bounds need 5 or 6 filters, so the rest are left out. The bounds with 1 shelf each cost the same as the fixed 2-shelf Equalizer APO profile. Any mix comes out a hair worse there, because the pursuit picks greedily and basin hopping never changes a type. Letting basin hopping try other types is the obvious next step. All the Rust tests pass.

Checked in headless Chromium on a blank Custom device fitting Logitech to the FT1. Any mix used 2 low shelves and a high shelf. Peaks only listed 9 of 10. Custom with no low shelves and 3 high shelves stayed inside both. Add a filter added a pinned peak, and switching a row's type pinned it. Removing a row took Most filters from 11 to 10. Logitech G Hub has fixed types, so it shows no Filter types menu, and its bounds solve lists 7 of 10. No console errors.

## Setting changes no longer rebuild the EQ

Changing a setting that re-solves, like Volume, a fit option or the filter types, made everything jump for a moment. Each change threw the EQ away and solved from nothing, showing every step. On a Logitech to FT1 fit with 12 filters, the table went from 11 rows to 9, then 12, then back to 11. The filters came back in solver order, so rows and handles shuffled, and the gains reset. About 150 ms later it landed on the same answer, with identical gains. A shorter window also resized the graph as the row count changed. Pins were cleared on every such change too.

Now an EQ already solved for the same device carries over. Its pins stay, the new solve starts from it, and only the answer is shown, so the screen changes once. The carried EQ gets a fresh report under the new settings right away. That keeps the stats and the measurement's placement in step with the request. The status line says Solving... meanwhile. Edits to the device, like Most filters or Has a preamp, carry their remapped EQ the same way. A first solve and the settle after a drag still show every step.

Carrying the EQ over turned up a core bug. A warm start kept its filters' types even past the limits, so switching to Peaks only kept the old low shelves. Their fit was good enough to win. A warm start now keeps types biggest filter first while each type has room, and parks the rest. A new regression test warm-starts a peaks-only solve from an any-mix answer and checks that no shelves come back.

Checked in headless Chromium by sampling every frame through a Volume change. The rows and gains hold still until the one swap at the end. The filter mix, flat reference and example tests all pass with no console errors, and so do all the Rust tests.

## One Parameters panel, one Stats panel

Settings were spread over the device row, Device settings and Fit options, with some in two places. A preset also hid settings it didn't fill in, like the filter types on Logitech G Hub. Now the EQ panel's row is Measurement, Target, Preset, Volume, then four buttons: Parameters, Stats, Add result and Add EQ. Parameters and Stats open floating panels.

**Parameters** holds everything a preset fills in, and all of it shows for every preset:

- Most filters, and the most peaks, low shelves and high shelves. Empty is no limit. The filter types menu is gone, so these four boxes are always there.
- Sample rate and Has a preamp.
- Every filter's Hz, dB and Q range, with min, max and step. When a preset gives its filters different ranges, like Nothing X's bands, these show the span of them all and a note says a change sets every filter. A filter's Limits button still sets just that one.
- The fit settings: fit up to, where shelves split, the Q ranges the solver gives peaks and shelves, and the seed.
- Upload and save a preset JSON.

**Stats** shows the volume change, the preamp when there is one, the EQ's highest point and average, filters in use, the share outside the bounds or tolerance before and after, the error SD before and after, and the solve time. The volume mode's one-line explanation sits under them. The graph's stats line keeps only the before and after fit.

A preset now pre-fills values and never hides one. Picking a preset lets every filter be any type, since the solver picks types and the table can switch one. The preset's own layout fills in the shelf limits instead. Logitech G Hub and Nothing X start at 0 of each shelf, a 2-shelf layout starts at 1 of each, and an open app like Equalizer APO starts with no limits. Peaks are never limited by a preset, so raising Most filters adds peaks. Equalizer APO and Peace take as many filters as you like, so both now start at 20. Peace was 1 shelf, 8 peaks and 1 shelf, which was only AutoEQ's layout, so it's now 20 filters like Equalizer APO.

Removed: the filter types menu, max boost, the "types a filter can switch to" checkboxes, the "limits for every filter" section in Device settings, the type menu in a filter's Limits panel, and List by frequency. Filters are always listed by frequency, and dragging a row still keeps the order you give it.

Checked in headless Chromium. On the Logitech bounds example, Parameters shows 10 filters with no shelves, 48 kHz, no preamp, -6 to +6 dB and Q 0.2 to 6. Allowing 1 low shelf there re-solves with one, and the panel stays open. Equalizer APO shows 20 filters and no type limits. Nothing X shows its span note. Stats lists its rows. No sideways scroll at 1500 or 390 px and no console errors. All the Rust tests pass.
