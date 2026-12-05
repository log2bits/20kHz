<script lang="ts">
	// Everything a device preset fills in, all editable: how many filters of which types, what
	// the device does, and the range every filter can take.
	import Panel from '../../ui/Panel.svelte';
	import Section from '../../ui/Section.svelte';
	import SpecSections from '../../ui/SpecSections.svelte';
	import FileButton from '../../ui/FileButton.svelte';
	import RangeTable from './RangeTable.svelte';
	import type { SectionSpec } from '../../ui/spec';
	import { numberOrNull } from '../../lib/numberText';
	import { rangeMax, rangeMin, sameSlot } from '../../lib/profileEdit';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { SlotType, ValueRange } from '../../lib/types';

	let { studio, setup, anchor, open = $bindable(false) }: { studio: Studio; setup: Setup; anchor: HTMLElement | null; open?: boolean } = $props();

	const MAX_FILTERS = 31;
	const TYPE_LIMITS: { type: SlotType; label: string }[] = [
		{ type: 'peak', label: 'Peaks' },
		{ type: 'low_shelf', label: 'Low shelves' },
		{ type: 'high_shelf', label: 'High shelves' },
	];

	const profile = $derived(setup.profile);
	const slots = $derived(setup.slots);
	const allSame = $derived(slots.every((slot) => sameSlot(slot, slots[0])));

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

	function setPositive(text: string, apply: (value: number) => void) {
		const value = numberOrNull(text);
		if (value !== null && value > 0) apply(value);
	}

	const sections: SectionSpec[] = [
		{
			title: 'Filters',
			help: 'filterCount',
			fields: [
				{ kind: 'number', label: 'Most filters', value: () => slots.length, set: (text) => setup.setFilterCount(Number(text)), title: `Up to ${MAX_FILTERS}` },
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
		{
			title: 'Device',
			fields: [
				{ kind: 'note', text: () => profile?.notes ?? '', hidden: () => !profile?.notes },
				{
					kind: 'row',
					fields: [
						{ kind: 'number', label: 'Sample rate', unit: 'Hz', value: () => profile?.sample_rate ?? '', set: (text) => setPositive(text, (rate) => setup.editDevice({ sample_rate: rate })) },
						{
							kind: 'number',
							label: 'Most boost',
							unit: 'dB',
							placeholder: 'any',
							value: () => profile?.max_boost ?? '',
							set: (text) => setup.editDevice({ max_boost: numberOrNull(text) ?? undefined }),
						},
					],
				},
				{
					kind: 'row',
					fields: [
						{ kind: 'toggle', label: 'Has a preamp', value: () => profile?.preamp ?? false, set: (on) => setup.editDevice({ preamp: on }) },
						{ kind: 'toggle', label: 'Only cuts', value: () => profile?.cuts_only ?? false, set: (on) => setup.editDevice({ cuts_only: on }), title: 'Gains stay at 0 dB or below' },
					],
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

<Panel floating title={profile?.name ?? 'Device'} name help="device" bind:open {anchor} placeKey="device" width={400}>
	{#if profile}
		<SpecSections {sections} />
		{#if slots.length > 0}
			<Section title="Every filter's range" help="filterRanges">
				<RangeTable {rangeOf} onchange={(field, range) => setup.setEveryRange(field, range)} />
				{#if !allSame}<p class="panel-note">The filters differ, so these show the span of them all.</p>{/if}
			</Section>
		{/if}
	{:else}
		<p class="panel-note">Pick a device or app first.</p>
	{/if}
	{#snippet footer()}
		<FileButton label="Load JSON" accept=".json,application/json" onfiles={(files) => files.forEach((file) => setup.uploadProfile(file))} />
		<button onclick={download} disabled={!profile}>Save JSON</button>
	{/snippet}
</Panel>
