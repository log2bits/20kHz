// How much worse the fit gets with one filter switched off, from the solver's report.

import type { Studio } from '../../lib/studio.svelte';
import type { Filter } from '../../lib/types';

/** Knockouts below this change in rms z read as a dash. */
const NEGLIGIBLE_KNOCKOUT = 0.005;
const SAME_FREQUENCY_HZ = 0.01;
const SAME_GAIN_DB = 0.001;

/** The report can list filters in another order, so they're matched up by value. */
export function knockoutText(studio: Studio, filter: Filter): string {
	const match = studio.report?.filters.find((entry) => Math.abs(entry.filter.frequency - filter.frequency) < SAME_FREQUENCY_HZ && Math.abs(entry.filter.gain - filter.gain) < SAME_GAIN_DB);
	const rise = match?.knockout_rms_z ?? null;
	return rise === null || rise < NEGLIGIBLE_KNOCKOUT ? '-' : `+${rise.toFixed(2)}`;
}
