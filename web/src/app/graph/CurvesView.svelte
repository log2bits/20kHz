<script lang="ts">
	// The DB workspace's graph: every curve on the graph, a search preview over them, and
	// the legend that opens each curve's settings.
	import Graph from './Graph.svelte';
	import Legend from './Legend.svelte';
	import ImageMenu from './ImageMenu.svelte';
	import CurveTable from './CurveTable.svelte';
	import { BASE_DOMAIN_DB, compareScene, curveLooks, fittedDomain, flatReference, lookFadingIn, previewCurveIndex, type Hearing, type ShownPreview } from './scene';
	import { asHeard, heardView } from '../../lib/heardView.svelte';
	import { EasedNumbers } from '../../lib/eased.svelte';
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { DeviceKind, NamedCurve } from '../../lib/types';
	import type { Preview } from '../library/preview.svelte';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { untrack } from 'svelte';

	/** The plot area's width over its height, 20 Hz to 20 kHz against the dB range. It never
	 *  changes, so curves keep the same slopes at any window size. */
	const PLOT_ASPECT_RATIO = 1740 / 927;
	const RANGE_EASE_MS = 300;
	/** A new preview's lines fade in over this long, and its solid line eases over from the last
	 *  one, so sweeping down the list doesn't flicker. */
	const FADE_IN_MS = 120;
	const SOLID_EASE_MS = 180;
	const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const EMPTY_NOUNS: Record<DeviceKind, string> = { over_ear: 'a headphone', iem: 'an in-ear' };

	let { library, sources, preview, compensations }: { library: Library; sources: Sources; preview: Preview; compensations: NamedCurve[] } = $props();

	/** Lines as most listeners hear them when that's on. Raw has no ears to hear them with. */
	const hear = $derived.by((): Hearing => {
		const kind = deviceMode.deviceKind;
		return heardView.on && kind ? (values) => asHeard(values, kind) : (values) => values;
	});

	const appear = new Tween(0, { duration: reducedMotion ? 0 : FADE_IN_MS, easing: cubicOut });
	const solid = new Tween<number[]>([], { duration: reducedMotion ? 0 : SOLID_EASE_MS, easing: cubicOut });
	let lastKey: string | null = null;
	// New lines fade in, and the solid line eases over whenever it changes: to another preview's,
	// or to a measurement picked out and back.
	$effect(() => {
		const current = preview.shown;
		const key = current?.target.key ?? null;
		const newPreview = key !== lastKey;
		const easeFromLast = lastKey !== null;
		lastKey = key;
		if (!current) return;
		const picked = current.curves.curves.find(({ measurement }) => measurement !== null && measurement === preview.highlighted);
		const target = hear(picked?.values ?? current.curves.average);
		untrack(() => {
			if (newPreview) {
				void appear.set(0, { duration: 0 });
				void appear.set(1);
			}
			void solid.set(target, easeFromLast ? {} : { duration: 0 });
		});
	});

	const shown = $derived.by((): ShownPreview | null => {
		const current = preview.shown;
		if (!current) return null;
		return {
			name: current.target.name,
			curves: current.curves,
			solid: solid.current,
			appear: appear.current,
			highlighted: preview.highlighted,
			backdrop: preview.backdrop,
		};
	});
	// Picking a flat curve or changing a curve's settings eases the graph over rather than
	// jumping, and a new curve fades in.
	const REFERENCE = 'reference';
	const eased = new EasedNumbers();
	const looks = new EasedNumbers();
	$effect(() => {
		const reference = new Map([[REFERENCE, flatReference(library, hear)]]);
		untrack(() => eased.aim(reference));
	});
	const backdrop = $derived(preview.shown ? preview.backdrop : null);
	$effect(() => {
		const targets = curveLooks(library, backdrop);
		untrack(() => looks.aim(targets, (_, target) => lookFadingIn(target)));
	});
	const scene = $derived(compareScene(library, shown, eased.current.get(REFERENCE) ?? flatReference(library, hear), looks.current, hear));

	/** A click on a preview's line opens that product, or picks out that measurement. Anything
	 *  else lets a picked measurement go and picks a curve on the graph, or nothing. */
	function pick(id: string | null) {
		const index = previewCurveIndex(id);
		const curve = index === null ? undefined : preview.shown?.curves.curves[index];
		if (curve?.product) preview.selectProduct(curve.product);
		else if (curve?.measurement != null) preview.pickOut(curve.measurement);
		else {
			preview.letGo();
			library.selectedId = id && library.find(id) ? id : null;
		}
	}
	/** Eases to a new range rather than jumping, since a preview can grow it on every hover. */
	const domain = new Tween<[number, number]>(BASE_DOMAIN_DB, { duration: RANGE_EASE_MS, easing: cubicOut });
	$effect(() => {
		domain.target = fittedDomain(scene);
	});
	let plot = $state<HTMLDivElement | null>(null);
	const title = $derived(library.items.length === 0 ? 'Nothing on the graph yet' : library.items.length === 1 ? `Showing ${library.items[0].name}` : `Comparing ${library.items.length} curves`);
</script>

<main class="compare">
	<Graph
		{title}
		frequencies={DISPLAY_GRID}
		series={scene.series}
		bands={scene.bands}
		yDomain={domain.current}
		aspectRatio={PLOT_ASPECT_RATIO}
		regionNames="below"
		pickedId={library.selectedId}
		onPick={pick}
		bind:plotElement={plot}
	/>
	<ImageMenu {plot} filename={library.items.length === 1 ? library.items[0].name : 'EQ Studio graph'} />
	<Legend {library} {sources} {compensations} preview={shown} />
	<CurveTable {library} {sources} />
	{#if library.items.length === 0 && !shown}
		<p class="empty">{deviceMode.deviceKind ? `Search on the left and hover ${EMPTY_NOUNS[deviceMode.deviceKind]} to see it here. The + adds it.` : 'Drop a file here, or search for a target.'}</p>
	{/if}
</main>

<style>
	.compare {
		position: relative;
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		padding: 0 12px 0 0;
		overflow: hidden;
	}
	.empty {
		position: absolute;
		left: 50%;
		top: 45%;
		transform: translateX(-50%);
		margin: 0;
		color: var(--text-quiet);
	}
</style>
