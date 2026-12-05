<script lang="ts">
	import { CUSTOM_COMPENSATION, NO_COMPENSATION } from '../lib/library.svelte';
	import type { LoadedCurve } from '../lib/loading';
	import type { NamedCurve } from '../lib/types';

	let {
		compensations,
		value,
		customDf,
		guess = null,
		onchoose,
		onupload,
	}: {
		compensations: NamedCurve[];
		value: string;
		customDf: LoadedCurve | null;
		/** What the curve's shape points to, from the database's guesser: raw with a DF, already
		 *  compensated, or not a measurement. */
		guess?:
			| { looks: 'raw'; id: string; name: string; probability: number }
			| { looks: 'compensated' | 'not_measurement'; probability: number }
			| null;
		onchoose: (id: string) => void;
		onupload: (files: File[]) => void;
	} = $props();

	const note = $derived(compensations.find((compensation) => compensation.id === value)?.note);
	const sureness = $derived(guess ? `${Math.round(guess.probability * 100)}% sure` : '');
	const GUESS_TITLE =
		"A small network trained on thousands of measurements whose sites name their rig guessed this from the curve's shape. The percentage is how often its guesses that sure were right on sites it never saw. It tells a 5128 from a 711 coupler well, and a KB006x pinna from a KB50xx one less well.";

	function upload(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		onupload(files);
	}
</script>

<label class="field">
	<span>Measured on (DF compensation)</span>
	<select {value} onchange={(event) => onchoose(event.currentTarget.value)}>
		<option value={NO_COMPENSATION}>None</option>
		{#each compensations as compensation (compensation.id)}
			<option value={compensation.id}>{compensation.name}</option>
		{/each}
		<option value={CUSTOM_COMPENSATION}>Upload a DF curve</option>
	</select>
</label>
{#if note}<p class="note">{note}</p>{/if}
{#if guess?.looks === 'raw' && guess.id !== value}
	<p class="note guess" title={GUESS_TITLE}>
		Its shape looks measured on <strong>{guess.name}</strong> ({sureness}).
		<button type="button" onclick={() => onchoose(guess.id)}>Use it</button>
	</p>
{:else if guess?.looks === 'compensated' && value !== NO_COMPENSATION}
	<p class="note guess" title={GUESS_TITLE}>
		Its shape looks <strong>already compensated</strong> ({sureness}), so taking a DF off would take it off twice.
		<button type="button" onclick={() => onchoose(NO_COMPENSATION)}>Use none</button>
	</p>
{:else if guess?.looks === 'not_measurement'}
	<p class="note guess" title={GUESS_TITLE}>
		It <strong>doesn't look like a measurement</strong> ({sureness}). It may be a target, an EQ curve or another kind of graph.
	</p>
{/if}
{#if value === CUSTOM_COMPENSATION}
	<label class="field">
		<span>DF curve</span>
		<input type="file" accept=".txt,.csv,.json,.tsv,.dat,text/*" onchange={upload} />
	</label>
	{#if customDf}<p class="note"><strong>{customDf.curve.meta.name}</strong>: {customDf.note}</p>{/if}
{/if}
<details class="explain">
	<summary>What's DF compensation?</summary>
	<p>
		Measurements are made on a fake head or ear, and every ear boosts sound around 3 kHz by 10 dB or more. That bump comes from the shape of the ear canal. Everyone hears it in
		everything, so it isn't something to EQ away.
	</p>
	<p>
		A diffuse field (DF) curve is what one rig's ear does to sound coming evenly from every direction. Taking it off leaves what the headphone itself does. Every rig's ear is a bit
		different, so a curve from a B&K 5128 and one from a 711 coupler only line up once each loses its own rig's DF.
	</p>
	<p>
		Pick the rig this curve was made on. Sites usually say, like "B&K 5128" or "711 coupler". If the curve has no big bump around 3 kHz, the site already took it off, so pick None.
		Targets work the same way.
	</p>
</details>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	select,
	input {
		max-width: 100%;
	}
	input {
		font-size: 12px;
	}
	.guess button {
		margin-left: 4px;
		padding: 0 6px;
	}
	.note {
		margin: 0;
		font-size: 12px;
		color: var(--text-secondary);
	}
</style>
