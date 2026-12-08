<script lang="ts">
	// Everything that limits the EQ, all editable, so nothing a preset sets is out of sight:
	// its name, how many filters of which types and in which bands, the range every filter can
	// take, how they're shaped, what the software does with volume, and the span the fit runs
	// over. Each filter's own range is in the filter details.
	import Select from '../ui/Select.svelte';
	import Switch from '../ui/Switch.svelte';
	import InfoButton from '../ui/InfoButton.svelte';
	import Field from '../ui/Field.svelte';
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import Popover from '../ui/Popover.svelte';
	import { numberList, numberOrNull } from '../../lib/numberText';
	import { FREQUENCY_RANGE } from '../../lib/plot';
	import { rangeMax, rangeMin, sameSlot } from '../../lib/profileEdit';
	import { bandEdgesOf, bandsFromEdges, fixedFrequenciesOf, parseRange, rangeText } from '../../lib/rangeText';
	import { VOLUME_HINTS, VOLUME_LABELS, type AppVolume } from '../../lib/request';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { FitLimits, SlotType, ValueRange } from '../../lib/types';

	let { studio, setup, anchor, open = $bindable(false) }: { studio: Studio; setup: Setup; anchor: HTMLElement | null; open?: boolean } = $props();

	const MAX_FILTERS = 31;
	const WIDTH = 460;
	const TYPE_LIMITS: { type: SlotType; label: string }[] = [
		{ type: 'peak', label: 'Peaks' },
		{ type: 'low_shelf', label: 'Low shelves' },
		{ type: 'high_shelf', label: 'High shelves' },
	];
	type RangeField = 'fc' | 'gain' | 'q';
	const RANGES: { field: RangeField; label: string; unit: string }[] = [
		{ field: 'fc', label: 'Frequency', unit: 'Hz' },
		{ field: 'gain', label: 'Gain', unit: 'dB' },
		{ field: 'q', label: 'Q', unit: '' },
	];

	const profile = $derived(setup.profile);
	const slots = $derived(setup.slots);
	const allSame = $derived(slots.every((slot) => sameSlot(slot, slots[0])));
	const fitLimits = $derived(studio.inputs.fitLimits);
	const bandEdges = $derived(bandEdgesOf(slots));
	const fixedBands = $derived(fixedFrequenciesOf(slots));
	const volumeNow = $derived(profile ? VOLUME_HINTS[studio.inputs.volume][profile.preamp ? 'preamp' : 'none'] : '');

	/** The shared range, or the span of them all when the filters differ. */
	function rangeOf(field: RangeField): ValueRange {
		if (allSame) return slots[0][field];
		return [Math.min(...slots.map((slot) => rangeMin(slot[field]))), Math.max(...slots.map((slot) => rangeMax(slot[field])))];
	}

	/** A range end typed in. A step of 0 or blank means any value between the ends. */
	function setRangePart(field: RangeField, part: 0 | 1 | 2, text: string) {
		const range = rangeOf(field);
		if (!Array.isArray(range)) return;
		const value = numberOrNull(text);
		if (part < 2 && value === null) return;
		const next = [range[0], range[1], range[2] ?? 0];
		next[part] = value ?? 0;
		setup.setEveryRange(field, next[2] > 0 ? next : next.slice(0, 2));
	}

	/** A whole range typed as text, for a list of set values. */
	function setRangeText(field: RangeField, text: string) {
		const range = parseRange(text);
		if (range) setup.setEveryRange(field, range);
	}

	function setBandEdges(text: string) {
		const bands = bandsFromEdges(numberList(text));
		if (bands) setup.setBands(bands);
	}

	function setFixedBands(text: string) {
		const frequencies = numberList(text);
		if (frequencies.length > 0 && frequencies.every((frequency) => frequency > 0)) setup.setBands(frequencies.map((frequency) => ({ values: [frequency] })));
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

	/** Typed ends stay inside what can be heard and can't cross each other. */
	function setFitEnd(end: 'fitMinHz' | 'fitMaxHz', text: string) {
		const value = numberOrNull(text);
		if (value === null) return;
		const [lowest, highest] = FREQUENCY_RANGE;
		const { fitMinHz, fitMaxHz } = studio.inputs;
		const clamped = end === 'fitMinHz' ? Math.max(lowest, Math.min(value, fitMaxHz)) : Math.min(highest, Math.max(value, fitMinHz));
		if (clamped !== (end === 'fitMinHz' ? fitMinHz : fitMaxHz)) studio.update({ [end]: clamped });
	}

	function setSampleRate(text: string) {
		const rate = numberOrNull(text);
		if (rate !== null && rate > 0) setup.editDevice({ sample_rate: rate });
	}

	function download() {
		if (!profile) return;
		const blob = new Blob([JSON.stringify({ ...$state.snapshot(profile), slots }, null, '\t')], { type: 'application/json' });
		const link = document.createElement('a');
		link.href = URL.createObjectURL(blob);
		link.download = `${profile.name}.json`;
		link.click();
		URL.revokeObjectURL(link.href);
	}

	let fileInput = $state<HTMLInputElement | null>(null);
</script>

{#snippet actions()}
	<button class="bare-icon" aria-label="Load JSON" title="Load a software preset from a JSON file" onclick={() => fileInput?.click()}><Icon name="upload" size={14} /></button>
	<button class="bare-icon" aria-label="Save JSON" title="Save these settings as a JSON file" disabled={!profile} onclick={download}><Icon name="download" size={14} /></button>
{/snippet}

<Popover bind:open {anchor} label="Software settings" width={WIDTH} {actions}>
	<div class="settings">
		<div class="title">Software settings</div>
		{#if profile}
			<div class="name-field">
				<Field label="Name" title="What these settings are called, and the name a saved JSON file gets">
					<NumberInput label="Name" kind="text" value={profile.name} onchange={(name) => setup.rename(name)} />
				</Field>
			</div>
			<h4>Filters</h4>
			<Field label="Most filters" title="How many filters the software has, up to {MAX_FILTERS}">
				<NumberInput label="Most filters" value={slots.length} onchange={(text) => setup.setFilterCount(Number(text))} />
			</Field>
			<div class="list-field">
				<span class="list-name">Band edges
					<InfoButton title="Band edges">
						<p>Some software gives each filter its own band to stay in. Nothing X, for one, keeps its first filter between 20 and 100 Hz, its second between 100 and 200 Hz, and so on.</p>
						<p>Type where the bands meet, like <b>20, 100, 200, 400, 1000</b>. That makes 4 filters, one per band, and sets how many filters there are.</p>
						<p>It's empty when the filters don't sit in bands. Each filter's own range is also in the filter details, under Limits.</p>
					</InfoButton>
				</span>
				<NumberInput label="Band edges" kind="text" placeholder="none, in Hz" value={bandEdges?.join(', ') ?? null} onchange={setBandEdges} />
			</div>
			<div class="list-field">
				<span class="list-name">Fixed bands
					<InfoButton title="Fixed bands">
						<p>A graphic EQ has a slider for each band, and only the gain moves. Its frequencies never change.</p>
						<p>Type each band's frequency, like <b>31, 62, 125, 250, 500</b>. That makes one filter per band, fixed there.</p>
						<p>It's empty when any filter can move.</p>
					</InfoButton>
				</span>
				<NumberInput label="Fixed bands" kind="text" placeholder="none, in Hz" value={fixedBands?.join(', ') ?? null} onchange={setFixedBands} />
			</div>
			<Field label="Sort">
				{#snippet info()}
					<InfoButton title="Sort">
						<p>On, filters that can do the same things are numbered from lowest frequency to highest, with unused ones last. That's easier to read off and type in.</p>
						<p>Off, each filter keeps its number. Moving a filter in the list turns this off, so the move sticks.</p>
					</InfoButton>
				{/snippet}
				<span class="end"><Switch label="Sort filters by frequency" checked={!profile.keep_order} onchange={(sorted) => setup.editDevice({ keep_order: !sorted })} /></span>
			</Field>
			<div class="three">
				{#each TYPE_LIMITS as { type, label } (type)}
					<label class="stacked" title="The most {label.toLowerCase()} the EQ may use. Empty is no limit.">
						<span>{label}</span>
						<NumberInput {label} placeholder="any" value={studio.inputs.typeLimits[type]} onchange={(text) => setTypeLimit(type, text)} />
					</label>
				{/each}
			</div>

			{#if slots.length > 0}
				<h4>Every filter's range</h4>
				<div class="ranges">
					<span></span><span class="heading">Lowest</span><span class="heading">Highest</span><span class="heading" title="The software only takes values this far apart, like gain in 0.5 dB steps. Empty is any value.">Step</span>
					{#each RANGES as { field, label, unit } (field)}
						{@const range = rangeOf(field)}
						<span class="label">{label}</span>
						{#if Array.isArray(range)}
							<NumberInput label="{label} lowest" {unit} value={range[0]} onchange={(text) => setRangePart(field, 0, text)} />
							<NumberInput label="{label} highest" {unit} value={range[1]} onchange={(text) => setRangePart(field, 1, text)} />
							<NumberInput label="{label} step" placeholder="any" value={range[2] ?? null} onchange={(text) => setRangePart(field, 2, text)} />
						{:else}
							<span class="span-three"><NumberInput label="{label} set values" kind="list" {unit} title="The software only offers these values. Type a list, or a range like 20 to 20000." value={rangeText(range)} onchange={(text) => setRangeText(field, text)} /></span>
						{/if}
					{/each}
				</div>
				{#if !allSame}<p class="note">The filters differ, so these show the span of them all. A change sets every filter.</p>{/if}
			{/if}

			<h4>Shapes</h4>
			<div class="pair">
				<Field label="Peak Q" title="How narrow or wide the EQ may make a peak filter. Higher Q is narrower.">
					<NumberInput label="Peak Q from" value={fitLimits.peak_q_min} onchange={(text) => setFitLimit('peak_q_min', text)} />
					<span class="to">to</span>
					<NumberInput label="Peak Q to" value={fitLimits.peak_q_max} onchange={(text) => setFitLimit('peak_q_max', text)} />
				</Field>
				<Field label="Shelf Q" title="How steep a shelf filter may be. Higher Q is steeper and can overshoot.">
					<NumberInput label="Shelf Q from" value={fitLimits.shelf_q_min} onchange={(text) => setFitLimit('shelf_q_min', text)} />
					<span class="to">to</span>
					<NumberInput label="Shelf Q to" value={fitLimits.shelf_q_max} onchange={(text) => setFitLimit('shelf_q_max', text)} />
				</Field>
			</div>
			<Field label="Shelf split" title="Low shelves stay below this frequency and high shelves above it, so a low shelf never reaches into the treble">
				<NumberInput label="Shelves split at" unit="Hz" value={fitLimits.shelf_split_hz} onchange={(text) => setFitLimit('shelf_split_hz', text)} />
			</Field>

			<h4>Volume</h4>
			<Field label="Volume">
				{#snippet info()}
					<InfoButton title="Volume">
						<p>EQ boosts make some sounds louder, and past 0 dB they clip and distort. This picks how the EQ deals with that.</p>
						<p><b>Keep the volume the same</b> makes the EQ about as loud overall as without it, so turning it on and off is a fair comparison.</p>
						<p><b>Avoid clipping</b> turns the whole EQ down until its highest point is at 0 dB, so nothing can clip. It plays a bit quieter.</p>
						<p><b>Do nothing</b> leaves the level alone, so boosts can clip.</p>
						<p>Right now: {volumeNow}</p>
					</InfoButton>
				{/snippet}
				<Select ariaLabel="Volume" value={studio.inputs.volume} choices={Object.entries(VOLUME_LABELS).map(([value, label]) => ({ value, label }))} onchange={(volume) => studio.update({ volume: volume as AppVolume })} />
			</Field>
			<Field label="Preamp">
				{#snippet info()}
					<InfoButton title="Preamp">
						<p>A preamp is one gain setting in the EQ software that turns the whole EQ up or down. It's how the EQ keeps the volume where the Volume setting says.</p>
						<p>Turn this on if your software has one. The result then shows what to set it to, and exports include it.</p>
						<p>Turn it off if it doesn't. The filters alone then have to meet the Volume setting, so they cut more and boost less.</p>
					</InfoButton>
				{/snippet}
				<span class="end"><Switch label="The software has a preamp" checked={profile.preamp} onchange={(preamp) => setup.editDevice({ preamp })} /></span>
			</Field>
			<Field label="Most boost" title="The highest the whole EQ may go. Empty is no limit.">
				<NumberInput label="Most boost" unit="dB" placeholder="any" value={profile.max_boost ?? null} onchange={(text) => setup.editDevice({ max_boost: numberOrNull(text) ?? undefined })} />
			</Field>
			<Field label="Sample rate" title="The rate the software runs its filters at, which changes how they behave near 20 kHz">
				<NumberInput label="Sample rate" unit="Hz" value={profile.sample_rate} onchange={setSampleRate} />
			</Field>

			<h4>Fit</h4>
			<Field label="Fit from" title="The EQ only tries to match the target between these frequencies">
				<NumberInput label="Fit from" unit="Hz" value={studio.inputs.fitMinHz} onchange={(text) => setFitEnd('fitMinHz', text)} />
				<span class="to">to</span>
				<NumberInput label="Fit up to" unit="Hz" value={studio.inputs.fitMaxHz} onchange={(text) => setFitEnd('fitMaxHz', text)} />
			</Field>
			<Field label="Seed" title="The same inputs and seed always give the same EQ. Re-solve picks a new one.">
				<NumberInput label="Seed" value={studio.inputs.seed} onchange={(text) => studio.update({ seed: Math.max(0, Math.floor(numberOrNull(text) ?? 0)) })} />
			</Field>
		{:else}
			<p class="note">Pick EQ software first.</p>
		{/if}
		<input bind:this={fileInput} type="file" accept=".json,application/json" hidden onchange={(event) => [...(event.currentTarget.files ?? [])].forEach((file) => setup.uploadProfile(file))} />
	</div>
</Popover>

<style>
	.settings {
		--field-label-width: 108px;
	}
	/* A section of settings, a step under the popover's title. */
	h4 {
		margin: 20px 0 6px;
		color: var(--text-main);
		font-size: var(--size-body);
		font-weight: 600;
	}
	h4:first-of-type {
		margin-top: 0;
	}
	.end {
		display: flex;
		justify-content: flex-end;
	}
	.three {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
		margin-top: 4px;
	}
	.stacked {
		display: flex;
		flex-direction: column;
		gap: 3px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.ranges {
		display: grid;
		grid-template-columns: 76px repeat(3, minmax(0, 1fr));
		align-items: center;
		gap: 6px 8px;
	}
	.heading {
		color: var(--text-quiet);
		font-size: var(--size-small);
		text-align: right;
	}
	.label {
		color: var(--text-quiet);
	}
	.span-three {
		display: flex;
		grid-column: span 3;
	}
	.span-three > :global(*) {
		flex: 1;
	}
	/* A long list of frequencies gets the full width, with its name above. */
	.list-field {
		display: flex;
		flex-direction: column;
		gap: 3px;
		margin: 4px 0;
	}
	.list-name {
		display: flex;
		align-items: center;
		gap: 4px;
		color: var(--text-quiet);
	}
	.name-field {
		margin-bottom: 14px;
	}
	.to {
		flex: none;
		color: var(--text-quiet);
	}
	.note {
		margin: 4px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: 1.4;
	}
</style>
