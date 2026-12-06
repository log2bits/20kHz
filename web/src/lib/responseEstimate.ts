// What a headphone most likely measures like, from a measurement of it and what the database
// knows. One measurement is the product plus measurement spread: the unit, the rig, the seat.
// At each frequency, products of a kind differ from their average by some SD, and
// measurements of one product differ by another. Given both, the likeliest product is the
// average plus the share of the measurement's difference from it that's product:
// between^2 / (between^2 + within^2 / n), for an average of n measurements. Where products
// differ a lot and measurements agree, that's nearly all of it. In the treble, where
// measurements of one product disagree almost as much as products do, it's less, so an EQ
// fit to the estimate does less there.
//
// Each frequency is taken on its own. With the correlations between frequencies, a few broad
// shapes stood in for how products differ, and anything a real product did outside them
// counted as measurement spread. That pulled a bass-heavy headphone's whole bass down by 2 dB.

export interface ResponseModel {
	/** The typical product of the kind, compensated in its reference domain and leveled. */
	mean: number[];
	/** How much products differ from the typical one, as an SD in dB at each point. */
	betweenSd: number[];
	/** How much measurements of one product differ from its average, as an SD in dB. */
	withinSd: number[];
}

/** Keeps the share defined where both spreads are tiny, in dB squared. The packer levels with
 *  the same floor. */
const MIN_VARIANCE_DB2 = 0.01;

/** At each point, the share of an average of `measurementCount` measurements' difference from
 *  the typical product that's the product's own, from 0 to 1. */
export function believedShare(model: ResponseModel, measurementCount: number): number[] {
	return model.betweenSd.map((between, point) => {
		const within = model.withinSd[point] ** 2 / measurementCount;
		return between ** 2 / Math.max(MIN_VARIANCE_DB2, between ** 2 + within);
	});
}

/** The likeliest response of the product behind `compensated`, an average of
 *  `measurementCount` measurements in the model's reference domain. Its level is the measurement's. */
export function estimatedResponse(compensated: number[], model: ResponseModel, measurementCount: number): number[] {
	const { mean } = model;
	const shares = believedShare(model, measurementCount);
	// A measurement's level is arbitrary, so it's matched to the mean first, weighting each
	// point by how sure it is.
	const weights = model.betweenSd.map((between, point) => 1 / Math.max(MIN_VARIANCE_DB2, between ** 2 + model.withinSd[point] ** 2 / measurementCount));
	const offset = compensated.reduce((sum, value, point) => sum + (value - mean[point]) * weights[point], 0) / weights.reduce((sum, weight) => sum + weight, 0);
	return mean.map((value, point) => value + offset + shares[point] * (compensated[point] - value - offset));
}
