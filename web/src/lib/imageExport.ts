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

/** The CSS variables graphs draw with. A saved file can't look them up, so their values are
 *  copied onto its root. */
const THEME_VARIABLES = [
	'--background',
	'--panel',
	'--card',
	'--text',
	'--text-secondary',
	'--muted',
	'--faint',
	'--grid',
	'--border',
	'--before',
	'--after',
	'--center',
	'--locked',
	'--series-1',
	'--series-2',
	'--series-3',
	'--series-4',
	'--curve-1',
	'--curve-2',
	'--curve-3',
	'--curve-4',
	'--curve-5',
	'--curve-6',
	'--curve-7',
	'--curve-8',
	'--font-sans',
];

function svgText(svg: SVGSVGElement): string {
	const copy = svg.cloneNode(true) as SVGSVGElement;
	copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
	const computed = getComputedStyle(document.documentElement);
	const values = THEME_VARIABLES.map((name) => `${name}: ${computed.getPropertyValue(name).trim()};`).join(' ');
	copy.setAttribute('style', `${values} ${copy.getAttribute('style') ?? ''}`);
	return new XMLSerializer().serializeToString(copy);
}

export function saveSvg(svg: SVGSVGElement, filename: string): void {
	const url = URL.createObjectURL(new Blob([svgText(svg)], { type: 'image/svg+xml' }));
	download(url, `${filename}.svg`);
	URL.revokeObjectURL(url);
}

export async function savePng(svg: SVGSVGElement, filename: string): Promise<void> {
	const url = URL.createObjectURL(new Blob([svgText(svg)], { type: 'image/svg+xml' }));
	const image = new Image();
	image.src = url;
	await image.decode();
	const canvas = document.createElement('canvas');
	canvas.width = svg.width.baseVal.value * PNG_SCALE;
	canvas.height = svg.height.baseVal.value * PNG_SCALE;
	const context = canvas.getContext('2d')!;
	context.scale(PNG_SCALE, PNG_SCALE);
	context.drawImage(image, 0, 0);
	URL.revokeObjectURL(url);
	download(canvas.toDataURL('image/png'), `${filename}.png`);
}
