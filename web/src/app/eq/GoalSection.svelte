<script lang="ts">
	// What the EQ moves toward what. The curve comes from the ones on the graph. The target
	// can be one of those or any target in the catalog, which goes on the graph when picked.
	// With no target on the graph, it starts on the middle of the preference bounds.
	import Select, { type Choice, type ChoiceGroup } from '../ui/Select.svelte';
	import Field from '../ui/Field.svelte';
	import CurveQuestions from './CurveQuestions.svelte';
	import { entriesForKind } from '../library/results';
	import { deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';
	import { isLine, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { CatalogEntry } from '../../lib/catalog';

	let { library, sources }: { library: Library; sources: Sources } = $props();

	/** What to add first, in the words of the mode the graph is drawn for. */
	const FIRST_STEP: Record<DeviceMode, string> = {
		headphones: 'Add a headphone in the DB, then fit an EQ for it here.',
		iem: 'Add an in-ear in the DB, then fit an EQ for it here.',
		raw: 'Add a curve in the DB, then fit an EQ for it here.',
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

	/** The middle of the mode's preference bounds, the target when none is on the graph. */
	const preferenceMiddle = $derived(entriesForKind(sources.searchEntries, deviceMode.deviceKind).find((entry) => entry.boundsMiddle));

	const lineChoices = $derived(lines.map((item) => ({ value: item.id, label: item.name })));
	const targetChoices = $derived<(Choice | ChoiceGroup)[]>([
		{ value: NOTHING, label: 'Pick a target', disabled: true },
		...(lines.length > 0 ? [{ group: 'On the graph', choices: lineChoices }] : []),
		...(catalogTargets.length > 0 ? [{ group: 'Targets', choices: catalogTargets.map((entry) => ({ value: CATALOG + entry.id, label: entry.name })) }] : []),
	]);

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
			if (entry) await targetCatalogEntry(entry);
			return;
		}
		library.setEq(value === measurementId ? { targetId: value, measurementId: targetId } : { targetId: value || null });
	}

	/** Puts a catalog target on the graph, unless it's there already, and aims the EQ at it. */
	async function targetCatalogEntry(entry: CatalogEntry) {
		if (!library.isAdded(entry.id)) await sources.addEntry(entry);
		const added = library.items.find((item) => item.catalogId === entry.id);
		if (added) library.setEq({ targetId: added.id });
	}

	async function start() {
		if (!guess) return;
		const targetId = guess.target?.id ?? library.eq.targetId;
		library.setEq({ measurementId: guess.measurement.id, targetId });
		if (!targetId && preferenceMiddle) await targetCatalogEntry(preferenceMiddle);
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
		<Select ariaLabel="The curve to EQ" value={library.eq.measurementId ?? NOTHING} choices={[{ value: NOTHING, label: 'Pick a curve', disabled: true }, ...lineChoices]} onchange={pickMeasurement} />
	</Field>
	<Field label="To">
		<Select ariaLabel="The target" value={library.eq.targetId ?? NOTHING} choices={targetChoices} onchange={pickTarget} />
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
