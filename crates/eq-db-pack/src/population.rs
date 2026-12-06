//! What a headphone of each kind typically measures like, and how real products differ from
//! that. With the spread of one product's measurements, it tells how much of what one
//! measurement shows is the product and how much is the measurement. Where products differ a
//! lot and measurements of one agree, a measurement is mostly product. Where measurements of
//! one product disagree about as much as products do, like in an IEM's treble, it's mostly
//! measurement, and the app trusts it less there.
//!
//! Each product's measurements are averaged in its category's reference domain, the one the
//! app converts to, so products measured on different rigs line up. The averages still carry
//! some measurement spread, the within-product covariance over how many were averaged. That
//! part is taken back off, leaving how products themselves differ.

use std::collections::BTreeMap;

use eq_db::catalog::Category;
use eq_db::grid::GRID_POINTS;

use crate::compensation::Measured;
use crate::spread::{covariance_of, error_model, is_outlier, leveled, mean_square, steadiness, ErrorModel, Spread};

/// Fewer products than this make too rough a population to ship.
const MIN_PRODUCTS: usize = 100;
/// Rounds of finding the mean, then leaving out products far off it.
const OUTLIER_ROUNDS: usize = 3;

pub struct Population {
	pub category: Category,
	/// The average product, in dB in the reference domain, leveled.
	pub mean: Vec<f32>,
	/// How products differ from the average, without the measurement spread.
	pub spread: ErrorModel,
	pub products: usize,
	pub measurements: usize,
}

/// One per category that has a spread and enough products. `reference_curves` is parallel to
/// `measured`: each measurement compensated in its category's reference domain, or None when it
/// can't be put there.
pub fn populations(
	measured: &[Measured],
	product_of: &[u32],
	reference_curves: &[Option<Vec<f64>>],
	spreads: &[Spread],
) -> Vec<Population> {
	spreads.iter().filter_map(|spread| population_of(spread, measured, product_of, reference_curves)).collect()
}

fn population_of(spread: &Spread, measured: &[Measured], product_of: &[u32], reference_curves: &[Option<Vec<f64>>]) -> Option<Population> {
	let within = &spread.covariance;
	let weights = steadiness(&(0..GRID_POINTS).map(|point| within[point][point]).collect::<Vec<f64>>());
	// A BTreeMap, so products add up in the same order every run.
	let mut by_product: BTreeMap<u32, Vec<Vec<f64>>> = BTreeMap::new();
	for ((entry, &product), curve) in measured.iter().zip(product_of).zip(reference_curves) {
		if let (true, Some(curve)) = (entry.category == spread.category, curve) {
			by_product.entry(product).or_default().push(leveled(curve, &weights));
		}
	}
	let mut averages: Vec<(Vec<f64>, usize)> = by_product.into_values().map(|curves| (mean_of(&curves), curves.len())).collect();
	let mut mean = vec![0.0; GRID_POINTS];
	for _ in 0..OUTLIER_ROUNDS {
		mean = mean_of(&averages.iter().map(|(average, _)| average.clone()).collect::<Vec<_>>());
		let deviations: Vec<Vec<f64>> = averages.iter().map(|(average, _)| difference(average, &mean)).collect();
		let variance = mean_square(&deviations);
		averages.retain(|(average, _)| !is_outlier(&difference(average, &mean), &variance));
	}
	if averages.len() < MIN_PRODUCTS {
		return None;
	}
	let deviations: Vec<Vec<f64>> = averages.iter().map(|(average, _)| difference(average, &mean)).collect();
	let mut between = covariance_of(&deviations);
	// An average of n measurements carries 1/n of the measurement covariance.
	let noise_share = averages.iter().map(|&(_, count)| 1.0 / count as f64).sum::<f64>() / averages.len() as f64;
	for (row, within_row) in between.iter_mut().zip(within) {
		row.iter_mut().zip(within_row).for_each(|(cell, within)| *cell -= noise_share * within);
	}
	Some(Population {
		category: spread.category,
		mean: mean.iter().map(|&value| value as f32).collect(),
		spread: error_model(&between),
		products: averages.len(),
		measurements: averages.iter().map(|&(_, count)| count).sum(),
	})
}

fn mean_of(curves: &[Vec<f64>]) -> Vec<f64> {
	let count = curves.len().max(1) as f64;
	(0..GRID_POINTS).map(|point| curves.iter().map(|curve| curve[point]).sum::<f64>() / count).collect()
}

fn difference(curve: &[f64], from: &[f64]) -> Vec<f64> {
	curve.iter().zip(from).map(|(value, from)| value - from).collect()
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::spread::spreads;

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
		let flat = vec![0.0f32; GRID_POINTS];
		let spread = spreads(&measured, &product_of, &vec![Some(0); measured.len()], &[flat]);
		let reference_curves: Vec<Option<Vec<f64>>> =
			curves.iter().map(|curve| Some(curve.iter().map(|&value| f64::from(value)).collect())).collect();
		let found = populations(&measured, &product_of, &reference_curves, &spread);
		assert_eq!(found.len(), 1);
		let population = &found[0];
		assert_eq!(population.products, product_count as usize);
		assert!(population.spread.sd_db[20] > 1.5, "products differ in the bass: {}", population.spread.sd_db[20]);
		assert!(
			population.spread.sd_db[GRID_POINTS - 1] < 0.3,
			"the treble is all measurement: {}",
			population.spread.sd_db[GRID_POINTS - 1]
		);
	}
}
