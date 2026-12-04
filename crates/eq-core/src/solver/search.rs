//! Basin hopping and the final polish.

use super::cost::{summed_eq, IDLE_GAIN_DB, MIN_SEPARATION_OCTAVES};
use super::lm::{minimize, Minimizer};
use super::problem::{Problem, PARAMS_PER_FILTER};
use super::rng::Rng;
use crate::filter::{bandwidth_octaves, FilterType};

const HOP_ITERATIONS: usize = 3000;
const POLISH_ITERATIONS: usize = 5000;
/// LM iterations for screening a hop try, moving only the reseeded filters.
const SCREEN_ITERATIONS: usize = 15;
/// A slot spanning more than this many decades counts as wide.
const WIDE_SLOT_DECADES: f64 = 1.0;
const RESEED_GAIN_DB: (f64, f64) = (IDLE_GAIN_DB, 3.0);
const RESEED_Q: (f64, f64) = (0.6, 3.0);
/// Freed filters are reseeded among this share of the fitted points, the worst-fit ones.
const RESEED_SHARE: f64 = 0.5;
const RESEED_ATTEMPTS: usize = 200;
/// Stop hopping after this many rounds in a row without improvement.
const STALE_ROUNDS_TO_STOP: usize = 2;
/// A round has to lower the cost by this share to count as progress.
const WORTHWHILE_IMPROVEMENT: f64 = 1e-3;

struct Candidate {
	cost: f64,
	/// Breaks cost ties, so the result never depends on how tries were split across threads.
	index: usize,
	params: Vec<f64>,
}

impl Candidate {
	fn better_of(a: Candidate, b: Candidate) -> Candidate {
		if (b.cost, b.index) < (a.cost, a.index) {
			b
		} else {
			a
		}
	}
}

/// Runs `f` for each index and keeps the lowest cost, breaking ties by index.
fn best_of(range: std::ops::Range<usize>, f: impl Fn(usize) -> (f64, Vec<f64>) + Sync + Send) -> Candidate {
	let run = |start: usize| {
		let (cost, params) = f(start);
		Candidate { cost: if cost.is_nan() { f64::INFINITY } else { cost }, index: start, params }
	};
	#[cfg(feature = "parallel")]
	{
		use rayon::prelude::*;
		range.into_par_iter().map(run).reduce_with(Candidate::better_of).expect("at least one try")
	}
	#[cfg(not(feature = "parallel"))]
	{
		range.map(run).reduce(Candidate::better_of).expect("at least one try")
	}
}

fn slot_decades(problem: &Problem, slot: usize) -> f64 {
	let base = slot * PARAMS_PER_FILTER;
	problem.upper[base] - problem.lower[base]
}

/// Idle peaks, and the weaker of any crowded same-sign pair, aren't doing their own job.
fn wasted(problem: &Problem, params: &[f64]) -> Vec<usize> {
	let log10_of_2 = 2f64.log10();
	let peaks: Vec<usize> = (0..problem.filter_count()).filter(|&s| problem.filter_types[s] == FilterType::Peak).collect();
	let gain = |slot: usize| params[slot * PARAMS_PER_FILTER + 1];
	let mut out: Vec<usize> = (0..problem.filter_count()).filter(|&s| gain(s).abs() < IDLE_GAIN_DB).collect();
	for (position, &i) in peaks.iter().enumerate() {
		for &j in &peaks[position + 1..] {
			let (a, b) = (i * PARAMS_PER_FILTER, j * PARAMS_PER_FILTER);
			let distance = ((params[a] - params[b]) / log10_of_2).abs();
			let same_sign = gain(i) * gain(j) > 0.0;
			let narrower = bandwidth_octaves(10f64.powf(params[a + 2])).min(bandwidth_octaves(10f64.powf(params[b + 2])));
			let crowded = distance < MIN_SEPARATION_OCTAVES || (same_sign && distance < 0.5 * narrower * 0.9);
			if crowded {
				let weaker = if gain(i).abs() < gain(j).abs() { i } else { j };
				if !out.contains(&weaker) {
					out.push(weaker);
				}
			}
		}
	}
	out
}

