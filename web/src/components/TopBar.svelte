<script lang="ts">
	import ExportTab from './ExportTab.svelte';
	import FloatingPanel from './FloatingPanel.svelte';
	import Planned from './Planned.svelte';
	import PresetPicker from './PresetPicker.svelte';
	import SearchBar from './SearchBar.svelte';
	import { EXAMPLES } from '../lib/loading';
	import type { Library } from '../lib/library.svelte';
	import type { Setup } from '../lib/setup.svelte';
	import type { Sources } from '../lib/sources.svelte';
	import type { Studio } from '../lib/studio.svelte';
	import { theme } from '../lib/theme.svelte';

	let { library, sources, setup, studio, eqMode }: { library: Library; sources: Sources; setup: Setup; studio: Studio; eqMode: boolean } = $props();

	const EXPORT_PANEL_ID = 'export-panel';
	const ABOUT_PANEL_ID = 'about-panel';
	let showExport = $state(false);
	let showAbout = $state(false);

	async function pickExample(label: string) {
		const example = EXAMPLES.find((candidate) => candidate.label === label);
		if (!example) return;
		await sources.loadExample(example);
	}
</script>

<header>
	<a class="logo" href="./" aria-label="EQ Studio">
		<svg viewBox="0 0 22 22" aria-hidden="true"><path d="M2 14c3 0 4-8 7-8s3 10 6 10 3-6 5-6" /></svg>
		<span>eq<span class="colons">::</span>studio</span>
	</a>
	<div class="search-area"><SearchBar {library} {sources} /></div>
	<div class="end">
		{#if import.meta.env.DEV}
			<select class="examples" value="" onchange={(event) => pickExample(event.currentTarget.value)} aria-label="Dev examples">
				<option value="" disabled>Dev examples</option>
				{#each EXAMPLES as example (example.label)}
					<option value={example.label}>{example.label}</option>
				{/each}
			</select>
		{/if}
		{#if eqMode}
			<PresetPicker {setup} />
			<button class="primary export" popovertarget={EXPORT_PANEL_ID} aria-expanded={showExport}>Export -></button>
		{/if}
		<button class="icon-button" popovertarget={ABOUT_PANEL_ID} aria-expanded={showAbout} aria-label="About EQ Studio" title="About and help">
			<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 5.7a2 2 0 1 1 2.9 1.8c-.6.3-.9.8-.9 1.5" /><circle cx="8" cy="11.4" r="0.4" /></svg>
		</button>
		<button class="icon-button" onclick={() => theme.toggle()} aria-label="Switch to {theme.current === 'dark' ? 'light' : 'dark'} mode" title="Switch to {theme.current === 'dark' ? 'light' : 'dark'} mode">
			{#if theme.current === 'dark'}
				<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3" /><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1" /></svg>
			{:else}
				<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 9.5A5.5 5.5 0 1 1 6.5 3a4.5 4.5 0 0 0 6.5 6.5z" /></svg>
			{/if}
		</button>
	</div>
	<FloatingPanel id={EXPORT_PANEL_ID} title="Export" width={420} bind:open={showExport}>
		<ExportTab {studio} />
	</FloatingPanel>
	<FloatingPanel id={ABOUT_PANEL_ID} title="About EQ Studio" width={360} bind:open={showAbout}>
		<div class="about">
			<p>Search for headphones and targets to compare them on the graph. Press EQ above the graph to fit filters that move one curve toward another.</p>
			<p>The <code>?</code> buttons around the app explain each setting.</p>
			<p><a href="./diffuse-fields.html">Diffuse fields</a> explains the DF curves and how the database picks them.</p>
			<h4>Planned</h4>
			<Planned title="Share link" detail="A URL that opens this exact setup and EQ." when="Milestone 5" />
			<Planned title="Listen" detail="Test tracks through the EQ, A/B at matched loudness, ABX and a tone generator." when="Planned" />
			<Planned title="Preference score" detail="Predicted score for the measurement before and after the EQ." when="Planned" />
			<Planned title="EQ per ear" detail="A separate fit for the left and right channel." when="Planned" />
		</div>
	</FloatingPanel>
</header>

<style>
	header {
		height: 40px;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 10px;
		border-bottom: 1px solid var(--grid);
		background: var(--panel);
	}
	.logo,
	.end {
		flex: 1 0 0;
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: max-content;
	}
	.logo {
		gap: 8px;
		color: var(--text);
		font-weight: 700;
		text-decoration: none;
	}
	.logo svg {
		width: 18px;
		height: 18px;
		fill: none;
		stroke: var(--accent);
		stroke-width: 2.4;
		stroke-linecap: round;
	}
	.colons {
		color: var(--accent);
	}
	.search-area {
		flex: 0 1 480px;
		min-width: 0;
	}
	.end {
		justify-content: flex-end;
	}
	.end .icon-button {
		width: 26px;
		height: 26px;
	}
	.end .icon-button svg {
		width: 14px;
		height: 14px;
	}
	.export {
		height: 26px;
		padding: 0 10px;
		border-radius: 7px;
	}
	.examples {
		height: 26px;
		max-width: 10em;
		color: var(--muted);
	}
	.about {
		display: flex;
		flex-direction: column;
		gap: 8px;
		line-height: 1.5;
		color: var(--text-secondary);
	}
	.about p {
		margin: 0;
	}
	.about code {
		color: var(--text);
	}
	h4 {
		margin: 6px 0 0;
		font-size: var(--text-detail);
		color: var(--muted);
	}
	@media (max-width: 800px) {
		header {
			flex-wrap: wrap;
			height: auto;
			padding: 6px 10px;
		}
		.search-area {
			order: 3;
			flex: 1 0 100%;
		}
		.examples {
			display: none;
		}
	}
</style>
