// Mixing colors in OKLab, where equal steps look equally far apart, so a blend from blue to white
// doesn't wash out through a dull gray in the middle the way mixing in sRGB does. Per Bjorn
// Ottosson's matrices. Colors are sRGB with channels from 0 to 1.

export type Rgb = [number, number, number];
type Lab = [number, number, number];

const toLinear = (channel: number) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
const fromLinear = (channel: number) => (channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055);
const clamped = (channel: number) => Math.min(1, Math.max(0, channel));

function toOklab(color: Rgb): Lab {
	const [red, green, blue] = color.map(toLinear);
	const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
	const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
	const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
	return [
		0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short,
		1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short,
		0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short,
	];
}

function fromOklab([lightness, a, b]: Lab): Rgb {
	const long = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const medium = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const short = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
		-1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
		-0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
	].map((channel) => clamped(fromLinear(channel))) as Rgb;
}

/** `from` turned `share` of the way to `to`, mixed in OKLab. */
export function oklabMix(from: Rgb, to: Rgb, share: number): Rgb {
	const start = toOklab(from);
	const end = toOklab(to);
	return fromOklab(start.map((value, index) => value + (end[index] - value) * share) as Lab);
}
