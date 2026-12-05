<script lang="ts" module>
	export interface SegmentChoice<Value extends string> {
		value: Value;
		label: string;
		title?: string;
	}
</script>

<script lang="ts" generics="Value extends string">
	// A few choices side by side, one picked. One highlight slides to the picked one. It covers
	// the option plus the control's border all round, so its outline lies exactly on the
	// control's lines.
	import type { Snippet } from 'svelte';

	let {
		choices,
		value,
		label,
		stretch = false,
		icon,
		onchange,
	}: {
		choices: SegmentChoice<Value>[];
		value: Value | null;
		/** What the choice is about, for screen readers. */
		label: string;
		/** Fill the width, with the options sharing it. */
		stretch?: boolean;
		/** Draws an option as an icon, with its label for screen readers. */
		icon?: Snippet<[Value]>;
		onchange: (value: Value) => void;
	} = $props();

	/** Moves the highlight under the picked option, and keeps it there when the control
	 *  resizes. The first placement doesn't slide, so nothing animates on load. */
	function followPicked(picked: Value | null) {
		return (track: HTMLElement) => {
			const place = () => {
				const button = track.querySelector<HTMLElement>(`[data-choice="${CSS.escape(String(picked))}"]`);
				track.style.setProperty('--picked-left', `${button?.offsetLeft ?? 0}px`);
				track.style.setProperty('--picked-width', `${button?.offsetWidth ?? 0}px`);
				track.dataset.picked = button ? 'true' : 'false';
			};
			place();
			requestAnimationFrame(() => (track.dataset.placed = ''));
			const observer = new ResizeObserver(place);
			observer.observe(track);
			return () => observer.disconnect();
		};
	}
</script>

<div class="segmented" class:stretch role="group" aria-label={label} {@attach followPicked(value)}>
	{#each choices as choice (choice.value)}
		<button data-choice={choice.value} aria-pressed={choice.value === value} title={choice.title} aria-label={icon ? choice.label : undefined} onclick={() => onchange(choice.value)}
			>{#if icon}{@render icon(choice.value)}{:else}{choice.label}{/if}</button
		>
	{/each}
</div>

<style>
	.segmented {
		position: relative;
		display: inline-flex;
		align-self: flex-start;
		max-width: 100%;
		height: var(--row);
		border: 1px solid var(--line);
		border-radius: var(--r);
		background: var(--field);
	}
	.stretch {
		display: flex;
		align-self: stretch;
	}
	.stretch button {
		flex: 1;
		min-width: 0;
	}
	.segmented::before {
		content: '';
		position: absolute;
		top: -1px;
		bottom: -1px;
		left: calc(var(--picked-left, 0px) - 1px);
		width: calc(var(--picked-width, 0px) + 2px);
		border: 1px solid var(--selected-border-solid);
		border-radius: var(--r);
		background: var(--selected-solid);
	}
	.segmented:global([data-picked='false'])::before {
		display: none;
	}
	.segmented:global([data-placed])::before {
		transition:
			left var(--slide),
			width var(--slide);
	}
	.segmented:has(:focus-visible) {
		border-color: var(--focus-border);
	}
	button {
		position: relative;
		display: grid;
		place-items: center;
		height: 100%;
		padding: 0 10px;
		border: none;
		border-radius: 0;
		background: transparent;
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		transition: color var(--slide);
	}
	button:hover:not(:disabled) {
		background: transparent;
		color: var(--text);
	}
	button[aria-pressed='true'] {
		color: var(--accent);
	}
</style>
