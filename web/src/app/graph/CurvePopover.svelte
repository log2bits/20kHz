<script lang="ts">
	// A curve's settings, opened from the legend. The basics come first. Its DF sits below them,
	// since only people who know what a DF is will want to change it.
	import Segmented from '../ui/Segmented.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import DfMark from '../ui/DfMark.svelte';
	import { PSYCHOACOUSTIC, type Smoothing } from '../../lib/curveMath';
	import { DISPLAY_CYCLE, DISPLAY_LABELS, isLine, NO_COMPENSATION, SMOOTHING_CHOICES, type Display, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { NamedCurve } from '../../lib/types';

	type Role = 'show' | 'measurement' | 'target';
	const ROLE_CHOICES: { value: Role; label: string }[] = [
		{ value: 'show', label: 'Just show' },
		{ value: 'measurement', label: 'EQ this' },
		{ value: 'target', label: 'Target' },
	];
	const DISPLAY_CHOICES = DISPLAY_CYCLE.map((display) => ({ value: display, label: DISPLAY_LABELS[display] }));

	let { item, library, compensations }: { item: LibraryItem; library: Library; compensations: NamedCurve[] } = $props();

	const role = $derived<Role>(library.eq.measurementId === item.id ? 'measurement' : library.eq.targetId === item.id ? 'target' : 'show');
	const isFlat = $derived(library.flatId === item.id);

	function smoothingLabel(smoothing: Smoothing): string {
		if (smoothing === PSYCHOACOUSTIC) return 'Psychoacoustic';
		return smoothing === 0 ? 'None' : `1/${smoothing} octave`;
	}

	function setRole(next: Role) {
		const clearIfMine = (id: string | null) => (id === item.id ? null : id);
		const measurementId = next === 'measurement' ? item.id : clearIfMine(library.eq.measurementId);
		const targetId = next === 'target' ? item.id : clearIfMine(library.eq.targetId);
		library.setEq({ measurementId, targetId });
	}

	function setSmoothing(text: string) {
		library.change(item.id, { smoothing: text === PSYCHOACOUSTIC ? PSYCHOACOUSTIC : Number(text) });
	}
</script>

<div class="title">
	<Swatch color={library.colorOf(item)} dashed={role === 'target'} band={item.kind === 'bounds'} />
	<span class="name">{item.name}</span>
</div>

<div class="field">
	<span class="label">Line</span>
	<Segmented value={item.display} choices={DISPLAY_CHOICES} label="Line" onchange={(display: Display) => library.change(item.id, { display })} />
</div>
<div class="field">
	<span class="label">Smoothing</span>
	<select value={String(item.smoothing)} onchange={(event) => setSmoothing(event.currentTarget.value)}>
		{#each SMOOTHING_CHOICES as smoothing (smoothing)}
			<option value={String(smoothing)}>{smoothingLabel(smoothing)}</option>
		{/each}
	</select>
</div>
{#if isLine(item)}
	<div class="field">
		<span class="label">Use as</span>
		<Segmented value={role} choices={ROLE_CHOICES} label="Use as" onchange={setRole} />
	</div>
{/if}
<label class="field check">
	<span class="label">Flat</span>
	<span><input type="checkbox" checked={isFlat} onchange={() => library.toggleFlat(item.id)} /> Draw the others against this one</span>
</label>

{#if item.kind === 'curve'}
	<div class="advanced">
		<div class="field">
			<span class="label">DF</span>
			<select value={item.df} onchange={(event) => library.chooseDf(item.id, event.currentTarget.value)}>
				<option value={NO_COMPENSATION}>None</option>
				{#each compensations as compensation (compensation.id)}
					<option value={compensation.id}>{compensation.name}</option>
				{/each}
			</select>
		</div>
		{#if item.dfStatus && item.dfStatus.df === item.df}
			<p class="status"><DfMark status={item.dfStatus} /><span>{item.dfStatus.text}</span></p>
		{/if}
	</div>
{/if}

<div class="actions">
	{#if item.link}<a href={item.link.url} target="_blank" rel="noreferrer">Open on {item.link.label}</a>{/if}
	<span class="spacer"></span>
	<button class="text-button" onclick={() => library.remove(item.id)}>Remove</button>
</div>

<style>
	.title {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 10px;
		font-weight: 600;
	}
	.name {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.field {
		display: grid;
		grid-template-columns: 74px minmax(0, 1fr);
		align-items: center;
		column-gap: 10px;
		min-height: 32px;
	}
	.label {
		color: var(--text-quiet);
	}
	.check span:last-child {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	select {
		height: 26px;
		min-width: 0;
		padding: 0 6px;
		background: var(--surface-1);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-control);
	}
	.advanced {
		margin-top: 8px;
		padding-top: 6px;
		border-top: 1px solid var(--line-strong);
	}
	.status {
		display: flex;
		gap: 8px;
		margin: 6px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: 1.4;
	}
	.actions {
		display: flex;
		align-items: center;
		margin-top: 10px;
		padding-top: 8px;
		border-top: 1px solid var(--line-strong);
	}
	.spacer {
		flex: 1;
	}
</style>
