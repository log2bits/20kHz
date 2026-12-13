# The UI system

Every screen is built from a few pieces whose sizes all come from four numbers. A component
never picks its own padding, margin, gap, height or corner radius: it says what it is, and the
piece it uses sets the geometry. `npm test` checks this (`web/src/app/ui/geometry.test.ts`), so
a new panel or button can't drift.

Picked in Round 21 of the design canvas, option B, "Balanced".

## The numbers

| Token | Value | What it is |
|---|---|---|
| `--control` | 32px | The height of every control and row: buttons, fields, dropdowns, switches' rows, list rows, menu items, legend rows, titles. |
| `--gutter` | 8px | From a panel's edge to the boxes in it. |
| `--gap` | 4px | Between boxes stacked or set side by side: rows, fields, buttons. |
| `--group` | 16px | Between groups of boxes, like a panel's sections. |
| `--inset` | 12px | From a box's edge to its text. Text in boxes and titles over them all start here, so text lines up in one column. |
| `--indent` | 16px | Each level a nested row's text moves in. The row's box doesn't move. |
| `--icon-gap` | 8px | Between an icon and its text inside a box. |
| `--margin` | 8px | From the window's edge to a panel, and from the graph's edge to what floats on it. |
| `--line` | 20px | The line height of text that wraps. |
| `--paragraph` | 8px | Between paragraphs of a note. |
| `--caption` | 24px | The height of a caption row, like "Measured by". |

The corners follow from those, so they always nest:

| Token | Value | Rule |
|---|---|---|
| `--radius-control` | 12px | Controls and rows. |
| `--radius-panel` | 20px | `--radius-control + --gutter`. A row sits `--gutter` in from a panel's edge, so their curves share a center. |
| `--radius-pill` | 8px | `--radius-control - --pill-inset`. A pill sits `--pill-inset` (4px) inside its control, like the picked choice in a switch. |

A pill or circle is `999px` or `50%`. Nothing else picks a radius.

## The surfaces

Four shades, each one job. Hover is a see-through overlay, so it works on any of them.

| Level | Token | For |
|---|---|---|
| 0 | `--surface-0` | The page and the graph. Nothing else. |
| 1 | `--surface-1` | Panels: the sidebar, popovers, menus, hover cards, the legend, the graph's corner bar. |
| 2 | `--surface-2` | Controls inside panels: fields, buttons, dropdowns, switches. |
| 3 | `--surface-3` | Whatever is picked. |

Every box has the lit edge: a faint ring and a lighter line along its top (`--edge`). A control
on a panel is too close in shade for the top line, so a panel sets its controls to the plain
ring. A picked box keeps only the top line.

## The pieces

Classes in `web/src/app/theme.css`, under "The kit". Use them; don't restyle them.

- `.panel`: a level 1 card, `--radius-panel`, `--gutter` padding, its children `--group`
  apart (a leading `.title-row` sits only `--gap` above what follows). `.panel.floating` adds
  the shadow, for anything over the page. `.panel.tight` puts its children `--gap` apart, for
  menus.
- `.side-panel`: with `.panel`, the column beside the rail. It sits `--margin` from the
  window's top and bottom, and the graph runs to its edge.
- `.stack`: a column, its boxes `--gap` apart. `.inline`: a row of boxes `--gap` apart. `.end`
  pushes a box to the end of its row.
- `.list-row`: one line of a list, menu or legend, `--control` tall, its text at `--inset`.
  `.picked` is level 3, `.hovered` (or a `button.list-row` under the pointer, or `.action`)
  gets the hover overlay. Nested rows set `--depth: 1`, `2`, ... so their text moves in by
  `--indent` while their box stays put. Inside: `.label` (ellipsis) and `.hint` (a quiet
  second line). A `.control` in a row stands as tall as the row.
- `.title-row`: a title over a group, a row's height, its text at `--inset`. `.aside` is quiet.
  Its actions go in `.end`.
- `.caption-row`: a quiet small label over rows, like "Measured by", `--caption` tall.
- `.note`: text that says more, lines `--line` apart, its text at `--inset`. Paragraphs in one
  are `--paragraph` apart.
