<script lang="ts" module>

	export interface Series {
		id: string;
		label: string;
		color: string;
		values: number[];
		/** How dashed, from 0 for a solid line to 1. */
		dash?: number;
		width?: number;
		/** Under 1 for a curve that sits back, like one that goes into an average. */
		opacity?: number;
		hidden?: boolean;
		/** Added up with the stacked series next to it, so overlaps show brighter. */
		stacked?: boolean;
	}

	/** A shaded area between two curves, like a pair of bounds. */
	export interface Band {
		id: string;
		/** Named, it's read out in the hover box as its middle plus or minus its half width. */
		label?: string;
		upper: number[];
		lower: number[];
		color: string;
		hidden?: boolean;
		opacity?: number;
		/** How far its shade has split into diagonal lines, from 0 for a flat shade to 1. */
		hatch?: number;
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
		/** At 0 dB, so it does nothing. Drawn dim. */
		idle: boolean;
	}

	export type DragPhase = 'start' | 'move' | 'end';

	/** What a right-click on the graph landed on. On the plot, `lineId` is the line under the
	 *  pointer when lines are pickable. */
	export type GraphSpot = { kind: 'key'; id: string } | { kind: 'handle'; slot: number } | { kind: 'plot'; frequency: number; gain: number; lineId: string | null };

	/** One line in the graph's key. Its id is its series' or band's, so the key can stay off it. */
	export interface KeyRow {
		id: string;
		name: string;
		note?: string;
		color: string;
		dashed?: boolean;
		thick?: boolean;
		band?: boolean;
		/** Under 1 for a line that sits back, like a faint one. */
		swatchOpacity?: number;
		/** Turned off. It stays listed, faded, so it can be turned back on, but a saved picture
		 *  leaves it out. */
		off?: boolean;
		title?: string;
		/** Comes and goes with a search preview, so the key doesn't move for it. */
		passing?: boolean;
	}
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import GraphKey, { KEY_ROW_HEIGHT } from './GraphKey.svelte';
	import GraphNote, { NOTE_LINE_HEIGHT } from './GraphNote.svelte';
	import { bestCorner, cornerBox, CORNERS, type Box, type Corner, type Point, type Span } from '../../lib/keyPlacement';
	import { glColor, resolvedColor } from '../../lib/canvasColor';
	import { PlotRenderer, type PlotLine, type PlotScene, type Rgb } from '../../lib/gl/plotRenderer';
	import { theme } from '../../lib/theme.svelte';
	import { FREQUENCY_GRID, FREQUENCY_RANGE, FREQUENCY_REGIONS, FREQUENCY_TICKS, COLORS, formatFrequency, frequencyScale, levelScale, nearestIndex } from '../../lib/plot';
	import { frequencyText } from '../../lib/numberText';
	import LiveSpectrum, { type LiveSpectrumFeed } from './LiveSpectrum.svelte';

	interface Props {
		/** What's playing, read each frame, or null when there's nothing to draw. */
		liveSpectrum?: LiveSpectrumFeed | null;
		/** Read out by screen readers. The card around the graph shows the visible title. */
		title: string;
		frequencies: number[];
		series: Series[];
		bands?: Band[];
		thinLines?: ThinLine[];
		handles?: Handle[];
		selectedSlot?: number | null;
		yDomain: [number, number];
		/** Names the frequency regions, like Bass and Presence, in a strip above or below the plot. */
		regionNames?: 'above' | 'below' | null;
		/** Floats beside the selected handle, like the picked filter's knobs. */
		handlePopover?: Snippet<[number]>;
		onHandleDrag?: (slot: number, phase: DragPhase, frequency: number, gain: number) => void;
		onHandleWheel?: (slot: number, qFactor: number) => void;
		onSelect?: (slot: number | null) => void;
		/** A double-click on a handle, which pins or unpins its filter. */
		onHandleDoubleClick?: (slot: number) => void;
		/** A click on open plot while no handle is picked, like adding a filter there. Returns the
		 *  slot it made, whose panel then opens. */
		onPlotClick?: (frequency: number, gain: number) => number | null;
		/** A right-click on the graph, with what's under the pointer. */
		onContextMenu?: (event: MouseEvent, spot: GraphSpot) => void;
		/** Holds every layer of the graph, to save it as an image. */
		plotElement?: HTMLDivElement | null;
		/** The series drawn bolder, like the curve picked in the list. */
		pickedId?: string | null;
		/** A series or band to make stand out for now, like the one under the pointer in a table. */
		highlightId?: string | null;
		/** The key row under the pointer, or null once it leaves. */
		onKeyHover?: (id: string | null) => void;
		/** Shows an x on each key row that removes its curve. */
		onKeyRemove?: (id: string) => void;
		/** Makes lines pickable: the one under the pointer stands out, and a click hands over
		 *  its id, or null for a click off every line. */
		onPick?: (id: string | null) => void;
		/** The key, drawn in whichever corner of the plot has the least under it. */
		keyRows?: KeyRow[];
		/** The row whose settings are open, shaded like it's under the pointer. */
		openKeyId?: string | null;
		/** A click on a row's swatch. Without this, it counts as a click on its name. */
		onKeySwatch?: (id: string) => void;
		onKeyName?: (id: string, row: Element) => void;
		/** What was done to the curves between their data and the plot, one step a line, drawn
		 *  faintly behind them in a corner the key doesn't take. */
		notes?: string[];
		/** Controls on the plot's top right corner. The key and note stay below them, and a saved
		 *  picture leaves them out. */
		corner?: Snippet;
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
		regionNames = null,
		handlePopover,
		onPlotClick,
		onContextMenu,
		onHandleDrag,
		onHandleWheel,
		onSelect,
		onHandleDoubleClick,
		plotElement = $bindable(null),
		pickedId = null,
		highlightId = null,
		onKeyHover,
		onKeyRemove,
		onPick,
		keyRows = [],
		openKeyId = null,
		onKeySwatch,
		onKeyName,
		notes = [],
		corner,
		liveSpectrum = null,
	}: Props = $props();

	const uid = $props.id();
	const clipId = `plot-${uid}`;
	const edgeFadeId = `edge-fade-${uid}`;
	/** The plot runs to the graph's edges on every side. Handles at the edges hang over them. */
	/** How far the axis numbers sit in from the plot's edges. */
	const AXIS_INSET = 8;
	/** Level lines fade out over this many pixels at each side, so they don't run into the card's border. */
	const EDGE_FADE_PX = 24;
	/** The filter popover is at least this wide, and wider if its content needs it. Until it's
	 *  drawn and measured, its size is taken as this. */
	const POPOVER_MIN_WIDTH = 248;
	const POPOVER_HEIGHT_GUESS = 143;
	/** Space between a handle and its popover. */
	const POPOVER_GAP = 18;
	/** Axis numbers closer than this to the plot's edge are left out rather than cut off. */
	const AXIS_LABEL_CLEARANCE = 12;
	/** Rough width of one character of the axis numbers, to keep neighbors from overlapping. */
	const AXIS_CHARACTER_PX = 7;
	const AXIS_LABEL_GAP_PX = 6;
	const REGION_ROW = 20;
	const REGION_GAP = 4;
	/** Every other region is shaded lighter, so neighbors read apart. */
	const REGION_FILLS = [0.45, 0.8];
	const HOVERED_REGION_FILL = 'color-mix(in srgb, var(--text-main) 15%, transparent)';
	const BAND_OPACITY = 0.14;
	/** However many stacked lines overlap, they stay this far under a solid line. */
	const STACK_CEILING = 0.6;
	/** Hatching covers about half the area, so its lines are drawn this much stronger. */
	const HATCH_OPACITY_BOOST = 1.5;
	/** Hatching's lines are this wide, with gaps as wide between them. */
	const HATCH_WIDTH_PX = 2.6;
	const BAND_OUTLINE_OPACITY = 0.5;
	const BAND_OUTLINE_WIDTH = 1;
	/** Lines are drawn this far past the plot's edges at most, so a wild value stays drawable. */
	const OFF_PLOT_DB = 50;
	const DEFAULT_LINE_WIDTH = 2.6;
	/** Below this many pixels a region's name is left out rather than overlap its neighbors. */
	const MIN_PX_PER_CHARACTER = 7.5;
	const HANDLE_RADIUS = 8;
	/** Level lines are this many dB apart, the first that leaves at least MIN_LEVEL_LINE_PX between them. */
	const LEVEL_STEPS_DB = [5, 10, 20, 40];
	const MIN_LEVEL_LINE_PX = 24;
	const MIN_PLOT_WIDTH = 10;
	const MIN_PLOT_HEIGHT = 160;
	/** The plot fills its room, but on a tall, narrow window it stops at this width per height,
	 *  past which the curves' slopes look too steep to read. */
	const MIN_WIDTH_PER_HEIGHT = 1.25;
	/** Filters smaller than this (dB) aren't drawn. */
	const MIN_FILTER_DB = 0.1;
	/** A filter's shape is drawn where it's at least this share of its peak. */
	const FILTER_SHAPE_SHARE = 0.03;
	/** How solid a filter's fill is at its peak. It fades to nothing at 0 dB. */
	const FILTER_FILL = 0.12;
	const PICKED_FILTER_FILL = 0.3;
	/** The outline fades the same way, from this at the peak. */
	const FILTER_OUTLINE = 0.35;
	const PICKED_FILTER_OUTLINE = 0.95;
	const FILTER_OUTLINE_WIDTH = 1.2;
	const PICKED_FILTER_OUTLINE_WIDTH = 2;
	const MIN_HOVER_BOX_WIDTH = 100;
	const HOVER_BOX_PADDING = 8;
	const WHEEL_Q_STEP = 1.08;
	/** A handle has to move this far, in pixels, before a press counts as a drag. */
	const DRAG_THRESHOLD_PX = 5;
	/** A line this close to the pointer, in pixels, is the one under it. */
	const PICK_DISTANCE_PX = 8;
	/** How much wider a line under the pointer or picked is drawn. */
	const PICKED_EXTRA_WIDTH = 1.4;
	/** While one curve is highlighted, the other lines fade to this, so it's easy to find. */
	const OTHERS_WHILE_HIGHLIGHTED = 0.3;

	/** The room the graph has. The plot fills it, so its shape follows the window's. */
	let availableWidth = $state(600);
	let availableHeight = $state(0);
	let hoverIndex = $state<number | null>(null);
	/** The line under the pointer, when lines are pickable. */
	let nearId = $state<string | null>(null);
	/** The handle held by the pointer, if any. */
	let dragging = $state<number | null>(null);
	/** Whether the held handle has moved yet. Until it does, it's a click, which only selects. */
	let dragMoved = $state(false);
	/** The handle whose panel is open. Only a click opens it, never a drag. */
	let popoverSlot = $state<number | null>(null);
	/** Where a press on the plot began, and whether a handle was picked then. A click that only
	 *  closes a handle's panel doesn't add anything. */
	let plotPress: { clientX: number; clientY: number; hadPick: boolean } | null = null;
	let grabStart: { clientX: number; clientY: number; frequency: number; gain: number } = { clientX: 0, clientY: 0, frequency: 0, gain: 0 };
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

	/** Room the region strip takes above or below the plot. */
	const regionSpace = REGION_ROW + REGION_GAP;
	const plotTop = $derived(regionNames === 'above' ? regionSpace : 0);
	const bottomSpace = $derived(regionNames === 'below' ? regionSpace : 0);
	const plotWidth = $derived(Math.max(MIN_PLOT_WIDTH, Math.floor(availableWidth)));
	const plotHeight = $derived(Math.round(Math.max(MIN_PLOT_HEIGHT, Math.min(availableHeight - plotTop - bottomSpace, plotWidth / MIN_WIDTH_PER_HEIGHT))));
	const width = $derived(plotWidth);
	const svgHeight = $derived(plotTop + plotHeight + bottomSpace);
	/** The most height the graph uses at this width. Capped there, whatever sits under the
	 *  graph moves up against it instead of leaving a gap. */
	const tallestHeight = $derived(Math.ceil(plotTop + Math.max(MIN_PLOT_HEIGHT, plotWidth / MIN_WIDTH_PER_HEIGHT) + bottomSpace));
	const edgeFadeShare = $derived(Math.min(0.5, EDGE_FADE_PX / plotWidth));
	const x = $derived(frequencyScale(plotWidth));
	const y = $derived(levelScale(yDomain, plotHeight));
	const yTicks = $derived.by(() => {
		const pixelsPerDb = plotHeight / (yDomain[1] - yDomain[0]);
		const step = LEVEL_STEPS_DB.find((candidate) => candidate * pixelsPerDb >= MIN_LEVEL_LINE_PX) ?? LEVEL_STEPS_DB[LEVEL_STEPS_DB.length - 1];
		const ticks: number[] = [];
		for (let tick = Math.ceil(yDomain[0] / step) * step; tick <= yDomain[1]; tick += step) ticks.push(tick);
		return ticks;
	});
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
			const left = last ? x(tick) - AXIS_INSET - width : x(tick) + 3;
			if (left < freeFrom) return;
			labels.push({ text, x: last ? x(tick) - AXIS_INSET : left, anchor: last ? 'end' : 'start' });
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
	const onPlot = (value: number) => y(Math.max(yDomain[0] - OFF_PLOT_DB, Math.min(yDomain[1] + OFF_PLOT_DB, value)));
	const visibleBands = $derived(bands.filter((band) => !band.hidden && band.upper.length === frequencies.length));
	const labeledBands = $derived(visibleBands.filter((band) => band.label));

	// Curves and bands are drawn on the GPU rather than as SVG paths, since
	// dozens of long paths made the graph slow to redraw.
	let plotCanvas = $state<HTMLCanvasElement | null>(null);
	const renderer = $derived(plotCanvas && PlotRenderer.on(plotCanvas));
	const pixelRatio = typeof window === 'undefined' ? 1 : window.devicePixelRatio;

	$effect(() => {
		if (renderer && plotCanvas) renderer.draw(scene(colorsFor(theme.current, plotCanvas)));
	});

	/** The same array while the width stays, so the renderer keeps lines' shapes on the GPU. */
	const xs = $derived(frequencies.map((frequency) => x(frequency)));

	/** Looking up a CSS variable is slow, so each color is looked up once per theme. */
	interface ColorCache {
		theme: unknown;
		known: Map<string, Rgb>;
	}
	let colorCache: ColorCache = { theme: null, known: new Map() };
	function colorsFor(currentTheme: unknown, canvas: HTMLCanvasElement): (color: string) => Rgb {
		if (colorCache.theme !== currentTheme) colorCache = { theme: currentTheme, known: new Map() };
		const { known } = colorCache;
		let style: CSSStyleDeclaration | null = null;
		return (color) => {
			let found = known.get(color);
			if (!found) {
				style ??= getComputedStyle(canvas);
				found = glColor(resolvedColor(color, style));
				known.set(color, found);
			}
			return found;
		};
	}

	function scene(colorOf: (color: string) => Rgb): PlotScene {
		return {
			width: plotWidth,
			height: plotHeight,
			bands: visibleBands.map((band) => ({
				xs,
				uppers: band.upper.map(onPlot),
				lowers: band.lower.map(onPlot),
				color: colorOf(band.color),
				opacity: BAND_OPACITY * (1 + (HATCH_OPACITY_BOOST - 1) * (band.hatch ?? 0)) * (band.opacity ?? 1),
				hatch: band.hatch ?? 0,
				hatchWidth: HATCH_WIDTH_PX,
			})),
			lines: [...bandOutlines(colorOf), ...seriesLines(colorOf)],
			stackCeiling: STACK_CEILING,
			levelScale: { top: yDomain[1], pixelsPerDb: plotHeight / (yDomain[1] - yDomain[0]), lowest: yDomain[0] - OFF_PLOT_DB, highest: yDomain[1] + OFF_PLOT_DB },
		};
	}

	/** A faint line along each edge of a band, under the curves. */
	function bandOutlines(colorOf: (color: string) => Rgb): PlotLine[] {
		return visibleBands.flatMap((band) =>
			[band.upper, band.lower].map((edge) => ({
				xs,
				levels: edge,
				color: colorOf(band.color),
				opacity: band.id === highlightId ? 1 : BAND_OUTLINE_OPACITY * (band.opacity ?? 1),
				width: BAND_OUTLINE_WIDTH + (band.id === highlightId ? PICKED_EXTRA_WIDTH : 0),
				dash: 0,
				stacked: false,
			})),
		);
	}

	function seriesLines(colorOf: (color: string) => Rgb): PlotLine[] {
		const lines = visibleSeries
			.filter((series) => series.values.length === frequencies.length)
			.map((series) => {
				const standsOut = series.id === nearId || series.id === pickedId || series.id === highlightId;
				const faded = highlightId !== null && series.id !== highlightId;
				return {
					xs,
					levels: series.values,
					color: colorOf(series.color),
					opacity: faded ? OTHERS_WHILE_HIGHLIGHTED * (series.opacity ?? 1) : standsOut ? 1 : (series.opacity ?? 1),
					width: (series.width ?? DEFAULT_LINE_WIDTH) + (standsOut ? PICKED_EXTRA_WIDTH : 0),
					dash: series.dash ?? 0,
					stacked: (series.stacked ?? false) && !standsOut,
					// A stacked line under the pointer comes out of its stack to sit just above it.
					lifted: Boolean(series.stacked) && standsOut,
				};
			});
		const lifted = lines.filter((line) => line.lifted);
		const rest = lines.filter((line) => !line.lifted);
		const afterStack = rest.reduce((after, line, index) => (line.stacked ? index + 1 : after), 0);
		return [...rest.slice(0, afterStack), ...lifted, ...rest.slice(afterStack)];
	}
	/** Every region gets its stretch of the strip. Its name shows when it fits. */
	const hoveredFrequency = $derived(hoverIndex === null ? null : frequencies[hoverIndex]);
	const regions = $derived(
		FREQUENCY_REGIONS.map((region) => {
			const left = x(region.from);
			const right = x(region.to);
			const fits = (name: string) => right - left >= name.length * MIN_PX_PER_CHARACTER;
			const hovered = hoveredFrequency !== null && hoveredFrequency >= region.from && hoveredFrequency < region.to;
			const name = [region.name, region.short].find(fits) ?? '';
			return { name, left, width: right - left, center: (left + right) / 2, hovered };
		}),
	);
	const regionTop = $derived(regionNames === 'above' ? 0 : plotTop + plotHeight + REGION_GAP);
	const visibleSeries = $derived(series.filter((s) => !s.hidden));
	/** Stacked lines can number in the hundreds, so the hover box names only the one nearest. */
	const hoverRows = $derived(visibleSeries.filter((s) => !s.stacked || s.id === nearId));
	/** Set on each element rather than in CSS, so a saved image draws them the same. */
	const outlineWidth = (picked: boolean) => (picked ? PICKED_FILTER_OUTLINE_WIDTH : FILTER_OUTLINE_WIDTH);
	/** A handle's ring and number take its filter's outline at the peak, so the two read as one. */
	const filterOutlineColor = (picked: boolean) =>
		`color-mix(in srgb, var(--text-main) ${(picked ? PICKED_FILTER_OUTLINE : FILTER_OUTLINE) * 100}%, transparent)`;
	const selectedHandle = $derived(handles.find((handle) => handle.slot === selectedSlot));
	/** Right of the handle, or left of it near the right edge, kept inside the plot. It's placed
	 *  when a filter is picked, a drag ends or the graph resizes, and stays put while knobs turn
	 *  the filter, so it doesn't slide out from under the pointer. */
	let popoverPosition = $state<{ left: number; top: number } | null>(null);
	let popoverWidth = $state(POPOVER_MIN_WIDTH);
	let popoverHeight = $state(POPOVER_HEIGHT_GUESS);
	$effect(() => {
		void [selectedSlot, dragMoved, width, svgHeight, popoverWidth, popoverHeight];
		popoverPosition = untrack(placePopover);
	});
	function placePopover(): { left: number; top: number } | null {
		if (!selectedHandle) return null;
		const hx = x(selectedHandle.frequency);
		const hy = plotTop + y(Math.max(yDomain[0], Math.min(yDomain[1], selectedHandle.gain)));
		const fitsRight = hx + POPOVER_GAP + popoverWidth <= width;
		const left = fitsRight ? hx + POPOVER_GAP : Math.max(0, hx - POPOVER_GAP - popoverWidth);
		const top = Math.max(plotTop, Math.min(plotTop + plotHeight - popoverHeight, hy - popoverHeight / 2));
		return { left, top };
	}
	/** A filter's own curve as a shape filled down to 0 dB, like a hill or a dip. It's cut to
	 *  where the filter does something, so the flat tails don't pile up along 0 dB. */
	function filterShape(thin: ThinLine, index: number) {
		const values = thin.values;
		let peak = 0;
		values.forEach((value, i) => {
			if (Math.abs(value) > Math.abs(values[peak])) peak = i;
		});
		const peakSize = Math.abs(values[peak] ?? 0);
		if (peakSize < MIN_FILTER_DB) return null;
		const reaches = (i: number) => Number.isFinite(values[i]) && Math.abs(values[i]) >= peakSize * FILTER_SHAPE_SHARE;
		let start = peak;
		let end = peak;
		while (start > 0 && reaches(start - 1)) start--;
		while (end < values.length - 1 && reaches(end + 1)) end++;
		const zero = y(0);
		const points: [number, number][] = [];
		for (let i = start; i <= end; i++) points.push([x(frequencies[i]), y(Math.max(yDomain[0] - 50, Math.min(yDomain[1] + 50, values[i])))]);
		const outline = `M${points.map(([px, py]) => `${px},${py}`).join('L')}`;
		const area = `M${points[0][0]},${zero}L${points.map(([px, py]) => `${px},${py}`).join('L')}L${points[points.length - 1][0]},${zero}Z`;
		const peakY = y(Math.max(yDomain[0], Math.min(yDomain[1], values[peak])));
		return { id: `${clipId}-filter-${index}`, outline, area, peakY, zero, highlighted: thin.highlighted ?? false };
	}
	const filterShapes = $derived(thinLines.map(filterShape).filter((shape) => shape !== null));
	const peakLabels = $derived(
		thinLines.map((thin) => {
			let best = 0;
			thin.values.forEach((value, i) => {
				if (Math.abs(value) > Math.abs(thin.values[best])) best = i;
			});
			return { label: thin.label, x: x(frequencies[best]), y: y(thin.values[best]), up: thin.values[best] >= 0 };
		}),
	);

	/** In line with the level numbers on the left, which give way to the key, and clear of the
	 *  frequency numbers along the bottom. */
	const KEY_INSETS = { left: AXIS_INSET, right: 14, top: 12, bottom: 26 };
	/** A level number's text reaches about this far above where it's drawn. */
	const LEVEL_LABEL_HEIGHT = 12;
	/** A handle under the key is hard to grab, so the key stays well clear of them. */
	const KEY_HANDLE_WEIGHT = 40;
	const KEY_FILTER_PEAK_WEIGHT = 5;
	/** A band under the key hides less than a line, since it's see-through. */
	const KEY_BAND_WEIGHT = 0.5;
	/** Every this many points along a line counts, which is plenty to judge a corner by. */
	const KEY_SAMPLE_STEP = 2;
	/** The key moves when what's under it changes by about this many dB, not on every nudge. */
	const KEY_SIGNATURE_DB = 2;
	const KEY_SIGNATURE_STEP = 24;

	let keyWidth = $state(0);
	let keyCorner = $state<Corner>('top-left');
	const settledKeyRows = $derived(keyRows.filter((row) => !row.passing));
	const passingKeyRows = $derived(keyRows.filter((row) => row.passing));
	/** The key stays off the lines it names, and off the filters, but not off a passing preview. */
	const keyAvoids = $derived(new Set(settledKeyRows.map((row) => row.id)));
	const avoidedSeries = $derived(visibleSeries.filter((s) => keyAvoids.has(s.id) && !s.stacked && s.values.length === frequencies.length));
	const avoidedBands = $derived(visibleBands.filter((band) => keyAvoids.has(band.id)));
	const keySize = $derived({ width: keyWidth, height: settledKeyRows.length * KEY_ROW_HEIGHT });
	const keyBoxes = $derived(cornerBoxes(keySize));

	let noteWidth = $state(0);
	let noteCorner = $state<Corner>('bottom-left');
	const noteBoxes = $derived(cornerBoxes({ width: noteWidth, height: notes.length * NOTE_LINE_HEIGHT }));

	/** How tall the controls on the top right corner are, which that corner's key or note goes under. */
	let controlsHeight = $state(0);
	let controlsWidth = $state(0);

	function cornerBoxes(size: { width: number; height: number }): Record<Corner, Box> {
		const plot = { width: plotWidth, height: plotHeight };
		const belowControls = { ...KEY_INSETS, top: KEY_INSETS.top + controlsHeight };
		return Object.fromEntries(CORNERS.map((each) => [each, cornerBox(each, size, plot, each === 'top-right' ? belowControls : KEY_INSETS)])) as Record<Corner, Box>;
	}
	/** Changes when the key's rows change, or what's under it moves enough to matter. */
	const keySignature = $derived.by(() => {
		const coarse = (values: number[]) => values.filter((_, index) => index % KEY_SIGNATURE_STEP === 0).map((value) => Math.round(value / KEY_SIGNATURE_DB));
		return JSON.stringify([
			keyWidth,
			noteWidth,
			notes.length,
			controlsHeight,
			plotWidth,
			plotHeight,
			yDomain.map(Math.round),
			avoidedSeries.map((s) => coarse(s.values)),
			avoidedBands.map((band) => coarse(band.upper)),
			handles.map((handle) => [Math.round(Math.log2(handle.frequency) * 4), Math.round(handle.gain / KEY_SIGNATURE_DB)]),
		]);
	});
	let placedRowIds = '';
	$effect(() => {
		void keySignature;
		const rowIds = settledKeyRows.map((row) => row.id).join('\n');
		if (keyWidth === 0 || dragging !== null) return;
		// New or removed curves pick the best corner afresh. Otherwise it only moves for a clearly better one.
		const fresh = rowIds !== placedRowIds;
		placedRowIds = rowIds;
		untrack(() => {
			const [obstacles, spans] = [keyObstacles(), keySpans()];
			keyCorner = bestCorner(keyBoxes, obstacles, spans, fresh ? null : keyCorner);
			const free = CORNERS.filter((corner) => corner !== keyCorner);
			noteCorner = bestCorner(noteBoxes, obstacles, spans, fresh ? null : noteCorner, free);
		});
	});

	function keyObstacles(): Point[] {
		const points: Point[] = [];
		for (const s of avoidedSeries) {
			for (let index = 0; index < xs.length; index += KEY_SAMPLE_STEP) {
				const value = s.values[index];
				if (Number.isFinite(value)) points.push({ x: xs[index], y: onPlot(value), weight: s.opacity ?? 1 });
			}
		}
		for (const handle of handles) points.push({ x: x(handle.frequency), y: y(handle.gain), weight: KEY_HANDLE_WEIGHT });
		for (const peak of peakLabels) points.push({ x: peak.x, y: peak.y, weight: KEY_FILTER_PEAK_WEIGHT });
		return points;
	}

	function keySpans(): Span[] {
		const spans: Span[] = [];
		for (const band of avoidedBands) {
			for (let index = 0; index < xs.length; index += KEY_SAMPLE_STEP) {
				const [upper, lower] = [onPlot(band.upper[index]), onPlot(band.lower[index])];
				if (Number.isFinite(upper) && Number.isFinite(lower)) spans.push({ x: xs[index], top: Math.min(upper, lower), bottom: Math.max(upper, lower), weight: KEY_BAND_WEIGHT * (band.opacity ?? 1) });
			}
		}
		return spans;
	}

	/** In a bottom corner, rows that come and go sit on top, so the rest stay put. */
	const keyFromBottom = $derived(keyCorner.startsWith('bottom'));
	const keyShownRows = $derived(keyFromBottom ? [...passingKeyRows, ...settledKeyRows] : [...settledKeyRows, ...passingKeyRows]);
	const keyLeft = $derived(keyBoxes[keyCorner].left);
	const keyTop = $derived(keyBoxes[keyCorner].top - (keyFromBottom ? passingKeyRows.length * KEY_ROW_HEIGHT : 0));

	/** Level numbers, less any the key or note covers on the left. */
	const uncoveredLevelLabels = $derived.by(() => {
		const covering: { top: number; bottom: number }[] = [];
		if (keyRows.length > 0 && keyCorner.endsWith('left')) covering.push({ top: keyTop, bottom: keyTop + keyShownRows.length * KEY_ROW_HEIGHT });
		if (notes.length > 0 && noteCorner.endsWith('left')) covering.push({ top: noteBoxes[noteCorner].top, bottom: noteBoxes[noteCorner].top + noteBoxes[noteCorner].height });
		return levelLabels.filter(({ y: labelBottom }) => !covering.some((box) => labelBottom > box.top && labelBottom - LEVEL_LABEL_HEIGHT < box.bottom));
	});

	function pointerPosition(event: PointerEvent | WheelEvent, element: Element): [number, number] {
		const box = element.getBoundingClientRect();
		return [event.clientX - box.left, event.clientY - box.top - plotTop];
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

	function pointerDown(event: PointerEvent) {
		if (event.button !== 0) return;
		plotPress = { clientX: event.clientX, clientY: event.clientY, hadPick: selectedSlot !== null || popoverSlot !== null };
		popoverSlot = null;
		onSelect?.(null);
		onPick?.(nearId);
	}

	/** Right-click: a key row, a handle, or a spot on the plot with the line under it. */
	function menuOn(svg: SVGSVGElement) {
		const listener = (event: MouseEvent) => {
			if (!onContextMenu) return;
			const target = event.target as Element;
			const keyRow = target.closest('[data-key-row]');
			if (keyRow) return onContextMenu(event, { kind: 'key', id: keyRow.getAttribute('data-key-row')! });
			const handle = target.closest('[data-slot]');
			if (handle) return onContextMenu(event, { kind: 'handle', slot: Number(handle.getAttribute('data-slot')) });
			const box = svg.getBoundingClientRect();
			const [px, py] = [event.clientX - box.left, event.clientY - box.top - plotTop];
			if (px < 0 || px > plotWidth || py < 0 || py > plotHeight) return;
			onContextMenu(event, { kind: 'plot', frequency: x.invert(px), gain: y.invert(py), lineId: nearId });
		};
		svg.addEventListener('contextmenu', listener);
		return () => svg.removeEventListener('contextmenu', listener);
	}

	function plotClick(event: PointerEvent) {
		if (event.button !== 0) return;
		const press = plotPress;
		plotPress = null;
		if (!onPlotClick || !press || press.hadPick || (event.target as Element).closest('.key, .handle')) return;
		if (Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) >= DRAG_THRESHOLD_PX) return;
		const box = (event.currentTarget as Element).getBoundingClientRect();
		const [px, py] = [event.clientX - box.left, event.clientY - box.top - plotTop];
		if (px < 0 || px > plotWidth || py < 0 || py > plotHeight) return;
		const slot = onPlotClick(x.invert(px), y.invert(py));
		if (slot === null) return;
		onSelect?.(slot);
		popoverSlot = slot;
	}

	function startDrag(event: PointerEvent, handle: Handle) {
		event.stopPropagation();
		// Right-click opens the menu, not a drag.
		if (event.button !== 0) return;
		event.preventDefault();
		(event.currentTarget as Element).setPointerCapture(event.pointerId);
		const [px, py] = pointerPosition(event, (event.currentTarget as SVGGraphicsElement).ownerSVGElement!);
		grabOffset = [px - x(handle.frequency), py - y(handle.gain)];
		dragging = handle.slot;
		dragMoved = false;
		grabStart = { clientX: event.clientX, clientY: event.clientY, frequency: handle.frequency, gain: handle.gain };
		onSelect?.(handle.slot);
	}

	function moveDrag(event: PointerEvent) {
		if (dragging === null) return;
		if (!dragMoved) {
			if (Math.hypot(event.clientX - grabStart.clientX, event.clientY - grabStart.clientY) < DRAG_THRESHOLD_PX) return;
			dragMoved = true;
			popoverSlot = null;
			onHandleDrag?.(dragging, 'start', grabStart.frequency, grabStart.gain);
		}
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
		if (!dragMoved) {
			popoverSlot = slot;
			return;
		}
		dragMoved = false;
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

<figure class="graph" style:max-height="{tallestHeight}px">
	<div class="room" bind:clientWidth={availableWidth} bind:clientHeight={availableHeight}>
	<div class="plot" bind:this={plotElement} style:width="{width}px" style:height="{svgHeight}px">
	<svg class="back" {width} height={svgHeight} aria-hidden="true" style:font-family="var(--font-ui)">
		<rect {width} height={svgHeight} style:fill="var(--surface-0)" />
		<defs>
			<linearGradient id={edgeFadeId} gradientUnits="userSpaceOnUse" x1="0" x2={plotWidth} y1="0" y2="0">
				<stop offset="0" style:stop-color="var(--grid)" stop-opacity="0" />
				<stop offset={edgeFadeShare} style:stop-color="var(--grid)" />
				<stop offset={1 - edgeFadeShare} style:stop-color="var(--grid)" />
				<stop offset="1" style:stop-color="var(--grid)" stop-opacity="0" />
			</linearGradient>
		</defs>
		{#if regionNames}
			<g class="regions" transform="translate(0,{regionTop})" pointer-events="none">
				{#each regions as region, index (region.left)}
					<rect
						x={region.left}
						width={Math.max(region.width - 1, 0)}
						height={REGION_ROW}
						style:fill={region.hovered ? HOVERED_REGION_FILL : 'var(--grid)'}
						fill-opacity={region.hovered ? 1 : REGION_FILLS[index % REGION_FILLS.length]}
					/>
					{#if region.name}
						<text
							x={region.center}
							y={REGION_ROW / 2}
							dy="0.35em"
							text-anchor="middle"
							style:fill={region.hovered ? 'var(--text-main)' : 'var(--text-quiet)'}
							font-size="10"
							font-weight="500"
							letter-spacing="0.1em">{region.name.toUpperCase()}</text
						>
					{/if}
				{/each}
			</g>
		{/if}
		<g transform="translate(0,{plotTop})">
			{#each yTicks as tick (tick)}
				<line x1="0" x2={plotWidth} y1={y(tick)} y2={y(tick)} stroke="url(#{edgeFadeId})" />
			{/each}
			{#each FREQUENCY_GRID.filter((frequency) => frequency > FREQUENCY_RANGE[0] && frequency < FREQUENCY_RANGE[1]) as frequency (frequency)}
				{@const labeled = FREQUENCY_TICKS.includes(frequency)}
				<line x1={x(frequency)} x2={x(frequency)} y1="0" y2={plotHeight} style:stroke={labeled ? 'var(--grid-major)' : 'var(--grid)'} />
			{/each}
			<g class="axis-labels" font-size="11" pointer-events="none" style:font-family="var(--font-numbers)">
				{#each uncoveredLevelLabels as label (label.tick)}
					<text x={AXIS_INSET} y={label.y - 3} style:fill="var(--text-quiet)">{label.text}</text>
				{/each}
				{#each frequencyLabels as label (label.text)}
					<text x={label.x} y={plotHeight - 6} text-anchor={label.anchor} style:fill="var(--text-quiet)">{label.text}</text>
				{/each}
			</g>
			{#if notes.length > 0}
				<g transform="translate({noteBoxes[noteCorner].left},{noteBoxes[noteCorner].top})">
					<GraphNote lines={notes} alignRight={noteCorner.endsWith('right')} bind:width={noteWidth} />
				</g>
			{/if}
		</g>
	</svg>
	<div class="canvases" style:left="0" style:top="{plotTop}px" style:width="{plotWidth}px" style:height="{plotHeight}px">
		{#if liveSpectrum}<LiveSpectrum read={liveSpectrum.read} paused={liveSpectrum.paused} windowSeconds={liveSpectrum.windowSeconds} {x} width={plotWidth} height={plotHeight} />{/if}
		<canvas bind:this={plotCanvas} width={Math.round(plotWidth * pixelRatio)} height={Math.round(plotHeight * pixelRatio)}></canvas>
		{#if plotCanvas && !renderer}
			<p class="no-gpu">This graph needs WebGL 2, which this browser has turned off.</p>
		{/if}
	</div>
	<svg
		class="front"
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
		onpointerup={plotClick}
		{@attach menuOn}
		style:font-family="var(--font-ui)"
	>
		<defs>
			<clipPath id={clipId}><rect x="0" y="0" width={plotWidth} height={plotHeight} /></clipPath>
		</defs>
		<g transform="translate(0,{plotTop})">
			<g clip-path="url(#{clipId})">
			{#each filterShapes as shape (shape.id)}
				<linearGradient id={shape.id} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={shape.peakY} y2={shape.zero}>
					<stop offset="0" style:stop-color="var(--text-main)" stop-opacity={shape.highlighted ? PICKED_FILTER_FILL : FILTER_FILL} />
					<stop offset="1" style:stop-color="var(--text-main)" stop-opacity="0" />
				</linearGradient>
				<linearGradient id="{shape.id}-outline" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={shape.peakY} y2={shape.zero}>
					<stop offset="0" style:stop-color="var(--text-main)" stop-opacity={shape.highlighted ? PICKED_FILTER_OUTLINE : FILTER_OUTLINE} />
					<stop offset="1" style:stop-color="var(--text-main)" stop-opacity="0" />
				</linearGradient>
				<path d={shape.area} fill="url(#{shape.id})" />
				<path d={shape.outline} fill="none" stroke-width={outlineWidth(shape.highlighted)} stroke-linejoin="round" stroke="url(#{shape.id}-outline)" />
			{/each}
			{#each peakLabels as peak, i (i)}
				{#if handles.length === 0}
					<text x={peak.x} y={peak.y + (peak.up ? -5 : 13)} text-anchor="middle" style:fill="var(--text-main)" font-size="11" font-weight="700">
						{peak.label}
					</text>
				{/if}
			{/each}
			</g>
			{#if keyRows.length > 0}
				<g transform="translate({keyLeft},{keyTop})">
					<GraphKey
						rows={keyShownRows}
						openId={openKeyId}
						fromBottom={keyFromBottom}
						bind:width={keyWidth}
						onSwatch={onKeySwatch}
						onName={onKeyName}
						onHover={onKeyHover}
						onRemove={onKeyRemove}
						onPointerOver={() => {
							hoverIndex = null;
							nearId = null;
						}}
					/>
				</g>
			{/if}
			{#each handles as handle (handle.slot)}
				{@const hx = x(handle.frequency)}
				{@const hy = y(Math.max(yDomain[0], Math.min(yDomain[1], handle.gain)))}
				{@const outline = filterOutlineColor(selectedSlot === handle.slot)}
				<g
					class="handle"
					data-slot={handle.slot}
					class:selected={selectedSlot === handle.slot}
					class:idle={handle.idle && selectedSlot !== handle.slot}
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
					ondblclick={() => onHandleDoubleClick?.(handle.slot)}
				>
					<circle r={HANDLE_RADIUS + 8} fill="transparent" />
					<circle
						r={HANDLE_RADIUS}
						stroke-width={outlineWidth(selectedSlot === handle.slot)}
						style:fill={handle.locked ? COLORS.locked : 'var(--surface-0)'}
						style:stroke={outline}
					/>
					<text dy="0.35em" text-anchor="middle" style:fill={handle.locked ? 'var(--surface-0)' : outline} font-size="9" font-weight="700">
						{handle.label}
					</text>
				</g>
			{/each}
			{#if hoverIndex !== null && !dragMoved && frequencies.length > 0}
				{@const hx = x(frequencies[hoverIndex])}
				{@const flip = hx > plotWidth - hoverBoxWidth - 8}
				{@const boxLeft = flip ? hx - 8 - hoverBoxWidth : hx + 8}
				{@const underControls = boxLeft + hoverBoxWidth > plotWidth - controlsWidth}
				<line x1={hx} x2={hx} y1="0" y2={plotHeight} style:stroke="var(--text-quiet)" stroke-width="1" pointer-events="none" />
				<g transform="translate({boxLeft},{underControls ? controlsHeight + 4 : 4})" pointer-events="none">
					<rect width={hoverBoxWidth} height={18 + 15 * (hoverRows.length + labeledBands.length)} rx="4" style:fill="var(--surface-1)" style:stroke="var(--line-strong)" />
					<g bind:this={hoverText}>
						<text x={HOVER_BOX_PADDING} y="14" style:fill="var(--text-main)" font-size="10.5" font-weight="700">
							{frequencyText(frequencies[hoverIndex])}
						</text>
						{#each hoverRows as s, row (s.id)}
							<text x={HOVER_BOX_PADDING} y={29 + 15 * row} style:fill={s.color} font-size="10.5">
								{s.label}: {readout(s.values[hoverIndex] ?? NaN)}
							</text>
						{/each}
						{#each labeledBands as band, row (band.id)}
							{@const middle = (band.upper[hoverIndex] + band.lower[hoverIndex]) / 2}
							<text x={HOVER_BOX_PADDING} y={29 + 15 * (hoverRows.length + row)} style:fill={band.color} font-size="10.5">
								{band.label}: {readout(middle)} +/- {(band.upper[hoverIndex] - middle).toFixed(1)}
							</text>
						{/each}
					</g>
				</g>
			{/if}
		</g>
	</svg>
	{#if handlePopover && selectedHandle && popoverPosition && popoverSlot === selectedHandle.slot}
		<div
			class="handle-popover"
			style:left="{popoverPosition.left}px"
			style:top="{popoverPosition.top}px"
			style:min-width="{POPOVER_MIN_WIDTH}px"
			bind:offsetWidth={popoverWidth}
			bind:offsetHeight={popoverHeight}
		>
			{@render handlePopover(selectedHandle.slot)}
		</div>
	{/if}
	{#if corner}
		<div class="controls" style:top="{plotTop}px" bind:offsetHeight={controlsHeight} bind:offsetWidth={controlsWidth}>{@render corner()}</div>
	{/if}
	</div>
	</div>
</figure>

<style>
	/* The graph takes whatever room its container leaves it, and the plot fills that. */
	.graph {
		flex: 1 1 0;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		margin: 0;
	}
	.room {
		flex: 1 1 0;
		min-height: 0;
		display: grid;
		justify-items: center;
		align-items: start;
		overflow: hidden;
	}
	.plot {
		position: relative;
	}
	.controls {
		position: absolute;
		right: 0;
	}
	svg.front {
		position: absolute;
		inset: 0;
	}
	svg {
		display: block;
		overflow: visible;
		touch-action: pan-y;
		user-select: none;
	}
	.canvases {
		position: absolute;
		pointer-events: none;
	}
	.no-gpu {
		margin: 0;
		padding: 16px;
		color: var(--text-quiet);
	}
	.canvases canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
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
	.handle.idle {
		opacity: var(--idle-opacity);
	}
	.handle.idle:hover {
		opacity: 1;
	}
	/* Drawn like a floating panel, placed by the graph beside the picked handle. */
	/* As wide as its content needs, so nothing in it is ever cut off. Clip rather than hidden,
	   so focusing a field can't scroll the content sideways. */
	.handle-popover {
		position: absolute;
		z-index: 2;
		width: max-content;
		overflow: clip;
		border: 1px solid var(--line-soft);
		border-radius: var(--radius-floating);
		background: var(--surface-1);
		box-shadow: var(--shadow-floating);
	}
</style>
