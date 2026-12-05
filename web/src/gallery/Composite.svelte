<script lang="ts" module>
	export type Alternates = {
		roundRadius: boolean;
		circleIcons: boolean;
	};
</script>

<script lang="ts">
	// A docked card and a floating panel built from the picks, so they can be judged together.
	// Each flag swaps in one alternate.
	let { alternates }: { alternates: Alternates } = $props();
	let lineUp = $state(true);
</script>

<!-- The ring and the question mark are one drawing, so they stay centered on each other at any
     zoom. A CSS border and a separate icon get rounded to pixels differently. -->
{#snippet question()}<svg viewBox="0 0 16 16" aria-hidden="true"
		><circle class="ring" cx="8" cy="8" r="7.5" /><g transform="translate(8 8) scale(0.6875) translate(-8 -8)"
			><path d="M6 6.05a2 2 0 1 1 2.9 1.8c-.6.3-.9.8-.9 1.5" /><circle cx="8" cy="11.75" r="0.4" /></g
		></svg
	>{/snippet}
{#snippet plus()}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>{/snippet}
{#snippet dots()}<svg viewBox="0 0 16 16" aria-hidden="true" class="filled"><circle cx="3.5" cy="8" r="1.3" /><circle cx="8" cy="8" r="1.3" /><circle cx="12.5" cy="8" r="1.3" /></svg>{/snippet}
{#snippet cross()}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>{/snippet}
<!-- The label sits inside the box, before the value. -->
{#snippet numberField(label: string, value: string, unit = '')}
	<label class="inline-field"><span class="inline-label">{label}</span><input {value} />{#if unit}<span class="unit unit-symbol">{unit}</span>{/if}</label>
{/snippet}
{#snippet selectField(label: string, choices: string[])}
	<label class="inline-field"><span class="inline-label">{label}</span><select>{#each choices as choice (choice)}<option>{choice}</option>{/each}</select></label>
{/snippet}
{#snippet title(text: string, help = true)}
	<span class="title"><span class="caps">{text}</span>{#if help}<button class="help" aria-label="About {text}">{@render question()}</button>{/if}</span>
{/snippet}

<div class="composite" class:round={alternates.roundRadius} class:circle-icons={alternates.circleIcons}>
	<section class="surface">
		<header class="head">
			{@render title('Curves')}
			<span class="count">3</span>
			<div class="icons">
				<button aria-label="Add">{@render plus()}</button>
				<button aria-label="More">{@render dots()}</button>
				<button aria-label="Close">{@render cross()}</button>
			</div>
		</header>
		<div class="body">
			<ul class="rows">
				<li class="fake-hover"><span class="swatch" style:--swatch="var(--curve-1)"></span><span class="tag">c1</span><span class="name">Sennheiser HD 650</span><span class="badge accent">EQ</span></li>
				<li class="selected"><span class="swatch" style:--swatch="var(--curve-2)"></span><span class="tag">c2</span><span class="name">Harman 2018</span><span class="badge">target</span></li>
				<li><span class="swatch" style:--swatch="var(--curve-3)"></span><span class="tag">c3</span><span class="name">Moondrop Blessing 3</span></li>
			</ul>
			<fieldset>
				<legend>{@render title('Adjust')}</legend>
				<div class="pair">
					{@render numberField('Bass', '+2.0', 'dB')}
					{@render numberField('Treble', '-1.5', 'dB')}
				</div>
			</fieldset>
			<div class="inset">
				<h4 class="section">{@render title('Display')}</h4>
				<div class="segmented">
					<button aria-pressed="true">After EQ</button>
					<button aria-pressed="false">EQ curve</button>
				</div>
				{@render selectField('Smoothing', ['1/6 octave', '1/3 octave', 'Psychoacoustic'])}
				<button class="toggle" aria-pressed={lineUp} onclick={() => (lineUp = !lineUp)}>Line up at 0 <span class="unit-symbol">dB</span></button>
			</div>
		</div>
		<footer class="foot">
			<button>Save</button>
			<button class="primary">EQ this</button>
			<button class="danger">Remove</button>
		</footer>
	</section>

	<section class="surface floating">
		<header class="head">
			<span class="panel-name">Filter 3</span>
			<div class="icons">
				<button aria-label="Close">{@render cross()}</button>
			</div>
		</header>
		<div class="body">
			<fieldset>
				<legend>{@render title('Limits')}</legend>
				<div class="pair">
					{@render numberField('Min', '20', 'Hz')}
					{@render numberField('Max', '20000', 'Hz')}
				</div>
				<div class="pair">
					{@render numberField('Q min', '0.5')}
					{@render numberField('Q max', '6')}
				</div>
			</fieldset>
		</div>
		<footer class="foot">
			<button>Every filter</button>
			<button class="danger">Remove</button>
		</footer>
	</section>
</div>

<style>
	/* Every size and space comes from these, so one change reaches every panel. */
	.composite {
		/* Space inside a panel's edge. Boxes like rows and fieldsets start here, and text and
		   controls start one more step in. */
		--pad: 6px;
		--row: 24px;
		/* Between anything stacked: rows of a list, a fieldset, a section, a field. Also the space
		   at the top and bottom of a panel's body. */
		--space-stack: 8px;
		/* Between things side by side. */
		--space-inline: 8px;
		--fieldset-pad: 12px;
		--legend-gap: 6px;
		/* As tall as the help button beside the title. */
		--legend-height: 16px;
		--r-small: 5px;
		--pill-height: 16px;
		/* The row's height less its two borders, split above and below the pill. */
		--pill-inset: calc((var(--row) - 2px - var(--pill-height)) / 2);
		/* A softer accent for outlines, so a selected box doesn't look like it bulges. */
		--selected-border: color-mix(in srgb, var(--accent) 50%, transparent);
		--r: 8px;
		--r-card: 14px;
		--caps-size: 10.5px;
		--title-size: 12.5px;
		/* Every line: panel edges, dividers, fieldsets, section rules and control borders. */
		--line: var(--border);
		/* Three backgrounds. A for a panel's header and footer, B for its body, and C for anything
		   you can click or type in. A control is always one step darker than what it sits on, so in
		   a header or footer it takes B. */
		--background-a: var(--card-lifted);
		--background-b: var(--card);
		--background-c: var(--panel);
		--field: var(--background-c);
		--field-hover: color-mix(in srgb, var(--text) 7%, var(--field));
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: 16px;
		font-size: var(--text-detail);
	}
	.composite.round {
		--r-small: 8px;
		--r: 14px;
		--r-card: 22px;
	}

	svg {
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	svg.filled {
		fill: currentColor;
		stroke: none;
	}

	/* One look for every button and field. */
	button,
	input,
	select {
		border: 1px solid var(--line);
		border-radius: var(--r);
		background: var(--field);
		color: var(--text);
	}
	button:hover,
	select:hover {
		background: var(--field-hover);
	}

	/* Titles */
	.title {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	/* Trimmed to the capitals, so centering lines up the letters themselves with the help
	   button, not the room kept below for descenders. */
	.caps {
		text-box: trim-both cap alphabetic;
		color: var(--faint);
	}
	/* Anything fixed is in small caps: titles, labels, button text and badges. Anything that can
	   change, like names and values, keeps its case. */
	.caps,
	.inline-label,
	.segmented button,
	.foot button,
	.toggle,
	.badge {
		font-size: var(--caps-size);
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	/* Unit symbols keep their case, so dB never reads DB. */
	.unit-symbol {
		text-transform: none;
	}
	/* A panel's own title is the first thing to read, so it's bigger and brighter. */
	.head .caps,
	.panel-name {
		font-size: var(--title-size);
		font-weight: 600;
		color: var(--text);
	}
	.head .caps {
		letter-spacing: 0.06em;
	}
	.help {
		display: grid;
		width: 16px;
		height: 16px;
		padding: 0;
		border: none;
		background: transparent;
		color: var(--muted);
	}
	.help:hover {
		background: transparent;
		color: var(--text);
	}
	.help svg {
		width: 16px;
		height: 16px;
	}
	.help .ring {
		fill: var(--field);
		stroke: var(--line);
		stroke-width: 1;
	}
	.help:hover .ring {
		fill: var(--field-hover);
	}
	.count,
	.tag,
	.unit {
		color: var(--faint);
		font-size: var(--text-small);
	}
	/* Digits are as tall as capitals, so the count centers like the title beside it. */
	.count {
		text-box: trim-both cap alphabetic;
	}

	/* Docked and floating panels share one surface, header, body and footer. */
	.surface {
		flex: 1 1 290px;
		max-width: 320px;
		display: flex;
		flex-direction: column;
		background: var(--background-b);
		border: 1px solid var(--line);
		border-radius: var(--r-card);
		box-shadow: 0 6px 20px rgb(0 0 0 / 0.35);
		overflow: hidden;
	}
	.surface.floating {
		flex-basis: 250px;
		max-width: 280px;
		box-shadow: 0 12px 30px rgb(0 0 0 / 0.4);
	}
	.head,
	.foot {
		display: flex;
		align-items: center;
		gap: var(--space-inline);
		padding: var(--pad);
		background: var(--background-a);
		--field: var(--background-b);
	}
	.head {
		padding-left: calc(var(--pad) * 2);
		border-bottom: 1px solid var(--line);
	}
	.foot {
		border-top: 1px solid var(--line);
	}
	/* Above and below, the body keeps the same space as between the things stacked in it. */
	.body {
		display: flex;
		flex-direction: column;
		gap: var(--space-stack);
		padding: var(--space-stack) var(--pad);
	}

	/* Icon buttons */
	.icons {
		display: flex;
		gap: 4px;
		margin-left: auto;
	}
	.icons button {
		display: grid;
		place-items: center;
		width: var(--row);
		height: var(--row);
		padding: 0;
		color: var(--muted);
	}
	.icons button:hover {
		color: var(--text);
	}
	.circle-icons .icons button {
		border-radius: 50%;
		corner-shape: round;
	}

	/* Rows share columns, so the tag column is as wide as the widest tag and every gap is the
	   same: swatch, tag, name, then any pill. */
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: auto max-content minmax(0, 1fr) auto;
		row-gap: var(--space-stack);
	}
	.rows li {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		align-items: center;
		column-gap: var(--space-inline);
		height: var(--row);
		/* Less the border, so the text inside lines up with the titles. */
		padding: 0 calc(var(--pad) - 1px);
		border: 1px solid var(--line);
		border-radius: var(--r);
		background: var(--field);
	}
	.rows .fake-hover {
		background: var(--field-hover);
	}
	.swatch {
		width: 12px;
		border-top: 2.5px solid var(--swatch);
	}
	.badge {
		grid-column: 4;
		justify-self: end;
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* Badges are outlined pills. In a row, the space above, below and to the right of one is the
	   same, so it sits evenly in the row's corner. */
	.rows li:has(.badge) {
		padding-right: var(--pill-inset);
	}
	.badge {
		--tone: var(--muted);
		flex: none;
		display: inline-flex;
		align-items: center;
		height: var(--pill-height);
		padding: 0 7px;
		border-radius: 999px;
		corner-shape: round;
		border: 1px solid color-mix(in srgb, var(--tone) 50%, transparent);
		font-size: 9.5px;
		color: var(--tone);
	}
	.badge.accent {
		--tone: var(--accent);
	}

	/* Fieldset. Its radius is the panel's minus the padding around it, so the corners run
	   parallel. */
	fieldset {
		margin: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-stack);
		/* The top line runs through the legend's middle, so the space under the line matches the
		   padding on the other sides. */
		padding: calc(var(--fieldset-pad) - var(--legend-height) / 2) var(--fieldset-pad) var(--fieldset-pad);
		border: 1px solid var(--line);
		border-radius: max(var(--r), calc(var(--r-card) - var(--pad)));
	}
	/* Like a panel's title, the legend's text lines up with the text inside the boxes below it. */
	legend {
		height: var(--legend-height);
		padding: 0 var(--legend-gap);
		line-height: var(--legend-height);
	}

	.inset {
		display: flex;
		flex-direction: column;
		gap: var(--space-stack);
	}

	/* Section title */
	/* Text outside a box sits one padding in, level with the text inside boxes. */
	.section {
		display: flex;
		align-items: center;
		gap: var(--space-inline);
		margin: 0;
		padding: 0 var(--pad);
		font-weight: 400;
	}
	.section::after {
		content: '';
		flex: 1;
		border-top: 1px solid var(--line);
	}

	/* Two fields side by side. */
	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-inline);
	}

	/* Label D: the label sits inside the box, before the value. */
	/* On the text baseline, since the small caps label is smaller than the value. */
	.inline-field {
		display: flex;
		align-items: baseline;
		gap: var(--space-inline);
		min-width: 0;
		height: var(--row);
		padding: 0 calc(var(--pad) - 1px);
		border: 1px solid var(--line);
		border-radius: var(--r);
		background: var(--field);
	}
	.inline-field:focus-within {
		border-color: var(--accent);
	}
	.inline-label {
		flex: none;
		color: var(--faint);
	}
	.inline-field input,
	.inline-field select {
		flex: 1;
		min-width: 0;
		height: 100%;
		min-height: 0;
		padding: 0;
		border: none;
		border-radius: 0;
		background: transparent;
		outline: none;
	}
	.inline-field input {
		text-align: right;
	}
	.inline-field select:hover {
		background: transparent;
	}

	/* Segmented: one field-colored control. Each option is full height, and the picked one's
	   accent outline sits on the control's own border. */
	.segmented {
		display: inline-flex;
		align-self: flex-start;
		height: var(--row);
		/* The app's old global .segmented style pads it. The rework removes that. */
		padding: 0;
		gap: 0;
		border: 1px solid var(--line);
		border-radius: var(--r);
		background: var(--field);
	}
	.segmented button {
		height: var(--row);
		margin: -1px 0;
		padding: 0 10px;
		border-color: transparent;
		background: transparent;
		color: var(--muted);
		white-space: nowrap;
	}
	.segmented button:first-child {
		margin-left: -1px;
	}
	.segmented button:last-child {
		margin-right: -1px;
	}
	.segmented button:hover {
		background: transparent;
		color: var(--text);
	}
	/* Anything picked or on: a soft accent outline with a tinted fill. */
	.rows .selected,
	.segmented button[aria-pressed='true'],
	.toggle[aria-pressed='true'] {
		border-color: var(--selected-border);
		background: var(--selected);
	}
	.segmented button[aria-pressed='true'],
	.toggle[aria-pressed='true'] {
		color: var(--accent);
	}

	/* A toggle is a button that stays on. On, it takes the accent outline, with no fill. */
	.toggle {
		align-self: flex-start;
		color: var(--muted);
	}

	/* Text buttons */
	.foot button,
	.toggle {
		height: var(--row);
		padding: 0 10px;
	}
	/* The main action: accent text, with the usual border since nothing is picked. */
	.primary {
		color: var(--accent);
	}
	.danger {
		color: var(--danger);
	}
	.foot .danger {
		margin-left: auto;
	}
</style>
