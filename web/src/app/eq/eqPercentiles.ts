// The headphone's sound percentile before the EQ and with it, scored the way the library scores
// products, so the EQ screen can say how much the EQ moves it among its kind.

import { resample } from '../../lib/curveMath';
import { deviceMode } from '../../lib/deviceMode.svelte';
import type { Library } from '../../lib/library.svelte';
import type { Scores } from '../../lib/scores.svelte';
import type { Studio } from '../../lib/studio.svelte';

export function eqPercentiles(library: Library, studio: Studio, scores: Scores): { before: number; after: number } | null {
	const kind = deviceMode.headphoneKind;
	const measurement = library.measurement;
	const frequencies = studio.report?.frequencies ?? studio.preview?.frequencies;
	if (!kind || !measurement || !studio.curves || !frequencies) return null;
	const measured = library.compensatedValuesOf(measurement);
	if (!measured) return null;
	const eq = resample(frequencies, studio.curves.eq);
	const before = scores.ofCurve(measured, kind);
	const after = scores.ofCurve(
		measured.map((value, point) => value + eq[point]),
		kind,
	);
	return before === null || after === null ? null : { before, after };
}
