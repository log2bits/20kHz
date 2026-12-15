# App structure and design language

This is the plan for how every 20kHz feature, built or planned, fits into one app. It came out of a long design talk in December 2026. Check new features against it before building them. If a feature doesn't fit, change this doc on purpose first, so the app doesn't drift into a pile of separate tools.

How screens are built and checked is in `docs/ui-system.md` and `.claude/skills/ui/SKILL.md`.

## The goal

Clean and easy for someone who has never used an EQ, the way Apple makes things. But unlike Apple, nothing is locked away. Every setting the app uses can be seen and changed by someone who wants to. The website and the desktop app share one UI. Features that need the desktop app still show up on the website, with a clear line saying they run in the app.

## Every feature, planned or built

**Built**
- A measurement database of headphones and in-ears, with search, brands, spreads and sound percentiles. The rows show names only. Resting on a brand or product opens a small card beside the panel with its sound percentile and how it sounds: a tiny graph against the middle of the preference bounds, a label reviewers would use like "Warm neutral", and a plain line like "A bit more bass than most people like." Hovering a band of the graph names it with its dB. A brand's card puts its percentile first, with a tiny spread of how its products rank, then how it sounds. An open product lists its measurements under "Measured by". Resting on one opens the same kind of card with its site, rig, channels and DF. A check by a measurement means its site states the rig, and a fingerprint means its shape picked the DF.
- The rig fingerprint, which reads a raw curve's shape and gives the chance it's each kind and DF. A curve's settings and the popup that opens when a file is added ask three things: Product (in-ear, headphone or speaker), Curve (raw or compensated) and DF. Hovering any answer gives the fingerprint's chance for it. One line under them says how sure it is of the answers picked, like "From its fingerprint, 98% sure", or what it picks instead, in amber when it's under 80%. A file added in the in-ear or headphone workspace goes to the one its fingerprint picks. It guesses the DF, not the rig, since rigs that share a DF look the same. So the DF menu lists the rigs each DF is for, and its last entry, Find your rig, searches rigs by any name and picks the DF that rig takes. Changing Product moves the curve to that workspace, Speaker going to Speakers, which is how a wrong kind in the database gets fixed. A database curve's kind is known, so only its DF gets a mark, and one whose site states its rig gets none. A database measurement's card lists the fingerprint's rows of 1% or more, one line each, when the site doesn't state a rig, and says whether it agrees when the site does.
- Comparing curves on one graph, with DF compensation, conversion to read like a B&K 5128, smoothing, leveling, target adjustments, expressions and a flat reference.
- Preference bounds and scores (sound percentile, bass, mids and treble against the bounds middle).
- Ear-shift smoothing (defined below).
- Auto EQ: fitting filters to a target within the limits of real EQ software, with device profiles. It runs once when you press Auto EQ, and then the filters are moved by hand.
- Preset import and export for Equalizer APO, Peace, Wavelet, AutoEQ, squig.link and others.
- A node view of the whole project. Its top level is the audio path, with EQ and Library as groups that open.
- A player in the browser: full music tracks, starting on September, and your own files, through the EQ in real time. The tracks aren't in the repo. Name each FLAC by its id in `web/src/lib/audio/tracks.ts`, put them in `tools/music/source`, run `tools/music/build.py` to make an AAC file, a lossless FLAC and a cover for each, and `MUSIC_REMOTE=r2:20khz-db/music scripts/publish-music.sh` to put them live at db.20khz.app/music/. They stream, and the next one plays when one ends. Level matching and output picking where the browser allows it.
- Presets as the saved unit of EQ, with many per headphone. Keys 1 to 9 play one, 0 turns the EQ off and Tab goes back.
- Blind ranking: you switch on the presets to compare, No EQ among them. They play as X and Y, level matched, and pairwise picks rank them. It floats beside its button, can be dragged anywhere, and plays through the Player. While it plays, no preset is picked, the EQ graph has no bounds, curves or filters, the live spectrum shows the sound before the EQ, and the presets, the graph and its floating buttons are blurred. It all comes back when it ends.
- The EQ screen built around presets, with Auto EQ as one button that fits the filters once.
- A live spectrum (realtime FFT) of what's playing, drawn under the graph's lines.
- Speakers mode with room targets (flat, tilted and warm).
- Audio templates in Nodes, including the Media and Games setup. In the browser only the player's path makes sound.
- Undo and redo (Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y) for the EQ and the curves on the graph. A step is kept once a change settles, so a drag or a solve is one step. Switching modes starts it over.
- On the EQ graph, a click on an empty spot adds a filter there, and Delete removes the picked one.
- Each workspace is self-contained: no button jumps to another one. The Library is where curves come in, and a workspace's own pickers read from it.
- No right-click menus. Everything is a visible button, row or popup, since most people don't look for custom right-click menus on a website. The browser's own menu shows as usual. Some may come back later as shortcuts, but only for things that are also visible.
- A flat target, which lies at 0 dB with the DF off, so it's the 5128's DF when the graph draws as measured.
- A performance panel on Ctrl+Shift+D: frame times, long frames, memory, storage, network, audio latency, the last solve and the device. Chrome reports the most. It only measures while open.

