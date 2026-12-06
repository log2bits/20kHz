//! Before and after curves and statistics for a solution or an existing preset.

use super::problem::{BandCost, Problem};
use super::Volume;
use crate::filter::Filter;
use serde::{Deserialize, Serialize};

/// Error SD and slope are measured over this range, as in Olive et al.'s preference models.
const STATS_RANGE_HZ: (f64, f64) = (50.0, 10000.0);
const OFFSET_SCAN_STEP_DB: f64 = 0.1;
const OFFSET_SCAN_RANGE_DB: f64 = 30.0;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ShapeStats {
	/// Share of fitted points with |z| > 1, in percent.
	pub outside_percent: f64,
	/// RMS of z over the fitted points (smoothed response).
	pub rms_z: f64,
	/// Standard deviation of the unsmoothed error against the center, 50 Hz to 10 kHz.
	pub error_sd_db: f64,
	/// |slope| of that error in dB per decade. SD and slope are the two terms of the
	/// over-ear preference model.
	pub error_slope_db_per_decade: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct FilterReport {
	pub filter: Filter,
	/// How much rms z grows if this filter is removed and nothing is refitted.
	pub knockout_rms_z: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Report {
	pub frequencies: Vec<f64>,
	/// Compensated and smoothed, each level-aligned to the center.
	pub before: Vec<f64>,
	pub after: Vec<f64>,
	pub before_unsmoothed: Vec<f64>,
	pub after_unsmoothed: Vec<f64>,
	pub eq: Vec<f64>,
	/// Target or bounds center.
	pub center: Vec<f64>,
	/// Distance from center to the bounds, or the target tolerance.
	pub half_width: Vec<f64>,
	pub is_bounds: bool,
	pub before_stats: ShapeStats,
	pub after_stats: ShapeStats,
	pub offset_before_db: f64,
	pub offset_after_db: f64,
	pub preamp: f64,
	/// Highest point of the summed EQ.
	pub max_eq_db: f64,
	/// ERB-weighted average of the EQ, a rough loudness change.
	pub eq_erb_mean_db: f64,
	/// How much louder the EQ with its preamp is on average, by the same measure.
	pub volume_change_db: f64,
	pub filters: Vec<FilterReport>,
}

pub(crate) fn build(problem: &Problem, params: &[f64]) -> Report {
	let filters = problem.output_filters(params);
	build_with_offset(problem, &filters, problem.basis.chain_db(&filters), params[problem.offset_index()])
}

/// For an existing parametric preset, level-aligned to the goal.
pub(crate) fn build_for_filters(problem: &Problem, filters: &[Filter]) -> Report {
	build_for_eq(problem, filters, problem.basis.chain_db(filters))
}

/// For an EQ given as a curve on the problem's grid, like a graphic EQ. There are no filters
/// to knock out.
pub(crate) fn build_for_curve(problem: &Problem, eq: Vec<f64>) -> Report {
	build_for_eq(problem, &[], eq)
}

fn build_for_eq(problem: &Problem, filters: &[Filter], eq: Vec<f64>) -> Report {
	let offset = best_data_offset(problem, &eq);
	build_with_offset(problem, filters, eq, offset)
}

fn build_with_offset(problem: &Problem, filters: &[Filter], eq: Vec<f64>, offset: f64) -> Report {
	let points = problem.frequencies.len();
	let zeros = vec![0.0; points];
	let offset_before = best_data_offset(problem, &zeros);
	let shifted = |values: &[f64], eq: &[f64], offset: f64| -> Vec<f64> { (0..points).map(|i| values[i] + eq[i] + offset).collect() };
	let before = shifted(&problem.response, &zeros, offset_before);
	let after = shifted(&problem.response, &eq, offset);
	let before_unsmoothed = shifted(&problem.response_unsmoothed, &zeros, offset_before);
	let after_unsmoothed = shifted(&problem.response_unsmoothed, &eq, offset);

	let base_rms = rms_z(problem, &eq, offset);
	let filter_reports = filters
		.iter()
		.map(|filter| {
			let alone = problem.basis.magnitude_db(filter);
			let without: Vec<f64> = eq.iter().zip(&alone).map(|(e, a)| e - a).collect();
			FilterReport { filter: *filter, knockout_rms_z: rms_z(problem, &without, offset) - base_rms }
		})
		.collect();
	let max_eq = eq.iter().copied().fold(f64::NEG_INFINITY, f64::max);
	let eq_erb_mean: f64 = eq.iter().zip(&problem.erb_weights).map(|(e, w)| e * w).sum();
	let preamp = match (problem.has_preamp, problem.volume) {
		(false, _) | (true, Volume::Unchanged) => 0.0,
		(true, Volume::KeepVolume) => -eq_erb_mean,
		(true, _) => -max_eq.max(0.0),
	};
	Report {
		before_stats: shape_stats(problem, &before, &before_unsmoothed),
		after_stats: shape_stats(problem, &after, &after_unsmoothed),
		frequencies: problem.frequencies.clone(),
		center: problem.center.clone(),
		half_width: problem.half_width.clone(),
		is_bounds: problem.is_bounds,
		offset_before_db: offset_before,
		offset_after_db: offset,
		preamp,
		max_eq_db: max_eq,
		eq_erb_mean_db: eq_erb_mean,
		volume_change_db: eq_erb_mean + preamp,
		filters: filter_reports,
		before,
		after,
		before_unsmoothed,
		after_unsmoothed,
		eq,
	}
}

fn shape_stats(problem: &Problem, aligned: &[f64], aligned_unsmoothed: &[f64]) -> ShapeStats {
	let fitted: Vec<usize> = problem.fitted_points().collect();
	let z = |i: usize| (aligned[i] - problem.center[i]) / problem.half_width[i];
	let outside = fitted.iter().filter(|&&i| z(i).abs() > 1.0).count();
	let rms = (fitted.iter().map(|&i| z(i).powi(2)).sum::<f64>() / fitted.len() as f64).sqrt();
	let (sd, slope) = error_sd_and_slope(problem, aligned_unsmoothed);
	ShapeStats {
		outside_percent: 100.0 * outside as f64 / fitted.len() as f64,
		rms_z: rms,
		error_sd_db: sd,
		error_slope_db_per_decade: slope,
	}
}

fn error_sd_and_slope(problem: &Problem, values: &[f64]) -> (f64, f64) {
	let points: Vec<usize> = (0..problem.frequencies.len())
		.filter(|&i| problem.frequencies[i] >= STATS_RANGE_HZ.0 && problem.frequencies[i] <= STATS_RANGE_HZ.1)
		.collect();
	let x: Vec<f64> = points.iter().map(|&i| problem.frequencies[i].log10()).collect();
	let error: Vec<f64> = points.iter().map(|&i| values[i] - problem.center[i]).collect();
	let n = x.len() as f64;
	let (mean_x, mean_error) = (x.iter().sum::<f64>() / n, error.iter().sum::<f64>() / n);
	let sd = (error.iter().map(|e| (e - mean_error).powi(2)).sum::<f64>() / n).sqrt();
	let covariance: f64 = x.iter().zip(&error).map(|(a, b)| (a - mean_x) * (b - mean_error)).sum();
	let variance: f64 = x.iter().map(|a| (a - mean_x).powi(2)).sum();
	(sd, (covariance / variance).abs())
}

fn rms_z(problem: &Problem, eq: &[f64], offset: f64) -> f64 {
	let z = problem.misses(eq, offset).z;
	let fitted: Vec<usize> = problem.fitted_points().collect();
	(fitted.iter().map(|&i| z[i].powi(2)).sum::<f64>() / fitted.len() as f64).sqrt()
}

/// Band cost alone, without the regularizers, for aligning a curve to the goal.
fn data_cost(problem: &Problem, eq: &[f64], offset: f64) -> f64 {
	let margin = problem.regularization.keep_shape_margin;
	let misses = problem.misses(eq, offset);
	let band: f64 = problem
		.fitted_points()
		.map(|i| {
			let z = misses.z[i];
			let weight = problem.point_weights[i].powi(2);
			weight
				* match problem.band_cost {
					BandCost::Squared => z * z,
					// The tiny z^2 term picks a center when the whole curve fits inside.
					BandCost::KeepShape => (z.abs() - margin).max(0.0).powi(2) + 1e-6 * z * z,
				}
		})
		.sum();
	band + problem.error_shapes.as_ref().map_or(0.0, |shapes| shapes.amounts_cost(&misses.shape_amounts))
}

/// Level offset that best aligns `response + eq` with the goal: a coarse scan, then golden section.
pub(crate) fn best_data_offset(problem: &Problem, eq: &[f64]) -> f64 {
	let steps = (2.0 * OFFSET_SCAN_RANGE_DB / OFFSET_SCAN_STEP_DB) as usize;
	let start = problem.initial_offset - OFFSET_SCAN_RANGE_DB;
	let coarse = (0..=steps)
		.map(|i| start + i as f64 * OFFSET_SCAN_STEP_DB)
		.min_by(|a, b| data_cost(problem, eq, *a).total_cmp(&data_cost(problem, eq, *b)))
		.unwrap();
	let ratio = (5f64.sqrt() - 1.0) / 2.0;
	let (mut low, mut high) = (coarse - OFFSET_SCAN_STEP_DB, coarse + OFFSET_SCAN_STEP_DB);
	for _ in 0..40 {
		let (left, right) = (high - ratio * (high - low), low + ratio * (high - low));
		if data_cost(problem, eq, left) < data_cost(problem, eq, right) {
			high = right;
		} else {
			low = left;
		}
	}
	(low + high) / 2.0
}
