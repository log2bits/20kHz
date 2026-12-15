//! Leveling, distances and medians for curves on the grid, over the whole grid or a band of it.

use eq_db::grid::{self, GRID_POINTS};

/// A grid value, f32 for curves as stored and f64 for sums that need the room.
pub trait Value: Copy + Into<f64> {
	fn from_f64(value: f64) -> Self;
}

impl Value for f32 {
	fn from_f64(value: f64) -> f32 {
		value as f32
	}
}

impl Value for f64 {
	fn from_f64(value: f64) -> f64 {
		value
	}
}

/// Which grid points fall from `low_hz` up to `high_hz`, both included.
pub fn band(low_hz: f64, high_hz: f64) -> Vec<bool> {
	(0..GRID_POINTS).map(|point| (low_hz..=high_hz).contains(&grid::frequency_at(point))).collect()
}

/// Which grid points fall from `low_hz` up to but not including `high_hz`, so two bands that
/// share an edge don't share a point.
pub fn band_below(low_hz: f64, high_hz: f64) -> Vec<bool> {
	(0..GRID_POINTS).map(|point| (low_hz..high_hz).contains(&grid::frequency_at(point))).collect()
}

/// The mean of `values` over `band`, or of all of them without one.
pub fn mean_in<T: Value>(values: &[T], band: Option<&[bool]>) -> f64 {
	let (sum, count) = values
		.iter()
		.enumerate()
		.filter(|(point, _)| band.is_none_or(|band| band[*point]))
		.fold((0.0, 0), |(sum, count), (_, &value)| (sum + value.into(), count + 1));
	sum / f64::from(count.max(1))
}

/// `values` less their mean over `band`, or over all of them without one.
pub fn leveled<T: Value>(values: &[T], band: Option<&[bool]>) -> Vec<T> {
	let level = mean_in(values, band);
	values.iter().map(|&value| T::from_f64(value.into() - level)).collect()
}

/// The RMS of `values` over `band`, or over all of them without one.
pub fn rms<T: Value>(values: &[T], band: Option<&[bool]>) -> f64 {
	let squares: Vec<f64> = values.iter().map(|&value| value.into().powi(2)).collect();
	mean_in(&squares, band).sqrt()
}

/// How far apart `a` and `b` are over `band` once level there.
pub fn leveled_distance(a: &[f32], b: &[f32], band: &[bool]) -> f64 {
	let difference: Vec<f32> = a.iter().zip(b).map(|(a, b)| a - b).collect();
	rms(&leveled(&difference, Some(band)), Some(band))
}

/// The RMS of the difference over the whole grid, with no leveling.
pub fn rms_difference(a: &[f32], b: &[f32]) -> f32 {
	let difference: Vec<f32> = a.iter().zip(b).map(|(a, b)| a - b).collect();
	rms(&difference, None) as f32
}

pub fn median(mut values: Vec<f64>) -> f64 {
	values.sort_by(f64::total_cmp);
	let middle = values.len() / 2;
	if values.len().is_multiple_of(2) {
		(values[middle - 1] + values[middle]) / 2.0
	} else {
		values[middle]
	}
}

/// The median at each grid point.
pub fn median_curve(curves: &[&[f32]]) -> Vec<f32> {
	(0..curves[0].len()).map(|point| median(curves.iter().map(|curve| f64::from(curve[point])).collect()) as f32).collect()
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn leveling_takes_out_only_the_mean() {
		let curve: Vec<f32> = (0..GRID_POINTS).map(|point| (point as f32 / 30.0).sin() + 7.0).collect();
		let louder: Vec<f32> = curve.iter().map(|value| value + 12.0).collect();
		let mids = band(200.0, 2000.0);
		assert!(leveled_distance(&curve, &louder, &mids) < 1e-4);
		assert!(mean_in(&leveled(&louder, Some(&mids)), Some(&mids)).abs() < 1e-4);
		assert!((median(vec![3.0, 1.0, 2.0, 10.0]) - 2.5).abs() < 1e-12);
	}
}
