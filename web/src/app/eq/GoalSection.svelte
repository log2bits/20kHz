<script lang="ts">
	// Which curve to EQ and what it should sound like, asked as two questions. The curve comes from the ones on the graph. The target
	// can be one of those or any target in the catalog, which goes on the graph when picked.
	// Until one is picked it shows a target on the graph, or else the middle of the
	// preference bounds, and that's what picking a curve aims the EQ at. Both menus only offer
	// curves for the mode shown, and a lone measurement is picked by itself.
	import Section from '../ui/Section.svelte';
	import { untrack } from 'svelte';
	import Select, { type Choice, type ChoiceGroup } from '../ui/Select.svelte';
	import Icon from '../ui/Icon.svelte';
	import ApproximateSwitch from './ApproximateSwitch.svelte';
	import { entriesForKind } from '../library/results';
	import { deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';
	import { isLine, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { CatalogEntry } from '../../lib/catalog';

	let { library, sources, onopendb }: { library: Library; sources: Sources; onopendb: () => void } = $props();

	/** The first question, the curve menu's placeholder, and the button that takes its place
	 *  when the graph is empty, in the words of the mode the graph is drawn for. */
	const QUESTION: Record<DeviceMode, string> = { headphones: 'Which headphone?', iem: 'Which in-ear?', raw: 'Which curve?' };
	const PICK: Record<DeviceMode, string> = { headphones: 'Pick a headphone', iem: 'Pick an in-ear', raw: 'Pick a curve' };
	const ADD: Record<DeviceMode, string> = { headphones: 'Add a headphone from the DB', iem: 'Add an in-ear from the DB', raw: 'Add a curve from the DB' };
	const NOTHING = '';
	/** Catalog entries in the target menu carry this before their id. */
	const CATALOG = 'catalog:';

	const lines = $derived(library.items.filter(isLine).filter((item) => library.inMode(item)));
	const catalogTargets = $derived(entriesForKind(sources.searchEntries, deviceMode.deviceKind).filter((entry) => entry.kind === 'target' && !library.isAdded(entry.id)));
	const targetIds = $derived(new Set(entriesForKind(sources.searchEntries, deviceMode.deviceKind).filter((entry) => entry.kind === 'target').map((entry) => entry.id)));
	const isTarget = (item: LibraryItem) => item.catalogId !== null && targetIds.has(item.catalogId);
	/** The middle of the mode's preference bounds, the target when none is on the graph. */
	const preferenceMiddle = $derived(entriesForKind(sources.searchEntries, deviceMode.deviceKind).find((entry) => entry.boundsMiddle));
	const targetOnGraph = $derived(lines.find((item) => isTarget(item) && item.id !== library.eq.measurementId));
	/** What the target menu shows before one is picked. */
	const defaultTargetValue = $derived(targetOnGraph?.id ?? (preferenceMiddle ? CATALOG + preferenceMiddle.id : NOTHING));

	const measurements = $derived(lines.filter((item) => !isTarget(item)));
	const lineChoices = $derived(lines.map((item) => ({ value: item.id, label: item.name })));
	const targetChoices = $derived<(Choice | ChoiceGroup)[]>([
		{ value: NOTHING, label: 'Pick a target', disabled: true },
		...(lines.length > 0 ? [{ group: 'On the graph', choices: lineChoices }] : []),
		...(catalogTargets.length > 0 ? [{ group: 'Targets', choices: catalogTargets.map((entry) => ({ value: CATALOG + entry.id, label: entry.name })) }] : []),
	]);

	const measurement = $derived(library.measurement);
	const target = $derived(library.target);

	/** Picking the curve the other side has swaps the two. The first curve picked aims at the
	 *  target the menu shows. */
	async function pickMeasurement(id: string) {
		const { measurementId, targetId } = library.eq;
		library.setEq(id === targetId ? { measurementId: id, targetId: measurementId } : { measurementId: id || null });
		if (library.eq.targetId) return;
		if (targetOnGraph) library.setEq({ targetId: targetOnGraph.id });
		else if (preferenceMiddle) await targetCatalogEntry(preferenceMiddle);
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

	// With only one measurement for the mode there's nothing to choose, so it's picked.
	$effect(() => {
		const only = measurements.length === 1 ? measurements[0].id : null;
		if (only && library.eq.measurementId === null) untrack(() => void pickMeasurement(only));
	});

	/** Puts a catalog target on the graph, unless it's there already, and aims the EQ at it. */
	async function targetCatalogEntry(entry: CatalogEntry) {
		if (!library.isAdded(entry.id)) await sources.addEntry(entry);
		const added = library.items.find((item) => item.catalogId === entry.id);
		if (added) library.setEq({ targetId: added.id });
	}
</script>

<Section title={QUESTION[deviceMode.current]}>
	{#if lines.length === 0}
		<button class="add" onclick={onopendb}><Icon name="plus" size={13} />{ADD[deviceMode.current]}</button>
	{:else}
		<Select ariaLabel="The curve to EQ" value={library.eq.measurementId ?? NOTHING} choices={[{ value: NOTHING, label: PICK[deviceMode.current], disabled: true }, ...lineChoices]} onchange={pickMeasurement} />
	{/if}
	<ApproximateSwitch {library} curve={measurement} />
</Section>
<Section title="What should it sound like?">
	<Select ariaLabel="The target" value={library.eq.targetId ?? defaultTargetValue} choices={targetChoices} onchange={pickTarget} />
	<ApproximateSwitch {library} curve={target} defaultOn={false} />
</Section>

<style>
	/* Stands in for the curve menu while the graph is empty, the same size. */
	.add {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 26px;
		padding: 0 8px;
		border: 1px dashed var(--line-strong);
		border-radius: var(--radius-control);
		background: none;
		color: var(--accent);
		text-align: left;
	}
	.add:hover {
		border-color: var(--accent);
	}
</style>
