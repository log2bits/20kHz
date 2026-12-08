//! The solve as a state machine, one small step per call, and the quick refit used while
//! dragging.

use super::cost::cost_of;
use super::lm::{minimize, Minimizer};
use super::problem::{Problem, PARAMS_PER_FILTER};
use super::pursuit::{Dictionary, Pursuit};
use super::search::{polish, BasinHop};
use super::{quantize, report, Lock, Progress, Report, Solution, SolveError, SolveRequest, Stage};
use crate::profile::SlotType;
use serde::{Deserialize, Serialize};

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
/// LM iterations per refit while dragging. Enough to settle the other filters around the
/// dragged one, few enough to keep up with the pointer.
const REFIT_ITERATIONS: usize = 12;

enum Phase {
	Pursuit(Box<Pursuit>),
	Fit(Minimizer),
	Refine(BasinHop),
	Polish(Minimizer),
	/// The answer and its final report.
	Done(Box<(Solution, Progress)>),
}

/// A fit and the slot types it was made with. Types only differ between candidates when the
/// solver picks them.
#[derive(Clone)]
struct Candidate {
	cost: f64,
	params: Vec<f64>,
	typing: Vec<Option<SlotType>>,
}

/// A solve that runs one step per `step` call: a pursuit pick, an LM iteration, or a round of
/// basin-hopping screening. The steps and the answer match `solve` exactly.
pub struct Solver {
	coarse: Problem,
	fine: Problem,
	/// The pursuit's problem: `coarse` without zero-mean, when zero-mean is on.
	relaxed: Option<Problem>,
	dictionary: Dictionary,
	/// Best fit so far, on the coarse grid.
	best: Option<Candidate>,
	phase: Phase,
}

impl Solver {
	/// `locks` hold filters in place. `warm_start` (say, the EQ on screen after a drag) is
	/// fitted and kept as a candidate, so the solve never ends worse than it on the coarse grid.
	pub fn new(request: &SolveRequest, locks: &[Lock], warm_start: Option<&Progress>) -> Result<Solver, SolveError> {
		let mut coarse = Problem::with_grid(request, SEARCH_GRID_POINTS)?;
		let mut fine = Problem::new(request)?;
		coarse.lock(locks)?;
		fine.lock(locks)?;
		// Zero-mean can't be met one filter at a time (a bass cut only pays with a broad boost to
		// balance it), so the pursuit runs without it and the fit brings it in.
		let relaxed = if coarse.zero_mean {
			let mut relaxed = Problem::with_grid(request, SEARCH_GRID_POINTS)?;
			relaxed.zero_mean = false;
			relaxed.lock(locks)?;
			Some(relaxed)
		} else {
			None
		};
		let pursuit_problem = relaxed.as_ref().unwrap_or(&coarse);
		let dictionary = Dictionary::new(pursuit_problem);
		let pursuit = Pursuit::new(pursuit_problem, &dictionary);
		let best = warm_start.map(|progress| {
			let mut typed = coarse.clone();
			typed.type_from_filters(&progress.filters);
			let (cost, params) = minimize(&typed, &params_of(&typed, progress), FIT_ITERATIONS, None);
			Candidate { cost, params, typing: typed.typing() }
		});
		Ok(Solver { coarse, fine, relaxed, dictionary, best, phase: Phase::Pursuit(Box::new(pursuit)) })
	}

	/// Only the polish and the snap, starting from `start` with `locks` held. After a drag this
	/// settles the filters where they are instead of searching again, so nothing jumps.
	pub fn settle(request: &SolveRequest, locks: &[Lock], start: &Progress) -> Result<Solver, SolveError> {
		let mut solver = Solver::new(request, locks, None)?;
		solver.fine.type_from_filters(&start.filters);
		let typing = solver.fine.typing();
		solver.set_typing(&typing);
		let params = params_of(&solver.fine, start);
		solver.phase = Phase::Polish(polish(&solver.fine, &params));
		Ok(solver)
	}

	pub fn is_done(&self) -> bool {
		matches!(self.phase, Phase::Done(_))
	}

	/// The answer, once the solver is done.
	pub fn solution(&self) -> Option<&Solution> {
		match &self.phase {
			Phase::Done(done) => Some(&done.0),
			_ => None,
		}
	}

	pub fn into_solution(self) -> Option<Solution> {
		match self.phase {
			Phase::Done(done) => Some(done.0),
			_ => None,
		}
	}

