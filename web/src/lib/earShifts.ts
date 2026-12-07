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
 *  peaks and not the DF's. */
export function averagedOverShifts(values: readonly number[], shiftSdSteps: readonly number[]): number[] {
	const last = values.length - 1;
	return values.map((value, point) => {
		const sd = shiftSdSteps[point];
		if (sd < SMALLEST_SHIFT_STEPS) return value;
		const reach = Math.ceil(SDS_COVERED * sd);
		let sum = 0;
		let weights = 0;
		for (let step = -reach; step <= reach; step++) {
			const weight = Math.exp(-0.5 * (step / sd) ** 2);
			sum += weight * values[Math.min(last, Math.max(0, point + step))];
			weights += weight;
		}
		return sum / weights;
	});
}
