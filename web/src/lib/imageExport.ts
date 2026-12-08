// Saves files: a graph's SVG as .svg or .png, and curves as text.

const PNG_SCALE = 2;

function download(url: string, filename: string): void {
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	link.click();
}

/** Saves `text` as `filename`.txt. */
export function saveText(text: string, filename: string): void {
	const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
	download(url, `${filename}.txt`);
	URL.revokeObjectURL(url);
}

/** The CSS variables graphs draw with, which a saved file can't look up. */
const THEME_VARIABLES = [
	'--background',
	'--background-b',
	'--panel',
	'--card',
	'--text',
	'--text-secondary',
	'--muted',
	'--grid',
	'--grid-major',
	'--border',
	'--line',
	'--font-sans',
	'--font-mono',
];

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/** Takes out what's only there on screen, like a key's hover shade and its turned off rows,
 *  then closes the gaps those rows leave. A stack's rows sit `data-stack` pixels apart, and a
 *  stack held from the bottom keeps its last row where it was. */
function tidyForSaving(layer: Element): void {
	for (const stack of layer.querySelectorAll('[data-stack]')) {
		const step = Number(stack.getAttribute('data-stack'));
		const rowCount = stack.querySelectorAll(':scope > [data-stack-row]').length;
		stack.querySelectorAll(':scope > [data-leave-out]').forEach((row) => row.remove());
		const rows = [...stack.querySelectorAll(':scope > [data-stack-row]')];
		const offset = stack.getAttribute('data-stack-from') === 'bottom' ? (rowCount - rows.length) * step : 0;
		rows.forEach((row, index) => row.setAttribute('transform', `translate(0,${offset + index * step})`));
	}
	layer.querySelectorAll('[data-leave-out]').forEach((element) => element.remove());
}

/** A graph's layers as one SVG, bottom first. Its SVG layers go in as they are, and each canvas
 *  goes in as a picture of what it shows, where it sits. A saved file can't look up the theme's
 *  CSS variables, so their values are copied onto its root. */
function flattened(plot: HTMLElement): { text: string; width: number; height: number } {
	const flat = document.createElementNS(SVG_NAMESPACE, 'svg');
	const box = plot.getBoundingClientRect();
	const computed = getComputedStyle(document.documentElement);
	flat.setAttribute('xmlns', SVG_NAMESPACE);
	flat.setAttribute('width', String(box.width));
	flat.setAttribute('height', String(box.height));
	flat.setAttribute('style', THEME_VARIABLES.map((name) => `${name}: ${computed.getPropertyValue(name).trim()};`).join(' '));
	for (const layer of plot.querySelectorAll(':scope > svg, canvas')) {
		if (layer instanceof HTMLCanvasElement) {
			const place = layer.getBoundingClientRect();
			const image = document.createElementNS(SVG_NAMESPACE, 'image');
			image.setAttribute('x', String(place.left - box.left));
			image.setAttribute('y', String(place.top - box.top));
			image.setAttribute('width', String(place.width));
			image.setAttribute('height', String(place.height));
			image.setAttribute('href', layer.toDataURL('image/png'));
			flat.append(image);
		} else {
			const group = document.createElementNS(SVG_NAMESPACE, 'g');
			group.setAttribute('style', layer.getAttribute('style') ?? '');
			group.append(...[...layer.childNodes].map((node) => node.cloneNode(true)));
			tidyForSaving(group);
			flat.append(group);
		}
	}
	return { text: new XMLSerializer().serializeToString(flat), width: box.width, height: box.height };
}

/** Saves a graph's layers, in `plot`, as `filename`.svg. */
export function saveSvg(plot: HTMLElement, filename: string): void {
	const url = URL.createObjectURL(new Blob([flattened(plot).text], { type: 'image/svg+xml' }));
	download(url, `${filename}.svg`);
	URL.revokeObjectURL(url);
}

/** Saves a graph's layers, in `plot`, as `filename`.png. */
export async function savePng(plot: HTMLElement, filename: string): Promise<void> {
	const { text, width, height } = flattened(plot);
	const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
	const image = new Image();
	image.src = url;
	await image.decode();
	const canvas = document.createElement('canvas');
	canvas.width = width * PNG_SCALE;
	canvas.height = height * PNG_SCALE;
	const context = canvas.getContext('2d')!;
	context.scale(PNG_SCALE, PNG_SCALE);
	context.drawImage(image, 0, 0);
	URL.revokeObjectURL(url);
	download(canvas.toDataURL('image/png'), `${filename}.png`);
}
