<script lang="ts">
	// The EQ, always on screen so it's easy to find. With nothing to EQ it offers to start one
	// from its best guess. Otherwise it reads top to bottom in the order you'd set it up: what
	// to EQ toward what, the device, the filters, and how well they fit.
	import Panel from '../../ui/Panel.svelte';
	import IconButton from '../../ui/IconButton.svelte';
	import Icon from '../../ui/Icon.svelte';
	import Section from '../../ui/Section.svelte';
	import EqGoal from './EqGoal.svelte';
	import EqDevice from './EqDevice.svelte';
	import EqFilters from './EqFilters.svelte';
	import EqResult from './EqResult.svelte';
	import ExportPanel from './ExportPanel.svelte';
	import { isLine, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Studio } from '../../lib/studio.svelte';

	let {
		studio,
		setup,
		library,
		sources,
		collapsible = true,
		collapsed = $bindable(false),
	}: { studio: Studio; setup: Setup; library: Library; sources: Sources; collapsible?: boolean; collapsed?: boolean } = $props();

	let showExport = $state(false);
	let exportButton = $state<HTMLButtonElement | null>(null);

	const eqMode = $derived(library.eq.measurementId !== null);

	const targetEntryIds = $derived(new Set(sources.searchEntries.filter((entry) => entry.kind === 'target' || entry.kind === 'bounds').map((entry) => entry.id)));
	const looksLikeTarget = (item: LibraryItem) => item.kind === 'bounds' || (item.catalogId !== null && targetEntryIds.has(item.catalogId));

	/** The picked curve or the first headphone, toward the first target. */
	const guess = $derived.by(() => {
		const lines = library.items.filter(isLine);
		const picked = library.find(library.selectedId);
		const measurement = isLine(picked) && !looksLikeTarget(picked) ? picked : (lines.find((item) => !looksLikeTarget(item)) ?? lines[0]);
		if (!measurement) return null;
		const others = library.items.filter((item) => item.id !== measurement.id);
		return { measurement, target: others.find(looksLikeTarget) ?? others[0] ?? null };
	});

	function startEq() {
		if (guess) library.setEq({ measurementId: guess.measurement.id, targetId: guess.target?.id ?? null });
	}

	function stopEq() {
		studio.selectedSlot = null;
		showExport = false;
		library.setEq({ measurementId: null, targetId: null });
	}
</script>

{#if collapsible && collapsed}
	<button class="strip" onclick={() => (collapsed = false)} aria-label="Show the EQ" title="Show the EQ">
		<Icon name="expand" />
		<span class="caps strip-label">EQ</span>
	</button>
{:else}
	<Panel title="EQ">
		{#snippet actions()}
			{#if eqMode}<IconButton icon="cross" label="Close the EQ" title="Close the EQ and go back to comparing" onclick={stopEq} />{/if}
			{#if collapsible}<IconButton icon="collapse" label="Hide the EQ" title="Hide the EQ panel" onclick={() => (collapsed = true)} />{/if}
		{/snippet}

		{#if eqMode}
			<EqGoal {studio} {library} />
			<EqDevice {studio} {setup} />
			<EqFilters {studio} {setup} />
			<EqResult {studio} {library} />
		{:else}
			<Section title="Goal" help="goal">
				{#if guess}
					<p class="panel-note">Fit filters that move one curve toward another, inside what your EQ app or device can do.</p>
					<button class="primary keep-case" onclick={startEq} title="Fit an EQ that moves c{guess.measurement.tag} toward {guess.target ? `c${guess.target.tag}` : 'a target'}">
						EQ c{guess.measurement.tag}{guess.target ? ` to c${guess.target.tag}` : ''}
					</button>
				{:else}
					<p class="panel-note">Add a headphone and a target with the search box, then fit an EQ here.</p>
				{/if}
			</Section>
		{/if}

		{#snippet footer()}
			<button bind:this={exportButton} class="primary export" onclick={() => (showExport = !showExport)} disabled={!eqMode || !studio.solution} aria-expanded={showExport}>Export</button>
		{/snippet}
	</Panel>
{/if}

<ExportPanel {studio} anchor={exportButton} bind:open={showExport} />

<style>
	.export {
		margin-left: auto;
	}
	.primary.keep-case {
		align-self: flex-start;
	}
	/* Hidden, the EQ is a thin bar at the window's edge that brings it back. */
	.strip {
		height: 100%;
		width: var(--row);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-stack);
		padding: var(--pad) 0;
		border-radius: var(--r-card);
		background: var(--background-a);
		color: var(--muted);
	}
	.strip-label {
		writing-mode: vertical-rl;
	}
</style>
