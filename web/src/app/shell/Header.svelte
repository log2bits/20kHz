<script lang="ts" module>
	export type Workspace = 'compare' | 'eq' | 'nodes';
</script>

<script lang="ts">
	// The top bar: the app's mark, the workspaces and the light or dark switch.
	import Icon from '../ui/Icon.svelte';
	import { slidingHighlight } from '../ui/slidingHighlight';
	import { theme } from '../../lib/theme.svelte';

	const WORKSPACES: { value: Workspace; label: string }[] = [
		{ value: 'compare', label: 'Compare' },
		{ value: 'eq', label: 'EQ' },
		{ value: 'nodes', label: 'Nodes' },
	];

	let { workspace = $bindable() }: { workspace: Workspace } = $props();
	const otherTheme = $derived(theme.current === 'dark' ? 'light' : 'dark');
</script>

<header>
	<span class="mark">
		<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M2 13c3 0 3.5-7 6.5-7s3 9 6 9 2.5-5 3.5-5" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" /></svg>
		EQ Studio
	</span>
	<nav aria-label="Workspaces" use:slidingHighlight>
		{#each WORKSPACES as choice (choice.value)}
			<button class="text-button" class:on={workspace === choice.value} aria-current={workspace === choice.value ? 'page' : undefined} onclick={() => (workspace = choice.value)}>
				{choice.label}
			</button>
		{/each}
	</nav>
	<span class="tools">
		<button class="bare-icon" aria-label="Switch to {otherTheme} mode" title="Switch to {otherTheme} mode" onclick={() => theme.toggle()}>
			<Icon name={theme.current === 'dark' ? 'sun' : 'moon'} size={16} />
		</button>
	</span>
</header>

<style>
	header {
		height: var(--header-height);
		flex: none;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		padding: 0 12px;
		background: var(--surface-1);
		border-bottom: 1px solid var(--line-soft);
	}
	.mark {
		display: flex;
		align-items: center;
		gap: 8px;
		font-weight: 600;
	}
	nav {
		display: flex;
		gap: 2px;
	}
	.tools {
		display: flex;
		justify-content: flex-end;
	}
</style>
