// Turns the curves picked in the EQ panel into a SolveRequest. Each curve carries its own DF:
// with one it's raw and loses that DF, without one it's taken as already compensated.

import type { Curve, DeviceProfile, FitLimits, Goal, SolveRequest, Tolerance, TypeLimits, Volume } from './types';
import { slotsOf } from './profileEdit';
import { DISPLAY_GRID } from './curveMath';

/** The app's choices. Free is the CLI's old default and isn't offered. */
export type AppVolume = Exclude<Volume, 'free'>;

/** Where volume starts, unless the software asks for its own. */
export const DEFAULT_VOLUME: AppVolume = 'avoid_clipping';

export const VOLUME_LABELS: Record<AppVolume, string> = {
	keep_volume: 'Keep the volume the same',
	avoid_clipping: 'Avoid clipping',
	unchanged: 'Do nothing',
};

/** What each volume mode does, with and without a preamp. */
export const VOLUME_HINTS: Record<AppVolume, { preamp: string; none: string }> = {
	avoid_clipping: {
		preamp: "The preamp takes the EQ's highest point down to 0 dB.",
		none: 'No preamp, so the filters only cut.',
	},
	keep_volume: {
		preamp: 'The preamp makes up what the filters add or take away.',
		none: 'No preamp, so the filters are fitted to average 0 dB.',
	},
	unchanged: {
		preamp: 'The preamp stays at 0 dB, so boosts can clip.',
		none: 'Boosts can clip.',
	},
};

/** Matches eq-core's defaults. */
export const DEFAULT_FIT_LIMITS: FitLimits = { peak_q_min: 0.2, peak_q_max: 6, shelf_q_min: 0.4, shelf_q_max: 1, shelf_split_hz: 1000 };

/** The prototype's hand-made band, for when nothing is known about the spread. */
export const DEFAULT_TOLERANCE: Tolerance = { base_db: 1.5, wide_db: 3.0, widen_from_hz: 6000, widen_to_hz: 16000 };

export interface Inputs {
	measurement: Curve | null;
	/** The DF of the rig the measurement was made on. Null when it's already compensated. */
	measurementDf: Curve | null;
	target: Curve | null;
	/** The DF of the target's rig. Null when it's already compensated. */
	goalDf: Curve | null;
	profile: DeviceProfile | null;
	fitMinHz: number;
	fitMaxHz: number;
	volume: AppVolume;
	seed: number;
	fitLimits: FitLimits;
	/** How many of each type the solver may use, when the device lets it pick. */
	typeLimits: Required<TypeLimits>;
	/** The SD on the display grid of what no EQ takes out. Null when nothing is known about it,
	 *  and the prototype's hand-made band stands in. */
	spread: number[] | null;
}

export function withDomain(curve: Curve, domain: Curve['meta']['domain']): Curve {
	return { ...curve, meta: { ...curve.meta, domain } };
}

/** The request, or a list of what's still missing. */
export function buildRequest(inputs: Inputs): { request: SolveRequest } | { missing: string[] } {
	const missing: string[] = [];
	if (!inputs.measurement) missing.push('a measurement');
	if (!inputs.profile) missing.push('a device profile');
	else if (slotsOf(inputs.profile).length === 0) missing.push('some filters');
	if (!inputs.target) missing.push('a target');
	if (missing.length > 0 || !inputs.measurement || !inputs.profile || !inputs.target) return { missing };

	const measurement = withDomain(inputs.measurement, inputs.measurementDf ? 'raw' : 'compensated');
	// Match smooths the target like the measurement, so two measured headphones compare fairly.
	// A target curve is already smooth, so it hardly changes.
	const tolerance: Tolerance = inputs.spread ? { frequencies: [...DISPLAY_GRID], sd_db: inputs.spread } : DEFAULT_TOLERANCE;
	const goal: Goal = { mode: 'match', target: withDomain(inputs.target, inputs.goalDf ? 'raw' : 'compensated'), tolerance };
	return {
		request: {
			measurement,
			compensation: inputs.measurementDf,
			goal_compensation: inputs.goalDf,
			goal,
			profile: inputs.profile,
			options: {
				seed: inputs.seed,
				fit_range: [inputs.fitMinHz, inputs.fitMaxHz],
				volume: inputs.volume,
				fit_limits: inputs.fitLimits,
				free_types: inputs.profile.type_choices?.length ? inputs.typeLimits : undefined,
			},
		},
	};
}
