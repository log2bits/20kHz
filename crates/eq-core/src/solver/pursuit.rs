//! Matching pursuit over a dictionary of filter shapes. This is the solver's start.
//!
//! Every filter a slot could hold (on a 1/12 octave grid of frequencies and a few Q values) is
//! precomputed as "dB per dB of gain". Each pick linearizes the cost around the current
//! filters, the same way LM does, and takes the shape whose best gain would lower it the most
//! (a Gauss-Newton step in that one gain). The shape goes in a free slot, and a short LM
//! refits every picked gain and the level offset on the real cost. Frequencies and Qs stay on
//! the dictionary's grid until the fit. Letting them move after every pick made the first
//! filters stretch to the widest Q and the gain limit, and the rest built around that.
//!
//! When the solver picks types, every type is in the dictionary and a pick also sets the
//! slot's type, as long as that type has room under its limit. Unpicked slots start parked.

use super::cost::{eq_linearization, Slope};
use super::lm::minimize;
use super::problem::{BandCost, Problem, PARAMS_PER_FILTER};
use crate::filter::FilterType;
use crate::profile::{SlotType, ValueRange};
use std::collections::HashMap;

const CENTERS_PER_OCTAVE: f64 = 12.0;
const GRID_START_HZ: f64 = 20.0;
const Q_VALUES: usize = 8;
const REFERENCE_GAIN_DB: f64 = 4.0;
/// Stop picking once the best shape is predicted to remove less than this share of the
/// starting cost.
const STOP_FRACTION: f64 = 0.002;
/// LM iterations after each pick. The full fit comes later, so this only needs to settle
/// the new filter roughly.
const PICK_ITERATIONS: usize = 20;
const OFFSET_ITERATIONS: usize = 20;

struct Atom {
	slot_type: SlotType,
	log_fc: f64,
	log_q: f64,
	/// Slots that can hold this shape.
	slots: Vec<usize>,
	/// dB per dB of gain at each point.
	shape: Vec<f64>,
	/// ERB-weighted mean of `shape`.
	erb_mean: f64,
}

pub(crate) struct Dictionary {
	atoms: Vec<Atom>,
}

impl Dictionary {
	pub(crate) fn new(problem: &Problem) -> Dictionary {
		let points = problem.frequencies.len();
		let mut atoms: Vec<Atom> = Vec::new();
		let mut index_of: HashMap<(FilterType, u64, u64), usize> = HashMap::new();
		for (slot, limits) in problem.slots.iter().enumerate() {
			for slot_type in problem.type_options(slot) {
				let filter_type: FilterType = slot_type.into();
				let (centers, qs) = if problem.picks_types() {
					let [fc_range, _, q_range] = problem.fit_range(slot, slot_type);
					(centers_within(&limits.fc, fc_range), qs_within(&limits.q, q_range))
				} else {
					(center_grid(&limits.fc), q_grid(&limits.q))
				};
				for &fc in &centers {
					for &q in &qs {
						let key = (filter_type, fc.to_bits(), q.to_bits());
						let index = *index_of.entry(key).or_insert_with(|| {
							let mut shape = vec![0.0; points];
							problem.basis.magnitude_db_into(filter_type, fc, REFERENCE_GAIN_DB, q, &mut shape);
							shape.iter_mut().for_each(|value| *value /= REFERENCE_GAIN_DB);
							let erb_mean = dot(&shape, &problem.erb_weights);
							atoms.push(Atom { slot_type, log_fc: fc.log10(), log_q: q.log10(), slots: Vec::new(), shape, erb_mean });
							atoms.len() - 1
						});
						atoms[index].slots.push(slot);
					}
				}
			}
		}
		Dictionary { atoms }
	}
}

/// How a pick is scored. Neither wins everywhere, so the solver runs both when they differ.
/// Whether a pick is kept is always decided by the real cost.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Scoring {
	/// Gauss-Newton on the real cost.
	RealCost,
	/// Least squares toward the band's center. A |z|^4 band linearized as is has almost no
	/// slope inside the band, so after the first few picks every shape looks worthless.
	TowardCenter,
}

impl Scoring {
	/// The scorings worth running for this problem. They only differ for a band cost that
	/// isn't already least squares.
	pub(crate) fn all_for(problem: &Problem) -> Vec<Scoring> {
		match problem.band_cost {
			BandCost::Power { exponent } if exponent != 2.0 => vec![Scoring::RealCost, Scoring::TowardCenter],
			_ => vec![Scoring::RealCost],
		}
	}
}

/// The cost linearized in the EQ: summed per point, the residual times its slope (A) and the
/// squared slope (B), plus the zero-mean row's residual and scale. A shape s at gain g then
/// changes the residuals by g times (s . slopes), so its best gain is -(s . A) / (s^2 . B).
struct Linearized {
	residual_times_slope: Vec<f64>,
	squared_slope: Vec<f64>,
	erb_mean_row: Option<(f64, f64)>,
	/// Sum of the squared residuals as scored.
	squared_error: f64,
}

