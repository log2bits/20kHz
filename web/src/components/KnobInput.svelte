<script lang="ts">
	// A knob with its number right beside it. Turn the knob or type in the box.
	import type { ComponentProps } from 'svelte';
	import Knob from './Knob.svelte';

	let {
		text,
		inputLabel,
		onedit,
		...knob
	}: ComponentProps<typeof Knob> & {
		/** The value as the box shows it. */
		text: string;
		inputLabel: string;
		onedit: (text: string) => void;
	} = $props();
</script>

<span class="knob-input">
	<Knob {...knob} />
	<input value={text} inputmode="decimal" onchange={(event) => onedit(event.currentTarget.value)} aria-label={inputLabel} />
</span>

<style>
	.knob-input {
		display: inline-flex;
		align-items: center;
		gap: 1px;
		vertical-align: middle;
	}
	input {
		width: 4.2em;
		padding: 2px 3px;
		font: inherit;
		background: transparent;
		border-color: transparent;
	}
	input:hover,
	input:focus {
		border-color: var(--border);
	}
</style>
