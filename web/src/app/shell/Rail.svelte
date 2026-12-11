<script lang="ts" module>
	export type Workspace = 'curves' | 'compare' | 'eq' | 'measure' | 'digitize' | 'nodes' | 'updates';
</script>

<script lang="ts">
	// The rail down the left edge: the app's mark, one button per workspace, and the light or
	// dark switch at the bottom. A new workspace is one more entry here.
	import Icon from '../ui/Icon.svelte';
	import { theme } from '../../lib/theme.svelte';
	import type { IconName } from '../ui/icons';

	const WORKSPACES: { value: Workspace; label: string; icon: IconName }[] = [
		{ value: 'curves', label: 'Library', icon: 'compare' },
		{ value: 'compare', label: 'Compare', icon: 'wave' },
		{ value: 'eq', label: 'EQ', icon: 'sliders' },
		{ value: 'measure', label: 'Measure', icon: 'microphone' },
		{ value: 'digitize', label: 'Digitize', icon: 'trace' },
		{ value: 'nodes', label: 'Nodes', icon: 'nodes' },
		{ value: 'updates', label: 'Updates', icon: 'history' },
	];

	let { workspace = $bindable() }: { workspace: Workspace } = $props();
	const otherTheme = $derived(theme.current === 'dark' ? 'light' : 'dark');
</script>

<nav class="rail" aria-label="Workspaces">
	<svg class="mark" width="20" height="20" viewBox="0 0 20 20" role="img" aria-label="20kHz"><path d="M2 13c3 0 3.5-7 6.5-7s3 9 6 9 2.5-5 3.5-5" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" /></svg>
	{#each WORKSPACES as choice (choice.value)}
		<button class:on={workspace === choice.value} aria-current={workspace === choice.value ? 'page' : undefined} onclick={() => (workspace = choice.value)}>
			<Icon name={choice.icon} size={18} />
			{choice.label}
		</button>
	{/each}
	<button class="theme bare-icon" aria-label="Switch to {otherTheme} mode" title="Switch to {otherTheme} mode" onclick={() => theme.toggle()}>
		<Icon name={theme.current === 'dark' ? 'sun' : 'moon'} size={16} />
	</button>
</nav>

<style>
	.rail {
		width: var(--rail-width);
		flex: none;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 16px 0 12px;
		background: var(--surface-0);
	}
	/* Centered on the mode tabs' labels, beside it. */
	.mark {
		margin-bottom: 12px;
	}
	/* The selection box wraps the icon and its label. */
	button {
		width: calc(100% - 12px);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
		padding: 7px 0 6px;
		border: 0;
		border-radius: var(--radius-floating);
		background: none;
		color: var(--text-quiet);
		font-size: var(--size-caption);
	}
	button:hover {
		color: var(--text-main);
		background: var(--surface-hover);
	}
	.on,
	.on:hover {
		color: var(--text-main);
		background: var(--surface-picked);
	}
	.theme {
		margin-top: auto;
	}
</style>