/// Each round frees the wasted filters plus the weakest working ones, reseeds them among the
/// worst-fit points (gain sign taken from the residual), refits several variants, and keeps
/// the best if the cost drops. Ranks by cost only; idle filters are retried, never forced.
/// Locked and parked slots are never freed.
pub(crate) struct BasinHop {
	best: Vec<f64>,
	best_cost: f64,
	round: usize,
	rounds: usize,
	tries: usize,
	stale: usize,
	/// The full fit of this round's best try, run one LM iteration per step.
	fitting: Option<Minimizer>,
	finished: bool,
}

impl BasinHop {
	pub(crate) fn new(best: Vec<f64>, best_cost: f64, rounds: usize, tries: usize) -> BasinHop {
		BasinHop { best, best_cost, round: 1, rounds, tries, stale: 0, fitting: None, finished: rounds == 0 }
	}

	pub(crate) fn best(&self) -> (f64, &[f64]) {
		(self.best_cost, &self.best)
	}

	pub(crate) fn is_finished(&self) -> bool {
		self.finished
	}

	/// Screens a round's tries, or runs one LM iteration of the winner's fit. Returns whether
	/// the best answer improved.
	pub(crate) fn step(&mut self, problem: &Problem) -> bool {
		if self.finished {
			return false;
		}
		let Some(fitting) = self.fitting.as_mut() else {
			let screened = self.screen(problem);
			self.fitting = Some(Minimizer::new(problem, &screened, HOP_ITERATIONS, None));
			return false;
		};
		fitting.step(problem);
		if !fitting.is_finished() {
			return false;
		}
		let (attempt_cost, attempt) = self.fitting.take().expect("checked above").into_result();
		let improved = attempt_cost < self.best_cost;
		if improved {
			// Gains this small don't change the EQ audibly, so they don't keep the search going.
			let worthwhile = attempt_cost < self.best_cost * (1.0 - WORTHWHILE_IMPROVEMENT);
			self.stale = if worthwhile { 0 } else { self.stale + 1 };
			(self.best_cost, self.best) = (attempt_cost, attempt);
		} else {
			self.stale += 1;
		}
		self.round += 1;
		self.finished = self.stale >= STALE_ROUNDS_TO_STOP || self.round > self.rounds;
		improved
	}

	/// Each try frees the wasted filters plus one or two working ones of its own, reseeds them
	/// where the fit is worst, and gets a short LM that only moves them. Returns the best try.
	fn screen(&self, problem: &Problem) -> Vec<f64> {
		let movable = |slot: &usize| !problem.locked[*slot] && !problem.parked[*slot];
		let wasted: Vec<usize> = wasted(problem, &self.best).into_iter().filter(movable).collect();
		let working: Vec<usize> = (0..problem.filter_count()).filter(movable).filter(|s| !wasted.contains(s)).collect();
		let tries_start = self.round * self.tries;
		let screened = best_of(tries_start..tries_start + self.tries.max(1), |stream| {
			let mut rng = Rng::new(problem.seed, stream as u64);
			let mut free = wasted.clone();
			for _ in 0..(1 + stream % 2).min(working.len()) {
				let pick = working[rng.index(working.len())];
				if !free.contains(&pick) {
					free.push(pick);
				}
			}
			let start = reseed_worst(problem, &self.best, &free, &mut rng);
			let mut moving = vec![false; problem.param_count()];
			moving[problem.offset_index()] = true;
			for &slot in &free {
				moving[slot * PARAMS_PER_FILTER..(slot + 1) * PARAMS_PER_FILTER].fill(true);
			}
			minimize(problem, &start, SCREEN_ITERATIONS, Some(&moving))
		});
		screened.params
	}
}

/// Polishes the winner on the full grid, one LM iteration per step.
pub(crate) fn polish(problem: &Problem, params: &[f64]) -> Minimizer {
	Minimizer::new(problem, params, POLISH_ITERATIONS, None)
}

