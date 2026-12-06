<script lang="ts">
	// The side panel's EQ tab. With nothing to EQ it offers to start one from its best guess. Otherwise it reads top to bottom in the order you'd set it up: what
	// to EQ toward what, the software, the filters, and how well they fit.
	import Section from '../../ui/Section.svelte';
	import EqGoal from './EqGoal.svelte';
	import EqSoftware from './EqSoftware.svelte';
	import EqFilters from './EqFilters.svelte';
	import EqResult from './EqResult.svelte';
	import { isLine, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Studio } from '../../lib/studio.svelte';

	let {
		studio,
		setup,
		library,
		sources,
	}: { studio: Studio; setup: Setup; library: Library; sources: Sources } = $props();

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
</script>

	{#if eqMode}
		<EqGoal {library} />
		<EqSoftware {studio} {setup} />
		<EqFilters {studio} {setup} />
		<EqResult {studio} {library} />
	{:else}
		<Section title="Goal" help="goal">
			{#if guess}
				<p class="panel-note">Fit filters that move one curve toward another, inside what your EQ software can do.</p>
				<button class="primary keep-case" onclick={startEq} title="Fit an EQ that moves c{guess.measurement.tag} toward {guess.target ? `c${guess.target.tag}` : 'a target'}">
					EQ c{guess.measurement.tag}{guess.target ? ` to c${guess.target.tag}` : ''}
				</button>
			{:else}
				<p class="panel-note">Add a headphone and a target with the search box, then fit an EQ here.</p>
			{/if}
		</Section>
	{/if}

<style>
	.primary.keep-case {
		align-self: flex-start;
	}
</style>
