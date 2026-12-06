// What a headphone most likely measures like, from a measurement of it and what the database
// knows. One measurement is the product plus measurement spread: the unit, the rig, the seat.
// Products of a kind differ from their average by some covariance, and measurements of one
// product differ by another. Given both, the likeliest product is the average plus the share
// of the measurement's difference from it that's product: between (between + within)^-1. Where
// products differ a lot and measurements agree, that's nearly all of it. In an IEM's treble,
// where measurements of one product disagree almost as much as products do, it's less, so an
// EQ fit to the estimate does less there. Averaging n measurements cuts the within part by n.

/** A covariance as a few shapes plus independent leftover spread, all in dB on one grid. */
export interface LowRankSpread {
	/** The whole SD at each point: the shapes and the leftover together. */
	total: number[];
	/** The SD the shapes don't explain. */
	leftover: number[];
	/** Each one standard deviation of its kind of variation. */
	shapes: number[][];
}

export interface ResponseModel {
	/** The typical product of the kind, compensated in its reference domain and leveled. */
	mean: number[];
	/** How products differ from the typical one. */
	between: LowRankSpread;
	/** How one measurement differs from its product's average. */
	within: LowRankSpread;
}

/** Keeps the covariance invertible where every spread is tiny, in dB squared. The packer
 *  levels with the same floor. */
const MIN_VARIANCE_DB2 = 0.01;

/** The likeliest response of the product behind `compensated`, an average of
 *  `measurementCount` measurements in the model's reference domain. Its level is the measurement's. */
export function estimatedResponse(compensated: number[], model: ResponseModel, measurementCount: number): number[] {
	const { mean, between, within } = model;
	const withinScale = 1 / Math.sqrt(measurementCount);
	const diagonal = mean.map((_, point) => Math.max(MIN_VARIANCE_DB2, between.leftover[point] ** 2 + (within.leftover[point] * withinScale) ** 2));
	const shapes = [...between.shapes, ...within.shapes.map((shape) => shape.map((value) => value * withinScale))];
	// A measurement's level is arbitrary, so it's matched to the mean first, weighting each
	// point by how sure it is.
	const variances = diagonal.map((value, point) => value + shapes.reduce((sum, shape) => sum + shape[point] ** 2, 0));
	const weights = variances.map((variance) => 1 / variance);
	const offset = compensated.reduce((sum, value, point) => sum + (value - mean[point]) * weights[point], 0) / weights.reduce((sum, weight) => sum + weight, 0);
	const difference = compensated.map((value, point) => value - mean[point] - offset);
	const pulled = timesSpread(between, solveLowRank(diagonal, shapes, difference));
	return mean.map((value, point) => value + offset + pulled[point]);
}

/** `spread`'s covariance times `vector`. */
function timesSpread(spread: LowRankSpread, vector: number[]): number[] {
	const result = vector.map((value, point) => spread.leftover[point] ** 2 * value);
	for (const shape of spread.shapes) {
		const along = dot(shape, vector);
		shape.forEach((value, point) => (result[point] += value * along));
	}
	return result;
}

/** Solves (diag(diagonal) + shapes^T shapes) x = vector by the Woodbury identity, so only a
 *  matrix the size of the shape count gets factored. */
function solveLowRank(diagonal: number[], shapes: number[][], vector: number[]): number[] {
	const scaled = (values: number[]) => values.map((value, point) => value / diagonal[point]);
	const scaledShapes = shapes.map(scaled);
	const small = shapes.map((row, i) => shapes.map((_, j) => dot(row, scaledShapes[j]) + (i === j ? 1 : 0)));
	const along = choleskySolve(
		small,
		shapes.map((shape) => dot(shape, scaled(vector))),
	);
	const remaining = vector.map((value, point) => value - shapes.reduce((sum, shape, k) => sum + shape[point] * along[k], 0));
	return scaled(remaining);
}

/** Solves `matrix` x = `vector` for a symmetric positive definite matrix. */
function choleskySolve(matrix: number[][], vector: number[]): number[] {
	const size = vector.length;
	const lower = matrix.map(() => new Array<number>(size).fill(0));
	for (let i = 0; i < size; i++) {
		for (let j = 0; j <= i; j++) {
			let sum = matrix[i][j];
			for (let k = 0; k < j; k++) sum -= lower[i][k] * lower[j][k];
			lower[i][j] = i === j ? Math.sqrt(Math.max(sum, Number.MIN_VALUE)) : sum / lower[j][j];
		}
	}
	const forward = new Array<number>(size).fill(0);
	for (let i = 0; i < size; i++) {
		let sum = vector[i];
		for (let k = 0; k < i; k++) sum -= lower[i][k] * forward[k];
		forward[i] = sum / lower[i][i];
	}
	const result = new Array<number>(size).fill(0);
	for (let i = size - 1; i >= 0; i--) {
		let sum = forward[i];
		for (let k = i + 1; k < size; k++) sum -= lower[k][i] * result[k];
		result[i] = sum / lower[i][i];
	}
	return result;
}

function dot(first: number[], second: number[]): number {
	return first.reduce((sum, value, index) => sum + value * second[index], 0);
}
