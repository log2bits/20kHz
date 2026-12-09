//! How much louder an EQ makes things, measured the way loudness meters measure it (LUFS):
//! pink noise, K-weighted as in ITU-R BS.1770, over the whole audible range. K-weighting rolls
//! off the deep bass and lifts the treble a few dB, roughly as the head and ears do. The web
//! app's level matching uses the same measure, so a preset that keeps the volume plays at the
//! level it's matched to.

use std::f64::consts::PI;

/// The rate BS.1770 gives its K-weighting coefficients at.
const SAMPLE_RATE: f64 = 48000.0;

/// BS.1770's two K-weighting stages at 48 kHz, a high shelf then a high-pass, as (b, a).
const K_WEIGHTING: [([f64; 3], [f64; 3]); 2] = [
	([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585]),
	([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621]),
];

fn squared_magnitude(coefficients: &[f64; 3], angle: f64) -> f64 {
	let real = coefficients[0] + coefficients[1] * angle.cos() + coefficients[2] * (2.0 * angle).cos();
	let imaginary = -coefficients[1] * angle.sin() - coefficients[2] * (2.0 * angle).sin();
	real * real + imaginary * imaginary
}

/// K-weighting's power gain at `frequency`.
fn k_weighting_power(frequency: f64) -> f64 {
	let angle = 2.0 * PI * frequency / SAMPLE_RATE;
	K_WEIGHTING.iter().map(|(b, a)| squared_magnitude(b, angle) / squared_magnitude(a, angle)).product()
}

/// How much each point of a log-spaced grid counts toward loudness, summing to 1. Pink noise
/// has the same power at every point of a log grid, so the K-weighting alone sets the share.
pub fn loudness_weights(frequencies: &[f64]) -> Vec<f64> {
	let raw: Vec<f64> = frequencies.iter().map(|&frequency| k_weighting_power(frequency)).collect();
	let total: f64 = raw.iter().sum();
	raw.iter().map(|weight| weight / total).collect()
}

/// The change in loudness, in dB, of an EQ curve in dB on the grid `weights` came from.
pub fn loudness_change_db(eq: &[f64], weights: &[f64]) -> f64 {
	let power: f64 = eq.iter().zip(weights).map(|(level, weight)| weight * 10f64.powf(level / 10.0)).sum();
	10.0 * power.log10()
}

/// Each point's share of the EQ'd power, summing to 1. It's also how fast
/// `loudness_change_db` moves per dB at each point, which the fit needs to hold it at 0.
pub fn loudness_shares(eq: &[f64], weights: &[f64]) -> Vec<f64> {
	let powers: Vec<f64> = eq.iter().zip(weights).map(|(level, weight)| weight * 10f64.powf(level / 10.0)).collect();
	let total: f64 = powers.iter().sum();
	powers.iter().map(|power| power / total).collect()
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::grid::log_grid;

	#[test]
	fn flat_gain_changes_loudness_by_itself() {
		let frequencies = log_grid(200, 20.0, 20000.0);
		let weights = loudness_weights(&frequencies);
		assert!((loudness_change_db(&vec![-3.0; frequencies.len()], &weights) + 3.0).abs() < 1e-9);
	}

	#[test]
	fn shares_are_the_slope() {
		let frequencies = log_grid(200, 20.0, 20000.0);
		let weights = loudness_weights(&frequencies);
		let eq: Vec<f64> = frequencies.iter().map(|f| 6.0 * (f / 1000.0).log2().sin()).collect();
		let shares = loudness_shares(&eq, &weights);
		let step = 1e-6;
		let mut nudged = eq.clone();
		nudged[120] += step;
		let slope = (loudness_change_db(&nudged, &weights) - loudness_change_db(&eq, &weights)) / step;
		assert!((slope - shares[120]).abs() < 1e-6);
	}

	#[test]
	fn treble_counts_more_than_deep_bass() {
		let frequencies = log_grid(200, 20.0, 20000.0);
		let weights = loudness_weights(&frequencies);
		let boost_where =
			|low: f64, high: f64| -> Vec<f64> { frequencies.iter().map(|&f| if f >= low && f < high { 6.0 } else { 0.0 }).collect() };
		assert!(loudness_change_db(&boost_where(4000.0, 8000.0), &weights) > loudness_change_db(&boost_where(30.0, 60.0), &weights));
	}
}
