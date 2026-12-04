//! Fits a device profile's filters so a measurement lands on a target or inside preference bounds.
//!
//! Error is measured in band units, `z = (response + eq + offset - center) / half_width`, so a
//! wide band (treble) is corrected gently and a narrow one (mids) firmly. The level offset is
//! alignment, not EQ, and is fitted freely. See `cost.rs` for every term of the cost.
//!
//! A solve runs in stages, and `solve_watched` reports each step so a UI can animate it:
//!
//! 1. Pursuit: matching pursuit picks filters one at a time from a dictionary of shapes,
//!    refitting every gain after each pick (`pursuit.rs`).
//! 2. Fit: bounded Levenberg-Marquardt with an exact Jacobian moves every frequency, gain
//!    and Q at once (`lm.rs`). Steps 1 and 2 run twice, scoring picks two ways, and the
//!    better fit goes on.
//! 3. Refine: basin hopping frees weak or crowded filters, reseeds them where the fit is
//!    worst, and keeps any improvement, until rounds stop paying off (`search.rs`).
//! 4. Polish: steps 1 to 3 run on a 160-point grid. The polish refits on the full grid,
//!    then the answer is snapped to the device's grid if it has one.
//!
//! Every random draw comes from the seed, so results are reproducible.

mod cost;
mod lm;
mod problem;
mod pursuit;
mod quantize;
mod report;
mod rng;
mod search;

use problem::Problem;
pub use report::{FilterReport, Report, ShapeStats};

use crate::curve::Curve;
use crate::filter::Filter;
use crate::parse::preset::Preset;
use crate::profile::DeviceProfile;
use crate::smoothing::Smoothing;
use serde::{Deserialize, Serialize};
use std::ops::ControlFlow;

/// LM iterations for the fit after the pursuit. It usually stops well before this.
const FIT_ITERATIONS: usize = 300;
/// The search runs on a coarser grid than the polish. After 1 ERB smoothing nothing in the
/// curves is narrower than about 1/5 octave, and every LM step costs time in proportion to
/// the points.
const SEARCH_GRID_POINTS: usize = 160;
/// At most this many basin-hopping rounds, each screening this many reseeded variants. It
/// stops sooner once rounds stop paying off, usually after 3 to 5.
const HOP_ROUNDS: usize = 8;
const HOP_TRIES: usize = 16;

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
	/// Pull toward the middle of preference bounds, gently (|z|^4).
	BoundsCenter { upper: Curve, lower: Curve },
	/// Stay inside preference bounds while changing the response as little as possible.
	KeepShape { upper: Curve, lower: Curve },
}

/// Half-width of the band around a target: `base_db` up to `widen_from_hz`, growing in log
/// frequency to `wide_db` at `widen_to_hz`. 5128 treble shifts with fit and unit, so it
/// isn't worth chasing as tightly as the mids.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Tolerance {
	pub base_db: f64,
	pub wide_db: f64,
	pub widen_from_hz: f64,
	pub widen_to_hz: f64,
}

impl Default for Tolerance {
	fn default() -> Tolerance {
		Tolerance { base_db: 1.5, wide_db: 3.0, widen_from_hz: 6000.0, widen_to_hz: 16000.0 }
	}
}

impl Tolerance {
	pub fn at(&self, frequency: f64) -> f64 {
		let (low, high) = (self.widen_from_hz.ln(), self.widen_to_hz.ln());
		let t = ((frequency.ln() - low) / (high - low)).clamp(0.0, 1.0);
		self.base_db + t * (self.wide_db - self.base_db)
	}
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct TrebleQCap {
	pub from_hz: f64,
	pub max_q: f64,
}

/// Cost weights. `None` fields in `SolveOptions` get the defaults for the goal.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Regularization {
	/// Scale of the |gain|^gain_power cost per filter.
	pub gain: f64,
	/// Below 1 the gain cost is concave, so one bigger filter beats several small ones.
	/// A linear cost made a comb of filters in the prototype.
	pub gain_power: f64,
	/// Pulls Q toward the slot's minimum. 0.01 pinned every filter at the Q floor and made them
	/// stack; 0.0003 is the bounds and target default, 0.03 the keep-shape one.
	pub q: f64,
	/// Pushes filters apart when they sit closer than max(1/3 octave, half the narrower bandwidth).
	pub repulsion: f64,
	/// Weight of the band cost |z|^p (target and bounds-center goals).
	pub band: f64,
	/// Keep-shape only: cost per dB of EQ, roughly L1, so the smallest fix wins.
	pub keep_shape_eq: f64,
	/// Keep-shape only: |z| below this costs nothing. Leaves a margin inside the bound.
	pub keep_shape_margin: f64,
}