	/// Does one step. Returns a report when the EQ changed in a way worth showing. Steps that
	/// only rule something out return None.
	pub fn step(&mut self) -> Option<Progress> {
		match &mut self.phase {
			Phase::Pursuit(pursuit) => {
				let picked = pursuit.step(&self.dictionary);
				let finished = pursuit.is_finished();
				let params = pursuit.params().to_vec();
				if picked || finished {
					let typing = pursuit.typing();
					self.set_typing(&typing);
				}
				let progress = picked.then(|| report_on(&self.fine, Stage::Pursuit, &params));
				if finished {
					self.phase = Phase::Fit(Minimizer::new(&self.coarse, &params, FIT_ITERATIONS, None));
				}
				progress
			}
			Phase::Fit(fitting) => {
				let moved = fitting.step(&self.coarse);
				let progress = moved.then(|| report_on(&self.fine, Stage::Fit, fitting.params()));
				if fitting.is_finished() {
					let fitted = Candidate { cost: fitting.cost(), params: fitting.params().to_vec(), typing: self.coarse.typing() };
					self.keep_if_best(fitted);
					self.phase = self.after_fit();
				}
				progress
			}
			Phase::Refine(hop) => {
				let improved = hop.step(&self.coarse);
				let progress = improved.then(|| report_on(&self.fine, Stage::Refine, hop.best().1));
				if hop.is_finished() {
					self.phase = Phase::Polish(polish(&self.fine, hop.best().1));
				}
				progress
			}
			Phase::Polish(polishing) => {
				let moved = polishing.step(&self.fine);
				let progress = moved.then(|| report_on(&self.fine, Stage::Polish, polishing.params()));
				if polishing.is_finished() {
					let (cost, params) = (polishing.cost(), polishing.params().to_vec());
					return Some(self.finish(cost, params));
				}
				progress
			}
			Phase::Done(_) => None,
		}
	}

	/// Skips what's left and snaps the best answer so far. Returns the final report.
	pub fn stop(&mut self) -> Progress {
		let current = match &self.phase {
			Phase::Pursuit(pursuit) => Some(pursuit.params().to_vec()),
			Phase::Fit(fitting) => Some(fitting.params().to_vec()),
			Phase::Refine(hop) => Some(hop.best().1.to_vec()),
			Phase::Polish(polishing) => Some(polishing.params().to_vec()),
			Phase::Done(_) => None,
		};
		if let Some(current) = current {
			let current_cost = cost_of(&self.coarse, &current);
			self.keep_if_best(Candidate { cost: current_cost, params: current, typing: self.coarse.typing() });
		}
		let best = match &self.phase {
			Phase::Done(done) => return done.1.clone(),
			_ => self.best.take().expect("set just above"),
		};
		self.set_typing(&best.typing);
		self.finish(cost_of(&self.fine, &best.params), best.params)
	}

	fn keep_if_best(&mut self, candidate: Candidate) {
		if self.best.as_ref().is_none_or(|best| candidate.cost < best.cost) {
			self.best = Some(candidate);
		}
	}

	/// Puts every problem on the same slot types.
	fn set_typing(&mut self, typing: &[Option<SlotType>]) {
		if !self.coarse.picks_types() {
			return;
		}
		self.coarse.set_typing(typing);
		self.fine.set_typing(typing);
		if let Some(relaxed) = self.relaxed.as_mut() {
			relaxed.set_typing(typing);
		}
	}

	/// Basin hopping from the best fit.
	fn after_fit(&mut self) -> Phase {
		let best = self.best.clone().expect("a fit just finished");
		self.set_typing(&best.typing);
		Phase::Refine(BasinHop::new(best.params, best.cost, HOP_ROUNDS, HOP_TRIES))
	}

	fn finish(&mut self, cost: f64, params: Vec<f64>) -> Progress {
		let (cost, snapped, continuous_cost) = snap(&self.fine, cost, params);
		let slot_order = self.fine.output_order(&snapped);
		let params = self.fine.reorder_slots(&snapped, &slot_order);
		let output = self.fine.with_slot_order(&slot_order);
		let filters = output.output_filters(&params);
		let report = report::build(&output, &params);
		let progress = progress_of(&output, Stage::Done, cost, &params);
		let solution = Solution { preamp: report.preamp, filters, slot_order, cost, continuous_cost, report };
		self.phase = Phase::Done(Box::new((solution, progress.clone())));
		progress
	}
}

/// A step's EQ, scored on the full grid so every stage's cost compares directly.
fn report_on(fine: &Problem, stage: Stage, params: &[f64]) -> Progress {
	progress_of(fine, stage, cost_of(fine, params), params)
}

