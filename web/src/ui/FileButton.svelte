<script lang="ts">
	// A button that opens the file picker.
	let { label, accept, multiple = false, title, onfiles }: { label: string; accept: string; multiple?: boolean; title?: string; onfiles: (files: File[]) => void } = $props();

	function picked(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		if (files.length > 0) onfiles(files);
	}
</script>

<label class="file-button caps" {title}>
	{label}
	<input type="file" {accept} {multiple} onchange={picked} />
</label>

<style>
	.file-button {
		display: inline-flex;
		align-items: center;
		align-self: flex-start;
		height: var(--row);
		padding: 0 10px;
		border: 1px solid var(--line);
		border-radius: var(--r);
		background: var(--field);
		color: var(--text);
		white-space: nowrap;
		cursor: pointer;
	}
	.file-button:hover {
		background: var(--field-hover);
	}
	.file-button:focus-within {
		border-color: var(--focus-border);
	}
	input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
	}
</style>