**Planned**
- Speakers: importing calibrated mic measurements (REW and similar). Speakers mode shows only speaker curves: your mic measurements, room targets and files added there. Speaker is a device kind of its own in the core, next to over-ear and in-ear, so scraped speaker data can come in later.
- A mix node that really mixes. In the browser it passes sound through.
- The desktop app (Windows and macOS) with the same UI, adding:
  - As many virtual audio devices as you want, wired however you want.
  - HRTF spatial audio, so stereo sounds like speakers in front of you.
  - Mixing, realtime EQ on the system output, and picking output devices.
  - The setup that must be trivial: a Media virtual device with the speakers HRTF and a Games virtual device without it (games do their own), mixed, then EQ'd, then sent to an output device.
- Share links, offline use, ABX, the image digitizer and the rest of `APP_SPEC.md`.

## Three ideas

Everything in the app is one of three things.

- **Curves.** Anything shaped like a frequency response: measurements, targets, bounds, a preset's EQ, the live spectrum, a sweep result, a speaker measurement.
- **Presets.** A saved EQ: its filters, its name, what it's for (a headphone, a target or Manual, and an EQ software) and, if Auto EQ made it, the recipe that made it.
- **My gear.** Headphones, in-ears and speakers you have. Each has a name, a kind and a curve (a database product, a saved file, or none yet). Gear and its presets are kept in this browser's IndexedDB, so they're there next visit. Nothing else is saved but the theme.
- **Nodes.** How curves and presets are wired to sound. The whole project is one node graph.

Library is where you work with curves. EQ is where you work with presets. Nodes is how they're wired.

## The rail, the sidebar and the graph

The rail is a 56 px strip of icons on the black page down the left edge. Hovering it slides the labels out over the page, so the page never moves. Each icon is a workflow.

```
+------+
| ~    |   the mark
| Lib  |   Library: browse the database and compare curves, yours or its
| EQ   |   EQ: presets, filters, Auto EQ, A/B, and the player
| Mic  |   Measure: sweeps, test signals, RTA, sound level
| Dig  |   Digitize: a screenshot of a graph into a curve
| ---- |
| Node |   Nodes: the whole project, routing included
|      |
| Upd  |   Updates: when the database was updated and what came in
| sun  |   theme
+------+
```

Beside it, each workflow has a sidebar: a rounded card that floats 8 px in from the page's edges. The graph fills everything else, out to the window's top, right and bottom edges, with no frame or header bar around it. What used to sit in the frame's header floats over the graph's top right as separate buttons: what the graph draws against, and a download button. EQ, Measure and Digitize work on one kind of device, so they also have a Kind button (Headphones, In-ear or Speakers) before the gear. Nodes and Updates have no graph, so they have no floating buttons.

The app has one mode, a button floating at the graph's top right on every screen, the Library and EQ alike. It picks what curves are drawn against, which kinds show, and the kind in use. It replaced the In-ear, Headphones and Speakers buttons:

