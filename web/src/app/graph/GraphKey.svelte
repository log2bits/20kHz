<script lang="ts" module>
	import { CONTROL, ICON_GAP, PILL_INSET } from '../ui/geometry';

	// The key is a compact floating panel built like a column of pills (docs/ui-system.md):
	// rows as tall as a pill, touching, a pill inset inside the panel, so a row's corner nests
	// in the panel's. Its first row's middle is a control's middle, so it lines up with the
	// toolbar's buttons. It's drawn in SVG so a saved picture has it, so the numbers come from
	// code.
	export const KEY_ROW_HEIGHT = CONTROL - 2 * PILL_INSET;
	/** From one row's top to the next one's. */
	export const KEY_ROW_STEP = KEY_ROW_HEIGHT;
	/** A row's box reaches this far past its text on each side. */
	const ROW_PAD_X = ICON_GAP;
	/** The panel reaches this far past the rows' text: the row's padding, then the inset. */
	export const KEY_PANEL_PAD = { x: PILL_INSET + ROW_PAD_X, y: PILL_INSET };
	/** How tall that many rows stand. */
	export const keyRowsHeight = (count: number) => count * KEY_ROW_STEP;
</script>

<script lang="ts">
	// A graph's key, drawn on the plot itself so a saved picture has it: a swatch and a name per
	// line. Its panel is drawn by the graph, behind the lines' canvas and this, so it's a real
	// level 1 card with the lit edge, and a saved picture leaves it out. Names get a rim in the graph's color, so they read where a
	// line runs under them. Rows can still be clicked, and only show it under the pointer, where
	// the row's line stands out and an x to remove it shows.
	import Swatch from '../ui/Swatch.svelte';
	import { RADIUS_PILL } from '../ui/geometry';
	import { resolvedColor } from '../../lib/canvasColor';
	import { theme } from '../../lib/theme.svelte';
	import type { KeyRow } from './Graph.svelte';

	const SWATCH_HEIGHT = 8;
	const SWATCH_WIDTH = 18;
	const NAME_X = SWATCH_WIDTH + ICON_GAP;
	const NOTE_GAP = 6;
	/** The body text size, --size-body. */
	const FONT_SIZE = 13.5;
	const RIM_WIDTH = 3;
	/** Off rows stay listed, this faint, so they can be turned back on. */
	const OFF_OPACITY = 0.35;
	/** Room after the longest name for the remove x. */
	const REMOVE_SPACE = 20;
	const REMOVE_SIZE = 7;

	let {
		rows,
		openId = null,
		litId = null,
		/** Rows from the bottom up, for a key in a bottom corner, so rows added later go on top. */
		fromBottom = false,
		width = $bindable(0),
		onSwatch,
		onName,
		onPointerOver,
		onHover,
		onRemove,
	}: {
		rows: KeyRow[];
		openId?: string | null;
		/** The row of the line under the pointer on the graph, shaded like it's hovered. */
		litId?: string | null;
		fromBottom?: boolean;
		width?: number;
		onSwatch?: (id: string) => void;
		onName?: (id: string, row: Element) => void;
		onPointerOver?: () => void;
		/** The row under the pointer, or null once it leaves. */
		onHover?: (id: string | null) => void;
		/** Shows an x on rows that aren't passing, which removes the row's curve. */
		onRemove?: (id: string) => void;
	} = $props();

	const textWidth = $derived(width - (onRemove ? REMOVE_SPACE : 0));

	/** A saved picture can't look up CSS variables, so swatch colors are looked up here. */
	const colorOf = $derived.by(() => {
		void theme.current;
		const style = getComputedStyle(document.documentElement);
		return (color: string) => resolvedColor(color, style);
	});

	let texts = $state<SVGTextElement[]>([]);
	$effect(() => {
		void rows.map((row) => row.name + (row.note ?? ''));
		const longest = Math.max(0, ...texts.filter(Boolean).map((text) => text.getBBox().width));
		width = Math.ceil(NAME_X + longest + (onRemove ? REMOVE_SPACE : 0));
	});

	function activate(event: MouseEvent | KeyboardEvent, row: KeyRow) {
		if (event.target instanceof Element && event.target.closest('[data-part="remove"]')) {
			onRemove?.(row.id);
			onHover?.(null);
			return;
		}
		const onSwatchPart = event.target instanceof Element && event.target.closest('[data-part="swatch"]');
		if (onSwatchPart && onSwatch) onSwatch(row.id);
		else onName?.(row.id, event.currentTarget as Element);
	}

	function key(event: KeyboardEvent, row: KeyRow) {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		activate(event, row);
	}
