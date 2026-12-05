<script lang="ts" module>
	export interface Series {
		id: string;
		label: string;
		color: string;
		values: number[];
		dashed?: boolean;
		width?: number;
		/** Under 1 for a curve that sits back, like one that goes into an average. */
		opacity?: number;
		/** Only read when the graph has `onLegendToggle`. Otherwise the graph tracks it. */
		hidden?: boolean;
	}

	/** A shaded area between two curves, like a pair of bounds. */
	export interface Band {
		id: string;
		upper: number[];
		lower: number[];
		color: string;
		hidden?: boolean;
		opacity?: number;
	}

	/** One filter's own curve. The graph draws just its top, fading out toward 0 dB. */
	export interface ThinLine {
		label: string;
		values: number[];
		highlighted?: boolean;
	}

	export interface Handle {
		slot: number;
		label: string;
		frequency: number;
		gain: number;
		locked: boolean;
	}

	export type DragPhase = 'start' | 'move' | 'end';
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { curveMonotoneX, line } from 'd3-shape';
	import { FREQUENCY_REGIONS, FREQUENCY_TICKS, COLORS, formatFrequency, frequencyScale, levelScale, nearestIndex } from '../lib/plot';

	interface Props {
		title: string;
		stats?: string;
		frequencies: number[];
		series: Series[];
		bands?: Band[];
		thinLines?: ThinLine[];
		handles?: Handle[];
		selectedSlot?: number | null;
		yDomain: [number, number];
		/** Names the frequency regions under the axis, like Sub bass and Presence. */
		showBandNames?: boolean;
		/** Who measured it, on what, shown under the graph. */
		credit?: string;
		/** The plot's height in pixels. Left out, the graph fills its container's height. */
		height?: number;
		/** Buttons at the right end of the title row. */
		actions?: Snippet;
		onHandleDrag?: (slot: number, phase: DragPhase, frequency: number, gain: number) => void;
		onHandleWheel?: (slot: number, qFactor: number) => void;
		onSelect?: (slot: number | null) => void;
		svgElement?: SVGSVGElement | null;
		/** Hands showing and hiding a series to the caller, through `Series.hidden`. */
		onLegendToggle?: (id: string) => void;
		/** The series drawn bolder, like the curve picked in the list. */
		pickedId?: string | null;
		/** Makes lines pickable: the one under the pointer stands out, and a click hands over
		 *  its id, or null for a click off every line. */
		onPick?: (id: string | null) => void;
	}

	let {
		title,
		stats = '',
		frequencies,
		series,
		bands = [],
		thinLines = [],
		handles = [],
		selectedSlot = null,
		yDomain,
		showBandNames = false,
		credit = '',
		height,
		actions,
		onHandleDrag,
		onHandleWheel,
		onSelect,
		svgElement = $bindable(null),
		onLegendToggle,
		pickedId = null,
		onPick,
	}: Props = $props();

	const uid = $props.id();
	const clipId = `plot-${uid}`;
	/** Room for a handle at the plot's edge. The axis numbers sit inside the plot. */
	const MARGIN = { top: 10, right: 10, bottom: 4, left: 10 };
	/** Axis numbers closer than this to the plot's edge are left out rather than cut off. */
	const AXIS_LABEL_CLEARANCE = 12;
	/** Rough width of one character of the axis numbers, to keep neighbors from overlapping. */
	const AXIS_CHARACTER_PX = 6;
	const AXIS_LABEL_GAP_PX = 6;
	const BAND_NAMES_ROW = 16;
	const BAND_OPACITY = 0.2;
	/** Below this many pixels a region's name is left out rather than overlap its neighbors. */
	const MIN_PX_PER_CHARACTER = 6.5;
	const HANDLE_RADIUS = 9;
	const MIN_FILL_HEIGHT = 200;
	/** A filter's top is where it's at least this share of its peak. Below that it's faded out. */
	const FILTER_TOP_SHARE = 0.3;
	/** Filters smaller than this (dB) don't get a top drawn. */
	const MIN_FILTER_TOP_DB = 0.1;
	const FILTER_TOP_FADE_STOPS = 16;
	const MIN_HOVER_BOX_WIDTH = 100;
	const HOVER_BOX_PADDING = 8;
	const WHEEL_Q_STEP = 1.08;
	/** A line this close to the pointer, in pixels, is the one under it. */
	const PICK_DISTANCE_PX = 8;
	/** How much wider a line under the pointer or picked is drawn. */
	const PICKED_EXTRA_WIDTH = 1.4;

	let width = $state(600);
	/** The plot area's height when the graph fills its container. */
	let measuredHeight = $state(0);
	const svgHeight = $derived(height ?? Math.max(measuredHeight, MIN_FILL_HEIGHT));
	let hidden = $state<Set<string>>(new Set());
	const isHidden = (s: Series) => (onLegendToggle ? (s.hidden ?? false) : hidden.has(s.id));
	let hoverIndex = $state<number | null>(null);
	/** The line under the pointer, when lines are pickable. */
	let nearId = $state<string | null>(null);
	let dragging = $state<number | null>(null);
	let hoverText = $state<SVGGElement | null>(null);
	/** The hover box fits its longest line, measured once it's drawn. */
	let hoverTextWidth = $state(0);
	$effect(() => {
		if (hoverIndex === null || !hoverText) return;
		hoverTextWidth = hoverText.getBBox().width;
	});
	const hoverBoxWidth = $derived(Math.max(MIN_HOVER_BOX_WIDTH, hoverTextWidth + 2 * HOVER_BOX_PADDING));
	/** Pointer minus handle position at the grab, so a handle grabbed off-center doesn't jump. */
	let grabOffset: [number, number] = [0, 0];

	const plotWidth = $derived(Math.max(width - MARGIN.left - MARGIN.right, 10));
	const plotHeight = $derived(svgHeight - MARGIN.top - MARGIN.bottom - (showBandNames ? BAND_NAMES_ROW : 0));
	const x = $derived(frequencyScale(plotWidth));
	const y = $derived(levelScale(yDomain, plotHeight));
	const yTicks = $derived(y.ticks(Math.max(3, Math.round(plotHeight / 45))));
	/** Frequency numbers sit right of their grid line along the bottom, the last one left of the
	 *  edge. 20 Hz is the edge itself, and any that would overlap the one before are left out. */
	const frequencyLabels = $derived.by(() => {
		const ticks = FREQUENCY_TICKS.slice(1);
		const labels: { text: string; x: number; anchor: 'start' | 'end' }[] = [];
		let freeFrom = 0;
		ticks.forEach((tick, index) => {
			const text = formatFrequency(tick);
			const width = text.length * AXIS_CHARACTER_PX;
			const last = index === ticks.length - 1;
			const left = last ? x(tick) - 4 - width : x(tick) + 3;
			if (left < freeFrom) return;
			labels.push({ text, x: last ? x(tick) - 4 : left, anchor: last ? 'end' : 'start' });
			freeFrom = left + width + AXIS_LABEL_GAP_PX;
		});
		return labels;
	});
	/** Level numbers sit just above their grid line. The top one carries the unit, and ones
	 *  that would hit the top or the frequency numbers along the bottom are left out. */
	const levelLabels = $derived.by(() => {
		const shown = yTicks.filter((tick) => y(tick) >= AXIS_LABEL_CLEARANCE && y(tick) <= plotHeight - AXIS_LABEL_CLEARANCE);
		return shown.map((tick, index) => ({ tick, y: y(tick), text: index === shown.length - 1 ? `${tick} dB` : String(tick) }));
	});
	const path = $derived(
		line<number>()
			.x((_, i) => x(frequencies[i]))
			.y((value) => y(Math.max(yDomain[0] - 50, Math.min(yDomain[1] + 50, value))))
			.curve(curveMonotoneX),
	);
	function bandPath(band: Band): string {
		const top = frequencies.map((f, i) => `${x(f)},${y(band.upper[i])}`);
		const bottom = frequencies.map((f, i) => `${x(f)},${y(band.lower[i])}`).reverse();
		return `M${top.join('L')}L${bottom.join('L')}Z`;
	}
	const visibleBands = $derived(bands.filter((band) => !band.hidden && band.upper.length === frequencies.length));
	const bandNames = $derived(
		FREQUENCY_REGIONS.map((region) => ({ ...region, left: x(region.from), right: x(region.to) }))
			.filter((region) => region.right - region.left >= region.name.length * MIN_PX_PER_CHARACTER)
			.map((region) => ({ name: region.name, center: (region.left + region.right) / 2, left: region.left })),
	);
	const visibleSeries = $derived(series.filter((s) => !isHidden(s)));
	/** A path through `values` at just the points in `indices`. */
	function partialPath(values: number[], indices: number[]): string {
		const partial = line<number>()
			.x((index) => x(frequencies[index]))
			.y((index) => y(Math.max(yDomain[0] - 50, Math.min(yDomain[1] + 50, values[index]))))
			.curve(curveMonotoneX);
		return partial(indices) ?? '';
	}

	/** The part of a filter curve near its peak, with a fade that follows its size there. */
	function filterTop(thin: ThinLine, index: number) {
		const values = thin.values;
		let peak = 0;
		values.forEach((value, i) => {
			if (Math.abs(value) > Math.abs(values[peak])) peak = i;
		});
		const peakSize = Math.abs(values[peak] ?? 0);
		if (peakSize < MIN_FILTER_TOP_DB) return null;
		const share = (i: number) => Math.abs(values[i]) / peakSize;
		let start = peak;
		let end = peak;
		while (start > 0 && share(start - 1) >= FILTER_TOP_SHARE) start--;
		while (end < values.length - 1 && share(end + 1) >= FILTER_TOP_SHARE) end++;
		if (end === start) return null;
		const indices = Array.from({ length: end - start + 1 }, (_, offset) => start + offset);
		const d = partialPath(values, indices);
		const left = x(frequencies[start]);
		const right = x(frequencies[end]);
		const stops = Array.from({ length: FILTER_TOP_FADE_STOPS + 1 }, (_, step) => {
			const i = Math.round(start + ((end - start) * step) / FILTER_TOP_FADE_STOPS);
			const opacity = Math.min(1, Math.max(0, (share(i) - FILTER_TOP_SHARE) / (1 - FILTER_TOP_SHARE)));
			return { offset: (x(frequencies[i]) - left) / Math.max(right - left, 1), opacity };
		});
		return { id: `${clipId}-top-${index}`, d, left, right, stops, highlighted: thin.highlighted ?? false };
	}
	const filterTops = $derived(thinLines.map(filterTop).filter((top) => top !== null));
	const peakLabels = $derived(
		thinLines.map((thin) => {
			let best = 0;
			thin.values.forEach((value, i) => {
				if (Math.abs(value) > Math.abs(thin.values[best])) best = i;
			});
			return { label: thin.label, x: x(frequencies[best]), y: y(thin.values[best]), up: thin.values[best] >= 0 };
		}),
	);

	function toggle(id: string) {
		if (onLegendToggle) {
			onLegendToggle(id);
			return;
		}
		const next = new Set(hidden);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		hidden = next;
	}

	function pointerPosition(event: PointerEvent | WheelEvent, element: Element): [number, number] {
		const box = element.getBoundingClientRect();
		return [event.clientX - box.left - MARGIN.left, event.clientY - box.top - MARGIN.top];
	}

	function hover(event: PointerEvent) {
		if (frequencies.length === 0) return;
		const [px, py] = pointerPosition(event, event.currentTarget as Element);
		hoverIndex = px < 0 || px > plotWidth ? null : nearestIndex(frequencies, x.invert(px));
		nearId = onPick && hoverIndex !== null && dragging === null ? nearestSeries(hoverIndex, py) : null;
	}

	/** The visible line closest to `py` at this point, if one is close enough. */
	function nearestSeries(index: number, py: number): string | null {
		let nearest: string | null = null;
		let nearestDistance = PICK_DISTANCE_PX;
		for (const s of visibleSeries) {
			const value = s.values[index];
			if (s.values.length !== frequencies.length || !Number.isFinite(value)) continue;
			const distance = Math.abs(y(value) - py);
			if (distance < nearestDistance) {
				nearest = s.id;
				nearestDistance = distance;
			}
		}
		return nearest;
	}

	function pointerDown() {
		onSelect?.(null);
		onPick?.(nearId);
	}

	function startDrag(event: PointerEvent, handle: Handle) {
		event.stopPropagation();
		event.preventDefault();
		(event.currentTarget as Element).setPointerCapture(event.pointerId);
		const [px, py] = pointerPosition(event, (event.currentTarget as SVGGraphicsElement).ownerSVGElement!);
		grabOffset = [px - x(handle.frequency), py - y(handle.gain)];
		dragging = handle.slot;
		onSelect?.(handle.slot);
		onHandleDrag?.(handle.slot, 'start', handle.frequency, handle.gain);
	}

	function moveDrag(event: PointerEvent) {
		if (dragging === null) return;
		const [frequency, gain] = draggedTo(event);
		onHandleDrag?.(dragging, 'move', frequency, gain);
	}

	/** Where the held handle goes for this pointer position, kept inside the plot. */
	function draggedTo(event: PointerEvent): [number, number] {
		const [px, py] = pointerPosition(event, (event.currentTarget as SVGGraphicsElement).ownerSVGElement!);
		const clampedY = Math.max(0, Math.min(plotHeight, py - grabOffset[1]));
		return [x.invert(px - grabOffset[0]), y.invert(clampedY)];
	}

	function endDrag(event: PointerEvent) {
		if (dragging === null) return;
		const slot = dragging;
		dragging = null;
		const [frequency, gain] = draggedTo(event);
		onHandleDrag?.(slot, 'end', frequency, gain);
	}

	function wheel(event: WheelEvent, handle: Handle) {
		if (!onHandleWheel) return;
		event.preventDefault();
		// Mid-drag the pointer can pass over another handle. The wheel belongs to the held one.
		onHandleWheel(dragging ?? handle.slot, event.deltaY < 0 ? WHEEL_Q_STEP : 1 / WHEEL_Q_STEP);
	}

	function readout(value: number): string {
		return `${value >= 0 ? '+' : ''}${value.toFixed(1)}`;
	}
