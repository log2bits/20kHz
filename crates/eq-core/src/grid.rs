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

/// A monotone cubic (Fritsch and Carlson) through `values` at rising `positions`, read at each
/// of rising `at`, held flat past the ends. The web app resamples curves with the same one, so a
/// curve read here matches one it reads itself.
pub fn monotone_through(positions: &[f64], values: &[f64], at: &[f64]) -> Vec<f64> {
	if positions.is_empty() {
		return vec![f64::NAN; at.len()];
	}
	let slopes = monotone_slopes(positions, values);
	let last = positions.len() - 1;
	let mut upper = 0;
	at.iter()
		.map(|&position| {
			while upper < positions.len() && positions[upper] < position {
				upper += 1;
			}
			if upper == 0 {
				return values[0];
			}
			if upper == positions.len() {
				return values[last];
			}
			let lower = upper - 1;
			let width = positions[upper] - positions[lower];
			let share = (position - positions[lower]) / width;
			let squared = share * share;
			let cubed = squared * share;
			(2.0 * cubed - 3.0 * squared + 1.0) * values[lower]
				+ (cubed - 2.0 * squared + share) * width * slopes[lower]
				+ (-2.0 * cubed + 3.0 * squared) * values[upper]
				+ (cubed - squared) * width * slopes[upper]
		})
		.collect()
}

/// The slope at each point that keeps a cubic through them from overshooting.
fn monotone_slopes(positions: &[f64], values: &[f64]) -> Vec<f64> {
	let count = values.len();
	if count < 2 {
		return vec![0.0; count];
	}
	let secants: Vec<f64> =
		(0..count - 1).map(|index| (values[index + 1] - values[index]) / (positions[index + 1] - positions[index])).collect();
	(0..count)
		.map(|index| {
			if index == 0 {
				return secants[0];
			}
			if index == count - 1 {
				return secants[count - 2];
			}
			let (before, after) = (secants[index - 1], secants[index]);
			if before * after <= 0.0 {
				return 0.0;
			}
			let width_before = positions[index] - positions[index - 1];
			let width_after = positions[index + 1] - positions[index];
			let weight_before = 2.0 * width_after + width_before;
			let weight_after = width_after + 2.0 * width_before;
			(weight_before + weight_after) / (weight_before / before + weight_after / after)
		})
		.collect()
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
	fn monotone_cubic_passes_through_points_without_overshooting() {
		let positions = [0.0, 1.0, 2.0, 3.0];
		let values = [0.0, 1.0, 1.0, 4.0];
		let read = monotone_through(&positions, &values, &[-1.0, 0.0, 1.0, 1.5, 2.0, 2.5, 3.0, 9.0]);
		assert_eq!(read[0], 0.0);
		assert_eq!(read[1], 0.0);
		assert_eq!(read[2], 1.0);
		assert_eq!(read[3], 1.0, "flat between equal neighbors");
		assert_eq!(read[4], 1.0);
		assert!(read[5] > 1.0 && read[5] < 4.0);
		assert_eq!(read[6], 4.0);
		assert_eq!(read[7], 4.0);
	}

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
