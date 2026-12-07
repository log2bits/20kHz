//! Scores what curves alone say about seed products' kinds, from networks that never saw them.
//! Each product's curves are averaged, and each product counts once.

use eq_db::catalog::Category;
use eq_db::df_guess::{log_odds, KindCalibration};

use crate::df_training::KindHeldOut;
use crate::kind_sources::{self, CalibrationBin, CALIBRATION_BINS};
use crate::logistic::{self, Point};

/// At least this sure either way counts as a sure call.
pub const SURE_SHARE: f32 = 0.95;

pub struct KindScore {
	/// Seed products, and the share called right, for headphones then in-ears.
	pub products: [usize; 2],
	pub products_right: [f64; 2],
	pub sure_products: usize,
	pub sure_right: f64,
	pub calibration: [CalibrationBin; CALIBRATION_BINS],
}

fn index_of(kind: Category) -> usize {
	match kind {
		Category::Headphones => 0,
		Category::Iem => 1,
	}
}

/// Each family's mean held-out in-ear share. `family_of` is per measurement.
pub fn mean_by_family(held_out: &[KindHeldOut], family_of: &[usize], family_count: usize) -> Vec<Option<f32>> {
	let mut sums = vec![(0.0f32, 0usize); family_count];
	for guess in held_out {
		let sum = &mut sums[family_of[guess.measurement]];
		sum.0 += guess.in_ear_share;
		sum.1 += 1;
	}
	sums.into_iter().map(|(sum, count)| (count > 0).then(|| sum / count as f32)).collect()
}

/// Each seed product's mean held-out in-ear share. `family_of` and `seed` are per measurement.
pub fn per_product(held_out: &[KindHeldOut], family_of: &[usize], seed: &[Option<Category>]) -> Vec<(usize, f32, Category)> {
	let mut sums: std::collections::BTreeMap<usize, (f32, usize, Category)> = Default::default();
	for guess in held_out {
		let Some(kind) = seed[guess.measurement] else { continue };
		let sum = sums.entry(family_of[guess.measurement]).or_insert((0.0, 0, kind));
		sum.0 += guess.in_ear_share;
		sum.1 += 1;
	}
	sums.into_iter().map(|(family, (sum, count, kind))| (family, sum / count as f32, kind)).collect()
}

pub fn score(products: &[(usize, f32, Category)]) -> KindScore {
	let mut counts = [0usize; 2];
	let mut right = [0usize; 2];
	let (mut sure_products, mut sure_right) = (0usize, 0usize);
	for &(_, in_ear, kind) in products {
		let called_right = (in_ear >= 0.5) == (kind == Category::Iem);
		counts[index_of(kind)] += 1;
		right[index_of(kind)] += usize::from(called_right);
		if in_ear.max(1.0 - in_ear) >= SURE_SHARE {
			sure_products += 1;
			sure_right += usize::from(called_right);
		}
	}
	KindScore {
		products: counts,
		products_right: std::array::from_fn(|index| right[index] as f64 / counts[index].max(1) as f64),
		sure_products,
		sure_right: sure_right as f64 / sure_products.max(1) as f64,
		calibration: kind_sources::calibration(products.iter().map(|&(_, in_ear, kind)| (in_ear, kind))),
	}
}

/// The logistic correction that makes these products' shares likeliest, each product counting
/// once.
pub fn fit_calibration(products: &[(usize, f32, Category)]) -> KindCalibration {
	let points: Vec<Point> = products
		.iter()
		.map(|&(_, share, kind)| Point { features: vec![f64::from(log_odds(share)), 1.0], positive: kind == Category::Iem })
		.collect();
	let weights = logistic::fit(&points, vec![1.0, 0.0]);
	KindCalibration { scale: weights[0] as f32, offset: weights[1] as f32 }
}

pub fn log_loss(products: &[(usize, f32, Category)], calibration: &KindCalibration) -> f64 {
	let total: f64 = products
		.iter()
		.map(|&(_, share, kind)| {
			let chance = f64::from(calibration.in_ear_chance(share)).clamp(1e-6, 1.0 - 1e-6);
			-if kind == Category::Iem { chance.ln() } else { (1.0 - chance).ln() }
		})
		.sum();
	total / products.len().max(1) as f64
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn the_fit_undoes_an_overconfident_share() {
		// Shares of 0.99 that are right 90% of the time, and 0.01 right 90% of the time.
		let products: Vec<(usize, f32, Category)> = (0..200)
			.map(|index| {
				let says_in_ear = index % 2 == 0;
				let right = index % 20 >= 2;
				let kind = if says_in_ear == right { Category::Iem } else { Category::Headphones };
				(index, if says_in_ear { 0.99 } else { 0.01 }, kind)
			})
			.collect();
		let calibration = fit_calibration(&products);
		assert!((calibration.in_ear_chance(0.99) - 0.9).abs() < 0.01, "{calibration:?}");
		assert!(log_loss(&products, &calibration) < log_loss(&products, &KindCalibration::default()));
	}
}