- `.value`: plain text where a control would be, like a reading in a field, lined up with the
  controls' text.
- `.divider`: a hairline between groups of rows.
- `.control`: a level 2 box: a button or a dropdown. `.primary` is the one main action,
  `.quiet` has no box until hovered, `.square` is an icon button, `.picked` is level 3.
  `.field-box` is a box to type in.
- `.pills`: a control holding pills, like a switch between choices. Each `.pill` is
  `--radius-pill` and `--pill-inset` in.
- `.bare-icon`: an icon with no box, at a row's end.
- `Switch.svelte`: an on/off setting, a `.pills` pair at the row's end: an x and a tick, the
  picked one's highlight sliding between them. Given words, clicking them flips it.
- `Field.svelte`: a setting's name and its control on one row. `--field-label-width` (96px)
  sets the name column; a panel may set its own.
- `Section.svelte`: a group in a panel: a `.title-row`, then its rows a gap apart.
- `Popover.svelte`: a `.panel.floating` with a title row holding `title` (or a `heading`
  snippet), its `actions` and the x.

Over the graph, everything floats a `--margin` in from its edges. The buttons at the top right
are separate controls, each with the lit edge and a shadow, a `--gutter` apart. The legend is a
compact floating panel built like a column of pills: rows as tall as a pill (24px), touching,
`--pill-inset` inside a panel with `--radius-control` corners, so each row's `--radius-pill`
corner nests in it. Its first row's middle is a control's middle, so it lines up with the
buttons. The graph runs to the side panel's edge.

The inspector shows only while the pointer is on a line. That line is drawn bolder and on top
of the others, on a 3px knockout of the plot's own color, so it cuts through them, and its
legend row is shaded like it's hovered. A dot marks the spot,
and a pill-sized reading beside it (24px, `--radius-pill`, level 1 with the lit edge) gives a
swatch, the level and the frequency. Off every line, nothing shows.

Bounds are filled with the panels' color, under the curves, and edged with 1px lines in
`--panel-ring`, the panel outline as it shows, also under the curves. The fill is opaque, so it
carries the grid itself: its shader draws the same 1px grid lines, in `--panel-ring`. Hovering
their legend row makes the edges the text color and a little wider. Their swatch is a small
piece of the graph: black, with a panel-colored strip edged the same way.

The graph is drawn in layers for this: bands' fills and edges, the curves, then the line
under the pointer and the preview's average on top of everything.

A Library preview's curves are 1px lines in the preview's blue, no brighter where they overlap.
Each is faint, 10%, and brighter, up to 80%, the closer it keeps to the average. How close is measured
in spreads: at each frequency, its distance from the average over the curves' standard
deviation there, as a root mean square across frequencies. So a curve that stays inside a wide
crowd is still bright. The average is a
solid line in the same blue, cut out of them.

Every grid line is one solid color, `--grid`, so crossings don't get brighter. The graph doesn't name frequency regions. Every curve wider than 1px is cut out
of the curves drawn before it, with a 2px gap each side as solid as the curve. The 1px ones,
like a preview's crowd, aren't. A curve marked `knockout`, like the Library preview's average
or the measurement picked out of it, is drawn the same way as the line under the pointer: on
top of everything, cut out of all of it.

Code that places things itself, like the legend (drawn in SVG so a saved picture has it) or a
popover beside its button, reads the same numbers from `web/src/app/ui/geometry.ts`. The
check keeps that file in step with the tokens.

The gallery (`npm run dev`, then `/gallery.html`) shows every piece in both themes.

## The check

`geometry.test.ts` reads every component's `<style>` and fails on:

- padding, margin, gap or inset set to anything but a token, `0`, `auto` or a `calc()` of
  tokens
- a corner radius that isn't a radius token, `50%` or `999px`
- a font size that isn't a type token
- a line height that isn't `--line`, `--control`, `1` or `normal`
- any other size in pixels that isn't a multiple of 4, other than a 1px or 2px line

`theme.css`'s kit is the one place raw pixels are allowed, since that's where the numbers live.
