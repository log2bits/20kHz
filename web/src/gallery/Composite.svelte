<script lang="ts" module>
	export type Alternates = {
		shadedDividers: boolean;
		compactRoomyFieldsets: boolean;
		roundRadius: boolean;
		circleIcons: boolean;
		shadedPanelHeader: boolean;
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
{#snippet title(text: string)}
	<span class="title"><span class="caps">{text}</span><button class="help" aria-label="About {text}">{@render question()}</button></span>
{/snippet}

<div
	class="composite"
	class:shaded-dividers={alternates.shadedDividers}
	class:compact={alternates.compactRoomyFieldsets}
	class:round={alternates.roundRadius}
	class:circle-icons={alternates.circleIcons}
>
	<section class="card">
		<header class="card-head">
			{@render title('Curves')}
			<span class="count">3</span>
			<div class="icons">
				<button aria-label="Add">{@render plus()}</button>
				<button aria-label="More">{@render dots()}</button>
				<button aria-label="Close">{@render cross()}</button>
			</div>
		</header>
		<div class="card-body">
			<ul class="rows">
				<li class="fake-hover"><span class="swatch" style:--swatch="var(--curve-1)"></span><span class="tag">c1</span><span class="name">Sennheiser HD 650</span><span class="badge accent">EQ</span></li>
				<li class="selected"><span class="swatch" style:--swatch="var(--curve-2)"></span><span class="tag">c2</span><span class="name">Harman 2018</span><span class="badge">target</span></li>
				<li><span class="swatch" style:--swatch="var(--curve-3)"></span><span class="tag">c3</span><span class="name">Moondrop Blessing 3</span></li>
			</ul>
			<fieldset>
				<legend>{@render title('Adjust')}</legend>
				<div class="field-pair">
					<label class="field"><span class="label">Bass</span><span class="box"><input value="+2.0" /><span class="unit">dB</span></span></label>
					<label class="field"><span class="label">Treble</span><span class="box"><input value="-1.5" /><span class="unit">dB</span></span></label>
				</div>
			</fieldset>
			<div class="inset">
			<h4 class="section">{@render title('Display')}</h4>
			<div class="segmented">
				<button aria-pressed="true">after EQ</button>
				<button aria-pressed="false">EQ curve</button>
			</div>
			<label class="field"><span class="label">Smoothing</span><select><option>1/6 octave</option><option>1/3 octave</option></select></label>
			<label class="check"><input type="checkbox" checked /> Line up at 0 dB</label>
			</div>
		</div>
		<footer class="card-foot">
			<button>Save</button>
			<button class="primary">EQ this</button>
			<button class="danger">Remove</button>
		</footer>
	</section>

	<div class="panel" class:shaded-header={alternates.shadedPanelHeader}>
		<header class="panel-head">
			{#if alternates.shadedPanelHeader}<span class="caps">Filter 3</span>{:else}<strong>Filter 3</strong>{/if}
			<button class="close" aria-label="Close">{@render cross()}</button>
		</header>
		<div class="panel-body">
			<fieldset>
				<legend>{@render title('Limits')}</legend>
				<div class="field-pair">
					<label class="field"><span class="label">Min</span><span class="box"><input value="20" /><span class="unit">Hz</span></span></label>
					<label class="field"><span class="label">Max</span><span class="box"><input value="20000" /><span class="unit">Hz</span></span></label>
				</div>
				<div class="field-pair">
					<label class="field"><span class="label">Q min</span><span class="box"><input value="0.5" /></span></label>
					<label class="field"><span class="label">Q max</span><span class="box"><input value="6" /></span></label>
				</div>
			</fieldset>
			<div class="buttons">
				<button>Every filter</button>
				<button class="danger">Remove</button>
			</div>
		</div>
	</div>
</div>

<style>
	/* Picks: radius A, spacing B, dividers A, surface C, icons A, panel chrome E. */
	.composite {
		--pad: 8px;
		--row: 28px;
		--gap: 8px;
		--r-small: 5px;
		--r: 8px;
		--r-card: 14px;
		--fieldset-pad: 12px;
		--fieldset-space: 2px;
		--caps-size: 10.5px;
		--legend-gap: 6px;
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: 16px;
	}
	.composite.round {
		--r-small: 8px;
		--r: 14px;
		--r-card: 22px;
	}
	/* Spacing A, with more room inside and around each fieldset. */
	.composite.compact {
		--pad: 6px;
		--row: 24px;
		--gap: 6px;
		--fieldset-pad: 12px;
		--fieldset-space: 8px;
		font-size: var(--text-detail);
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
	button,
	input,
	select {
		border-radius: var(--r);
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
		border: 1px solid var(--border);
		border-radius: 50%;
		corner-shape: round;
		background: transparent;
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

	/* Docked card, surface C */
	.card {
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
	.card-head,
	.card-foot {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: var(--pad) var(--pad) var(--pad) calc(var(--pad) * 2);
	}
	.card-head {
		border-bottom: 1px solid var(--grid);
	}
	.card-foot {
		border-top: 1px solid var(--grid);
		padding-left: var(--pad);
	}
	.shaded-dividers .card-head,
	.shaded-dividers .card-foot {
		border: none;
		background: color-mix(in srgb, var(--text) 4%, transparent);
	}
	.card-body {
		display: flex;
		flex-direction: column;
		gap: var(--gap);
		padding: var(--pad);
	}

	/* Icon buttons A, or circles */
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
		background: transparent;
		color: var(--muted);
	}
	.icons button:hover {
		color: var(--text);
		background: var(--hover);
	}
	.circle-icons .icons button,
	.circle-icons .close {
		border-radius: 50%;
		corner-shape: round;
	}

	/* Rows C */
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.rows li {
		display: flex;
		align-items: center;
		gap: 8px;
		height: var(--row);
		padding: 0 var(--pad);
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

	/* Badges A */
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

	/* Fieldset A. Its radius is the card's minus the padding around it, so the corners run
	   parallel. */
	fieldset {
		margin: var(--fieldset-space) 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--gap);
		padding: 2px var(--fieldset-pad) var(--fieldset-pad);
		border: 1px solid var(--border);
		border-radius: max(var(--r), calc(var(--r-card) - var(--pad)));
	}
	/* The legend's text lines up with what's inside the fieldset. */
	legend {
		padding: 0 var(--legend-gap);
		margin-left: calc(var(--legend-gap) * -1);
	}

	/* Text and controls sit one padding further in than boxes like rows and fieldsets. */
	.inset {
		display: flex;
		flex-direction: column;
		gap: var(--gap);
		padding: 0 var(--pad);
	}

	/* Section title B */
	.section {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 4px 0 0;
		font-weight: 400;
	}
	.section::after {
		content: '';
		flex: 1;
		border-top: 1px solid var(--grid);
	}

	/* Label layout E, boxes A and dropdowns A */
	.field-pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--gap);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 3px;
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
	}
	select {
		align-self: flex-start;
		min-height: var(--row);
		background: transparent;
	}

	/* Segmented E */
	.segmented {
		display: inline-flex;
		align-self: flex-start;
		padding: 3px;
		gap: 2px;
		border-radius: var(--r);
		background: var(--background);
	}
	.segmented button {
		height: calc(var(--row) - 4px);
		padding: 0 9px;
		border: none;
		border-radius: max(2px, calc(var(--r) - 3px));
		background: transparent;
		color: var(--muted);
		font-size: var(--caps-size);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		white-space: nowrap;
	}
	.segmented button[aria-pressed='true'] {
		background: var(--raised);
		color: var(--text);
	}

	/* On and off C */
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
		cursor: pointer;
	}
	.check input {
		appearance: none;
		position: relative;
		width: 16px;
		height: 16px;
		margin: 0;
		border: 1px solid var(--border);
		border-radius: var(--r-small);
		background: var(--hover);
		cursor: pointer;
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

	/* Buttons F */
	.card-foot button,
	.buttons button {
		height: var(--row);
		padding: 0 10px;
		background: transparent;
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
	.card-foot .danger,
	.buttons .danger {
		margin-left: auto;
	}
	.buttons {
		display: flex;
		gap: 6px;
	}

	/* Floating panel, chrome E or C */
	.panel {
		flex: 1 1 250px;
		max-width: 280px;
		background: var(--panel);
		border: 1px solid var(--border);
		border-radius: var(--r-card);
		box-shadow: 0 12px 30px rgb(0 0 0 / 0.35);
		overflow: hidden;
	}
	.panel-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
		padding: var(--pad) var(--pad) var(--pad) calc(var(--pad) * 2);
		border-bottom: 1px solid var(--grid);
	}
	.shaded-header .panel-head {
		background: color-mix(in srgb, var(--text) 5%, transparent);
	}
	.close {
		display: grid;
		place-items: center;
		width: var(--row);
		height: var(--row);
		padding: 0;
		border-color: transparent;
		background: transparent;
		color: var(--muted);
	}
	.close:hover {
		background: var(--hover);
	}
	.panel-body {
		display: flex;
		flex-direction: column;
		gap: var(--gap);
		padding: var(--pad);
	}
</style>
