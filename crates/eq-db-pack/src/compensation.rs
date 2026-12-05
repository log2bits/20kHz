//! Takes each site's rig out of its curves so shapes compare across sites. A site's own
//! Diffuse Field target does that best. For a site without one, the target is estimated:
//! its typical measurement, minus how far a typical measurement sits above Diffuse Field on
//! the sites that do have one.

use std::collections::HashMap;

use eq_db::catalog::{Category, Compensation};
use eq_db::grid::GRID_POINTS;
use eq_db::similar;

/// Fewer measurements than this give too noisy a typical curve to estimate a target from.
const MIN_MEASUREMENTS_TO_ESTIMATE: usize = 20;

/// Picks a site's Diffuse Field target by name. Deltas, tilts, and targets with added bass or
/// treble aren't plain Diffuse Field.
pub fn diffuse_field_name<'a>(names: impl IntoIterator<Item = &'a str>) -> Option<&'a str> {
	let mut candidates: Vec<&str> = names.into_iter().filter(|name| is_plain_diffuse_field(name)).collect();
	candidates.sort_by_key(|name| (!name.eq_ignore_ascii_case("Diffuse Field"), name.len()));
	candidates.first().copied()
}

fn is_plain_diffuse_field(name: &str) -> bool {
	let lower = name.to_lowercase();
	let says_df = lower.contains("diffuse")
		|| lower.split(|character: char| !character.is_ascii_alphanumeric()).any(|word| word == "df" || word.ends_with("df"));
	const NOT_PLAIN: &[&str] = &["Δ", "∆", "tilt", "db", "harman", "popavg", "neutral", "personal", "filters"];
	says_df && !NOT_PLAIN.iter().any(|marker| lower.contains(&marker.to_lowercase()))
}

/// The pointwise median of curves, all on the grid.
fn median_curve(curves: &[&[f32]]) -> Vec<f32> {
	(0..GRID_POINTS)
		.map(|point| {
			let mut values: Vec<f32> = curves.iter().map(|curve| curve[point]).collect();
			values.sort_by(f32::total_cmp);
			values[values.len() / 2]
		})
		.collect()
}

/// One measurement as compensation sees it: which site, what kind, and its average curve.
pub struct Measured<'a> {
	pub site: usize,
	pub category: Category,
	pub curve: &'a [f32],
}

pub struct Compensated {
	/// Each measurement's shape, or None when nothing sensible came out.
	pub shapes: Vec<Option<Vec<f32>>>,
	pub site_compensation: Vec<Compensation>,
	/// Each site's Diffuse Field on the grid: its own target or the estimate.
	pub site_dfs: Vec<Option<Vec<f32>>>,
}

/// More than this between a shape's highest and lowest point is a broken curve, not a
/// headphone.
const MAX_SHAPE_SPAN_DB: f32 = 60.0;

