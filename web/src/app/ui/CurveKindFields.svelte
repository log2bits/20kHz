<script lang="ts">
	// What a raw curve is, as three answers: the kind of product, whether its DF is already off,
	// and its DF. The fingerprint's pick for each carries its mark, with how sure on hover, and a
	// line speaks up when it's torn. The DF menu lists the rigs each DF is for, and finding a rig
	// picks its DF, since people know their rig and not its DF. No marks when a site states the rig.
	import Segmented from './Segmented.svelte';
	import Select, { type Choice } from './Select.svelte';
	import Icon from './Icon.svelte';
	import RigFinder from './RigFinder.svelte';
	import { deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';
	import { NO_COMPENSATION, type CurveItem, type Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { NamedCurve } from '../../lib/types';
	import type { BuiltinDiffuseField } from '../../lib/core';
	import type { ProductCategory } from '../../lib/database.svelte';
	import { chanceText, compensatedChance, dfChances, ownRigs, productChances, type ProductChoice } from '../../lib/fingerprint';

	/** Below this, the fingerprint's pick is a coin toss among a few, so a line says so. */
	const SURE_ENOUGH = 0.8;
	/** A DF's rigs in its menu line, before "+N". */
	const RIGS_LISTED = 2;
	const FIND_RIG = 'find-rig';
	const PRODUCT_LABELS: Record<ProductChoice, string> = { iem: 'In-ear', headphones: 'Headphone', other: 'Other' };
	const PRODUCT_WORDS: Record<ProductChoice, string> = { iem: 'an in-ear', headphones: 'a headphone', other: 'something else' };
	const MODE_OF: Record<ProductChoice, DeviceMode> = { iem: 'iem', headphones: 'headphones', other: 'raw' };
	type CurveState = 'raw' | 'compensated';

	let { item, library, sources, onmove }: { item: CurveItem; library: Library; sources: Sources; onmove: (mode: DeviceMode) => void } = $props();

	const compensations = $derived(sources.compensations);
	const category = $derived(deviceMode.category);
	const product = $derived<ProductChoice>(category ?? 'other');
	const stated = $derived(item.dfStatus?.df === item.df && (item.dfStatus.kind === 'verified' || item.dfStatus.kind === 'stand_in'));
	// A database curve's kind is known, so only its DF is in question. A file could be anything.
	const kindKnown = $derived(item.catalogId !== null);
	const rows = $derived(stated ? [] : sources.fingerprint(item.source.curve.frequencies, item.source.curve.values, kindKnown ? category : null));

	/** The likeliest choice and its chance, or null with nothing to go on. */
	function pickOf<Key>(chances: [Key, number][]): { key: Key; chance: number } | null {
		if (!rows.length) return null;
		const [key, chance] = [...chances].sort((a, b) => b[1] - a[1])[0] ?? [];
		return key === undefined ? null : { key, chance: chance! };
	}
	const hintFor = (chance: number) => `Its fingerprint picks this, ${chanceText(chance)} sure`;

	const productPick = $derived(kindKnown ? null : pickOf(Object.entries(productChances(rows)) as [ProductChoice, number][]));
	const productChoices = $derived(
		(['iem', 'headphones', 'other'] as const).map((value) => ({ value, label: PRODUCT_LABELS[value], hint: productPick?.key === value ? hintFor(productPick.chance) : undefined })),
	);
	const curveState = $derived<CurveState>(item.df === NO_COMPENSATION ? 'compensated' : 'raw');
	const curvePick = $derived(pickOf<CurveState>([['compensated', compensatedChance(rows)], ['raw', 1 - compensatedChance(rows)]]));
	const curveChoices = $derived(
		(['raw', 'compensated'] as const).map((value) => ({ value, label: value === 'raw' ? 'Raw' : 'Compensated', hint: curvePick?.key === value ? hintFor(curvePick.chance) : undefined })),
	);

	const chances = $derived(category ? dfChances(rows, category) : new Map<string, number>());
	const dfPick = $derived(pickOf([...chances]));
	const kindOf = (compensation: NamedCurve): ProductCategory => (compensation.curve.meta.kind === 'iem' ? 'iem' : 'headphones');
	/** The rigs a DF is for, as its menu line says them. */
	function rigLine(field: BuiltinDiffuseField | undefined, forKind: ProductCategory): string | undefined {
		if (!field) return undefined;
		const { rigs } = sources.rigBook();
		const ids = ownRigs(field, forKind);
		if (!ids.length) return undefined;
		const names = ids.map((id) => rigs.find((rig) => rig.id === id)?.short ?? id);
		const rest = names.length - RIGS_LISTED;
		return `For ${names.slice(0, RIGS_LISTED).join(', ')}${rest > 0 ? ` +${rest}` : ''}`;
	}
	const dfMenu = $derived.by((): Choice[] => {
		if (!category) return [];
		const { fields } = sources.rigBook();
		const own = compensations.filter((compensation) => kindOf(compensation) === category || compensation.id === item.df);
		const choices = own.map((compensation) => ({
			value: compensation.id,
			label: compensation.name,
			detail: rigLine(
				fields.find((field) => field.id === compensation.id),
				category,
			),
			hint: dfPick?.key === compensation.id ? hintFor(dfPick.chance) : undefined,
		}));
		return [...choices, { value: FIND_RIG, label: 'Find your rig...' }];
	});

	/** The first answer the fingerprint is torn on, for the line under the rows. */
	const torn = $derived.by(() => {
		if (productPick && productPick.chance < SURE_ENOUGH) {
			const [first, second] = (Object.entries(productChances(rows)) as [ProductChoice, number][]).sort((a, b) => b[1] - a[1]);
			return `Its shape could be ${PRODUCT_WORDS[first[0]]} or ${PRODUCT_WORDS[second[0]]}. Check where the file came from.`;
		}
		if (curvePick && curvePick.chance < SURE_ENOUGH) return 'Its shape could be raw or compensated. Check where the file came from.';
		if (dfPick && dfPick.chance < SURE_ENOUGH && curveState === 'raw') return "Its shape fits more than one DF. If you know the rig, find it in the DF menu.";
		return null;
	});

	function chooseCurve(state: CurveState) {
		const fallback = dfMenu[0]?.value ?? NO_COMPENSATION;
		library.chooseDf(item.id, state === 'compensated' ? NO_COMPENSATION : (dfPick?.key ?? fallback));
	}
	function chooseDf(df: string) {
		if (df === FIND_RIG) findingRig = true;
		else library.chooseDf(item.id, df);
	}

	let findingRig = $state(false);
	const nameOf = (df: string) => compensations.find((compensation) => compensation.id === df)?.name ?? df;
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
		<div class="field">
			<span class="label">DF</span>
			<Select ariaLabel="DF" value={item.df} choices={dfMenu} onchange={chooseDf} />
		</div>
		{#if findingRig}
			<RigFinder
				{category}
				{...sources.rigBook()}
				dfName={nameOf}
				onpick={(df) => {
					library.chooseDf(item.id, df);
					findingRig = false;
				}}
				oncancel={() => (findingRig = false)}
			/>
		{/if}
	{/if}
{/if}
{#if torn}<p class="torn"><Icon name="fingerprint" size={14} /><span>{torn}</span></p>{/if}

<style>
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
	.torn {
		display: flex;
		gap: 8px;
		margin: 6px 0 0;
		color: var(--warning-text);
		line-height: 1.4;
	}
</style>
