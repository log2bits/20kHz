<script lang="ts">
	// Which rig a curve was measured on, so its DF comes off. Shows how far to trust the DF it
	// came with, and offers the guesser's pick when it differs.
	import SelectField from '../../ui/SelectField.svelte';
	import FileButton from '../../ui/FileButton.svelte';
	import type { DfStatus } from '../../lib/database.svelte';
	import { CUSTOM_COMPENSATION, NO_COMPENSATION } from '../../lib/library.svelte';
	import { CURVE_FILE_TYPES, type LoadedCurve } from '../../lib/loading';
	import type { NamedCurve } from '../../lib/types';

	export type DfGuessShown =
		| { looks: 'measurement' | 'target'; id: string; name: string; probability: number }
		| { looks: 'compensated_measurement' | 'compensated_target' | 'unknown'; probability: number };

	let {
		compensations,
		value,
		customDf,
		status = null,
		guess = null,
		onchoose,
		onupload,
	}: {
		compensations: NamedCurve[];
		value: string;
		customDf: LoadedCurve | null;
		/** How far to trust the DF it came with, while that DF is still picked. */
		status?: DfStatus | null;
		/** What the curve's shape points to: a measurement or target with a DF, either already
		 *  compensated, or neither. */
		guess?: DfGuessShown | null;
		onchoose: (id: string) => void;
		onupload: (files: File[]) => void;
	} = $props();

	const choices = $derived([
		{ value: NO_COMPENSATION, label: 'None' },
		...compensations.map((compensation) => ({ value: compensation.id, label: compensation.name })),
		{ value: CUSTOM_COMPENSATION, label: 'Upload a DF curve' },
	]);
	const sureness = $derived(guess ? `${Math.round(guess.probability * 100)}%` : '');
	const picked = $derived(compensations.find((compensation) => compensation.id === value));
	const STATUS_LINES: Record<DfStatus['kind'], (status: DfStatus) => string> = {
		verified: () => 'Verified for its rig.',
		stand_in: () => "Its rig has no DF of its own, so this is the closest fit.",
		guessed: (status) => `Guessed from its shape, ${status.sureness}% sure.`,
		unknown: () => "No DF known, so it's drawn raw.",
	};
</script>

<SelectField label="Measured on" {value} {choices} title={picked?.note} onchange={onchoose} />
{#if status}
	<p class="panel-note" class:warning={status.kind === 'unknown'} title={status.text}>{STATUS_LINES[status.kind](status)}</p>
{/if}
{#if guess && 'id' in guess && guess.id !== value}
	<div class="suggestion">
		<p class="panel-note">Looks like a {guess.looks} with {guess.name}, {sureness} sure.</p>
		<button onclick={() => onchoose(guess.id)}>Use it</button>
	</div>
{:else if (guess?.looks === 'compensated_measurement' || guess?.looks === 'compensated_target') && value !== NO_COMPENSATION}
	<div class="suggestion">
		<p class="panel-note">Looks already compensated, {sureness} sure.</p>
		<button onclick={() => onchoose(NO_COMPENSATION)}>Use none</button>
	</div>
{:else if guess?.looks === 'unknown'}
	<p class="panel-note">Doesn't look like a measurement or a target, {sureness} sure.</p>
{/if}
{#if value === CUSTOM_COMPENSATION}
	<div class="suggestion">
		<p class="panel-note">{customDf ? `${customDf.curve.meta.name}: ${customDf.note}` : 'Pick a DF curve file.'}</p>
		<FileButton label="Upload" accept={CURVE_FILE_TYPES} onfiles={onupload} />
	</div>
{/if}

<style>
	.warning {
		color: var(--warning);
	}
	/* A note with the button that acts on it at the end. */
	.suggestion {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-inline);
	}
</style>
