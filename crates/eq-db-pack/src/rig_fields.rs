//! Picks each headphone rig's Diffuse Field from the ones sites publish, by how well the
//! same headphone agrees across rigs once each rig's DF is taken off. A DF that suits its
//! rig leaves only what the headphone does, so two rigs that share many headphones should
//! end up close. Nothing is made up: every rig ends with a curve some site publishes.
//!
//! Only headphones, because a DF is what the head and pinna do to sound from the room, and
//! an IEM goes past both. IEM rigs keep the DF their sites state.

use std::collections::HashMap;

use eq_db::catalog::{Category, Compensation};
use eq_db::grid::{self, GRID_POINTS};

use crate::compensation::Measured;
use crate::diffuse_fields::{DiffuseFields, SiteFacts};

/// Two rigs need this many headphones in common for their agreement to count.
const MIN_SHARED_PRODUCTS: usize = 20;
/// Curves are leveled to their mean over this band before they're compared.
const LEVEL_FROM_HZ: f64 = 300.0;
const LEVEL_TO_HZ: f64 = 1000.0;
/// Agreement is scored over this band. Above it a headphone's fit on the rig decides more
/// than its DF does.
const SCORE_FROM_HZ: f64 = 300.0;
const SCORE_TO_HZ: f64 = 10000.0;
/// A set of DFs has to close the gap by this much to replace one that's as good, so ties
/// keep what sites state.
const MIN_GAIN_DB: f32 = 0.01;

/// What the search did, for the pack report.
pub struct RigChoice {
	pub rig: String,
	pub before: Option<u32>,
	pub after: u32,
	pub sites: usize,
}

pub struct Agreement {
	pub choices: Vec<RigChoice>,
	/// Root mean square of the average gap between rigs, in dB, before and after.
	pub gap_before_db: f32,
	pub gap_after_db: f32,
}

/// The average leveled difference between two rigs' curves of the headphones they share.
struct RigPair {
	first: usize,
	second: usize,
	shared: usize,
	mean_difference: Vec<f32>,
}

pub fn agree(measured: &[Measured], products: &[u32], sites: &[SiteFacts], fields: &mut DiffuseFields) -> Option<Agreement> {
	let trusted: Vec<Option<&str>> = sites
		.iter()
		.enumerate()
		.map(|(site, facts)| {
			let states_rig = matches!(fields.site_compensation[site], Compensation::Target | Compensation::Rig);
			facts.only_rig.filter(|_| states_rig && facts.category == Category::Headphones)
		})
		.collect();
	let mut rigs: Vec<&str> = trusted.iter().flatten().copied().collect();
	rigs.sort_unstable();
	rigs.dedup();
	if rigs.len() < 2 {
		return None;
	}
	let current: Vec<Option<u32>> = rigs.iter().map(|rig| commonest_field(fields, &trusted, rig)).collect();
	// A rig keeps its DF or takes one that a site on it publishes, or a built-in made for it.
	let candidates: Vec<Vec<usize>> = rigs
		.iter()
		.zip(&current)
		.map(|(rig, current)| {
			(0..fields.list.len())
				.filter(|&field| {
					*current == Some(field as u32) || (fields.for_headphones[field] && fields.rigs[field].iter().any(|id| id == rig))
				})
				.collect()
		})
		.collect();

	let pairs = rig_pairs(&rig_product_curves(measured, products, &trusted, &rigs), rigs.len());
	if pairs.is_empty() {
		return None;
	}
	let leveled_fields: Vec<Vec<f32>> = fields.curves.iter().map(|curve| leveled(curve)).collect();
	let scored = band(SCORE_FROM_HZ, SCORE_TO_HZ);
	let gap = |choice: &[usize]| -> f32 {
		let (mut total, mut weight) = (0.0, 0.0);
		for pair in &pairs {
			let (first, second) = (&leveled_fields[choice[pair.first]], &leveled_fields[choice[pair.second]]);
			let squares: f32 = scored.clone().map(|index| (pair.mean_difference[index] - first[index] + second[index]).powi(2)).sum();
			total += squares / scored.len() as f32 * pair.shared as f32;
			weight += pair.shared as f32;
		}
		(total / weight).sqrt()
	};

	let paired: Vec<bool> = (0..rigs.len()).map(|rig| pairs.iter().any(|pair| pair.first == rig || pair.second == rig)).collect();
	let free: Vec<usize> = (0..rigs.len()).filter(|&rig| paired[rig] && current[rig].is_some() && !candidates[rig].is_empty()).collect();
	if free.is_empty() {
		return None;
	}
	let mut choice: Vec<usize> = current.iter().map(|field| field.map_or(0, |field| field as usize)).collect();
	let gap_before_db = gap(&choice);
	let mut best_gap = gap_before_db;
	let mut trial = choice.clone();
	let combinations: usize = free.iter().map(|&rig| candidates[rig].len()).product();
	for combination in 0..combinations {
		let mut rest = combination;
		for &rig in &free {
			trial[rig] = candidates[rig][rest % candidates[rig].len()];
			rest /= candidates[rig].len();
		}
		let trial_gap = gap(&trial);
		if trial_gap < best_gap - MIN_GAIN_DB {
			best_gap = trial_gap;
			choice.clone_from(&trial);
		}
	}

	let mut choices = Vec::new();
	for (rig, name) in rigs.iter().enumerate().filter(|&(rig, _)| free.contains(&rig)) {
		let field = choice[rig] as u32;
		let mut moved = 0;
		for site in (0..sites.len()).filter(|&site| trusted[site] == Some(name)) {
			fields.site_df[site] = Some(field);
			fields.site_compensation[site] =
				if fields.site_published[site] == Some(field) { Compensation::Target } else { Compensation::Rig };
			moved += 1;
		}
		choices.push(RigChoice { rig: name.to_string(), before: current[rig], after: field, sites: moved });
	}
	Some(Agreement { choices, gap_before_db, gap_after_db: gap(&choice) })
}

