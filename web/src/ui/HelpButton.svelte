<script lang="ts">
	// The ? beside a title. It opens that topic's help in a small floating panel.
	import Panel from './Panel.svelte';
	import HelpText from './HelpText.svelte';
	import { HELP, type HelpId } from './help';

	let { topic }: { topic: HelpId } = $props();

	const HELP_WIDTH = 320;
	let open = $state(false);
	let button = $state<HTMLButtonElement | null>(null);
	const title = $derived(HELP[topic].title);
</script>

<!-- The ring and the question mark are one drawing, so they stay centered on each other at any
     zoom. A CSS border and a separate icon get rounded to pixels differently. -->
<button bind:this={button} type="button" class="help" aria-label="About {title}" aria-expanded={open} title="About {title}" onclick={() => (open = !open)}
	><svg viewBox="0 0 16 16" aria-hidden="true"
		><circle class="ring" cx="8" cy="8" r="7.5" /><g transform="translate(8 8) scale(0.6875) translate(-8 -8)"
			><path d="M6 6.05a2 2 0 1 1 2.9 1.8c-.6.3-.9.8-.9 1.5" /><circle cx="8" cy="11.75" r="0.4" /></g
		></svg
	></button
>
<Panel {title} floating transient bind:open anchor={button} width={HELP_WIDTH}>
	<HelpText {topic} />
</Panel>

<style>
	.help {
		flex: none;
		display: grid;
		width: var(--legend-height);
		height: var(--legend-height);
		padding: 0;
		border: none;
		background: transparent;
		color: var(--muted);
	}
	.help:hover:not(:disabled),
	.help[aria-expanded='true'] {
		background: transparent;
		color: var(--text);
	}
	svg {
		width: 100%;
		height: 100%;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
	}
	.ring {
		fill: var(--field);
		stroke: var(--line);
		stroke-width: 1;
	}
	.help:hover .ring {
		fill: var(--field-hover);
	}
</style>
