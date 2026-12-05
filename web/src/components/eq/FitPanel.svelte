<script lang="ts">
	// How the fit runs: the frequencies it looks at, the Q each filter type may use, the volume
	// and the seed.
	import Panel from '../../ui/Panel.svelte';
	import SpecSections from '../../ui/SpecSections.svelte';
	import type { SectionSpec } from '../../ui/spec';
	import { numberOrNull } from '../../lib/numberText';
	import { VOLUME_HINTS, VOLUME_LABELS, type AppVolume } from '../../lib/request';
	import type { Studio } from '../../lib/studio.svelte';
	import type { FitLimits } from '../../lib/types';

	let { studio, anchor, open = $bindable(false) }: { studio: Studio; anchor: HTMLElement | null; open?: boolean } = $props();

	const FIT_FLOORS_HZ = [20, 30, 50, 80, 100, 150, 200];
	const FIT_CEILINGS_HZ = [20000, 16000, 10000, 8000];
	const HZ_PER_KHZ = 1000;

	const fitLimits = $derived(studio.inputs.fitLimits);

	function setFitLimit(key: keyof FitLimits, text: string) {
		const value = numberOrNull(text);
		if (value !== null && value > 0) studio.update({ fitLimits: { ...fitLimits, [key]: value } });
	}

	const qRow = (label: string, min: keyof FitLimits, max: keyof FitLimits) => ({
		kind: 'row' as const,
		fields: [
			{ kind: 'number' as const, label: `${label} from`, value: () => fitLimits[min], set: (text: string) => setFitLimit(min, text) },
			{ kind: 'number' as const, label: 'To', value: () => fitLimits[max], set: (text: string) => setFitLimit(max, text) },
		],
	});

	const volumeHint = () => {
		const profile = studio.inputs.profile;
		return profile ? VOLUME_HINTS[studio.inputs.volume][profile.preamp ? 'preamp' : 'none'] : '';
	};

	const sections: SectionSpec[] = [
		{
			title: 'Range',
			fields: [
				{
					kind: 'row',
					fields: [
						{
							kind: 'select',
							label: 'From',
							value: () => studio.inputs.fitMinHz,
							choices: () => FIT_FLOORS_HZ.map((floor) => ({ value: String(floor), label: `${floor} Hz` })),
							set: (value) => studio.update({ fitMinHz: Number(value) }),
						},
						{
							kind: 'select',
							label: 'Up to',
							value: () => studio.inputs.fitMaxHz,
							choices: () => FIT_CEILINGS_HZ.map((ceiling) => ({ value: String(ceiling), label: `${ceiling / HZ_PER_KHZ} kHz` })),
							set: (value) => studio.update({ fitMaxHz: Number(value) }),
						},
					],
				},
			],
		},
		{
			title: 'Filters',
			help: 'fit',
			fields: [
				qRow('Peak Q', 'peak_q_min', 'peak_q_max'),
				qRow('Shelf Q', 'shelf_q_min', 'shelf_q_max'),
				{ kind: 'number', label: 'Shelves split at', unit: 'Hz', value: () => fitLimits.shelf_split_hz, set: (text) => setFitLimit('shelf_split_hz', text) },
			],
		},
		{
			title: 'Volume',
			fields: [
				{
					kind: 'select',
					label: 'Aim',
					value: () => studio.inputs.volume,
					choices: () => Object.entries(VOLUME_LABELS).map(([value, label]) => ({ value, label })),
					set: (value) => studio.update({ volume: value as AppVolume }),
				},
				{ kind: 'note', text: volumeHint, hidden: () => volumeHint() === '' },
			],
		},
		{
			title: 'Search',
			fields: [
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
</script>

<Panel floating title="Fit settings" help="fit" bind:open {anchor} placeKey="fit" width={340}>
	<SpecSections {sections} />
</Panel>
