<script lang="ts" module>
	export type Workspace = 'curves' | 'eq' | 'measure' | 'digitize' | 'updates';

	/** The workspaces that show one kind of product at a time, in the frame with the kind tabs. */
	export const KIND_WORKSPACES: ReadonlySet<Workspace> = new Set(['curves', 'eq', 'measure', 'digitize']);
</script>

<script lang="ts">
	// The strip down the left edge: the workspaces, then Updates and the light or dark switch at
	// the bottom. It's icons only, and hovering it slides the labels out over the page.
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
		{ value: 'eq', label: 'EQ', icon: 'sliders' },
		{ value: 'measure', label: 'Measure', icon: 'microphone' },
		{ value: 'digitize', label: 'Digitize', icon: 'trace' },
	];
	const UPDATES: Choice = { value: 'updates', label: 'Updates', icon: 'history' };

	let { workspace = $bindable() }: { workspace: Workspace } = $props();
	const otherTheme = $derived(theme.current === 'dark' ? 'light' : 'dark');
</script>

{#snippet item(choice: Choice)}
	<button class:on={workspace === choice.value} aria-current={workspace === choice.value ? 'page' : undefined} onclick={() => (workspace = choice.value)}>
		<Icon name={choice.icon} size={16} />
		<span class="label">{choice.label}</span>
	</button>
{/snippet}

<nav class="sidebar" aria-label="Workspaces">
	<div class="strip">
		{#each FOR_A_KIND as choice (choice.value)}{@render item(choice)}{/each}
		<div class="bottom">
			{@render item(UPDATES)}
			<button aria-label="Switch to {otherTheme} mode" onclick={() => theme.toggle()}>
				<Icon name={theme.current === 'dark' ? 'sun' : 'moon'} size={16} />
				<span class="label">{otherTheme === 'light' ? 'Light mode' : 'Dark mode'}</span>
			</button>
		</div>
	</div>
</nav>

<style>
	/* Holds the strip's place, so the open strip slides over the page instead of pushing it. */
	.sidebar {
		position: relative;
		width: var(--rail-width);
		flex: none;
		z-index: 20;
	}
	/* The first row's top lines up with the panels' tops beside it. */
	.strip {
		position: absolute;
		inset: 0 auto 0 0;
		width: var(--rail-width);
		display: flex;
		flex-direction: column;
		gap: var(--gap);
		padding: var(--margin) 0;
		overflow: hidden;
		background: var(--surface-0);
		border-right: 1px solid transparent;
		transition:
			width var(--sidebar-ms) ease,
			box-shadow var(--sidebar-ms) ease,
			border-color var(--sidebar-ms) ease;
	}
	/* Keyboard focus opens it too, but a click's leftover focus doesn't keep it open. */
	.strip:hover,
	.strip:has(:focus-visible) {
		width: var(--sidebar-open-width);
		border-right-color: var(--line-soft);
		box-shadow: var(--shadow-floating);
	}
	.label {
		white-space: nowrap;
		opacity: 0;
		transition: opacity var(--sidebar-ms) ease;
	}
	.strip:hover .label,
	.strip:has(:focus-visible) .label {
		opacity: 1;
	}
	/* Each row keeps its icon where the closed strip shows it: a square control, a margin in
	   from each side of the strip. */
	button {
		height: var(--control);
		flex: none;
		margin: 0 var(--margin);
		display: flex;
		align-items: center;
		gap: var(--inset);
		padding: 0 0 0 var(--inset);
		border: 0;
		border-radius: var(--radius-control);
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
		background: var(--surface-3);
		box-shadow: var(--edge-picked);
	}
	.bottom {
		margin-top: auto;
		display: flex;
		flex-direction: column;
		gap: var(--gap);
	}
	@media (prefers-reduced-motion: reduce) {
		.strip,
		.label {
			transition: none;
		}
	}
</style>