</script>

<figure class="graph" class:fill={height === undefined} bind:clientWidth={width}>
	<figcaption class="caption-row">
		<div class="title">
			<h3>{title}</h3>
			{#if stats}<div class="stats">{stats}</div>{/if}
		</div>
		{#if actions}<div class="actions">{@render actions()}</div>{/if}
	</figcaption>
	<div class="plot" bind:clientHeight={measuredHeight}>
	<svg
		bind:this={svgElement}
		{width}
		height={svgHeight}
		role="img"
		aria-label={title}
		class:over-line={nearId !== null}
		onpointermove={hover}
		onpointerleave={() => {
			hoverIndex = null;
			nearId = null;
		}}
		onpointerdown={pointerDown}
		font-family="'Fira Sans', system-ui, sans-serif"
	>
		<rect {width} height={svgHeight} style:fill="var(--background)" />
		<defs>
			<clipPath id={clipId}><rect x="0" y="0" width={plotWidth} height={plotHeight} /></clipPath>
		</defs>
		<g transform="translate({MARGIN.left},{MARGIN.top})">
			{#each yTicks as tick (tick)}
				<line x1="0" x2={plotWidth} y1={y(tick)} y2={y(tick)} style:stroke="var(--grid)" />
			{/each}
			{#each FREQUENCY_TICKS as tick (tick)}
				<line x1={x(tick)} x2={x(tick)} y1="0" y2={plotHeight} style:stroke="var(--grid)" />
			{/each}
			<rect width={plotWidth} height={plotHeight} fill="none" style:stroke="var(--grid)" />
			<g class="axis-labels" font-size="10.5" pointer-events="none">
				{#each levelLabels as label (label.tick)}
					<text x="4" y={label.y - 3} style:fill="var(--muted)">{label.text}</text>
				{/each}
				{#each frequencyLabels as label (label.text)}
					<text x={label.x} y={plotHeight - 4} text-anchor={label.anchor} style:fill="var(--muted)">{label.text}</text>
				{/each}
			</g>
			{#if showBandNames}
				{#each bandNames as region (region.name)}
					<line x1={region.left} x2={region.left} y1={plotHeight + 3} y2={plotHeight + 15} style:stroke="var(--border)" />
					<text x={region.center} y={plotHeight + 13} text-anchor="middle" style:fill="var(--faint)" font-size="10">{region.name}</text>
				{/each}
			{/if}
			<g clip-path="url(#{clipId})">
			{#each visibleBands as band (band.id)}
				<path d={bandPath(band)} style:fill={band.color} fill-opacity={BAND_OPACITY * (band.opacity ?? 1)} />
			{/each}
			{#each filterTops as top (top.id)}
				{@const color = top.highlighted ? 'var(--text)' : 'var(--text-secondary)'}
				<linearGradient id={top.id} gradientUnits="userSpaceOnUse" x1={top.left} x2={top.right} y1="0" y2="0">
					{#each top.stops as stop, i (i)}
						<stop offset={stop.offset} style:stop-color={color} stop-opacity={stop.opacity} />
					{/each}
				</linearGradient>
				<path d={top.d} fill="none" stroke="url(#{top.id})" stroke-width={top.highlighted ? 1.8 : 1.3} stroke-linecap="round" />
			{/each}
			{#each peakLabels as peak, i (i)}
				{#if handles.length === 0}
					<text x={peak.x} y={peak.y + (peak.up ? -5 : 13)} text-anchor="middle" style:fill="var(--text-secondary)" font-size="11" font-weight="700">
						{peak.label}
					</text>
				{/if}
			{/each}
			{#each visibleSeries as s (s.id)}
				{#if s.values.length === frequencies.length}
					{@const standsOut = s.id === nearId || s.id === pickedId}
					<path
						d={path(s.values)}
						fill="none"
						style:stroke={s.color}
						stroke-opacity={standsOut ? 1 : (s.opacity ?? 1)}
						stroke-width={(s.width ?? 1.8) + (standsOut ? PICKED_EXTRA_WIDTH : 0)}
						stroke-dasharray={s.dashed ? '6 4' : undefined}
						stroke-linejoin="round"
					/>
				{/if}
			{/each}
			</g>
			{#each handles as handle (handle.slot)}
				{@const hx = x(handle.frequency)}
				{@const hy = y(Math.max(yDomain[0], Math.min(yDomain[1], handle.gain)))}
				<g
					class="handle"
					class:selected={selectedSlot === handle.slot}
					transform="translate({hx},{hy})"
					role="slider"
					tabindex="-1"
					aria-label="Filter {handle.label}"
					aria-valuenow={handle.gain}
					onpointerdown={(event) => startDrag(event, handle)}
					onpointermove={moveDrag}
					onpointerup={endDrag}
					onpointercancel={endDrag}
					onwheel={(event) => wheel(event, handle)}
				>
					<circle r={HANDLE_RADIUS + 8} fill="transparent" />
					<circle
						r={HANDLE_RADIUS}
						style:fill={handle.locked ? COLORS.locked : 'var(--grid)'}
						style:stroke={selectedSlot === handle.slot ? 'var(--text)' : 'var(--text-secondary)'}
						stroke-width="1.5"
					/>
					<text dy="0.35em" text-anchor="middle" style:fill={handle.locked ? 'var(--background)' : 'var(--text)'} font-size="10" font-weight="700">
						{handle.label}
					</text>
				</g>
			{/each}
			{#if hoverIndex !== null && dragging === null && frequencies.length > 0}
				{@const hx = x(frequencies[hoverIndex])}
				{@const flip = hx > plotWidth - hoverBoxWidth - 8}
				<line x1={hx} x2={hx} y1="0" y2={plotHeight} style:stroke="var(--muted)" stroke-width="1" pointer-events="none" />
				<g transform="translate({flip ? hx - 8 - hoverBoxWidth : hx + 8},4)" pointer-events="none">
					<rect width={hoverBoxWidth} height={18 + 15 * visibleSeries.length} rx="4" style:fill="var(--panel)" style:stroke="var(--border)" />
					<g bind:this={hoverText}>
						<text x={HOVER_BOX_PADDING} y="14" style:fill="var(--text)" font-size="11" font-weight="700">
							{frequencies[hoverIndex] >= 1000
								? `${(frequencies[hoverIndex] / 1000).toFixed(2)} kHz`
								: `${frequencies[hoverIndex].toFixed(0)} Hz`}
						</text>
						{#each visibleSeries as s, row (s.id)}
							<text x={HOVER_BOX_PADDING} y={29 + 15 * row} style:fill={s.color} font-size="11">
								{s.label}: {readout(s.values[hoverIndex] ?? NaN)}
							</text>
						{/each}
					</g>
				</g>
			{/if}
		</g>
	</svg>
	</div>
	{#if credit}<div class="credit">{credit}</div>{/if}
	{#if series.length > 1}
		<div class="legend">
			{#each series as s (s.id)}
				<button class="key" class:off={isHidden(s)} onclick={() => toggle(s.id)} aria-pressed={!isHidden(s)}>
					<span class="swatch" style:background={s.color} class:dashed={s.dashed}></span>{s.label}
				</button>
			{/each}
		</div>
	{/if}
</figure>

<style>
	.graph {
		margin: 0;
		min-width: 0;
	}
	/* Fills its container. The plot takes whatever height the title, credit and legend leave. */
	.graph.fill {
		height: 100%;
		display: flex;
		flex-direction: column;
	}
	.graph.fill .plot {
		flex: 1 1 0;
		min-height: 0;
		position: relative;
	}
	.graph.fill svg {
		position: absolute;
		inset: 0;
	}
	.caption-row {
		display: flex;
		align-items: flex-start;
		gap: 12px;
		margin-bottom: 4px;
	}
	.title {
		flex: 1;
		min-width: 0;
	}
	.actions {
		flex: none;
		display: flex;
		gap: 4px;
	}
	h3 {
		font-size: 15px;
	}
	.stats {
		color: var(--text-secondary);
		font-size: 12px;
	}
	svg {
		display: block;
		touch-action: pan-y;
		user-select: none;
	}
	svg.over-line {
		cursor: pointer;
	}
	.handle {
		cursor: grab;
		touch-action: none;
	}
	.handle:active {
		cursor: grabbing;
	}
	.credit {
		color: var(--muted);
		font-size: 11px;
		margin-top: 2px;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		margin-top: 4px;
	}
	.key {
		background: none;
		border: none;
		padding: 2px 0;
		color: var(--text-secondary);
		font-size: 12px;
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.key.off {
		opacity: 0.4;
	}
	.swatch {
		width: 16px;
		height: 3px;
		border-radius: 2px;
	}
	.swatch.dashed {
		background: repeating-linear-gradient(90deg, currentColor 0 4px, transparent 4px 7px) !important;
	}
</style>
