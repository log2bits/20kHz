// The Digitize screen's state: the picture, its axis marks, the line's color, the traced line
// with any hand fixes on top, and the curve it makes for the library.

import { resample } from '../curveMath';
import type { LoadedCurve } from '../loading';
import { axesUsable, colorAt, columnsToCurve, gapsOf, traceColumns, TOLERANCES, type Axes, type Color, type Tolerance } from './trace';

export type Tool = 'pick' | 'draw' | 'erase';

export interface Picture {
	name: string;
	url: string;
	data: ImageData;
}

/** New marks start this far into the picture from each side, to be dragged onto grid lines. */
const MARK_INSET = 0.25;
const FIRST_FREQUENCY = 100;
const SECOND_FREQUENCY = 10000;
const FIRST_LEVEL = 10;
const SECOND_LEVEL = -10;
/** The curve is read at this many points an octave, about what review graphs show. */
const POINTS_PER_OCTAVE = 48;
/** The file name's extension, taken off for the curve's name. */
const EXTENSION = /\.[a-z0-9]+$/i;

function startingAxes(width: number, height: number): Axes {
	return {
		frequency: [
			{ pixel: Math.round(width * MARK_INSET), value: FIRST_FREQUENCY },
			{ pixel: Math.round(width * (1 - MARK_INSET)), value: SECOND_FREQUENCY },
		],
		level: [
			{ pixel: Math.round(height * MARK_INSET), value: FIRST_LEVEL },
			{ pixel: Math.round(height * (1 - MARK_INSET)), value: SECOND_LEVEL },
		],
	};
}

async function pictureOf(file: Blob, name: string): Promise<Picture> {
	const bitmap = await createImageBitmap(file);
	const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
	const context = canvas.getContext('2d')!;
	context.drawImage(bitmap, 0, 0);
	return { name, url: URL.createObjectURL(file), data: context.getImageData(0, 0, bitmap.width, bitmap.height) };
}

export class Digitizer {
	picture = $state.raw<Picture | null>(null);
	axes = $state<Axes>(startingAxes(1, 1));
	color = $state<Color | null>(null);
	tolerance = $state<Tolerance>('normal');
	tool = $state<Tool>('pick');
	name = $state('');
	error = $state('');
	/** Hand fixes by column: a y drawn in, or null erased. */
	private fixes = $state.raw(new Map<number, number | null>());

	/** What tracing the color found, before hand fixes. */
	private traced = $derived(this.picture && this.color ? traceColumns(this.picture.data, this.color, TOLERANCES[this.tolerance]) : null);

	readonly columns = $derived.by(() => {
		if (!this.traced) return null;
		if (this.fixes.size === 0) return this.traced;
		return this.traced.map((y, x) => (this.fixes.has(x) ? this.fixes.get(x)! : y));
	});
	readonly gaps = $derived(this.columns ? gapsOf(this.columns) : []);
	readonly ready = $derived(axesUsable(this.axes));

	/** The line as a curve on an even log grid, gaps filled in straight. */
	readonly curve = $derived.by((): { frequencies: number[]; values: number[] } | null => {
		if (!this.columns || !this.ready) return null;
		const traced = columnsToCurve(this.columns, this.axes);
		const order = traced.frequencies.map((_, index) => index).sort((a, b) => traced.frequencies[a] - traced.frequencies[b]);
		const frequencies = order.map((index) => traced.frequencies[index]);
		const values = order.map((index) => traced.values[index]);
		if (frequencies.length < 2) return null;
		const [lowest, highest] = [frequencies[0], frequencies.at(-1)!];
		const count = Math.max(2, Math.round(Math.log2(highest / lowest) * POINTS_PER_OCTAVE) + 1);
		const grid = Array.from({ length: count }, (_, index) => lowest * (highest / lowest) ** (index / (count - 1)));
		return { frequencies: grid, values: resample(frequencies, values, grid) };
	});

	async load(file: Blob, name = 'Pasted graph'): Promise<void> {
		try {
			const picture = await pictureOf(file, name);
			if (this.picture) URL.revokeObjectURL(this.picture.url);
			this.picture = picture;
			this.axes = startingAxes(picture.data.width, picture.data.height);
			this.color = null;
			this.fixes = new Map();
			this.tool = 'pick';
			this.name = name.replace(EXTENSION, '');
			this.error = '';
		} catch {
			this.error = "That file isn't a picture this browser can open.";
		}
	}

	pickColor(x: number, y: number): void {
		if (!this.picture) return;
		this.color = colorAt(this.picture.data, x, y);
		this.fixes = new Map();
	}

	/** Draws the line through each column from `fromX` to `toX`, straight between the two points. */
	draw(fromX: number, fromY: number, toX: number, toY: number): void {
		const fixes = new Map(this.fixes);
		const [start, end] = [Math.round(Math.min(fromX, toX)), Math.round(Math.max(fromX, toX))];
		for (let x = start; x <= end; x++) {
			const share = toX === fromX ? 1 : (x - fromX) / (toX - fromX);
			fixes.set(x, fromY + share * (toY - fromY));
		}
		this.fixes = fixes;
	}

	erase(fromX: number, toX: number): void {
		const fixes = new Map(this.fixes);
		for (let x = Math.round(Math.min(fromX, toX)); x <= Math.round(Math.max(fromX, toX)); x++) fixes.set(x, null);
		this.fixes = fixes;
	}

	clearFixes(): void {
		this.fixes = new Map();
	}

	get hasFixes(): boolean {
		return this.fixes.size > 0;
	}

	asLoadedCurve(): LoadedCurve | null {
		const curve = this.curve;
		if (!curve || !this.picture) return null;
		return {
			curve: {
				frequencies: curve.frequencies,
				values: curve.values,
				meta: { name: this.name || 'Digitized graph', rig: 'other', domain: 'raw', kind: 'over_ear', channel: 'average', coupling: '', source: `Traced from ${this.picture.name}`, measurer: '', date: '' },
				history: [],
			},
			note: `Traced from ${this.picture.name}`,
			warnings: [],
		};
	}
}
