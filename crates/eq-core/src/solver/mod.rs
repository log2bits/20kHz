//! Fits a device profile's filters so a measurement lands on a target.
//!
//! Error is measured in fit widths, `z = (response + eq + offset - center) / fit_width`. A
//! hand-made ramp tolerance is its own fit width, so a wide band (treble) is corrected gently.
//! A spread worked out from data fits every frequency alike, at its RMS, since error no EQ can
//! remove doesn't change which EQ is best (`tolerance.rs` has the math). The level offset is
//! alignment, not EQ, and is fitted freely. See `cost.rs` for every term of the cost.
//!
//! A solve runs in stages, and `solve_watched` reports each step so a UI can animate it:
//!
//! 1. Pursuit: matching pursuit picks filters one at a time from a dictionary of shapes,
//!    refitting every gain after each pick (`pursuit.rs`).
//! 2. Fit: bounded Levenberg-Marquardt with an exact Jacobian moves every frequency, gain
//!    and Q at once (`lm.rs`).
//! 3. Refine: basin hopping frees weak or crowded filters, reseeds them where the fit is
//!    worst, and keeps any improvement, until rounds stop paying off (`search.rs`).
//! 4. Polish: steps 1 to 3 run on a 160-point grid. The polish refits on the full grid,
//!    then the answer is snapped to the device's grid if it has one.
//!
//! Every random draw comes from the seed, so results are reproducible.
//!
//! `Solver` runs the same stages one small step at a time, so a browser can yield between
//! steps, stop early, or throw a solve away when the user drags a filter. `Refitter` is the
//! quick LM used while a filter is dragged. Locked filters stay where the user put them.

mod cost;
mod import;
mod lm;
mod preview;
mod problem;
mod pursuit;
mod quantize;
mod report;
mod rng;
mod search;
mod stepper;
mod tolerance;

pub use import::{place_preset, Placement};
pub use preview::{preview, Preview, PreviewRequest};
use problem::Problem;
pub use report::{FilterReport, Report, ShapeStats};
pub use stepper::{EqCurves, Refitter, Solver};
pub use tolerance::Tolerance;

use crate::curve::Curve;
use crate::filter::Filter;
use crate::grid::interp_log;
use crate::parse::preset::{ParsedPreset, Preset};
use crate::profile::{DeviceProfile, SlotType};
use crate::smoothing::Smoothing;
use serde::{Deserialize, Serialize};
use std::ops::ControlFlow;

/// What the EQ should aim for. Curves must be in the same domain as the measurement once DF
/// compensation is applied: a curve marked `Domain::Raw` gets the DF subtracted, one marked
/// `Domain::Compensated` is used as is.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "mode")]
pub enum Goal {
	/// Fit to a target curve, within a tolerance.
	Target { target: Curve, tolerance: Tolerance },
	/// Make headphone A sound like headphone B. B gets the same smoothing as A.
	Match { target: Curve, tolerance: Tolerance },
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct TrebleQCap {
	pub from_hz: f64,
	pub max_q: f64,
}

/// Cost weights. `None` in `SolveOptions` gets the defaults.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Regularization {
	/// Scale of the |gain|^gain_power cost per filter.
	pub gain: f64,
	/// Below 1 the gain cost is concave, so one bigger filter beats several small ones.
	/// A linear cost made a comb of filters in the prototype.
	pub gain_power: f64,
	/// Pulls Q toward the slot's minimum. 0.01 pinned every filter at the Q floor and made them
	/// stack.
	pub q: f64,
	/// Pushes filters apart when they sit closer than max(1/3 octave, half the narrower bandwidth).
	pub repulsion: f64,
	/// Weight of the band cost z^2.
	pub band: f64,
}

