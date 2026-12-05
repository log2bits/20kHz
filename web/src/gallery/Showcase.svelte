<script lang="ts">
	// Every piece the rework uses, in docked and floating panels, with the edge cases that break
	// layouts: hover, focus, selected, disabled, invalid, long text, overflow, and empty panels.
	const VISIBLE_ROWS = 5.5;
	const BADGE_TONES: Record<string, string> = { EQ: 'accent', target: 'muted', hidden: 'faint' };
	const CURVES = [
		{ tag: 'c1', name: 'Sennheiser HD 650', color: 1, badges: ['EQ'], look: 'hover' },
		{ tag: 'c2', name: 'Harman 2018', color: 2, badges: ['target'], look: 'selected' },
		{ tag: 'c3', name: 'Moondrop Blessing 3', color: 3, badges: [], look: '' },
		{ tag: 'c4', name: 'Sennheiser HD 800 S (2020 production, foam mod)', color: 4, badges: ['EQ', 'target'], look: '' },
		{ tag: 'c5', name: 'Etymotic ER2XR', color: 5, badges: ['hidden'], look: 'hidden' },
		{ tag: 'c6', name: 'Diffuse field', color: 6, badges: [], look: '' },
		{ tag: 'c10', name: 'Sony MDR-7506', color: 7, badges: [], look: '' },
	];
	let lineUp = $state(true);
	let showRaw = $state(false);
	let hideCurve = $state(false);
	let filterType = $state('Low shelf');
	let display = $state('After EQ');
	// The curve whose settings panel is open. Its own floating panel is c4's.
	let settingsFor = $state<string | null>('c4');

	// Some browsers give a scrollbar its own room and some draw it over the content, taking none.
	// The list pads by whatever its scrollbar leaves of the panel's padding, so the rows end in
	// the same place either way.
	function measureScrollbar(list: HTMLElement) {
		const measure = () => list.style.setProperty('--scrollbar-room', `${list.offsetWidth - list.clientWidth}px`);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(list);
		return () => observer.disconnect();
	}

	// Moves a segmented control's highlight under the picked option, and keeps it there when the
	// control resizes. The first placement doesn't slide, so the page doesn't animate on load.
	function followPicked(current: string) {
		return (track: HTMLElement) => {
			const place = () => {
				const picked = track.querySelector<HTMLElement>(`[data-choice="${CSS.escape(current)}"]`);
				if (!picked) return;
				track.style.setProperty('--picked-left', `${picked.offsetLeft}px`);
				track.style.setProperty('--picked-width', `${picked.offsetWidth}px`);
			};
			place();
			requestAnimationFrame(() => (track.dataset.placed = ''));
			const observer = new ResizeObserver(place);
			observer.observe(track);
			return () => observer.disconnect();
		};
	}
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
{#snippet sliders()}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 5h5.75M11.75 5h1.75M2.5 11h1.75M7.75 11h5.75" /><circle cx="10" cy="5" r="1.75" /><circle cx="6" cy="11" r="1.75" /></svg>{/snippet}
{#snippet pin()}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 2.5h5M6.5 2.5v4l-2 2.5h7l-2-2.5v-4M8 9v4.5" /></svg>{/snippet}

<!-- The label sits inside the box, before the value. -->
{#snippet numberField(label: string, value: string, unit = '', look = '', disabled = false)}
	<label class="inline-field {look}"><span class="inline-label">{label}</span><input {value} {disabled} />{#if unit}<span class="unit unit-symbol">{unit}</span>{/if}</label>
{/snippet}
{#snippet selectField(label: string, choices: string[])}
	<label class="inline-field"><span class="inline-label">{label}</span><select><button><selectedcontent></selectedcontent></button>{#each choices as choice (choice)}<option>{choice}</option>{/each}</select></label>
{/snippet}
{#snippet title(text: string, help = true)}
	<span class="title"><span class="caps">{text}</span>{#if help}<button class="help" aria-label="About {text}">{@render question()}</button>{/if}</span>
{/snippet}
{#snippet segmented(choices: string[], current: string, choose: (choice: string) => void)}
	<div class="segmented" {@attach followPicked(current)}>
		{#each choices as choice (choice)}<button data-choice={choice} aria-pressed={choice === current} onclick={() => choose(choice)}>{choice}</button>{/each}
	</div>
{/snippet}
{#snippet closeButton()}<button aria-label="Close">{@render cross()}</button>{/snippet}

<div class="showcase">
	<div class="column">
		<!-- Docked, with everything: help, count, icons, a list that scrolls, a fieldset, a section and a footer. -->
		<section class="surface">
			<header class="head">
				{@render title('Curves')}
				<span class="count">{CURVES.length}</span>
				<div class="icons">
					<button aria-label="Add">{@render plus()}</button>
					<button aria-label="More">{@render dots()}</button>
					{@render closeButton()}
				</div>
			</header>
			<div class="body">
				<ul class="rows" style:--visible-rows={VISIBLE_ROWS} {@attach measureScrollbar}>
					{#each CURVES as curve (curve.tag)}
						<li class:fake-hover={curve.look === 'hover'} class:selected={curve.look === 'selected'} class:hidden-curve={curve.look === 'hidden'}>
							<span class="swatch" style:--swatch="var(--curve-{curve.color})"></span>
							<span class="tag">{curve.tag}</span>
							<span class="name">{curve.name}</span>
							{#if curve.badges.length}
								<span class="badges">{#each curve.badges as badge (badge)}<span class="badge {BADGE_TONES[badge]}">{badge}</span>{/each}</span>
							{/if}
							<button class="row-settings" aria-label="Settings for {curve.name}" aria-pressed={settingsFor === curve.tag} onclick={() => (settingsFor = settingsFor === curve.tag ? null : curve.tag)}>{@render sliders()}</button>
						</li>
					{/each}
				</ul>
				<fieldset>
					<legend>{@render title('Adjust')}</legend>
					<div class="pair">
						{@render numberField('Bass', '+2.0', 'dB', 'fake-focus')}
						{@render numberField('Treble', '-1.5', 'dB')}
					</div>
					{@render numberField('Preamp', '-6.0', 'dB')}
				</fieldset>
				<div class="inset">
					<h4 class="section">{@render title('Display')}</h4>
					{@render segmented(['After EQ', 'EQ curve'], display, (choice) => (display = choice))}
					{@render selectField('Smoothing', ['Psychoacoustic, 1/3 octave above 5 kHz', '1/6 octave', 'None'])}
					<div class="toggles">
						<button class="toggle" aria-pressed={lineUp} onclick={() => (lineUp = !lineUp)}>Line up at 0 <span class="unit-symbol">dB</span></button>
						<button class="toggle" aria-pressed={showRaw} onclick={() => (showRaw = !showRaw)}>Show raw</button>
					</div>
				</div>
			</div>
			<footer class="foot">
				<button>Save</button>
				<button class="primary">EQ this</button>
				<button class="danger">Remove</button>
			</footer>
		</section>
	</div>

	<div class="column">
		<!-- Floating, pinned, with a three way choice, an invalid value and disabled fields. -->
		<section class="surface floating">
			<header class="head">
				<span class="panel-name">Filter 3</span>
				<div class="icons">
					<button aria-label="Pin" aria-pressed="true">{@render pin()}</button>
					{@render closeButton()}
				</div>
			</header>
			<div class="body">
				<fieldset>
					<legend>{@render title('Shape')}</legend>
					{@render segmented(['Peak', 'Low shelf', 'High shelf'], filterType, (choice) => (filterType = choice))}
					<div class="pair">
						{@render numberField('Freq', '105', 'Hz')}
						{@render numberField('Gain', '+4.5', 'dB')}
					</div>
				</fieldset>
				<fieldset>
					<legend>{@render title('Limits')}</legend>
					<div class="pair">
						{@render numberField('Min', '200', 'Hz')}
						{@render numberField('Max', '20', 'Hz', 'invalid')}
					</div>
					<p class="field-error">Max has to be above min.</p>
					<div class="pair">
						{@render numberField('Q min', '0.5', '', '', true)}
						{@render numberField('Q max', '6', '', '', true)}
					</div>
				</fieldset>
			</div>
			<footer class="foot">
				<button disabled>Undo</button>
				<button>Every filter</button>
				<button class="danger">Remove</button>
			</footer>
		</section>

		<!-- Docked and empty. -->
		<section class="surface">
			<header class="head">
				{@render title('Targets')}
				<span class="count">0</span>
				<div class="icons">
					<button aria-label="Add">{@render plus()}</button>
				</div>
			</header>
			<div class="body">
				<p class="empty">No targets yet. Add one to compare your curves against it.</p>
				<button class="text-button">Add target</button>
			</div>
		</section>
	</div>

	<div class="column">
		<!-- Floating, named after something long, with a single field and no footer. -->
		<section class="surface floating">
			<header class="head">
				<span class="panel-name">Sennheiser HD 800 S (2020 production, foam mod)</span>
				<div class="icons">{@render closeButton()}</div>
			</header>
			<div class="body">
				<fieldset>
					<legend>{@render title('Offset')}</legend>
					{@render numberField('Level', '-3.0', 'dB')}
				</fieldset>
				<button class="toggle" aria-pressed={hideCurve} onclick={() => (hideCurve = !hideCurve)}>Hide curve</button>
			</div>
		</section>

		<!-- Help: a floating panel of prose. -->
		<section class="surface floating">
			<header class="head">
				{@render title('Smoothing', false)}
				<div class="icons">{@render closeButton()}</div>
			</header>
			<div class="body prose">
				<p>Smoothing averages each point with its neighbors, so narrow peaks from the measurement rig don't drive the EQ.</p>
				<p>Psychoacoustic smoothing widens the window above 5 kHz, where your ears can't resolve narrow detail anyway.</p>
			</div>
		</section>
	</div>
</div>

<style>
	/* Every size and space comes from these, so one change reaches every panel. */
	.showcase {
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
		--pill-height: 16px;
		--scroll-thumb-inset: 1.5px;
		/* The row's height less its two borders, split above and below the pill. */
		--pill-inset: calc((var(--row) - 2px - var(--pill-height)) / 2);
		/* Softer outlines, so a selected or invalid box doesn't look like it bulges. */
		--selected-border: color-mix(in srgb, var(--accent) 50%, transparent);
		/* The same picked colors, solid over the body, for a highlight that has to cover a line
		   under it rather than mix with it. */
		--selected-border-solid: color-mix(in srgb, var(--accent) 50%, var(--background-b));
		--selected-solid: color-mix(in srgb, var(--accent) 14%, var(--background-b));
		--slide: 180ms ease;
		--invalid-border: color-mix(in srgb, var(--danger) 50%, transparent);
		--focus-border: var(--selected-border);
		--disabled-opacity: 0.45;
		--r: 8px;
		--r-card: 14px;
		--caps-size: 10.5px;
		--title-size: 12.5px;
		/* Text that wraps gets a whole pixel line height, so what's below it stays on the pixel
		   grid and its borders draw crisp. */
		--text-line: 18px;
		--text-small-line: 16px;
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
	.column {
		flex: 1 1 280px;
		max-width: 340px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 16px;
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
	/* Plain boxes, not native widgets, so the browser snaps their borders to device pixels like
	   any other box's. */
	button,
	input,
	select {
		appearance: none;
		border: 1px solid var(--line);
		border-radius: var(--r);
		background: var(--field);
		color: var(--text);
	}
	/* Hover lightens the fill and leaves the line alone. The app's old global hover grays it. */
	button:hover:not(:disabled),
	select:hover {
		border-color: var(--line);
		background: var(--field-hover);
	}
	/* Focus is the same soft outline as selected, in place of the usual border, so it's never
	   thicker than any other line. */
	button:focus-visible {
		outline: none;
		border-color: var(--focus-border);
	}
	button:disabled,
	.inline-field:has(:disabled) {
		opacity: var(--disabled-opacity);
		cursor: not-allowed;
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
	.text-button,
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
	/* A name can be any length, so it gives way to the icons. */
	.panel-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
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
	.help:hover:not(:disabled) {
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
		display: flex;
		flex-direction: column;
		background: var(--background-b);
		border: 1px solid var(--line);
		border-radius: var(--r-card);
		box-shadow: 0 6px 20px rgb(0 0 0 / 0.35);
		overflow: hidden;
	}
	.surface.floating {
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
		flex: none;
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

	/* Rows share columns, so the tag column is as wide as the widest tag and every gap is the
	   same: swatch, tag, name, any pills, then the settings button. Past a few rows, the list
	   scrolls. */
	.rows {
		list-style: none;
		/* The list reaches into the panel's right padding, for the scrollbar. */
		margin: 0 calc(var(--pad) * -1) 0 0;
		padding: 0 max(0px, calc(var(--pad) - var(--scrollbar-room, 0px))) 0 0;
		display: grid;
		grid-template-columns: auto max-content minmax(0, 1fr) auto auto;
		row-gap: var(--space-stack);
		max-height: calc(var(--visible-rows) * var(--row) + (var(--visible-rows) - 1) * var(--space-stack));
		overflow-y: auto;
		/* Room for the scrollbar is kept even when the list fits, so rows never change width. */
		scrollbar-gutter: stable;
		/* Where rows are hidden above or below, the whole list fades out, scrollbar too, instead
		   of stopping at a hard edge. */
		mask-image: linear-gradient(to bottom, transparent, black var(--fade-top), black calc(100% - var(--fade-bottom)), transparent);
		animation: fade-hidden-rows linear both;
		animation-timeline: scroll(self);
	}
	/* Only Chromium draws a scrollbar this slim. Other browsers get their thin one. */
	@supports not selector(::-webkit-scrollbar) {
		.rows {
			scrollbar-width: thin;
			scrollbar-color: var(--line) transparent;
		}
	}
	.rows::-webkit-scrollbar {
		width: var(--pad);
	}
	.rows::-webkit-scrollbar-track {
		background: transparent;
	}
	/* A thin thumb centered in the lane, by a clear border around a clipped fill. */
	.rows::-webkit-scrollbar-thumb {
		border: var(--scroll-thumb-inset) solid transparent;
		border-radius: 999px;
		background: var(--line) padding-box;
	}
	.rows::-webkit-scrollbar-thumb:hover {
		background-color: var(--faint);
	}
	@property --fade-top {
		syntax: '<length>';
		inherits: false;
		initial-value: 0px;
	}
	@property --fade-bottom {
		syntax: '<length>';
		inherits: false;
		initial-value: 0px;
	}
	/* Each edge fades only while there's more past it. A list that fits never animates, so it
	   never fades. */
	@keyframes fade-hidden-rows {
		0% {
			--fade-top: 0px;
			--fade-bottom: var(--row);
		}
		10%,
		90% {
			--fade-top: var(--row);
			--fade-bottom: var(--row);
		}
		100% {
			--fade-top: var(--row);
			--fade-bottom: 0px;
		}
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
	.hidden-curve .swatch,
	.hidden-curve .name {
		opacity: var(--disabled-opacity);
	}
	.swatch {
		width: 12px;
		border-top: 2.5px solid var(--swatch);
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* Badges are outlined pills. In a row, the space above, below and to the right of them is the
	   same, so they sit evenly in the row's corner. */
	/* The settings button is as tall as a pill, so it sits evenly in the row's corner too. */
	.rows li {
		padding-right: var(--pill-inset);
	}
	.row-settings {
		grid-column: 5;
		display: grid;
		place-items: center;
		width: var(--pill-height);
		height: var(--pill-height);
		padding: 0;
		border-color: transparent;
		border-radius: 50%;
		corner-shape: round;
		background: transparent;
		color: var(--faint);
	}
	.row-settings:hover:not(:disabled) {
		border-color: var(--line);
		color: var(--text);
	}
	.row-settings svg {
		width: 12px;
		height: 12px;
		stroke-width: 1.4;
	}
	.badges {
		grid-column: 4;
		justify-self: end;
		display: flex;
		gap: 4px;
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
	.badge.faint {
		--tone: var(--faint);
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
	.empty,
	.prose p,
	.field-error {
		margin: 0;
		padding: 0 var(--pad);
	}
	.empty,
	.prose p {
		line-height: var(--text-line);
	}
	.empty {
		color: var(--faint);
	}
	.prose p {
		color: var(--text-secondary);
	}
	.field-error {
		color: var(--danger);
		font-size: var(--text-small);
		line-height: var(--text-small-line);
	}

	/* Two fields side by side. */
	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-inline);
	}
	.toggles {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-inline);
	}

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
	.inline-field:focus-within,
	.inline-field.fake-focus {
		border-color: var(--focus-border);
	}
	.inline-field.invalid {
		border-color: var(--invalid-border);
	}
	.inline-field.invalid input {
		color: var(--danger);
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
		text-overflow: ellipsis;
	}
	.inline-field input {
		text-align: right;
	}
	.inline-field select:hover {
		background: transparent;
	}
	/* A long pick ends in an ellipsis before the arrow, instead of running under it. */
	.inline-field select button {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		width: 100%;
		height: 100%;
		padding: 0;
		border: none;
		background: transparent;
	}
	.inline-field selectedcontent {
		display: block;
		min-width: 0;
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* Segmented: one control with its own border, and one highlight that slides to the picked
	   option. The highlight is the option plus the control's border all round, so its outline
	   lies exactly on the control's lines, the same size as any other box. */
	.segmented {
		position: relative;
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
	.segmented::before {
		content: '';
		position: absolute;
		top: -1px;
		bottom: -1px;
		left: calc(var(--picked-left, 0px) - 1px);
		width: calc(var(--picked-width, 0px) + 2px);
		border: 1px solid var(--selected-border-solid);
		border-radius: var(--r);
		background: var(--selected-solid);
	}
	.segmented:global([data-placed])::before {
		transition:
			left var(--slide),
			width var(--slide);
	}
	.segmented:has(:focus-visible) {
		border-color: var(--focus-border);
	}
	.segmented button {
		position: relative;
		height: 100%;
		padding: 0 10px;
		border: none;
		border-radius: 0;
		background: transparent;
		color: var(--muted);
		white-space: nowrap;
		transition: color var(--slide);
	}
	.segmented button:hover:not(:disabled) {
		background: transparent;
		color: var(--text);
	}
	/* Anything picked or on: a soft accent outline with a tinted fill. */
	.rows .selected,
	.toggle[aria-pressed='true'],
	.icons button[aria-pressed='true'],
	.row-settings[aria-pressed='true'] {
		border-color: var(--selected-border);
		background: var(--selected);
	}
	.segmented button[aria-pressed='true'],
	.toggle[aria-pressed='true'],
	.icons button[aria-pressed='true'],
	.row-settings[aria-pressed='true'] {
		color: var(--accent);
	}

	/* Text buttons */
	.foot button,
	.toggle,
	.text-button {
		align-self: flex-start;
		height: var(--row);
		padding: 0 10px;
		color: var(--text);
	}
	.toggle {
		color: var(--muted);
	}
	/* The main action: accent text, with the usual border since nothing is picked. */
	.foot .primary {
		color: var(--accent);
	}
	.foot .danger {
		color: var(--danger);
		margin-left: auto;
	}
</style>
