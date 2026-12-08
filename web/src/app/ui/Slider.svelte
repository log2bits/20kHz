<script lang="ts">
	// A horizontal slider drawn by the app: a thin track filled up to the value, and a round knob.
	let { value, min, max, step = 1, label, title, onchange }: { value: number; min: number; max: number; step?: number; label: string; title?: string; onchange: (value: number) => void } = $props();
	const filled = $derived(((value - min) / (max - min)) * 100);
</script>

<input type="range" class="slider" {min} {max} {step} {value} aria-label={label} {title} style:--filled="{filled}%" oninput={(event) => onchange(Number(event.currentTarget.value))} />

<style>
	.slider {
		appearance: none;
		width: 100%;
		height: 16px;
		margin: 0;
		background: none;
		cursor: pointer;
	}
	.slider::-webkit-slider-runnable-track {
		height: 3px;
		border-radius: 2px;
		background: linear-gradient(to right, var(--text-quiet) var(--filled), var(--surface-picked) var(--filled));
	}
	.slider::-moz-range-track {
		height: 3px;
		border-radius: 2px;
		background: linear-gradient(to right, var(--text-quiet) var(--filled), var(--surface-picked) var(--filled));
	}
	.slider::-webkit-slider-thumb {
		appearance: none;
		width: 11px;
		height: 11px;
		margin-top: -4px;
		border: 0;
		border-radius: 50%;
		background: var(--text-main);
	}
	.slider::-moz-range-thumb {
		width: 11px;
		height: 11px;
		border: 0;
		border-radius: 50%;
		background: var(--text-main);
	}
	.slider:focus-visible {
		outline: none;
	}
	.slider:focus-visible::-webkit-slider-thumb {
		box-shadow: 0 0 0 3px var(--accent-soft);
	}
</style>
