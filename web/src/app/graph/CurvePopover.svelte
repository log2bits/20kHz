<script lang="ts">
	// A curve's settings, opened from the legend. How it's drawn comes first. Its DF sits below,
	// since only people who know what a DF is will want to change it. Which curve the EQ fits and
	// aims for is picked on the EQ page.
	import Select from '../ui/Select.svelte';
	import Field from '../ui/Field.svelte';
	import Switch from '../ui/Switch.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import DfMark from '../ui/DfMark.svelte';
	import DfGuide from '../ui/DfGuide.svelte';
	import CurveKindFields from '../ui/CurveKindFields.svelte';
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import SimilarPopover from './SimilarPopover.svelte';
	import { dfMenu, SMOOTHING_MENU, smoothingOf, withCurrent } from '../curveChoices';
	import { NO_COMPENSATION, type Display, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import { productOf } from '../../lib/origin';
	import type { NamedCurve } from '../../lib/types';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { graphScale } from '../../lib/graphScale.svelte';
	import { preferenceBoundsOf } from './scene';
	import { curveText } from '../../lib/curveExport';
	import { saveText } from '../../lib/imageExport';
	import { tagList } from '../../lib/expression';
	import type { Workspaces } from '../../lib/workspaces.svelte';

	const SHOW_CHOICES: { value: Display; label: string }[] = [
		{ value: 'solid', label: 'Visible' },
		{ value: 'hidden', label: 'Hidden' },
	];
	type LineStyle = 'solid' | 'dashed';

	let {
		item,
		library,
		sources,
		compensations,
		workspaces,
	}: { item: LibraryItem; library: Library; sources: Sources; compensations: NamedCurve[]; workspaces?: Workspaces } = $props();

	const isBounds = $derived(item.kind === 'bounds');
	/** Vs preference, the bounds whose middle the graph is drawn against when no curve is picked. */
	const isReference = $derived(graphScale.versusPreference && preferenceBoundsOf(library)?.id === item.id);
	/** And whether they are what it's drawn against now. */
	const reference = $derived(isReference && (library.flatId === null || library.flatId === item.id));
	const styleChoices: { value: LineStyle; label: string }[] = [
		{ value: 'solid', label: 'Solid' },
		{ value: 'dashed', label: 'Dashed' },
	];

	/** A file or one database measurement says what it is through its kind and DF, since either
	 *  could be filed wrong. A target or an average, or a curve in a view that can't move it to
	 *  another workspace, picks its DF straight. */
	const byRig = $derived(
		item.kind === 'curve' &&
			!item.average &&
			(item.origin === null || item.origin.from === 'measurement' || item.origin.from === 'file') &&
			!!workspaces &&
			deviceMode.category !== null,
	);
	/** A product's average can be drawn as either kind of headphone, for one filed wrong. */
	const averagedProduct = $derived(item.kind === 'curve' && item.average ? productOf(item.origin) : null);
	const kindMovable = $derived(averagedProduct !== null && !!workspaces?.canMove(item) && deviceMode.category !== null);
	const filedAs = $derived(averagedProduct !== null ? (sources.database.product(averagedProduct)?.category ?? null) : null);
	const kindChoices = $derived(
		(['iem', 'headphones'] as const).map((value) => ({ value, label: value === 'iem' ? 'In-ear' : 'Headphone', hint: value === filedAs ? 'What the database files it as' : undefined })),
	);
	let similarButton = $state<HTMLButtonElement | null>(null);
	let showSimilar = $state(false);
	let guideButton = $state<HTMLButtonElement | null>(null);
	let showGuide = $state(false);
	const drawn = $derived(library.drawn.get(item.id));
	const inputs = $derived(item.kind === 'expression' ? library.inputsOf(item) : []);

	/** The curve as drawn: DF off, smoothed, lined up, and worked out for an expression. */
	function download() {
		if (drawn && !drawn.error) saveText(curveText(item.name, drawn), item.name);
	}
</script>

<div class="stack">
	{#if item.kind === 'expression'}
		{@const expression = item}
		<Field label="Expression">
			<input class="numbers field-box" value={expression.expression} spellcheck="false" onchange={(event) => library.change(expression.id, { expression: event.currentTarget.value })} />
		</Field>
		{#if drawn?.error}<p class="note problem">{drawn.error}</p>{/if}
		<p class="note">
			Freezing keeps the current curve and stops following {inputs.length > 0 ? tagList(inputs.map((input) => input.tag)) : 'its inputs'}, so you can remove them. Removing one freezes it automatically.
		</p>
		<button class="list-row action" disabled={!!drawn?.error} onclick={() => library.freeze(expression.id)}><span class="label">Freeze</span></button>
	{/if}

	<Field label="Show">
		<Segmented value={item.display} choices={SHOW_CHOICES} label="Show" onchange={(display: Display) => library.change(item.id, { display })} />
	</Field>
	{#if !isBounds}
		<Field label="Line">
			<Segmented value={item.dashed ? 'dashed' : 'solid'} choices={styleChoices} label="Line" onchange={(style: LineStyle) => library.change(item.id, { dashed: style === 'dashed' })} />
		</Field>
	{/if}
	<Field label="Smoothing">
		<Select ariaLabel="Smoothing" value={String(item.smoothing)} choices={SMOOTHING_MENU} onchange={(value) => library.change(item.id, { smoothing: smoothingOf(value) })} />
	</Field>
	<!-- Vs preference, the graph is drawn against the middle of these bounds unless another curve
	     is picked, so for them it's on, and stays on. -->
	{#if isReference}
		<Switch label="Others relative to this" checked={reference} disabled={reference} title={reference ? 'Vs preference draws every curve against the middle of these bounds, so this stays on. Pick another view in the vs menu to turn it off.' : 'Draws every curve against the middle of these bounds again'} onchange={() => (library.flatId = null)}>Others relative to this</Switch>
	{:else}
		<Switch label="Others relative to this" checked={library.flatId === item.id} title="Draws every other curve relative to this one, so this one lies flat at 0 dB" onchange={() => library.toggleFlat(item.id)}>Others relative to this</Switch>
	{/if}

	{#if item.kind === 'curve' && byRig}
		<div class="divider"></div>
		<CurveKindFields {item} {library} {sources} onmove={(mode) => workspaces?.moveCurve(item.id, mode)} />
		<!-- A guessed DF's note would repeat the fingerprint's line. -->
		{#if item.dfStatus && item.dfStatus.df === item.df && item.dfStatus.kind !== 'guessed'}
			<p class="note status"><DfMark status={item.dfStatus} /><span>{item.dfStatus.text}</span></p>
		{/if}
	{:else if item.kind === 'curve' && !deviceMode.drawsRaw}
		<div class="divider"></div>
		{#if kindMovable && deviceMode.category}
			<Field label="Product">
				<Segmented value={deviceMode.category} choices={kindChoices} label="Product" onchange={(choice: 'iem' | 'headphones') => choice !== deviceMode.category && workspaces?.moveCurve(item.id, choice)} />
			</Field>
		{/if}
		<Field label="DF">
			<Select ariaLabel="DF" value={item.df} choices={dfMenu(withCurrent(sources.pickableCompensations, compensations, item.df))} onchange={(df) => library.chooseDf(item.id, df)} />
			<button bind:this={guideButton} class="control quiet square" class:open={showGuide} aria-label="Which DF to use" title="Which DF to use" onclick={() => (showGuide = !showGuide)}><Icon name="info" size={14} /></button>
		</Field>
		<Popover bind:open={showGuide} anchor={guideButton} label="Which DF to use" title="Which DF to use" width={380}>
			<DfGuide current={item.df} pickable={sources.pickableCompensations.map((compensation) => compensation.id)} />
		</Popover>
		{#if item.average && item.df === NO_COMPENSATION}
			<p class="note">Already compensated. Each measurement had its DF off before averaging.</p>
		{:else if item.dfStatus && item.dfStatus.df === item.df}
			<p class="note status"><DfMark status={item.dfStatus} /><span>{item.dfStatus.text}</span></p>
		{/if}
	{/if}

	<div class="divider"></div>
	<div class="inline">
		{#if item.link}
			<a class="control quiet square" href={item.link.url} target="_blank" rel="noreferrer" aria-label="Open on {item.link.label}" title="Open on {item.link.label}"><Icon name="link" size={14} /></a>
		{/if}
		<button bind:this={similarButton} class="control quiet square" class:open={showSimilar} disabled={!drawn || !!drawn.error || item.kind === 'bounds'} aria-label="Similar products" title="Products in the database that sound closest to this" onclick={() => (showSimilar = !showSimilar)}><Icon name="similar" size={14} /></button>
		<button class="control quiet square" disabled={!drawn || !!drawn.error} aria-label="Download as .txt" title="Download the curve as drawn, as a .txt file" onclick={download}><Icon name="download" size={14} /></button>
		<button class="control quiet square end" aria-label="Remove" title="Remove from the graph" onclick={() => library.remove(item.id)}><Icon name="trash" size={14} /></button>
	</div>
</div>

<SimilarPopover {library} {sources} {item} anchor={similarButton} bind:open={showSimilar} />

<style>
	.status {
		display: flex;
		gap: var(--icon-gap);
	}
	.inline > a {
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}
</style>
