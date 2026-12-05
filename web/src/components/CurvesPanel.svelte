<script lang="ts">
	import CurveSettings from './CurveSettings.svelte';
	import CrossIcon from './CrossIcon.svelte';
	import FloatingPanel from './FloatingPanel.svelte';
	import Help from './Help.svelte';
	import Panel from './Panel.svelte';
	import SimilarPanel from './SimilarPanel.svelte';
	import DfStatusIcon from './DfStatusIcon.svelte';
	import WarningIcon from './WarningIcon.svelte';
	import { curveText } from '../lib/curveExport';
	import { tagList } from '../lib/expression';
	import { saveText } from '../lib/imageExport';
	import { DISPLAY_CYCLE, DISPLAY_LABELS, type Library, type LibraryItem } from '../lib/library.svelte';
	import type { Sources } from '../lib/sources.svelte';
	import type { NamedCurve } from '../lib/types';

	let { library, sources, compensations }: { library: Library; sources: Sources; compensations: NamedCurve[] } = $props();

	function nextDisplay(item: LibraryItem): string {
		return DISPLAY_LABELS[DISPLAY_CYCLE[(DISPLAY_CYCLE.indexOf(item.display) + 1) % DISPLAY_CYCLE.length]].toLowerCase();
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
	}

	const CURVE_FILES = '.txt,.csv,.json,.tsv,.dat,text/*';

	let addingBounds = $state(false);
	let upperFiles = $state<File[]>([]);
	let lowerFiles = $state<File[]>([]);

	function filesOf(event: Event & { currentTarget: HTMLInputElement }): File[] {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		return files;
	}

	async function addBounds() {
		await sources.addBounds(upperFiles, lowerFiles);
		addingBounds = false;
		upperFiles = [];
		lowerFiles = [];
	}

	/** A gear outline in a 24 by 24 box, teeth alternating between two radii. */
	const COG_TEETH = 8;
	const COG_PATH = (() => {
		const points: string[] = [];
		const stepsPerTooth = 4;
		const radii = [10.5, 10.5, 8, 8];
		const total = COG_TEETH * stepsPerTooth;
		for (let step = 0; step < total; step++) {
			const angle = ((step + 0.5) / total) * 2 * Math.PI;
			const radius = radii[step % stepsPerTooth];
			points.push(`${(12 + radius * Math.cos(angle)).toFixed(2)} ${(12 + radius * Math.sin(angle)).toFixed(2)}`);
		}
		return `M${points.join('L')}Z`;
	})();

	const settingsPanelId = (id: string) => `curve-settings-${id}`;
	const similarPanelId = (id: string) => `curve-similar-${id}`;
</script>