impl Linearized {
	fn new(problem: &Problem, params: &[f64], scoring: Scoring) -> Linearized {
		let points = problem.frequencies.len();
		let (eq, offset) = (problem.eq_curve(params), params[problem.offset_index()]);
		let (values, slopes) = eq_linearization(problem, &eq, offset);
		let mut linearized = Linearized {
			residual_times_slope: vec![0.0; points],
			squared_slope: vec![0.0; points],
			erb_mean_row: None,
			squared_error: 0.0,
		};
		let center_pull = (scoring == Scoring::TowardCenter).then(|| problem.regularization.band.sqrt());
		for (row, (value, slope)) in values.iter().zip(&slopes).enumerate() {
			// The band rows come first, one per point.
			let (value, slope) = match (center_pull, slope) {
				(Some(scale), Slope::Point { point, .. }) if row < points => {
					let weight = scale * problem.point_weights[*point];
					let z = problem.z(*point, eq[*point], offset);
					(weight * z, Slope::Point { point: *point, per_eq: weight / problem.half_width[*point], per_offset: 0.0 })
				}
				_ => (*value, *slope),
			};
			linearized.squared_error += value * value;
			match slope {
				Slope::Point { point, per_eq, .. } => {
					linearized.residual_times_slope[point] += value * per_eq;
					linearized.squared_slope[point] += per_eq * per_eq;
				}
				Slope::ErbMean { scale } => linearized.erb_mean_row = Some((value, scale)),
			}
		}
		linearized
	}

	/// Predicted cost drop (times two) and best gain for one shape.
	fn score(&self, atom: &Atom) -> (f64, f64) {
		let mut correlation = dot(&atom.shape, &self.residual_times_slope);
		let mut norm: f64 = atom.shape.iter().zip(&self.squared_slope).map(|(s, b)| s * s * b).sum();
		if let Some((value, scale)) = self.erb_mean_row {
			correlation += value * scale * atom.erb_mean;
			norm += (scale * atom.erb_mean).powi(2);
		}
		let norm = norm.max(1e-30);
		(correlation * correlation / norm, -correlation / norm)
	}
}

fn center_grid(range: &ValueRange) -> Vec<f64> {
	if let ValueRange::List(values) = range {
		return values.clone();
	}
	let (low, high) = (range.min(), range.max());
	let first = (CENTERS_PER_OCTAVE * (low / GRID_START_HZ).log2()).ceil() as i64;
	let last = (CENTERS_PER_OCTAVE * (high / GRID_START_HZ).log2()).floor() as i64;
	let grid: Vec<f64> = (first..=last).map(|k| GRID_START_HZ * 2f64.powf(k as f64 / CENTERS_PER_OCTAVE)).collect();
	if grid.is_empty() {
		vec![(low * high).sqrt()]
	} else {
		grid
	}
}

/// Centers on the device's grid inside `log_range`, or the nearest one to its middle.
fn centers_within(range: &ValueRange, log_range: (f64, f64)) -> Vec<f64> {
	let inside: Vec<f64> = center_grid(range).into_iter().filter(|fc| (log_range.0..=log_range.1).contains(&fc.log10())).collect();
	if inside.is_empty() {
		vec![range.snap(10f64.powf((log_range.0 + log_range.1) / 2.0))]
	} else {
		inside
	}
}

/// Q values spread over `log_range` and snapped to the device.
fn qs_within(range: &ValueRange, log_range: (f64, f64)) -> Vec<f64> {
	q_grid(&ValueRange::Continuous { min: 10f64.powf(log_range.0), max: 10f64.powf(log_range.1) }).into_iter().map(|q| range.snap(q)).fold(
		Vec::new(),
		|mut values, q| {
			if values.last() != Some(&q) {
				values.push(q);
			}
			values
		},
	)
}

fn q_grid(range: &ValueRange) -> Vec<f64> {
	let (low, high) = (range.min(), range.max());
	let mut values: Vec<f64> = (0..Q_VALUES)
		.map(|i| {
			let t = if Q_VALUES > 1 { i as f64 / (Q_VALUES - 1) as f64 } else { 0.5 };
			range.snap(low * (high / low).powf(t))
		})
		.collect();
	values.dedup();
	values
}

fn dot(a: &[f64], b: &[f64]) -> f64 {
	a.iter().zip(b).map(|(x, y)| x * y).sum()
}

/// Picks the best shape for a free slot, refits the gains, and repeats, one pick per `step`.
/// Locked slots are never picked and never move.
pub(crate) struct Pursuit {
	/// Its own copy, since picks set slot types.
	problem: Problem,
	scoring: Scoring,
	cost: f64,
	params: Vec<f64>,
	active: Vec<bool>,
	free: Vec<bool>,
	used_or_rejected: Vec<bool>,
	rejections: usize,
	linearized: Linearized,
	starting_error: f64,
	finished: bool,
}

