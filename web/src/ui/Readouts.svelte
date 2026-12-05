<script lang="ts" module>
	export interface Readout {
		/** Fixed text, drawn in small caps. */
		label: string;
		value: string;
		title?: string;
	}
</script>

<script lang="ts">
	// Numbers to read, not change: a label on the left and its value on the right, one per line.
	let { readouts }: { readouts: Readout[] } = $props();
</script>

<dl class="readouts">
	{#each readouts as readout (readout.label)}
		<div class="readout" title={readout.title}>
			<dt class="caps">{readout.label}</dt>
			<dd>{readout.value}</dd>
		</div>
	{/each}
</dl>

<style>
	.readouts {
		margin: 0;
		display: flex;
		flex-direction: column;
	}
	/* Text lines up with the text inside boxes, one padding in. */
	.readout {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-inline);
		padding: 0 var(--pad);
		line-height: var(--text-line);
	}
	dt {
		color: var(--faint);
	}
	dd {
		margin: 0;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
</style>
