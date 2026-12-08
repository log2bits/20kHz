# UI redesign

The current UI grew one feature at a time, and it shows. Settings hide three popups deep (Filters, then Advanced, then Parameters). The device picker and Export sit in the top bar but only matter to the EQ. A curve's popup mixes what the curve is, how it's drawn and what it's for. There are two ways to add a curve, the search box and the Curves panel's + popup, and they don't offer the same things. The whole layout changes shape when the EQ turns on.

This plan starts from what people do with the app, puts every current and planned feature somewhere on purpose, and builds it all from a few shared pieces. The look came from a UI example page that has since been removed.

## What people come to do

1. **Compare.** Find headphones and targets, put them on one graph, line them up and see how they differ.
2. **EQ.** Fit filters that move one curve toward a target, inside what a real device can do.
3. **Tune.** Move, pin and re-solve filters by hand.
4. **Take it home.** Export to an EQ app, share a link, save the project.
5. **Listen** (planned). Hear the EQ, A/B it at matched loudness, run a tone sweep.

Each task gets one home. Anything that changes a curve lives with the curve. Anything that changes the EQ lives with the EQ. Anything that changes the drawing lives with the graph.

## Layout

Desktop has three docked panels and two thin bars.

```
+----------------------------------------------------------------------+
| logo  [ project v ]  [ Search or add a curve...              / ]  ? o |  top bar
+--------------+---------------------------------------+---------------+
| CURVES    +  | HD 650 to Harman 2018         [v] [s] | EQ          x |
|              | from Crinacle on a 5128               |               |
| c1 HD 650 EQ |                                       | GOAL          |
| c2 Harman  T |              graph                    | DEVICE        |
| c3 ...       |                                       | FILTERS  4/10 |
|              |                                       | RESULT        |
|              | [AFTER EQ|EQ CURVE|FILTERS] [views v] |               |
|              +---------------------------------------+ [EXPORT]      |
|              | listen bar (planned)                  |               |
+--------------+---------------------------------------+---------------+
| status :: solved in 84 ms                          12,345 products    |  status bar
+----------------------------------------------------------------------+
```

- **The EQ panel is always there.** With nothing to EQ it shows one line and a button, "EQ c1 to c2", built from the same guess the graph's EQ button makes now. The layout never jumps when the EQ turns on, and new users can see the EQ exists. Its x collapses it to a strip at the edge.
- **The graph stays in the middle** and takes whatever room is left.
- **Phones** stack it: the graph on top, then one panel at a time, picked by tabs along the bottom (Curves, EQ, Listen).

## The panel system

Every box is one `Panel` component, docked or floating. A panel has a header (title, help, count, icon buttons), a body of sections, and an optional footer. Only the header and footer get the lifted background.

- **Docked panels** sit in the layout: Curves, Graph and EQ.
- **Floating panels** open from a button. They can be dragged by the header, they remember where they were, and there can be several open at once. A panel never opens another panel inside itself. It opens a sibling instead. That kills the three-deep nesting.
- **Sections** are the titled boxes (fieldsets) and titled rules from the example, each with an optional help button.
- **Fields** are the controls from the example: number with unit, dropdown, segmented choice, toggle, text, file, and rows. All 24px tall, with the label inside the box.

Simple panels and sections are written as data, a typed `PanelSpec`, and drawn by one renderer. A field in a spec names its label, its value, how to change it, its unit, its help, and when it's shown or disabled. Panels with custom pieces (the graph, the filter list, the search results) use the same `Panel` and section components with their own content. So the device settings, fit settings, curve settings and export are mostly data, and changing how a field looks changes it everywhere.

Help text moves out of the markup into one file keyed by id, so a spec can point at it and the help reads the same wherever it shows.

## Where everything goes

**Now** means it's in the app today. **Planned** comes from `APP_SPEC.md` and the Planned notes in the UI.

### Top bar

| Feature | Status | Notes |
| --- | --- | --- |
| Search the database, targets, bounds and DF curves | Now | Stays the one way to add things |
| Product view with every measurement, add one or the average | Now | Opens inside the search results, as now |
| Upload a curve file, or two for left and right | Now | An "Add from" row at the bottom of the results |
| New expression | Now | Moves here from the Curves + popup |
| Upload bounds (upper and lower) | Now | Moves here, opens a small floating panel |
| Load a squig.link URL | Planned | Same row |
| Trace a graph image | Planned | Same row, opens a full-size floating panel |
| Project menu: new, open, save, import and export a project file, share link | Planned | Replaces nothing yet. Share link and saved projects land here |
| Dev examples | Now | Moves into the project menu, dev builds only |
| About, help and the DF explainer page | Now | The ? button |
| Theme | Now | Icon button, as now |
| Device picker, Export | Now | Move to the EQ panel |

The Curves panel's + just focuses the search box, so there's one place to add from.

### Curves panel (docked)