impl Regularization {
	pub fn for_goal(goal: &Goal) -> Regularization {
		let base = Regularization {
			gain: 0.001,
			gain_power: 0.5,
			q: 0.0003,
			repulsion: 0.05,
			band: 0.3,
			keep_shape_eq: 0.1,
			keep_shape_margin: 0.85,
		};
		match goal {
			// At 0.0003 keep-shape reached for Q 3.5 to 4.5 boosts and a fighting cut and boost pair.
			Goal::KeepShape { .. } => Regularization { q: 0.03, ..base },
			_ => base,
		}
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
	/// Hold the ERB-weighted average of the EQ at 0 dB, so loudness doesn't change.
	pub zero_mean: bool,
	/// Cost on positive EQ. `None`: 0.1 when the profile has a preamp and zero_mean is off,
	/// otherwise 0. With no preamp and a DSP that handles boosts there's nothing to save.
	pub boost_penalty: Option<f64>,
	/// Soft cap on Q above a frequency, so filters don't chase narrow treble detail.
	pub treble_q_cap: Option<TrebleQCap>,
	pub regularization: Option<Regularization>,
}

impl Default for SolveOptions {
	fn default() -> SolveOptions {
		SolveOptions {
			seed: 0,
			smoothing: Smoothing::Erb { width: 1.0 },
			fit_range: (crate::grid::AUDIBLE_MIN_HZ, crate::grid::AUDIBLE_MAX_HZ),
			weighting: None,
			zero_mean: false,
			boost_penalty: None,
			treble_q_cap: None,
			regularization: None,
		}
	}
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SolveRequest {
	pub measurement: Curve,
	/// DF curve subtracted from every raw curve. None when everything is already compensated.
	pub compensation: Option<Curve>,
	pub goal: Goal,
	pub profile: DeviceProfile,
	#[serde(default)]
	pub options: SolveOptions,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Solution {
	/// In slot order for per-slot profiles, by frequency otherwise.
	pub filters: Vec<Filter>,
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

/// Full solve, no progress reports.
pub fn solve(request: &SolveRequest) -> Result<Solution, SolveError> {
	solve_watched(request, |_| ControlFlow::Continue(()))
}

/// Full solve, reporting every pursuit pick, every accepted LM step of the fit and polish,
/// and every basin-hopping improvement. Returning `Break` stops the search early, and the
/// best answer so far is still snapped and reported.
pub fn solve_watched(request: &SolveRequest, on_progress: impl FnMut(&Progress) -> ControlFlow<()>) -> Result<Solution, SolveError> {
	let coarse = Problem::with_grid(request, SEARCH_GRID_POINTS)?;
	let problem = Problem::new(request)?;
	let mut on_progress = on_progress;
	let mut watcher = Watcher { problem: &problem, callback: &mut on_progress, stopped: false };

	let mut best = fit_starts(request, &coarse, &mut watcher)?;
	if !watcher.stopped {
		best = search::basin_hop(&coarse, best.1, best.0, HOP_ROUNDS, HOP_TRIES, |_, params| watcher.show(Stage::Refine, params));
	}
	if !watcher.stopped {
		best = search::polish(&problem, &best.1, Some(&mut |_, params| watcher.show(Stage::Polish, params)));
	}
	let (cost, params, continuous_cost) = snap(&problem, best.0, best.1);
	watcher.stopped = false;
	watcher.show(Stage::Done, &params);
	Ok(build_solution(&problem, cost, params, continuous_cost))
}

/// Pursuit then fit, once per way of scoring picks. Returns the best cost and parameters.
fn fit_starts(request: &SolveRequest, coarse: &Problem, watcher: &mut Watcher) -> Result<(f64, Vec<f64>), SolveError> {
	// Zero-mean can't be met one filter at a time (a bass cut only pays with a broad boost to
	// balance it), so the pursuit runs without it and the fit brings it in.
	let relaxed_storage;
	let relaxed = if coarse.zero_mean {
		let mut relaxed = Problem::with_grid(request, coarse.frequencies.len())?;
		relaxed.zero_mean = false;
		relaxed_storage = relaxed;
		&relaxed_storage
	} else {
		coarse
	};
	let dictionary = pursuit::Dictionary::new(relaxed);
	let mut best: Option<(f64, Vec<f64>)> = None;
	for scoring in pursuit::Scoring::all_for(coarse) {
		let start = pursuit::pursue(relaxed, &dictionary, scoring, &mut |params| watcher.show(Stage::Pursuit, params));
		let fitted = lm::minimize(coarse, &start, FIT_ITERATIONS, None, Some(&mut |_, params| watcher.show(Stage::Fit, params)));
		if best.as_ref().is_none_or(|best| fitted.0 < best.0) {
			best = Some(fitted);
		}
		if watcher.stopped {
			break;
		}
	}
	Ok(best.expect("at least one scoring"))
}

struct Watcher<'a> {
	problem: &'a Problem,
	callback: &'a mut dyn FnMut(&Progress) -> ControlFlow<()>,
	stopped: bool,
}

impl Watcher<'_> {
	/// Reports a step, scored on the full grid so every stage's cost compares directly.
	/// Returns false once the callback has asked to stop.
	fn show(&mut self, stage: Stage, params: &[f64]) -> bool {
		if self.stopped {
			return false;
		}
		let problem = self.problem;
		let filters = (0..problem.filter_count()).map(|slot| problem.filter_from_params(params, slot)).collect();
		let progress = Progress { stage, cost: cost::cost_of(problem, params), filters, offset_db: params[problem.offset_index()] };
		self.stopped = (self.callback)(&progress).is_break();
		!self.stopped
	}
}

/// Snaps to the device grid if it has one. Returns the cost, the parameters and the cost
/// before snapping.
fn snap(problem: &Problem, cost: f64, params: Vec<f64>) -> (f64, Vec<f64>, Option<f64>) {
	if problem.is_quantized() {
		let (snapped_cost, snapped) = quantize::quantize(problem, &params);
		(snapped_cost, snapped, Some(cost))
	} else {
		(cost, params, None)
	}
}

fn build_solution(problem: &Problem, cost: f64, params: Vec<f64>, continuous_cost: Option<f64>) -> Solution {
	let filters = problem.output_filters(&params);
	let report = report::build(problem, &params);
	Solution { preamp: report.preamp, filters, cost, continuous_cost, report }
}

/// Scores an existing preset (say, someone else's EQ) against the same goal, without solving.
pub fn evaluate(request: &SolveRequest, preset: &Preset) -> Result<Report, SolveError> {
	let problem = Problem::new(request)?;
	Ok(report::build_for_filters(&problem, &preset.filters))
}

#[cfg(test)]
pub(crate) mod tests {
	use super::*;
	use crate::curve::{Curve, Domain};
	use crate::profile::builtin_profile;

