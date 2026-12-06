//! How much one headphone's measurements disagree, across measurers, units and seating, and
//! in what shapes. Each product measured on two or more sites with the same DF gives its
//! measurements' differences from their own average. Measurements under different DFs are
//! kept apart, since the gap between rigs is the conversion's to fix, and its own error is
//! worked out with it. Pooled over every such product in a category, those differences give
//! an error covariance: the per-frequency spread, and the few shapes most of it comes in.
//! That's what nobody can pin down for one listener, so an EQ shouldn't chase it.
//!
//! The spread isn't normal. Most measurements agree closely and a few miss by a lot, so it
//! also comes as quantiles at each frequency, which give its real shape.
//!
//! Level is arbitrary, so each curve is leveled before comparing. Pinning curves to one
//! frequency or band would make the error look small there and nowhere else. Instead each
//! curve is leveled by its mean over the whole range, weighted by how steady each frequency
//! is: the least squares estimate of the level. The weights come from the spread itself, so
//! that's iterated a few times.

use std::collections::{BTreeMap, HashSet};

use eq_db::catalog::{Category, ERROR_QUANTILES, ERROR_SHAPES};
use eq_db::grid::GRID_POINTS;

use crate::compensation::Measured;
use crate::error_shapes::top_shapes;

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
/// The leftover spread is smoothed over this many grid points each side, about 1/6 octave.
const SMOOTHING_REACH: usize = 3;

/// An error covariance, as the shapes most of it comes in plus independent leftover spread.
pub struct ErrorModel {
	/// The whole spread per frequency, in dB: what the shapes and the leftover add up to.
	pub sd_db: Vec<f32>,
	/// The spread the shapes don't explain, per frequency, in dB.
	pub leftover_db: Vec<f32>,
	/// The top error shapes in dB, largest first, each one standard deviation of its kind.
	pub shapes: Vec<Vec<f32>>,
	/// How much of the modeled variance the shapes carry, from 0 to 1.
	pub explained: f64,
}

pub struct Spread {
	pub category: Category,
	pub error: ErrorModel,
	/// Where the headphone's average sits against one measurement, in dB, at each share in
	/// `ERROR_QUANTILES`. Each is a curve on the grid.
	pub quantiles: Vec<Vec<f32>>,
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
		let weights: Vec<f64> = variance.iter().map(|value: &f64| 1.0 / value.max(MIN_VARIANCE_DB2)).collect();
		deviations = products.iter().flat_map(|curves| deviations_of(curves, &weights)).collect();
		deviations.retain(|deviation: &Vec<f64>| deviation.iter().all(|value| value.abs() <= MAX_DEVIATION_DB));
		variance = mean_square(&deviations);
		deviations.retain(|deviation| {
			deviation.iter().zip(&variance).map(|(value, variance)| value * value / variance.max(MIN_VARIANCE_DB2)).sum::<f64>()
				/ GRID_POINTS as f64
				<= OUTLIER_MEAN_SQUARED_Z
		});
		variance = mean_square(&deviations);
	}
	Spread {
		category,
		error: error_model(&covariance_of(&deviations)),
		quantiles: quantiles_of(&deviations),
		products: products.len(),
		measurements: deviations.len(),
	}
}

/// At each frequency, where the truth sits against a measurement, the opposite of how far the
/// measurement sits from the truth, at each share. Each curve is smoothed like the leftover,
/// since the far tails rest on only a few measurements.
fn quantiles_of(deviations: &[Vec<f64>]) -> Vec<Vec<f32>> {
	let sorted: Vec<Vec<f64>> = (0..GRID_POINTS)
		.map(|point| {
			let mut values: Vec<f64> = deviations.iter().map(|deviation| -deviation[point]).collect();
			values.sort_by(f64::total_cmp);
			values
		})
		.collect();
	ERROR_QUANTILES
		.iter()
		.map(|&share| {
			let curve: Vec<f64> = sorted.iter().map(|values| quantile(values, share)).collect();
			smoothed(&curve).iter().map(|&value| value as f32).collect()
		})
		.collect()
}

/// The value `share` of the way through sorted `values`, between the two nearest.
fn quantile(values: &[f64], share: f64) -> f64 {
	if values.is_empty() {
		return 0.0;
	}
	let position = share * (values.len() - 1) as f64;
	let below = position.floor() as usize;
	let above = (below + 1).min(values.len() - 1);
	values[below] + (position - below as f64) * (values[above] - values[below])
}

