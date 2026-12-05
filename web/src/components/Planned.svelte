<script lang="ts">
	/** A feature from the spec that isn't built yet, so the layout has its place. */
	let { title, detail, when }: { title: string; detail: string; when: string } = $props();
</script>

<div class="planned">
	<div class="head">
		<span class="title">{title}</span>
		<span class="tag">{when}</span>
	</div>
	<p>{detail}</p>
</div>

<style>
	.planned {
		border: 1px dashed var(--border);
		border-radius: var(--radius);
		padding: 8px 10px;
		color: var(--muted);
	}
	.head {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		align-items: baseline;
	}
	.title {
		color: var(--text-secondary);
		font-size: var(--text-body);
	}
	.tag {
		font-size: var(--text-small);
		white-space: nowrap;
	}
	p {
		margin: 2px 0 0;
		font-size: var(--text-detail);
	}
</style>
