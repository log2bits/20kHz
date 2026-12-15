---
name: ui
description: How to build, place, name and check anything in 20kHz's web UI. Load it before changing any .svelte file, theme.css, copy the user reads, or where a button or setting lives, and before saying UI work is done.
---

# Building UI in 20kHz

The owner used to spend most of their time correcting UI details. These rules are those
corrections, written down so they don't have to be made again. Follow them without being asked,
check your own work, and show a finished screen.

## Where things are

- `docs/ui-system.md`: the kit. Tokens, surfaces, every piece and which button kind is for what.
  Read it before building anything new.
- The Library (`web/src/app/library/`, `web/src/app/gear/`) and the EQ (`web/src/app/eq/`,
  `web/src/app/shell/PlayerDock.svelte`, `web/src/app/graph/CurvePopover.svelte`) are the
  examples to copy. Measure and Digitize are not good examples yet.
- `web/src/app/ui/`: the components. `web/src/app/theme.css`: the kit's classes and tokens.

## The workflow

1. **Find the pattern first.** Before writing markup, find the closest thing in the Library or EQ
   and copy how it's built: a side panel, a popover, a hover card, a row, a Field. If nothing
   fits, say so and add the new piece to the kit (and the gallery), not to the screen.
2. **Decide placement and words before code** for anything new: which panel owns it, which kit
   piece it is, the exact label, its empty, disabled and error states. If it's a real product
   choice (a new workspace, moving a whole section), ask in one line with a recommendation.
3. **Build from the kit.** No new padding, colors, radii or font sizes. No restyling kit classes
   in a component.
4. **Check it yourself** (see "Checking"). Fix what you find before reporting.
5. **When the owner corrects UI**, add the rule to this file (or a test, if it can be checked) in
   the same turn, with the example. A correction that isn't written down will be needed again.

## Rules

### Less

- Remove before adding. Every label, hint, count, date, chip and line of text has to say
  something the screen doesn't already. Cut text that repeats a name, a tab or a title. Cut a
  count nobody acts on. Most of the owner's corrections removed something.
- No helper text on the page for how to use a control ("Drag the filters..."). If it needs
  explaining, the control's `title` says it on hover; an (i) only for more than a line.
- No tooltips that repeat the label.
- No captions drawn on the graph for things the picture already shows (the live spectrum had
  "Spectrum, 0 to -110 dBFS" under it; removed).
- Don't add options. Pick the best behavior. A setting is for a real difference people want,
  not for a choice you couldn't make. Experiments and debug toggles are removed once decided.
- A control fits what it holds: a "..." menu with one item becomes that item; a dropdown with two
  choices becomes a Segmented; a toggle that's always on is gone.
