//! How much one headphone's measurements disagree at each frequency, across measurers, rigs,
//! units and seating. Each product measured on two or more sites gives its measurements'
//! differences from their own average, with each site's Diffuse Field off and each curve
//! leveled. Pooled over every such product in a category, that's a typical spread per
//! frequency: what nobody can pin down for one listener, so an EQ shouldn't chase it.

use std::collections::{HashMap, HashSet};

use eq_db::catalog::Category;
use eq_db::grid::{self, GRID_POINTS};

use crate::compensation::Measured;

/// Products with fewer sites than this say nothing about measurer to measurer spread.
const MIN_SITES: usize = 2;
/// Fewer products than this make too rough a spread to ship.
const MIN_PRODUCTS: usize = 30;
/// Turns a median absolute deviation into a standard deviation, for normal data.
const MAD_TO_SD: f32 = 1.4826;
/// Deviations past this are broken curves, not spread.
const MAX_DEVIATION_DB: f32 = 25.0;
const LEVEL_FROM_HZ: f64 = 200.0;
const LEVEL_TO_HZ: f64 = 2000.0;
/// The spread is smoothed over this many grid points each side, about 1/6 octave.
const SMOOTHING_REACH: usize = 3;

pub struct Spread {
	pub category: Category,
	pub sd_db: Vec<f32>,
	pub products: usize,
	pub measurements: usize,
}

/// One spread curve per category with enough products. `site_dfs` is per site.
pub fn spreads(measured: &[Measured], product_of: &[u32], site_dfs: &[Option<Vec<f32>>]) -> Vec<Spread> {
	let mut by_product: HashMap<u32, Vec<usize>> = HashMap::new();
	for (index, &product) in product_of.iter().enumerate() {
		by_product.entry(product).or_default().push(index);
	}
	let level_from = grid::index_below(LEVEL_FROM_HZ);
	let level_to = grid::index_below(LEVEL_TO_HZ);
	let compensated = |index: usize| -> Option<Vec<f32>> {
		let entry = &measured[index];
		let df = site_dfs[entry.site].as_ref()?;
		let curve: Vec<f32> = entry.curve.iter().zip(df).map(|(value, df)| value - df).collect();
		let level = curve[level_from..=level_to].iter().sum::<f32>() / (level_to - level_from + 1) as f32;
		Some(curve.iter().map(|value| value - level).collect())
	};

	let mut deviations: HashMap<Category, (Vec<Vec<f32>>, usize, usize)> = HashMap::new();
	for members in by_product.values() {
		let sites: HashSet<usize> = members.iter().map(|&index| measured[index].site).collect();
		if sites.len() < MIN_SITES {
			continue;
		}
		let curves: Vec<Vec<f32>> = members.iter().filter_map(|&index| compensated(index)).collect();
		if curves.len() < MIN_SITES {
			continue;
		}
		let count = curves.len() as f32;
		// A member's distance from a mean it's part of runs short by sqrt((n - 1) / n).
		let unbias = (count / (count - 1.0)).sqrt();
		let mean: Vec<f32> = (0..GRID_POINTS).map(|point| curves.iter().map(|curve| curve[point]).sum::<f32>() / count).collect();
		let (pooled, products, measurements) =
			deviations.entry(measured[members[0]].category).or_insert_with(|| (vec![Vec::new(); GRID_POINTS], 0, 0));
		*products += 1;
		*measurements += curves.len();
		for curve in &curves {
			for point in 0..GRID_POINTS {
				let deviation = ((curve[point] - mean[point]) * unbias).abs();
				if deviation <= MAX_DEVIATION_DB {
					pooled[point].push(deviation);
				}
			}
		}
	}

	let mut found: Vec<Spread> = deviations
		.into_iter()
		.filter(|(_, (pooled, products, _))| *products >= MIN_PRODUCTS && pooled.iter().all(|deviations| !deviations.is_empty()))
		.map(|(category, (mut pooled, products, measurements))| {
			let sd: Vec<f32> = pooled.iter_mut().map(|deviations| median(deviations) * MAD_TO_SD).collect();
			Spread { category, sd_db: smoothed(&sd), products, measurements }
		})
		.collect();
	found.sort_by_key(|spread| spread.category as u8);
	found
}

fn median(values: &mut [f32]) -> f32 {
	let middle = values.len() / 2;
	*values.select_nth_unstable_by(middle, f32::total_cmp).1
}

fn smoothed(values: &[f32]) -> Vec<f32> {
	(0..values.len())
		.map(|index| {
			let from = index.saturating_sub(SMOOTHING_REACH);
			let to = (index + SMOOTHING_REACH + 1).min(values.len());
			values[from..to].iter().sum::<f32>() / (to - from) as f32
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
		let site_dfs = [Some(flat.clone()), Some(flat.clone())];
		let found = spreads(&measured, &product_of, &site_dfs);
		assert_eq!(found.len(), 1);
		assert_eq!((found[0].products, found[0].measurements), (MIN_PRODUCTS, 2 * MIN_PRODUCTS));
		// Low down the two agree. High up they sit 2 dB either side of their mean.
		assert!(found[0].sd_db[100] < 0.01);
		let expected = 2.0 * 2f32.sqrt() * MAD_TO_SD;
		assert!((found[0].sd_db[GRID_POINTS - 1] - expected).abs() < 0.01);
		assert!(spreads(&measured[..2], &product_of[..2], &site_dfs).is_empty(), "one product is too few");
	}
}
