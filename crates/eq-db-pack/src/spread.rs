//! How much one headphone's measurements disagree, across measurers, units and seating. Each
//! product measured on two or more sites with the same DF gives its measurements' differences
//! from their own average. Measurements under different DFs are kept apart, since the gap
//! between rigs is the conversion's to fix. Pooled over every such product in a category,
//! those differences give the spread at each frequency: how far one measurement can be from
//! what the headphone really does.
//!
//! Level is arbitrary, so each curve is leveled before comparing. Pinning curves to one
//! frequency or band would make the error look small there and nowhere else. Instead each
//! curve is leveled by its mean over the whole range, weighted by how steady each frequency
//! is: the least squares estimate of the level. The weights come from the spread itself, so
//! that's iterated a few times.

use std::collections::{BTreeMap, HashSet};

use eq_db::catalog::Category;
use eq_db::grid::GRID_POINTS;

use crate::compensation::Measured;

/// Products with fewer sites than this say nothing about measurer to measurer spread.
const MIN_SITES: usize = 2;
/// Fewer products than this make too rough a spread to ship.
const MIN_PRODUCTS: usize = 30;
/// A deviation past this anywhere is a broken curve, not spread.
const MAX_DEVIATION_DB: f64 = 25.0;
/// A deviation whose mean squared size is past this many variances is an outlier, like a
/// mislabeled curve, and is left out.
const OUTLIER_MEAN_SQUARED_Z: f64 = 9.0;
/// Rounds of leveling by the spread, then measuring the spread again.
const LEVELING_ROUNDS: usize = 4;
/// Keeps the weights finite where the spread is tiny.
const MIN_VARIANCE_DB2: f64 = 0.01;
/// A spread is smoothed over this many grid points each side, about 1/6 octave, since the
/// variance at one point rests on a few thousand curves and comes out a little ragged.
const SMOOTHING_REACH: usize = 3;

pub struct Spread {
	pub category: Category,
	/// The variance at each frequency, in dB squared, unsmoothed.
	pub variance: Vec<f64>,
	pub products: usize,
	pub measurements: usize,
}

/// One spread per category with enough products. `measurement_df` is parallel to `measured`,
/// and indexes `field_curves`.
pub fn spreads(measured: &[Measured], product_of: &[u32], measurement_df: &[Option<u32>], field_curves: &[Vec<f32>]) -> Vec<Spread> {
	// A BTreeMap, so products add up in the same order every run.
	let mut by_product: BTreeMap<(u32, u32), Vec<usize>> = BTreeMap::new();
	for (index, (&product, df)) in product_of.iter().zip(measurement_df).enumerate() {
		if let Some(df) = df {
			by_product.entry((product, *df)).or_default().push(index);
		}
	}
	let compensated = |index: usize| -> Vec<f64> {
		let df = &field_curves[measurement_df[index].expect("only measurements with a DF are grouped") as usize];
		measured[index].curve.iter().zip(df).map(|(value, df)| f64::from(value - df)).collect()
	};
	let mut groups: BTreeMap<Category, Vec<Vec<Vec<f64>>>> = BTreeMap::new();
	for members in by_product.values() {
		let sites: HashSet<usize> = members.iter().map(|&index| measured[index].site).collect();
		if sites.len() < MIN_SITES {
			continue;
		}
		let curves: Vec<Vec<f64>> = members.iter().map(|&index| compensated(index)).collect();
		groups.entry(measured[members[0]].category).or_default().push(curves);
	}
	groups
		.into_iter()
		.filter(|(_, products)| products.len() >= MIN_PRODUCTS)
		.map(|(category, products)| spread_of(category, &products))
		.collect()
}

fn spread_of(category: Category, products: &[Vec<Vec<f64>>]) -> Spread {
	let mut variance = vec![1.0; GRID_POINTS];
	let mut deviations = Vec::new();
	for _ in 0..LEVELING_ROUNDS {
		let weights = steadiness(&variance);
		deviations = products.iter().flat_map(|curves| deviations_of(curves, &weights)).collect();
		deviations.retain(|deviation: &Vec<f64>| deviation.iter().all(|value| value.abs() <= MAX_DEVIATION_DB));
		variance = mean_square(&deviations);
		deviations.retain(|deviation| !is_outlier(deviation, &variance));
		variance = mean_square(&deviations);
	}
	Spread { category, variance, products: products.len(), measurements: deviations.len() }
}

