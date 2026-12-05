//! Telling whether two curves on the grid are the same file, whatever level each sits at.

use eq_db::grid;

/// Curves closer than this, in RMS dB from 20 Hz to 16 kHz after leveling, are one curve.
pub const SAME_CURVE_RMS_DB: f32 = 0.5;
const COMPARE_MAX_HZ: f64 = 16000.0;
const LEVEL_FROM_HZ: f64 = 200.0;
const LEVEL_TO_HZ: f64 = 2000.0;

pub fn leveled(curve: &[f32]) -> Vec<f32> {
	let from = grid::index_below(LEVEL_FROM_HZ);
	let to = grid::index_below(LEVEL_TO_HZ);
	let level = curve[from..=to].iter().sum::<f32>() / (to - from + 1) as f32;
	curve.iter().map(|value| value - level).collect()
}

pub fn rms_difference(a: &[f32], b: &[f32]) -> f32 {
	let end = grid::index_below(COMPARE_MAX_HZ);
	let squared: f32 = a[..=end].iter().zip(&b[..=end]).map(|(a, b)| (a - b).powi(2)).sum();
	(squared / (end + 1) as f32).sqrt()
}

#[cfg(test)]
mod tests {
	use super::*;
	use eq_db::grid::GRID_POINTS;

	#[test]
	fn copies_match_once_leveled() {
		let curve: Vec<f32> = (0..GRID_POINTS).map(|index| (index as f32 / 30.0).sin()).collect();
		let louder: Vec<f32> = curve.iter().map(|value| value + 12.0).collect();
		assert!(rms_difference(&leveled(&curve), &leveled(&louder)) < 1e-4);
	}
}