impl Default for Regularization {
	fn default() -> Regularization {
		Regularization { gain: 0.001, gain_power: 0.5, q: 0.0003, repulsion: 0.05, band: 0.3 }
	}
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct SolveOptions {
	/// Seeds the basin hopping's random reseeds.
	pub seed: u64,
	/// Applied to the measurement (and to the other headphone in match mode) before fitting.
	pub smoothing: Smoothing,
	/// Only this range counts toward the fit, in Hz. 10 kHz is a common cap for the 5128.
	pub fit_range: (f64, f64),
	/// Optional per-frequency weight (linear, 1 = normal) on the band cost.
	pub weighting: Option<Curve>,
	/// What the EQ does to loudness, and how the preamp is set.
	pub volume: Volume,
	/// Cost on positive EQ. `None`: 0.1 with a preamp in the free mode, otherwise 0.
	pub boost_penalty: Option<f64>,
	/// Soft cap on Q above a frequency, so filters don't chase narrow treble detail.
	pub treble_q_cap: Option<TrebleQCap>,
	pub regularization: Option<Regularization>,
	/// Scales how much landing on the goal counts against keeping the EQ small and simple.
	/// 1 is the default balance. Higher chases the goal harder, with more and sharper filters.
	pub band_weight: f64,
	/// What the fit lets free filters do, inside what the device allows.
	pub fit_limits: FitLimits,
	/// When set, and the profile has `type_choices`, the solver picks each filter's type itself,
	/// using at most this many of each. Otherwise every slot keeps its profile type.
	pub free_types: Option<TypeLimits>,
}

/// The most filters of each type a solve may use. `None` is no limit beyond the slot count.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct TypeLimits {
	pub peak: Option<usize>,
	pub low_shelf: Option<usize>,
	pub high_shelf: Option<usize>,
}

impl TypeLimits {
	pub fn limit(&self, slot_type: SlotType) -> usize {
		let limit = match slot_type {
			SlotType::Peak => self.peak,
			SlotType::LowShelf => self.low_shelf,
			SlotType::HighShelf => self.high_shelf,
		};
		limit.unwrap_or(usize::MAX)
	}
}

/// What the EQ does to loudness. Loudness is the EQ's ERB-weighted average, a rough guide.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Volume {
	/// Boosts are allowed. A preamp takes the EQ's highest point down to 0 dB.
	#[default]
	Free,
	/// Nothing ends up louder than it was: cuts only without a preamp, or a preamp that takes
	/// the EQ's highest point down to 0 dB.
	AvoidClipping,
	/// Average loudness stays the same. A preamp makes up whatever the filters add or take
	/// away. Without one, the filters are fitted to average 0 dB.
	KeepVolume,
	/// Nothing is done about loudness. Boosts are allowed and a preamp stays at 0 dB.
	Unchanged,
}

/// Limits the solver puts on free filters on top of the device's, because past them filters
/// sound or behave badly, not because the app can't do it. Pinned filters only follow the device.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct FitLimits {
	/// Wider peaks act like tilts spread over most of the range.
	pub peak_q_min: f64,
	/// Narrower peaks chase measurement detail that moves with every reseat.
	pub peak_q_max: f64,
	/// A shelf overshoots above about Q 1 and gets too gradual to place below about 0.4.
	pub shelf_q_min: f64,
	pub shelf_q_max: f64,
	/// Keeps a low shelf below and a high shelf above this, in Hz. Otherwise a fit can swap
	/// them (a low shelf cutting at 2 kHz with a high shelf cutting at 40 Hz), which sums to
	/// the same curve but reads as nonsense.
	pub shelf_split_hz: f64,
}

impl Default for FitLimits {
	fn default() -> FitLimits {
		FitLimits { peak_q_min: 0.2, peak_q_max: 6.0, shelf_q_min: 0.4, shelf_q_max: 1.0, shelf_split_hz: 1000.0 }
	}
}