- The EQ is one orange (`COLORS.eq`, `--series-1`, hue 49 at the tone) everywhere: its curve, with or without a
  product picked, every filter's handle and line, solid, and the key's swatches. Every filter
  is the same, with numbers in the background color (`--surface-0`), black in dark mode and
  white in light. The picked filter only differs by being wider. Filters were the preview blue
  at 50%, then gray, yellow (olive in light mode, since yellow can't be dark) and purple,
  before the owner tied them to the EQ curve's orange. Never fade a
  handle. Reuse a color the app already has for a reason before inventing one.
- Colors the graph's canvas draws must be plain tokens (`var(--x)`) or plain colors. It can't
  read `color-mix()` with variables inside, and silently draws the wrong color.
- Rim light is one style everywhere: a 1px highlight at the top edge that thins to nothing down
  the sides, made by the shape shifted 1px down (`inset 0 1px 0`), never a gradient. Its alpha
  is worked out from a contrast against what it sits on, not copied: buttons use 1.23:1 dark,
  1.27:1 light; filter handles, being small, 1.5:1 on their orange (`--handle-rim`), since the button's
  contrast was too dim on them.
- No faint or half states when on or off will do ("Get rid of the faint version. Visible or
  hidden").
- Default to the plainest look. Flat fills, one color, opaque lines. Gradients, glows, heat maps
  and stereo colors were tried and reverted. Propose a fancy look only as a variant.

### Color

- Every color with a hue sits at one OKLCH lightness and chroma per theme, the tone in
  `web/src/lib/tone.ts`: 0.75 lightness and 0.127 chroma in dark mode, 0.64 and 0.108 in light.
  Only the hue changes. That's the most chroma every hue can reach in sRGB at that lightness, so
  no hue comes out duller or muddier than another (yellow at the old light tone turned olive).
  The owner picked it from mockups of several tones.
- This covers curves, the blue (accent, With EQ, previews), the EQ's orange, percentiles,
  warnings, node kinds and anything new. Write it in `theme.css` as `oklch(L C hue)` with the
  tone's numbers, never a hex. Pick a hue for a new color; don't pick a lightness or chroma.
- Colored text is the one exception: it keeps the tone's hue and chroma but goes darker in light
  mode until it reaches 4.5:1 on white (`--warning-text` is 0.57).
- Grays (text, surfaces, lines) aren't hues and stay as they are.
- `kit.test.ts` checks that every hue fits at the tone and that every colored token in
  `theme.css` uses it. If the tone changes, change `tone.ts` and every `oklch()` in `theme.css`
  together, and work out `--handle-rim` again for 1.5:1 on the new orange.

### Quiet

- One boxed `.control` per panel, the main action. Everything else is quiet or an icon. No button
  is filled with the accent.
- Picked and on is gray (level 3), not blue. Blue means "the one being looked at": a preview, a
  hovered curve, a focused field.
- Lines, outlines and highlights stay subtle. The owner turned brightness and contrast down many
  times; when unsure, go dimmer.
- Shade before borders. Don't add a box to group things a gap already groups.

### Consistent

- Names, titles and button words are never cut short. If a Field's name and its (i) don't fit,
  widen that popover's `--field-label-width` (a multiple of 4), don't shorten the name.
- Every gap is a token: 4 within a group, 16 between groups. Every text column starts an inset in.
  Things that are the same kind look the same everywhere: a hover card sits a margin past the
  panel like the legend sits from the graph's edge; preset rows are as wide as Library rows.
- Same job, same piece, everywhere: every on/off is a Switch, every dropdown the app's Select,
  every search a SearchField, every modal a Dialog, every click-to-open a Popover, every rest-to-see
  a HoverCard, every playback bar a Scrubber. Delete is a trash icon in the title row of the thing's popover, or a row's on-hover
  trash. Never build a second version of a kit piece in a screen.
- Reuse what the user already knows before making anything new. A feature that plays sound uses
  the Player, not a second transport of its own (Blind ranking plays through the Player). A tool
  you use alongside the app is a floating panel you can drag, not a modal that dims everything;
  a Dialog is only for a question that must be answered before going on (an upload's details).
- A blind test shows nothing that could give the answer away. Blind ranking unpicks the preset,
  empties the EQ graph of bounds, curves and filters, keeps the live spectrum but reads it from
  before the EQ, and blurs the presets, the graph (spectrum included) and its floating buttons so
  it's plain the test is blind. Only the Player and the Blind ranking panel stay sharp. All of it comes back when it ends. Never hide the spectrum or leave a hint in it.
- A step that moves on shows it moved: after a pick in Blind ranking the next pair slides in and
  the count goes up, so pressing the answer clearly went somewhere.
- Controls in a row are centered or follow the row's order. A lone button off to one side of a
  bar (a play button left of a scrubber) looks stuck on.
- Where there's more than one set of preference bounds, each choice names its source:
  "Preference middle (20kHz)" and "Preference middle (Headphones.com)", the one the app scores
  with first. Never offer just one and hide the other.
- One word per thing. In-ear (not IEM), Headphone, Speaker. Auto EQ, Blind ranking, Level matched,
  Preference middle, My files, My gear. `kit.test.ts` lists retired words; add to it when a name
  changes.

### Placement

- A setting lives with what it changes. One item's settings are in its popover (a preset's
  target, software and export; a curve's DF and smoothing). A setting for everything in an area
  is a toggle in that area's title row (Level matched for every preset).
- Buttons sit in the order you use them. Add to my gear comes after the presets, since you make
  presets first.
- Each action has one home. Don't add a second way to do something that already has one. A
  workspace never jumps you to another one.
- Nothing needs a right click. Everything is a visible button, row or popover.
- Hover shows information right away (no delay), one card at a time, never covering what you're
  pointing at. Use hover for details instead of an (i) or a click where you can.
- In the EQ, only the preset you're on opens its card on hover. Another preset's card would show
  the software and target of the EQ in use, not its own. Its chevron still opens it.
- A name in a list is renamed by double-clicking it, in its row, like a measurement in Measure.
  Enter keeps it and Escape puts it back.
- The graph gets every pixel. Nothing floats over curves or filter handles that doesn't have to.

### Words

- Call things what the user calls them, not what the code calls them. "Average preference
  bounds", not "IEM preference bounds" in Preference. "Which product?" in Preference, not "Which
  headphone?". Section names are nouns ("Equalizer", "Presets"); the picker asks the question.
- A status word that reads like a button ("Done" at the top right after Blind ranking) is
  removed. When a status has nothing left to say, show nothing.
- Labels are one to three words, sentence case, no period. Buttons are a verb and a noun ("Add
  gear", "Reset filters"), or the feature's name when it's well known ("Auto EQ"). If an icon
  isn't obvious, the button gets words ("Blind ranking", not just the blind icon).
- `title`s and notes are short plain sentences: what it does, or why it can't yet ("Make a preset
  to rank first"). A message about a problem names the actual reason, not a list of maybes.
- Numbers get their unit with a space: 3 dB, 1 kHz. Tabular figures (`.numbers`) for anything
  compared.

### Behavior

- Nothing changes on its own. A curve keeps its color. Adding one curve never moves another.
  Moving a filter never moves Before EQ. Auto EQ runs when pressed, not continuously. Gear is
  added by a button, not as a side effect. Picking something never silently does something else.
- One click does one thing. A click meant to close a popover never also adds a filter. Delete
  works on the first click. A drag never counts as a click.
- Escape undoes the innermost thing first: it clears a search before it closes the popover the
  search is in. A key handler that uses a key calls `preventDefault`, and outer handlers skip
  keys already used.
- A choice between equals gives neither more weight. Blind ranking's X and Y look the same, and
  its one boxed answer follows the side that's playing.
- Disabled stays in place, grayed, and its `title` says why. Hidden only if it can never apply
  here.
- Every list has its empty state: a `.note` that says what will be here and how to get it there.
- Everything that changes eases (curves, highlights). Nothing flashes for a frame.

### Taste the owner decides

Icons, how curves and bounds are drawn, colors, and the overall look are the owner's call, and
screenshots of a mockup don't show them well (hundreds of curves, motion, real data). For these:

- Build the options in the app behind a temporary switcher (the debug panel or a small floating
  picker), say which you'd pick and why, and let the owner flip between them. Remove the switcher
  once they pick.
- For icons, draw a few clearly different shapes on the 16px grid with the set's stroke, at the
  size they're used, next to the icons around them. Expect a few rounds; keep each change small
  and in the direction asked.
- Don't guess numbers back and forth. If asked for "a little dimmer", change one value one step.

## Checking

Before saying UI work is done:

1. `npm test` and `npx svelte-check --threshold warning` in `web/`. `geometry.test.ts` and
   `kit.test.ts` hold the mechanical rules. Then `npm run e2e`, which walks the main flows
   across screens in a headless browser (`E2E_URL=http://localhost:5173` uses a running server).
   Ten bugs the owner found by using the app slipped past every other check, since each lived
   between screens: an upload in the Library taking over the EQ, a key row that hid lines but
   not handles. Every bug fix gets a test in `e2e/flows.test.mjs` that fails before the fix.
2. Open a new tab in the built-in browser on the dev server (http://localhost:5173), wait about 6s
   for the database, and go to the screen you changed. Get it into each state you touched: empty,
   one item, many, disabled, open popover, hover card. Run `uiAudit()` in each and fix every
   issue it lists that your change caused. It measures what a screenshot can't: the text column,
   gaps, heights, wrapping, clipping, overlaps, the one-boxed-button budget and where hover cards
   sit.
3. Look at a screenshot of each state, zoomed on what changed, and check it against the rules
   above: anything that could be removed, anything louder than it needs to be, anything in a
   different place or with a different name than its siblings.
4. For anything bigger than a small fix, run the `ui-reviewer` agent on the screens you touched
   and fix its blockers.
5. Close the tab, and reset any viewport you emulated.

Then tell the owner what changed and what you checked, with a screenshot when it's visual.

## Driving the app in a test tab

- Workspaces: `document.querySelectorAll('nav[aria-label="Workspaces"] button')`: Library, EQ,
  Measure, Digitize, Updates.
- `web/e2e/app.mjs` has helpers for all of this: `withApp`, `goTo`, `keyRows`,
  `pickEqHeadphone`, `uploadFile`. Use them in a scratch script too.
- Library: brand rows are `.results .virtual > .row[data-brand]`, open one with its `.toggle`;
  products are `.product`, their + is `button.add`. My files rows are `.list-row.file`.
- EQ: "Add a preset" makes a preset; the target picker is `button[aria-label^="Sound like"]`.
- A hover card needs a real pointer: use the browser's hover action at the row's coordinates.
  Dispatched events don't open them reliably.
- Debug panel: Ctrl+Shift+D. Audio needs a real click on play.
- Editing a `.ts` file under `lib/` reloads the page, which clears the graph.