<Panel title="Curves">
	{#snippet help()}
		<Help title="Curves">
			<p>Everything on the graph. Click a curve's color to make it faint or hide it. Its tag, like c1, is its name in expressions.</p>
			<p>The mark under the tag says how far to trust its DF. A check is verified for its rig. "AI 92%" is a guess from its shape. A warning means no DF is known, so it's raw.</p>
			<p>The cog opens its settings. Clicking a line on the graph picks its curve here.</p>
			<p>An expression is a curve made with math on the others, like <code>avg(c1..c4)</code>. Bounds are an upper and a lower curve, drawn as one shaded band. The EQ can aim for the middle or keep the headphone's shape inside them.</p>
		</Help>
	{/snippet}
	{#if library.items.length === 0}
		<p class="hint">
			Search above for headphones, targets, bounds and DF curves, or add your own files here. Pick two files for left and right and they get averaged. Add as many as you like to compare them.
		</p>
	{:else}
		<ul class="items">
			{#each library.items as item (item.id)}
				{@const isFlat = library.flatId === item.id}
				<li class:selected={library.selectedId === item.id} {@attach scrollWhenSelected(item.id)}>
					<div class="row">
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
						{#if item.kind === 'expression' && library.drawn.get(item.id)?.error}
							<WarningIcon text={library.drawn.get(item.id)?.error ?? ''} />
						{/if}
						<button class="name" class:off={item.display === 'hidden'} popovertarget={settingsPanelId(item.id)} title={item.name}>
							{item.name}
						</button>
						<button class="small remove" onclick={() => library.remove(item.id)} aria-label="Remove {item.name}" title="Remove"><CrossIcon /></button>
					</div>
					<div class="actions">
						<span class="df-status">
							{#if item.dfStatus && item.dfStatus.df === item.df}<DfStatusIcon status={item.dfStatus} />{/if}
						</span>
						<button
							class="icon"
							class:on={isFlat}
							onclick={() => library.toggleFlat(item.id)}
							aria-pressed={isFlat}
							aria-label="Draw {item.name} as flat"
							title={isFlat ? 'Back to drawing every curve as measured' : 'Draw this curve as flat, with the others relative to it'}
						>
							<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h12" /><path d="M2 4v8M14 4v8" class="ends" /></svg>
						</button>
						<button
							class="icon"
							class:on={library.similarId === item.id}
							popovertarget={similarPanelId(item.id)}
							aria-expanded={library.similarId === item.id}
							aria-label="Headphones that sound like {item.name}"
							title="Find headphones that sound like this"
						>
							<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.2" /><path d="M10.2 10.2 14 14" /></svg>
						</button>
						<button
							class="icon"
							onclick={() => saveCurve(item)}
							disabled={!!library.drawn.get(item.id)?.error}
							aria-label="Save {item.name} as text"
							title="Save as a frequency and dB text file, as drawn"
						>
							<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5" /><path d="M3 13h10" /></svg>
						</button>
						<button
							class="icon"
							class:on={library.openId === item.id}
							popovertarget={settingsPanelId(item.id)}
							aria-expanded={library.openId === item.id}
							aria-label="{item.name} settings"
							title="Settings"
						>
							<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d={COG_PATH} /></svg>
						</button>
					</div>
					<FloatingPanel
						id={settingsPanelId(item.id)}
						title="{item.name} settings"
						bind:open={
							() => library.openId === item.id,
							(isOpen) => (library.openId = isOpen ? item.id : library.openId === item.id ? null : library.openId)
						}
					>
						<CurveSettings {library} {sources} {item} {compensations} />
					</FloatingPanel>
					<FloatingPanel
						id={similarPanelId(item.id)}
						title="Sounds like {item.name}"
						width={440}
						bind:open={
							() => library.similarId === item.id,
							(isOpen) => (library.similarId = isOpen ? item.id : library.similarId === item.id ? null : library.similarId)
						}
					>
						{#if library.similarId === item.id}<SimilarPanel {library} {sources} {item} />{/if}
					</FloatingPanel>
				</li>
			{/each}
		</ul>
	{/if}

	<div class="add">
		<label class="add-button">
			<span>Add a curve</span>
			<input type="file" accept={CURVE_FILES} multiple onchange={(event) => sources.addFiles(filesOf(event))} />
		</label>
		<button class="add-button" onclick={addExpression} title="A curve made with math on the others, like avg(c1..c4) or c3 + c1 - c2">Add expression</button>
		<button class="add-button" onclick={() => (addingBounds = !addingBounds)} aria-expanded={addingBounds}>Add bounds</button>
	</div>
	{#if addingBounds}
		<div class="bounds-form">
			<label class="field">
				<span>Upper bound</span>
				<input type="file" accept={CURVE_FILES} onchange={(event) => (upperFiles = filesOf(event))} />
			</label>
			<label class="field">
				<span>Lower bound</span>
				<input type="file" accept={CURVE_FILES} onchange={(event) => (lowerFiles = filesOf(event))} />
			</label>
			<button onclick={addBounds} disabled={upperFiles.length === 0 || lowerFiles.length === 0}>Add these bounds</button>
		</div>
	{/if}
	{#if library.error}<p class="error">{library.error}</p>{/if}
</Panel>

<style>
	.items {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	li {
		border: 1px solid var(--border);
		border-radius: var(--radius);
		padding: 4px 8px 6px 4px;
	}
	li.selected {
		border-color: var(--after);
		background: var(--selected);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}
	.actions {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 4px;
	}
	.swatch-button {
		background: none;
		border: none;
		padding: 6px 4px;
		display: flex;
	}
	/* Lines up under the curve's tag: the swatch button's width plus the row's gap. */
	.df-status {
		display: flex;
		margin-right: auto;
		padding-left: 34px;
	}
	.swatch {
		width: 20px;
		height: 0;
		border-top: 3px solid var(--swatch);
	}
	.swatch.dashed {
		border-top-style: dashed;
	}
	.swatch.band {
		height: 10px;
		border: 1px solid var(--swatch);
		background: color-mix(in srgb, var(--swatch) 30%, transparent);
		border-radius: 2px;
		box-sizing: border-box;
	}
	.swatch.faint {
		opacity: 0.35;
	}
	.swatch.hidden {
		opacity: 0.15;
		border-top-style: dotted;
	}
	.tag {
		flex: none;
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--muted);
		min-width: 2.2em;
	}
	.name {
		flex: 1;
		min-width: 0;
		text-align: left;
		background: none;
		border: none;
		padding: 4px 0;
		color: var(--text);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name.off {
		color: var(--muted);
	}
	.icon {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 24px;
		padding: 0;
		color: var(--text-secondary);
		background: var(--panel);
	}
	.icon svg {
		width: 15px;
		height: 15px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.icon .ends {
		stroke-width: 1.4;
		opacity: 0.6;
	}
	.icon.on {
		border-color: var(--after);
		color: var(--text);
	}
	.small {
		font-size: 12px;
		padding: 2px 8px;
		flex: none;
	}
	.remove {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		color: var(--muted);
		background: var(--panel);
	}
	.add {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.add-button {
		position: relative;
		padding: 5px 12px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--raised);
		color: var(--text);
		font-size: 13px;
		text-align: center;
		white-space: nowrap;
		flex: 1 1 auto;
		cursor: pointer;
	}
	label.add-button:first-child {
		border-color: var(--after);
	}
	.add-button:hover {
		background: var(--selected);
	}
	.add-button input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.bounds-form {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.field input {
		font-size: 12px;
		max-width: 100%;
	}
	.hint {
		margin: 0;
		font-size: 12px;
		color: var(--muted);
	}
	.error {
		margin: 0;
		color: var(--danger);
	}
</style>
