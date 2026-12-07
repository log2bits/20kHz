// What a headphone most likely measures like, from a measurement of it and what the database
// knows. One site's measurement is the product plus that site's spread: its units, rig,
// seating and the conversion to the reference rig. At each frequency, products of a kind
// differ from their average by some SD, and sites measuring one product differ by another.
// Given both, the likeliest product is the average plus the share of the measurement's
// difference from it that's product: between^2 / (between^2 + within^2 / n), for the consensus
// of n sites. The share depends only on the frequency and n, never on the curve. An EQ fit to
// the estimate minimizes the expected squared miss, since that's what the solver minimizes.
//
// Each frequency is taken on its own. On held out products, the full covariance between
// frequencies predicted other sites' curves only 0.06 dB better for IEMs and no better for
// headphones, and an earlier low rank version of it pulled a bass-heavy headphone's bass
// down by 2 dB.

export interface ResponseModel {
	/** The typical product of the kind, compensated in its reference domain and leveled. */
	mean: number[];
	/** How much products differ from the typical one, as an SD in dB at each point. */
	betweenSd: number[];
	/** How much one site's view of a product differs from the product, as an SD in dB. */
	withinSd: number[];
}

/** Keeps the share defined where both spreads are tiny, in dB squared. The packer levels with
 *  the same floor. */
export const MIN_VARIANCE_DB2 = 0.01;

/** At each point, the share of the consensus of `siteCount` sites' difference from the
 *  typical product that's the product's own, from 0 to 1. */
export function believedShare(model: ResponseModel, siteCount: number): number[] {
	return model.betweenSd.map((between, point) => {
		const within = model.withinSd[point] ** 2 / siteCount;
		return between ** 2 / Math.max(MIN_VARIANCE_DB2, between ** 2 + within);
	});
}

/** At each point, the SD in dB of the likeliest response for the consensus of `siteCount`
 *  sites: how far the real product may sit from it. Like the share, it depends only on the
 *  frequency and the site count. */
export function estimateSd(model: ResponseModel, siteCount: number): number[] {
	return model.betweenSd.map((between, point) => {
		const within = model.withinSd[point] ** 2 / siteCount;
		return Math.sqrt((between ** 2 * within) / Math.max(MIN_VARIANCE_DB2, between ** 2 + within));
	});
}

/** At each point, the SD in dB of the consensus of `siteCount` sites around the real product,
 *  for a measurement used as it is rather than estimated. */
export function measurementSd(model: ResponseModel, siteCount: number): number[] {
	return model.withinSd.map((within) => within / Math.sqrt(siteCount));
}

/** At each point, the SD in dB of one listener's own unit, seated their way, around the curve
 *  the solver gets. That's the curve's own uncertainty about the product plus one more site's
 *  spread, since the listener's unit and seating are a fresh draw like another site's. It
 *  counts the rig differences between sites too, so it leans high. */
export function ownUnitSd(model: ResponseModel, productSd: number[]): number[] {
	return productSd.map((sd, point) => Math.sqrt(sd ** 2 + model.withinSd[point] ** 2));
}

/** The likeliest response of the product behind `compensated`, the consensus of `siteCount`
 *  sites in the model's reference domain. Its level is the measurement's. */
export function estimatedResponse(compensated: number[], model: ResponseModel, siteCount: number): number[] {
	const { mean } = model;
	const shares = believedShare(model, siteCount);
	// A measurement's level is arbitrary, so it's matched to the mean first, weighting each
	// point by how sure it is.
	const weights = model.betweenSd.map((between, point) => 1 / Math.max(MIN_VARIANCE_DB2, between ** 2 + model.withinSd[point] ** 2 / siteCount));
	const offset = compensated.reduce((sum, value, point) => sum + (value - mean[point]) * weights[point], 0) / weights.reduce((sum, weight) => sum + weight, 0);
	return mean.map((value, point) => value + offset + shares[point] * (compensated[point] - value - offset));
}
