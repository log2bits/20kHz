<script lang="ts">
	// What the EQ moves toward what. The curve comes from the ones on the graph. The target
	// can be one of those or any target in the catalog, which goes on the graph when picked.
	import Field from '../ui/Field.svelte';
	import CurveQuestions from './CurveQuestions.svelte';
	import { entriesForKind } from '../library/results';
	import { deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';
	import { isLine, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';

	let { library, sources }: { library: Library; sources: Sources } = $props();

	/** What to add first, in the words of the mode the graph is drawn for. */
	const FIRST_STEP: Record<DeviceMode, string> = {
		headphones: 'Add a headphone in Compare, then fit an EQ for it here.',
		iem: 'Add an in-ear in Compare, then fit an EQ for it here.',
		raw: 'Add a curve in Compare, then fit an EQ for it here.',
	};
	const NOTHING = '';
	/** Catalog entries in the target menu carry this before their id. */
	const CATALOG = 'catalog:';

	const lines = $derived(library.items.filter(isLine));
	const catalogTargets = $derived(entriesForKind(sources.searchEntries, deviceMode.deviceKind).filter((entry) => entry.kind === 'target' && !library.isAdded(entry.id)));
	const targetIds = $derived(new Set(entriesForKind(sources.searchEntries, deviceMode.deviceKind).filter((entry) => entry.kind === 'target').map((entry) => entry.id)));
	const isTarget = (item: LibraryItem) => item.catalogId !== null && targetIds.has(item.catalogId);
	/** The curve picked on the graph or the first headphone, toward the first target. */
	const guess = $derived.by(() => {
		const picked = library.find(library.selectedId);
		const measurement = isLine(picked) && !isTarget(picked) ? picked : (lines.find((item) => !isTarget(item)) ?? lines[0]);
		if (!measurement) return null;
		const others = lines.filter((item) => item.id !== measurement.id);
		return { measurement, target: others.find(isTarget) ?? null };
	});

	const measurement = $derived(library.measurement);
	const target = $derived(library.target);

	/** Picking the curve the other side has swaps the two. */
	function pickMeasurement(id: string) {
		const { measurementId, targetId } = library.eq;
		library.setEq(id === targetId ? { measurementId: id, targetId: measurementId } : { measurementId: id || null });
	}

	async function pickTarget(value: string) {
		const { measurementId, targetId } = library.eq;
		if (value.startsWith(CATALOG)) {
			const entry = catalogTargets.find((candidate) => candidate.id === value.slice(CATALOG.length));
			if (!entry) return;
			await sources.addEntry(entry);
			const added = library.items.find((item) => item.catalogId === entry.id);
			if (added) library.setEq({ targetId: added.id });
			return;
		}
		library.setEq(value === measurementId ? { targetId: value, measurementId: targetId } : { targetId: value || null });
	}

	function start() {
		if (guess) library.setEq({ measurementId: guess.measurement.id, targetId: guess.target?.id ?? library.eq.targetId });
	}
</script>

<section>
	<h3>Goal</h3>
	{#if !library.eq.measurementId && guess}
		<button class="main-button start" onclick={start}>EQ {guess.measurement.name}</button>
	{:else if lines.length === 0}
		<p class="note">{FIRST_STEP[deviceMode.current]}</p>
	{/if}
	<Field label="EQ">
		<select aria-label="The curve to EQ" value={library.eq.measurementId ?? NOTHING} onchange={(event) => pickMeasurement(event.currentTarget.value)}>
			<option value={NOTHING} disabled>Pick a curve</option>
			{#each lines as item (item.id)}<option value={item.id}>{item.name}</option>{/each}
		</select>
	</Field>
	<Field label="To">
		<select aria-label="The target" value={library.eq.targetId ?? NOTHING} onchange={(event) => pickTarget(event.currentTarget.value)}>
			<option value={NOTHING} disabled>Pick a target</option>
			{#if lines.length > 0}
				<optgroup label="On the graph">
					{#each lines as item (item.id)}<option value={item.id}>{item.name}</option>{/each}
				</optgroup>
			{/if}
			{#if catalogTargets.length > 0}
				<optgroup label="Targets">
					{#each catalogTargets as entry (entry.id)}<option value={CATALOG + entry.id}>{entry.name}</option>{/each}
				</optgroup>
			{/if}
		</select>
	</Field>
	{#if measurement}<CurveQuestions {library} curve={measurement} role="measurement" />{/if}
	{#if target}<CurveQuestions {library} curve={target} role="goal" />{/if}
</section>

<style>
	.start {
		align-self: flex-start;
		max-width: 100%;
		margin-bottom: 6px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.note {
		margin: 0 0 6px;
		color: var(--text-quiet);
	}
</style>