Each row is swatch, tag, name, pills, then the settings button, as in the example. Clicking the swatch cycles solid, faint and hidden. Clicking the name picks the line on the graph. Pills show the curve's role (EQ, TARGET, FLAT), a DF warning, and L/R when it has both channels.

The settings button opens that curve's floating panel. It's titled with the curve's name and has four sections.

| Section | What's in it | Status |
| --- | --- | --- |
| Role | One segmented choice: None, EQ this, Target, Flat reference. Replaces three separate buttons | Now |
| Source | Name, link to where it was published, measurer, rig, date, IEM or over-ear, pads or tips, what the parser found and its warnings | Name, link and parser notes now. The rest planned |
| Fix the parse | Pick the columns and units by hand | Planned |
| Channels | Left, right or average, average in dB or power, and the imbalance | Planned |
| Drawing | Measured on (DF) with the guess and its sureness, smoothing, line up at 0 dB | Now |
| Adjust | Bass, tilt, treble and ear gain knobs, paste a squig.link link. This is the target builder | Now |
| Convert to another rig | Swap one DF for another | Planned |
| Expression | The formula and its error, for expression curves only | Now |
| History | What made this curve, with undo | Planned |

The footer has Sounds like (opens the Similar panel beside it, not inside it), Save as text, and Remove.

### Graph panel (docked)

| Feature | Status | Where |
| --- | --- | --- |
| Title and credit line (source, measurer, rig) | Now | Header |
| Save as PNG or SVG | Now | Header icon, a small menu instead of a popup |
| Lines to draw: after EQ, EQ curve, each filter | Now | Segmented toggles under the graph |
| Flat reference chip | Now | Under the graph, removable |
| Hover readout, pick a line, drag, scroll and double-click handles | Now | Unchanged |
| The picked filter's knobs beside its handle | Now | Becomes a small floating panel, same look as the rest |
| Extra views: difference from the target, position in the bounds, filter breakdown, knockout chart | Planned | A Views menu in the header. Each one stacks as a smaller graph under the main one, sharing the frequency axis and hover |
| Several measurements of one model drawn as a spread | Planned | A band, like bounds |

### EQ panel (docked)

Top to bottom, in the order you'd set it up.

| Section | What's in it | Status |
| --- | --- | --- |
| Goal | EQ curve and target pickers. The target is a curve, a target or another headphone. Bounds are only for comparing. Fit as measured or estimated. Per ear | Pickers and fit choice now. Per ear planned |
| Device | Device or app picker, with an Edit button that opens the Device panel | Now |
| Filters | The compact list with pins, + to add, Re-solve, Unpin all. A Table button opens the full table as a floating panel | Now |
| Result | Error and outside percent before and after, preamp, volume change, preference score | Score planned. The rest now |
| Footer | Export (primary), Add result as a curve | Now |

Floating panels it opens:

| Panel | What's in it | Status |
| --- | --- | --- |
| Device | Most filters, type limits, every filter's range, sample rate, preamp, cuts only, import and save as JSON, graphic EQ devices | Graphic EQ planned |
| Fit settings | Fit from and up to, shelf split, peak and shelf Q ranges, seed, volume mode, weighting curve | Weighting planned |
| Filter table | Reorder, type, frequency, gain and Q knobs, knockout, pin, per-filter limits, remove | Now |
| Filter limits | One filter's ranges, or set them on all | Now, opens beside the table instead of inside it |
| Numbers | The full stats list and solve time | Now |
| Import preset | Paste or upload a preset | Now |
| Export | Formats, copy, download | Now |

Fit settings open from a gear in the Goal section's title, not from a separate Advanced popup. Advanced goes away.

### Listen bar (planned)

A strip under the graph, closed by default. Track picker (built-in and uploaded), play, A/B between EQs or bypass with level matching, ABX, and a tone generator. Clicking a frequency in the generator adds a filter there.

### Status bar

Status and solve time on the left, database totals on the right, as now.

## Interaction rules

- Every control is 24px tall with the same radius, border and fill rules as the example.
- Anything fixed is in small caps. Names and values keep their case.
- Picked things get the soft accent outline and fill. Segmented choices slide.
- Disabled things fade to 45% and say why on hover.
- Every section title can have a help button. Help text lives in one file.
- No popup inside a popup. Panels open side by side.
- Floating panels close with Escape or their x, and remember where they were dragged.

## Build order

1. Tokens from the example into `app.css`, and the shared field components.
2. `Panel` docked and floating, with dragging, plus the section and the help registry.
3. `PanelSpec` and its renderer.
4. The three docked panels and the top bar on the new pieces, in the new layout.
5. The floating panels: curve, device, fit settings, filter table, filter, export, import, similar.
6. Delete the old pieces: `FloatingPanel`, the global `.segmented`, `.card-head`, `.icon-button` and the old field styles.
7. Phones.

Planned features keep their place in this plan, so each one is a new section or panel when it's built, not a rearrangement.
