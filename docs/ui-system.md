# The UI system

What the app's screens are built from. The Library and the EQ follow it and are the examples to
copy. Measure and Digitize don't yet. How to decide what goes where, what to call it and how to
check it is in `.claude/skills/ui/SKILL.md`.

Every size comes from a few numbers. A component never picks its own padding, margin, gap,
height or corner: it says what it is, and the kit piece it uses sets the geometry. Three checks
hold this:

- `web/src/app/ui/geometry.test.ts`: every component's sizes come from the tokens.
- `web/src/app/ui/kit.test.ts`: no filled buttons, no native controls or floating panels outside
  the kit, no text style wrapping boxes, no raw colors, no right-click menus, one name per thing.
- `uiAudit()` in the dev server's console: measures what's on screen. It checks the text column,
  rhythm, heights, wrapping, clipping, overlaps, the boxed-button budget and where hover cards sit.

The gallery (`npm run dev`, then `/gallery.html`) shows the pieces in both themes.

## The numbers

| Token | Value | What it is |
|---|---|---|
| `--control` | 32px | The height of every control and row: buttons, fields, dropdowns, switches, list rows, menu items, titles. |
| `--gutter` | 8px | From a panel's edge to the boxes in it. |
| `--gap` | 4px | Between boxes stacked or side by side: rows, fields, buttons. |
| `--group` | 16px | Between groups of boxes, like a panel's sections. |
| `--inset` | 12px | From a box's edge to its text. Text in boxes and titles over them start here, so text lines up in one column. |
| `--indent` | 16px | Each level a nested row's text moves in. The row's box doesn't move. |
| `--icon-gap` | 8px | Between an icon and its text inside a box. |
| `--margin` | 8px | From the window's edge to a panel, from the graph's edge to what floats on it, and from the side panel to a hover card. |
| `--line` | 20px | The line height of text that wraps. |
| `--paragraph` | 8px | Between paragraphs of a note. |
| `--caption` | 24px | The height of a caption row, like "Measured by". |
| `--pill-inset` | 4px | A pill sits this far inside its control. |

Corners follow from those, so they nest: `--radius-control` 12px for controls and rows,
`--radius-panel` 20px (control plus gutter) for panels, `--radius-pill` 8px (control minus pill
inset) for pills. A circle is `50%` or `999px`. Nothing else picks a radius.

`web/src/app/ui/geometry.ts` has the same numbers for code that places things itself, like a
popover beside its button or the legend, drawn in SVG so a saved picture has it.

## Surfaces and color

| Level | Token | For |
|---|---|---|
| 0 | `--surface-0` | The page and the graph. Nothing else. |
| 1 | `--surface-1` | Panels: the side panel, popovers, menus, hover cards, dialogs, the legend. |
| 2 | `--surface-2` | Controls in panels: fields, buttons, dropdowns, switches. |
| 3 | `--surface-3` | Whatever is picked or on. |

Hover is a see-through overlay, so it works on any level. Every box has the lit edge: a faint
ring and a lighter line along its top (`--edge`). A control on a panel is too close in shade for
the top line, so a panel gives its controls the plain ring. A picked box keeps only the top line.

Text comes in three colors: `--text-main` for what you read and values, `--text-quiet` for names,
notes and asides, `--text-off` for what's dim until it matters, like a row's +. `--warning-text`
is for a line that needs doing something about (`.note.problem`).

The accent, blue, means "this is the one being looked at": a preview, the curve under the
pointer, a focused field, a + under the pointer. Picked things are gray (level 3), not blue, and
no button is filled with it. A curve's own color is data, not the accent. The one other ramp is
a percentile's number, red to green.

Every color with a hue, the accent, curves, the EQ's orange, percentiles and warnings included,
is `oklch()` at one lightness and chroma per theme, the tone in `web/src/lib/tone.ts`: 0.75 and
0.127 in dark mode, 0.64 and 0.108 in light. Every hue fits sRGB there, so all of them are
equally vivid. Colored text goes darker in light mode to reach 4.5:1. `kit.test.ts` checks it.

## The pieces

