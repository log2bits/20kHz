<script lang="ts">
	import DfStatusIcon from './DfStatusIcon.svelte';
	import Help from './Help.svelte';
	import type { DfStatus } from '../lib/database.svelte';
	import { CUSTOM_COMPENSATION, NO_COMPENSATION } from '../lib/library.svelte';
	import type { LoadedCurve } from '../lib/loading';
	import type { NamedCurve } from '../lib/types';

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
		/** What the curve's shape points to, from the database's guesser: raw with a DF, already
		 *  compensated, or not a measurement. */
		guess?:
			| { looks: 'raw'; id: string; name: string; probability: number }
			| { looks: 'compensated' | 'not_measurement'; probability: number }
			| null;
		onchoose: (id: string) => void;
		onupload: (files: File[]) => void;
	} = $props();

	const picked = $derived(compensations.find((compensation) => compensation.id === value));
	const sureness = $derived(guess ? `${Math.round(guess.probability * 100)}%` : '');
	const STATUS_LINES: Record<DfStatus['kind'], (status: DfStatus) => string> = {
		verified: () => 'Verified for its rig',
		guessed: (status) => `Guessed from its shape, ${status.sureness}% sure`,
		unknown: () => "No DF known, so it's raw",
	};
	const selectId = $props.id();

	function upload(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		onupload(files);
	}
</script>

<div class="field">
	<div class="label-row">
		<label for={selectId}>Measured on</label>
		<Help title="DF compensation">
			<p>
				Every ear boosts sound around 3 kHz by 10 dB or more, and measurement rigs copy that. A diffuse field (DF) curve is what one rig's ear does on its own. Taking it off
				leaves what the headphone does, so curves from different rigs line up.
			</p>
			<p>Pick the rig the curve was measured on. If it has no big bump around 3 kHz, it's already compensated, so pick None.</p>
			{#if status}<p>{status.text}</p>{/if}
			{#if guess}
				<p>
					Guesses come from an algorithm that learned what each rig's measurements look like, from sites that name their rig. The percentage is how often guesses that sure were right on sites it never saw.
				</p>
			{/if}
			{#if picked?.note}<p><strong>{picked.name}.</strong> {picked.note}</p>{/if}
			<p><a href="./diffuse-fields.html" target="_blank" rel="noopener">How the app picks DFs</a></p>
		</Help>
	</div>
	<select id={selectId} {value} onchange={(event) => onchoose(event.currentTarget.value)}>
		<option value={NO_COMPENSATION}>None</option>
		{#each compensations as compensation (compensation.id)}
			<option value={compensation.id}>{compensation.name}</option>
		{/each}
		<option value={CUSTOM_COMPENSATION}>Upload a DF curve</option>
	</select>
</div>
{#if status}
	<p class="status"><DfStatusIcon {status} /><span>{STATUS_LINES[status.kind](status)}</span></p>
{/if}
{#if guess?.looks === 'raw' && guess.id !== value}
	<p class="note">
		Looks like <strong>{guess.name}</strong> ({sureness})
		<button type="button" onclick={() => onchoose(guess.id)}>Use it</button>
	</p>
{:else if guess?.looks === 'compensated' && value !== NO_COMPENSATION}
	<p class="note">
		Looks already compensated ({sureness})
		<button type="button" onclick={() => onchoose(NO_COMPENSATION)}>Use none</button>
	</p>
{:else if guess?.looks === 'not_measurement'}
	<p class="note">Doesn't look like a measurement ({sureness})</p>
{/if}
{#if value === CUSTOM_COMPENSATION}
	<input type="file" aria-label="DF curve file" accept=".txt,.csv,.json,.tsv,.dat,text/*" onchange={upload} />
	{#if customDf}<p class="note"><strong>{customDf.curve.meta.name}</strong>: {customDf.note}</p>{/if}
{/if}

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.label-row {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	select,
	input {
		max-width: 100%;
	}
	input {
		font-size: var(--text-detail);
	}
	.status {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 0;
		font-size: var(--text-detail);
		color: var(--text-secondary);
	}
	.note {
		margin: 0;
		font-size: var(--text-detail);
		color: var(--text-secondary);
	}
	.note button {
		margin-left: 4px;
		padding: 0 6px;
		font-size: var(--text-detail);
	}
</style>
