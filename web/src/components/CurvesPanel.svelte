<script lang="ts">
	import CurveSettings from './CurveSettings.svelte';
	import FloatingPanel from './FloatingPanel.svelte';
	import Help from './Help.svelte';
	import SimilarPanel from './SimilarPanel.svelte';
	import DfStatusIcon from './DfStatusIcon.svelte';
	import WarningIcon from './WarningIcon.svelte';
	import { curveText } from '../lib/curveExport';
	import { tagList } from '../lib/expression';
	import { saveText } from '../lib/imageExport';
	import { DISPLAY_CYCLE, DISPLAY_LABELS, isLine, type Library, type LibraryItem } from '../lib/library.svelte';
	import type { Sources } from '../lib/sources.svelte';
	import type { NamedCurve } from '../lib/types';

	let { library, sources, compensations, eqMode }: { library: Library; sources: Sources; compensations: NamedCurve[]; eqMode: boolean } = $props();

	const CURVE_FILES = '.txt,.csv,.json,.tsv,.dat,text/*';
	const ADD_PANEL_ID = 'add-curve';
	const SETTINGS_WIDTH = 440;
	const SIMILAR_WIDTH = 440;
	let showAdd = $state(false);

	function nextDisplay(item: LibraryItem): string {
		return DISPLAY_LABELS[DISPLAY_CYCLE[(DISPLAY_CYCLE.indexOf(item.display) + 1) % DISPLAY_CYCLE.length]].toLowerCase();
	}

	/** The muted text after a curve's name: who published it, or what it's made of. */
	function subtitle(item: LibraryItem): string {
		if (item.kind === 'expression') return item.expression;
		if (item.kind === 'bounds') return 'bounds';
		return item.link?.label ?? '';
	}

	function roleOf(item: LibraryItem): string | null {
		if (!eqMode) return null;
		if (item.id === library.eq.measurementId) return 'EQ';
		if (item.id === library.eq.targetId) return 'target';
		return null;
	}

	/** Saves the curve as drawn: DF off, smoothed, lined up, and worked out for an expression. */
	function saveCurve(item: LibraryItem) {
		const drawn = library.drawn.get(item.id);
		if (drawn && !drawn.error) saveText(curveText(item.name, drawn), item.name);
	}

	/** Brings a curve's row into view when it's picked on the graph. */
	function scrollWhenSelected(id: string) {
		return (row: HTMLElement) => {
			if (library.selectedId === id) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
		};
	}

	/** Starts an expression averaging the curves already in the list. */
	function addExpression() {
		const tags = library.items.filter((item) => item.kind === 'curve').map((item) => item.tag);
		library.addExpression(tags.length > 0 ? `avg(${tagList(tags)})` : '');
		showAdd = false;
	}

	let upperFiles = $state<File[]>([]);
	let lowerFiles = $state<File[]>([]);

	function filesOf(event: Event & { currentTarget: HTMLInputElement }): File[] {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		return files;
	}

	async function addFiles(event: Event & { currentTarget: HTMLInputElement }) {
		showAdd = false;
		await sources.addFiles(filesOf(event));
	}

	async function addBounds() {
		await sources.addBounds(upperFiles, lowerFiles);
		showAdd = false;
		upperFiles = [];
		lowerFiles = [];
	}

	const settingsPanelId = (id: string) => `curve-settings-${id}`;
	const similarPanelId = (id: string) => `curve-similar-${id}`;
</script>

