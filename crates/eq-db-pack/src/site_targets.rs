//! Every target the sites publish, like Harman or a reviewer's own. Each is stored as its
//! site drew it, on that site's rig, with the site's Diffuse Field to take off. Many sites
//! carry the same targets, so copies are kept once, credited to the first site and a count
//! of the others. A copy is the same file, or the same curve once each site's Diffuse
//! Field is off.

use std::collections::HashMap;

use eq_db::catalog::{Category, Compensation, Target, TargetKind};
use eq_db::grid::GRID_POINTS;

use crate::diffuse_fields;
use crate::grouping::Grouped;
use crate::input::{Scrape, TargetRecord};
use crate::matching::{leveled, rms_difference, SAME_CURVE_RMS_DB};
use crate::targets::TargetCurves;

/// Squig marks a target already drawn against Diffuse Field with a delta.
const DELTA_MARKS: [char; 2] = ['Δ', '∆'];

pub struct SiteTargets {
	pub targets: Vec<Target>,
	pub copies_merged: usize,
}

struct Kept {
	target: usize,
	raw: Vec<f32>,
	compensated: Vec<f32>,
	sites: Vec<usize>,
}

/// Adds every site's targets to `file`. Diffuse Fields are left out, since the database
/// lists those on their own.
pub fn collect(records: &[TargetRecord], grouped: &Grouped, scrape: &Scrape, file: &mut TargetCurves) -> SiteTargets {
	let sites = &grouped.catalog.sites;
	let site_of: HashMap<(&str, &str), usize> = sites
		.iter()
		.zip(&grouped.site_folders)
		.enumerate()
		.map(|(index, (site, folder))| ((site.source.as_str(), folder.as_str()), index))
		.collect();
	let mut by_site: Vec<Vec<&TargetRecord>> = vec![Vec::new(); sites.len()];
	for record in records {
		if let Some(&site) = site_of.get(&(record.source.as_str(), record.folder.as_str())) {
			by_site[site].push(record);
		}
	}
	// Sites with their own Diffuse Field go first, so a shared target keeps the surest copy.
	let mut order: Vec<usize> = (0..sites.len()).collect();
	order.sort_by_key(|&site| grouped.site_compensation[site] != Compensation::Target);

	let mut targets: Vec<Target> = Vec::new();
	let mut kept: HashMap<(Category, String), Vec<Kept>> = HashMap::new();
	let mut copies_merged = 0;
	for site in order {
		let site_df_index = grouped.site_target_dfs[site];
		let site_df = site_df_index.map(|df| &grouped.diffuse_field_curves[df as usize]);
		for record in &by_site[site] {
			if diffuse_fields::is_plain_diffuse_field(&record.name) {
				continue;
			}
			let Some(curve) = scrape.target(record).map(|curve| curve.values).filter(|values| values.len() == GRID_POINTS) else {
				continue;
			};
			let is_delta = record.name.contains(DELTA_MARKS);
			let df = if is_delta { None } else { site_df };
			if !is_delta && df.is_none() {
				continue;
			}
			let raw = leveled(&curve);
			let compensated = leveled(&match df {
				Some(df) => curve.iter().zip(df).map(|(value, df)| value - df).collect(),
				None => curve.clone(),
			});
			let category = grouped.site_categories[site];
			let copies = kept.entry((category, record.name.trim().to_lowercase())).or_default();
			let is_copy = |copy: &&mut Kept| {
				rms_difference(&copy.raw, &raw) < SAME_CURVE_RMS_DB || rms_difference(&copy.compensated, &compensated) < SAME_CURVE_RMS_DB
			};
			if let Some(copy) = copies.iter_mut().find(is_copy) {
				copy.sites.push(site);
				copies_merged += 1;
				continue;
			}
			copies.push(Kept { target: targets.len(), raw, compensated, sites: vec![site] });
			targets.push(Target {
				name: record.name.trim().to_string(),
				kind: TargetKind::Curve,
				category,
				credit: String::new(),
				url: sites[site].url.clone(),
				first_curve: file.push(curve),
				df: if is_delta { None } else { site_df_index },
				sites: 1,
				dev_only: false,
			});
		}
	}

	for copies in kept.values() {
		let most_common = copies.iter().map(|copy| copy.sites.len()).max().unwrap_or(0);
		let plain = copies.iter().position(|copy| copy.sites.len() == most_common);
		for (index, copy) in copies.iter().enumerate() {
			let first = &sites[copy.sites[0]].name;
			let target = &mut targets[copy.target];
			target.sites = copy.sites.len() as u32;
			target.credit = match copy.sites.len() {
				1 => first.clone(),
				2 => format!("{first} and 1 more site"),
				count => format!("{first} and {} more sites", count - 1),
			};
			// Different curves under one name tell apart by where they came from. The most
			// common one keeps the plain name.
			if Some(index) != plain {
				target.name = format!("{} ({first})", target.name);
			}
		}
	}
	targets.sort_by(|a, b| (a.category as u8, a.name.to_lowercase()).cmp(&(b.category as u8, b.name.to_lowercase())));
	SiteTargets { targets, copies_merged }
}