- **Preference:** every headphone and in-ear, DF off, each against the middle of its own kind's preference bounds, so they sit side by side around 0 dB. One band shows, around 0, as wide as the headphone and in-ear bounds are on average. Here the EQ can aim a headphone at an in-ear or the other way around: a target of the other kind is moved by the gap between the two kinds' preference middles, so it's aimed at as it sits against its own middle. The Sound like search finds both kinds, and EQ's picker takes either kind too, so it asks "Which product?". Picking one of the other kind makes it the kind in use and keeps the target. EQ's graph shows the same average band as the Library, called Average preference bounds. Switching kind in Preference, from EQ or the Library, keeps the EQ's target, and its headphone too when it's of the new kind.
- **Headphone:** only headphones, DF off, against flat.
- **IEM:** only in-ears, DF off, against flat.
- **Raw:** everything as its rig measured it, speakers too. Speakers only have Raw: an upload or gear read as a speaker moves here.

Ear-shift smoothing is a switch at the foot of the mode's menu. Leaving Preference lets go of an EQ target of the other kind.

In Preference and Raw the search and the brand list cover every kind. Headphone and IEM list only its own kind's products and brands, each brand counting only those. Pointing at or adding a product of another kind makes it the kind in use.

A brand's card and + follow the mode. In Preference a brand is every product it makes: its card says "Sounds better than 97% of other brands", ranked among every brand by its products of every kind, each against its own kind's preference middle, and + adds that average, drawn against the middle like the rest. In Headphone, IEM or Raw it's one kind's products, and the card says "of headphone brands" or "of in-ear brands". The mode and the kind in use follow each other, so picking an in-ear to EQ while in Headphone moves to IEM, and a speaker moves to Raw.

There's no separate Routing screen. Routing is Nodes at the top level. The full player is only in EQ, and the Player node in Nodes has play and pause.

## One node graph, with groups

**Hidden for now.** Nodes is out of the rail until it's reworked. Its code is still in `web/src/app/nodes` and `web/src/lib/audioGraph.svelte.ts`, but nothing mounts it, and the player plays the picked EQ directly. The rest of this section is the plan for the rework.

There is exactly one node graph, on one canvas, with one look and one way to wire nodes. Depth keeps it simple, like node groups in Blender.

- **The top level is the audio path.** Inputs (virtual devices, apps, mics, the player), effects (speakers in front, EQ, gain), mixes and outputs. Someone who only wants routing sees this and nothing else, even with ten virtual devices.
- **An EQ is a group node.** From the outside it's one node with audio in and audio out, pointing at a preset. Opening it shows the curve work inside, on the same canvas with the same kinds of node: the measurement, DF off, the target, Auto EQ and the filters. A breadcrumb ("Project / HD 600 EQ") goes back up.
- A hand-made EQ group just holds a Filters node. Auto EQ adds its nodes inside the group.
- Library's comparison is a group too, whose output is the Library graph. It sits at the top level unwired, since it makes no sound.
- Built-in effects like "Speakers in front" can be groups, so an advanced user can open the HRTF and change the ears or the speaker angle.
- Groups are self-contained, so they can be saved, reused and shared like components.
- The palette leads with what fits where you are (audio nodes at the top level, curve nodes inside an EQ group). Search reaches everything from anywhere.

**The simple screens build and edit nodes.** Picking a headphone and pressing Auto EQ builds an EQ group. Adding curves in Library fills in the comparison group. A first-run template in the desktop app ("Everything through EQ", "Media and games", "Speakers") builds the top level. Most people never open the canvas. Library and EQ each have "Show in Nodes", which opens their own group.

**The one rule:** every simple screen edits real nodes. If a setting exists only in a simple screen and not in the graph, or only in the graph and not where a simple screen would show it, that's a design bug.

```
Project
+---------+    +------------------+
| Media   |--->| Speakers in front|--+
| virtual |    | HRTF             |  |    +--------------+    +-------------+
+---------+    +------------------+  +--->| HD 600 EQ  > |--->| Output      |
+---------+                          |    | group, A     |    | Focusrite   |
| Games   |--------------------------+    +--------------+    +-------------+
| virtual |
+---------+

Project / HD 600 EQ
+---------+    +--------+
| HD 600  |--->| DF off |--+    +---------+    +--------------+
+---------+    +--------+  +--->| Auto EQ |--->| Group output |
+-------------------+      |    +---------+    | filters      |
| Preference middle |------+                   +--------------+
+-------------------+
```

## Presets

