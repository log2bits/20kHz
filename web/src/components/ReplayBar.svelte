<script lang="ts">
	import { STAGE_LABELS, type Studio } from '../lib/studio.svelte';
	import type { Stage } from '../lib/types';

	let { studio }: { studio: Studio } = $props();

	const STAGE_COLORS: Record<Stage, string> = {
		pursuit: '#199e70',
		fit: '#c98500',
		refine: '#d55181',
		polish: '#9085e9',
		done: '#3987e5',
	};

	const frames = $derived(studio.frames);
	const replaying = $derived(studio.status === 'replaying');
	const index = $derived(replaying || studio.status === 'scrubbing' ? studio.replayIndex : frames.length - 1);
	const frame = $derived(frames[index]);
	/** Each run of one stage, as a share of the bar. */
	const segments = $derived.by(() => {
		const runs: { stage: Stage; start: number; count: number }[] = [];
		frames.forEach((f, i) => {
			const last = runs[runs.length - 1];
			if (last && last.stage === f.stage) last.count += 1;
			else runs.push({ stage: f.stage, start: i, count: 1 });
		});
		return runs;
	});
</script>

{#if frames.length > 1 && (studio.status === 'solved' || replaying || studio.status === 'scrubbing')}
	<div class="replay">
		<button onclick={() => studio.replay()} disabled={replaying}>{replaying ? 'Replaying' : 'Replay the solve'}</button>
		<div class="track">
			<div class="segments" aria-hidden="true">
				{#each segments as segment (segment.start)}
					<span style:flex-grow={segment.count} style:background={STAGE_COLORS[segment.stage]} title={STAGE_LABELS[segment.stage]}></span>
				{/each}
			</div>
			<input
				type="range"
				min="0"
				max={frames.length - 1}
				value={index}
				oninput={(event) => studio.scrub(Number(event.currentTarget.value))}
				aria-label="Solve step"
			/>
		</div>
		{#if frame}
			<div class="label">
				<span class="dot" style:background={STAGE_COLORS[frame.stage]}></span>
				{STAGE_LABELS[frame.stage]}, step {index + 1} of {frames.length}, cost <span class="mono">{frame.cost.toFixed(5)}</span>
			</div>
		{/if}
	</div>
{/if}

<style>
	.replay {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 4px 12px;
		align-items: center;
	}
	.track {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.segments {
		display: flex;
		height: 4px;
		border-radius: 2px;
		overflow: hidden;
		margin: 0 7px;
	}
	input {
		width: 100%;
	}
	.label {
		grid-column: 1 / -1;
		font-size: 12px;
		color: var(--text-secondary);
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
	}
</style>
