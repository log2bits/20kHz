//! Scores what curves alone say about seed products' kinds, from networks that never saw them.
//! Each product's curves are averaged, and each product counts once.

use eq_db::catalog::Category;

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
