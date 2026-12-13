<script lang="ts">
	// Your gear, the Library's third view: a row for each piece, of every kind. Clicking one opens
	// its settings beside it, and + puts its curve on the graph. EQ picks gear on its own, in its
	// headphone picker, so nothing here changes what EQ works on. Hovering a row opens its card,
	// how it sounds, except while its settings are open.
	import Icon from '../ui/Icon.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import GearMenu from './GearMenu.svelte';
	import CurveCard from '../library/CurveCard.svelte';
	import { curveScore, productScore, type CardScore } from '../library/curveScore';
	import { StatsHover } from '../library/statsHover.svelte';
	import { plural } from '../../lib/numberText';
	import { MODE_WORDS } from '../library/modeWords';
	import type { GearControl } from '../../lib/gearControl.svelte';
	import type { GearItem } from '../../lib/gear.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';

	let { control, library, sources }: { control: GearControl; library: Library; sources: Sources } = $props();

	const gear = $derived(control.gear);
	let rows = $state<Record<string, HTMLElement>>({});
	let openId = $state<string | null>(null);
	let menuOpen = $state(false);
	const openItem = $derived(gear.find(openId));
	$effect(() => {
		if (!menuOpen) openId = null;
	});

	/** The gear's curve, while it's on the graph. */
	const onGraph = (item: GearItem) => library.find(gear.curveIds[item.id] ?? null);

	/** One card for the list, beside the row under the pointer. */
	const stats = new StatsHover();
	let hoveredId = $state<string | null>(null);
	const hovered = $derived(gear.find(hoveredId));
	const cardShown = $derived(hovered && hovered.id !== openId ? hovered : undefined);
	const card = $derived(cardShown && stats.open ? cardOf(cardShown) : null);

	function cardOf(item: GearItem): { note: string; score: CardScore | null; unranked: string } {
		const curve = item.curve;
		const presets = control.presetCount(item.id);
		const presetsNote = presets === 0 ? 'No EQ presets yet.' : `${plural(presets, 'EQ preset')}.`;
		if (curve.kind === 'none') return { note: presetsNote, score: null, unranked: 'No curve yet, so nothing to rank. It gets EQ by hand.' };
		if (curve.kind === 'product') {
			const detail = sources.database.status === 'ready' ? sources.database.product(curve.product) : null;
			const from = detail ? `The database average, ${plural(detail.measurement_list.length, 'measurement')}.` : 'From the database.';
			return { note: `${from} ${presetsNote}`, score: productScore(sources, curve.product), unranked: 'No sound percentile, since none of its measurements has a DF.' };
		}
		const file = curve.kind === 'file' ? sources.myFiles.find(curve.file) : undefined;
		const source = curve.kind === 'saved' ? curve.source : file?.source;
		if (!source) return { note: presetsNote, score: null, unranked: 'Its file was deleted from My files, so it has no curve now.' };
		const from = file ? `From My files: ${file.name}.` : 'Its curve is saved with it.';
		return { note: `${from} ${presetsNote}`, score: curveScore(library, sources, source, onGraph(item)), unranked: "It can't be ranked: no DF fits it, or it's a speaker's." };
	}

	function enter(id: string) {
		hoveredId = id;
		stats.enter();
	}

	function toggle(id: string) {
		menuOpen = !(menuOpen && openId === id);
		openId = menuOpen ? id : null;
	}
</script>

<div class="stack" role="list">
	{#each gear.items as item (item.id)}
		{@const curve = onGraph(item)}
		<div bind:this={rows[item.id]} class="list-row action gear" class:picked={item.id === openId} role="listitem" onpointerenter={() => enter(item.id)} onpointerleave={stats.leave} onfocusin={() => enter(item.id)} onfocusout={stats.leave}>
			<button class="name" aria-expanded={item.id === openId} aria-label="{item.name}'s settings" onclick={() => toggle(item.id)}>
				<span class="lead">{#if curve}<Swatch color={library.colorOf(curve)} />{:else}<Icon name={MODE_WORDS[item.mode].icon} device size={16} />{/if}</span>
				<span class="label">{item.name}</span>
			</button>
			{#if curve || item.curve.kind === 'none'}
				<span class="add-space"></span>
			{:else}
				<button class="bare-icon add" aria-label="Add {item.name} to the graph" onclick={() => void control.show(item.id)}><Icon name="plus" size={14} /></button>
			{/if}
		</div>
	{:else}
		<p class="note">Add the headphones, in-ears and speakers you have. Each keeps its own EQ presets, saved in this browser.</p>
	{/each}
</div>

{#if cardShown && card}
	<CurveCard name={cardShown.name} note={card.note} score={card.score} unranked={card.unranked} anchor={rows[cardShown.id] ?? null} hover={stats} />
{/if}
{#if openItem}
	<GearMenu bind:open={menuOpen} anchor={rows[openItem.id] ?? null} {control} {library} {sources} item={openItem} />
{/if}

<style>
	/* The name fills the row, so all of it opens the settings. */
	.name {
		flex: 1;
		min-width: 0;
		align-self: stretch;
		display: flex;
		align-items: center;
		gap: var(--icon-gap);
		padding: 0;
		border: none;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.lead {
		width: 16px;
		display: flex;
		justify-content: center;
		flex: none;
		color: var(--text-quiet);
	}
	.label {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.add,
	.add-space {
		width: 16px;
		flex: none;
	}
	.add {
		color: var(--text-off);
	}
	.gear:hover .add {
		color: var(--text-main);
	}
	.add:hover {
		color: var(--accent);
	}
</style>