/// The top shapes of a covariance, with what they leave on the diagonal as leftover.
fn error_model(covariance: &[Vec<f64>]) -> ErrorModel {
	let variance: Vec<f64> = (0..GRID_POINTS).map(|point| covariance[point][point].max(0.0)).collect();
	let shapes = top_shapes(covariance, ERROR_SHAPES);
	let explained_by_shapes: Vec<f64> =
		(0..GRID_POINTS).map(|point| shapes.iter().map(|shape| shape[point] * shape[point]).sum()).collect();
	let leftover: Vec<f64> = variance.iter().zip(&explained_by_shapes).map(|(total, explained)| (total - explained).max(0.0)).collect();
	let leftover = smoothed(&leftover);
	let to_db = |values: &[f64]| values.iter().map(|value| value.max(0.0).sqrt() as f32).collect::<Vec<f32>>();
	let total: Vec<f64> = leftover.iter().zip(&explained_by_shapes).map(|(leftover, shapes)| leftover + shapes).collect();
	let explained = explained_by_shapes.iter().sum::<f64>() / total.iter().sum::<f64>().max(f64::MIN_POSITIVE);
	ErrorModel {
		sd_db: to_db(&total),
		leftover_db: to_db(&leftover),
		shapes: shapes.iter().map(|shape| shape.iter().map(|&value| value as f32).collect()).collect(),
		explained,
	}
}

/// Each curve's difference from the product's average, after leveling each one by its
/// weighted mean.
fn deviations_of(curves: &[Vec<f64>], weights: &[f64]) -> Vec<Vec<f64>> {
	let total_weight: f64 = weights.iter().sum();
	let leveled: Vec<Vec<f64>> = curves
		.iter()
		.map(|curve| {
			let level = curve.iter().zip(weights).map(|(value, weight)| value * weight).sum::<f64>() / total_weight;
			curve.iter().map(|value| value - level).collect()
		})
		.collect();
	let count = leveled.len() as f64;
	// A member's distance from a mean it's part of runs short by sqrt((n - 1) / n).
	let unbias = (count / (count - 1.0)).sqrt();
	let mean: Vec<f64> = (0..GRID_POINTS).map(|point| leveled.iter().map(|curve| curve[point]).sum::<f64>() / count).collect();
	leveled.iter().map(|curve| curve.iter().zip(&mean).map(|(value, mean)| (value - mean) * unbias).collect()).collect()
}

fn mean_square(deviations: &[Vec<f64>]) -> Vec<f64> {
	let count = deviations.len().max(1) as f64;
	(0..GRID_POINTS).map(|point| deviations.iter().map(|deviation| deviation[point] * deviation[point]).sum::<f64>() / count).collect()
}

fn covariance_of(deviations: &[Vec<f64>]) -> Vec<Vec<f64>> {
	let count = deviations.len().max(1) as f64;
	let mut covariance = vec![vec![0.0; GRID_POINTS]; GRID_POINTS];
	for deviation in deviations {
		for (i, row) in covariance.iter_mut().enumerate() {
			let scaled = deviation[i] / count;
			row.iter_mut().zip(deviation).for_each(|(cell, value)| *cell += scaled * value);
		}
	}
	covariance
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
		assert!(found[0].error.sd_db[100] < 0.05, "{}", found[0].error.sd_db[100]);
		let expected = 2.0 * 2f32.sqrt();
		assert!((found[0].error.sd_db[GRID_POINTS - 1] - expected).abs() < 0.05, "{}", found[0].error.sd_db[GRID_POINTS - 1]);
		assert!(found[0].error.explained > 0.95, "one shape explains it all");
		// Half the measurements sit 2 sqrt(2) dB above their average up high and half below,
		// so the truth is as far the other way for each, and the middle quantile is near 0.
		let quantiles = &found[0].quantiles;
		assert_eq!(quantiles.len(), ERROR_QUANTILES.len());
		assert!((quantiles[0][GRID_POINTS - 1] + expected).abs() < 0.05, "{}", quantiles[0][GRID_POINTS - 1]);
		assert!((quantiles[ERROR_QUANTILES.len() - 1][GRID_POINTS - 1] - expected).abs() < 0.05);
		assert!(spreads(&measured[..2], &product_of[..2], &measurement_df[..2], &field_curves).is_empty(), "one product is too few");
	}
}
