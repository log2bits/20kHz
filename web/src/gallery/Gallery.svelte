<script lang="ts">
	// The UI system's pieces side by side in dark and light (docs/ui-system.md): the panels,
	// rows, controls and type. Change the kit in theme.css and look here first.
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
	const SURFACES = ['surface-0', 'surface-1', 'surface-2', 'surface-3', 'surface-hover', 'accent', 'accent-soft'];

	let on = $state(true);
	let segment = $state<'a' | 'b' | 'c'>('a');
	let choice = $state('one');
	let level = $state(-12);
	let number = $state('1000');
</script>

<div class="gallery">
	{#each THEMES as theme (theme)}
		<div class="column" data-theme={theme}>
			<aside class="panel">
				<div class="title-row"><span>{theme === 'dark' ? 'Dark' : 'Light'}</span><span class="aside">level 1 panel</span></div>
				<Section title="Rows" aside="aside">
					{#snippet actions()}<Menu label="More" items={[{ label: 'Duplicate', run: () => {} }, { label: 'Delete', run: () => {} }]} />{/snippet}
					<button class="list-row picked"><span class="label">Picked, depth 0</span></button>
					<button class="list-row picked" style:--depth="1"><span class="label">Picked, depth 1</span></button>
					<p class="caption-row" style:--depth="2">Caption, depth 2</p>
					<button class="list-row" style:--depth="2"><span class="label">Row, depth 2<span class="hint">With a quiet second line</span></span></button>
					<button class="list-row hovered" style:--depth="2"><span class="label">Hovered</span><span class="end bare-icon"><Icon name="plus" size={14} /></span></button>
				</Section>
				<Section title="Buttons">
					<div class="inline">
						<button class="control primary">Primary</button>
						<button class="control">Control</button>
						<button class="control quiet">Quiet</button>
						<button class="control square" aria-label="Pin"><Icon name="pin" size={14} /></button>
						<button class="control" disabled>Off</button>
					</div>
				</Section>
				<Section title="Fields">
					<Field label="Switch"><Switch checked={on} label="Switch" onchange={(next) => (on = next)} /></Field>
					<Field label="Segmented"><Segmented value={segment} label="Segmented" choices={[{ value: 'a', label: 'One' }, { value: 'b', label: 'Two' }, { value: 'c', label: 'Three' }]} onchange={(next) => (segment = next)} /></Field>
					<Field label="Select"><Select value={choice} ariaLabel="Select" choices={[{ value: 'one', label: 'One' }, { group: 'More', choices: [{ value: 'two', label: 'Two' }] }]} onchange={(next) => (choice = next)} /></Field>
					<Field label="Number"><NumberInput value={number} label="Number" unit="Hz" onchange={(next) => (number = next)} /></Field>
					<Field label="Slider"><Slider value={level} min={-48} max={0} label="Slider" onchange={(next) => (level = next)} /></Field>
					<Field label="Reading"><span class="value numbers">-12.0 dB</span></Field>
					<Switch checked={!on} label="Row switch" onchange={(next) => (on = !next)}>A switch with its words</Switch>
				</Section>
				<Section title="Text">
					{#each SIZES as size (size)}<p class="note" style:font-size="var(--size-{size})">{size}: The quick brown fox, 1.25 kHz</p>{/each}
					<p class="note numbers">Geist Mono 0123456789 -6.2 dB</p>
					<p class="note">A note says more in a quieter voice, and wraps on a line height of its own.</p>
					<p class="note problem">A problem says what went wrong.</p>
					<p class="caption-row overline">Overline</p>
				</Section>
				<Section title="Colors">
					<div class="inline wrap">
						{#each SURFACES as surface (surface)}<span class="swatch" style:background="var(--{surface})" title={surface}></span>{/each}
					</div>
				</Section>
				<Section title="Icons">
					<div class="inline wrap icons">
						{#each Object.keys(ICONS) as name (name)}<span title={name}><Icon name={name as IconName} size={16} /></span>{/each}
					</div>
				</Section>
			</aside>
			<div class="panel floating tight">
				<div class="title-row">Floating, tight<span class="end inline"><button class="control quiet square" aria-label="Close"><Icon name="close" size={14} /></button></span></div>
				<button class="list-row picked"><span class="label">A menu's picked row</span></button>
				<button class="list-row"><span class="label">Another row</span></button>
				<div class="divider"></div>
				<button class="list-row"><span class="label">After a divider</span></button>
			</div>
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
		display: flex;
		flex-direction: column;
		gap: var(--group);
		padding: var(--margin);
		background: var(--surface-0);
		color: var(--text-main);
	}
	.wrap {
		flex-wrap: wrap;
	}
	.icons {
		padding-left: var(--inset);
	}
	.swatch {
		width: 32px;
		height: 32px;
		box-shadow: var(--edge);
		border-radius: var(--radius-control);
	}
</style>
