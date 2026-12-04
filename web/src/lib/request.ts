// Turns what the user loaded into a SolveRequest, following the same domain rules as the
// CLI's job files: bounds are always DF-compensated, a target is raw only if the user says
// so, and the other headphone in match mode is in the same domain as the measurement.

import type { Curve, DeviceProfile, FitLimits, Goal, SolveRequest, Tolerance } from './types';

export type GoalMode = 'bounds_center' | 'keep_shape' | 'target' | 'match';

export const GOAL_LABELS: Record<GoalMode, string> = {
	bounds_center: 'Bounds, pull to center',
	keep_shape: 'Bounds, keep shape',
	target: 'Target curve',
	match: 'Match another headphone',
};

/** Matches eq-core's defaults. */
export const DEFAULT_FIT_LIMITS: FitLimits = { peak_q_min: 0.2, peak_q_max: 6, shelf_q_min: 0.4, shelf_q_max: 1, shelf_split_hz: 1000 };

export const DEFAULT_TOLERANCE: Tolerance = { base_db: 1.5, wide_db: 3.0, widen_from_hz: 6000, widen_to_hz: 16000 };

export interface Inputs {
	measurement: Curve | null;
	measurementCompensated: boolean;
	compensation: Curve | null;
	goalMode: GoalMode;
	upper: Curve | null;
	lower: Curve | null;
	target: Curve | null;
	targetIsRaw: boolean;
	/** DF of the rig a raw target or other headphone was measured on. Null: the measurement's rig. */
	targetCompensation: Curve | null;
	profile: DeviceProfile | null;
	fitMaxHz: number;
	zeroMean: boolean;
	seed: number;
	fitLimits: FitLimits;
}

const AUDIBLE_MIN_HZ = 20;

export function withDomain(curve: Curve, domain: Curve['meta']['domain']): Curve {
	return { ...curve, meta: { ...curve.meta, domain } };
}

/** The request, or a list of what's still missing. */
export function buildRequest(inputs: Inputs): { request: SolveRequest } | { missing: string[] } {
	const missing: string[] = [];
	if (!inputs.measurement) missing.push('a measurement');
	if (!inputs.profile) missing.push('a device profile');
	const bounds = inputs.goalMode === 'bounds_center' || inputs.goalMode === 'keep_shape';
	if (bounds && !inputs.upper) missing.push('an upper bound');
	if (bounds && !inputs.lower) missing.push('a lower bound');
	if (!bounds && !inputs.target) missing.push(inputs.goalMode === 'match' ? 'the other headphone' : 'a target');
	if (missing.length > 0 || !inputs.measurement || !inputs.profile) return { missing };

	const measurementDomain = inputs.measurementCompensated ? 'compensated' : 'raw';
	const measurement = withDomain(inputs.measurement, measurementDomain);
	let goal: Goal;
	let goalIsRaw = false;
	if (inputs.goalMode === 'bounds_center' || inputs.goalMode === 'keep_shape') {
		goal = { mode: inputs.goalMode, upper: withDomain(inputs.upper!, 'compensated'), lower: withDomain(inputs.lower!, 'compensated') };
	} else if (inputs.goalMode === 'target') {
		goal = { mode: 'target', target: withDomain(inputs.target!, inputs.targetIsRaw ? 'raw' : 'compensated'), tolerance: DEFAULT_TOLERANCE };
		goalIsRaw = inputs.targetIsRaw;
	} else {
		goal = { mode: 'match', target: withDomain(inputs.target!, measurementDomain), tolerance: DEFAULT_TOLERANCE };
		goalIsRaw = measurementDomain === 'raw';
	}
	return {
		request: {
			measurement,
			compensation: inputs.compensation,
			goal_compensation: goalIsRaw ? inputs.targetCompensation : null,
			goal,
			profile: inputs.profile,
			options: { seed: inputs.seed, fit_range: [AUDIBLE_MIN_HZ, inputs.fitMaxHz], zero_mean: inputs.zeroMean, fit_limits: inputs.fitLimits },
		},
	};
}
