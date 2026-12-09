<script lang="ts">
	// Test signal: noise, a tone or a glide from the speakers picked, at a level picked. Noise can
	// be narrowed to one band, and anything can go through the EQ to hear what it does.
	import Section from '../ui/Section.svelte';
	import Field from '../ui/Field.svelte';
	import Select from '../ui/Select.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import Switch from '../ui/Switch.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import Icon from '../ui/Icon.svelte';
	import { SIGNALS, glideFrequencyAt, type SignalId } from '../../lib/measure/signals';
	import type { Band, Measurer } from '../../lib/measure/measurer.svelte';
	import type { Speakers } from '../../lib/measure/measurement';
	import { frequencyText } from '../../lib/numberText';
	import { SPEAKER_CHOICES } from './choices';

	let { measurer }: { measurer: Measurer } = $props();

	const LOWEST_HZ = 20;
	const HIGHEST_HZ = 20000;
	const BANDS: { value: Band; label: string }[] = [
		{ value: 'full', label: 'Full range' },
		{ value: 'octave', label: 'One octave' },
		{ value: 'third', label: 'A third of an octave' },
	];
	const LEVELS = [-40, -30, -20, -12, -6].map((db) => ({ value: String(db), label: `${db} dBFS` }));
	/** The glide's readout updates this often. */
	const GLIDE_READOUT_MS = 100;

	const isNoise = $derived(measurer.signal !== 'tone' && measurer.signal !== 'glide');
	let glideHz = $state(0);
	$effect(() => {
		if (!(measurer.signalPlaying && measurer.signal === 'glide')) return;
		const timer = setInterval(() => (glideHz = glideFrequencyAt(measurer.signalSeconds())), GLIDE_READOUT_MS);
		return () => clearInterval(timer);
	});

	/** Changing a setting while it plays starts it again with the new one. */
	function change(apply: () => void) {
		apply();
		if (measurer.signalPlaying) void measurer.playSignal();
	}
	const clampedHz = (text: string, fallback: number) => Math.min(HIGHEST_HZ, Math.max(LOWEST_HZ, Number(text) || fallback));
</script>

<Section title="Test signal">
	{#snippet actions()}
		<button class="text-button play" class:on={measurer.signalPlaying} aria-label={measurer.signalPlaying ? 'Stop the test signal' : 'Play the test signal'} onclick={() => (measurer.signalPlaying ? measurer.stopSignal() : void measurer.playSignal())}>
			<Icon name={measurer.signalPlaying ? 'pause' : 'play'} size={13} />{measurer.signalPlaying ? 'Stop' : 'Play'}
		</button>
	{/snippet}
	<Field label="Sound">
		<Select ariaLabel="Test signal" value={measurer.signal} choices={SIGNALS.map((signal) => ({ value: signal.id, label: signal.name, hint: signal.title }))} onchange={(id) => change(() => (measurer.signal = id as SignalId))} />
	</Field>
	{#if isNoise}
		<Field label="Band">
			<Select ariaLabel="Band" value={measurer.band} choices={BANDS} onchange={(band) => change(() => (measurer.band = band as Band))} />
		</Field>
		{#if measurer.band !== 'full'}
			<Field label="Around">
				<NumberInput value={measurer.bandHz} label="Band middle" unit="Hz" onchange={(text) => change(() => (measurer.bandHz = clampedHz(text, measurer.bandHz)))} />
			</Field>
		{/if}
	{:else if measurer.signal === 'tone'}
		<Field label="Frequency">
			<NumberInput value={measurer.toneHz} label="Tone frequency" unit="Hz" onchange={(text) => change(() => (measurer.toneHz = clampedHz(text, measurer.toneHz)))} />
		</Field>
	{/if}
	<Field label="Speakers">
		<Segmented label="Speakers to play" value={measurer.signalSpeakers} choices={SPEAKER_CHOICES} onchange={(speakers: Speakers) => change(() => (measurer.signalSpeakers = speakers))} />
	</Field>
	<Field label="Level" title="RMS level before your volume knob. Noise peaks well over it">
		<Select ariaLabel="Test signal level" value={String(measurer.signalLevelDb)} choices={LEVELS} onchange={(db) => change(() => (measurer.signalLevelDb = Number(db)))} />
	</Field>
	<Switch checked={measurer.throughEq} label="Through the EQ" onchange={(on) => change(() => (measurer.throughEq = on))}>Through the EQ</Switch>
	{#if measurer.signalPlaying && measurer.signal === 'glide'}<p class="note numbers">Now at {frequencyText(glideHz)}</p>{/if}
</Section>

<style>
	.play {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}
</style>
