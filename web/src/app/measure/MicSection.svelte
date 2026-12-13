<script lang="ts">
	// Which mic: the input, its calibration file, and its level, so it can be set before
	// measuring. The simulated room is an input too, for trying this without a mic.
	import Section from '../ui/Section.svelte';
	import Field from '../ui/Field.svelte';
	import Select from '../ui/Select.svelte';
	import Icon from '../ui/Icon.svelte';
	import { LOUD_INPUT_DBFS, QUIET_INPUT_DBFS, SIMULATED_INPUT, type Measurer } from '../../lib/measure/measurer.svelte';

	let { measurer }: { measurer: Measurer } = $props();

	/** The meter's bar runs from here up to full scale. */
	const METER_FLOOR_DBFS = -90;
	let fileInput = $state<HTMLInputElement | null>(null);

	const level = $derived(measurer.inputDbfs);
	const share = $derived(level === null ? 0 : Math.min(1, Math.max(0, (level - METER_FLOOR_DBFS) / -METER_FLOOR_DBFS)));
	const levelNote = $derived(level === null ? '' : level > LOUD_INPUT_DBFS ? 'Close to clipping. Turn the input or the volume down.' : level < QUIET_INPUT_DBFS && measurer.inputId !== SIMULATED_INPUT ? 'Very quiet. Is the mic plugged in?' : '');
	const calibrationText = $derived(measurer.calibration ? (measurer.calibration.serial ? `Serial ${measurer.calibration.serial}` : measurer.calibrationName) : '');
</script>

<Section title="Which mic?">
	<Field label="Input">
		<Select ariaLabel="Input" value={measurer.inputId} choices={measurer.inputs.map((input) => ({ value: input.id, label: input.label }))} onchange={(id) => void measurer.chooseInput(id)} />
	</Field>
	{#if measurer.inputId === SIMULATED_INPUT}
		<p class="note">A made-up room with a few bass modes, to try measuring without a mic.</p>
	{:else}
		<Field label="Calibration" title="The file that came with your mic, like a UMIK's .txt, which evens out its response and gives its sensitivity">
			{#if measurer.calibration}
				<span class="calibration value">
					<span class="name" title={measurer.calibrationName}>{calibrationText}</span>
					<button class="bare-icon" aria-label="Remove the calibration" onclick={() => measurer.clearCalibration()}><Icon name="close" size={13} /></button>
				</span>
			{:else}
				<button class="control" onclick={() => fileInput?.click()}>Add its file</button>
			{/if}
		</Field>
	{/if}
	<Field label="Level">
		<span class="meter value">
			<span class="bar" class:loud={level !== null && level > LOUD_INPUT_DBFS}><span style:width="{share * 100}%"></span></span>
			<span class="numbers">{level === null ? '-' : `${Math.round(level)} dBFS`}</span>
		</span>
	</Field>
	{#if levelNote}<p class="note problem">{levelNote}</p>{/if}
	{#if measurer.error}<p class="note problem">{measurer.error}</p>{/if}
</Section>

<input
	bind:this={fileInput}
	type="file"
	accept=".txt,.cal,.frd,.csv,text/plain"
	hidden
	onchange={(event) => {
		const file = event.currentTarget.files?.[0];
		if (file) void measurer.loadCalibration(file);
		event.currentTarget.value = '';
	}}
/>

<style>
	/* Plain text in a field's place starts where a control's text would. */
	.value {
		padding-left: var(--inset);
	}
	.calibration {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--icon-gap);
		min-width: 0;
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.meter {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 64px;
		align-items: center;
		column-gap: var(--icon-gap);
	}
	.meter .numbers {
		text-align: right;
	}
	.bar {
		height: 4px;
		border-radius: 999px;
		background: var(--surface-2);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--accent);
		transition: width 80ms linear;
	}
	.bar.loud span {
		background: var(--warning-text);
	}
</style>
