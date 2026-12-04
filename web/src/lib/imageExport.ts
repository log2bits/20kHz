// Saves a graph's SVG as an .svg or .png file.

const PNG_SCALE = 2;

function download(url: string, filename: string): void {
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	link.click();
}

function svgText(svg: SVGSVGElement): string {
	const copy = svg.cloneNode(true) as SVGSVGElement;
	copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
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
