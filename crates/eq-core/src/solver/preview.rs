//! Curves to draw before there's a goal to solve for: the measurement with the DF removed, and
//! whatever EQ is on screen.

use super::problem::GRID_POINTS;
use crate::curve::{Curve, Domain};
use crate::filter::{Filter, FrequencyBasis, DEFAULT_SAMPLE_RATE};
use crate::grid::{interp_log, log_grid, AUDIBLE_MAX_HZ, AUDIBLE_MIN_HZ};
use crate::smoothing::{smooth_onto, Smoothing};
use serde::{Deserialize, Serialize};

/// With no goal to line it up against, the measurement is shifted so its average over this
/// range is 0 dB.
const LEVEL_FROM_HZ: f64 = 200.0;
const LEVEL_TO_HZ: f64 = 2000.0;

#[derive(Clone, Debug, Deserialize)]
pub struct PreviewRequest {
	pub measurement: Option<Curve>,
	/// The DF curve, taken off a raw measurement.
	pub compensation: Option<Curve>,
	#[serde(default = "default_sample_rate")]
	pub sample_rate: f64,
	pub filters: Vec<Filter>,
}

fn default_sample_rate() -> f64 {
	DEFAULT_SAMPLE_RATE
}

#[derive(Clone, Debug, Serialize)]
pub struct Preview {
	pub frequencies: Vec<f64>,
	/// The measurement, DF-compensated and leveled. Missing with no measurement.
	pub before: Option<Vec<f64>>,
	/// `before` with the EQ applied.
	pub after: Option<Vec<f64>>,
	/// Summed EQ in dB.
	pub eq: Vec<f64>,
	/// Each filter's own curve, in order.
	pub filters: Vec<Vec<f64>>,
}

pub fn preview(request: &PreviewRequest) -> Preview {
	let frequencies = log_grid(GRID_POINTS, AUDIBLE_MIN_HZ, AUDIBLE_MAX_HZ);
	let basis = FrequencyBasis::new(&frequencies, request.sample_rate);
	let filters: Vec<Vec<f64>> = request.filters.iter().map(|filter| basis.magnitude_db(filter)).collect();
	let eq = basis.chain_db(&request.filters);
	let before = request.measurement.as_ref().filter(|curve| curve.len() >= 2).map(|measurement| {
		let mut values = smooth_onto(measurement, Smoothing::None, &frequencies);
		if let (Domain::Raw, Some(compensation)) = (measurement.meta.domain, &request.compensation) {
			let df = interp_log(&frequencies, &compensation.frequencies, &compensation.values);
			values.iter_mut().zip(df).for_each(|(value, df)| *value -= df);
		}
		let level = level_of(&frequencies, &values);
		values.iter_mut().for_each(|value| *value -= level);
		values
	});
	let after = before.as_ref().map(|before| before.iter().zip(&eq).map(|(value, eq)| value + eq).collect());
	Preview { frequencies, before, after, eq, filters }
}

fn level_of(frequencies: &[f64], values: &[f64]) -> f64 {
	let in_range: Vec<f64> =
		frequencies.iter().zip(values).filter(|(&f, _)| (LEVEL_FROM_HZ..=LEVEL_TO_HZ).contains(&f)).map(|(_, &v)| v).collect();
	in_range.iter().sum::<f64>() / in_range.len().max(1) as f64
}

#[cfg(test)]
mod tests {
	use super::*;

	fn flat(level: f64) -> Curve {
		Curve::from_pairs("flat", vec![(20.0, level), (1000.0, level), (20000.0, level)])
	}

	#[test]
	fn a_flat_measurement_levels_to_zero_and_takes_the_eq() {
		let request = PreviewRequest {
			measurement: Some(flat(85.0)),
			compensation: None,
			sample_rate: DEFAULT_SAMPLE_RATE,
			filters: vec![Filter::peak(1000.0, 6.0, 1.0)],
		};
		let preview = preview(&request);
		let before = preview.before.unwrap();
		assert!(before.iter().all(|value| value.abs() < 1e-9));
		let peak = preview.after.unwrap().iter().copied().fold(f64::MIN, f64::max);
		assert!((peak - 6.0).abs() < 0.1);
		assert_eq!(preview.filters.len(), 1);
	}

	#[test]
	fn no_measurement_still_draws_the_eq() {
		let request = PreviewRequest { measurement: None, compensation: None, sample_rate: DEFAULT_SAMPLE_RATE, filters: vec![] };
		let preview = preview(&request);
		assert!(preview.before.is_none());
		assert!(preview.eq.iter().all(|value| *value == 0.0));
	}
}
