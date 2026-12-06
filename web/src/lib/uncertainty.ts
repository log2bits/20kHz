// How unsure each curve on the graph is, built from independent parts: the measurement's own
// error when it's a measurement, the error of its conversion to the 5128, and the gap to the
// other DFs it might have when its DF was guessed. The EQ fits within the measurement's error
// and the goal's together.

import { addErrors, pooledError, scaleError, shapeError, type CurveError } from './curveError';
import { DISPLAY_GRID, levelOf, resample, shift } from './curveMath';
import type { Library, LibraryItem } from './library.svelte';
import type { Curve, CurveMeta, ErrorCurves, MissError } from './types';

const ERROR_META: CurveMeta = { name: 'Error', rig: 'other', domain: 'compensated', kind: 'over_ear', channel: 'average', coupling: '', source: '', measurer: '', date: '' };

/** How many measurements' worth the typical error counts for against a product's own scatter.
 *  Measurement spread comes from thousands of products, so it's a firm guess, but products do
 *  differ, like a loose fit spreading more in the bass. */
const TYPICAL_ERROR_WEIGHT = 4;

/** Error curves from the database, on the display grid. */
export function errorOnGrid(curves: ErrorCurves): CurveError {
	const onGrid = (curve: Curve) => resample(curve.frequencies, curve.values);
	return { total: onGrid(curves.total), leftover: onGrid(curves.leftover), shapes: curves.shapes.map(onGrid) };
}

/** An error as the solver takes it. */
export function missError(error: CurveError): MissError {
	const curve = (values: number[]): Curve => ({ frequencies: [...DISPLAY_GRID], values, meta: ERROR_META, history: [] });
	return { leftover: curve(error.leftover), shapes: error.shapes.map(curve) };
}

/** Everything that makes an item unsure. `asMeasurement` gives it measurement error even when
 *  it isn't marked measured, since anything the EQ fits is treated as one. */
export function errorOf(library: Library, item: LibraryItem, asMeasurement: boolean): CurveError | null {
	const parts: CurveError[] = [];
	const kind = library.kindOf(item);
	const measurementError = kind ? library.measurementErrors[kind === 'iem' ? 'iem' : 'headphones'] : undefined;
	if (item.average) {
		// A product's measurements say how much it spreads, but a few say it loosely, so their
		// scatter pools with the typical error. Sites measure independently, so their average
		// is surer by the root of how many there are. A conversion's error is the product's
		// own, so averaging doesn't shrink it, but it only applies to the converted share.
		const { scatter, measurements, sites } = item.average;
		const own = measurementError ? pooledError(measurementError, scatter, measurements - 1, TYPICAL_ERROR_WEIGHT) : { total: scatter, leftover: scatter, shapes: [] };
		parts.push(scaleError(own, 1 / Math.sqrt(sites)));
		for (const { df, count } of item.average.converted) {
			const uncertainty = kind ? library.conversionAfter(df, kind)?.uncertainty : null;
			if (uncertainty) parts.push(scaleError(uncertainty, count / measurements));
		}
		return addErrors(parts);
	}
	if (measurementError && (asMeasurement || item.measured)) parts.push(measurementError);
	const conversion = library.isConverted(item) ? library.conversionOf(item) : null;
	if (conversion?.uncertainty) parts.push(conversion.uncertainty);
	if (kind && item.dfGuesses.length > 0 && item.df === item.dfStatus?.df) parts.push(...dfGuessErrors(library, item, kind));
	return addErrors(parts);
}

/** Each DF the guesser also thought likely, as an error shaped like the gap between the
 *  curve drawn with it and with the DF picked, as likely as the guesser said. */
function dfGuessErrors(library: Library, item: LibraryItem, kind: Curve['meta']['kind']): CurveError[] {
	const convert = library.convertToReference && item.convert;
	// No DF, for already compensated, isn't in the list, so it comes out as zero.
	const dfValues = (df: string) => {
		const curve = library.compensationCurve(df, kind, convert);
		return curve ? resample(curve.frequencies, curve.values) : DISPLAY_GRID.map(() => 0);
	};
	const picked = dfValues(item.df);
	return item.dfGuesses
		.filter((guess) => guess.df !== item.df)
		.map((guess) => {
			const other = dfValues(guess.df);
			// Leveled like every drawn curve, since the EQ sets its own level.
			const gap = picked.map((value, index) => value - other[index]);
			return shapeError(shift(gap, -levelOf(gap)).map((value) => Math.sqrt(guess.probability) * value));
		});
}
