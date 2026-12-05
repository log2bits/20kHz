<script lang="ts">
	import { CUSTOM_COMPENSATION, NO_COMPENSATION, SOURCE_COMPENSATION } from '../lib/library.svelte';
	import type { LoadedCurve } from '../lib/loading';
	import type { NamedCurve } from '../lib/types';

	let {
		compensations,
		value,
		customDf,
		sourceDf = null,
		onchoose,
		onupload,
	}: {
		compensations: NamedCurve[];
		value: string;
		customDf: LoadedCurve | null;
		/** The DF that came with the curve from the database, offered first when there is one. */
		sourceDf?: LoadedCurve | null;
		onchoose: (id: string) => void;
		onupload: (files: File[]) => void;
	} = $props();

	const note = $derived(compensations.find((compensation) => compensation.id === value)?.note);

	function upload(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		onupload(files);
	}
</script>

<label class="field">
	<span>Measured on (DF compensation)</span>
	<select {value} onchange={(event) => onchoose(event.currentTarget.value)}>
		{#if sourceDf}<option value={SOURCE_COMPENSATION}>{sourceDf.curve.meta.name}</option>{/if}
		<option value={NO_COMPENSATION}>None, already compensated</option>
		{#each compensations as compensation (compensation.id)}
			<option value={compensation.id}>{compensation.name}</option>
		{/each}
		<option value={CUSTOM_COMPENSATION}>Upload a DF curve</option>
	</select>
</label>
{#if note}<p class="note">{note}</p>{/if}
{#if value === SOURCE_COMPENSATION && sourceDf}<p class="note">{sourceDf.note}</p>{/if}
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
	.note {
		margin: 0;
		font-size: 12px;
		color: var(--text-secondary);
	}
</style>