Classes are in `web/src/app/theme.css` under "The kit", components in `web/src/app/ui/`. Use
them, don't restyle them.

### Layout

- `.panel`: a level 1 card, `--gutter` padding, its children `--group` apart. A leading
  `.title-row` sits only `--gap` above what follows. `.panel.floating` adds the shadow, for
  anything over the page. `.panel.tight` puts its children `--gap` apart, for menus.
- `.side-panel`: with `.panel`, a workspace's column beside the rail, `--dock-width` wide and a
  `--margin` from the window's top and bottom. The graph runs to its edge.
- `.stack`: a column, its boxes `--gap` apart. `.inline`: a row of boxes `--gap` apart. `.end`
  pushes a box to the end of its row.
- `Section.svelte`: a group in a panel. A `.title-row` with the title (an h3), an optional quiet
  `aside`, and `actions` at its end, then its rows a gap apart. A section after another sits
  6px closer, so the space you see above its title is a group.
- `.divider`: a hairline between groups of rows in a popover or menu.
- A list that scrolls: `flex: 1; min-height: 0; overflow-y: auto` on the list, never the panel.

### Rows and text

- `.list-row`: one line of a list, `--control` tall, its text at `--inset`. Nested rows set
  `--depth` so their text moves in by `--indent` while the box stays put. Inside: a 16px lead
  slot (a swatch once it's on the graph, else a quiet icon), `.label` (ellipsis), then the
  trailing slot. `.picked` is level 3, `.hovered` or `.action` gets the hover overlay. A row that
  opens has a `button.toggle` filling it, with a chevron.
- A row's `+` is `.bare-icon.add`: `--text-off` at rest, main on the row under the pointer, the
  accent under the pointer itself. `.add-space` holds its place once it's added. Any other row
  icon, like a trash, is `.bare-icon.on-hover`: it shows only on the row under the pointer.
- `.title-row`: a title over a group, a control tall, text at `--inset`. `.aside` is quiet.
  Actions go in `.end`.
- `.caption-row`: a quiet small label over rows or over a full-width field, like "Measured by".
- `.note`: quiet small text that says more, its text at `--inset`. Paragraphs in one are
  `--paragraph` apart. It holds text only, never boxes: wrap boxes in a `.stack` and give the text
  its own `.note`. `.note.problem` is a line in `--warning-text`.
- `.value`: a reading where a control would be, in the main text color, lined up with the
  controls' text. In a `Field`, like "EQ presets: None yet".
- `.numbers`: tabular numbers in the mono face, for anything compared or read off.

### Buttons

There are four kinds, and each place uses the same one for the same job.

| Kind | Class | For |
|---|---|---|
| Boxed | `.control` | The one main action in an area: Auto EQ, Add gear, Add a file, Export, a dialog's answer. One per panel. In a column it's full width with its text centered. |
| Quiet | `.control.quiet` | Every other text action: Reset filters, Blind ranking, Add result as a curve, Cancel, Copy. In a column they're full width, icon and text left. |
| Icon | `.control.quiet.square` | Icon actions in a title row or a popover's footer: new, rename, duplicate, delete, upload, download, the x. Each has an `aria-label` and a `title`. |
| Toggle | `.control.square` with `class:quiet={!on} class:picked={on} aria-pressed` | A setting for a whole area that's on or off, in its title row: Level matched, Live spectrum. |

A button whose popover is open gets `.open`. A row's icons are `.bare-icon`, with no box. A
button that can't be used yet stays where it is, grayed out (`disabled`), and its `title` says
why, like "Make a preset to rank first". Delete is an icon in the title row of the thing's
popover, or a row's on-hover trash. Nothing asks to confirm.

### Settings

- `Field.svelte`: a setting's name in a quiet column (`--field-label-width`, 96px, a popover may
  set its own) and its control filling the rest. An `info` snippet puts an (i) after the name. A
  `Switch` in a Field sits at the row's end.
- `Segmented.svelte`: two or three short choices, one picked, shown side by side. Visible or
  Hidden, In-ear Headphone Speaker, the Library's tabs.
