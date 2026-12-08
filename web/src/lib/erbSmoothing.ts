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

/** `values` at `frequencies`, sorted, smoothed by 1 ERB. Empty points stay empty and don't count. */
export function erbSmoothed(values: number[], frequencies: number[]): number[] {
	const axis = frequencies.map(erbNumber);
	const sigma = ERB_WIDTH / FWHM_PER_SIGMA;
	const power = values.map((value) => 10 ** (value / DB_PER_POWER_DECADE));
	// Each point stands for the stretch of ERB axis around it, so an uneven grid still averages fairly.
	const spacing = axis.map((_, index) => {
		const before = axis[Math.max(index, 1)] - axis[Math.max(index, 1) - 1];
		const after = axis[Math.min(index + 1, axis.length - 1)] - axis[Math.min(index + 1, axis.length - 1) - 1];
		return (before + after) / 2;
	});
	return values.map((value, index) => {
		if (!Number.isFinite(value)) return value;
		let weighted = 0;
		let total = 0;
		for (let other = 0; other < values.length; other++) {
			const distance = (axis[other] - axis[index]) / sigma;
			if (Math.abs(distance) > CUTOFF_SIGMA || !Number.isFinite(power[other])) continue;
			const weight = Math.exp(-0.5 * distance * distance) * spacing[other];
			weighted += weight * power[other];
			total += weight;
		}
		return DB_PER_POWER_DECADE * Math.log10(weighted / total);
	});
}
