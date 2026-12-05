<script lang="ts">
	// Variants of every UI piece, side by side, to pick the look the rework uses everywhere. They
	// all follow the picked titled group: small caps titles with a help button beside them.
	import Choice from './Choice.svelte';
	import Composite, { type Alternates } from './Composite.svelte';
	import { picks } from './picks.svelte';
	import { theme } from '../lib/theme.svelte';

	const GROUPS = [
		{ id: 'fieldset', title: 'Titled group (fieldset)', note: 'Picked. Everything below is styled to go with it.' },
		{ id: 'panel', title: 'Floating panel chrome', note: 'Every popup: filter limits, curve settings, help, export.' },
		{ id: 'section', title: 'Section titles without a box', note: 'For splitting a panel where a full fieldset is too much.' },
		{ id: 'help', title: 'Help buttons', note: 'The button beside a title. The fieldset above uses A.' },
		{ id: 'button', title: 'Buttons', note: 'Normal, primary, danger and disabled.' },
		{ id: 'icon', title: 'Icon buttons', note: 'Add, more, pin and close, in a panel header.' },
		{ id: 'segmented', title: 'Segmented choices', note: 'Two or three options, one on.' },
		{ id: 'input', title: 'Text and number boxes', note: 'With and without a unit.' },
		{ id: 'select', title: 'Dropdowns', note: 'Should they match the boxes above?' },
		{ id: 'toggle', title: 'On and off', note: 'Checkboxes and switches.' },
		{ id: 'row', title: 'List rows', note: 'The first row is hovered and the second is selected.' },
		{ id: 'badge', title: 'Badges', note: 'Small labels like EQ, target and milestone tags, in small caps to match.' },
		{ id: 'field', title: 'Label layout', note: "Where a setting's name goes." },
		{ id: 'surface', title: 'Card surface', note: 'How a card stands off the page.' },
		{ id: 'radius', title: 'Corner radius scale', note: "Small, control and card radii. The fieldset's radius is the card's minus its padding." },
		{ id: 'density', title: 'Spacing', note: 'Padding and row height.' },
		{ id: 'divider', title: 'Dividers', note: "Between a panel's header, body and footer." },
	];
	const PICKED_FIELDSET = 'A';

	if (picks.chosen.fieldset !== PICKED_FIELDSET) picks.choose('fieldset', PICKED_FIELDSET);

	const pickedGroups = $derived(GROUPS.filter((group) => picks.chosen[group.id]));
	const summary = $derived(pickedGroups.map((group) => `${group.title}: ${picks.chosen[group.id]}`).join('\n'));
	let copied = $state(false);
	const COPIED_MS = 1200;

	async function copySummary() {
		await navigator.clipboard.writeText(summary);
		copied = true;
		setTimeout(() => (copied = false), COPIED_MS);
	}

	const ALTERNATE_LABELS: Record<keyof Alternates, string> = {
		shadedFooter: 'Dividers D: shade the footer too',
		roundRadius: 'Radius D: 8, 14, 22',
		circleIcons: 'Icon buttons as circles',
		fullHeightCheckbox: 'Checkbox at full control height',
		labelInside: 'Labels inside the box (field D)',
		normalCaseButtons: 'Buttons and segments in normal case',
	};
	const NONE: Alternates = { shadedFooter: false, roundRadius: false, circleIcons: false, fullHeightCheckbox: false, labelInside: false, normalCaseButtons: false };
	let alternates = $state<Alternates>({ ...NONE, labelInside: true });

	const groupOf = (id: string) => GROUPS.find((group) => group.id === id)!;
	const lower = (letter: string) => letter.toLowerCase();
</script>

