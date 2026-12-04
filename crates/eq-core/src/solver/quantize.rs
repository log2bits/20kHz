//! Snaps a continuous solution to the device grid, then coordinate descent over neighboring
//! grid values until no single move helps. The level offset stays continuous: it's alignment.

use super::cost::{cost_with_eq, summed_eq};
use super::problem::{Problem, PARAMS_PER_FILTER};
use crate::profile::ValueRange;

const MAX_SWEEPS: usize = 60;
const GAIN_STEP_MOVES: [i32; 4] = [-2, -1, 1, 2];
const Q_STEP_MOVES: [i32; 6] = [-3, -2, -1, 1, 2, 3];
const Q_RATIO_MOVES: [f64; 2] = [1.15, 1.0 / 1.15];
const FREQUENCY_RATIO_MOVES: [f64; 10] = [0.9, 0.95, 0.98, 0.99, 0.995, 1.005, 1.01, 1.02, 1.05, 1.1];
/// Step sizes used for moves when a parameter is continuous.
const CONTINUOUS_GAIN_STEP_DB: f64 = 0.1;
const CONTINUOUS_Q_STEP: f64 = 0.05;
/// Golden-section search for the offset, +/- this many dB around the current one.
const OFFSET_WINDOW_DB: f64 = 3.0;
const GOLDEN_ITERATIONS: usize = 40;

pub(crate) fn quantize(problem: &Problem, continuous: &[f64]) -> (f64, Vec<f64>) {
	let mut params = continuous.to_vec();
	// Locked filters were snapped when they were locked. Parked ones stay at 0 dB.
	let movable: Vec<usize> = (0..problem.filter_count()).filter(|&slot| !problem.locked[slot] && !problem.parked[slot]).collect();
	for &slot in &movable {
		snap_slot(problem, &mut params, slot);
	}
	let points = problem.frequencies.len();
	let mut curves = problem.filter_curves(&params);
	let mut eq = summed_eq(&curves, points);
	let mut best = cost_with_best_offset(problem, &mut params, &eq);
	let mut scratch = Vec::new();
	let mut moved_curve = vec![0.0; points];
	let mut trial_eq = vec![0.0; points];
	for _ in 0..MAX_SWEEPS {
		let mut improved = false;
		for &slot in &movable {
			let base = slot * PARAMS_PER_FILTER;
			for (frequency, gain, q) in moves(problem, &params, slot) {
				let mut trial = params.clone();
				trial[base] = frequency.max(1.0).log10();
				trial[base + 1] = gain;
				trial[base + 2] = q.max(1e-3).log10();
				snap_slot(problem, &mut trial, slot);
				if trial[base..base + PARAMS_PER_FILTER] == params[base..base + PARAMS_PER_FILTER] {
					continue;
				}
				// Only the moved filter changes, and the offset is held while scoring. It's
				// re-fitted once a move is kept.
				problem.filter_curve_into(&trial, slot, &mut moved_curve);
				for i in 0..points {
					trial_eq[i] = eq[i] - curves[slot][i] + moved_curve[i];
				}
				if cost_with_eq(problem, &trial, &trial_eq, &mut scratch) < best - 1e-12 {
					best = cost_with_best_offset(problem, &mut trial, &trial_eq);
					params = trial;
					curves[slot].copy_from_slice(&moved_curve);
					eq.copy_from_slice(&trial_eq);
					improved = true;
				}
			}
		}
		if !improved {
			break;
		}
	}
	(best, params)
}

fn moves(problem: &Problem, params: &[f64], slot: usize) -> Vec<(f64, f64, f64)> {
	let base = slot * PARAMS_PER_FILTER;
	let (frequency, gain, q) = (10f64.powf(params[base]), params[base + 1], 10f64.powf(params[base + 2]));
	let limits = &problem.slots[slot];
	let mut out = Vec::new();
	for steps in GAIN_STEP_MOVES {
		out.push((frequency, limits.gain.neighbor(gain, steps, CONTINUOUS_GAIN_STEP_DB), q));
	}
	for steps in Q_STEP_MOVES {
		out.push((frequency, gain, limits.q.neighbor(q, steps, CONTINUOUS_Q_STEP)));
	}
	for ratio in Q_RATIO_MOVES {
		out.push((frequency, gain, q * ratio));
	}
	for ratio in FREQUENCY_RATIO_MOVES {
		out.push((frequency * ratio, gain, q));
	}
	if let ValueRange::List(_) = limits.fc {
		for steps in [-1, 1] {
			out.push((limits.fc.neighbor(frequency, steps, 0.0), gain, q));
		}
	}
	out
}

/// Puts one slot on the device grid. Continuous frequencies go to whole Hz inside the range.
pub(crate) fn snap_slot(problem: &Problem, params: &mut [f64], slot: usize) {
	let base = slot * PARAMS_PER_FILTER;
	let limits = &problem.slots[slot];
	let frequency = 10f64.powf(params[base]);
	let frequency = match limits.fc {
		ValueRange::Continuous { min, max } => frequency.round().clamp(min.ceil(), max.floor().max(min.ceil())),
		_ => limits.fc.snap(frequency),
	};
	params[base] = frequency.log10();
	let gain_max = problem.upper[base + 1];
	params[base + 1] = limits.gain.snap(params[base + 1]).min(gain_max);
	params[base + 2] = limits.q.snap(10f64.powf(params[base + 2])).log10();
}

/// Cost with the level offset re-fitted by golden-section search. Writes the offset into `params`.
pub(crate) fn cost_with_best_offset(problem: &Problem, params: &mut [f64], eq: &[f64]) -> f64 {
	let offset_index = problem.offset_index();
	let mut scratch = Vec::new();
	let mut evaluate = |offset: f64, params: &mut [f64]| {
		params[offset_index] = offset;
		cost_with_eq(problem, params, eq, &mut scratch)
	};
	let ratio = (5f64.sqrt() - 1.0) / 2.0;
	let (mut low, mut high) = (params[offset_index] - OFFSET_WINDOW_DB, params[offset_index] + OFFSET_WINDOW_DB);
	let (mut left, mut right) = (high - ratio * (high - low), low + ratio * (high - low));
	let (mut left_cost, mut right_cost) = (evaluate(left, params), evaluate(right, params));
	for _ in 0..GOLDEN_ITERATIONS {
		if left_cost < right_cost {
			high = right;
			right = left;
			right_cost = left_cost;
			left = high - ratio * (high - low);
			left_cost = evaluate(left, params);
		} else {
			low = left;
			left = right;
			left_cost = right_cost;
			right = low + ratio * (high - low);
			right_cost = evaluate(right, params);
		}
	}
	let offset = if left_cost < right_cost { left } else { right };
	evaluate(offset, params)
}
