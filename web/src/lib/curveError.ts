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
