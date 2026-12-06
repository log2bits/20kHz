// How unsure a measurement is. Every measurement of a kind carries the same error: how far
// measurements of one headphone disagree across sites, measured separately for IEMs and for
// headphones. The fit allows for it as an error model with shapes, sized at each frequency to
// hold the chosen share of the real spread there. The graph shades the real spread itself.

import { addErrors, resizedError, type CurveError } from './curveError';
import { DISPLAY_GRID, resample } from './curveMath';
import { densityTable, halfWidthCovering, type DensityTable, type ErrorDistribution } from './errorDistribution';
import type { DatabaseSpread } from './database.svelte';
import type { Library, LibraryItem } from './library.svelte';
import type { Curve, CurveMeta, MissError } from './types';

const ERROR_META: CurveMeta = { name: 'Error', rig: 'other', domain: 'compensated', kind: 'over_ear', channel: 'average', coupling: '', source: '', measurer: '', date: '' };
/** The shade's levels are this far apart, in dB. Fine enough that it never looks stepped. */
const DENSITY_BIN_DB = 0.05;

export interface MeasurementError {
	/** For the fit: one SD at each point, split into shapes and leftover. */
	error: CurveError;
	/** Where the truth sits against a measurement, as it really spreads. */
	distribution: ErrorDistribution;
	/** The same, as a density on even levels, for the graph's shade. */
	densities: DensityTable;
	/** The error the fit allows for, per coverage, worked out once each. */
	covering: Map<number, CurveError>;
}

/** A spread from the database, on the display grid. */
export function measurementErrorOnGrid(spread: DatabaseSpread): MeasurementError {
	const onGrid = (curve: Curve) => resample(curve.frequencies, curve.values);
	const error = { total: onGrid(spread.error.total), leftover: onGrid(spread.error.leftover), shapes: spread.error.shapes.map(onGrid) };
	const quantileCurves = spread.quantiles.map(onGrid);
	const distribution = { shares: spread.shares, quantiles: DISPLAY_GRID.map((_, point) => quantileCurves.map((curve) => curve[point])) };
	return { error, distribution, densities: densityTable(distribution, DENSITY_BIN_DB), covering: new Map() };
}

/** An error as the solver takes it. */
export function missError(error: CurveError): MissError {
	const curve = (values: number[]): Curve => ({ frequencies: [...DISPLAY_GRID], values, meta: ERROR_META, history: [] });
	return { leftover: curve(error.leftover), shapes: error.shapes.map(curve) };
}

/** The error an item carries: its kind's, when it's a measurement. `asMeasurement` gives it
 *  that even when it isn't marked measured, since anything the EQ fits is treated as one. */
export function measurementErrorOf(library: Library, item: LibraryItem, asMeasurement: boolean): MeasurementError | null {
	if (!asMeasurement && !item.measured) return null;
	const kind = library.kindOf(item);
	return (kind && library.measurementErrors[kind === 'iem' ? 'iem' : 'headphones']) || null;
}

/** What the fit allows for between the measurement and the goal: each one's error, as wide at
 *  each point as holds `coverage` of its real spread there. Independent, so they add. */
export function fitError(errors: (MeasurementError | null)[], coverage: number): CurveError | null {
	if (coverage <= 0) return null;
	return addErrors(errors.filter((each) => each !== null).map((each) => covering(each, coverage)));
}

function covering(measurementError: MeasurementError, coverage: number): CurveError {
	const found = measurementError.covering.get(coverage);
	if (found) return found;
	const { error, distribution } = measurementError;
	const shares = error.total.map((sd, point) => (sd > 0 ? halfWidthCovering(distribution, point, coverage) / sd : 0));
	const sized = resizedError(error, shares);
	measurementError.covering.set(coverage, sized);
	return sized;
}
