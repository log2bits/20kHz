<script lang="ts">
	// The Digitize screen: turns a screenshot of a graph into a curve. Down the left, the picture,
	// its axes, the line and the result, in the order they're done. The picture fills the right.
	// Dropping or pasting a picture anywhere on the screen loads it.
	import ModeSwitch from '../library/ModeSwitch.svelte';
	import PlayerDock from '../shell/PlayerDock.svelte';
	import Section from '../ui/Section.svelte';
	import Field from '../ui/Field.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import DigitizeCanvas from './DigitizeCanvas.svelte';
	import { TOLERANCES, type Tolerance } from '../../lib/digitize/trace';
	import type { Digitizer, Tool } from '../../lib/digitize/digitizer.svelte';
	import type { Player } from '../../lib/audio/player.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';
	import { frequencyText } from '../../lib/numberText';

	let { digitizer, player, sources, workspaces, onadded }: { digitizer: Digitizer; player: Player; sources: Sources; workspaces: Workspaces; onadded: () => void } = $props();

	const TOLERANCE_CHOICES = (Object.keys(TOLERANCES) as Tolerance[]).map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }));
	const TOOLS: { value: Tool; label: string; hint: string }[] = [
		{ value: 'pick', label: 'Pick', hint: 'Click the line to pick its color' },
		{ value: 'draw', label: 'Draw', hint: 'Drag over a gap or a wrong part to draw the line in' },
		{ value: 'erase', label: 'Erase', hint: 'Drag over a part that traced something else, like a legend' },
	];
	/** The gap note lists this many before "and N more". */
	const GAPS_LISTED = 2;

	let fileInput = $state<HTMLInputElement | null>(null);
	let dragOver = $state(false);

	function loadFirstPicture(files: FileList | null | undefined) {
		const file = [...(files ?? [])].find((each) => each.type.startsWith('image/'));
		if (file) void digitizer.load(file, file.name);
	}

	$effect(() => {
		const paste = (event: ClipboardEvent) => {
			const item = [...(event.clipboardData?.items ?? [])].find((each) => each.type.startsWith('image/'));
			const file = item?.getAsFile();
			if (file) void digitizer.load(file);
		};
		window.addEventListener('paste', paste);
		return () => window.removeEventListener('paste', paste);
	});

	const gapNote = $derived.by(() => {
		const { gaps, picture } = digitizer;
		if (!gaps.length || !picture || !digitizer.ready) return '';
		const text = (column: number) => frequencyText(digitizer.curve ? Math.max(1, frequencyOf(column)) : 0);
		const listed = gaps.slice(0, GAPS_LISTED).map(([from, to]) => `${text(from)} to ${text(to)}`);
		const more = gaps.length - GAPS_LISTED;
		return `${gaps.length === 1 ? 'One gap' : `${gaps.length} gaps`}, ${listed.join(', ')}${more > 0 ? ` and ${more} more` : ''}. Draw over it, or leave it and it's filled in straight.`;
	});
	function frequencyOf(column: number): number {
		const [first, second] = digitizer.axes.frequency;
		return first.value * (second.value / first.value) ** ((column - first.pixel) / (second.pixel - first.pixel));
	}
	const setMark = (axis: 'frequency' | 'level', index: 0 | 1) => (text: string) => {
		const value = Number(text);
		if (text.trim() && Number.isFinite(value)) digitizer.axes[axis][index].value = value;
	};

	function add() {
		const loaded = digitizer.asLoadedCurve();
		if (!loaded) return;
		sources.addRawCurve(loaded);
		onadded();
	}
	const curve = $derived(digitizer.curve);
</script>

<div
	class="digitize-workspace"
	class:drag-over={dragOver}
	role="region"
	aria-label="Digitize"
	ondragover={(event) => {
		event.preventDefault();
		dragOver = true;
	}}
	ondragleave={() => (dragOver = false)}
	ondrop={(event) => {
		event.preventDefault();
		dragOver = false;
		loadFirstPicture(event.dataTransfer?.files);
	}}
