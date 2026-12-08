// The GPU can't read CSS variables or color names, so a graph color like var(--curve-3), or a
// mix of variables, is looked up, then turned into numbers by a one-pixel canvas.

const VARIABLES = /var\((--[\w-]+)\)/g;

/** A color as a canvas takes it, with each variable in it looked up in `style`. */
export function resolvedColor(color: string, style: CSSStyleDeclaration): string {
	return color.trim().replace(VARIABLES, (_, name: string) => style.getPropertyValue(name).trim());
}

let probe: CanvasRenderingContext2D | null = null;
const CHANNEL_MAX = 255;
const known = new Map<string, [number, number, number]>();

/** A resolved color's red, green and blue, from 0 to 1. */
export function glColor(color: string): [number, number, number] {
	const found = known.get(color);
	if (found) return found;
	probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
	if (!probe) return [0, 0, 0];
	probe.clearRect(0, 0, 1, 1);
	probe.fillStyle = color;
	probe.fillRect(0, 0, 1, 1);
	const [red, green, blue] = probe.getImageData(0, 0, 1, 1).data;
	const channels: [number, number, number] = [red / CHANNEL_MAX, green / CHANNEL_MAX, blue / CHANNEL_MAX];
	known.set(color, channels);
	return channels;
}
