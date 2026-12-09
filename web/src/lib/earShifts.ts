// What most people hear from a headphone, from what the rig heard. A bigger ear puts the
// resonances behind a headphone's peaks and dips lower, a smaller one higher. The rig has one
// ear, so a sharp peak it measured lands somewhere a little different for each listener. The
// EQ is electrical and doesn't move with the ear, so the EQ that suits listeners best on
// average is fit to the measurement averaged over those shifts: a sharp peak becomes the
// lower, wider bump most people hear.
//
// The rest of how ears differ doesn't move features. It adds or takes away the same for any
// headphone, and averaged over listeners it's about zero, so it changes nothing here.

/** Shifts past this many SDs carry under a hundredth of the weight. */
const SDS_COVERED = 3;
/** Below this many grid steps of shift, averaging changes nothing that shows. */
const SMALLEST_SHIFT_STEPS = 0.5;

/** `values` on an evenly log-spaced grid, averaged over shifts with an SD of `shiftSdSteps`
 *  grid steps at each point. Pass a compensated curve, so the shift moves the headphone's own
 *  peaks and not the DF's.
 *
 *  Near an end of the grid, some listeners hear what the rig measured past it, which nobody
 *  measured. Holding the end value there would flatten a treble rolloff, so the curve goes on
 *  along its slope over its last `edgeFitSteps` points instead. */
export function averagedOverShifts(values: readonly number[], shiftSdSteps: readonly number[], edgeFitSteps: number): number[] {
	const valueAt = extended(values, edgeFitSteps);
	const kernels = kernelsFor(shiftSdSteps);
	return values.map((value, point) => {
		const kernel = kernels[point];
		if (!kernel) return value;
		const reach = (kernel.length - 1) / 2;
		let sum = 0;
		for (let step = -reach; step <= reach; step++) sum += kernel[step + reach] * valueAt(point + step);
		return sum;
	});
}

/** Each point's shift weights, summing to 1, or null where the shift is too small to matter.
 *  Kept by table, since every curve drawn uses the same one. */
const kernelsByTable = new WeakMap<readonly number[], (Float64Array | null)[]>();

function kernelsFor(shiftSdSteps: readonly number[]): (Float64Array | null)[] {
	let kernels = kernelsByTable.get(shiftSdSteps);
	if (!kernels) {
		kernels = shiftSdSteps.map((sd) => {
			if (sd < SMALLEST_SHIFT_STEPS) return null;
			const reach = Math.ceil(SDS_COVERED * sd);
			const weights = Float64Array.from({ length: 2 * reach + 1 }, (_, index) => Math.exp(-0.5 * ((index - reach) / sd) ** 2));
			const total = weights.reduce((sum, weight) => sum + weight, 0);
			return weights.map((weight) => weight / total);
		});
		kernelsByTable.set(shiftSdSteps, kernels);
	}
	return kernels;
}

/** Reads `values` at any index, going on past each end along the least squares slope of the
 *  `fitSteps` points nearest it. */
function extended(values: readonly number[], fitSteps: number): (index: number) => number {
	const last = values.length - 1;
	const count = Math.max(2, Math.min(values.length, Math.round(fitSteps)));
	const lowSlope = slopeOf(values.slice(0, count));
	const highSlope = slopeOf(values.slice(values.length - count));
	return (index) => {
		if (index < 0) return values[0] + lowSlope * index;
		if (index > last) return values[last] + highSlope * (index - last);
		return values[index];
	};
}

/** The least squares slope of evenly spaced `values`, per step. */
function slopeOf(values: readonly number[]): number {
	const middle = (values.length - 1) / 2;
	const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
	let covariance = 0;
	let variance = 0;
	values.forEach((value, index) => {
		covariance += (index - middle) * (value - mean);
		variance += (index - middle) ** 2;
	});
	return covariance / variance;
}