	/// A made-up measurement with a bass bump, a 3 kHz dip and a treble peak, fitted to flat
	/// bounds on Equalizer APO with shelves. `keep_shape` switches the goal and turns on zero
	/// mean and a max boost, so every cost term shows up in one of the two.
	pub(crate) fn small_problem(keep_shape: bool) -> Problem {
		let frequencies = crate::grid::log_grid(120, 20.0, 20000.0);
		let bump = |f: f64, center: f64, octaves: f64, db: f64| db * (-((f / center).log2() / octaves).powi(2)).exp();
		let values =
			frequencies.iter().map(|&f| bump(f, 80.0, 1.5, 6.0) + bump(f, 3000.0, 0.5, -5.0) + bump(f, 9000.0, 0.3, 7.0)).collect();
		let curve = |values: Vec<f64>| {
			let mut curve = Curve::from_pairs("test", frequencies.iter().copied().zip(values).collect());
			curve.meta.domain = Domain::Compensated;
			curve
		};
		let (upper, lower) = (curve(vec![2.0; frequencies.len()]), curve(vec![-2.0; frequencies.len()]));
		let mut profile = builtin_profile("equalizer apo with shelves").unwrap();
		let goal = if keep_shape {
			profile.max_boost = Some(4.0);
			Goal::KeepShape { upper, lower }
		} else {
			Goal::BoundsCenter { upper, lower }
		};
		let options = SolveOptions { zero_mean: keep_shape, ..SolveOptions::default() };
		Problem::new(&SolveRequest { measurement: curve(values), compensation: None, goal, profile, options }).unwrap()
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
}
