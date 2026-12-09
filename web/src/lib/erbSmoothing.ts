// ERB smoothing, like the core's: a Gaussian 1 ERB wide at half height on Glasberg and Moore's
// ERB-number axis, averaged in power. An ERB is how wide the ear's own filter is at each
// frequency, about 1/6 octave at 3 kHz and a whole octave at 30 Hz, so detail finer than that
// blurs together for a listener.

const ERB_WIDTH = 1;
const FWHM_PER_SIGMA = 2.3548;
/** Weights past this many sigma are too small to matter. */
const CUTOFF_SIGMA = 4;
const DB_PER_POWER_DECADE = 10;

export function erbNumber(frequency: number): number {
	return 21.4 * Math.log10((4.37 * frequency) / 1000 + 1);
}

/** Each point's weights over its neighbors, packed: point `i` reads `weights` from
 *  `offsets[i]`, for the points from `firsts[i]` on. */
interface Kernel {
	firsts: Int32Array;
	offsets: Int32Array;
	weights: Float64Array;
}

/** Kernels by grid. Every curve on a grid shares one, and hundreds get smoothed at once. */
const kernels = new WeakMap<readonly number[], Kernel>();

function kernelFor(frequencies: readonly number[]): Kernel {
	const kept = kernels.get(frequencies);
	if (kept) return kept;
	const axis = frequencies.map(erbNumber);
	const last = axis.length - 1;
	const sigma = ERB_WIDTH / FWHM_PER_SIGMA;
	// Each point stands for the stretch of ERB axis around it, so an uneven grid still averages fairly.
	const spacing = axis.map((_, index) => {
		const before = axis[Math.max(index, 1)] - axis[Math.max(index, 1) - 1];
		const after = axis[Math.min(index + 1, last)] - axis[Math.min(index + 1, last) - 1];
		return (before + after) / 2;
	});
	const firsts = new Int32Array(axis.length);
	const offsets = new Int32Array(axis.length + 1);
	const weights: number[] = [];
	for (let index = 0; index <= last; index++) {
		let first = index;
		while (first > 0 && (axis[index] - axis[first - 1]) / sigma <= CUTOFF_SIGMA) first--;
		firsts[index] = first;
		offsets[index] = weights.length;
		for (let other = first; other <= last; other++) {
			const distance = (axis[other] - axis[index]) / sigma;
			if (distance > CUTOFF_SIGMA) break;
			weights.push(Math.exp(-0.5 * distance * distance) * spacing[other]);
		}
	}
	offsets[axis.length] = weights.length;
	const kernel = { firsts, offsets, weights: Float64Array.from(weights) };
	kernels.set(frequencies, kernel);
	return kernel;
}

/** `values` at `frequencies`, sorted, smoothed by 1 ERB. Empty points stay empty and don't count. */
export function erbSmoothed(values: number[], frequencies: number[]): number[] {
	const { firsts, offsets, weights } = kernelFor(frequencies);
	const power = Float64Array.from(values, (value) => 10 ** (value / DB_PER_POWER_DECADE));
	return values.map((value, index) => {
		if (!Number.isFinite(value)) return value;
		let weighted = 0;
		let total = 0;
		const first = firsts[index];
		for (let tap = offsets[index]; tap < offsets[index + 1]; tap++) {
			const other = power[first + tap - offsets[index]];
			if (!Number.isFinite(other)) continue;
			weighted += weights[tap] * other;
			total += weights[tap];
		}
		return DB_PER_POWER_DECADE * Math.log10(weighted / total);
	});
}
