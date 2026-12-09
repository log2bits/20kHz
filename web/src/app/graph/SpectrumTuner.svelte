<script lang="ts">
	// A temporary panel for tuning how the live spectrum looks, opened with ?tune in the address.
	// Every change shows right away. Copy puts the settings on the clipboard to settle on.
	import Select from '../ui/Select.svelte';
	import Slider from '../ui/Slider.svelte';
	import Switch from '../ui/Switch.svelte';
	import { SPECTRUM_DEFAULTS, spectrumTuning, type SpectrumSettings } from '../../lib/audio/spectrumTuning.svelte';

	type NumberKey = { [Key in keyof SpectrumSettings]: SpectrumSettings[Key] extends number ? Key : never }[keyof SpectrumSettings];
	type SwitchKey = { [Key in keyof SpectrumSettings]: SpectrumSettings[Key] extends boolean ? Key : never }[keyof SpectrumSettings];

	const FFT_SIZES = [2048, 4096, 8192, 16384, 32768];
	const COPIED_MS = 1500;

	const GROUPS: { title: string; sliders: { key: NumberKey; label: string; min: number; max: number; step: number }[]; switches: { key: SwitchKey; label: string }[] }[] = [
		{
			title: 'Reading',
			sliders: [
				{ key: 'analyserSmoothing', label: 'Analyser smoothing', min: 0, max: 0.95, step: 0.01 },
				{ key: 'averageFraction', label: 'Average at least 1/N octave', min: 3, max: 96, step: 1 },
			],
			switches: [{ key: 'devicePixels', label: 'A point per device pixel' }],
		},
		{
			title: 'Bass',
			sliders: [
				{ key: 'crossoverHz', label: 'Long FFT under, Hz (0 is off)', min: 0, max: 1000, step: 10 },
				{ key: 'crossoverOctaves', label: 'Blend width, octaves', min: 0.1, max: 3, step: 0.1 },
				{ key: 'bassAnalyserSmoothing', label: 'Long FFT analyser smoothing', min: 0, max: 0.95, step: 0.01 },
				{ key: 'timeCycles', label: 'Average over N cycles (0 is off)', min: 0, max: 40, step: 0.5 },
			],
			switches: [{ key: 'smoothBins', label: 'Smooth curve between bins' }],
		},
		{
			title: 'Smoothing',
			sliders: [{ key: 'smoothingOctaves', label: 'Gaussian width, octaves', min: 0, max: 1, step: 0.01 }],
			switches: [{ key: 'smoothPower', label: 'Smooth power, not dB' }],
		},
		{
			title: 'Motion',
			sliders: [
				{ key: 'riseHold', label: 'Rise hold', min: 0, max: 0.95, step: 0.01 },
				{ key: 'fallHold', label: 'Fall hold', min: 0, max: 0.99, step: 0.01 },
			],
			switches: [],
		},
		{
			title: 'Scale',
			sliders: [
				{ key: 'heightShare', label: 'Height share', min: 0.1, max: 1, step: 0.01 },
				{ key: 'rangeDb', label: 'Range, dB', min: 20, max: 120, step: 1 },
				{ key: 'headroomDb', label: 'Headroom, dB', min: 0, max: 20, step: 0.5 },
				{ key: 'topFallDb', label: 'Top falls, dB a frame', min: 0, max: 0.5, step: 0.01 },
				{ key: 'fixedTopDbfs', label: 'Fixed top, dBFS', min: -60, max: 0, step: 1 },
				{ key: 'tiltDbPerOctave', label: 'Tilt, dB per octave', min: -6, max: 6, step: 0.5 },
			],
			switches: [{ key: 'followPeak', label: 'Top follows the peak' }],
		},
		{
			title: 'Look',
			sliders: [
				{ key: 'lineOpacity', label: 'Line opacity', min: 0, max: 1, step: 0.01 },
				{ key: 'lineWidth', label: 'Line width', min: 0, max: 4, step: 0.25 },
				{ key: 'fillTopOpacity', label: 'Fill opacity, top', min: 0, max: 0.6, step: 0.01 },
				{ key: 'fillBottomOpacity', label: 'Fill opacity, bottom', min: 0, max: 0.6, step: 0.01 },
			],
			switches: [{ key: 'accentColor', label: 'Accent color' }],
		},
	];

	let open = $state(true);
	let copied = $state(false);

	const settings = $derived(spectrumTuning.settings);
	const changed = (key: keyof SpectrumSettings) => settings[key] !== SPECTRUM_DEFAULTS[key];
	const shown = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2));

	function set<Key extends keyof SpectrumSettings>(key: Key, value: SpectrumSettings[Key]) {
		spectrumTuning.settings[key] = value;
	}

	async function copy() {
		await navigator.clipboard.writeText(JSON.stringify(spectrumTuning.settings, null, '\t'));
		copied = true;
		setTimeout(() => (copied = false), COPIED_MS);
	}
