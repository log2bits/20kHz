// Canvases can't read CSS variables, so a graph color like var(--curve-3) is looked up before
// it's drawn with. Painting pixels also needs it as numbers, which a one-pixel canvas reads back.

const VARIABLE = /^var\((--[\w-]+)\)$/;

/** A color as a canvas takes it, with a variable looked up in `style`. */
export function resolvedColor(color: string, style: CSSStyleDeclaration): string {
	const variable = VARIABLE.exec(color.trim());
	return variable ? style.getPropertyValue(variable[1]).trim() : color;
}

let probe: CanvasRenderingContext2D | null = null;

/** A resolved color's red, green and blue, from 0 to 255. */
export function colorChannels(color: string): [number, number, number] {
	probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
	if (!probe) return [0, 0, 0];
	probe.clearRect(0, 0, 1, 1);
	probe.fillStyle = color;
	probe.fillRect(0, 0, 1, 1);
	const [red, green, blue] = probe.getImageData(0, 0, 1, 1).data;
	return [red, green, blue];
}
