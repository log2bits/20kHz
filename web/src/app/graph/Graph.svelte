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
		/** Drawn with the stacked series next to it and laid over the plot together at one
		 *  opacity, no brighter where they overlap. */
		stacked?: boolean;
		/** Drawn on top with a gap cut around it, like the line under the pointer, so it reads
		 *  through the others. */
		knockout?: boolean;
		/** A gap this many pixels each side, in the plot's own color and as solid as the line,
		 *  cut under it. Lines wider than 1px get one of KNOCKOUT_PX anyway. */
		cutout?: number;
		/** Filled down to 0 dB in its own color, clear at 0 dB and solid at its farthest from it.
		 *  On for every curve but stacked ones, which would pile up. */
		fillToZero?: boolean;
	}

	/** A shaded area between two curves, like a pair of bounds. */
	export interface Band {
		id: string;
		/** What the key and a saved picture call it. */
		label?: string;
		upper: number[];
		lower: number[];
		color: string;
		hidden?: boolean;
		opacity?: number;
	}

	/** One filter's own curve. The graph draws a short piece of it at its handle, and the whole
	 *  thing, filled, while it's picked. */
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
		/** At 0 dB, so it does nothing. Drawn dim. */
		idle: boolean;
	}

	export type DragPhase = 'start' | 'move' | 'end';

	/** One line in the graph's key. Its id is its series' or band's, so the key can stay off it. */
	export interface KeyRow {
		id: string;
		name: string;
		note?: string;
		color: string;
		dashed?: boolean;
		thick?: boolean;
		band?: boolean;
		/** Under 1 for a line that sits back, like one dimmed under a preview. */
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
	import { pressCloses } from '../ui/pressDismiss';
	import { untrack, type Snippet } from 'svelte';
	import GraphKey, { KEY_PANEL_PAD, keyRowsHeight } from './GraphKey.svelte';
	import { MARGIN } from '../ui/geometry';
	import GraphNote, { NOTE_LINE_HEIGHT } from './GraphNote.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import { bestCorner, cornerBox, CORNERS, type Box, type Corner, type Point, type Span } from '../../lib/keyPlacement';
	import { glColor, resolvedColor } from '../../lib/canvasColor';
	import { PlotRenderer, type PlotBand, type PlotLayer, type PlotLine, type PlotScene, type Rgb } from '../../lib/gl/plotRenderer';
	import { theme } from '../../lib/theme.svelte';
	import { FREQUENCY_GRID, FREQUENCY_RANGE, FREQUENCY_TICKS, COLORS, formatFrequency, frequencyScale, levelScale, nearestIndex } from '../../lib/plot';
	import { frequencyText } from '../../lib/numberText';
	import { useFrameControls } from '../shell/frameControls.svelte';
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
		handlePopover,
		onPlotClick,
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
	/** How far the axis numbers sit in from the plot's edges. */
	const AXIS_INSET = 8;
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
	/** Around every curve wider than 1px, the curves under it are cut away this far each side. */
	const KNOCKOUT_PX = 2;
	/** A band is filled like a panel, and its edges are 1px lines in the panel outline color,
	 *  drawn under the curves. Highlighted from the key, its edges are this color and this much
	 *  wider. */
	const BAND_FILL = 'var(--panel-1)';
	const BAND_EDGE = 'var(--panel-ring)';
	const BAND_EDGE_WIDTH = 1;
	const HIGHLIGHTED_BAND_EDGE = 'var(--text-main)';
	const HIGHLIGHTED_BAND_EXTRA_WIDTH = 0.5;
	/** Lines are drawn this far past the plot's edges at most, so a wild value stays drawable. */
	const OFF_PLOT_DB = 50;
	const DEFAULT_LINE_WIDTH = 2.6;
	/** Below this many pixels a region's name is left out rather than overlap its neighbors. */
	const HANDLE_RADIUS = 8;
	/** Level lines are this many dB apart, the first that leaves at least MIN_LEVEL_LINE_PX between them. */
	const LEVEL_STEPS_DB = [5, 10, 20, 40];
	const MIN_LEVEL_LINE_PX = 24;
	const MIN_PLOT_WIDTH = 10;
	const MIN_PLOT_HEIGHT = 160;
	/** The plot fills its room, but on a tall, narrow window it stops at this width per height,
	 *  past which the curves' slopes look too steep to read. */
	const MIN_WIDTH_PER_HEIGHT = 1;
	/** Filters smaller than this (dB) aren't drawn. */
	const MIN_FILTER_DB = 0.1;
	/** A filter that isn't picked shows only this long a piece of its curve, measured along the
	 *  line, centered on its handle, so it marks where the filter sits without crossing the graph. */
	const FILTER_STUB_PX = 80;
	/** How solid a curve's fill down to 0 dB is at its farthest from 0 dB. */
	const CURVE_FILL = 0.35;
	/** Every filter's line and handle look like a Library preview's measurements closest to its
	 *  average. Those are drawn at about 0.7 but as thin, crowded lines, so on screen they read
	 *  as the preview color at about half; the filters are drawn at that. A gap is cut around the line like the
	 *  curves get; the curves are drawn after it, so they cut through it. The picked filter is
	 *  only wider and drawn edge to edge. The canvas takes the color and opacity apart, since it
	 *  can't read a color-mix of variables; the handles, drawn by the page, take the mix. */
	const FILTER_COLOR = 'var(--preview)';
	const FILTER_OPACITY = 0.5;
	const FILTER_DISC = `color-mix(in srgb, ${FILTER_COLOR} ${FILTER_OPACITY * 100}%, var(--surface-0))`;
	const FILTER_OUTLINE_WIDTH = 1.5;
	const PICKED_FILTER_OUTLINE_WIDTH = 2;
	/** A handle is a solid disc in its filter's outline color, with a gap this wide around it. */
	const HANDLE_GAP = 2;
	/** The reading sits this far from the dot on the line, beside it and above it. */
	const READOUT_GAP = 12;
	const READOUT_HEIGHT = 24;
	const DOT_RADIUS = 4.5;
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
	/** The line under the pointer. It lights up and is read out, and when lines are pickable a
	 *  click picks it. */
	let nearId = $state<string | null>(null);
	/** The handle held by the pointer, if any. */
	let dragging = $state<number | null>(null);
	/** Whether the held handle has moved yet. Until it does, it's a click, which only selects. */
	let dragMoved = $state(false);
	/** The handle whose panel is open. Only a click opens it, never a drag. */
	let popoverSlot = $state<number | null>(null);
	/** Where a press on the plot began, and whether a handle was picked or a panel was open then.
	 *  A click that only closes a handle's panel, or any other panel or menu, doesn't add anything. */
	let plotPress: { clientX: number; clientY: number; hadPick: boolean } | null = null;
	let grabStart: { clientX: number; clientY: number; frequency: number; gain: number } = { clientX: 0, clientY: 0, frequency: 0, gain: 0 };
	let readoutWidth = $state(0);
	/** Pointer minus handle position at the grab, so a handle grabbed off-center doesn't jump. */
	let grabOffset: [number, number] = [0, 0];

	/** Room the region strip takes above or below the plot. */
	/** Nothing sits above or below the plot. */
	const plotTop = 0;
	const bottomSpace = 0;
	const plotWidth = $derived(Math.max(MIN_PLOT_WIDTH, Math.floor(availableWidth)));
	const plotHeight = $derived(Math.round(Math.max(MIN_PLOT_HEIGHT, Math.min(availableHeight - plotTop - bottomSpace, plotWidth / MIN_WIDTH_PER_HEIGHT))));
	const width = $derived(plotWidth);
	const svgHeight = $derived(plotTop + plotHeight + bottomSpace);
	/** The most height the graph uses at this width. Capped there, whatever sits under the
	 *  graph moves up against it instead of leaving a gap. */
	const tallestHeight = $derived(Math.ceil(plotTop + Math.max(MIN_PLOT_HEIGHT, plotWidth / MIN_WIDTH_PER_HEIGHT) + bottomSpace));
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
			layers: layersOf(colorOf),
			levelScale: { top: yDomain[1], pixelsPerDb: plotHeight / (yDomain[1] - yDomain[0]), lowest: yDomain[0] - OFF_PLOT_DB, highest: yDomain[1] + OFF_PLOT_DB },
		};
	}

	const gridFrequencies = FREQUENCY_GRID.filter((frequency) => frequency > FREQUENCY_RANGE[0] && frequency < FREQUENCY_RANGE[1]);
	const gridXs = $derived(gridFrequencies.map((frequency) => x(frequency)));

	/** Bands' fills and edges, then the curves over them, then the lines that stand out on top
	 *  of everything. */
	function layersOf(colorOf: (color: string) => Rgb): PlotLayer[] {
		const { under, top } = seriesLines(colorOf);
		// The fill is opaque, so it would hide the grid: it carries the grid itself.
		const grid = { xs: gridXs, ys: yTicks.map((tick) => y(tick)), color: colorOf(BAND_EDGE) };
		const fills: PlotBand[] = visibleBands.map((band) => ({ xs, uppers: band.upper.map(onPlot), lowers: band.lower.map(onPlot), color: colorOf(BAND_FILL), opacity: band.opacity ?? 1, grid }));
		const zero = y(0);
		const seriesFills: PlotBand[] = visibleSeries
			.filter((each) => each.fillToZero ?? !each.stacked)
			.map((each) => {
				const faded = highlightId !== null && each.id !== highlightId;
				const uppers = each.values.map(onPlot);
				const reach = uppers.reduce((most, upper) => (Number.isFinite(upper) ? Math.max(most, Math.abs(upper - zero)) : most), 0);
				return { xs, uppers, lowers: uppers.map(() => zero), color: colorOf(each.color), opacity: (faded ? OTHERS_WHILE_HIGHLIGHTED : 1) * (each.opacity ?? 1) * CURVE_FILL, fade: { zero, reach } };
			});
		const filterColor = colorOf(FILTER_COLOR);
		const background = colorOf('var(--surface-0)');
		// Filters sit over the bands and under the curves, each with a gap cut around it, the
		// picked one's last so it's whole.
		const ordered = [...filterShapes.filter((shape) => !shape.highlighted), ...filterShapes.filter((shape) => shape.highlighted)];
		const filterOutlines: PlotLine[] = ordered.flatMap((shape) => {
			const width = outlineWidth(shape.highlighted);
			const outline = { xs: shape.xs, levels: shape.levels, color: filterColor, opacity: FILTER_OPACITY, width, dash: 0, stacked: false };
			return [{ ...outline, color: background, opacity: 1, width: width + 2 * KNOCKOUT_PX }, outline];
		});
		return [
			{ bands: [...fills, ...seriesFills], lines: [...bandEdges(colorOf), ...filterOutlines, ...under] },
			{ bands: [], lines: top },
		];
	}

	/** A 1px line along each edge of each band, in the panel outline color, under the curves. */
	function bandEdges(colorOf: (color: string) => Rgb): PlotLine[] {
		return visibleBands.flatMap((band) =>
			[band.upper, band.lower].map((levels) => {
				const highlighted = band.id === highlightId;
				return {
					xs,
					levels,
					color: colorOf(highlighted ? HIGHLIGHTED_BAND_EDGE : BAND_EDGE),
					opacity: band.opacity ?? 1,
					width: BAND_EDGE_WIDTH + (highlighted ? HIGHLIGHTED_BAND_EXTRA_WIDTH : 0),
					dash: 0,
					stacked: false,
				};
			}),
		);
	}

	/** The curves, and apart from them the ones that stand out on top of everything. */
	function seriesLines(colorOf: (color: string) => Rgb): { under: PlotLine[]; top: PlotLine[] } {
		const lines = visibleSeries
			.filter((series) => series.values.length === frequencies.length)
			.map((series) => {
				const standsOut = series.id === nearId || series.id === pickedId || series.id === highlightId;
				const faded = highlightId !== null && series.id !== highlightId;
				return {
					id: series.id,
					xs,
					levels: series.values,
					color: colorOf(series.color),
					opacity: faded ? OTHERS_WHILE_HIGHLIGHTED * (series.opacity ?? 1) : standsOut ? 1 : (series.opacity ?? 1),
					width: (series.width ?? DEFAULT_LINE_WIDTH) + (standsOut ? PICKED_EXTRA_WIDTH : 0),
					dash: series.dash ?? 0,
					stacked: (series.stacked ?? false) && !standsOut,
					// A stacked line under the pointer comes out of its stack to sit just above it.
					lifted: Boolean(series.stacked) && standsOut,
					cutout: series.cutout,
				};
			});
		const lifted = lines.filter((line) => line.lifted);
		const rest = lines.filter((line) => !line.lifted);
		const afterStack = rest.reduce((after, line, index) => (line.stacked ? index + 1 : after), 0);
		const ordered = [...rest.slice(0, afterStack), ...lifted, ...rest.slice(afterStack)];
		// Every curve but the 1px ones, unless they ask for it like a preview's crowd, sits on a
		// wider line of the plot's own color, so it cuts through the ones drawn before it with a
		// gap each side. The gap is
		// as solid as the curve, so a faded curve cuts faintly. The line under the pointer, one
		// highlighted and any marked to, are drawn last, so they cut through everything.
		const onTop = (line: (typeof ordered)[number]) => line.id === nearId || line.id === highlightId || knockoutIds.has(line.id);
		const background = colorOf('var(--surface-0)');
		const cutOut = (line: (typeof ordered)[number], always: boolean): PlotLine[] => {
			const gap = always ? KNOCKOUT_PX : (line.cutout ?? (!line.stacked && line.width > 1 ? KNOCKOUT_PX : 0));
			return gap > 0 ? [{ ...line, color: background, opacity: always ? 1 : line.opacity, dash: 0, stacked: false, width: line.width + 2 * gap }, line] : [line];
		};
		return { under: ordered.filter((line) => !onTop(line)).flatMap((line) => cutOut(line, false)), top: ordered.filter(onTop).flatMap((line) => cutOut(line, true)) };
	}
	const visibleSeries = $derived(series.filter((s) => !s.hidden));
	const knockoutIds = $derived(new Set(visibleSeries.filter((s) => s.knockout).map((s) => s.id)));
	/** The line under the pointer and where on it the pointer is, for its dot and reading. */
	const reading = $derived.by(() => {
		if (hoverIndex === null || nearId === null || dragMoved) return null;
		const line = visibleSeries.find((s) => s.id === nearId);
		const value = line?.values[hoverIndex];
		if (!line || value === undefined || !Number.isFinite(value)) return null;
		return { line, value, frequency: frequencies[hoverIndex], x: x(frequencies[hoverIndex]), y: y(value) };
	});
	/** Beside the dot and above it, or on the other side of it near the plot's right or top. */
	const readoutPlace = $derived.by(() => {
		if (!reading) return null;
		const fitsRight = reading.x + READOUT_GAP + readoutWidth <= plotWidth;
		const fitsAbove = reading.y - READOUT_GAP - READOUT_HEIGHT >= 0;
		return {
			left: fitsRight ? reading.x + READOUT_GAP : reading.x - READOUT_GAP - readoutWidth,
			top: plotTop + (fitsAbove ? reading.y - READOUT_GAP - READOUT_HEIGHT : reading.y + READOUT_GAP),
		};
	});
	/** A saved picture can't look up CSS variables, so the reading's swatch color is looked up. */
	const readoutColor = $derived.by(() => {
		void theme.current;
		const style = getComputedStyle(document.documentElement);
		return (color: string) => resolvedColor(color, style);
	});
	/** Set on each element rather than in CSS, so a saved image draws them the same. */
	const outlineWidth = (picked: boolean) => (picked ? PICKED_FILTER_OUTLINE_WIDTH : FILTER_OUTLINE_WIDTH);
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
	/** A filter's own curve. Picked, it runs edge to edge. Otherwise it's a short piece around
	 *  its handle. */
	function filterShape(thin: ThinLine, index: number) {
		const values = thin.values;
		let peak = 0;
		values.forEach((value, i) => {
			if (Math.abs(value) > Math.abs(values[peak])) peak = i;
		});
		const peakSize = Math.abs(values[peak] ?? 0);
		if (peakSize < MIN_FILTER_DB) return null;
		const highlighted = thin.highlighted ?? false;
		const handle = handles.find((candidate) => candidate.label === thin.label);
		const centerX = handle ? x(handle.frequency) : xs[peak];
		const line = highlighted ? { xs, levels: values } : stubOf(values, centerX);
		return { index, xs: line.xs, levels: line.levels, highlighted };
	}
	/** The piece of a curve FILTER_STUB_PX long on screen, half each way from `centerX`, with its
	 *  ends cut partway between grid points so every stub is the same length however steep. */
	function stubOf(values: number[], centerX: number): { xs: number[]; levels: number[] } {
		const at = (i: number) => [xs[i], onPlot(values[i])] as const;
		const between = (i: number, j: number, t: number) => ({ x: xs[i] + (xs[j] - xs[i]) * t, level: values[i] + (values[j] - values[i]) * t });
		// Where the center falls: between grid points `low` and `low + 1`.
		let low = 0;
		while (low < xs.length - 2 && xs[low + 1] < centerX) low++;
		const t = xs[low + 1] === xs[low] ? 0 : Math.max(0, Math.min(1, (centerX - xs[low]) / (xs[low + 1] - xs[low])));
		const center = between(low, low + 1, t);
		const walk = (step: 1 | -1) => {
			const points: { x: number; level: number }[] = [];
			let from = center;
			let left = FILTER_STUB_PX / 2;
			for (let i = step === 1 ? low + 1 : low; i >= 0 && i < xs.length; i += step) {
				if (!Number.isFinite(values[i])) break;
				const [px, py] = at(i);
				const length = Math.hypot(px - from.x, py - onPlot(from.level));
				if (length >= left) {
					const share = length === 0 ? 0 : left / length;
					points.push({ x: from.x + (px - from.x) * share, level: from.level + (values[i] - from.level) * share });
					break;
				}
				left -= length;
				from = { x: px, level: values[i] };
				points.push(from);
			}
			return points;
		};
		const points = [...walk(-1).reverse(), center, ...walk(1)];
		return { xs: points.map((point) => point.x), levels: points.map((point) => point.level) };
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

	/** The key's panel sits a margin in from the plot's edges, like the frame's floating
	 *  buttons, so at the top its first row lines up with them. Along the bottom it stays clear
	 *  of the frequency numbers. */
	const FREQUENCY_LABELS_HEIGHT = 24;
	const KEY_INSETS = {
		left: MARGIN + KEY_PANEL_PAD.x,
		right: MARGIN + KEY_PANEL_PAD.x,
		top: MARGIN + KEY_PANEL_PAD.y,
		bottom: FREQUENCY_LABELS_HEIGHT + KEY_PANEL_PAD.y,
	};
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
	const keySize = $derived({ width: keyWidth, height: keyRowsHeight(settledKeyRows.length) });
	const keyBoxes = $derived(cornerBoxes(keySize));

	let noteWidth = $state(0);
	let noteCorner = $state<Corner>('bottom-left');
	const noteBoxes = $derived(cornerBoxes({ width: noteWidth, height: notes.length * NOTE_LINE_HEIGHT }));

	/** How tall the controls on the top right corner are, which that corner's key or note goes under. */
	let ownControlsHeight = $state(0);
	let ownControlsWidth = $state(0);
	/** The frame's floating buttons over the top right, when this graph has none of its own. */
	const frameControls = useFrameControls();
	const controlsHeight = $derived(corner ? ownControlsHeight : Math.max(0, (frameControls?.reach ?? 0) - plotTop));
	const controlsWidth = $derived(corner ? ownControlsWidth : (frameControls?.span ?? 0));

	function cornerBoxes(size: { width: number; height: number }): Record<Corner, Box> {
		const plot = { width: plotWidth, height: plotHeight };
		const belowControls = { ...KEY_INSETS, top: KEY_INSETS.top + controlsHeight };
		// Along the top, anything that would reach the floating buttons goes under them.
		const reachesControls = KEY_INSETS.left + size.width + KEY_INSETS.right > plotWidth - controlsWidth;
		const insetsAt = (corner: Corner) => (corner === 'top-right' || (corner === 'top-left' && reachesControls) ? belowControls : KEY_INSETS);
		return Object.fromEntries(CORNERS.map((each) => [each, cornerBox(each, size, plot, insetsAt(each))])) as Record<Corner, Box>;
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
	const keyTop = $derived(keyBoxes[keyCorner].top - (keyFromBottom ? keyRowsHeight(keyShownRows.length) - keyRowsHeight(settledKeyRows.length) : 0));

	/** Level numbers, less any the key or note covers on the left. */
	const uncoveredLevelLabels = $derived.by(() => {
		const covering: { top: number; bottom: number }[] = [];
		if (keyRows.length > 0 && keyCorner.endsWith('left')) covering.push({ top: keyTop - KEY_PANEL_PAD.y, bottom: keyTop + keyRowsHeight(keyShownRows.length) + KEY_PANEL_PAD.y });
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
		nearId = hoverIndex !== null && dragging === null ? nearestSeries(hoverIndex, py) : null;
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
		plotPress = { clientX: event.clientX, clientY: event.clientY, hadPick: selectedSlot !== null || pressCloses(event) };
		popoverSlot = null;
		onSelect?.(null);
		onPick?.(nearId);
	}

	// A handle's panel closed some other way, like its X, is closed here too, so the next click
	// on the plot adds a filter again.
	$effect(() => {
		if (selectedSlot === null) popoverSlot = null;
	});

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
		// Only the main button drags.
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
		<g transform="translate(0,{plotTop})">
			{#each yTicks as tick (tick)}
				<line x1="0" x2={plotWidth} y1={y(tick)} y2={y(tick)} style:stroke="var(--grid)" />
			{/each}
			{#each gridFrequencies as frequency (frequency)}
				<line x1={x(frequency)} x2={x(frequency)} y1="0" y2={plotHeight} style:stroke="var(--grid)" />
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
		{#if liveSpectrum}<LiveSpectrum read={liveSpectrum.read} paused={liveSpectrum.paused} windowSeconds={liveSpectrum.windowSeconds} eqChanges={liveSpectrum.eqChanges} eqResponse={liveSpectrum.eqResponse} {x} width={plotWidth} height={plotHeight} />{/if}
		<canvas bind:this={plotCanvas} width={Math.round(plotWidth * pixelRatio)} height={Math.round(plotHeight * pixelRatio)}></canvas>
		{#if plotCanvas && !renderer}
			<p class="no-gpu">This graph needs WebGL 2, which this browser has turned off.</p>
		{/if}
	</div>
	{#if keyRows.length > 0 && keyWidth > 0}
		<div
			class="key-panel"
			style:left="{keyLeft - KEY_PANEL_PAD.x}px"
			style:top="{plotTop + keyTop - KEY_PANEL_PAD.y}px"
			style:width="{keyWidth + 2 * KEY_PANEL_PAD.x}px"
			style:height="{keyRowsHeight(keyShownRows.length) + 2 * KEY_PANEL_PAD.y}px"
		></div>
	{/if}
	<svg
		class="front"
		{width}
		height={svgHeight}
		role="img"
		aria-label={title}
		class:over-line={onPick && nearId !== null}
		onpointermove={hover}
		onpointerleave={() => {
			hoverIndex = null;
			nearId = null;
		}}
		onpointerdown={pointerDown}
		onpointerup={plotClick}
		style:font-family="var(--font-ui)"
	>
		<defs>
			<clipPath id={clipId}><rect x="0" y="0" width={plotWidth} height={plotHeight} /></clipPath>
			<clipPath id="{clipId}-disc"><circle r={HANDLE_RADIUS} /></clipPath>
		</defs>
		<g transform="translate(0,{plotTop})">
			<g clip-path="url(#{clipId})">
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
						litId={nearId}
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
				<!-- A handle's disc is its filter's line color, so the two read as one. -->
				{@const outline = FILTER_DISC}
				<g
					class="handle"
					data-slot={handle.slot}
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
					ondblclick={() => onHandleDoubleClick?.(handle.slot)}
				>
					<circle r={HANDLE_RADIUS + 8} fill="transparent" />
					<circle r={HANDLE_RADIUS + HANDLE_GAP / 2} stroke-width={HANDLE_GAP} style:fill={outline} style:stroke="var(--surface-0)" />
					<!-- A rim light like a picked button's: the disc in the rim color, then again 1px lower,
					     leaving a crescent 1px thick at the top that thins away down the sides. -->
					<g clip-path="url(#{clipId}-disc)">
						<circle r={HANDLE_RADIUS} style:fill="var(--handle-rim)" />
						<circle cy="1" r={HANDLE_RADIUS} style:fill={outline} />
					</g>
					<text dy="0.35em" text-anchor="middle" style:fill="var(--text-main)" font-size="9" font-weight="700">
						{handle.label}
					</text>
				</g>
			{/each}
			{#if reading}
				<circle cx={reading.x} cy={reading.y} r={DOT_RADIUS} style:fill={reading.line.color} style:stroke="var(--surface-0)" stroke-width="3" pointer-events="none" />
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
	{#if reading && readoutPlace}
		<div class="readout" bind:offsetWidth={readoutWidth} style:left="{readoutPlace.left}px" style:top="{readoutPlace.top}px">
			<Swatch color={readoutColor(reading.line.color)} dashed={(reading.line.dash ?? 0) > 0} />
			<span class="numbers reading-value">{readout(reading.value)} dB</span>
			<span class="numbers reading-frequency">{frequencyText(reading.frequency)}</span>
		</div>
	{/if}
	{#if corner}
		<div class="controls" style:top="{plotTop}px" bind:offsetHeight={ownControlsHeight} bind:offsetWidth={ownControlsWidth}>{@render corner()}</div>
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
	/* The key's floating panel, over the lines and under the key's names. */
	.key-panel {
		position: absolute;
		border-radius: var(--radius-control);
		background: var(--surface-1);
		box-shadow: var(--edge), var(--shadow-floating);
		pointer-events: none;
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
		padding: var(--group);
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
	/* Placed by the graph beside the picked handle. What's in it is the floating panel. As
	   wide as its content needs, so nothing in it is ever cut off. */
	/* The reading of the line under the pointer: a small pill beside its dot, a level-1 floating
	   piece like the key. */
	.readout {
		position: absolute;
		z-index: 1;
		height: calc(var(--control) - 2 * var(--pill-inset));
		display: flex;
		align-items: center;
		gap: var(--icon-gap);
		padding: 0 var(--icon-gap);
		border-radius: var(--radius-pill);
		background: var(--surface-1);
		box-shadow: var(--edge), var(--shadow-floating);
		font-size: var(--size-caption);
		white-space: nowrap;
		pointer-events: none;
	}
	.reading-value {
		font-weight: 600;
	}
	.reading-frequency {
		color: var(--text-quiet);
	}
	.handle-popover {
		position: absolute;
		z-index: 2;
		width: max-content;
		border: 0;
	}
</style>