pub fn compensate(measured: &[Measured], site_targets: &[Option<Vec<f32>>]) -> Compensated {
	let site_count = site_targets.len();
	let mut by_site: Vec<Vec<usize>> = vec![Vec::new(); site_count];
	measured.iter().enumerate().for_each(|(index, entry)| by_site[entry.site].push(index));

	// How far a typical measurement sits above Diffuse Field, per category, from sites with a target.
	let mut above_target: HashMap<Category, Vec<Vec<f32>>> = HashMap::new();
	for entry in measured {
		if let Some(target) = &site_targets[entry.site] {
			above_target
				.entry(entry.category)
				.or_default()
				.push(entry.curve.iter().zip(target).map(|(value, target)| value - target).collect());
		}
	}
	let typical_above: HashMap<Category, Vec<f32>> = above_target
		.iter()
		.map(|(category, curves)| (*category, median_curve(&curves.iter().map(Vec::as_slice).collect::<Vec<_>>())))
		.collect();

	let mut by_category: HashMap<Category, Vec<&[f32]>> = HashMap::new();
	measured.iter().for_each(|entry| by_category.entry(entry.category).or_default().push(entry.curve));
	let category_typical: HashMap<Category, Vec<f32>> =
		by_category.iter().map(|(category, curves)| (*category, median_curve(curves))).collect();

	let mut site_compensation = vec![Compensation::None; site_count];
	let mut targets: Vec<Option<Vec<f32>>> = vec![None; site_count];
	for site in 0..site_count {
		let members = &by_site[site];
		let Some(first) = members.first() else { continue };
		let category = measured[*first].category;
		if let Some(target) = &site_targets[site] {
			targets[site] = Some(target.clone());
			site_compensation[site] = Compensation::Target;
			continue;
		}
		let Some(above) = typical_above.get(&category) else { continue };
		let (typical, kind) = if members.len() >= MIN_MEASUREMENTS_TO_ESTIMATE {
			(median_curve(&members.iter().map(|&index| measured[index].curve).collect::<Vec<_>>()), Compensation::Estimated)
		} else {
			(category_typical[&category].clone(), Compensation::None)
		};
		targets[site] = Some(typical.iter().zip(above).map(|(typical, above)| typical - above).collect());
		site_compensation[site] = kind;
	}

	let shapes = measured
		.iter()
		.map(|entry| {
			let target = targets[entry.site].as_ref()?;
			let difference: Vec<f32> = entry.curve.iter().zip(target).map(|(value, target)| value - target).collect();
			let shape = similar::shape_of(&difference);
			let span = shape.iter().copied().fold(f32::MIN, f32::max) - shape.iter().copied().fold(f32::MAX, f32::min);
			(span.is_finite() && span <= MAX_SHAPE_SPAN_DB).then_some(shape)
		})
		.collect();
	Compensated { shapes, site_compensation, site_dfs: targets }
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn plain_diffuse_field_targets_are_picked_by_name() {
		assert_eq!(diffuse_field_name(["Harman", "KEMAR-DF (KB50XX)", "Diffuse Field"]), Some("Diffuse Field"));
		assert_eq!(diffuse_field_name(["Δ 5128 DF", "5128 DF", "10dB Tilt KEMAR DF"]), Some("5128 DF"));
		assert_eq!(diffuse_field_name(["∆ 5128DF for 711 - 10dB Tilt", "PopAvg-DF Hpcom", "IEF Neutral"]), None);
		assert_eq!(diffuse_field_name(["ISO 11904-2 DF"]), Some("ISO 11904-2 DF"));
	}

	#[test]
	fn a_site_without_a_target_gets_one_estimated_from_its_curves() {
		let target: Vec<f32> = (0..GRID_POINTS).map(|point| (point as f32 / 40.0).sin() * 6.0).collect();
		// Site 0 has the target. Site 1 measures the same headphones on a rig 3 dB brighter up top.
		let brighter: Vec<f32> = target.iter().enumerate().map(|(point, value)| value + if point > 300 { 3.0 } else { 0.0 }).collect();
		let curves: Vec<Vec<f32>> = (0..MIN_MEASUREMENTS_TO_ESTIMATE)
			.map(|tilt| (0..GRID_POINTS).map(|point| point as f32 * tilt as f32 * 0.002).collect())
			.collect();
		let on_site_0: Vec<Vec<f32>> = curves.iter().map(|curve| curve.iter().zip(&target).map(|(a, b)| a + b).collect()).collect();
		let on_site_1: Vec<Vec<f32>> = curves.iter().map(|curve| curve.iter().zip(&brighter).map(|(a, b)| a + b).collect()).collect();
		let measured: Vec<Measured> = on_site_0
			.iter()
			.map(|curve| Measured { site: 0, category: Category::Iem, curve })
			.chain(on_site_1.iter().map(|curve| Measured { site: 1, category: Category::Iem, curve }))
			.collect();
		let result = compensate(&measured, &[Some(target), None]);
		assert_eq!(result.site_compensation, vec![Compensation::Target, Compensation::Estimated]);
		let count = MIN_MEASUREMENTS_TO_ESTIMATE;
		for index in 0..count {
			let same = result.shapes[index]
				.as_ref()
				.unwrap()
				.iter()
				.zip(result.shapes[index + count].as_ref().unwrap())
				.all(|(a, b)| (a - b).abs() < 0.01);
			assert!(same, "measurement {index} should match across sites");
		}
	}
}
