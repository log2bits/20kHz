<script lang="ts" module>
	export type Alternates = {
		shadedFooter: boolean;
		roundRadius: boolean;
		circleIcons: boolean;
		fullHeightCheckbox: boolean;
		labelInside: boolean;
		normalCaseButtons: boolean;
	};
</script>

<script lang="ts">
	// A docked card and a floating panel built from the picks, so they can be judged together.
	// Each flag swaps in one alternate.
	let { alternates }: { alternates: Alternates } = $props();
</script>

{#snippet question()}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 5.7a2 2 0 1 1 2.9 1.8c-.6.3-.9.8-.9 1.5" /><circle cx="8" cy="11.4" r="0.4" /></svg>{/snippet}
{#snippet plus()}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>{/snippet}
{#snippet dots()}<svg viewBox="0 0 16 16" aria-hidden="true" class="filled"><circle cx="3.5" cy="8" r="1.3" /><circle cx="8" cy="8" r="1.3" /><circle cx="12.5" cy="8" r="1.3" /></svg>{/snippet}
{#snippet cross()}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>{/snippet}
<!-- A label above its box, or inside it before the value. -->
{#snippet numberField(label: string, value: string, unit = '')}
	{#if alternates.labelInside}
		<label class="inline-field"><span class="inline-label">{label}</span><input {value} />{#if unit}<span class="unit">{unit}</span>{/if}</label>
	{:else}
		<label class="field"><span class="label">{label}</span><span class="box"><input {value} />{#if unit}<span class="unit">{unit}</span>{/if}</span></label>
	{/if}
{/snippet}
{#snippet selectField(label: string, choices: string[])}
	{#if alternates.labelInside}
		<label class="inline-field"><span class="inline-label">{label}</span><select>{#each choices as choice (choice)}<option>{choice}</option>{/each}</select></label>
	{:else}
		<label class="field"><span class="label">{label}</span><select>{#each choices as choice (choice)}<option>{choice}</option>{/each}</select></label>
	{/if}
{/snippet}
{#snippet title(text: string, help = true)}
	<span class="title"><span class="caps">{text}</span>{#if help}<button class="help" aria-label="About {text}">{@render question()}</button>{/if}</span>
{/snippet}

<div class="composite" class:shaded-footer={alternates.shadedFooter} class:round={alternates.roundRadius} class:circle-icons={alternates.circleIcons} class:full-checkbox={alternates.fullHeightCheckbox} class:normal-case={alternates.normalCaseButtons}>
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
				<label class="check"><input type="checkbox" checked /> Line up at 0 dB</label>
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
			{@render title('Filter 3', false)}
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
		/* Between stacked things in a panel: a list, a fieldset, a section, a field. */
		--space-stack: 12px;
		/* Between rows of a list. */
		--space-list: 4px;
		/* Between a label and its control. */
		--space-label: 4px;
		/* Between things side by side. */
		--space-inline: 8px;
		--fieldset-pad: 12px;
		--legend-gap: 6px;
		--r-small: 5px;
		--r: 8px;
		--r-card: 14px;
		--caps-size: 10.5px;
		/* Everything you can click or type in. */
		--field: var(--panel);
		--field-hover: color-mix(in srgb, var(--text) 7%, var(--panel));
		--header-shade: color-mix(in srgb, var(--text) 5%, transparent);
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
		border: 1px solid var(--border);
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
	.caps {
		font-size: var(--caps-size);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--faint);
	}
	.help {
		display: grid;
		place-items: center;
		width: 16px;
		height: 16px;
		padding: 0;
		border-radius: 50%;
		corner-shape: round;
		color: var(--muted);
	}
	.help svg {
		width: 11px;
		height: 11px;
	}
	.count,
	.tag,
	.unit {
		color: var(--faint);
		font-size: var(--text-small);
	}

	/* Docked and floating panels share one surface, header, body and footer. */
	.surface {
		flex: 1 1 290px;
		max-width: 320px;
		display: flex;
		flex-direction: column;
		background: var(--card);
		border: 1px solid var(--grid);
		border-radius: var(--r-card);
		box-shadow: 0 6px 20px rgb(0 0 0 / 0.35);
		overflow: hidden;
	}
	.surface.floating {
		flex-basis: 250px;
		max-width: 280px;
		border-color: var(--border);
		box-shadow: 0 12px 30px rgb(0 0 0 / 0.4);
	}
	.head,
	.foot {
		display: flex;
		align-items: center;
		gap: var(--space-inline);
		padding: var(--pad);
	}
	.head {
		padding-left: calc(var(--pad) * 2);
		border-bottom: 1px solid var(--grid);
		background: var(--header-shade);
	}
	.foot {
		border-top: 1px solid var(--grid);
	}
	.shaded-footer .foot {
		background: var(--header-shade);
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: var(--space-stack);
		padding: var(--pad);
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

	/* Rows */
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-list);
	}
	.rows li {
		display: flex;
		align-items: center;
		gap: var(--space-inline);
		height: var(--row);
		/* Less the border, so the swatch lines up with the titles. */
		padding: 0 calc(var(--pad) - 1px);
		border: 1px solid transparent;
		border-radius: var(--r);
	}
	.rows .fake-hover {
		background: var(--hover);
	}
	.rows .selected {
		border-color: var(--accent);
	}
	.swatch {
		flex: none;
		width: 12px;
		border-top: 2.5px solid var(--swatch);
	}
	.tag {
		width: 1.6em;
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* Badges */
	.badge {
		--tone: var(--muted);
		flex: none;
		display: inline-flex;
		align-items: center;
		height: 18px;
		padding: 0 6px;
		border: 1px solid color-mix(in srgb, var(--tone) 45%, transparent);
		border-radius: var(--r-small);
		font-size: 10px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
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
		padding: 2px var(--fieldset-pad) var(--fieldset-pad);
		border: 1px solid var(--border);
		border-radius: max(var(--r), calc(var(--r-card) - var(--pad)));
	}
	/* The legend's text lines up with what's inside the fieldset. */
	legend {
		padding: 0 var(--legend-gap);
		margin-left: calc(var(--legend-gap) * -1);
	}

	/* Text and controls outside a box sit one padding further in than boxes. */
	.inset {
		display: flex;
		flex-direction: column;
		gap: var(--space-stack);
		padding: 0 var(--pad);
	}

	/* Section title */
	.section {
		display: flex;
		align-items: center;
		gap: var(--space-inline);
		margin: 0;
		font-weight: 400;
	}
	.section::after {
		content: '';
		flex: 1;
		border-top: 1px solid var(--grid);
	}

	/* Fields: a small caps label above its control */
	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-inline);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-label);
		min-width: 0;
	}
	.label {
		font-size: 10px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--faint);
	}
	.box {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.box input {
		flex: 1;
		min-width: 0;
		height: var(--row);
		padding: 0 8px;
	}
	select {
		align-self: flex-start;
		min-height: var(--row);
	}

	/* Label D: the label sits inside the box, before the value. */
	.inline-field {
		display: flex;
		align-items: center;
		gap: var(--space-inline);
		min-width: 0;
		height: var(--row);
		padding: 0 8px;
		border: 1px solid var(--border);
		border-radius: var(--r);
		background: var(--field);
	}
	.inline-field:focus-within {
		border-color: var(--accent);
	}
	/* The same size as the value, so they share a line. Only the color sets it apart. */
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

	/* Plain case for text buttons and segments, leaving small caps to titles. */
	.normal-case .foot button,
	.normal-case .segmented button {
		font-size: var(--text-detail);
		letter-spacing: normal;
		text-transform: none;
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
		border: 1px solid var(--border);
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
		font-size: var(--caps-size);
		letter-spacing: 0.08em;
		text-transform: uppercase;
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
	.segmented button[aria-pressed='true'] {
		border-color: var(--accent);
		color: var(--accent);
	}

	/* Checkbox */
	.check {
		display: flex;
		align-items: center;
		gap: var(--space-inline);
		cursor: pointer;
	}
	.check input {
		appearance: none;
		position: relative;
		width: 16px;
		height: 16px;
		margin: 0;
		border-radius: var(--r-small);
		cursor: pointer;
	}
	.full-checkbox .check input {
		width: var(--row);
		height: var(--row);
		border-radius: var(--r);
	}
	.full-checkbox .check input:checked::after {
		left: 8.5px;
		top: 4.5px;
		width: 5px;
		height: 10px;
	}
	.check input:checked {
		background: var(--accent);
		border-color: var(--accent);
	}
	.check input:checked::after {
		content: '';
		position: absolute;
		left: 4.5px;
		top: 1.5px;
		width: 4px;
		height: 8px;
		border-right: 2px solid var(--on-accent);
		border-bottom: 2px solid var(--on-accent);
		transform: rotate(45deg);
	}

	/* Text buttons */
	.foot button {
		height: var(--row);
		padding: 0 10px;
		font-size: var(--caps-size);
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.primary {
		border-color: var(--accent);
		color: var(--accent);
	}
	.danger {
		color: var(--danger);
	}
	.foot .danger {
		margin-left: auto;
	}
</style>