/// Per rig, each headphone's leveled curve averaged over that rig's trusted sites.
fn rig_product_curves(measured: &[Measured], products: &[u32], trusted: &[Option<&str>], rigs: &[&str]) -> Vec<HashMap<u32, Vec<f32>>> {
	let mut sums: Vec<HashMap<u32, (Vec<f32>, f32)>> = vec![HashMap::new(); rigs.len()];
	for (entry, &product) in measured.iter().zip(products) {
		let Some(rig) = trusted[entry.site] else { continue };
		if entry.category != Category::Headphones || entry.curve.len() != GRID_POINTS || entry.curve.iter().any(|value| !value.is_finite())
		{
			continue;
		}
		let rig = rigs.binary_search(&rig).expect("every trusted rig is listed");
		let (sum, count) = sums[rig].entry(product).or_insert_with(|| (vec![0.0; GRID_POINTS], 0.0));
		sum.iter_mut().zip(leveled(entry.curve)).for_each(|(total, value)| *total += value);
		*count += 1.0;
	}
	sums.into_iter()
		.map(|products| {
			products.into_iter().map(|(product, (sum, count))| (product, sum.iter().map(|total| total / count).collect())).collect()
		})
		.collect()
}

fn rig_pairs(curves: &[HashMap<u32, Vec<f32>>], rig_count: usize) -> Vec<RigPair> {
	let mut pairs = Vec::new();
	for first in 0..rig_count {
		for second in first + 1..rig_count {
			let shared: Vec<u32> = curves[first].keys().filter(|product| curves[second].contains_key(product)).copied().collect();
			if shared.len() < MIN_SHARED_PRODUCTS {
				continue;
			}
			let mut mean_difference = vec![0.0; GRID_POINTS];
			for product in &shared {
				for (index, total) in mean_difference.iter_mut().enumerate() {
					*total += curves[first][product][index] - curves[second][product][index];
				}
			}
			mean_difference.iter_mut().for_each(|total| *total /= shared.len() as f32);
			pairs.push(RigPair { first, second, shared: shared.len(), mean_difference });
		}
	}
	pairs
}