/// Each curve's difference from the product's average, after leveling each one by its
/// weighted mean.
fn deviations_of(curves: &[Vec<f64>], weights: &[f64]) -> Vec<Vec<f64>> {
	let leveled: Vec<Vec<f64>> = curves.iter().map(|curve| leveled(curve, weights)).collect();
	let count = leveled.len() as f64;
	// A member's distance from a mean it's part of runs short by sqrt((n - 1) / n).
	let unbias = (count / (count - 1.0)).sqrt();
	let mean: Vec<f64> = (0..GRID_POINTS).map(|point| leveled.iter().map(|curve| curve[point]).sum::<f64>() / count).collect();
	leveled.iter().map(|curve| curve.iter().zip(&mean).map(|(value, mean)| (value - mean) * unbias).collect()).collect()
}

/// `curve` less its mean weighted by `weights`, the least squares level when they're inverse
/// variances.
pub fn leveled(curve: &[f64], weights: &[f64]) -> Vec<f64> {
	let level = curve.iter().zip(weights).map(|(value, weight)| value * weight).sum::<f64>() / weights.iter().sum::<f64>();
	curve.iter().map(|value| value - level).collect()
}

/// Inverse variances, kept finite where a variance is tiny.
pub fn steadiness(variance: &[f64]) -> Vec<f64> {
	variance.iter().map(|value| 1.0 / value.max(MIN_VARIANCE_DB2)).collect()
}

pub fn mean_square(deviations: &[Vec<f64>]) -> Vec<f64> {
	let count = deviations.len().max(1) as f64;
	(0..GRID_POINTS).map(|point| deviations.iter().map(|deviation| deviation[point] * deviation[point]).sum::<f64>() / count).collect()
}

/// A deviation whose mean squared size is past `OUTLIER_MEAN_SQUARED_Z` variances, or past
/// `MAX_DEVIATION_DB` anywhere, like a mislabeled or broken curve.
pub fn is_outlier(deviation: &[f64], variance: &[f64]) -> bool {
	let mean_squared_z =
		deviation.iter().zip(variance).map(|(value, variance)| value * value / variance.max(MIN_VARIANCE_DB2)).sum::<f64>()
			/ GRID_POINTS as f64;
	mean_squared_z > OUTLIER_MEAN_SQUARED_Z || deviation.iter().any(|value| value.abs() > MAX_DEVIATION_DB)
}

/// Variances as SDs in dB, smoothed.
pub fn sd_of(variance: &[f64]) -> Vec<f32> {
	smoothed(variance).iter().map(|value| value.max(0.0).sqrt() as f32).collect()
}

fn smoothed(values: &[f64]) -> Vec<f64> {
	(0..values.len())
		.map(|index| {
			let from = index.saturating_sub(SMOOTHING_REACH);
			let to = (index + SMOOTHING_REACH + 1).min(values.len());
			values[from..to].iter().sum::<f64>() / (to - from) as f64
		})
		.collect()
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn spread_comes_from_products_on_several_sites() {
		let flat = vec![0.0f32; GRID_POINTS];
		let up: Vec<f32> = (0..GRID_POINTS).map(|point| if point > 300 { 2.0 } else { 0.0 }).collect();
		let down: Vec<f32> = up.iter().map(|value| -value).collect();
		let alone = vec![50.0f32; GRID_POINTS];
		let mut measured = Vec::new();
		let mut product_of = Vec::new();
		for product in 0..MIN_PRODUCTS as u32 {
			measured.push(Measured { site: 0, category: Category::Iem, curve: &up });
			measured.push(Measured { site: 1, category: Category::Iem, curve: &down });
			product_of.extend([product, product]);
		}
		// One site only, so this product doesn't count.
		measured.push(Measured { site: 0, category: Category::Iem, curve: &alone });
		measured.push(Measured { site: 0, category: Category::Iem, curve: &flat });
		product_of.extend([1000, 1000]);
		let measurement_df = vec![Some(0); measured.len()];
		let field_curves = vec![flat.clone()];
		let found = spreads(&measured, &product_of, &measurement_df, &field_curves);
		assert_eq!(found.len(), 1);
		assert_eq!((found[0].products, found[0].measurements), (MIN_PRODUCTS, 2 * MIN_PRODUCTS));
		// The two differ only in the treble, so leveling by the steady bass leaves it near 0
		// there, and the whole difference shows up high.
		let sd = sd_of(&found[0].variance);
		assert!(sd[100] < 0.05, "{}", sd[100]);
		let expected = 2.0 * 2f32.sqrt();
		assert!((sd[GRID_POINTS - 1] - expected).abs() < 0.05, "{}", sd[GRID_POINTS - 1]);
		assert!(spreads(&measured[..2], &product_of[..2], &measurement_df[..2], &field_curves).is_empty(), "one product is too few");
	}
}
