<script lang="ts">
	// The logo, the project menu, what's being compared, the search box that adds every curve,
	// help and the theme.
	import IconButton from '../../ui/IconButton.svelte';
	import Panel from '../../ui/Panel.svelte';
	import HelpText from '../../ui/HelpText.svelte';
	import SearchBox from './SearchBox.svelte';
	import Segmented from '../../ui/Segmented.svelte';
	import { DEVICE_MODE_CHOICES, deviceMode } from '../../lib/deviceMode.svelte';
	import ProjectMenu from './ProjectMenu.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import { theme } from '../../lib/theme.svelte';

	let { library, sources }: { library: Library; sources: Sources } = $props();

	let showAbout = $state(false);
	let aboutButton = $state<HTMLButtonElement | null>(null);
	const otherTheme = $derived(theme.current === 'dark' ? 'light' : 'dark');
</script>

<header class="top-bar">
	<div class="start">
		<a class="logo" href="./" aria-label="EQ Studio">
			<svg viewBox="0 0 22 22" aria-hidden="true"><path d="M2 14c3 0 4-8 7-8s3 10 6 10 3-6 5-6" /></svg>
			<span>eq<span class="colons">::</span>studio</span>
		</a>
		<ProjectMenu {sources} />
		<Segmented label="Compare" choices={DEVICE_MODE_CHOICES} value={deviceMode.current} onchange={(mode) => deviceMode.set(mode)} />
	</div>
	<div class="search-area"><SearchBox {library} {sources} /></div>
	<div class="end">
		<IconButton bind:element={aboutButton} icon="question" label="About EQ Studio" title="About and help" pressed={showAbout} onclick={() => (showAbout = !showAbout)} />
		<IconButton icon={theme.current === 'dark' ? 'sun' : 'moon'} label="Switch to {otherTheme} mode" onclick={() => theme.toggle()} />
	</div>
</header>

<Panel floating transient title="About EQ Studio" bind:open={showAbout} anchor={aboutButton} width={340}>
	<HelpText topic="about" />
</Panel>

<style>
	/* The search box sits in the middle, with the same room either side of it. */
	.top-bar {
		flex: none;
		display: grid;
		grid-template-columns: minmax(max-content, 1fr) minmax(0, 520px) minmax(max-content, 1fr);
		align-items: center;
		gap: var(--space-inline);
		min-height: calc(var(--row) + var(--pad) * 2 + 1px);
		padding: var(--pad) var(--space-layout);
		border-bottom: 1px solid var(--line);
		background: var(--header);
		--field: var(--header-field);
	}
	.start,
	.end {
		display: flex;
		align-items: center;
		gap: var(--space-inline);
	}
	.end {
		justify-content: flex-end;
		gap: 4px;
	}
	.logo {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-right: var(--space-inline);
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
	@media (max-width: 800px) {
		.top-bar {
			grid-template-columns: minmax(0, 1fr) auto;
		}
		.search-area {
			grid-column: 1 / -1;
			grid-row: 2;
		}
	}
</style>
