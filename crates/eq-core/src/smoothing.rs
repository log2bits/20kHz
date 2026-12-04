//! Smoothing by ERB, fractional octave, or REW-style variable width.

use crate::curve::Curve;
use crate::grid::{interp_log, log_grid};
use serde::{Deserialize, Serialize};

/// Dense grid the smoothers work on before resampling back to the curve's own frequencies.
const DENSE_POINTS: usize = 2400;
/// Gaussian full width at half maximum, in standard deviations.
const FWHM_PER_SIGMA: f64 = 2.3548;
/// Gaussian weights past this many sigma are skipped.
const GAUSSIAN_CUTOFF_SIGMA: f64 = 4.0;
/// Lowest frequency the smoothers look at. Real measurements below this are noise.
const SMOOTHING_FLOOR_HZ: f64 = 5.0;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "kind")]
pub enum Smoothing {
	None,
	/// Gaussian on the ERB-number axis, `width` ERB at half maximum, averaged in power.
	Erb {
		width: f64,
	},
	/// Rectangular window `1/fraction` octave wide, like 1/3 or 1/48.
	FractionalOctave {
		fraction: f64,
		averaging: Averaging,
	},
	/// 1/48 octave below 100 Hz widening to 1/3 octave at 10 kHz and up (the REW "variable" style).
	Variable {
		averaging: Averaging,
	},
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Averaging {
	/// Averages power. Fills narrow dips more than it flattens narrow peaks, which matches hearing.
	#[default]
	Power,
	Db,
}

impl Smoothing {
	pub fn is_off(&self) -> bool {
		match self {
			Smoothing::None => true,
			Smoothing::Erb { width } => *width <= 0.0,
			Smoothing::FractionalOctave { fraction, .. } => *fraction <= 0.0,
			Smoothing::Variable { .. } => false,
		}
	}