impl Default for SolveOptions {
	fn default() -> SolveOptions {
		SolveOptions {
			seed: 0,
			smoothing: Smoothing::Erb { width: 1.0 },
			fit_range: (crate::grid::AUDIBLE_MIN_HZ, crate::grid::AUDIBLE_MAX_HZ),
			weighting: None,
			volume: Volume::Free,
			boost_penalty: None,
			treble_q_cap: None,
			regularization: None,
			band_weight: 1.0,
			fit_limits: FitLimits::default(),
			free_types: None,
		}
	}
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SolveRequest {
	pub measurement: Curve,
	/// DF curve subtracted from every raw curve. None when everything is already compensated.
	pub compensation: Option<Curve>,
	/// DF of the rig a raw target or other headphone was measured on, when it isn't the
	/// measurement's rig. Taking each curve's own DF off is what converts between rigs.
	#[serde(default)]
	pub goal_compensation: Option<Curve>,
	pub goal: Goal,
	pub profile: DeviceProfile,
	#[serde(default)]
	pub options: SolveOptions,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Solution {
	/// In slot order for per-slot profiles. For uniform ones by frequency, unused filters last.
	pub filters: Vec<Filter>,
	/// Where each filter came from: `filters[i]` was solver slot `slot_order[i]`. Lets a UI
	/// carry locks and earlier progress over to the new numbering.
	pub slot_order: Vec<usize>,
	/// dB to set in the app. Zero when the profile has no preamp.
	pub preamp: f64,
	pub cost: f64,
	/// Cost before snapping to the device grid, when the profile is quantized.
	pub continuous_cost: Option<f64>,
	pub report: Report,
}

impl Solution {
	pub fn preset(&self) -> Preset {
		Preset { preamp: self.preamp, filters: self.filters.clone() }
	}
}

#[derive(Debug, Clone, PartialEq)]
pub struct SolveError(pub String);

impl std::fmt::Display for SolveError {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		f.write_str(&self.0)
	}
}

impl std::error::Error for SolveError {}

/// Which part of the solve a progress report comes from.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Stage {
	Pursuit,
	Fit,
	Refine,
	Polish,
	/// The final answer, snapped to the device grid.
	Done,
}

/// A snapshot of the solve in progress.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Progress {
	pub stage: Stage,
	pub cost: f64,
	/// Always in slot order, so a filter keeps its index from one report to the next.
	pub filters: Vec<Filter>,
	/// Level alignment of the corrected response, in dB.
	pub offset_db: f64,
}

/// A filter the user placed by hand. The solver keeps it there, snapped to the device grid,
/// and fits the other slots around it.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Lock {
	/// Index into the profile's slots, the same order as `Progress::filters`.
	pub slot: usize,
	pub frequency: f64,
	pub gain: f64,
	pub q: f64,
	/// The type to hold it at, when the solver picks types. Left out, the slot's type stays.
	#[serde(default, rename = "type", skip_serializing_if = "Option::is_none")]
	pub filter_type: Option<SlotType>,
}

/// Full solve, no progress reports.
pub fn solve(request: &SolveRequest) -> Result<Solution, SolveError> {
	solve_watched(request, |_| ControlFlow::Continue(()))
}

/// Full solve, reporting every pursuit pick, every accepted LM step of the fit and polish,
/// and every basin-hopping improvement. Returning `Break` stops the search early, and the
/// best answer so far is still snapped and reported.
pub fn solve_watched(request: &SolveRequest, mut on_progress: impl FnMut(&Progress) -> ControlFlow<()>) -> Result<Solution, SolveError> {
	let mut solver = Solver::new(request, &[], None)?;
	while !solver.is_done() {
		let Some(progress) = solver.step() else { continue };
		if on_progress(&progress).is_break() && !solver.is_done() {
			let _ = on_progress(&solver.stop());
		}
	}
	Ok(solver.into_solution().expect("the solver is done"))
}

/// Scores an existing preset (say, someone else's EQ) against the same goal, without solving.
pub fn evaluate(request: &SolveRequest, preset: &ParsedPreset) -> Result<Report, SolveError> {
	let problem = Problem::new(request)?;
	Ok(match preset {
		ParsedPreset::Parametric(preset) => report::build_for_filters(&problem, &preset.filters),
		ParsedPreset::Graphic(gains) => {
			let eq = interp_log(&problem.frequencies, &gains.frequencies, &gains.values);
			report::build_for_curve(&problem, eq)
		}
	})
}

#[cfg(test)]
pub(crate) mod tests {
	use super::*;
	use crate::curve::{Curve, Domain};

