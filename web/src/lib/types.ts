// Mirrors of the eq-core types as serde writes them. Only the fields the UI uses are listed.

import type { CurveError } from './curveError';

export type Rig = 'bk5128' | 'iec711' | 'gras43ag' | 'gras45ca' | 'gras45cc' | 'other';
export type Domain = 'raw' | 'compensated';
export type DeviceKind = 'over_ear' | 'iem';

/** What the EQ does to loudness. The app offers the last two. Free is the core's default. */
export type Volume = 'free' | 'avoid_clipping' | 'keep_volume' | 'unchanged';

export interface CurveMeta {
	name: string;
	rig: Rig;
	domain: Domain;
	kind: DeviceKind;
	channel: 'left' | 'right' | 'average';
	coupling: string;
	source: string;
	measurer: string;
	date: string;
}

export interface Curve {
	frequencies: number[];
	values: number[];
	meta: CurveMeta;
	history: string[];
}

export interface ParseReport {
	format: 'Table' | 'Json';
	decimal_comma: boolean;
	delimiter: string;
	header_lines: number;
	skipped_lines: number;
	columns: { index: number; label: string; kind: string }[];
	frequency_unit: 'hz' | 'k_hz';
	value_unit: 'db' | 'linear' | 'pascal';
	json_path: string | null;
	warnings: string[];
}

export interface Parsed {
	curves: Curve[];
	report: ParseReport;
}

export type FilterType = 'peak' | 'low_shelf' | 'high_shelf' | 'low_pass' | 'high_pass';

export interface Filter {
	type: FilterType;
	frequency: number;
	gain: number;
	q: number;
}

export interface Preset {
	preamp: number;
	filters: Filter[];
}

/** `[min, max]`, `[min, max, step]` or `{values: [...]}`. */
export type ValueRange = number[] | { values: number[] };

export type SlotType = 'peak' | 'low_shelf' | 'high_shelf';

export interface Slot {
	type: SlotType;
	fc: ValueRange;
	gain: ValueRange;
	q: ValueRange;
}

export interface DeviceProfile {
	name: string;
	sample_rate: number;
	preamp: boolean;
	max_boost?: number;
	/** The volume setting that suits it, for software that handles loudness itself. */
	volume?: Volume;
	/** Types any slot may switch to. Missing when every slot's type is fixed. */
	type_choices?: SlotType[];
	/** Keep filters in slot order instead of listing same-limit slots by frequency. */
	keep_order?: boolean;
	/** Where the limits came from and how sure they are. */
	notes?: string;
	slots: Slot[] | (Slot & { count: number });
}

export interface Tolerance {
	base_db: number;
	wide_db: number;
	widen_from_hz: number;
	widen_to_hz: number;
}

export type Goal =
	| { mode: 'target'; target: Curve; tolerance: Tolerance }
	| { mode: 'match'; target: Curve; tolerance: Tolerance }
	| { mode: 'bounds_center'; upper: Curve; lower: Curve }
	| { mode: 'keep_shape'; upper: Curve; lower: Curve };

/** Limits the solver puts on free filters on top of the device's. */
export interface FitLimits {
	peak_q_min: number;
	peak_q_max: number;
	shelf_q_min: number;
	shelf_q_max: number;
	shelf_split_hz: number;
}

/** The most filters of each type a solve may use. Null or missing is no limit. */
export interface TypeLimits {
	peak?: number | null;
	low_shelf?: number | null;
	high_shelf?: number | null;
}

/** How unsure a miss is, in dB SDs: the spread the error shapes leave over, and the shapes
 *  themselves, each one typical error of its kind. */
export interface MissError {
	leftover: Curve;
	shapes: Curve[];
}

/** An error model as the database stores it: the whole SD, the part the shapes leave, and
 *  the shapes, in dB. */
export interface ErrorCurves {
	total: Curve;
	leftover: Curve;
	shapes: Curve[];
}

export interface SolveOptions {
	fit_limits?: FitLimits;
	/** Lets the solver pick each filter's type, for a profile with type choices. */
	free_types?: TypeLimits;
	seed?: number;
	fit_range?: [number, number];
	volume?: Volume;
	band_weight?: number;
	/** Lets the fit ignore misses that look like error in the measurement or the goal. */
	miss_error?: MissError;
}

export interface SolveRequest {
	measurement: Curve;
	compensation: Curve | null;
	/** DF of the rig a raw target or other headphone was measured on. Null: the measurement's. */
	goal_compensation?: Curve | null;
	goal: Goal;
	profile: DeviceProfile;
	options: SolveOptions;
}

export type Stage = 'pursuit' | 'fit' | 'refine' | 'polish' | 'done';

export interface Progress {
	stage: Stage;
	cost: number;
	/** Slot order, so index i is always the same filter. */
	filters: Filter[];
	offset_db: number;
}

/** A pinned filter. The solver keeps it where it is and fits the others around it. */
export interface Lock {
	slot: number;
	frequency: number;
	gain: number;
	q: number;
	/** Held too when the solver picks types. */
	type?: SlotType;
}

export interface ShapeStats {
	outside_percent: number;
	rms_z: number;
	error_sd_db: number;
	error_slope_db_per_decade: number;
}

export interface Report {
	frequencies: number[];
	before: number[];
	after: number[];
	before_unsmoothed: number[];
	after_unsmoothed: number[];
	eq: number[];
	center: number[];
	half_width: number[];
	is_bounds: boolean;
	before_stats: ShapeStats;
	after_stats: ShapeStats;
	offset_before_db: number;
	offset_after_db: number;
	preamp: number;
	max_eq_db: number;
	eq_erb_mean_db: number;
	/** How much louder the EQ with its preamp is on average, in dB. */
	volume_change_db: number;
	filters: FilterReport[];
}

export interface Solution {
	filters: Filter[];
	/** `filters[i]` was solver slot `slot_order[i]`. */
	slot_order: number[];
	preamp: number;
	cost: number;
	continuous_cost: number | null;
	report: Report;
}

export interface Placement {
	profile: DeviceProfile;
	locks: Lock[];
	/** Every slot's filter in slot order, 0 dB where nothing was placed. */
	filters: Filter[];
	warnings: string[];
}

export interface EqCurves {
	eq: number[];
	/** The target or bounds center. */
	center: number[];
	after: number[];
	filters: number[][];
}

/** Curves to draw before there's a goal. */
export interface PreviewRequest {
	measurement: Curve | null;
	compensation: Curve | null;
	sample_rate: number;
	filters: Filter[];
}

export interface Preview {
	frequencies: number[];
	/** The measurement, DF-compensated and leveled to 0 dB from 200 Hz to 2 kHz. */
	before: number[] | null;
	after: number[] | null;
	eq: number[];
	filters: number[][];
}

/** What to add to a curve with one DF off so it reads like the same headphone on the B&K
 *  5128 with the 5128's DF off. */
export interface RigConversion {
	category: 'iem' | 'headphones';
	/** The DF it applies after and the 5128's DF, by id in the DF list. */
	from: string;
	to: string;
	/** Products measured both ways it comes from. Zero when both DFs are for the 5128. */
	products: number;
	curve: Curve;
	/** How far one product's gap is from it, on the display grid. Null when it's exact. */
	uncertainty: CurveError | null;
}

export interface NamedCurve {
	id: string;
	name: string;
	/** Which rig or use it's for. */
	note?: string;
	/** For a DF, how many database measurements take it off, once the database loads. */
	measurements?: number;
	curve: Curve;
}

export interface FilterReport {
	filter: Filter;
	knockout_rms_z: number;
}