impl Pursuit {
	pub(crate) fn new(problem: &Problem, dictionary: &Dictionary, scoring: Scoring) -> Pursuit {
		let mut problem = problem.clone();
		if problem.picks_types() {
			problem.park_unlocked();
		}
		let mut active = vec![false; problem.param_count()];
		active[problem.offset_index()] = true;
		let (cost, params) = minimize(&problem, &idle_params(&problem), OFFSET_ITERATIONS, Some(&active));
		let linearized = Linearized::new(&problem, &params, scoring);
		Pursuit {
			free: problem.locked.iter().map(|&locked| !locked).collect(),
			problem,
			scoring,
			cost,
			starting_error: linearized.squared_error,
			linearized,
			params,
			active,
			used_or_rejected: vec![false; dictionary.atoms.len()],
			rejections: 0,
			finished: false,
		}
	}

	/// Full solver parameters as they stand.
	pub(crate) fn params(&self) -> &[f64] {
		&self.params
	}

	pub(crate) fn is_finished(&self) -> bool {
		self.finished
	}

	/// Each slot's type as picked so far, None for a parked slot.
	pub(crate) fn typing(&self) -> Vec<Option<SlotType>> {
		self.problem.typing()
	}

	/// Unpicked slots get whatever type still has room, so later stages can use them.
	fn finish(&mut self) {
		self.finished = true;
		if self.problem.picks_types() {
			self.problem.fill_parked_slots();
		}
	}

	/// Tries one pick. Returns whether it was kept.
	pub(crate) fn step(&mut self, dictionary: &Dictionary) -> bool {
		if self.finished {
			return false;
		}
		if !self.free.contains(&true) || self.rejections >= self.problem.filter_count() {
			self.finish();
			return false;
		}
		let problem = &self.problem;
		let best = dictionary
			.atoms
			.iter()
			.enumerate()
			.filter(|(index, _)| !self.used_or_rejected[*index])
			.filter_map(|(index, atom)| {
				let fits = |slot: usize| {
					(problem.slots[slot].slot_type == atom.slot_type && !problem.parked[slot]) || problem.has_room_for(atom.slot_type)
				};
				let slot = *atom.slots.iter().find(|&&s| self.free[s] && fits(s))?;
				let (removed, gain) = self.linearized.score(atom);
				// A shape whose best gain has a sign the slot can't do is useless. A parked slot
				// is held at 0 dB, so this goes by what it allows once it's in use.
				let (gain_min, gain_max) = problem.gain_range(slot);
				let gain = gain.clamp(gain_min, gain_max);
				(gain != 0.0).then_some((removed, index, slot, gain))
			})
			.max_by(|a, b| a.0.total_cmp(&b.0).then(b.1.cmp(&a.1)));
		let Some((removed, atom, slot, gain)) = best else {
			self.finish();
			return false;
		};
		if removed < STOP_FRACTION * self.starting_error {
			self.finish();
			return false;
		}
		let typing_before = self.problem.typing();
		if self.problem.picks_types() {
			self.problem.retype(slot, dictionary.atoms[atom].slot_type);
		}
		let problem = &self.problem;
		let base = slot * PARAMS_PER_FILTER;
		let mut trial = self.params.clone();
		trial[base] = dictionary.atoms[atom].log_fc;
		trial[base + 1] = gain;
		trial[base + 2] = dictionary.atoms[atom].log_q;
		let mut trial_active = self.active.clone();
		trial_active[base + 1] = true;
		let (trial_cost, trial) = minimize(problem, &trial, PICK_ITERATIONS, Some(&trial_active));
		// The linear prediction can be wrong. Then the shape is ruled out and the next best
		// tried. A shape is used at most once either way.
		self.used_or_rejected[atom] = true;
		if trial_cost >= self.cost {
			self.rejections += 1;
			self.problem.set_typing(&typing_before);
			return false;
		}
		(self.cost, self.params, self.active) = (trial_cost, trial, trial_active);
		self.free[slot] = false;
		self.linearized = Linearized::new(&self.problem, &self.params, self.scoring);
		true
	}
}

/// Every slot at 0 dB and its lowest Q, spread across its frequency range. Locked slots get
/// their locked values when the bounds clamp them.
fn idle_params(problem: &Problem) -> Vec<f64> {
	let mut params = vec![0.0; problem.param_count()];
	let count = problem.filter_count();
	for slot in 0..count {
		let base = slot * PARAMS_PER_FILTER;
		let t = (slot as f64 + 0.5) / count as f64;
		params[base] = problem.lower[base] + t * (problem.upper[base] - problem.lower[base]);
		params[base + 1] = 0.0f64.clamp(problem.lower[base + 1], problem.upper[base + 1]);
		params[base + 2] = problem.lower[base + 2];
	}
	params[problem.offset_index()] = problem.initial_offset;
	params
}
