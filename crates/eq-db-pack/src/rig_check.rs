//! Checks the DFs the packer inferred for sites that don't publish one. Those come from the
//! rig the site names, which isn't always the ear simulator the sound reaches: an IEM in a
//! KEMAR sits in the same 711 type simulator as on a plain 711 coupler. So each such site is
//! compared with sites that publish their DF, on the headphones both measured. Curves of one
//! headphone on one rig sit about as close as unit and seal allow, and a different rig sits
//! further off. When another DF's sites match at that same-rig distance and clearly better than
//! the inferred one, the site moves to that DF.

use std::collections::HashMap;

use eq_db::catalog::Compensation;
use eq_db::grid;

use crate::compensation::Measured;

/// Products a site and a DF's sites must share before the comparison counts.
const MIN_SHARED: usize = 8;
/// How much closer another DF's sites must match, as a median RMS in dB.
const MARGIN_DB: f32 = 0.3;
/// Compared over this band. Below it seal leaks dominate, above it unit and insertion depth.
const COMPARE_HZ: (f64, f64) = (100.0, 12000.0);

/// A site moved to another DF, for the pack report.
pub struct Move {
	pub site: usize,
	pub from: u32,
	pub to: u32,
	pub distance_db: f32,
}

pub struct SiteLabels<'a> {
	/// Who measured for each site, so a site isn't compared with a copy of its own curves.
	pub measurers: &'a [String],
	pub site_df: &'a mut [Option<u32>],
	pub compensation: &'a [Compensation],
}

pub fn check_inferred(labels: SiteLabels, measured: &[Measured], products: &[u32]) -> Vec<Move> {
	let band = grid::index_below(COMPARE_HZ.0)..grid::index_below(COMPARE_HZ.1) + 1;
	let leveled: Vec<Option<Vec<f32>>> = measured
		.iter()
		.map(|entry| {
			let part = &entry.curve[band.clone()];
			if part.iter().any(|value| !value.is_finite()) {
				return None;
			}
			let level = part.iter().sum::<f32>() / part.len() as f32;
			Some(part.iter().map(|value| value - level).collect())
		})
		.collect();
	// Per DF, per product: the measurements of sites that publish that DF.
	let mut references: HashMap<u32, HashMap<u32, Vec<usize>>> = HashMap::new();
	for (index, entry) in measured.iter().enumerate() {
		if labels.compensation[entry.site] == Compensation::Target && leveled[index].is_some() {
			if let Some(df) = labels.site_df[entry.site] {
				references.entry(df).or_default().entry(products[index]).or_default().push(index);
			}
		}
	}
	let mut by_site: Vec<Vec<usize>> = vec![Vec::new(); labels.measurers.len()];
	measured.iter().enumerate().filter(|(index, _)| leveled[*index].is_some()).for_each(|(index, entry)| by_site[entry.site].push(index));

	// A copy, since the loop below changes the labels while these still guide the distances.
	let published_dfs = labels.site_df.to_vec();
	let published = published_dfs.as_slice();
	let distance = |site: usize, df: u32| -> Option<f32> {
		let products_of_df = references.get(&df)?;
		let mut distances: Vec<f32> = by_site[site]
			.iter()
			.filter_map(|&index| {
				let others: Vec<&Vec<f32>> = products_of_df
					.get(&products[index])?
					.iter()
					.filter(|&&other| !labels.measurers[measured[other].site].eq_ignore_ascii_case(&labels.measurers[site]))
					.filter_map(|&other| leveled[other].as_ref())
					.collect();
				if others.is_empty() {
					return None;
				}
				let own = leveled[index].as_ref()?;
				let squares: f32 = (0..own.len())
					.map(|point| {
						let mean = others.iter().map(|curve| curve[point]).sum::<f32>() / others.len() as f32;
						(own[point] - mean).powi(2)
					})
					.sum();
				Some((squares / own.len() as f32).sqrt())
			})
			.collect();
		(distances.len() >= MIN_SHARED).then(|| median(&mut distances))
	};

	let target_sites = || (0..labels.measurers.len()).filter(|&site| labels.compensation[site] == Compensation::Target);
	let own_distances: Vec<f32> = target_sites().filter_map(|site| distance(site, published[site]?)).collect();
	let other_distances: Vec<f32> = target_sites()
		.flat_map(|site| references.keys().filter(move |&&df| Some(df) != published[site]).map(move |&df| (site, df)))
		.filter_map(|(site, df)| distance(site, df))
		.collect();
	let Some(same_rig_db) = equal_error_distance(own_distances, other_distances) else { return Vec::new() };

	let mut fields: Vec<u32> = references.keys().copied().collect();
	fields.sort_unstable();
	let mut moves = Vec::new();
	for site in 0..labels.measurers.len() {
		if labels.compensation[site] != Compensation::Rig {
			continue;
		}
		let Some(inferred) = labels.site_df[site] else { continue };
		let inferred_distance = distance(site, inferred);
		let best = fields.iter().filter_map(|&df| distance(site, df).map(|found| (df, found))).min_by(|a, b| a.1.total_cmp(&b.1));
		let Some((best, best_distance)) = best else { continue };
		let clearly_better = inferred_distance.is_none_or(|inferred_distance| inferred_distance - best_distance >= MARGIN_DB);
		if best != inferred && best_distance <= same_rig_db && clearly_better {
			labels.site_df[site] = Some(best);
			moves.push(Move { site, from: inferred, to: best, distance_db: best_distance });
		}
	}
	moves
}

