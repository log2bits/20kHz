<script lang="ts" module>
	export type Workspace = 'curves' | 'compare' | 'eq' | 'measure' | 'digitize' | 'nodes' | 'updates';

	/** The workspaces that show one kind of product at a time, in the frame with the kind tabs. */
	export const KIND_WORKSPACES: ReadonlySet<Workspace> = new Set(['curves', 'compare', 'eq', 'measure', 'digitize']);
</script>

<script lang="ts">
	// The strip down the left edge: the app's mark, then the workspaces that show one kind of
	// product, then the ones that work with any, and Updates and the light or dark switch at the
	// bottom. It's icons only, and hovering it slides the labels out over the page.
	import Icon from '../ui/Icon.svelte';
	import { theme } from '../../lib/theme.svelte';
	import type { IconName } from '../ui/icons';

	interface Choice {
		value: Workspace;
		label: string;
		icon: IconName;
	}

	const FOR_A_KIND: Choice[] = [
		{ value: 'curves', label: 'Library', icon: 'compare' },
		{ value: 'compare', label: 'Compare', icon: 'wave' },
		{ value: 'eq', label: 'EQ', icon: 'sliders' },
		{ value: 'measure', label: 'Measure', icon: 'microphone' },
		{ value: 'digitize', label: 'Digitize', icon: 'trace' },
	];
	const FOR_ANY: Choice[] = [{ value: 'nodes', label: 'Nodes', icon: 'nodes' }];
	const UPDATES: Choice = { value: 'updates', label: 'Updates', icon: 'history' };

	let { workspace = $bindable() }: { workspace: Workspace } = $props();
	const otherTheme = $derived(theme.current === 'dark' ? 'light' : 'dark');
</script>

{#snippet item(choice: Choice)}
	<button class:on={workspace === choice.value} aria-current={workspace === choice.value ? 'page' : undefined} onclick={() => (workspace = choice.value)}>
		<Icon name={choice.icon} size={17} />
		<span class="label">{choice.label}</span>
	</button>
{/snippet}

<nav class="sidebar" aria-label="Workspaces">
	<div class="panel">
		<div class="brand">
			<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M2 13c3 0 3.5-7 6.5-7s3 9 6 9 2.5-5 3.5-5" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" /></svg>
			<span class="label name">20kHz</span>
		</div>
		{#each FOR_A_KIND as choice (choice.value)}{@render item(choice)}{/each}
		<div class="rule"></div>
		{#each FOR_ANY as choice (choice.value)}{@render item(choice)}{/each}
		<div class="bottom">
			{@render item(UPDATES)}
			<button aria-label="Switch to {otherTheme} mode" onclick={() => theme.toggle()}>
				<Icon name={theme.current === 'dark' ? 'sun' : 'moon'} size={17} />
				<span class="label">{otherTheme === 'light' ? 'Light mode' : 'Dark mode'}</span>
			</button>
		</div>
	</div>
</nav>

<style>
	/* Holds the strip's place, so the open panel slides over the page instead of pushing it. */
	.sidebar {
		position: relative;
		width: var(--rail-width);
		flex: none;
		z-index: 20;
	}
	.panel {
		position: absolute;
		inset: 0 auto 0 0;
		width: var(--rail-width);
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-bottom: 10px;
		overflow: hidden;
		background: var(--surface-0);
		border-right: 1px solid transparent;
		transition:
			width var(--sidebar-ms) ease,
			box-shadow var(--sidebar-ms) ease,
			border-color var(--sidebar-ms) ease;
	}
	/* Keyboard focus opens it too, but a click's leftover focus doesn't keep it open. */
	.panel:hover,
	.panel:has(:focus-visible) {
		width: var(--sidebar-open-width);
		border-right-color: var(--line-soft);
		box-shadow: var(--shadow-floating);
	}
	.label {
		white-space: nowrap;
		opacity: 0;
		transition: opacity var(--sidebar-ms) ease;
	}
	.panel:hover .label,
	.panel:has(:focus-visible) .label {
		opacity: 1;
	}
	.brand {
		height: 52px;
		flex: none;
		display: flex;
		align-items: center;
		gap: 12px;
		padding-left: 18px;
	}
	.name {
		font-weight: 600;
	}
	/* Each row keeps its icon where the closed strip shows it. */
	button {
		height: 34px;
		flex: none;
		margin: 0 8px;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 0 0 0 11px;
		border: 0;
		border-radius: var(--radius-floating);
		background: none;
		color: var(--text-quiet);
		text-align: left;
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
	.rule {
		height: 1px;
		flex: none;
		margin: 10px 16px;
		background: var(--line-strong);
	}
	.bottom {
		margin-top: auto;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	@media (prefers-reduced-motion: reduce) {
		.panel,
		.label {
			transition: none;
		}
	}
</style>