{#snippet heading(id: string)}
	{@const group = groupOf(id)}
	<div class="group-head">
		<h2>{group.title}</h2>
		<p>{group.note}</p>
	</div>
{/snippet}

{#snippet plus()}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>{/snippet}
{#snippet dots()}<svg viewBox="0 0 16 16" aria-hidden="true" class="filled"><circle cx="3.5" cy="8" r="1.3" /><circle cx="8" cy="8" r="1.3" /><circle cx="12.5" cy="8" r="1.3" /></svg>{/snippet}
{#snippet pin()}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l-.5 4 2.5 2.5H4L6.5 6zM8 8.5V14" /></svg>{/snippet}
{#snippet cross()}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>{/snippet}
{#snippet question()}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 5.7a2 2 0 1 1 2.9 1.8c-.6.3-.9.8-.9 1.5" /><circle cx="8" cy="11.4" r="0.4" /></svg>{/snippet}
{#snippet grip()}<svg viewBox="0 0 16 16" aria-hidden="true" class="filled"><circle cx="6" cy="4" r="1.1" /><circle cx="10" cy="4" r="1.1" /><circle cx="6" cy="8" r="1.1" /><circle cx="10" cy="8" r="1.1" /><circle cx="6" cy="12" r="1.1" /><circle cx="10" cy="12" r="1.1" /></svg>{/snippet}

<!-- The picked title: small caps, with a help button beside it. -->
{#snippet title(text: string, help = true)}
	<span class="title"><span class="caps">{text}</span>{#if help}<button class="help-dot" aria-label="About {text}">{@render question()}</button>{/if}</span>
{/snippet}

{#snippet adjustFields()}
	<div class="pair"><span>Bass</span><input value="+2.0" /><span class="unit">dB</span></div>
	<div class="pair"><span>Treble</span><input value="-1.5" /><span class="unit">dB</span></div>
{/snippet}

{#snippet curveRows(style: string)}
	<div class="list-panel">
		<div class="list-head">{@render title('Curves')}<span class="count">3</span></div>
		<ul class="rows {style}">
			<li class="fake-hover"><span class="swatch" style:--swatch="var(--curve-1)"></span><span class="tag">c1</span><span class="row-name">Sennheiser HD 650</span></li>
			<li class="selected"><span class="swatch" style:--swatch="var(--curve-2)"></span><span class="tag">c2</span><span class="row-name">Harman 2018</span></li>
			<li><span class="swatch" style:--swatch="var(--curve-3)"></span><span class="tag">c3</span><span class="row-name">Moondrop Blessing 3</span></li>
		</ul>
	</div>
{/snippet}

{#snippet miniPanel(extraClass: string)}
	<div class="mini {extraClass}">
		<div class="mini-head">{@render title('Curves')}<span class="count">3</span><button class="mini-icon" aria-label="Add">{@render plus()}</button></div>
		<div class="mini-body">
			<ul class="mini-rows">
				<li><span class="swatch" style:--swatch="var(--curve-1)"></span>HD 650</li>
				<li class="selected"><span class="swatch" style:--swatch="var(--curve-2)"></span>Harman 2018</li>
			</ul>
			<fieldset class="fs">
				<legend>{@render title('Adjust')}</legend>
				<div class="mini-controls"><input value="+2.0" /><button>Save</button></div>
			</fieldset>
		</div>
		<div class="mini-foot faint">error 2.10 -> 0.41 dB</div>
	</div>
{/snippet}

<div class="page">
	<header class="top">
		<div>
			<h1>UI gallery</h1>
			<p>Pick one in each group by clicking its label. Your picks are listed at the bottom, ready to copy. Try both themes.</p>
		</div>
		<button onclick={() => theme.toggle()}>{theme.current === 'dark' ? 'Light' : 'Dark'} theme</button>
	</header>

	<section>
		<div class="group-head">
			<h2>Your picks together</h2>
			<p>Left is your picks with spacing A, shaded headers, field-colored controls and the new segmented control. Right is the same, with the alternates you switch on.</p>
		</div>
		<div class="together">
			<div class="together-column">
				<h3>Picks</h3>
				<Composite alternates={NONE} />
			</div>
			<div class="together-column">
				<h3>With alternates</h3>
				<div class="switches">
					{#each Object.entries(ALTERNATE_LABELS) as [key, label] (key)}
						<label><input type="checkbox" bind:checked={alternates[key as keyof Alternates]} /> {label}</label>
					{/each}
				</div>
				<Composite {alternates} />
			</div>
		</div>
	</section>

	<section>
		{@render heading('fieldset')}
		<div class="grid">
			<Choice group="fieldset" id={PICKED_FIELDSET} name="Small caps with help">
				<fieldset class="fs"><legend>{@render title('Adjust')}</legend>{@render adjustFields()}</fieldset>
			</Choice>
		</div>
	</section>

	<section>
		{@render heading('panel')}
		<div class="grid">
			{#each [['A', 'Divider under the header'], ['B', 'No divider'], ['C', 'Shaded header bar'], ['D', 'Drag grip, no divider'], ['E', 'Bold title, not small caps']] as [letter, name] (letter)}
				<Choice group="panel" id={letter} {name} onPage>
					<div class="pop pop-{lower(letter)}">
						<div class="pop-head">
							{#if letter === 'D'}<span class="pop-grip">{@render grip()}</span>{/if}
							{#if letter === 'E'}<strong class="pop-title">Filter 3</strong>{:else}{@render title('Filter 3', false)}{/if}
							<button class="pop-close" aria-label="Close">{@render cross()}</button>
						</div>
						<div class="pop-body">
							<fieldset class="fs">
								<legend>{@render title('Limits')}</legend>
								<div class="pair range"><span>Hz</span><input value="20" /><input value="20000" /></div>
								<div class="pair range"><span>Q</span><input value="0.5" /><input value="6" /></div>
							</fieldset>
						</div>
					</div>
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('section')}
		<div class="grid">
			{#each [['A', 'Faint'], ['B', 'Faint with a rule after'], ['C', 'Brighter'], ['D', 'Accent']] as [letter, name] (letter)}
				<Choice group="section" id={letter} {name}>
					<div class="sec sec-{lower(letter)}">
						<h4>{@render title('Fit')}</h4>
						<div class="pair"><span>From</span><input value="20" /><span class="unit">Hz</span></div>
						<div class="pair"><span>Up to</span><input value="16000" /><span class="unit">Hz</span></div>
						<h4>{@render title('Device')}</h4>
						<div class="pair"><span>Rate</span><input value="48000" /><span class="unit">Hz</span></div>
					</div>
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('help')}
		<div class="grid">
			{#each [['A', 'Outlined circle'], ['B', 'Bare question mark'], ['C', 'Tinted circle'], ['D', 'Tinted "i"'], ['E', 'Faint circle, fills on hover']] as [letter, name] (letter)}
				<Choice group="help" id={letter} {name}>
					<fieldset class="fs hp-{lower(letter)}">
						<legend>
							<span class="title"><span class="caps">Smoothing</span><button class="help-dot" aria-label="About smoothing">{#if letter === 'D'}i{:else}{@render question()}{/if}</button></span>
						</legend>
						<div class="pair"><span>Width</span><input value="1/6" /><span class="unit">oct</span></div>
					</fieldset>
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('button')}
		<div class="grid">
			{#each [['A', 'Outline'], ['B', 'Soft fill'], ['C', 'Ghost'], ['D', 'Tinted'], ['E', 'Outline pills'], ['F', 'Outline, small caps text']] as [letter, name] (letter)}
				<Choice group="button" id={letter} {name}>
					<fieldset class="fs">
						<legend>{@render title('Curve')}</legend>
						<div class="buttons btn-{lower(letter)}">
							<button>Save</button>
							<button class="primary-variant">EQ this</button>
							<button class="danger">Remove</button>
							<button disabled>Disabled</button>
						</div>
					</fieldset>
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('icon')}
		<div class="grid">
			{#each [['A', 'Outlined square'], ['B', 'Ghost square'], ['C', 'Ghost circle'], ['D', 'Soft square']] as [letter, name] (letter)}
				<Choice group="icon" id={letter} {name}>
					<div class="icon-head">
						{@render title('Filters')}<span class="count">4/10</span>
						<div class="icons icon-{lower(letter)}">
							<button aria-label="Add">{@render plus()}</button>
							<button aria-label="More">{@render dots()}</button>
							<button aria-label="Pin" class="on">{@render pin()}</button>
							<button aria-label="Close">{@render cross()}</button>
						</div>
					</div>
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('segmented')}
		<div class="grid">
			{#each [['A', 'Inset track'], ['B', 'Joined outline'], ['C', 'Underline tabs'], ['D', 'Separate pills'], ['E', 'Inset track, small caps']] as [letter, name] (letter)}
				<Choice group="segmented" id={letter} {name}>
					<fieldset class="fs">
						<legend>{@render title('Show')}</legend>
						<div class="seg seg-{lower(letter)}">
							<button aria-pressed="true">after EQ</button>
							<button aria-pressed="false">EQ curve</button>
							<button aria-pressed="false">target</button>
						</div>
					</fieldset>
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('input')}
		<div class="grid">
			{#each [['A', 'Outlined'], ['B', 'Filled, no border'], ['C', 'Underline only'], ['D', 'Filled, unit inside']] as [letter, name] (letter)}
				<Choice group="input" id={letter} {name}>
					<fieldset class="fs">
						<legend>{@render title('Filter 3')}</legend>
						<div class="inputs in-{lower(letter)}">
							<div class="box"><input value="Sennheiser HD 650" /></div>
							<div class="box number"><input value="1000" /><span class="unit">Hz</span></div>
							<div class="box number"><input value="-3.5" /><span class="unit">dB</span></div>
						</div>
					</fieldset>
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('select')}
		<div class="grid">
			{#each [['A', 'Outlined, like boxes'], ['B', 'Filled, no border'], ['C', 'Ghost until hovered']] as [letter, name] (letter)}
				<Choice group="select" id={letter} {name}>
					<fieldset class="fs">
						<legend>{@render title('Curve')}</legend>
						<div class="selects sel-{lower(letter)}">
							<select>
								<option>1/6 octave</option>
								<option>1/3 octave</option>
								<option>Psychoacoustic</option>
							</select>
							<select>
								<option>Equalizer APO</option>
								<option>Wavelet</option>
							</select>
						</div>
					</fieldset>
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('toggle')}
		<div class="grid">
			{#each [['A', 'Browser checkbox'], ['B', 'Switch'], ['C', 'Rounded checkbox'], ['D', 'Toggle button']] as [letter, name] (letter)}
				<Choice group="toggle" id={letter} {name}>
					<fieldset class="fs">
						<legend>{@render title('Options')}</legend>
						<div class="toggles tg-{lower(letter)}">
							{#if letter === 'D'}
								<button aria-pressed="true">Line up at 0 dB</button>
								<button aria-pressed="false">Has a preamp</button>
							{:else}
								<label><input type="checkbox" checked /> Line up at 0 dB</label>
								<label><input type="checkbox" /> Has a preamp</label>
							{/if}
						</div>
					</fieldset>
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('row')}
		<div class="grid">
			{#each [['A', 'Tinted fill'], ['B', 'Accent bar on the left'], ['C', 'Outlined'], ['D', 'Tint and accent text']] as [letter, name] (letter)}
				<Choice group="row" id={letter} {name}>
					{@render curveRows(`row-${lower(letter)}`)}
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('badge')}
		<div class="grid">
			{#each [['A', 'Outline'], ['B', 'Tinted fill'], ['C', 'Solid'], ['D', 'Dot and text']] as [letter, name] (letter)}
				<Choice group="badge" id={letter} {name}>
					<div class="badges bd-{lower(letter)}">
						<span class="badge accent">EQ</span>
						<span class="badge">target</span>
						<span class="badge good">verified</span>
						<span class="badge warn">Milestone 6</span>
					</div>
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('field')}
		<div class="grid">
			{#each [['A', 'Label left, in a column'], ['B', 'Label above'], ['C', 'Label right-aligned to the box'], ['D', 'Label inside the box'], ['E', 'Small caps label above']] as [letter, name] (letter)}
				<Choice group="field" id={letter} {name}>
					<fieldset class="fs">
						<legend>{@render title('Fit')}</legend>
						<div class="fields fl-{lower(letter)}">
							<label class="fl"><span class="fl-label">Smoothing</span><span class="fl-box"><input value="1/6 octave" /></span></label>
							<label class="fl"><span class="fl-label">Fit up to</span><span class="fl-box"><input value="16000" /><span class="unit">Hz</span></span></label>
							<label class="fl"><span class="fl-label">Seed</span><span class="fl-box"><input value="7" /></span></label>
						</div>
					</fieldset>
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('surface')}
		<div class="grid">
			{#each [['A', 'Border only'], ['B', 'Shadow only'], ['C', 'Border and shadow'], ['D', 'Lighter shade, no border']] as [letter, name] (letter)}
				<Choice group="surface" id={letter} {name} onPage>
					{@render miniPanel(`surface-${lower(letter)}`)}
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('radius')}
		<div class="grid">
			{#each [['A', 'Tight: 5, 8, 14'], ['B', 'Now: 7, 11, 20'], ['C', 'Round: 9, 14, 26'], ['D', 'Round controls: 8, 14, 22']] as [letter, name] (letter)}
				<Choice group="radius" id={letter} {name} onPage>
					{@render miniPanel(`radius-${lower(letter)}`)}
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('density')}
		<div class="grid">
			{#each [['A', 'Compact: 6px, 24px rows'], ['B', 'Now: 8px, 28px rows'], ['C', 'Roomy: 12px, 32px rows']] as [letter, name] (letter)}
				<Choice group="density" id={letter} {name} onPage>
					{@render miniPanel(`density-${lower(letter)}`)}
				</Choice>
			{/each}
		</div>
	</section>

	<section>
		{@render heading('divider')}
		<div class="grid">
			{#each [['A', 'Full-width lines'], ['B', 'Inset lines'], ['C', 'No lines, just space'], ['D', 'Shaded header and footer']] as [letter, name] (letter)}
				<Choice group="divider" id={letter} {name} onPage>
					{@render miniPanel(`divider-${lower(letter)}`)}
				</Choice>
			{/each}
		</div>
	</section>
</div>

<footer class="picks">
	<span>{pickedGroups.length} of {GROUPS.length} picked</span>
	<span class="picked-list">{pickedGroups.map((group) => `${group.id} ${picks.chosen[group.id]}`).join(', ')}</span>
	<button onclick={copySummary}>{copied ? 'Copied' : 'Copy picks'}</button>
</footer>

<style>
	/* The page itself */
	.page {
		max-width: 1200px;
		margin: 0 auto;
		padding: 24px 16px 96px;
		display: flex;
		flex-direction: column;
		gap: 40px;
	}
	.top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
	}
	.top h1 {
		font-size: 20px;
	}
	.top p,
	.group-head p {
		margin: 4px 0 0;
		color: var(--muted);
	}
	.group-head {
		margin-bottom: 12px;
	}
	.group-head h2 {
		font-size: var(--text-title);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(272px, 1fr));
		gap: 12px;
	}
	.picks {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 16px;
		border-top: 1px solid var(--border);
		background: var(--panel);
		color: var(--muted);
	}
	.picked-list {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text);
	}

	/* Picks together */
	.together {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(560px, 1fr));
		gap: 24px;
	}
	.together-column {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}
	.together-column h3 {
		font-size: var(--text-body);
		color: var(--text-secondary);
	}
	.switches {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.switches label {
		display: flex;
		align-items: center;
		gap: 8px;
		cursor: pointer;
	}

	/* Shared bits */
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
	.faint {
		color: var(--faint);
	}
	.count {
		color: var(--faint);
		font-size: var(--text-small);
	}
	.unit {
		color: var(--faint);
		font-size: var(--text-small);
	}
	.pair {
		display: grid;
		grid-template-columns: 4em minmax(0, 1fr) auto;
		align-items: center;
		gap: 8px;
		color: var(--text-secondary);
	}
	.pair.range {
		grid-template-columns: 2.5em minmax(0, 1fr) minmax(0, 1fr);
	}
	.pair input {
		min-width: 0;
		height: var(--control-height);
	}
	.swatch {
		flex: none;
		width: 12px;
		height: 0;
		border-top: 2.5px solid var(--swatch);
	}

	/* The picked title and group */
	.title {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.caps {
		font-size: 10.5px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--faint);
	}
	.help-dot {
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
		font-size: 10px;
		font-weight: 700;
	}
	.help-dot:hover {
		color: var(--text);
		border-color: var(--muted);
	}
	.help-dot svg {
		width: 11px;
		height: 11px;
	}
	.fs {
		margin: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 6px 14px 14px;
		border: 1px solid var(--border);
		border-radius: var(--fs-radius, var(--radius-card));
	}
	.fs legend {
		padding: 0 6px;
	}

	/* Help buttons */
	.hp-b .help-dot {
		border-color: transparent;
	}
	.hp-c .help-dot,
	.hp-d .help-dot {
		border: none;
		background: var(--selected);
		color: var(--accent);
	}
	.hp-e .help-dot {
		border: none;
		background: var(--hover);
		color: var(--faint);
	}
	.hp-e .help-dot:hover {
		background: var(--accent);
		color: var(--on-accent);
	}

	/* Floating panels */
	.pop {
		--fs-radius: 14px;
		border: 1px solid var(--border);
		border-radius: var(--radius-card);
		background: var(--panel);
		box-shadow: 0 12px 30px rgb(0 0 0 / 0.35);
		overflow: hidden;
	}
	.pop-head {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 6px 6px 6px 14px;
	}
	.pop-head .title,
	.pop-title {
		flex: 1;
	}
	.pop-close {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border-color: transparent;
		background: transparent;
		color: var(--muted);
	}
	.pop-close:hover {
		background: var(--hover);
	}
	.pop-body {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 4px 10px 10px;
	}
	.pop-a .pop-head,
	.pop-c .pop-head {
		border-bottom: 1px solid var(--grid);
	}
	.pop-a .pop-body,
	.pop-c .pop-body,
	.pop-e .pop-body {
		padding-top: 8px;
	}
	.pop-c .pop-head {
		background: color-mix(in srgb, var(--text) 5%, transparent);
	}
	.pop-d .pop-head {
		padding-left: 6px;
		cursor: move;
	}
	.pop-grip {
		display: grid;
		color: var(--faint);
	}
	.pop-e .pop-head {
		border-bottom: 1px solid var(--grid);
	}

	/* Section titles */
	.sec {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.sec h4 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 8px 0 0;
		font-weight: 400;
	}
	.sec h4:first-child {
		margin-top: 0;
	}
	.sec-b h4::after {
		content: '';
		flex: 1;
		border-top: 1px solid var(--grid);
	}
	.sec-c .caps {
		color: var(--text-secondary);
		font-weight: 600;
	}
	.sec-d .caps {
		color: var(--accent);
		font-weight: 600;
	}

	/* Buttons */
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.buttons button {
		height: var(--control-height);
		padding: 0 12px;
	}
	.btn-a button,
	.btn-e button,
	.btn-f button {
		background: transparent;
	}
	.btn-a .primary-variant,
	.btn-e .primary-variant,
	.btn-f .primary-variant {
		border-color: var(--accent);
		color: var(--accent);
	}
	.btn-a .danger,
	.btn-e .danger,
	.btn-f .danger,
	.btn-c .danger {
		color: var(--danger);
	}
	.btn-b button {
		border-color: transparent;
		background: var(--raised);
	}
	.btn-b .primary-variant {
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 700;
	}
	.btn-b .danger {
		background: color-mix(in srgb, var(--danger) 16%, transparent);
		color: var(--danger);
	}
	.btn-c button {
		border-color: transparent;
		background: transparent;
	}
	.btn-c button:hover:not(:disabled) {
		border-color: transparent;
		background: var(--hover);
	}
	.btn-c .primary-variant {
		color: var(--accent);
	}
	.btn-d button {
		border-color: transparent;
		background: var(--hover);
	}
	.btn-d .primary-variant {
		background: var(--selected);
		color: var(--accent);
	}
	.btn-d .danger {
		background: color-mix(in srgb, var(--danger) 14%, transparent);
		color: var(--danger);
	}
	.btn-e button {
		border-radius: 999px;
		corner-shape: round;
	}
	.btn-f button {
		font-size: 10.5px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	/* Icon buttons */
	.icon-head {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.icons {
		display: flex;
		gap: 4px;
		margin-left: auto;
	}
	.icons button {
		display: grid;
		place-items: center;
		width: var(--control-height);
		height: var(--control-height);
		padding: 0;
		color: var(--muted);
		background: transparent;
	}
	.icons button:hover {
		color: var(--text);
		background: var(--hover);
	}
	.icons button.on {
		color: var(--locked);
	}
	.icons button.on svg {
		fill: currentColor;
	}
	.icon-b button,
	.icon-c button {
		border-color: transparent;
	}
	.icon-c button {
		border-radius: 50%;
		corner-shape: round;
	}
	.icon-d button {
		border-color: transparent;
		background: var(--hover);
	}

	/* Segmented */
	.seg {
		display: inline-flex;
		align-self: flex-start;
	}
	.seg button {
		height: 26px;
		padding: 0 9px;
		white-space: nowrap;
		border: none;
		background: transparent;
		color: var(--muted);
	}
	.seg button[aria-pressed='true'] {
		color: var(--text);
	}
	.seg-a,
	.seg-e {
		padding: 3px;
		gap: 2px;
		border-radius: var(--radius);
		background: var(--background);
	}
	.seg-a button,
	.seg-e button {
		border-radius: var(--radius-small);
	}
	.seg-a button[aria-pressed='true'],
	.seg-e button[aria-pressed='true'] {
		background: var(--raised);
	}
	.seg-e button {
		font-size: 10.5px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.seg-b {
		border: 1px solid var(--border);
		border-radius: var(--radius);
		overflow: hidden;
	}
	.seg-b button {
		border-radius: 0;
	}
	.seg-b button + button {
		border-left: 1px solid var(--border);
	}
	.seg-b button[aria-pressed='true'] {
		background: var(--selected);
		color: var(--accent);
	}
	.seg-c {
		gap: 4px;
		border-bottom: 1px solid var(--grid);
	}
	.seg-c button {
		border-radius: 0;
		padding: 0 6px;
		margin-bottom: -1px;
		border-bottom: 2px solid transparent;
	}
	.seg-c button[aria-pressed='true'] {
		border-bottom-color: var(--accent);
	}
	.seg-d {
		gap: 4px;
	}
	.seg-d button {
		border-radius: 999px;
		corner-shape: round;
	}
	.seg-d button[aria-pressed='true'] {
		background: var(--raised);
	}

	/* Inputs */
	.inputs {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.box {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.box input {
		flex: 1;
		min-width: 0;
		height: var(--control-height);
		outline: none;
	}
	.in-a .box input:focus {
		border-color: var(--accent);
	}
	.in-b .box input,
	.in-d .box {
		border: 1px solid transparent;
		background: var(--hover);
	}
	.in-b .box input:focus,
	.in-d .box:focus-within {
		border-color: var(--accent);
	}
	.in-c .box input {
		border: none;
		border-bottom: 1px solid var(--border);
		border-radius: 0;
		background: transparent;
		padding: 0 2px;
	}
	.in-c .box input:focus {
		border-bottom-color: var(--accent);
	}
	.in-d .box {
		height: var(--control-height);
		padding: 0 9px 0 0;
		border-radius: var(--radius);
	}
	.in-d .box input {
		height: 100%;
		border: none;
		background: transparent;
	}
	.in-d .box.number input {
		text-align: right;
	}

	/* Selects */
	.selects {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.sel-a select {
		background: transparent;
	}
	.sel-b select {
		border-color: transparent;
		background: var(--hover);
	}
	.sel-c select {
		border-color: transparent;
		background: transparent;
	}
	.sel-c select:hover {
		background: var(--hover);
	}

	/* Toggles */
	.toggles {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 10px;
	}
	.toggles label {
		display: flex;
		align-items: center;
		gap: 8px;
		cursor: pointer;
	}
	.tg-b input,
	.tg-c input {
		appearance: none;
		margin: 0;
		cursor: pointer;
		position: relative;
		background: var(--hover);
		border: 1px solid var(--border);
	}
	.tg-b input {
		width: 30px;
		height: 18px;
		border-radius: 999px;
		corner-shape: round;
	}
	.tg-b input::after {
		content: '';
		position: absolute;
		top: 2px;
		left: 2px;
		width: 12px;
		height: 12px;
		border-radius: 50%;
		corner-shape: round;
		background: var(--muted);
		transition: transform 120ms;
	}
	.tg-b input:checked {
		background: var(--accent);
		border-color: var(--accent);
	}
	.tg-b input:checked::after {
		transform: translateX(12px);
		background: var(--on-accent);
	}
	.tg-c input {
		width: 16px;
		height: 16px;
		border-radius: 5px;
	}
	.tg-c input:checked {
		background: var(--accent);
		border-color: var(--accent);
	}
	.tg-c input:checked::after {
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
	.tg-d button {
		height: var(--control-height);
		padding: 0 12px;
		background: transparent;
		color: var(--muted);
	}
	.tg-d button[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--selected);
		color: var(--accent);
	}

	/* Rows. The list sits 6px in, and rows pad 8px, so names line up under the title. */
	.list-panel {
		margin: -8px -10px;
	}
	.list-head {
		display: flex;
		align-items: center;
		gap: 6px;
		height: var(--control-height);
		padding: 0 14px;
	}
	.rows {
		list-style: none;
		margin: 4px 0 0;
		padding: 0 6px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.rows li {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 28px;
		padding: 0 8px;
		border-radius: var(--radius);
	}
	.tag {
		width: 2em;
		color: var(--faint);
		font-size: var(--text-small);
	}
	.rows .fake-hover {
		background: var(--hover);
	}
	.row-a .selected,
	.row-d .selected {
		background: var(--selected);
	}
	.row-b li {
		border-radius: var(--radius-small);
	}
	.row-b .selected {
		background: var(--hover);
		box-shadow: inset 2px 0 0 var(--accent);
	}
	.row-c li {
		border: 1px solid transparent;
	}
	.row-c .selected {
		border-color: var(--accent);
	}
	.row-d .selected .row-name {
		color: var(--accent);
	}

	/* Badges */
	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
	}
	.badge {
		--tone: var(--muted);
		display: inline-flex;
		align-items: center;
		gap: 5px;
		height: 18px;
		padding: 0 6px;
		border-radius: var(--radius-small);
		font-size: 10px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--tone);
	}
	.badge.accent {
		--tone: var(--accent);
	}
	.badge.good {
		--tone: var(--series-1);
	}
	.badge.warn {
		--tone: var(--locked);
	}
	.bd-a .badge {
		border: 1px solid color-mix(in srgb, var(--tone) 45%, transparent);
	}
	.bd-b .badge {
		background: color-mix(in srgb, var(--tone) 16%, transparent);
	}
	.bd-c .badge {
		background: var(--tone);
		color: var(--on-accent);
		font-weight: 600;
	}
	.bd-d .badge {
		padding: 0;
	}
	.bd-d .badge::before {
		content: '';
		width: 6px;
		height: 6px;
		border-radius: 50%;
		corner-shape: round;
		background: var(--tone);
	}

	/* Label layout */
	.fields {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.fl-box {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}
	.fl-box input {
		flex: 1;
		min-width: 0;
		height: var(--control-height);
	}
	.fl-label {
		color: var(--text-secondary);
	}
	.fl-a .fl,
	.fl-c .fl {
		display: grid;
		grid-template-columns: 6.5em minmax(0, 1fr);
		align-items: center;
		gap: 10px;
	}
	.fl-b .fl,
	.fl-e .fl {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.fl-b .fl-label {
		font-size: var(--text-small);
		color: var(--muted);
	}
	.fl-e .fl-label {
		font-size: 10px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--faint);
	}
	.fl-c .fl-label {
		text-align: right;
		color: var(--muted);
	}
	.fl-d .fl {
		position: relative;
		display: block;
	}
	.fl-d .fl-label {
		position: absolute;
		left: 10px;
		top: 50%;
		transform: translateY(-50%);
		font-size: var(--text-small);
		color: var(--faint);
		pointer-events: none;
	}
	.fl-d .fl-box input {
		padding-left: 6.8em;
	}
	.fl-d .fl-box .unit {
		position: absolute;
		right: 10px;
	}

	/* Mini panels for surface, radius, density and dividers */
	.mini {
		--pad: 8px;
		--row: 28px;
		--r: 11px;
		--r-card: 20px;
		--fs-radius: calc(var(--r-card) - var(--pad));
		display: flex;
		flex-direction: column;
		background: var(--card);
		border: 1px solid var(--grid);
		border-radius: var(--r-card);
		overflow: hidden;
	}
	.mini-head,
	.mini-foot {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: var(--pad) var(--pad) var(--pad) calc(var(--pad) * 2);
	}
	.mini-head {
		border-bottom: 1px solid var(--grid);
	}
	.mini-foot {
		border-top: 1px solid var(--grid);
		font-size: var(--text-small);
	}
	.mini-icon {
		display: grid;
		place-items: center;
		width: var(--row);
		height: var(--row);
		margin-left: auto;
		padding: 0;
		border-radius: var(--r);
		background: transparent;
		color: var(--muted);
	}
	.mini-body {
		display: flex;
		flex-direction: column;
		gap: var(--pad);
		padding: var(--pad);
	}
	.mini .fs {
		padding: 2px var(--pad) var(--pad);
	}
	.mini-rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.mini-rows li {
		display: flex;
		align-items: center;
		gap: 8px;
		height: var(--row);
		padding: 0 var(--pad);
		border-radius: var(--r);
	}
	.mini-rows li.selected {
		background: var(--selected);
	}
	.mini-controls {
		display: flex;
		gap: 6px;
	}
	.mini-controls input,
	.mini-controls button {
		height: var(--row);
		border-radius: var(--r);
	}
	.mini-controls input {
		flex: 1;
		min-width: 0;
	}
	.surface-b {
		border-color: transparent;
		box-shadow: 0 6px 20px rgb(0 0 0 / 0.35);
	}
	.surface-c {
		box-shadow: 0 6px 20px rgb(0 0 0 / 0.35);
	}
	.surface-d {
		border-color: transparent;
		background: var(--raised);
	}
	.radius-a {
		--r: 8px;
		--r-card: 14px;
	}
	.radius-c {
		--r: 14px;
		--r-card: 26px;
	}
	.radius-d {
		--r: 14px;
		--r-card: 22px;
	}
	.density-a {
		--pad: 6px;
		--row: 24px;
		font-size: var(--text-detail);
	}
	.density-c {
		--pad: 12px;
		--row: 32px;
	}
	.divider-b .mini-head,
	.divider-b .mini-foot {
		border: none;
		position: relative;
	}
	.divider-b .mini-head::after,
	.divider-b .mini-foot::before {
		content: '';
		position: absolute;
		left: calc(var(--pad) * 2);
		right: calc(var(--pad) * 2);
		border-top: 1px solid var(--grid);
	}
	.divider-b .mini-head::after {
		bottom: 0;
	}
	.divider-b .mini-foot::before {
		top: 0;
	}
	.divider-c .mini-head,
	.divider-c .mini-foot {
		border: none;
	}
	.divider-d .mini-head,
	.divider-d .mini-foot {
		border: none;
		background: color-mix(in srgb, var(--text) 4%, transparent);
	}
</style>
