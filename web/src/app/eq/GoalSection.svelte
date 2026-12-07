<script lang="ts">
	// What the EQ moves toward what. The curve comes from the ones on the graph. The target
	// can be one of those or any target in the catalog, which goes on the graph when picked.
	import Field from '../ui/Field.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import { entriesForKind } from '../library/results';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { isLine, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import { ERROR_LABELS, type ErrorKind } from '../../lib/errorKinds';

	let { library, sources }: { library: Library; sources: Sources } = $props();

	const NOTHING = '';
	/** Catalog entries in the target menu carry this before their id. */
	const CATALOG = 'catalog:';
	type Fit = 'measured' | 'estimated';
	const FIT_CHOICES: { value: Fit; label: string }[] = [
		{ value: 'measured', label: 'As is' },
		{ value: 'estimated', label: 'Best guess' },
	];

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
	const errorParts = $derived(measurement && target ? library.errorPartsOf(measurement, target) : []);

	function countError(kind: ErrorKind, counted: boolean) {
		library.setEq({ errors: { ...library.eq.errors, [kind]: counted } });
	}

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
		<p class="note">Add a headphone in Compare, then fit an EQ for it here.</p>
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
	{#if deviceMode.deviceKind}
		<Field label="Curve" title="As is fits the curve exactly. Best guess first leans the curve toward a typical headphone where few sites measured it or they disagree, mostly in the treble, so the EQ doesn't chase bumps that may just be one site's measurement.">
			<Segmented label="Curve" value={library.eq.estimate ? 'estimated' : 'measured'} choices={FIT_CHOICES} onchange={(fit: Fit) => library.setEq({ estimate: fit === 'estimated' })} />
		</Field>
	{/if}
	{#if errorParts.length > 0}
		<div class="errors" title="What the EQ can't know for sure. Each one checked widens the likely range on the graph, and a miss inside it counts for less against keeping the EQ simple.">
			<span class="label">Unsure of</span>
			<div class="checks">
				{#each errorParts as part (part.kind)}
					<label class="check" title={ERROR_LABELS[part.kind].help}>
						<input type="checkbox" checked={library.eq.errors[part.kind]} onchange={(event) => countError(part.kind, event.currentTarget.checked)} />
						{ERROR_LABELS[part.kind].label}
					</label>
				{/each}
			</div>
		</div>
	{/if}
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
	.errors {
		display: grid;
		grid-template-columns: var(--field-label-width, 84px) minmax(0, 1fr);
		column-gap: 10px;
		padding-top: 6px;
	}
	.label {
		color: var(--text-quiet);
		line-height: 28px;
		white-space: nowrap;
	}
	.checks {
		display: flex;
		flex-direction: column;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 28px;
		white-space: nowrap;
	}
</style>