/// Curves for drawing an EQ, on the report's frequency grid.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct EqCurves {
	/// Summed EQ in dB.
	pub eq: Vec<f64>,
	/// The target or bounds center, as `Report::center`.
	pub center: Vec<f64>,
	/// Smoothed response with the EQ and level offset applied, as `Report::after`.
	pub after: Vec<f64>,
	/// Each filter's own curve, in slot order.
	pub filters: Vec<Vec<f64>>,
}

/// Quick refits while a filter is dragged, plus the curves a UI draws for any EQ. The
/// problem is built once, so each call is cheap.
pub struct Refitter {
	problem: Problem,
}

impl Refitter {
	pub fn new(request: &SolveRequest) -> Result<Refitter, SolveError> {
		Ok(Refitter { problem: Problem::new(request)? })
	}

	/// The problem with `locks` applied, on the slot types of `current`. Copying it is cheap
	/// next to an LM iteration.
	fn locked(&self, current: &Progress, locks: &[Lock]) -> Result<Problem, SolveError> {
		let mut problem = self.problem.clone();
		problem.lock(locks)?;
		problem.type_from_filters(&current.filters);
		Ok(problem)
	}

	/// A few LM iterations from `current` with the locked filters held. Nothing new is picked
	/// or reseeded, so filters move smoothly from one call to the next.
	pub fn refit(&self, current: &Progress, locks: &[Lock]) -> Result<Progress, SolveError> {
		let problem = self.locked(current, locks)?;
		let (cost, params) = minimize(&problem, &params_of(&problem, current), REFIT_ITERATIONS, None);
		Ok(progress_of(&problem, Stage::Fit, cost, &params))
	}

	/// `current` with only its level offset fitted, for an EQ set by hand. The offset is
	/// alignment, so it's the weighted mean miss, with each point weighted as the fit weights it.
	pub fn align(&self, current: &Progress, locks: &[Lock]) -> Result<Progress, SolveError> {
		let problem = self.locked(current, locks)?;
		let params = params_of(&problem, current);
		let eq = problem.eq_curve(&params);
		let (mut weighted_miss, mut total_weight) = (0.0, 0.0);
		let points = problem.point_weights.iter().zip(&problem.half_width).zip(&problem.center).zip(&problem.response).zip(&eq);
		for ((((point_weight, half_width), center), response), eq_db) in points {
			let weight = (point_weight / half_width).powi(2);
			weighted_miss += weight * (center - response - eq_db);
			total_weight += weight;
		}
		let offset_db = if total_weight > 0.0 { weighted_miss / total_weight } else { current.offset_db };
		Ok(Progress { offset_db, ..current.clone() })
	}

	/// Curves and statistics for an EQ in slot order, as `refit` returns it.
	pub fn report(&self, current: &Progress, locks: &[Lock]) -> Result<Report, SolveError> {
		let problem = self.locked(current, locks)?;
		Ok(report::build(&problem, &params_of(&problem, current)))
	}

	/// Just the curves, without the statistics. Cheap enough to call every animation frame.
	pub fn curves(&self, current: &Progress, locks: &[Lock]) -> Result<EqCurves, SolveError> {
		let problem = self.locked(current, locks)?;
		let params = params_of(&problem, current);
		let eq = problem.eq_curve(&params);
		let offset = params[problem.offset_index()];
		let after = problem.response.iter().zip(&eq).map(|(response, eq)| response + eq + offset).collect();
		Ok(EqCurves { eq, center: problem.center.clone(), after, filters: problem.filter_curves(&params) })
	}
}

/// Solver parameters from filters in slot order. Missing slots stay at 0 dB.
fn params_of(problem: &Problem, progress: &Progress) -> Vec<f64> {
	let mut params = vec![0.0; problem.param_count()];
	for slot in 0..problem.filter_count() {
		let base = slot * PARAMS_PER_FILTER;
		let (frequency, gain, q) = match progress.filters.get(slot) {
			Some(filter) => (filter.frequency, filter.gain, filter.q),
			None => (problem.slots[slot].fc.min(), 0.0, problem.slots[slot].q.min()),
		};
		params[base] = frequency.max(f64::MIN_POSITIVE).log10();
		params[base + 1] = gain;
		params[base + 2] = q.max(f64::MIN_POSITIVE).log10();
	}
	params[problem.offset_index()] = progress.offset_db;
	params.iter().enumerate().map(|(j, value)| value.clamp(problem.lower[j], problem.upper[j])).collect()
}

fn progress_of(problem: &Problem, stage: Stage, cost: f64, params: &[f64]) -> Progress {
	let filters = (0..problem.filter_count()).map(|slot| problem.filter_from_params(params, slot)).collect();
	Progress { stage, cost, filters, offset_db: params[problem.offset_index()] }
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