	/// A made-up measurement with a bass bump, a 3 kHz dip and a treble peak, fitted to a flat
	/// target on a shelves-and-peaks profile.
	const TEST_PROFILE: &str = r#"{
		"name": "Test shelves and peaks",
		"preamp": true,
		"slots": [
			{ "type": "low_shelf", "fc": [20, 400], "gain": [-12, 12], "q": [0.4, 1] },
			{ "type": "peak", "fc": [20, 20000], "gain": [-12, 12], "q": [0.2, 6] },
			{ "type": "peak", "fc": [20, 20000], "gain": [-12, 12], "q": [0.2, 6] },
			{ "type": "peak", "fc": [20, 20000], "gain": [-12, 12], "q": [0.2, 6] },
			{ "type": "peak", "fc": [20, 20000], "gain": [-12, 12], "q": [0.2, 6] },
			{ "type": "peak", "fc": [20, 20000], "gain": [-12, 12], "q": [0.2, 6] },
			{ "type": "peak", "fc": [20, 20000], "gain": [-12, 12], "q": [0.2, 6] },
			{ "type": "peak", "fc": [20, 20000], "gain": [-12, 12], "q": [0.2, 6] },
			{ "type": "peak", "fc": [20, 20000], "gain": [-12, 12], "q": [0.2, 6] },
			{ "type": "high_shelf", "fc": [1000, 16000], "gain": [-12, 12], "q": [0.4, 1] }
		]
	}"#;

	/// `with_limits` adds a boost cap and the zero-mean term, so the slope checks cover them.
	pub(crate) fn small_problem(with_limits: bool) -> Problem {
		let mut problem = Problem::new(&small_request(with_limits)).unwrap();
		// The test profile has a preamp, so keeping the volume wouldn't add the zero-mean term.
		problem.zero_mean = with_limits;
		problem
	}

	pub(crate) fn small_request(with_limits: bool) -> SolveRequest {
		let frequencies = crate::grid::log_grid(120, 20.0, 20000.0);
		let bump = |f: f64, center: f64, octaves: f64, db: f64| db * (-((f / center).log2() / octaves).powi(2)).exp();
		let values =
			frequencies.iter().map(|&f| bump(f, 80.0, 1.5, 6.0) + bump(f, 3000.0, 0.5, -5.0) + bump(f, 9000.0, 0.3, 7.0)).collect();
		let curve = |values: Vec<f64>| {
			let mut curve = Curve::from_pairs("test", frequencies.iter().copied().zip(values).collect());
			curve.meta.domain = Domain::Compensated;
			curve
		};
		// Its own limits, so the tests don't move when a built-in profile changes.
		let mut profile = DeviceProfile::from_json(TEST_PROFILE).unwrap();
		if with_limits {
			profile.max_boost = Some(4.0);
		}
		let tolerance = Tolerance::Ramp { base_db: 2.0, wide_db: 2.0, widen_from_hz: 6000.0, widen_to_hz: 16000.0 };
		let goal = Goal::Target { target: curve(vec![0.0; frequencies.len()]), tolerance };
		SolveRequest {
			measurement: curve(values),
			compensation: None,
			goal_compensation: None,
			goal,
			profile,
			options: SolveOptions::default(),
		}
	}

	/// A spread that grows into the treble fits every point alike, so it costs the same as a
	/// flat spread at its RMS, while the report still measures each point against its own SD.
	#[test]
	fn a_spread_reweighs_no_frequency_and_only_scales_the_fit() {
		let with_spread = |sd: Vec<f64>| {
			let mut request = small_request(false);
			let (Goal::Target { tolerance, .. } | Goal::Match { tolerance, .. }) = &mut request.goal;
			*tolerance = Tolerance::Spread { frequencies: vec![100.0, 10000.0], sd_db: sd };
			Problem::new(&request).unwrap()
		};
		let growing = with_spread(vec![0.2, 3.0]);
		let rms = growing.fit_width[0];
		assert!(growing.fit_width.iter().all(|&width| width == rms));
		let flat = with_spread(vec![rms, rms]);
		let params = example_params(&growing);
		let (growing_cost, flat_cost) = (cost::cost_of(&growing, &params), cost::cost_of(&flat, &params));
		assert!((growing_cost - flat_cost).abs() < 1e-9 * flat_cost, "{growing_cost} vs {flat_cost}");
		assert!(growing.half_width[0] < growing.half_width[growing.half_width.len() - 1]);
	}

	#[test]
	#[ignore = "an experiment to read, not a check"]
	fn how_the_spread_scales_the_fit() {
		for sd in [0.5, 1.0, 2.0, 3.0, 5.0] {
			let mut request = small_request(false);
			let (Goal::Target { tolerance, .. } | Goal::Match { tolerance, .. }) = &mut request.goal;
			*tolerance = Tolerance::Spread { frequencies: vec![1000.0], sd_db: vec![sd] };
			let solution = solve(&request).unwrap();
			let active = solution.filters.iter().filter(|filter| filter.gain.abs() >= cost::IDLE_GAIN_DB).count();
			println!("spread {sd} dB: after error SD {:.3} dB, {active} filters", solution.report.after_stats.error_sd_db);
		}
	}

	#[test]
	#[ignore = "an experiment to read, not a check"]
	fn the_ramp_against_an_ear_shaped_spread() {
		// The within-database listener SD from hrtf_spread.csv at a few points.
		let ears = Tolerance::Spread {
			frequencies: vec![700.0, 1000.0, 2000.0, 3000.0, 4000.0, 5000.0, 7000.0, 10000.0, 13000.0, 16000.0],
			sd_db: vec![0.06, 0.23, 0.69, 1.36, 1.45, 1.22, 1.93, 2.86, 2.99, 2.89],
		};
		for (name, tolerance) in [("ramp", Tolerance::PROTOTYPE_RAMP), ("ears", ears)] {
			let mut request = small_request(false);
			let (Goal::Target { tolerance: goal_tolerance, .. } | Goal::Match { tolerance: goal_tolerance, .. }) = &mut request.goal;
			*goal_tolerance = tolerance;
			let report = solve(&request).unwrap().report;
			let at = |hz: f64| report.frequencies.iter().position(|&f| f >= hz).unwrap();
			let miss = |hz: f64| report.after[at(hz)] - report.center[at(hz)];
			println!("{name}: error SD {:.3} dB, miss at 80 Hz {:+.2}, 3 kHz {:+.2}, 9 kHz {:+.2}", report.after_stats.error_sd_db, miss(80.0), miss(3000.0), miss(9000.0));
		}
	}

	/// Parameters with every filter active and inside its limits.
	pub(crate) fn example_params(problem: &Problem) -> Vec<f64> {
		let mut params = vec![0.0; problem.param_count()];
		for slot in 0..problem.filter_count() {
			let base = slot * problem::PARAMS_PER_FILTER;
			for k in 0..problem::PARAMS_PER_FILTER {
				let t = 0.2 + 0.6 * ((slot * 7 + k * 3) % 10) as f64 / 10.0;
				params[base + k] = problem.lower[base + k] + t * (problem.upper[base + k] - problem.lower[base + k]);
			}
		}
		params[problem.offset_index()] = problem.initial_offset;
		params
	}

	/// A raw 5128 target used on a 711 measurement: its center should be the target minus the
	/// 5128 DF, while the measurement loses the IEM DF.
	#[test]
	fn a_raw_target_loses_its_own_rigs_df() {
		use crate::compensation::builtin_compensation;
		let frequencies = crate::grid::log_grid(60, 20.0, 20000.0);
		let raw = |name: &str| {
			let mut curve = Curve::from_pairs(name, frequencies.iter().map(|&f| (f, 80.0)).collect());
			curve.meta.domain = Domain::Raw;
			curve
		};
		let (measurement_df, target_df) = (builtin_compensation("iem").unwrap(), builtin_compensation("5128").unwrap());
		let request = |goal_compensation: Option<Curve>| SolveRequest {
			measurement: raw("measurement"),
			compensation: Some(measurement_df.clone()),
			goal_compensation,
			goal: Goal::Target { target: raw("target"), tolerance: Tolerance::default() },
			profile: DeviceProfile::from_json(TEST_PROFILE).unwrap(),
			options: SolveOptions::default(),
		};
		let converted = Problem::new(&request(Some(target_df.clone()))).unwrap();
		let same_rig = Problem::new(&request(None)).unwrap();
		for (index, &frequency) in converted.frequencies.iter().enumerate().step_by(7) {
			assert!((converted.center[index] - (80.0 - target_df.value_at(frequency))).abs() < 0.05, "{frequency} Hz");
			assert!((same_rig.center[index] - (80.0 - measurement_df.value_at(frequency))).abs() < 0.05, "{frequency} Hz");
		}
	}
}
