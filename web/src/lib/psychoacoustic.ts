// REW's psychoacoustic smoothing, on any log-spaced frequency grid.

export const PSYCHOACOUSTIC = 'psychoacoustic';

/** REW's psychoacoustic smoothing narrows from 1/3 octave below 100 Hz to 1/6 octave above
 *  1 kHz, closer to how finely the ear hears at each frequency. */
const PSYCHOACOUSTIC_WIDE = { hz: 100, octaves: 1 / 3 };
const PSYCHOACOUSTIC_NARROW = { hz: 1000, octaves: 1 / 6 };
const DB_PER_AMPLITUDE_DECADE = 20;

function psychoacousticWidth(frequency: number): number {
	if (frequency <= PSYCHOACOUSTIC_WIDE.hz) return PSYCHOACOUSTIC_WIDE.octaves;
	if (frequency >= PSYCHOACOUSTIC_NARROW.hz) return PSYCHOACOUSTIC_NARROW.octaves;
	const share = Math.log(frequency / PSYCHOACOUSTIC_WIDE.hz) / Math.log(PSYCHOACOUSTIC_NARROW.hz / PSYCHOACOUSTIC_WIDE.hz);
	return PSYCHOACOUSTIC_WIDE.octaves + share * (PSYCHOACOUSTIC_NARROW.octaves - PSYCHOACOUSTIC_WIDE.octaves);
}

/** Like REW, it takes the cube root of the mean cubed pressure, so a peak counts for more than
 *  a dip of the same size, the way a peak is easier to hear. The window is a triangle as wide as
 *  the octave width at each point, the same shape the fixed octave smoothing uses. */
export function psychoacousticSmooth(values: number[], frequencies: number[]): number[] {
	const positions = frequencies.map(Math.log2);
	const cubedPressure = values.map((value) => 10 ** ((3 * value) / DB_PER_AMPLITUDE_DECADE));
	return values.map((value, index) => {
		if (!Number.isFinite(value)) return value;
		const halfWidth = psychoacousticWidth(frequencies[index]) / 2;
		let weighted = 0;
		let totalWeight = 0;
		for (let other = 0; other < values.length; other++) {
			const distance = Math.abs(positions[other] - positions[index]);
			if (distance >= halfWidth || !Number.isFinite(cubedPressure[other])) continue;
			const weight = 1 - distance / halfWidth;
			weighted += weight * cubedPressure[other];
			totalWeight += weight;
		}
		return (DB_PER_AMPLITUDE_DECADE / 3) * Math.log10(weighted / totalWeight);
	});
}
