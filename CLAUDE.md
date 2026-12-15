# 20kHz

A headphone measurement database, graph and auto EQ. Rust crates in `crates/`, the web app in
`web/` (Svelte 5, a WebGL graph, the solver in wasm).

## UI work

For any change to the web UI (a `.svelte` file, `theme.css`, words the user reads, or where a
button or setting lives), load the `ui` skill first and follow its workflow, including checking
the result in the browser with `uiAudit()` before saying it's done. The kit is described in
`docs/ui-system.md`. The Library and EQ screens are the examples to copy.

When the owner corrects something in the UI, write the rule into `.claude/skills/ui/SKILL.md`
(or a test in `web/src/app/ui/kit.test.ts`) in the same turn.

## Checks

In `web/`: `npm test` and `npx svelte-check --threshold warning`. The dev server is the `web`
entry in `.claude/launch.json`, on port 5173.

## Commits

Straight to `main`. The message is one paragraph of plain prose, its first sentence a summary.
No co-author or "generated with" lines.