	pub fn describe(&self) -> String {
		match self {
			Smoothing::None => "unsmoothed".into(),
			Smoothing::Erb { width } => format!("{width} ERB smoothed"),
			Smoothing::FractionalOctave { fraction, .. } => format!("1/{fraction} octave smoothed"),
			Smoothing::Variable { .. } => "variable smoothed".into(),
		}
	}
}

/// Glasberg and Moore ERB-number scale.
pub fn erb_number(frequency: f64) -> f64 {
	21.4 * (4.37 * frequency / 1000.0 + 1.0).log10()
}

pub fn smooth(curve: &Curve, smoothing: Smoothing) -> Curve {
	if curve.len() < 2 || smoothing.is_off() {
		return curve.clone();
	}
	curve.derived(smooth_onto(curve, smoothing, &curve.frequencies), smoothing.describe())
}

/// Smoothed values sampled straight onto `output` frequencies, skipping a round trip through
/// the curve's own points.
pub fn smooth_onto(curve: &Curve, smoothing: Smoothing, output: &[f64]) -> Vec<f64> {
	let (frequencies, values) = (&curve.frequencies, &curve.values);
	if curve.len() < 2 || smoothing.is_off() {
		return interp_log(output, frequencies, values);
	}
	match smoothing {
		Smoothing::None => unreachable!(),
		Smoothing::Erb { width } => smooth_erb(frequencies, values, width, output),
		Smoothing::FractionalOctave { fraction, averaging } => smooth_octave(frequencies, values, averaging, |_| 1.0 / fraction, output),
		Smoothing::Variable { averaging } => smooth_octave(frequencies, values, averaging, variable_width_octaves, output),
	}
}

fn smooth_erb(frequencies: &[f64], values: &[f64], width: f64, output: &[f64]) -> Vec<f64> {
	let dense = dense_grid(frequencies);
	let dense_values = interp_log(&dense, frequencies, values);
	let erb: Vec<f64> = dense.iter().map(|&f| erb_number(f)).collect();
	let spacing = point_spacing(&erb);
	let power: Vec<f64> = dense_values.iter().map(|v| db_to_power(*v)).collect();
	let sigma = width / FWHM_PER_SIGMA;
	// Evaluated straight at each output point. The ERB axis is sorted, so each window is a slice.
	output
		.iter()
		.map(|&frequency| {
			let center = erb_number(frequency);
			let start = erb.partition_point(|&e| (center - e) / sigma > GAUSSIAN_CUTOFF_SIGMA);
			let (mut weighted, mut total) = (0.0, 0.0);
			for j in start..dense.len() {
				let u = (erb[j] - center) / sigma;
				if u > GAUSSIAN_CUTOFF_SIGMA {
					break;
				}
				let weight = (-0.5 * u * u).exp() * spacing[j];
				weighted += weight * power[j];
				total += weight;
			}
			if total > 0.0 {
				power_to_db(weighted / total)
			} else {
				interp_log(&[frequency], &dense, &dense_values)[0]
			}
		})
		.collect()
}

/// Rectangular window on log2 frequency. `width_at(frequency)` gives the window width in octaves.
fn smooth_octave(frequencies: &[f64], values: &[f64], averaging: Averaging, width_at: impl Fn(f64) -> f64, output: &[f64]) -> Vec<f64> {
	let dense = dense_grid(frequencies);
	let dense_values = interp_log(&dense, frequencies, values);
	let octaves: Vec<f64> = dense.iter().map(|f| f.log2()).collect();
	let linear: Vec<f64> = match averaging {
		Averaging::Power => dense_values.iter().map(|v| db_to_power(*v)).collect(),
		Averaging::Db => dense_values.clone(),
	};
	// Prefix sums make each window O(1). The dense grid is evenly spaced in log frequency.
	let mut prefix = vec![0.0; linear.len() + 1];
	for (i, value) in linear.iter().enumerate() {
		prefix[i + 1] = prefix[i] + value;
	}
	let smoothed: Vec<f64> = (0..dense.len())
		.map(|i| {
			let half_width = width_at(dense[i]) / 2.0;
			let low = octaves.partition_point(|&o| o < octaves[i] - half_width);
			let high = octaves.partition_point(|&o| o <= octaves[i] + half_width).max(low + 1);
			let mean = (prefix[high] - prefix[low]) / (high - low) as f64;
			match averaging {
				Averaging::Power => power_to_db(mean),
				Averaging::Db => mean,
			}
		})
		.collect();
	interp_log(output, &dense, &smoothed)
}

fn variable_width_octaves(frequency: f64) -> f64 {
	const NARROW_BELOW_HZ: f64 = 100.0;
	const WIDE_ABOVE_HZ: f64 = 10000.0;
	const NARROW_OCTAVES: f64 = 1.0 / 48.0;
	const WIDE_OCTAVES: f64 = 1.0 / 3.0;
	let t = ((frequency / NARROW_BELOW_HZ).log10() / (WIDE_ABOVE_HZ / NARROW_BELOW_HZ).log10()).clamp(0.0, 1.0);
	NARROW_OCTAVES + t * (WIDE_OCTAVES - NARROW_OCTAVES)
}

fn dense_grid(frequencies: &[f64]) -> Vec<f64> {
	let low = frequencies[0].max(SMOOTHING_FLOOR_HZ);
	let high = frequencies[frequencies.len() - 1].max(low * 1.001);
	log_grid(DENSE_POINTS, low, high)
}

/// Width each point covers on a (possibly uneven) axis.
fn point_spacing(axis: &[f64]) -> Vec<f64> {
	let n = axis.len();
	(0..n)
		.map(|i| {
			let before = if i > 0 { axis[i] - axis[i - 1] } else { axis[1] - axis[0] };
			let after = if i + 1 < n { axis[i + 1] - axis[i] } else { before };
			(before + after) / 2.0
		})
		.collect()
}

pub fn db_to_power(db: f64) -> f64 {
	10f64.powf(db / 10.0)
}

pub fn power_to_db(power: f64) -> f64 {
	10.0 * power.log10()
}

#[cfg(test)]
mod tests {
	use super::*;

	fn flat(value: f64) -> Curve {
		let frequencies = log_grid(500, 20.0, 20000.0);
		Curve::from_pairs("flat", frequencies.iter().map(|f| (*f, value)).collect())
	}

	#[test]
	fn flat_stays_flat() {
		for smoothing in [
			Smoothing::Erb { width: 1.0 },
			Smoothing::FractionalOctave { fraction: 3.0, averaging: Averaging::Power },
			Smoothing::FractionalOctave { fraction: 48.0, averaging: Averaging::Db },
			Smoothing::Variable { averaging: Averaging::Power },
		] {
			let smoothed = smooth(&flat(-3.0), smoothing);
			assert!(smoothed.values.iter().all(|v| (v + 3.0).abs() < 1e-9), "{smoothing:?}");
			assert_eq!(smoothed.history, vec![smoothing.describe()]);
		}
	}

	#[test]
	fn power_averaging_fills_a_dip_more_than_it_flattens_a_peak() {
		let notch = |sign: f64| {
			let frequencies = log_grid(500, 20.0, 20000.0);
			let pairs = frequencies.iter().map(|&f| (f, if (f / 3000.0).log2().abs() < 0.05 { sign * 15.0 } else { 0.0 })).collect();
			let smoothed = smooth(&Curve::from_pairs("n", pairs), Smoothing::Erb { width: 1.0 });
			smoothed.value_at(3000.0)
		};
		let (peak, dip) = (notch(1.0), notch(-1.0));
		assert!(peak > 0.0 && dip < 0.0);
		assert!(peak.abs() > dip.abs(), "peak {peak} dip {dip}");
	}

	#[test]
	fn erb_numbers_match_glasberg_moore() {
		assert!((erb_number(1000.0) - 15.62).abs() < 0.01);
	}
}