</script>

<g class="key" data-stack={KEY_ROW_STEP} data-stack-from={fromBottom ? 'bottom' : 'top'} font-size={FONT_SIZE}>
	{#each rows as row, index (row.id)}
		<g
			class="key-row"
			class:open={row.id === openId}
			class:lit={row.id === litId}
			data-key-row={row.id}
			data-stack-row
			data-leave-out={row.off ? '' : undefined}
			transform="translate(0,{index * KEY_ROW_STEP})"
			opacity={row.off ? OFF_OPACITY : 1}
			role="button"
			tabindex="0"
			aria-label={row.title ?? row.name}
			data-tooltip={row.title}
			onclick={(event) => activate(event, row)}
			onkeydown={(event) => key(event, row)}
			onpointerdown={(event) => event.stopPropagation()}
			onpointermove={(event) => {
				event.stopPropagation();
				onPointerOver?.();
			}}
			onpointerenter={() => onHover?.(row.id)}
			onpointerleave={() => onHover?.(null)}
		>
			<rect class="shade" data-leave-out x={-ROW_PAD_X} width={width + 2 * ROW_PAD_X} height={KEY_ROW_HEIGHT} rx={RADIUS_PILL} fill-opacity="0" />
			<g data-part="swatch" transform="translate(0,{(KEY_ROW_HEIGHT - SWATCH_HEIGHT) / 2})">
				<Swatch color={colorOf(row.color)} dashed={row.dashed} thick={row.thick} band={row.band} opacity={row.swatchOpacity ?? 1} />
				<rect x={-ROW_PAD_X} y={-(KEY_ROW_HEIGHT - SWATCH_HEIGHT) / 2} width={NAME_X + ROW_PAD_X} height={KEY_ROW_HEIGHT} fill="transparent" data-leave-out />
			</g>
			<text
				bind:this={texts[index]}
				x={NAME_X}
				y={KEY_ROW_HEIGHT / 2}
				dy="0.35em"
				paint-order="stroke"
				stroke-width={RIM_WIDTH}
				stroke-linejoin="round"
				style:fill="var(--text-main)"
				style:stroke="var(--surface-1)"
			>
				{row.name}{#if row.note}<tspan dx={NOTE_GAP} style:fill="var(--text-quiet)">{row.note}</tspan>{/if}
			</text>
			{#if onRemove && !row.passing}
				<g class="remove" data-part="remove" data-leave-out data-tooltip="Remove {row.name}" transform="translate({textWidth + REMOVE_SPACE / 2},{KEY_ROW_HEIGHT / 2})">
					<rect x={-REMOVE_SPACE / 2} y={-KEY_ROW_HEIGHT / 2} width={REMOVE_SPACE} height={KEY_ROW_HEIGHT} fill="transparent" stroke="none" />
					<path d="M{-REMOVE_SIZE / 2},{-REMOVE_SIZE / 2}L{REMOVE_SIZE / 2},{REMOVE_SIZE / 2}M{REMOVE_SIZE / 2},{-REMOVE_SIZE / 2}L{-REMOVE_SIZE / 2},{REMOVE_SIZE / 2}" stroke-width="1.5" stroke-linecap="round" />
				</g>
			{/if}
		</g>
	{/each}
</g>

<style>
	.key-row {
		cursor: pointer;
		outline: none;
	}
	.shade {
		fill: var(--surface-hover);
	}
	.open .shade {
		fill: var(--surface-picked);
	}
	.remove {
		opacity: 0;
		stroke: var(--text-quiet);
	}
	.key-row:hover .remove,
	.key-row:focus-visible .remove {
		opacity: 1;
	}
	.remove:hover {
		stroke: var(--text-main);
	}
	.key-row:hover .shade,
	.lit .shade,
	.key-row:focus-visible .shade,
	.open .shade {
		fill-opacity: 1;
	}
</style>
