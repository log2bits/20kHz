// How unsure a curve is, as standard deviations in dB on one shared grid. Errors come in a few
// broad shapes, like a seal leak lowering the whole bass, plus leftover spread that's
// independent from one frequency band to the next. Independent errors add up.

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

/** `error` grown or shrunk by `shares[point]` at each point. Every part of it changes by the same
 *  share there, so its shapes keep their form. */
export function resizedError(error: CurveError, shares: number[]): CurveError {
	const resized = (values: number[]) => values.map((value, index) => value * shares[index]);
	return { total: resized(error.total), leftover: resized(error.leftover), shapes: error.shapes.map(resized) };
}
