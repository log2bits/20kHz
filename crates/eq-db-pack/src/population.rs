//! What a headphone of each kind typically measures like, and how real products differ from
//! that. With the spread of one product's measurements, it tells how much of what one
//! measurement shows is the product and how much is the measurement. Where products differ a
//! lot and measurements of one agree, a measurement is mostly product. Where measurements of
//! one product disagree about as much as products do, like in an IEM's treble, it's mostly
//! measurement, and the app trusts it less there.
//!
//! Each product's curves are put in its category's reference domain, the one the app converts
//! to, so products measured on different rigs line up. Each site's curves are averaged, then
//! the sites, so the product is the measurers' consensus. That still carries some spread, the
//! site variance over how many sites went in. That part is taken back off, leaving how
//! products themselves differ.

use std::collections::BTreeMap;

use eq_db::catalog::Category;
use eq_db::grid::GRID_POINTS;

use crate::spread::{is_outlier, mean_of, mean_square, sd_of, steadiness, ProductSites, Spread};

/// Fewer products than this make too rough a population to ship.
const MIN_PRODUCTS: usize = 100;
/// Rounds of finding the mean, then leaving out products far off it.
const OUTLIER_ROUNDS: usize = 3;

pub struct Population {
	pub category: Category,
	/// The average product, in dB in the reference domain, leveled.
	pub mean: Vec<f32>,
	/// How much products differ from the average at each frequency, without the site
	/// spread, as an SD in dB.
	pub sd_db: Vec<f32>,
	pub products: usize,
	pub measurements: usize,
}

/// One per category that has a spread and enough products.
pub fn populations(products: &[ProductSites], spreads: &[Spread]) -> Vec<Population> {
	let mut by_category: BTreeMap<Category, Vec<&ProductSites>> = BTreeMap::new();
	products.iter().for_each(|product| by_category.entry(product.category).or_default().push(product));
	spreads.iter().filter_map(|spread| population_of(spread, by_category.get(&spread.category)?)).collect()
}

/// A product's consensus, with how many sites and measurements it rests on.
struct Consensus {
	curve: Vec<f64>,
	sites: usize,
	measurements: usize,
}

fn population_of(spread: &Spread, products: &[&ProductSites]) -> Option<Population> {
	let weights = steadiness(&spread.variance);
	let mut consensus: Vec<Consensus> = products
		.iter()
		.map(|product| Consensus {
			curve: mean_of(&product.site_averages(&weights)),
			sites: product.sites.len(),
			measurements: product.measurements(),
		})
		.collect();
	let mut mean = vec![0.0; GRID_POINTS];
	for _ in 0..OUTLIER_ROUNDS {
		mean = mean_of(&consensus.iter().map(|product| product.curve.clone()).collect::<Vec<_>>());
		let deviations: Vec<Vec<f64>> = consensus.iter().map(|product| difference(&product.curve, &mean)).collect();
		let variance = mean_square(&deviations);
		consensus.retain(|product| !is_outlier(&difference(&product.curve, &mean), &variance));
	}
	if consensus.len() < MIN_PRODUCTS {
		return None;
	}
	let deviations: Vec<Vec<f64>> = consensus.iter().map(|product| difference(&product.curve, &mean)).collect();
	// A consensus of n sites carries 1/n of the site variance.
	let noise_share = consensus.iter().map(|product| 1.0 / product.sites as f64).sum::<f64>() / consensus.len() as f64;
	let between: Vec<f64> =
		mean_square(&deviations).iter().zip(&spread.variance).map(|(total, within)| (total - noise_share * within).max(0.0)).collect();
	Some(Population {
		category: spread.category,
		mean: mean.iter().map(|&value| value as f32).collect(),
		sd_db: sd_of(&between),
		products: consensus.len(),
		measurements: consensus.iter().map(|product| product.measurements).sum(),
	})
}

fn difference(curve: &[f64], from: &[f64]) -> Vec<f64> {
	curve.iter().zip(from).map(|(value, from)| value - from).collect()
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::compensation::Measured;
	use crate::spread::{product_sites, spreads};

	/// Products that differ only in the bass, each measured twice on two sites that differ
	/// only in the treble.
	#[test]
	fn products_differ_where_they_really_do_and_not_where_measurements_do() {
		let product_count = MIN_PRODUCTS as u32 + 20;
		let bass_of = |product: u32| (product % 7) as f32 - 3.0;
		let curves: Vec<Vec<f32>> = (0..product_count)
			.flat_map(|product| {
				[1.0f32, -1.0].map(|treble| {
					(0..GRID_POINTS)
						.map(|point| {
							if point < 60 {
								bass_of(product)
							} else if point > 300 {
								2.0 * treble
							} else {
								0.0
							}
						})
						.collect()
				})
			})
			.collect();
		let measured: Vec<Measured> =
			curves.iter().enumerate().map(|(index, curve)| Measured { site: index % 2, category: Category::Iem, curve }).collect();
		let product_of: Vec<u32> = (0..product_count).flat_map(|product| [product, product]).collect();
		let reference_curves: Vec<Option<Vec<f64>>> =
			curves.iter().map(|curve| Some(curve.iter().map(|&value| f64::from(value)).collect())).collect();
		let products = product_sites(&measured, &product_of, &reference_curves);
		let found = populations(&products, &spreads(&products));
		assert_eq!(found.len(), 1);
		let population = &found[0];
		assert_eq!(population.products, product_count as usize);
		assert!(population.sd_db[20] > 1.5, "products differ in the bass: {}", population.sd_db[20]);
		assert!(population.sd_db[GRID_POINTS - 1] < 0.3, "the treble is all measurement: {}", population.sd_db[GRID_POINTS - 1]);
	}
}
