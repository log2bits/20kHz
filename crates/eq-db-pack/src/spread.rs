//! How far one site's view of a headphone sits from what the headphone really does. Every
//! measurement that can be put in its category's reference domain, the one the app converts
//! to, is grouped by product and site. A site's curves of one product are averaged first,
//! since a measurer's units, seating and rig make their curves agree with each other more
//! than with other measurers. Each product seen by two or more sites gives each site's
//! difference from the product's average. Pooled over a category, those give the spread at
//! each frequency.
//!
//! That counts the rig conversion as part of the spread, which is what the app faces: most
//! curves it estimates were measured on another rig and converted. Curves measured on the
//! reference rig scatter about as much as converted ones, so one spread serves both.
//!
//! Level is arbitrary, so each curve is leveled before comparing. Pinning curves to one
//! frequency or band would make the error look small there and nowhere else. Instead each
//! curve is leveled by its mean over the whole range, weighted by how steady each frequency
//! is: the least squares estimate of the level. The weights come from the spread itself, so
//! that's iterated a few times.

use std::collections::BTreeMap;

use eq_db::catalog::Category;
use eq_db::grid::GRID_POINTS;

use crate::compensation::Measured;

/// Products with fewer sites than this say nothing about site to site spread.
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

/// One product's curves in its category's reference domain, grouped by site.
pub struct ProductSites<'a> {
	pub category: Category,
	pub sites: Vec<Vec<&'a [f64]>>,
}

impl ProductSites<'_> {
	pub fn measurements(&self) -> usize {
		self.sites.iter().map(Vec::len).sum()
	}

	/// Each site's curves leveled by `weights` and averaged.
	pub fn site_averages(&self, weights: &[f64]) -> Vec<Vec<f64>> {
		self.sites.iter().map(|curves| mean_of(&curves.iter().map(|curve| leveled(curve, weights)).collect::<Vec<_>>())).collect()
	}
}

/// One product's category and its curves by site, while they're gathered.
type Gathered<'a> = (Category, BTreeMap<usize, Vec<&'a [f64]>>);

/// Every product with a curve in the reference domain. `reference_curves` is parallel to
/// `measured`, None where a measurement can't be put there.
pub fn product_sites<'a>(measured: &[Measured], product_of: &[u32], reference_curves: &'a [Option<Vec<f64>>]) -> Vec<ProductSites<'a>> {
	// BTreeMaps, so products and sites add up in the same order every run.
	let mut by_product: BTreeMap<u32, Gathered> = BTreeMap::new();
	for ((entry, &product), curve) in measured.iter().zip(product_of).zip(reference_curves) {
		if let Some(curve) = curve {
			let (_, sites) = by_product.entry(product).or_insert_with(|| (entry.category, BTreeMap::new()));
			sites.entry(entry.site).or_default().push(curve.as_slice());
		}
	}
	by_product.into_values().map(|(category, sites)| ProductSites { category, sites: sites.into_values().collect() }).collect()
}

pub struct Spread {
	pub category: Category,
	/// The variance of one site's average at each frequency, in dB squared, unsmoothed.
	pub variance: Vec<f64>,
	pub products: usize,
	/// How many site averages went in.
	pub sites: usize,
}

/// One spread per category with enough products on two or more sites.
pub fn spreads(products: &[ProductSites]) -> Vec<Spread> {
	let mut by_category: BTreeMap<Category, Vec<&ProductSites>> = BTreeMap::new();
	for product in products.iter().filter(|product| product.sites.len() >= MIN_SITES) {
		by_category.entry(product.category).or_default().push(product);
	}
	by_category
		.into_iter()
		.filter(|(_, products)| products.len() >= MIN_PRODUCTS)
		.map(|(category, products)| spread_of(category, &products))
		.collect()
}

fn spread_of(category: Category, products: &[&ProductSites]) -> Spread {
	let mut variance = vec![1.0; GRID_POINTS];
	let mut deviations = Vec::new();
	for _ in 0..LEVELING_ROUNDS {
		let weights = steadiness(&variance);
		deviations = products.iter().flat_map(|product| deviations_of(&product.site_averages(&weights))).collect();
		deviations.retain(|deviation: &Vec<f64>| deviation.iter().all(|value| value.abs() <= MAX_DEVIATION_DB));
		variance = mean_square(&deviations);
		deviations.retain(|deviation| !is_outlier(deviation, &variance));
		variance = mean_square(&deviations);
	}
	Spread { category, variance, products: products.len(), sites: deviations.len() }
}

/// Each site average's difference from their mean.
fn deviations_of(site_averages: &[Vec<f64>]) -> Vec<Vec<f64>> {
	let count = site_averages.len() as f64;
	// A member's distance from a mean it's part of runs short by sqrt((n - 1) / n).
	let unbias = (count / (count - 1.0)).sqrt();
	let mean = mean_of(site_averages);
	site_averages.iter().map(|curve| curve.iter().zip(&mean).map(|(value, mean)| (value - mean) * unbias).collect()).collect()
}

pub fn mean_of(curves: &[Vec<f64>]) -> Vec<f64> {
	let count = curves.len().max(1) as f64;
	(0..GRID_POINTS).map(|point| curves.iter().map(|curve| curve[point]).sum::<f64>() / count).collect()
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

	fn as_f64(curve: &[f32]) -> Option<Vec<f64>> {
		Some(curve.iter().map(|&value| f64::from(value)).collect())
	}

	#[test]
	fn spread_comes_from_products_on_several_sites() {
		let up: Vec<f32> = (0..GRID_POINTS).map(|point| if point > 300 { 2.0 } else { 0.0 }).collect();
		let down: Vec<f32> = up.iter().map(|value| -value).collect();
		let alone = vec![50.0f32; GRID_POINTS];
		let mut measured = Vec::new();
		let mut product_of = Vec::new();
		for product in 0..MIN_PRODUCTS as u32 {
			// Two units on site 0 that agree count as one view of the product.
			measured.push(Measured { site: 0, category: Category::Iem, curve: &up });
			measured.push(Measured { site: 0, category: Category::Iem, curve: &up });
			measured.push(Measured { site: 1, category: Category::Iem, curve: &down });
			product_of.extend([product, product, product]);
		}
		// One site only, so this product doesn't count.
		measured.push(Measured { site: 0, category: Category::Iem, curve: &alone });
		product_of.push(1000);
		let reference_curves: Vec<Option<Vec<f64>>> = measured.iter().map(|entry| as_f64(entry.curve)).collect();
		let products = product_sites(&measured, &product_of, &reference_curves);
		let found = spreads(&products);
		assert_eq!(found.len(), 1);
		assert_eq!((found[0].products, found[0].sites), (MIN_PRODUCTS, 2 * MIN_PRODUCTS));
		// The two differ only in the treble, so leveling by the steady bass leaves it near 0
		// there, and the whole difference shows up high.
		let sd = sd_of(&found[0].variance);
		assert!(sd[100] < 0.05, "{}", sd[100]);
		let expected = 2.0 * 2f32.sqrt();
		assert!((sd[GRID_POINTS - 1] - expected).abs() < 0.05, "{}", sd[GRID_POINTS - 1]);
		assert!(spreads(&products[..1]).is_empty(), "one product is too few");
	}
}
