<script lang="ts">
	// One big example of every UI piece the rework uses, with its edge cases, in either theme.
	import Showcase from './Showcase.svelte';
	import { theme } from '../lib/theme.svelte';
</script>

<div class="page">
	<header class="top">
		<div>
			<h1>UI example</h1>
			<p>Every piece and its edge cases. Hover and focus are faked on a few things so they show without the mouse.</p>
		</div>
		<button onclick={() => theme.toggle()}>{theme.current === 'dark' ? 'Light' : 'Dark'} theme</button>
	</header>
	<Showcase />
</div>

<style>
	.page {
		max-width: 1200px;
		margin: 0 auto;
		padding: 24px 16px 96px;
		display: flex;
		flex-direction: column;
		gap: 24px;
	}
	.top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
	}
	.top button {
		flex: none;
		white-space: nowrap;
	}
	/* Whole pixel line heights keep everything below on the pixel grid, so borders draw crisp. */
	h1 {
		margin: 0;
		font-size: 20px;
		line-height: 28px;
	}
	p {
		margin: 4px 0 0;
		line-height: 18px;
		color: var(--muted);
	}
</style>
