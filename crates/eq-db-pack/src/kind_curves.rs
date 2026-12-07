//! Scores what curves alone say about seed products' kinds, from networks that never saw them.
//! Each product's curves are averaged, and each product counts once.

use eq_db::catalog::Category;
use eq_db::df_guess::{log_odds, KindCalibration};

use crate::df_training::KindHeldOut;
use crate::kind_sources::{self, CalibrationBin, CALIBRATION_BINS};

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

/// Newton steps for the logistic fit, far more than it needs to settle.
const CALIBRATION_STEPS: usize = 50;
/// A Newton step that makes the fit worse is halved up to this many times.
const STEP_HALVINGS: usize = 30;

/// The logistic correction that makes these products' shares likeliest, each product counting
/// once. Fitted by Newton's method on the two parameters, with each step shortened until it
/// helps, since a full step can overshoot from far away.
pub fn fit_calibration(products: &[(usize, f32, Category)]) -> KindCalibration {
	let points: Vec<(f64, f64)> =
		products.iter().map(|&(_, share, kind)| (f64::from(log_odds(share)), f64::from(u8::from(kind == Category::Iem)))).collect();
	let loss = |scale: f64, offset: f64| -> f64 {
		points
			.iter()
			.map(|&(feature, truth)| {
				let score = scale * feature + offset;
				// ln(1 + e^score) - truth * score, written to stay finite for big scores.
				score.max(0.0) + (-score.abs()).exp().ln_1p() - truth * score
			})
			.sum()
	};
	let (mut scale, mut offset) = (1.0f64, 0.0f64);
	for _ in 0..CALIBRATION_STEPS {
		let (mut gradient, mut hessian) = ([0.0f64; 2], [[0.0f64; 2]; 2]);
		for &(feature, truth) in &points {
			let predicted = 1.0 / (1.0 + (-(scale * feature + offset)).exp());
			let error = predicted - truth;
			let curvature = predicted * (1.0 - predicted);
			gradient[0] += error * feature;
			gradient[1] += error;
			hessian[0][0] += curvature * feature * feature;
			hessian[0][1] += curvature * feature;
			hessian[1][1] += curvature;
		}
		let determinant = hessian[0][0] * hessian[1][1] - hessian[0][1] * hessian[0][1];
		if determinant.abs() < f64::MIN_POSITIVE {
			break;
		}
		let step = (
			(hessian[1][1] * gradient[0] - hessian[0][1] * gradient[1]) / determinant,
			(hessian[0][0] * gradient[1] - hessian[0][1] * gradient[0]) / determinant,
		);
		let before = loss(scale, offset);
		let mut length = 1.0;
		for _ in 0..STEP_HALVINGS {
			if loss(scale - length * step.0, offset - length * step.1) <= before {
				break;
			}
			length /= 2.0;
		}
		scale -= length * step.0;
		offset -= length * step.1;
	}
	KindCalibration { scale: scale as f32, offset: offset as f32 }
}

/// The mean log loss in nats of these products' calibrated chances: lower is better, and
/// always saying the seed's in-ear share scores about 0.5.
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