>
	<aside class="column" aria-label="Digitize steps">
		<div class="scroll">
			<ModeSwitch onswitch={(mode) => workspaces.switchTo(mode)} />
			<Section title="Picture">
				{#snippet actions()}
					<button class="text-button" onclick={() => fileInput?.click()}>{digitizer.picture ? 'Replace' : 'Open'}</button>
				{/snippet}
				{#if digitizer.picture}
					<Field label="File"><span class="file" title={digitizer.picture.name}>{digitizer.picture.name}</span></Field>
				{:else}
					<p class="note">A screenshot of a frequency response graph, like one from a review. Drop it on the right, or paste it with Ctrl+V.</p>
				{/if}
				{#if digitizer.error}<p class="note problem">{digitizer.error}</p>{/if}
			</Section>
			{#if digitizer.picture}
				<Section title="Axes" aside={digitizer.ready ? 'Set' : undefined}>
					<p class="note">Drag the blue lines onto two labeled grid lines each way, and type what they are.</p>
					<Field label="Frequency">
						<span class="pair">
							<NumberInput value={digitizer.axes.frequency[0].value} label="First frequency mark" unit="Hz" onchange={setMark('frequency', 0)} />
							<NumberInput value={digitizer.axes.frequency[1].value} label="Second frequency mark" unit="Hz" onchange={setMark('frequency', 1)} />
						</span>
					</Field>
					<Field label="Level">
						<span class="pair">
							<NumberInput value={digitizer.axes.level[0].value} label="First level mark" unit="dB" onchange={setMark('level', 0)} />
							<NumberInput value={digitizer.axes.level[1].value} label="Second level mark" unit="dB" onchange={setMark('level', 1)} />
						</span>
					</Field>
					{#if !digitizer.ready}<p class="note problem">The two marks each way need different places and values.</p>{/if}
				</Section>
				<Section title="Line">
					<p class="note">{digitizer.color ? 'Fix any part that traced wrong with Draw or Erase.' : 'Click the line on the picture to pick its color. It traces itself.'}</p>
					{#if digitizer.color}
						{@const { red, green, blue } = digitizer.color}
						<Field label="Color"><span class="color"><span class="swatch" style:background="rgb({red} {green} {blue})"></span>From the picture</span></Field>
						<Field label="Tolerance" title="How far a pixel's color can be from the line's and still count. Loosen it for a faint or blurry line, tighten it when it picks up other lines.">
							<Segmented label="Tolerance" value={digitizer.tolerance} choices={TOLERANCE_CHOICES} onchange={(tolerance: Tolerance) => (digitizer.tolerance = tolerance)} />
						</Field>
					{/if}
					<Field label="Tool">
						<Segmented label="Tool" value={digitizer.tool} choices={TOOLS} onchange={(tool: Tool) => (digitizer.tool = tool)} />
					</Field>
					{#if digitizer.hasFixes}<button class="text-button undo" onclick={() => digitizer.clearFixes()}>Undo the fixes</button>{/if}
					{#if gapNote}<p class="note warning">{gapNote}</p>{/if}
				</Section>
				<Section title="Result">
					<Field label="Name">
						<NumberInput kind="text" value={digitizer.name} label="Name" onchange={(text) => (digitizer.name = text.trim())} />
					</Field>
					<Field label="Points">
						<span class="numbers">{curve ? `${curve.frequencies.length}, ${frequencyText(curve.frequencies[0])} to ${frequencyText(curve.frequencies.at(-1)!)}` : '-'}</span>
					</Field>
					<div class="go">
						<button class="main-button" disabled={!curve} title="Adds it as a raw curve, so you pick its DF like any file" onclick={add}>Add to library</button>
					</div>
				</Section>
			{/if}
		</div>
		<PlayerDock {player} />
	</aside>
	<main class="center">
		<DigitizeCanvas {digitizer} />
	</main>
</div>

<input
	bind:this={fileInput}
	type="file"
	accept="image/*"
	hidden
	onchange={(event) => {
		loadFirstPicture(event.currentTarget.files);
		event.currentTarget.value = '';
	}}
/>

<style>
	.digitize-workspace {
		flex: 1;
		min-width: 0;
		display: flex;
	}
	.column {
		width: var(--dock-width);
		flex: none;
		display: flex;
		flex-direction: column;
		background: var(--surface-1);
	}
	.scroll {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow-y: auto;
	}
	.center {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
	}
	.drag-over .center {
		outline: 1px dashed var(--accent);
		outline-offset: -12px;
	}
	.file {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-3);
	}
	.color {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.swatch {
		width: 14px;
		height: 14px;
		border-radius: 3px;
	}
	.warning {
		color: var(--warning-text);
	}
	.undo {
		align-self: flex-start;
	}
	.go {
		display: flex;
		justify-content: flex-end;
		margin-top: var(--space-4);
	}
</style>