- A preset is a saved EQ. Presets live in a list like curves do. They can be searched, imported, exported and shared. Importing an APO or AutoEQ file makes a preset.
- An EQ node points at a preset and plays whatever it says.
- Edits save straight into the preset, with undo, the way Apple Notes saves. There's no Save button to forget. "Duplicate" makes a variant to compare against.
- If the same preset feeds two outputs, editing it changes both. To split them, duplicate it.
- Auto EQ makes a new preset each time, so a hand-tuned preset is never overwritten.
- A preset made by Auto EQ keeps its recipe: the measurement, target, DF, device limits and solver settings. That's what shows inside the preset's group in Nodes.
- A preset belongs to a piece of your gear, or it's loose. Gear's presets are saved with it and listed when it's picked. Loose ones aren't saved, and they're listed for whatever headphone EQ has open, with none picked too, so switching between headphones that aren't your gear keeps the preset you're on, target and all. "Add to my gear" takes the loose preset you're on with the headphone, and the others stay loose.
- Each preset keeps its own target and software, so one headphone can have a Harman preset for Wavelet and a Manual bass boost for APO. Picking a target turns Auto EQ on for it, and Manual means no target with the filters moved by hand. There's no separate Auto EQ switch.
- A gear preset keeps its target by catalog id, or whole for a target from a file, so it comes back next visit. Presets of a headphone that isn't your gear last until the page reloads.

## A/B and blind compare

- A/B is choosing between presets, not a separate concept.
- The EQ screen's preset list is numbered. 1 to 9 play a preset, 0 is the EQ off, Tab jumps back to the last one heard. That's quick A/B between any two of any number.
- Every switch is level matched by K-weighted loudness over 20 Hz to 20 kHz, the way LUFS meters weigh it (ITU-R BS.1770), and crossfaded over about 10 ms, so there's no gap and the louder one doesn't win by default.
- The graph draws the playing preset bold and the others faint, each in its color.
- **Blind ranking** plays two unnamed presets at a time, X and Y, like an eye exam, and you keep the one you like. It sorts as it goes, so five presets take about 7 picks. It ends with a ranking. ABX comes later in the same place.

## The player

The player is a dock at the bottom of the left panel in Library and EQ. It shows the cover, name, a scrubber, the time, previous, play and next, and a speaker button for where the sound goes. Previous and next stay in the playing sound's group, so tracks step through tracks. Space plays and pauses, and the left and right arrows skip 5 seconds. Clicking the playing sound opens the Player panel to pick another. There's no bar along the bottom.

- **In.** The dock's name opens a floating list of everything that can play, with search and a filter for each group. Inputs come first: system sound and the mic, which need the desktop app and say so in the browser. Then music and your own files. Test signals live in the Measure tab. The music group has the Lossless switch.
- **Out.** The speaker button lists outputs. Chrome and Edge can pick one. Elsewhere it says the system's default plays.
- **No volume.** Level matching evens out the presets and the system volume does the rest, so the player plays at full level.
- **Which preset plays** is picked in the presets list or with the keys, never in the dock. Row 0, No EQ, plays the sound untouched.
- **Live spectrum.** A toggle in the player, on the EQ graph, the only graph that draws it. It draws the FFT of what's heard, after the EQ, in the accent color in the bottom third of the plot, so it stays clear of most filters. It has a point for every device pixel from a 4096 sample FFT, with no smoothing in the analyser. Where bins are wider than a pixel, in the bass, the line follows a smooth curve through them. Each point averages over 2 of its own cycles, so the bass settles while the treble keeps the beat, and a 2 pixel Gaussian rounds off narrow dips. Each point reads as the power in a sixth of an octave, so pink noise draws flat. Its scale is fixed at 0 to -110 dBFS. The bins behind each pixel are worked out once per graph width. Paused, the last frame stays up to look at, and changing the EQ reshapes it: the EQ it was heard through is taken back out and the new one put on, level match included. On play it holds until the analyser's window has filled with sound again, so it doesn't dip to the floor.
- In the desktop app the player is also an input node, so it can be routed like anything else.

### Several devices, each with its own EQ

Routing stays in Nodes: which virtual devices there are, what they go through and where they come out. The EQ screen never grows a section per device. Instead, **what plays is what you EQ.**

