<script lang="ts">
	// What a raw curve is, as three answers people can give: the kind of product, whether its DF
	// is already off, and the rig it was measured on. The DF follows from the rig, since people
	// know their rig and not its DF. Each answer shows its chance from the curve's fingerprint,
	// unless a site states the rig.
	import Segmented from './Segmented.svelte';
	import Select, { type Choice, type ChoiceGroup } from './Select.svelte';
	import Icon from './Icon.svelte';
	import Popover from './Popover.svelte';
	import DfGuide from './DfGuide.svelte';
	import { deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';
	import { NO_COMPENSATION, type CurveItem, type Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { NamedCurve } from '../../lib/types';
	import { chanceText, compensatedChance, dfChances, productChances, rigGroups, type ProductChoice } from '../../lib/fingerprint';

	const SHOWN_FROM = 0.01;
	const RIG_SEPARATOR = '|';
	const PRODUCT_LABELS: Record<ProductChoice, string> = { iem: 'In-ear', headphones: 'Headphone', other: 'Other' };
	const MODE_OF: Record<ProductChoice, DeviceMode> = { iem: 'iem', headphones: 'headphones', other: 'raw' };
	type CurveState = 'raw' | 'compensated';

	let { item, library, sources, onmove }: { item: CurveItem; library: Library; sources: Sources; onmove: (mode: DeviceMode) => void } = $props();
	const compensations = $derived(sources.compensations);

	const category = $derived(deviceMode.category);
	const product = $derived<ProductChoice>(category ?? 'other');
	const stated = $derived(item.dfStatus?.df === item.df && (item.dfStatus.kind === 'verified' || item.dfStatus.kind === 'stand_in'));
	// A database curve's kind is known, so only its rig is in question. A file could be anything.
	const kindKnown = $derived(item.catalogId !== null);
	const rows = $derived(stated ? [] : sources.fingerprint(item.source.curve.frequencies, item.source.curve.values, kindKnown ? category : null));
	const note = (chance: number | undefined) => (rows.length && chance !== undefined && chance >= SHOWN_FROM ? chanceText(chance) : undefined);

	const productChoices = $derived.by(() => {
		const chances = kindKnown ? null : productChances(rows);
		return (['iem', 'headphones', 'other'] as const).map((value) => ({ value, label: PRODUCT_LABELS[value], note: note(chances?.[value]) }));
	});
	const curveState = $derived<CurveState>(item.df === NO_COMPENSATION ? 'compensated' : 'raw');
	const curveChoices = $derived.by(() => {
		const compensated = compensatedChance(rows);
		return [
			{ value: 'raw' as const, label: 'Raw', note: note(1 - compensated) },
			{ value: 'compensated' as const, label: 'Compensated', note: note(compensated) },
		];
	});

	const nameOf = (df: string) => compensations.find((compensation) => compensation.id === df)?.name ?? df;
	const kindOf = (compensation: NamedCurve) => (compensation.curve.meta.kind === 'iem' ? 'iem' : 'headphones');
	/** Rigs grouped under the DF they take, with the chance on each group, then DFs with no rigs. */
	const rigMenu = $derived.by((): ChoiceGroup[] => {
		if (!category) return [];
		const { fields, rigs } = sources.rigBook();
		const chances = dfChances(rows, category);
		const rigName = (id: string) => rigs.find((rig) => rig.id === id)?.short ?? id;
		// A DF the fingerprint names as another can't have a chance of its own.
		const looksLikeAnother = (df: string) => fields.some((field) => field.id === df && field.guessed_as);
		const groups = rigGroups(category, fields);
		const menu = groups.map((group) => {
			const chance = looksLikeAnother(group.df) ? undefined : note(chances.get(group.df) ?? 0);
			return { group: chance ? `${nameOf(group.df)}, ${chance}` : nameOf(group.df), choices: group.rigs.map((rig) => ({ value: group.df + RIG_SEPARATOR + rig, label: rigName(rig) })) };
		});
		const grouped = new Set(groups.map((group) => group.df));
		const others: Choice[] = compensations
			.filter((compensation) => !grouped.has(compensation.id) && (kindOf(compensation) === category || compensation.id === item.df))
			.map((compensation) => ({ value: compensation.id + RIG_SEPARATOR, label: compensation.name }));
		return others.length ? [...menu, { group: 'Other DFs', choices: others }] : menu;
	});
	const rigValue = $derived.by(() => {
		const group = rigMenu.find((each) => each.choices.some((choice) => choice.value.startsWith(item.df + RIG_SEPARATOR)));
		const picked = group?.choices.find((choice) => choice.value === item.df + RIG_SEPARATOR + item.rig);
		return (picked ?? group?.choices[0])?.value ?? '';
	});

	function chooseCurve(state: CurveState) {
		if (state === 'compensated') return library.chooseDf(item.id, NO_COMPENSATION);
		const likeliest = category ? [...dfChances(rows, category)].sort((a, b) => b[1] - a[1])[0]?.[0] : undefined;
		library.chooseDf(item.id, likeliest ?? rigMenu[0]?.choices[0]?.value.split(RIG_SEPARATOR)[0] ?? NO_COMPENSATION);
	}
	function chooseRig(value: string) {
		const [df, rig] = value.split(RIG_SEPARATOR);
		library.chooseDf(item.id, df, rig || null);
	}

	let guideButton = $state<HTMLButtonElement | null>(null);
	let showGuide = $state(false);
</script>

<div class="field">
	<span class="label">Product</span>
	<Segmented value={product} choices={productChoices} label="Product" onchange={(choice: ProductChoice) => choice !== product && onmove(MODE_OF[choice])} />
</div>
{#if category}
	<div class="field">
		<span class="label">Curve</span>
		<Segmented value={curveState} choices={curveChoices} label="Curve" onchange={chooseCurve} />
	</div>
	{#if curveState === 'raw'}
		<div class="field with-info">
			<span class="label">Rig</span>
			<Select ariaLabel="Rig" value={rigValue} choices={rigMenu} onchange={chooseRig} />
			<button bind:this={guideButton} class="bare-icon" class:open={showGuide} aria-label="Which rig takes which DF" title="Which rig takes which DF" onclick={() => (showGuide = !showGuide)}><Icon name="info" size={15} /></button>
		</div>
		<p class="takes">Takes off {nameOf(item.df)}</p>
		<Popover bind:open={showGuide} anchor={guideButton} label="Which rig takes which DF" width={380}>
			<DfGuide current={item.df} />
		</Popover>
	{/if}
{/if}

<style>
	.field {
		display: grid;
		grid-template-columns: 74px minmax(0, 1fr);
		align-items: center;
		column-gap: 10px;
		min-height: 32px;
	}
	.with-info {
		grid-template-columns: 74px minmax(0, 1fr) auto;
	}
	.label {
		color: var(--text-quiet);
	}
	.takes {
		margin: 2px 0 0 84px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
</style>