/// Moves the `free` filters to random spots among the worst-fit points of what the other
/// filters leave behind.
fn reseed_worst(problem: &Problem, best: &[f64], free: &[usize], rng: &mut Rng) -> Vec<f64> {
	let kept: Vec<usize> = (0..problem.filter_count()).filter(|s| !free.contains(s)).collect();
	let z = residual_z(problem, best, &kept);
	let mut badness: Vec<(f64, usize)> = problem
		.fitted_points()
		.map(|i| {
			let size = z[i].abs();
			(size * (1.0 + 3.0 * (size - 1.0).max(0.0)), i)
		})
		.collect();
	badness.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
	let count = ((badness.len() as f64 * RESEED_SHARE).ceil() as usize).max(1);
	let candidates: Vec<usize> = badness.iter().take(count).map(|&(_, i)| i).collect();
	reseed(problem, best, free, &kept, &candidates, &z, rng)
}

/// z with only the `kept` filters applied.
fn residual_z(problem: &Problem, params: &[f64], kept: &[usize]) -> Vec<f64> {
	let curves: Vec<Vec<f64>> = kept
		.iter()
		.map(|&slot| {
			let mut curve = vec![0.0; problem.frequencies.len()];
			problem.filter_curve_into(params, slot, &mut curve);
			curve
		})
		.collect();
	let eq = summed_eq(&curves, problem.frequencies.len());
	let offset = params[problem.offset_index()];
	(0..problem.frequencies.len()).map(|i| problem.z(i, eq[i], offset)).collect()
}

fn reseed(problem: &Problem, best: &[f64], free: &[usize], kept: &[usize], candidates: &[usize], z: &[f64], rng: &mut Rng) -> Vec<f64> {
	let log10_of_2 = 2f64.log10();
	let mut params = best.to_vec();
	let mut taken: Vec<f64> =
		kept.iter().filter(|&&s| problem.filter_types[s] == FilterType::Peak).map(|&s| params[s * PARAMS_PER_FILTER]).collect();
	for &slot in free {
		let base = slot * PARAMS_PER_FILTER;
		let (fc_low, fc_high) = (problem.lower[base], problem.upper[base]);
		let in_slot: Vec<usize> =
			candidates.iter().copied().filter(|&i| (fc_low..=fc_high).contains(&problem.frequencies[i].log10())).collect();
		let is_peak = problem.filter_types[slot] == FilterType::Peak;
		let far_enough = |log_fc: f64| !is_peak || taken.iter().all(|t| ((log_fc - t) / log10_of_2).abs() >= MIN_SEPARATION_OCTAVES);
		let mut placed = None;
		if !in_slot.is_empty() {
			for _ in 0..RESEED_ATTEMPTS {
				let i = in_slot[rng.index(in_slot.len())];
				let log_fc = problem.frequencies[i].log10();
				// Wide slots need room from the other peaks. A narrow slot is its own room.
				if far_enough(log_fc) || slot_decades(problem, slot) <= WIDE_SLOT_DECADES {
					placed = Some((log_fc, z[i]));
					break;
				}
			}
		}
		let Some((log_fc, z_here)) = placed.or_else(|| {
			if in_slot.is_empty() && slot_decades(problem, slot) <= WIDE_SLOT_DECADES {
				let log_fc = rng.uniform(fc_low, fc_high);
				let nearest = problem.frequencies.iter().position(|f| f.log10() >= log_fc).unwrap_or(problem.frequencies.len() - 1);
				Some((log_fc, z[nearest]))
			} else {
				None
			}
		}) else {
			continue;
		};
		params[base] = log_fc;
		params[base + 1] =
			(-z_here.signum() * rng.uniform(RESEED_GAIN_DB.0, RESEED_GAIN_DB.1)).clamp(problem.lower[base + 1], problem.upper[base + 1]);
		params[base + 2] = rng.uniform(RESEED_Q.0.log10(), RESEED_Q.1.log10()).clamp(problem.lower[base + 2], problem.upper[base + 2]);
		if is_peak {
			taken.push(log_fc);
		}
	}
	params
}