- `Select.svelte`: a longer or grouped list: Smoothing, DF, Software.
- `SearchPicker.svelte`: a Select that searches the whole database, listing everything before you
  type, with trailing action rows like "Upload a measurement file".
- `Switch.svelte`: on or off. Given words, it's a row of its own whose words flip it ("Others
  relative to this"). In a Field, it's just the switch.
- `NumberInput.svelte`, `.field-box`: a box to type in. `SearchField.svelte`: every search box,
  with its icon and Escape to clear. The Library's also takes "/".
- `Scrubber.svelte`: a playback bar with the time so far under its start and the length under its
  end, so the times never wrap. The Player's.
- `InfoButton.svelte`: an (i) that opens a few paragraphs on what a setting does. Prefer saying it
  on hover in the setting's `title`; use an (i) only when it takes more than a line.

### Things that float

- `Popover.svelte`: what a click opens. A floating panel beside its button (`side="right"` past
  the side panel, `"below"` for menus) with a title row: `title` or a `heading` snippet, then
  `actions`, then the x. It closes on the x, a click outside or Escape. Its body is a stack of
  Fields, notes, dividers and an action row. Menus are Popovers with `closable={false}` holding
  `list-row`s.
- `HoverCard.svelte`: what resting on a row shows, right away, a `--margin` past the side panel,
  centered on the row, one at a time. A title row with the name, a `.note` sentence, a small
  graphic, a closing `.note`. One with `interactive` stays while the pointer is on it and pins
  once used, like a preset's settings.
- `Dialog.svelte`: a question that stops everything, in the middle of the window. An icon and
  heading, an optional aside, a stack body, and its answers at the end of the last row, the
  main one last and boxed, the rest quiet. Escape is the answer that changes nothing.
- Escape closes the innermost thing first. A search box in a popover clears on the first Escape,
  and the popover closes on the next.

### Icons

One set, in `web/src/app/ui/icons.ts`, drawn on a 16px grid with one stroke. 14px in rows and
quiet buttons, 15px in title-row actions, 16px for leads and the player. One icon means one thing
everywhere: `plus` adds, `trash` deletes, `close` closes or clears, `pencil` renames, `copy`
duplicates, `upload` brings a file in, `download` saves one out, `sliders` opens software
settings, `wand` is Auto EQ, `reset` puts filters back, `blind` is Blind ranking, `level` is
Level matched, `wave` is the live spectrum, `info` explains, `similar` finds close products,
`link` opens the source site, chevrons open and close, `fingerprint` marks a guessed DF, and
`file`, `microphone` and `trace` say where a file came from. Product kinds have their own
(`DEVICE_ICONS`).

## The graph

Over the graph, everything floats a `--margin` in from its edges. The buttons at the top right
are separate controls with the lit edge and a shadow, a `--gutter` apart. The legend is a compact
floating panel built like a column of pills: rows a pill tall (24px), touching, `--pill-inset`
inside a panel with `--radius-control` corners, so each row's corner nests in it. Its first
row's middle lines up with the buttons' middles. The graph runs to the side panel's edge.

The inspector shows only while the pointer is on a line. That line is drawn on top of the others,
cut out of them, and its legend row is shaded like it's hovered. A dot marks the spot, and a
pill-sized reading beside it gives a swatch, the level and the frequency. Off every line,
nothing shows. The graph doesn't name frequency regions.

Every grid line is one solid color, `--grid`, so crossings don't get brighter. Bounds are filled
with the panels' color under the curves, edged with 1px lines in `--panel-ring`, and carry the
grid themselves. Each curve takes the hue farthest from the others' in OKLab and keeps it, and
fades down to 0 dB under it. Every curve wider than 1px is cut out of the ones drawn before it.
A Library preview's curves are 1px lines in the preview's blue, faint (10%) to bright (80%) the
closer they keep to the average, which is a solid line in the same blue, cut out of them.

On the EQ graph, each filter is a short stub centered on its handle, and the picked one is drawn
edge to edge. The EQ curve sits at its true dB. With EQ and Before EQ are leveled against the
target the same way every time, so moving a filter never moves Before EQ.

The layers, bottom up: bands' fills and edges, the curves, then the line under the pointer and a
preview's average on top.
