<script lang="ts">
	import { EXAMPLES } from '../lib/loading';
	import type { Setup } from '../lib/setup.svelte';
	import { theme } from '../lib/theme.svelte';

	let { setup, status, isError }: { setup: Setup; status: string; isError: boolean } = $props();

	async function pickExample(label: string) {
		const example = EXAMPLES.find((candidate) => candidate.label === label);
		if (!example) return;
		await setup.loadExample(example);
	}

	function openFiles(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		setup.loadFiles('measurement', files);
	}
</script>

<header>
	<h1>EQ Studio</h1>
	<label class="open" title="Pick one file, or two for left and right. You can also drop files anywhere on the page.">
		<span>Open a measurement</span>
		<input type="file" accept=".txt,.csv,.json,.tsv,.dat,text/*" multiple onchange={openFiles} />
	</label>
	<span class="planned" title="Searching a measurement database comes in milestone 6">Search headphones, planned</span>
	{#if import.meta.env.DEV}
		<select class="examples" value="" onchange={(event) => pickExample(event.currentTarget.value)} aria-label="Dev examples">
			<option value="" disabled>Dev examples</option>
			{#each EXAMPLES as example (example.label)}
				<option value={example.label}>{example.label}</option>
			{/each}
		</select>
	{/if}
	<span class="planned share" title="Share links come in milestone 5">Share link, planned</span>
	<button class="theme" onclick={() => theme.toggle()} aria-label="Switch to {theme.current === 'dark' ? 'light' : 'dark'} mode">
		{theme.current === 'dark' ? 'Light' : 'Dark'}<span class="wide-only"> mode</span>
	</button>
	<p class="status" class:error={isError} aria-live="polite" title={status}>{status}</p>
</header>

<style>
	/* One line whatever the status says. A status that wrapped would shift the graphs under a
	   dragged handle. */
	header {
		display: grid;
		grid-template-columns: auto auto auto 1fr auto auto;
		grid-template-areas: 'title open search examples share theme' 'status status status status status status';
		align-items: center;
		gap: 6px 12px;
		padding: 10px 16px;
		border-bottom: 1px solid var(--grid);
	}
	h1 {
		grid-area: title;
		font-size: 17px;
		white-space: nowrap;
	}
	.open {
		grid-area: open;
		position: relative;
		padding: 5px 12px;
		border: 1px solid var(--after);
		border-radius: var(--radius);
		color: var(--text);
		cursor: pointer;
		white-space: nowrap;
	}
	.open:hover {
		background: var(--selected);
	}
	.open input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.planned {
		grid-area: search;
		padding: 5px 10px;
		border: 1px dashed var(--border);
		border-radius: var(--radius);
		color: var(--muted);
		font-size: 12px;
		white-space: nowrap;
	}
	.share {
		grid-area: share;
	}
	.theme {
		grid-area: theme;
		font-size: 12px;
		padding: 4px 10px;
		white-space: nowrap;
	}
	.examples {
		grid-area: examples;
		justify-self: start;
		font-size: 12px;
	}
	.status {
		grid-area: status;
		margin: 0;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--text-secondary);
		font-size: 12px;
	}
	.status.error {
		color: var(--danger);
	}
	@media (max-width: 800px) {
		header {
			grid-template-columns: auto 1fr auto auto;
			grid-template-areas: 'title examples open theme' 'status status status status';
			padding: 8px 12px;
		}
		.planned,
		.wide-only {
			display: none;
		}
		.examples {
			justify-self: stretch;
			min-width: 0;
		}
	}
</style>
