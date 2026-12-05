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
	import { FREQUENCY_GRID, FREQUENCY_REGIONS, FREQUENCY_TICKS, COLORS, formatFrequency, frequencyScale, levelScale, nearestIndex } from '../lib/plot';

	interface Props {
		/** Read out by screen readers. The card around the graph shows the visible title. */
		title: string;
		frequencies: number[];
		series: Series[];
		bands?: Band[];
		thinLines?: ThinLine[];
		handles?: Handle[];
		selectedSlot?: number | null;
		yDomain: [number, number];
		/** Names the frequency regions in a strip over the plot, like Bass and Presence. */
		showBandNames?: boolean;
		/** The plot's height in pixels. Left out, the graph fills its container's height. */
		height?: number;
		/** Floats beside the selected handle, like the picked filter's knobs. */
		handlePopover?: Snippet<[number]>;
		onHandleDrag?: (slot: number, phase: DragPhase, frequency: number, gain: number) => void;
		onHandleWheel?: (slot: number, qFactor: number) => void;
		onSelect?: (slot: number | null) => void;
		svgElement?: SVGSVGElement | null;
		/** The series drawn bolder, like the curve picked in the list. */
		pickedId?: string | null;
		/** Makes lines pickable: the one under the pointer stands out, and a click hands over
		 *  its id, or null for a click off every line. */
		onPick?: (id: string | null) => void;
	}

	let {
		title,
		frequencies,
		series,
		bands = [],
		thinLines = [],
		handles = [],
		selectedSlot = null,
		yDomain,
		showBandNames = false,
		height,
		handlePopover,
		onHandleDrag,
		onHandleWheel,
		onSelect,
		svgElement = $bindable(null),
		pickedId = null,
		onPick,
	}: Props = $props();

	const uid = $props.id();
	const clipId = `plot-${uid}`;
	/** Room for a handle at the plot's edge. The axis numbers sit inside the plot. */
	const MARGIN = { top: 10, right: 10, bottom: 4, left: 10 };
	const POPOVER_WIDTH = 236;
	/** Roughly the filter popover's height, to keep it inside the plot. */
	const POPOVER_HEIGHT = 112;
	/** Space between a handle and its popover. */
	const POPOVER_GAP = 18;
	/** Axis numbers closer than this to the plot's edge are left out rather than cut off. */
	const AXIS_LABEL_CLEARANCE = 12;
	/** Rough width of one character of the axis numbers, to keep neighbors from overlapping. */
	const AXIS_CHARACTER_PX = 7;
	const AXIS_LABEL_GAP_PX = 6;
	const BAND_NAMES_ROW = 18;
	const BAND_NAMES_GAP = 4;
	const BAND_OPACITY = 0.2;
	/** Below this many pixels a region's name is left out rather than overlap its neighbors. */
	const MIN_PX_PER_CHARACTER = 7.5;
	const HANDLE_RADIUS = 8;
	const MIN_FILL_HEIGHT = 200;
	/** A filter's top is where it's at least this share of its peak. Below that it's faded out. */
	const FILTER_TOP_SHARE = 0.12;
	/** From this share of its peak in, a filter's top is a solid line. */
	const FILTER_SOLID_SHARE = 0.75;
	/** One dash and its gap, in pixels, along a filter's top. */
	const DOT_PERIOD_PX = 7;
	/** Filters smaller than this (dB) don't get a top drawn. */
	const MIN_FILTER_TOP_DB = 0.1;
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
	/** The region strip sits over the plot, so the plot starts lower. */
	const plotTop = $derived(MARGIN.top + (showBandNames ? BAND_NAMES_ROW + BAND_NAMES_GAP : 0));
	const plotHeight = $derived(svgHeight - plotTop - MARGIN.bottom);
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
			.defined((value) => Number.isFinite(value))
			.curve(curveMonotoneX),
	);
	function bandPath(band: Band): string {
		const top = frequencies.map((f, i) => `${x(f)},${y(band.upper[i])}`);
		const bottom = frequencies.map((f, i) => `${x(f)},${y(band.lower[i])}`).reverse();
		return `M${top.join('L')}L${bottom.join('L')}Z`;
	}
	const visibleBands = $derived(bands.filter((band) => !band.hidden && band.upper.length === frequencies.length));
	/** Every region gets its stretch of the strip. Its name shows when it fits. */
	const bandNames = $derived(
		FREQUENCY_REGIONS.map((region) => {
			const left = x(region.from);
			const right = x(region.to);
			const fits = right - left >= region.name.length * MIN_PX_PER_CHARACTER;
			return { name: fits ? region.name : '', left, width: right - left, center: (left + right) / 2 };
		}),
	);
	const visibleSeries = $derived(series.filter((s) => !s.hidden));
	const selectedHandle = $derived(handles.find((handle) => handle.slot === selectedSlot));
	/** Right of the handle, or left of it near the right edge, kept inside the plot. */
	const popoverPosition = $derived.by(() => {
		if (!selectedHandle) return null;
		const hx = MARGIN.left + x(selectedHandle.frequency);
		const hy = plotTop + y(Math.max(yDomain[0], Math.min(yDomain[1], selectedHandle.gain)));
		const fitsRight = hx + POPOVER_GAP + POPOVER_WIDTH <= width - MARGIN.right;
		const left = fitsRight ? hx + POPOVER_GAP : Math.max(MARGIN.left, hx - POPOVER_GAP - POPOVER_WIDTH);
		const top = Math.max(plotTop, Math.min(plotTop + plotHeight - POPOVER_HEIGHT, hy - POPOVER_HEIGHT / 2));
		return { left, top };
	});
	/** The part of a filter curve near its peak. It's solid at the peak and breaks into shorter
	 *  dashes, then dots, toward where the filter fades to nothing. */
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
		const points: { x: number; y: number; strength: number }[] = [];
		for (let i = start; i <= end; i++) {
			if (!Number.isFinite(values[i])) continue;
			const strength = Math.min(1, (share(i) - FILTER_TOP_SHARE) / (FILTER_SOLID_SHARE - FILTER_TOP_SHARE));
			points.push({ x: x(frequencies[i]), y: y(Math.max(yDomain[0] - 50, Math.min(yDomain[1] + 50, values[i]))), strength });
		}
		return { id: `${clipId}-top-${index}`, d: dottedPath(points), highlighted: thin.highlighted ?? false };
	}

	/** Dashes along `points`, each one `strength` of a fixed period long, so full strength is a
	 *  solid line and low strength leaves dots with wide gaps. */
	function dottedPath(points: { x: number; y: number; strength: number }[]): string {
		const lengths = [0];
		for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
		const total = lengths[lengths.length - 1];
		/** The point, and its strength, at a distance along the line. */
		function at(distance: number) {
			let i = 1;
			while (i < lengths.length - 1 && lengths[i] < distance) i++;
			const span = lengths[i] - lengths[i - 1] || 1;
			const t = Math.min(1, Math.max(0, (distance - lengths[i - 1]) / span));
			const from = points[i - 1];
			const to = points[i];
			return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, strength: from.strength + (to.strength - from.strength) * t, index: i };
		}
		const parts: string[] = [];
		let distance = 0;
		while (distance < total) {
			const here = at(distance);
			if (here.strength <= 0) {
				distance += DOT_PERIOD_PX / 2;
				continue;
			}
			const dashEnd = Math.min(total, distance + DOT_PERIOD_PX * here.strength);
			const there = at(dashEnd);
			const between = points.slice(here.index, there.index).filter((_, offset) => lengths[here.index + offset] < dashEnd);
			parts.push(`M${here.x},${here.y}${between.map((point) => `L${point.x},${point.y}`).join('')}L${there.x},${there.y}`);
			distance = dashEnd >= total ? total : distance + DOT_PERIOD_PX;
		}
		return parts.join('');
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

	function pointerPosition(event: PointerEvent | WheelEvent, element: Element): [number, number] {
		const box = element.getBoundingClientRect();
		return [event.clientX - box.left - MARGIN.left, event.clientY - box.top - plotTop];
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
		style:font-family="var(--font-sans)"
	>
		<rect {width} height={svgHeight} style:fill="var(--card)" />
		<defs>
			<clipPath id={clipId}><rect x="0" y="0" width={plotWidth} height={plotHeight} /></clipPath>
		</defs>
		{#if showBandNames}
			<g class="regions" transform="translate({MARGIN.left},{MARGIN.top})" pointer-events="none">
				{#each bandNames as region, index (region.left)}
					<rect x={region.left} width={Math.max(region.width - 1, 0)} height={BAND_NAMES_ROW} rx="3" style:fill="var(--grid)" fill-opacity={index % 2 === 0 ? 0.55 : 0.85} />
					{#if region.name}
						<text x={region.center} y={BAND_NAMES_ROW / 2} dy="0.35em" text-anchor="middle" style:fill="var(--muted)" font-size="10" letter-spacing="0.08em">{region.name.toUpperCase()}</text>
					{/if}
				{/each}
			</g>
		{/if}
		<g transform="translate({MARGIN.left},{plotTop})">
			{#each yTicks as tick (tick)}
				<line x1="0" x2={plotWidth} y1={y(tick)} y2={y(tick)} style:stroke="var(--grid)" />
			{/each}
			{#each FREQUENCY_GRID as frequency (frequency)}
				{@const labeled = FREQUENCY_TICKS.includes(frequency)}
				<line x1={x(frequency)} x2={x(frequency)} y1="0" y2={plotHeight} style:stroke={labeled ? 'var(--border)' : 'var(--grid)'} />
			{/each}
			<rect width={plotWidth} height={plotHeight} fill="none" style:stroke="var(--grid)" />
			<g class="axis-labels" font-size="11" pointer-events="none">
				{#each levelLabels as label (label.tick)}
					<text x="4" y={label.y - 3} style:fill="var(--muted)">{label.text}</text>
				{/each}
				{#each frequencyLabels as label (label.text)}
					<text x={label.x} y={plotHeight - 4} text-anchor={label.anchor} style:fill="var(--muted)">{label.text}</text>
				{/each}
			</g>
			<g clip-path="url(#{clipId})">
			{#each visibleBands as band (band.id)}
				<path d={bandPath(band)} style:fill={band.color} fill-opacity={BAND_OPACITY * (band.opacity ?? 1)} />
			{/each}
			{#each filterTops as top (top.id)}
				<path d={top.d} fill="none" style:stroke={top.highlighted ? 'var(--text)' : 'var(--text-secondary)'} stroke-width={top.highlighted ? 2.2 : 1.6} stroke-linecap="round" />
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
						stroke-width={(s.width ?? 2.6) + (standsOut ? PICKED_EXTRA_WIDTH : 0)}
						stroke-dasharray={s.dashed ? '8 5' : undefined}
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
					<text dy="0.35em" text-anchor="middle" style:fill={handle.locked ? 'var(--background)' : 'var(--text)'} font-size="9" font-weight="700">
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
						<text x={HOVER_BOX_PADDING} y="14" style:fill="var(--text)" font-size="10.5" font-weight="700">
							{frequencies[hoverIndex] >= 1000
								? `${(frequencies[hoverIndex] / 1000).toFixed(2)} kHz`
								: `${frequencies[hoverIndex].toFixed(0)} Hz`}
						</text>
						{#each visibleSeries as s, row (s.id)}
							<text x={HOVER_BOX_PADDING} y={29 + 15 * row} style:fill={s.color} font-size="10.5">
								{s.label}: {readout(s.values[hoverIndex] ?? NaN)}
							</text>
						{/each}
					</g>
				</g>
			{/if}
		</g>
	</svg>
	{#if handlePopover && selectedHandle && popoverPosition && dragging === null}
		<div class="handle-popover" style:left="{popoverPosition.left}px" style:top="{popoverPosition.top}px" style:width="{POPOVER_WIDTH}px">
			{@render handlePopover(selectedHandle.slot)}
		</div>
	{/if}
	</div>
</figure>

<style>
	.graph {
		margin: 0;
		min-width: 0;
	}
	.plot {
		position: relative;
	}
	/* Fills its container. */
	.graph.fill {
		height: 100%;
		display: flex;
		flex-direction: column;
	}
	.graph.fill .plot {
		flex: 1 1 0;
		min-height: 0;
	}
	.graph.fill svg {
		position: absolute;
		inset: 0;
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
	/* Glass over the curves, so the lines behind it still show a little. */
	.handle-popover {
		position: absolute;
		z-index: 2;
		padding: 6px 8px;
		border: 1px solid var(--border);
		border-radius: var(--radius-card);
		background: color-mix(in srgb, var(--panel) 92%, transparent);
		backdrop-filter: blur(14px);
		box-shadow: 0 12px 30px rgb(0 0 0 / 0.45);
	}
</style>
