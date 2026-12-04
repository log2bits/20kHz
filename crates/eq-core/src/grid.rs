//! Log-spaced frequency grids and interpolation on log frequency.

pub const AUDIBLE_MIN_HZ: f64 = 20.0;
pub const AUDIBLE_MAX_HZ: f64 = 20000.0;

/// `count` points from `low` to `high`, evenly spaced in log frequency, both ends included.
pub fn log_grid(count: usize, low: f64, high: f64) -> Vec<f64> {
	assert!(count >= 2 && low > 0.0 && high > low, "bad grid {count} {low}..{high}");
	let ratio = high / low;
	(0..count).map(|i| low * ratio.powf(i as f64 / (count - 1) as f64)).collect()
}

/// Linear interpolation on log frequency, held flat past the ends (like numpy's interp).
pub fn interp_log(query: &[f64], frequencies: &[f64], values: &[f64]) -> Vec<f64> {
	let log_frequencies: Vec<f64> = frequencies.iter().map(|f| f.ln()).collect();
	query.iter().map(|&q| interp_sorted(&log_frequencies, values, q.ln())).collect()
}

pub fn interp_log_one(frequencies: &[f64], values: &[f64], frequency: f64) -> f64 {
	assert!(!frequencies.is_empty(), "interpolating an empty curve");
	let index = frequencies.partition_point(|&f| f <= frequency);
	if index == 0 {
		return values[0];
	}
	if index >= frequencies.len() {
		return values[values.len() - 1];
	}
	let (low, high) = (frequencies[index - 1].ln(), frequencies[index].ln());
	let t = (frequency.ln() - low) / (high - low);
	values[index - 1] + t * (values[index] - values[index - 1])
}

fn interp_sorted(xs: &[f64], ys: &[f64], x: f64) -> f64 {
	assert!(!xs.is_empty(), "interpolating an empty curve");
	if x <= xs[0] {
		return ys[0];
	}
	let last = xs.len() - 1;
	if x >= xs[last] {
		return ys[last];
	}
	let i = xs.partition_point(|&v| v <= x) - 1;
	let t = (x - xs[i]) / (xs[i + 1] - xs[i]);
	ys[i] + t * (ys[i + 1] - ys[i])
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn grid_hits_both_ends() {
		let grid = log_grid(320, 20.0, 20000.0);
		assert_eq!(grid.len(), 320);
		assert!((grid[0] - 20.0).abs() < 1e-9);
		assert!((grid[319] - 20000.0).abs() < 1e-6);
	}

	#[test]
	fn interpolates_on_log_frequency_and_clamps() {
		let frequencies = [100.0, 1000.0];
		let values = [0.0, 10.0];
		let out = interp_log(&[10.0, 100.0, 316.227_766, 1000.0, 5000.0], &frequencies, &values);
		assert_eq!(out[0], 0.0);
		assert!((out[2] - 5.0).abs() < 1e-6);
		assert_eq!(out[4], 10.0);
		assert!((interp_log_one(&frequencies, &values, 316.227_766) - 5.0).abs() < 1e-6);
	}
}
