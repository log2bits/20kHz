// How unsure a curve is, as standard deviations in dB on one shared grid. Errors come in a few
// broad shapes, like a seal leak lowering the whole bass, plus leftover spread that's
// independent from one frequency band to the next. Each source of error, the measurement, a
// conversion between rigs or a guessed DF, is one of these, and independent ones add up.

export interface CurveError {
	/** The whole SD at each point: the shapes and the leftover together. */
	total: number[];
	/** The SD the shapes don't explain. */
	leftover: number[];
	/** Each one standard deviation of its kind of error. */
	shapes: number[][];
}

/** Independent errors together. Variances add, and every shape is kept. Null for none. */
export function addErrors(errors: CurveError[]): CurveError | null {
	const [first] = errors;
	if (!first) return null;
	const rootSumOfSquares = (pick: (error: CurveError) => number[]) =>
		first.total.map((_, index) => Math.sqrt(errors.reduce((sum, error) => sum + pick(error)[index] ** 2, 0)));
	return { total: rootSumOfSquares((error) => error.total), leftover: rootSumOfSquares((error) => error.leftover), shapes: errors.flatMap((error) => error.shapes) };
}

/** The error of `factor` times the curve, like the average of several independent ones. */
export function scaleError(error: CurveError, factor: number): CurveError {
	const scaled = (values: number[]) => values.map((value) => value * factor);
	return { total: scaled(error.total), leftover: scaled(error.leftover), shapes: error.shapes.map(scaled) };
}

/** An error that comes in one shape only, like the gap to a DF the curve may have instead. */
export function shapeError(shape: number[]): CurveError {
	return { total: shape.map(Math.abs), leftover: shape.map(() => 0), shapes: [shape] };
}

/** Far enough out to hold any coverage short of 1, in SDs. */
const MAX_SDS = 10;
const BISECTION_STEPS = 60;

/** How many SDs either side of the middle hold `coverage` of a normal spread, like 1.96 for
 *  0.95. Bisection on the normal's cumulative share, which `erf` gives. */
export function sdsCovering(coverage: number): number {
	if (coverage <= 0) return 0;
	let [low, high] = [0, MAX_SDS];
	for (let step = 0; step < BISECTION_STEPS; step++) {
		const middle = (low + high) / 2;
		if (erf(middle / Math.SQRT2) < coverage) low = middle;
		else high = middle;
	}
	return (low + high) / 2;
}

/** Abramowitz and Stegun 7.1.26, good to 1.5e-7. */
function erf(x: number): number {
	const t = 1 / (1 + 0.3275911 * x);
	const polynomial = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
	return 1 - polynomial * Math.exp(-x * x);
}

/** `typical` resized at each point toward one curve's own `scatter`, a sample SD with
 *  `degreesOfFreedom`, one less than the measurements behind it. The typical error counts as
 *  `typicalWeight` degrees of freedom, so a product measured twice mostly keeps it and one
 *  measured twenty times mostly shows its own spread. Variances pool, and every part of the
 *  error grows or shrinks by the same share at each point, so its shapes keep their form. */
export function pooledError(typical: CurveError, scatter: number[], degreesOfFreedom: number, typicalWeight: number): CurveError {
	const shares = typical.total.map((sd, index) => {
		const pooled = Math.sqrt((typicalWeight * sd ** 2 + degreesOfFreedom * scatter[index] ** 2) / (typicalWeight + degreesOfFreedom));
		return sd > 0 ? pooled / sd : 1;
	});
	const resized = (values: number[]) => values.map((value, index) => value * shares[index]);
	return { total: resized(typical.total), leftover: resized(typical.leftover), shapes: typical.shapes.map(resized) };
}