<section class="card curves" aria-label="Curves">
	<div class="card-head">
		<h2>Curves</h2>
		<span class="count">{library.items.length}</span>
		<Help title="Curves">
			<p>Everything on the graph. Click a curve's color to make it faint or hide it. Its tag, like c1, is its name in expressions.</p>
			<p>A check means its DF is verified for its rig. A warning means no DF is known, so it's drawn raw. No mark means an analysis of its shape guessed the DF.</p>
			<p>Click a name to pick its line on the graph. The dots open its settings.</p>
			<p>An expression is a curve made with math on the others, like <code>avg(c1..c4)</code>. Bounds are an upper and a lower curve, drawn as one shaded band.</p>
		</Help>
		<button class="icon-button push" popovertarget={ADD_PANEL_ID} aria-expanded={showAdd} aria-label="Add a curve" title="Add a curve">
			<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2.5v9M2.5 7h9" /></svg>
		</button>
	</div>

	{#if library.items.length === 0}
		<p class="hint">Search above for headphones, targets and DF curves, or drop your own files here.</p>
	{:else}
		<ul class="items">
			{#each library.items as item (item.id)}
				{@const role = roleOf(item)}
				{@const error = item.kind === 'expression' ? library.drawn.get(item.id)?.error : undefined}
				<li class:selected={library.selectedId === item.id} class:off={item.display === 'hidden'} {@attach scrollWhenSelected(item.id)}>
					<button
						class="swatch-button"
						onclick={() => library.cycleDisplay(item.id)}
						aria-label="{item.name} is {DISPLAY_LABELS[item.display].toLowerCase()}. Make it {nextDisplay(item)}"
						title="{DISPLAY_LABELS[item.display]}. Click for {nextDisplay(item)}."
					>
						<span
							class="swatch {item.display}"
							class:dashed={item.id === library.eq.targetId}
							class:band={item.kind === 'bounds'}
							style:--swatch={library.colorOf(item)}
						></span>
					</button>
					<span class="tag" title="Its name in expressions">c{item.tag}</span>
					<button class="name" onclick={() => (library.selectedId = library.selectedId === item.id ? null : item.id)} title={item.name} aria-pressed={library.selectedId === item.id}>
						{item.name} <span class="sub">{subtitle(item)}</span>
					</button>
					{#if role}<span class="role">{role}</span>{/if}
					{#if error}<WarningIcon text={error} />{/if}
					<span class="df-status">
						{#if item.dfStatus && item.dfStatus.df === item.df}<DfStatusIcon status={item.dfStatus} />{/if}
					</span>
					<button
						class="more"
						class:on={library.openId === item.id}
						popovertarget={settingsPanelId(item.id)}
						aria-expanded={library.openId === item.id}
						aria-label="{item.name} settings"
						title="Settings"
					>
						<svg viewBox="0 0 14 14" aria-hidden="true"><circle cx="3" cy="7" r="1.2" /><circle cx="7" cy="7" r="1.2" /><circle cx="11" cy="7" r="1.2" /></svg>
					</button>
					<FloatingPanel
						id={settingsPanelId(item.id)}
						title={item.name}
						width={SETTINGS_WIDTH}
						bind:open={
							() => library.openId === item.id,
							(isOpen) => (library.openId = isOpen ? item.id : library.openId === item.id ? null : library.openId)
						}
					>
						<div class="actions">
							{#if isLine(item)}
								<button
									aria-pressed={library.eq.measurementId === item.id}
									onclick={() => library.setEq({ measurementId: item.id, targetId: library.eq.targetId === item.id ? null : library.eq.targetId })}
									title="Fit an EQ that moves this curve toward the target">EQ this</button
								>
							{/if}
							<button
								aria-pressed={library.eq.targetId === item.id}
								onclick={() => library.setEq({ targetId: item.id, measurementId: library.eq.measurementId === item.id ? null : library.eq.measurementId })}
								title="The curve or bounds the EQ aims for">Use as target</button
							>
							<button aria-pressed={library.flatId === item.id} onclick={() => library.toggleFlat(item.id)} title="Draw this curve as flat, with the others relative to it">Flat</button>
							<button
								popovertarget={similarPanelId(item.id)}
								aria-expanded={library.similarId === item.id}
								title="Find headphones that sound like this">Sounds like...</button
							>
							<button onclick={() => saveCurve(item)} disabled={!!error} title="Save as a frequency and dB text file, as drawn">Save</button>
							<button class="remove" onclick={() => library.remove(item.id)}>Remove</button>
						</div>
						<CurveSettings {library} {sources} {item} {compensations} />
						<FloatingPanel
							id={similarPanelId(item.id)}
							title="Sounds like {item.name}"
							width={SIMILAR_WIDTH}
							bind:open={
								() => library.similarId === item.id,
								(isOpen) => (library.similarId = isOpen ? item.id : library.similarId === item.id ? null : library.similarId)
							}
						>
							{#if library.similarId === item.id}<SimilarPanel {library} {sources} {item} />{/if}
						</FloatingPanel>
					</FloatingPanel>
				</li>
			{/each}
		</ul>
	{/if}
	{#if library.error}<p class="error">{library.error}</p>{/if}

	<FloatingPanel id={ADD_PANEL_ID} title="Add a curve" width={280} bind:open={showAdd}>
		<div class="add">
			<label class="file-button">
				<span>Measurement or target files</span>
				<input type="file" accept={CURVE_FILES} multiple onchange={addFiles} />
			</label>
			<p class="note">Pick two for left and right and they get averaged. Dropping files anywhere works too.</p>
			<button onclick={addExpression} title="A curve made with math on the others, like avg(c1..c4) or c3 + c1 - c2">Expression</button>
			<fieldset>
				<legend>Bounds</legend>
				<label class="field">
					<span>Upper</span>
					<input type="file" accept={CURVE_FILES} onchange={(event) => (upperFiles = filesOf(event))} />
				</label>
				<label class="field">
					<span>Lower</span>
					<input type="file" accept={CURVE_FILES} onchange={(event) => (lowerFiles = filesOf(event))} />
				</label>
				<button onclick={addBounds} disabled={upperFiles.length === 0 || lowerFiles.length === 0}>Add these bounds</button>
			</fieldset>
		</div>
	</FloatingPanel>
</section>

<style>
	.curves {
		display: flex;
		flex-direction: column;
		max-height: 100%;
	}
	/* Rows sit 4px in and pad 4px more, so their text lines up with the card's title. */
	.items {
		list-style: none;
		margin: 0;
		padding: 0 4px 4px;
		overflow-y: auto;
		scrollbar-width: thin;
	}
	li {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 28px;
		padding: 0 4px;
		border-radius: var(--radius);
	}
	li:hover {
		background: var(--hover);
	}
	li.selected {
		background: var(--selected);
	}
	.swatch-button {
		flex: none;
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		padding: 0;
		border: none;
		background: none;
	}
	.swatch {
		width: 12px;
		height: 0;
		border-top: 2.5px solid var(--swatch);
	}
	.swatch.dashed {
		border-top-style: dashed;
	}
	.swatch.band {
		height: 8px;
		border: 1px solid var(--swatch);
		background: color-mix(in srgb, var(--swatch) 30%, transparent);
		border-radius: 2px;
	}
	.swatch.faint {
		opacity: 0.35;
	}
	.swatch.hidden {
		opacity: 0.2;
		border-top-style: dotted;
	}
	.tag {
		flex: none;
		width: 2.2em;
		color: var(--faint);
		font-size: var(--text-small);
	}
	.name {
		flex: 1;
		min-width: 0;
		padding: 0;
		border: none;
		background: none;
		text-align: left;
		color: var(--text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	li.off .name {
		color: var(--faint);
	}
	.sub {
		color: var(--faint);
		font-size: var(--text-small);
	}
	.role {
		flex: none;
		padding: 0 4px;
		border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
		border-radius: var(--radius-small);
		color: var(--accent);
		font-size: var(--text-small);
		line-height: 14px;
	}
	.df-status {
		flex: none;
		display: grid;
		place-items: center;
		width: 14px;
	}
	.df-status :global(svg) {
		width: 12px;
		height: 12px;
	}
	.more {
		flex: none;
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		padding: 0;
		border: none;
		background: none;
		color: var(--faint);
	}
	.more svg {
		width: 11px;
		height: 11px;
		fill: currentColor;
	}
	.more:hover,
	.more.on {
		color: var(--text);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin-bottom: 12px;
	}
	.actions button[aria-pressed='true'] {
		border-color: var(--accent);
		color: var(--accent);
	}
	.actions .remove {
		margin-left: auto;
		color: var(--danger);
	}
	.add {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.file-button {
		position: relative;
		padding: 4px 8px;
		border: 1px solid var(--accent);
		border-radius: var(--radius);
		color: var(--text);
		text-align: center;
		cursor: pointer;
	}
	.file-button:hover {
		background: var(--selected);
	}
	.file-button input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.note,
	.hint {
		margin: 0;
		color: var(--faint);
		font-size: var(--text-small);
	}
	.hint {
		padding: 0 var(--card-padding) var(--card-padding);
	}
	fieldset {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 6px 8px 8px;
		border: 1px solid var(--grid);
		border-radius: var(--radius);
	}
	legend {
		color: var(--muted);
		padding: 0 4px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.field input {
		font-size: var(--text-small);
		max-width: 100%;
	}
	.error {
		margin: 0;
		padding: 0 var(--card-padding) var(--card-padding);
		color: var(--danger);
	}
</style>
