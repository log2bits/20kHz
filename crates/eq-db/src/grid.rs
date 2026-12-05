//! The one log frequency grid every curve in the database sits on. Sharing it is what makes
//! compensation and similarity plain array math.

pub const GRID_POINTS: usize = 384;
pub const MIN_HZ: f64 = 20.0;
pub const MAX_HZ: f64 = 20000.0;

pub fn frequency_at(index: usize) -> f64 {
	MIN_HZ * (MAX_HZ / MIN_HZ).powf(index as f64 / (GRID_POINTS - 1) as f64)
}

pub fn frequencies() -> Vec<f64> {
	(0..GRID_POINTS).map(frequency_at).collect()
}

/// Where `hz` falls on the grid, as a fractional index.
pub fn position_of(hz: f64) -> f64 {
	(hz / MIN_HZ).ln() / (MAX_HZ / MIN_HZ).ln() * (GRID_POINTS - 1) as f64
}

/// The nearest grid index at or below `hz`, inside the grid.
pub fn index_below(hz: f64) -> usize {
	position_of(hz).floor().clamp(0.0, (GRID_POINTS - 1) as f64) as usize
}

/// A curve on the grid, with the span the source data covered. Outside that span the edge
/// values are held.
#[derive(Debug, Clone, PartialEq)]
pub struct Resampled {
	pub values: Vec<f32>,
	pub first: usize,
	pub last: usize,
}

/// Puts `(hz, db)` points on the grid. Where the source has more than one point per grid step
/// they're averaged over the step, so a dense raw measurement doesn't alias. Elsewhere it
/// interpolates linearly in log frequency.
pub fn resample(points: &[(f64, f64)]) -> Option<Resampled> {
	let mut sorted: Vec<(f64, f64)> = points.iter().copied().filter(|(hz, db)| *hz > 0.0 && hz.is_finite() && db.is_finite()).collect();
	sorted.sort_by(|a, b| a.0.total_cmp(&b.0));
	sorted.dedup_by(|a, b| a.0 == b.0);
	if sorted.len() < 2 {
		return None;
	}
	let positions: Vec<f64> = sorted.iter().map(|(hz, _)| position_of(*hz)).collect();
	let levels: Vec<f64> = sorted.iter().map(|(_, db)| *db).collect();
	let mut values = Vec::with_capacity(GRID_POINTS);
	let mut lower = 0;
	for index in 0..GRID_POINTS {
		let center = index as f64;
		while lower + 1 < positions.len() && positions[lower + 1] <= center {
			lower += 1;
		}
		let start = positions.partition_point(|&position| position < center - 0.5);
		let end = positions.partition_point(|&position| position < center + 0.5);
		let value = if end - start >= 2 {
			levels[start..end].iter().sum::<f64>() / (end - start) as f64
		} else if center <= positions[0] {
			levels[0]
		} else if center >= positions[positions.len() - 1] {
			levels[levels.len() - 1]
		} else {
			let span = positions[lower + 1] - positions[lower];
			let fraction = (center - positions[lower]) / span;
			levels[lower] + fraction * (levels[lower + 1] - levels[lower])
		};
		values.push(value as f32);
	}
	let first = positions[0].ceil().clamp(0.0, (GRID_POINTS - 1) as f64) as usize;
	let last = positions[positions.len() - 1].floor().clamp(0.0, (GRID_POINTS - 1) as f64) as usize;
	Some(Resampled { values, first, last: last.max(first) })
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn the_grid_runs_from_20_hz_to_20_khz() {
		assert!((frequency_at(0) - MIN_HZ).abs() < 1e-9);
		assert!((frequency_at(GRID_POINTS - 1) - MAX_HZ).abs() < 1e-6);
		assert!((position_of(frequency_at(100)) - 100.0).abs() < 1e-9);
	}

	#[test]
	fn a_sparse_line_interpolates_in_log_frequency() {
		let points = [(20.0, 0.0), (20000.0, 30.0)];
		let curve = resample(&points).unwrap();
		assert!((curve.values[GRID_POINTS / 2] - 15.0).abs() < 0.1);
		assert_eq!((curve.first, curve.last), (0, GRID_POINTS - 1));
	}

	#[test]
	fn a_dense_measurement_is_averaged_over_each_step() {
		// Alternating +1 and -1 every point, far denser than the grid, averages out to about 0.
		let points: Vec<(f64, f64)> =
			(0..50000).map(|i| (20.0 * 1000f64.powf(i as f64 / 49999.0), if i % 2 == 0 { 1.0 } else { -1.0 })).collect();
		let curve = resample(&points).unwrap();
		assert!(curve.values.iter().all(|value| value.abs() < 0.2));
	}

	#[test]
	fn edges_hold_outside_the_measured_span() {
		let points = [(100.0, 5.0), (1000.0, 5.0), (10000.0, -5.0)];
		let curve = resample(&points).unwrap();
		assert_eq!(curve.values[0], 5.0);
		assert_eq!(curve.values[GRID_POINTS - 1], -5.0);
		assert_eq!(curve.first, index_below(100.0) + 1);
	}
}