</script>

{#if open}
	<div class="tuner" role="dialog" aria-label="Spectrum tuning">
		<div class="head">
			<span class="title">Spectrum tuning</span>
			<button class="text-button" onclick={() => spectrumTuning.reset()}>Reset</button>
			<button class="text-button" onclick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</button>
			<button class="text-button" onclick={() => (open = false)}>Close</button>
		</div>
		<label class="row">
			<span class="name" class:changed={changed('fftSize')}>FFT size</span>
			<Select ariaLabel="FFT size" value={String(settings.fftSize)} choices={FFT_SIZES.map((size) => ({ value: String(size), label: String(size) }))} onchange={(value) => set('fftSize', Number(value))} />
		</label>
		<label class="row">
			<span class="name" class:changed={changed('bassFftSize')}>Long FFT size</span>
			<Select ariaLabel="Long FFT size" value={String(settings.bassFftSize)} choices={FFT_SIZES.map((size) => ({ value: String(size), label: String(size) }))} onchange={(value) => set('bassFftSize', Number(value))} />
		</label>
		{#each GROUPS as group (group.title)}
			<div class="group">{group.title}</div>
			{#each group.sliders as slider (slider.key)}
				<div class="row">
					<span class="name" class:changed={changed(slider.key)}>{slider.label}</span>
					<span class="value numbers">{shown(settings[slider.key])}</span>
					<div class="slider"><Slider value={settings[slider.key]} min={slider.min} max={slider.max} step={slider.step} label={slider.label} onchange={(value) => set(slider.key, value)} /></div>
				</div>
			{/each}
			{#each group.switches as toggle (toggle.key)}
				<Switch checked={settings[toggle.key]} label={toggle.label} onchange={(on) => set(toggle.key, on)}>
					<span class="name" class:changed={changed(toggle.key)}>{toggle.label}</span>
				</Switch>
			{/each}
		{/each}
	</div>
{/if}

<style>
	.tuner {
		position: fixed;
		right: 12px;
		bottom: 12px;
		z-index: 40;
		width: 300px;
		max-height: calc(100vh - 24px);
		overflow-y: auto;
		padding: 10px 12px;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		background: var(--surface-1);
		box-shadow: var(--shadow-floating);
		font-size: var(--size-small);
		user-select: none;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-bottom: 6px;
	}
	.title {
		flex: 1;
		color: var(--text-main);
		font-size: var(--size-body);
	}
	.group {
		margin: 10px 0 2px;
		color: var(--text-quiet);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		font-size: 10px;
	}
	.row {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: center;
		column-gap: 8px;
		padding: 2px 0;
	}
	.slider {
		grid-column: 1 / -1;
	}
	.name {
		color: var(--text-quiet);
	}
	.name.changed {
		color: var(--accent);
	}
	.value {
		color: var(--text-main);
	}
</style>
