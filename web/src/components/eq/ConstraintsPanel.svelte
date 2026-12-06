<script lang="ts">
	// Everything that limits the EQ, all editable: how many filters of which types, the range
	// each can take, what the software does, and how the fit runs. A software preset fills in
	// most of it.
	import Panel from '../../ui/Panel.svelte';
	import Section from '../../ui/Section.svelte';
	import SpecSections from '../../ui/SpecSections.svelte';
	import FileButton from '../../ui/FileButton.svelte';
	import IconButton from '../../ui/IconButton.svelte';
	import RangeTable from './RangeTable.svelte';
	import type { SectionSpec } from '../../ui/spec';
	import { numberOrNull } from '../../lib/numberText';
	import { FREQUENCY_RANGE } from '../../lib/plot';
	import { rangeMax, rangeMin, sameSlot } from '../../lib/profileEdit';
	import { VOLUME_HINTS, VOLUME_LABELS, type AppVolume } from '../../lib/request';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { FitLimits, SlotType, ValueRange } from '../../lib/types';

	let { studio, setup, anchor, open = $bindable(false) }: { studio: Studio; setup: Setup; anchor: HTMLElement | null; open?: boolean } = $props();

	const MAX_FILTERS = 31;
	/** Wide enough for the three type limits side by side to show "any". */
	const PANEL_WIDTH = 440;
	const TYPE_LIMITS: { type: SlotType; label: string }[] = [
		{ type: 'peak', label: 'Peaks' },
		{ type: 'low_shelf', label: 'Low shelves' },
		{ type: 'high_shelf', label: 'High shelves' },
	];

	const profile = $derived(setup.profile);
	const slots = $derived(setup.slots);
	const allSame = $derived(slots.every((slot) => sameSlot(slot, slots[0])));
	const fitLimits = $derived(studio.inputs.fitLimits);

	/** The shared range, or the span of them all when the filters differ. */
	function rangeOf(field: 'fc' | 'gain' | 'q'): ValueRange {
		if (allSame) return slots[0][field];
		return [Math.min(...slots.map((slot) => rangeMin(slot[field]))), Math.max(...slots.map((slot) => rangeMax(slot[field])))];
	}

	/** Empty means no limit. */
	function setTypeLimit(type: SlotType, text: string) {
		const value = numberOrNull(text);
		studio.update({ typeLimits: { ...studio.inputs.typeLimits, [type]: value === null ? null : Math.max(0, Math.floor(value)) } });
	}

	function setFitLimit(key: keyof FitLimits, text: string) {
		const value = numberOrNull(text);
		if (value !== null && value > 0) studio.update({ fitLimits: { ...fitLimits, [key]: value } });
	}

	function setPositive(text: string, apply: (value: number) => void) {
		const value = numberOrNull(text);
		if (value !== null && value > 0) apply(value);
	}

	/** Typed ends stay inside what can be heard and can't cross each other. */
	function setFitEnd(end: 'fitMinHz' | 'fitMaxHz', text: string) {
		const value = numberOrNull(text);
		if (value === null) return;
		const [lowest, highest] = FREQUENCY_RANGE;
		const { fitMinHz, fitMaxHz } = studio.inputs;
		const clamped = end === 'fitMinHz' ? Math.max(lowest, Math.min(value, fitMaxHz)) : Math.min(highest, Math.max(value, fitMinHz));
		if (clamped !== (end === 'fitMinHz' ? fitMinHz : fitMaxHz)) studio.update({ [end]: clamped });
	}

	const qRow = (label: string, min: keyof FitLimits, max: keyof FitLimits) => ({
		kind: 'row' as const,
		fields: [
			{ kind: 'number' as const, label: `${label} from`, value: () => fitLimits[min], set: (text: string) => setFitLimit(min, text) },
			{ kind: 'number' as const, label: 'To', value: () => fitLimits[max], set: (text: string) => setFitLimit(max, text) },
		],
	});

	/** Software that asks for its own volume setting handles loudness itself, so it says that instead. */
	const volumeHint = () => {
		if (!profile) return '';
		if (profile.volume === studio.inputs.volume) return 'The software handles the volume itself.';
		return VOLUME_HINTS[studio.inputs.volume][profile.preamp ? 'preamp' : 'none'];
	};

	const filterSections: SectionSpec[] = [
		{
			title: 'Maximum number of filters',
			help: 'filterCount',
			fields: [
				{ kind: 'note', text: () => profile?.notes ?? '', hidden: () => !profile?.notes },
				{ kind: 'number', label: 'Total filters', value: () => slots.length, set: (text) => setup.setFilterCount(Number(text)), title: `Up to ${MAX_FILTERS}` },
				{
					kind: 'row',
					fields: TYPE_LIMITS.map(({ type, label }) => ({
						kind: 'number' as const,
						label,
						placeholder: 'any',
						value: () => studio.inputs.typeLimits[type] ?? '',
						set: (text: string) => setTypeLimit(type, text),
					})),
				},
			],
		},
	];

	const fitSections: SectionSpec[] = [
		{
			title: 'Filter shapes',
			help: 'fit',
			fields: [
				qRow('Peak Q', 'peak_q_min', 'peak_q_max'),
				qRow('Shelf Q', 'shelf_q_min', 'shelf_q_max'),
				{ kind: 'number', label: 'Shelves split at', unit: 'Hz', value: () => fitLimits.shelf_split_hz, set: (text) => setFitLimit('shelf_split_hz', text) },
			],
		},
		{
			title: 'Software',
			help: 'volume',
			fields: [
				{
					kind: 'row',
					fields: [
						{ kind: 'number', label: 'Sample rate', unit: 'Hz', value: () => profile?.sample_rate ?? '', set: (text) => setPositive(text, (rate) => setup.editDevice({ sample_rate: rate })) },
						{
							kind: 'number',
							label: 'Most boost',
							unit: 'dB',
							placeholder: 'any',
							title: 'The highest the whole EQ may go. Empty is no limit.',
							value: () => profile?.max_boost ?? '',
							set: (text) => setup.editDevice({ max_boost: numberOrNull(text) ?? undefined }),
						},
					],
				},
				{
					kind: 'select',
					label: 'Volume',
					value: () => studio.inputs.volume,
					choices: () => Object.entries(VOLUME_LABELS).map(([value, label]) => ({ value, label })),
					set: (value) => studio.update({ volume: value as AppVolume }),
				},
				{ kind: 'toggle', label: 'Has a preamp', value: () => profile?.preamp ?? false, set: (on) => setup.editDevice({ preamp: on }) },
				{ kind: 'note', text: volumeHint, hidden: () => volumeHint() === '' },
			],
		},
		{
			title: 'Fit',
			help: 'fitRange',
			fields: [
				{
					kind: 'row',
					fields: [
						{ kind: 'number', label: 'From', unit: 'Hz', value: () => studio.inputs.fitMinHz, set: (text) => setFitEnd('fitMinHz', text) },
						{ kind: 'number', label: 'Up to', unit: 'Hz', value: () => studio.inputs.fitMaxHz, set: (text) => setFitEnd('fitMaxHz', text) },
					],
				},
				{
					kind: 'number',
					label: 'Seed',
					title: 'The same inputs and seed always give the same EQ',
					value: () => studio.inputs.seed,
					set: (text) => studio.update({ seed: Math.max(0, Math.floor(numberOrNull(text) ?? 0)) }),
				},
			],
		},
	];

	function download() {
		if (!profile) return;
		const blob = new Blob([JSON.stringify({ ...$state.snapshot(profile), slots }, null, '\t')], { type: 'application/json' });
		const link = document.createElement('a');
		link.href = URL.createObjectURL(blob);
		link.download = `${profile.name}.json`;
		link.click();
		URL.revokeObjectURL(link.href);
	}
</script>

<Panel floating title="Constraints" help="software" bind:open {anchor} placeKey="constraints" width={PANEL_WIDTH}>
	{#if profile}
		<SpecSections sections={filterSections} />
		{#if slots.length > 0}
			<Section title="Every filter's range" help="filterRanges">
				<RangeTable {rangeOf} onchange={(field, range) => setup.setEveryRange(field, range)} />
				{#if !allSame}<p class="panel-note">The filters differ, so these show the span of them all.</p>{/if}
			</Section>
		{/if}
		<SpecSections sections={fitSections} />
	{:else}
		<p class="panel-note">Pick a device or app first.</p>
	{/if}
	{#snippet actions()}
		<FileButton icon="upload" label="Load software settings from a JSON file" accept=".json,application/json" onfiles={(files) => files.forEach((file) => setup.uploadProfile(file))} />
		<IconButton icon="download" label="Save the software settings as a JSON file" disabled={!profile} onclick={download} />
	{/snippet}
</Panel>
