<script lang="ts">
	// The shared controls side by side in dark and light, with the type scale and the tokens.
	import Section from '../app/ui/Section.svelte';
	import Switch from '../app/ui/Switch.svelte';
	import Segmented from '../app/ui/Segmented.svelte';
	import Select from '../app/ui/Select.svelte';
	import NumberInput from '../app/ui/NumberInput.svelte';
	import Slider from '../app/ui/Slider.svelte';
	import Menu from '../app/ui/Menu.svelte';
	import Field from '../app/ui/Field.svelte';
	import Icon from '../app/ui/Icon.svelte';
	import { ICONS, type IconName } from '../app/ui/icons';

	const THEMES = ['dark', 'light'] as const;
	const SIZES = ['caption', 'small', 'body', 'heading'];
	const SURFACES = ['surface-0', 'surface-1', 'surface-2', 'surface-hover', 'surface-picked', 'field', 'accent', 'accent-soft'];

	let on = $state(true);
	let segment = $state<'a' | 'b' | 'c'>('a');
	let choice = $state('one');
	let level = $state(-12);
	let number = $state('1000');
</script>

<div class="gallery">
	{#each THEMES as theme (theme)}
		<div class="column" data-theme={theme}>
			<h1 class="section-title">{theme === 'dark' ? 'Dark' : 'Light'}</h1>
			<Section title="Text">
				{#each SIZES as size (size)}<p style:font-size="var(--size-{size})">{size}: The quick brown fox, 1.25 kHz, +3.0 dB</p>{/each}
				<p class="numbers">Geist Mono 0123456789 -6.2 dB</p>
				<p class="note">A note says more in a quieter voice.</p>
				<p class="note problem">A problem says what went wrong.</p>
				<p class="overline">Overline</p>
				<p class="column-heading">Column heading</p>
			</Section>
			<Section title="Buttons" aside="aside">
				{#snippet actions()}<Menu label="More" items={[{ label: 'Duplicate', run: () => {} }, { label: 'Delete', run: () => {} }]} />{/snippet}
				<div class="row">
					<button class="main-button">Main</button>
					<button class="text-button">Text</button>
					<button class="text-button" disabled>Disabled</button>
					<button class="bare-icon" aria-label="Pin"><Icon name="pin" size={14} /></button>
				</div>
			</Section>
			<Section title="Controls">
				<Field label="Switch"><Switch checked={on} label="Switch" onchange={(next) => (on = next)} /></Field>
				<Field label="Segmented"><Segmented value={segment} label="Segmented" choices={[{ value: 'a', label: 'One' }, { value: 'b', label: 'Two' }, { value: 'c', label: 'Three' }]} onchange={(next) => (segment = next)} /></Field>
				<Field label="Select"><Select value={choice} ariaLabel="Select" choices={[{ value: 'one', label: 'One' }, { group: 'More', choices: [{ value: 'two', label: 'Two' }] }]} onchange={(next) => (choice = next)} /></Field>
				<Field label="Number"><NumberInput value={number} label="Number" unit="Hz" onchange={(next) => (number = next)} /></Field>
				<Field label="Slider"><Slider value={level} min={-48} max={0} label="Slider" onchange={(next) => (level = next)} /></Field>
				<Switch checked={!on} label="Row switch" onchange={(next) => (on = !next)}>A switch with its words</Switch>
			</Section>
			<Section title="Colors">
				<div class="swatches">
					{#each SURFACES as surface (surface)}<span class="swatch" style:background="var(--{surface})" title={surface}></span>{/each}
				</div>
			</Section>
			<Section title="Icons">
				<div class="icons">
					{#each Object.keys(ICONS) as name (name)}<span title={name}><Icon name={name as IconName} size={16} /></span>{/each}
				</div>
			</Section>
		</div>
	{/each}
</div>

<style>
	:global(html),
	:global(body) {
		overflow: auto;
	}
	.gallery {
		display: grid;
		grid-template-columns: 1fr 1fr;
		min-height: 100vh;
	}
	.column {
		background: var(--surface-1);
		color: var(--text-main);
	}
	h1 {
		margin: 0;
		padding: var(--space-6);
	}
	p {
		margin: 0 0 var(--space-3);
	}
	.row {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.swatches,
	.icons {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		color: var(--text-main);
	}
	.swatch {
		width: 28px;
		height: 28px;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-control);
	}
</style>
