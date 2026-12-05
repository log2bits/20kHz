<script lang="ts">
	import SearchBar from './SearchBar.svelte';
	import { EXAMPLES } from '../lib/loading';
	import type { Library } from '../lib/library.svelte';
	import type { Sources } from '../lib/sources.svelte';
	import { theme } from '../lib/theme.svelte';

	let { library, sources, status, isError }: { library: Library; sources: Sources; status: string; isError: boolean } = $props();

	async function pickExample(label: string) {
		const example = EXAMPLES.find((candidate) => candidate.label === label);
		if (!example) return;
		await sources.loadExample(example);
	}
</script>

<header>
	<h1>EQ Studio</h1>
	<div class="search-area"><SearchBar {library} {sources} /></div>
	{#if import.meta.env.DEV}
		<select class="examples" value="" onchange={(event) => pickExample(event.currentTarget.value)} aria-label="Dev examples">
			<option value="" disabled>Dev examples</option>
			{#each EXAMPLES as example (example.label)}
				<option value={example.label}>{example.label}</option>
			{/each}
		</select>
	{/if}
	<span class="planned share" title="Share links come in milestone 5">Share link, planned</span>
	<a class="docs" href="./diffuse-fields.html">Diffuse fields</a>
	<button class="theme" onclick={() => theme.toggle()} aria-label="Switch to {theme.current === 'dark' ? 'light' : 'dark'} mode">
		{theme.current === 'dark' ? 'Light' : 'Dark'}<span class="wide-only">&nbsp;mode</span>
	</button>
	<p class="status" class:error={isError} aria-live="polite" title={status}>{status}</p>
</header>

<style>
	/* One line whatever the status says. A status that wrapped would shift the graphs under a
	   dragged handle. */
	header {
		display: grid;
		grid-template-columns: auto minmax(0, 640px) auto 1fr auto auto auto;
		grid-template-areas: 'title search examples gap share docs theme' 'status status status status status status status';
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
	.search-area {
		grid-area: search;
		min-width: 0;
	}
	.planned {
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
	.docs {
		grid-area: docs;
		font-size: 12px;
		color: var(--text-secondary);
		white-space: nowrap;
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
			grid-template-areas: 'title examples docs theme' 'search search search search' 'status status status status';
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