/// The DF most of a rig's trusted sites take off now.
fn commonest_field(fields: &DiffuseFields, trusted: &[Option<&str>], rig: &str) -> Option<u32> {
	let mut counts: HashMap<u32, usize> = HashMap::new();
	for site in (0..trusted.len()).filter(|&site| trusted[site] == Some(rig)) {
		if let Some(field) = fields.site_df[site] {
			*counts.entry(field).or_default() += 1;
		}
	}
	counts.into_iter().max_by_key(|&(field, count)| (count, std::cmp::Reverse(field))).map(|(field, _)| field)
}

fn band(from_hz: f64, to_hz: f64) -> std::ops::Range<usize> {
	grid::index_below(from_hz) + 1..grid::index_below(to_hz) + 1
}

fn leveled(curve: &[f32]) -> Vec<f32> {
	let level_band = band(LEVEL_FROM_HZ, LEVEL_TO_HZ);
	let level = curve[level_band.clone()].iter().sum::<f32>() / level_band.len() as f32;
	curve.iter().map(|value| value - level).collect()
}

#[cfg(test)]
mod tests {
	use super::*;
	use eq_db::catalog::{DiffuseField, Site};

	const SHARED_PRODUCTS: u32 = 25;
	const TREBLE_FROM_HZ: f64 = 2000.0;
	const TREBLE_BOOST_DB: f32 = 3.0;

	fn field(name: &str) -> DiffuseField {
		DiffuseField { name: name.into(), category: Category::Headphones, credit: String::new(), curve: 0, builtin: None, measurements: 0 }
	}

	fn site(name: &str) -> Site {
		Site { source: name.into(), name: name.into(), url: String::new(), compensation: Compensation::None, df: None }
	}

	#[test]
	fn a_rig_takes_the_published_df_that_matches_how_it_differs() {
		let flat = vec![0.0; GRID_POINTS];
		let treble: Vec<f32> =
			(0..GRID_POINTS).map(|index| if grid::frequency_at(index) > TREBLE_FROM_HZ { TREBLE_BOOST_DB } else { 0.0 }).collect();
		let mut fields = DiffuseFields {
			list: vec![field("Flat DF"), field("Treble DF")],
			curves: vec![flat, treble.clone()],
			site_df: vec![Some(0), Some(0)],
			site_published: vec![Some(0), Some(1)],
			site_compensation: vec![Compensation::Target, Compensation::Rig],
			for_headphones: vec![true, true],
			rigs: vec![vec!["a".into()], vec!["b".into()]],
		};
		let sites = [site("A"), site("B")];
		let facts: Vec<SiteFacts> = sites
			.iter()
			.zip(["a", "b"])
			.map(|(site, rig)| SiteFacts {
				default_df: None,
				site,
				folder: "/",
				category: Category::Headphones,
				rig_label: rig,
				only_rig: Some(rig),
				measurements: 25,
			})
			.collect();
		// Rig b hears every headphone with the treble its DF says it adds.
		let mut curves = Vec::new();
		let mut products = Vec::new();
		for product in 0..SHARED_PRODUCTS {
			let headphone: Vec<f32> = (0..GRID_POINTS).map(|index| ((index as f32 + product as f32 * 7.0) / 13.0).sin() * 4.0).collect();
			curves.push(headphone.clone());
			curves.push(headphone.iter().zip(&treble).map(|(value, boost)| value + boost).collect::<Vec<f32>>());
			products.extend([product, product]);
		}
		let measured: Vec<Measured> =
			curves.iter().enumerate().map(|(index, curve)| Measured { site: index % 2, category: Category::Headphones, curve }).collect();

		let agreement = agree(&measured, &products, &facts, &mut fields).expect("two rigs share enough headphones");
		assert!(agreement.gap_after_db < 0.01 && agreement.gap_before_db > 1.0);
		assert_eq!(fields.site_df, [Some(0), Some(1)]);
		assert_eq!(fields.site_compensation[1], Compensation::Target, "site B publishes the DF it now takes off");
	}
}