/// The distance where as many publishing sites match their own DF worse as match another DF
/// better. Below it a match looks more like the same rig than a different one.
fn equal_error_distance(mut own: Vec<f32>, mut other: Vec<f32>) -> Option<f32> {
	if own.is_empty() || other.is_empty() {
		return None;
	}
	own.sort_by(f32::total_cmp);
	other.sort_by(f32::total_cmp);
	let own_worse = |distance: f32| own.iter().filter(|&&each| each > distance).count() as f32 / own.len() as f32;
	let other_better = |distance: f32| other.iter().filter(|&&each| each <= distance).count() as f32 / other.len() as f32;
	own.iter().chain(&other).copied().filter(|&distance| own_worse(distance) <= other_better(distance)).min_by(f32::total_cmp)
}

fn median(values: &mut [f32]) -> f32 {
	values.sort_by(f32::total_cmp);
	values[values.len() / 2]
}

#[cfg(test)]
mod tests {
	use eq_db::catalog::Category;
	use eq_db::grid::GRID_POINTS;

	use super::*;

	const PRODUCTS: u32 = 10;
	const SITES_PER_DF: usize = 4;

	/// A product's curve on a rig with a resonance at `resonance`, with a small wobble of the
	/// site's own.
	fn curve(product: u32, resonance: usize, site: usize) -> Vec<f32> {
		(0..GRID_POINTS)
			.map(|point| {
				let product_shape = 3.0 * (point as f32 / (10.0 + product as f32 * 3.0)).sin();
				let rig_shape = 4.0 * (-((point as f32 - resonance as f32) / 15.0).powi(2)).exp();
				let site_wobble = 0.3 * (point as f32 / 7.0 + site as f32).sin();
				product_shape + rig_shape + site_wobble
			})
			.collect()
	}

	#[test]
	fn a_site_moves_to_the_df_whose_sites_its_curves_match() {
		let resonances = [150, 250];
		let mut site_rigs: Vec<(usize, Compensation, Option<u32>)> = Vec::new();
		for (df, &resonance) in resonances.iter().enumerate() {
			site_rigs.extend((0..SITES_PER_DF).map(|_| (resonance, Compensation::Target, Some(df as u32))));
		}
		let on_the_first_rig_labeled_second = site_rigs.len();
		site_rigs.push((resonances[0], Compensation::Rig, Some(1)));
		let on_the_second_rig = site_rigs.len();
		site_rigs.push((resonances[1], Compensation::Rig, Some(1)));

		let curves: Vec<(usize, u32, Vec<f32>)> = site_rigs
			.iter()
			.enumerate()
			.flat_map(|(site, &(resonance, _, _))| (0..PRODUCTS).map(move |product| (site, product, curve(product, resonance, site))))
			.collect();
		let measured: Vec<Measured> =
			curves.iter().map(|(site, _, curve)| Measured { site: *site, category: Category::Iem, curve }).collect();
		let products: Vec<u32> = curves.iter().map(|(_, product, _)| *product).collect();
		let measurers: Vec<String> = (0..site_rigs.len()).map(|site| format!("measurer {site}")).collect();
		let compensation: Vec<Compensation> = site_rigs.iter().map(|rig| rig.1).collect();
		let mut site_df: Vec<Option<u32>> = site_rigs.iter().map(|rig| rig.2).collect();

		let moves =
			check_inferred(SiteLabels { measurers: &measurers, site_df: &mut site_df, compensation: &compensation }, &measured, &products);
		assert_eq!(moves.len(), 1);
		assert_eq!((moves[0].site, moves[0].from, moves[0].to), (on_the_first_rig_labeled_second, 1, 0));
		assert_eq!(site_df[on_the_first_rig_labeled_second], Some(0));
		assert_eq!(site_df[on_the_second_rig], Some(1));
	}

	#[test]
	fn the_line_sits_where_both_errors_are_equal() {
		let own = vec![0.8, 0.9, 1.0, 1.1, 1.2, 1.9];
		let other = vec![1.15, 1.5, 2.0, 2.5, 3.0];
		// At 1.15, 2 of 6 own matches are worse and 1 of 5 other DFs better. At 1.2 it is 1 of 6 to 1 of 5.
		assert_eq!(equal_error_distance(own, other), Some(1.2));
	}
}