- Picking an input in the dock's list, like the Media virtual device, picks the EQ node on its path. The presets list then sets that node. Clicking a preset or pressing 1 to 9 or 0 changes what Media hears, and Games keeps its own.
- Under the dock, the path reads as one line, like "Media > Speakers in front > Media EQ > Focusrite", with "Open in Nodes".
- Each preset is tagged with the EQ nodes using it, so a preset live on Games isn't a surprise.
- An EQ shared by two inputs (Media and Games mixed, then EQ'd) is one node, so either input picks it.
- An input with no EQ on its path says so, with a way to add one in Nodes. A path with two EQs is only set in Nodes.
- In the browser there's one path, the player through the EQ to the output, so none of this shows.

## The EQ screen

```
+----+------------------------+-----------------------------------------------+
| ~  | Which headphone?       |    Filters  Headphones  Gear  vs pref  View v |
|Lib | HD 600             v   |                                               |
|EQ  | What should it sound   |         (1)                                   |
|Node| like? Pref middle  v   |   ~~~~~~~~~~~~~~~~~~~~~~(2)~~(3)~~~~~~~~~~~   |
|    |------------------------|                                               |
|    | Presets            ... |-----------------------------------------------|
|    | 0 No EQ                | Filters                          Add  sliders |
|    | 1 My EQ, by hand       |                                               |
|    | 2 Less 6 kHz cut       |      1        2        3                      |
|    | New  Import  Blind     | Freq 105 Hz   2.9 kHz  ...                    |
|    |------------------------| Gain +4.0     -3.1                            |
|    | Auto EQ           [on] | Q    0.71     2.10                            |
|    | Error 2.3 to 0.2 dB    |                                               |
|    | Which EQ software?     |                                               |
|    | Preamp -4.0  [Export]  |                                               |
|    |------------------------|                                               |
|    | [art] Inner Cell    <> |                                               |
|    | 1:12 ====o----   [spk] |                                               |
+----+------------------------+-----------------------------------------------+
```

- **Left:** "Which headphone?" ("Which in-ear?", or "Which product?" in Preference) is a search field. Opening it lists My gear, then My files, then headphones on the graph, then every product in the database, headphones and in-ears mixed, most measured first, drawn a page at a time as you scroll. Typing searches the whole database, so someone can open the EQ first and do everything there. "Sound like" picks a target the same way: Manual, the targets on the graph and in the catalog, then every product, most measured first. Then the presets, with New preset, Import and the Level matched toggle in their title row. Below them: Auto EQ, the one boxed button, then Reset filters (every filter back at 0 dB), Blind ranking, and, for a headphone that isn't your gear, Add to my gear with a note that presets here aren't saved. The player dock is at the bottom. Each preset row reads "<target or Manual>, <software>", and resting on it shows the preset's settings beside it over the graph, which stay once used: Target (Manual first), Approximate for a target, then Software, Filters, Preamp, adding the result or the EQ as a curve, and Export. Rename, Duplicate and Delete are icons beside the x. A new preset opens it right away, asking for a target.
- **My files** is the Library's second view: every curve you brought in yourself, saved in this browser. That's files you added or dropped, Measure's measurements and Digitize's curves. Each row's + puts it on the graph and its trash deletes it. Hovering a row opens its card, like a product's: its sound percentile and tone, ranked as the graph draws it, or with the DF its shape suggests when it's off the graph. My gear's rows have the same card, with where the curve comes from and how many presets it has. A search lists matching files above the database's results, and on My files it narrows the list.
- **My gear** is the Library's third view, after Database and My files. Clicking a row opens its settings beside it: rename, its curve, its preset count and Remove. Its + puts its curve on the graph. Nothing here changes what EQ works on: EQ picks gear in its own headphone picker, which lists My gear, then My files, then the curves on the graph before any typing, and searches the database as you type. A piece of gear points at its curve: a database product, one of your files, or none yet, to EQ by hand. The Add gear button under the tabs opens a picker that lists your files and the curves on the graph before any typing, and a search finds products of every kind in the database too. It can also upload a file, which is saved to My files, or add gear by name with no curve.
- **Middle:** only the graph, running to the window's edges: the measurement, the target and the result with EQ, with the filters as handles. Before EQ and the EQ curve are off until turned on in the key. There's no strip under it. A Filters button in the floating buttons opens every filter as a table in a floating window, with + and -, the preamp, and copy as text.
- **No headphone needed.** With none picked, the graph draws the EQ's own curve and you shape it by hand. Its presets are loose, and a target picked for one fits as soon as a headphone is picked. Auto EQ needs a headphone and a target.
- **Auto EQ** is a button. Pressing it fits every filter to the target once, then the filters are yours to move: dragging, scrolling or typing a filter moves only that one, and picking a target or a product never refits on its own. The filters Auto EQ leaves unused spread out at 0 dB, ready to drag. A quick click on a handle opens its panel without moving it, and a drag never opens it. Reset filters puts every filter back at 0 dB. The seed in the software settings picks which of several equally good fits you get.
- A preset keeps its filters, and a preset Auto EQ made keeps how it was made. Loading one never solves, so it plays as saved.
- **Nothing is saved between visits but the theme.** Presets, the mode, the Nodes graph and every switch start fresh on each load, and old saves are cleared.

## The Library screen

Library and Compare are one workflow. The sidebar has a search across every kind and a Database | My files | My gear switch under it. What's on the graph is the legend's job: its swatch shows or hides a curve, its name opens the curve's settings, and an x on hover removes it.

- **Database** lists brands, each with its products of every kind together, so Sennheiser holds its headphones and its in-ears. Each product row has its kind icon, so they can't be mixed up. A brand's + adds the average of one kind: the one the graph shows when it's on a DF view, else the one it makes most of. Resting on a product previews it as a dashed line with a dashed key row, and its + adds it.
- My files has an "Add a file" button under the tabs, and My gear an "Add gear" one. Dropping a file on the graph works from any tab.
- There's no table under the graph. A curve's percentile, scores, source and settings are in the popup that opens from its key row or its line, with the deep settings folded into sections.
- The graph draws in the app's mode, Preference, Headphone, IEM or Raw, as the rail section above says.
- Speakers list room targets and take dropped-in mic measurements.
- **Keeping it smooth.** With nothing typed, the brand list only builds the rows near what's on screen, placed where they'd sit among the rest, so switching tabs or modes never builds a thousand rows at once. An open brand stays built while it's scrolled away. A brand's preview and its tone share the database curves they read, and big brands are read, leveled and averaged a few ms at a time with a frame drawn in between (`web/src/lib/yieldToBrowser.ts`). The graph also hears a preview's lines in slices before it draws them.

## The Measure screen

For speakers in a room, with a mic. The left column has four sections, top to bottom:

- **Which mic?** The input, its calibration file (a UMIK's .txt gives its response and its sensitivity, so levels read in dB SPL), and a live level in dBFS with a warning near clipping. The input list always has a Simulated room, a made-up room with a few bass modes, so you can try it with no mic and so it can be tested headless.
- **Measure.** Speakers (Left, Both, Right), sweep length and level, and one button. Each press plays a log sweep and records it, and the Rust side works out the response, the harmonics (2nd to 5th) and the noise floor from the silence before it. Names count up, "Seat 1", "Seat 2", so measuring several seats takes no thought.
- **Test signal.** Pink, white or brown noise, a tone or a 20 Hz to 20 kHz glide, at an RMS level, from the speakers picked. Noise narrows to an octave or a third of one. A switch sends it through the EQ.
- **Live.** The RTA (Fast, Slow or a Steady running average, 1/3 to 1/48 octave) drawn on the graph, and a sound level meter with A, C or Z weighting and fast or slow speed. "Set it to read dB SPL" takes what another meter reads.

The graph draws each measurement, its distortion as a dashed level under it, and the RTA. The table under it lists each one's time, level, distortion and how far it sat over the noise. "Average on show" power-averages the visible ones and hides them. "Add to library" saves a measurement to My files and puts it on the graph, to EQ toward a room target.

## The Digitize screen

For a graph that's only a picture, like one in a review. Drop or paste a screenshot, and the left column goes through it in order:

- **Picture.** The file, with Replace.
- **Axes.** Two blue lines each way, dragged onto labeled grid lines, with what they are typed in. Frequency reads on a log scale.
- **Line.** Clicking the line picks its color, and it traces itself: in each column of pixels, the run closest to that color, and its middle. Where a label of the same color sits in a column, the run nearest the line in the column before wins, and pieces under 4 columns wide are dropped. Tolerance loosens or tightens the color match. Draw and Erase fix parts by hand. Gaps show in yellow, and the note says where. Left alone, they're filled in straight.
- **Result.** The name and how many points, and Save to My files, which saves it as a raw curve so its DF is picked like any file's, and puts it on the graph. Digitize stays open after. It's read at 48 points an octave over the span it traced.

The code is `web/src/lib/digitize` and `web/src/app/digitize`. Mockups are in `docs/mockups/digitizer`.

## The Updates screen

Shows that the database is kept up to date. The column has the totals and when it was last updated. The right side lists each day new curves came in, newest first, back to the first scrape, with how many and from which sites. Clicking a day lists its new curves, up to 200, by product, site and rig. A line under the Library's search says "Database updated today" with What's new, which opens it.

The history comes from the catalog itself. The scraper notes when it first fetched each curve (`fetched` in `manifest.jsonl`, filled in from the curve file's time for entries from before it kept them), and the packer turns that into an `added` day per measurement and an `updated` time for the whole catalog. Nothing chains from one database to the next, so a pack from scratch has the same history, and measurements that left the database aren't in it. The code is `crates/eq-db/src/updates.rs`, `web/src/lib/updates.ts` and `web/src/app/updates`. Mockups are in `docs/mockups/updates`.

## The graph

One graph component draws everything shaped like a frequency response: Library, EQ, the live spectrum, sweeps and speakers.

- It fills its room. The plot runs to the top of the window, with nothing above it.
- **Key:** drawn on the plot, a swatch and a name per line, no box. It takes the corner with the least under it, like matplotlib's "best". It sits at the left edge in line with the dB numbers, and covers any number under it.
- **Note:** faint bold text in another corner listing what was done to the curves between their data and the plot, one step a line. "Reads like DF compensated B&K 5128", "1/24 octave smoothing", "Median level set to 0 dB", "Ear-shift smoothing, over-ear", "Drawn against X". Steps only some curves take say "for 2 of 4 curves".
- **Floating buttons:** the top right holds the mode (ear-shift smoothing at the foot of its menu) and a download button that saves the graph. The live spectrum's toggle is in the player. The key and note go under them. The hover readout drops below them when it would overlap.
- Saved pictures include the key and note and leave out controls.

## Ear-shift smoothing

The name for what used to be "As most hear it".

**Definition.** Ear-shift smoothing averages a DF compensated response over the frequency shifts that different listeners' ears cause. A feature the rig measures at frequency f lands at f times 2^s for a given listener, where s is a shift in octaves. Across listeners s is close to normal with mean 0 and standard deviation sigma(f). The smoothed response is

    H_smoothed(f) = integral of H(f * 2^s) * N(s; 0, sigma(f)) ds

So it's Gaussian smoothing on a log frequency axis, with a width set by measured listener variation and not by a fixed fraction of an octave.

- **Over-ears:** sigma from an HD 650, HD 580 and HD 800S measured on 648 people, refit up to 10 times. 0 up to 1 kHz, then 0.08 to 0.18 octaves from 2 to 16 kHz.
- **In-ears:** sigma from the Hearpiece data, one in-ear in 25 people's ears, reinserted up to 5 times. Under 0.08 octaves up to 6 kHz, then 0.12 to 0.19 octaves in the treble.
- On the 1/48 octave display grid, cut off at 3 sigma. Below half a grid step it does nothing. Past the ends of the grid the curve goes on along its least squares slope over the last octave, so a treble rolloff doesn't flatten.
- It only runs on compensated curves, so it moves the headphone's own peaks and not the DF's.
- Fractional octave smoothing blurs everything by the same relative width. Ear-shift smoothing leaves the bass and mids alone and widens features only where ears disagree.
- **Then 1 ERB.** After the shifts, the curve is smoothed by 1 ERB (Glasberg and Moore), a Gaussian that wide at half height on the ERB-number axis, averaged in power. The shifts cover how ears differ. The ERB covers how finely any ear resolves frequency, about 1/6 octave at 3 kHz and an octave at 30 Hz. The two together are "as heard" (`web/src/lib/asHeard.ts`).
- **The same in the EQ.** One Approximate switch, in the Auto EQ section, fits the headphone and the target as heard. Both get the same treatment, since both reach the same listener. That's the same as smoothing the gap between them once, not twice. Off, both are fit exactly as measured, with no ERB smoothing either, since the core is told to smooth nothing. Turning Approximate on or off turns ear-shift smoothing with it. The EQ graph draws curves in full detail, leveled against the target by their own mean gap over the fit range, so Approximate never moves them.

## Design language

These are the rules every screen follows. The code side lives in `web/src/app/theme.css` and `web/src/app/ui/`.

**Feel**
- An app, not a website. True black OLED dark theme, one blue accent, Geist and Geist Mono.
- The accent means "do this" (the one main button) or "the active thing" in small marks. Selection is grey. Data colors appear only on curves.
- **Three background levels**, spaced by eye in OKLCH lightness: level 0 is black (the page and the graph), level 1 sits on black (the sidebar, buttons floating over the graph, popups, the key, the picked rail icon), and level 2 sits on level 1 (a picked row, a field, the picked half of a switch, a button inside a popup). Nothing uses any other background.
- **Lit edges.** Every level 1 and level 2 box has a 1 px border a small step lighter than itself, and a faint light line along its top edge.
- **One corner radius**, `--radius-control`, for controls and rows. Things that hold them are a step rounder, so corners nest evenly.
- No meaningless dots, nested cards or glow. Dense lists over big cards.
- Switches for on and off, never checkboxes.

**Showing and hiding**
- The main screen shows what a newcomer needs. Details go in (i) popovers. Advanced settings go in floating panels. Everything else is in Nodes.
- Nothing only exists in one of those places. A floating panel's setting is a node's setting.
- The graph says what it's doing (the note), so nothing applied to a curve is invisible.
- Desktop-only features show on the website in place, with a line saying they run in the app. They're never hidden.

**Words**
- Plain words a newcomer knows. "Sound like", not "target response". Short labels, sentence case, no ending period.
- Help text says what a thing does and why, in a sentence or two.

**Placing a new feature**
Every new feature is one of: a workspace, a node, a source or output in the player, or a line or control on the graph. If it's none of those, rethink it before building it.

## Build order

Steps 1 to 7 are built, as of December 2026.

1. The shared UI kit and tokens, so new screens are built from the same pieces (see "UI kit" below).
2. Presets as data, and the EQ screen rebuilt around them, with Auto EQ as a floating panel.
3. The player with Web Audio: tracks, your files, the generator, level matching and crossfading.
4. A/B with number keys, then blind compare.
5. Live spectrum on the graph.
6. Groups in Nodes, then audio nodes and templates.
7. Speakers mode.
8. The desktop app.

## Where the code lives

- `web/src/lib/audio/`: the player, built-in sounds, the spectrum math and the loudness used for level matching. The EQ runs in an AudioWorklet in `web/src/workers/eqProcessor.ts`, with two chains that crossfade over 10 ms when the preset changes.
- `web/src/lib/presets.svelte.ts` and `presetEditor.svelte.ts`: presets in local storage, and keeping the picked one in sync with the Auto EQ studio.
- `web/src/lib/blindRanking.ts`: the pairwise ranking behind blind compare.
- `web/src/lib/audioRouting.ts` and `audioGraph.svelte.ts`: the audio graph as data, its templates and the path the player takes through it.
- `web/src/lib/roomTargets.ts`: the Speakers room targets.
- `web/src/app/eq/`: the EQ screen. `web/src/app/shell/PlayerDock.svelte`, `SoundPicker.svelte` and `OutputPicker.svelte`: what plays and where it goes. `web/src/app/nodes/`: Nodes, with `audioLevel.ts` for the top level.

## UI kit

Apple keeps its apps consistent by building every screen from one shared set of components (UIKit, AppKit and SwiftUI) that already follow the Human Interface Guidelines, with system colors, type sizes and spacing as named values. A designer can't easily make an off-brand button, because the button already looks right.

20kHz works the same way at a smaller size.

- **Tokens** in `theme.css`: surfaces, text colors, the accent, data colors, a type scale, the geometry and motion. Components use tokens, never raw pixel sizes or colors. The geometry and the kit of classes built on it are in [ui-system.md](ui-system.md), and `npm test` holds every component to them.
- **Components** in `web/src/app/ui/`: Button, Switch, Segmented, Select, NumberInput, Field, Section, Popover, Menu, InfoButton, Dialog, Swatch, Icon and the rest. A screen composes them and adds only layout.
- **The gallery** at `/gallery.html` (dev only) shows every component in every state, in both themes. Changing a component should be checked there first.
