//! Every target the sites publish, like Harman or a reviewer's own. Each is stored as it was
//! drawn, with the DF of the rig it was drawn on. Many sites carry the same file, and a site
//! often carries files drawn on another rig than its own, so the DF comes from the curve
//! and from every site that carries it:
//!
//! 1. A curve that's a DF plus a smooth tilt and shelf has that DF, for certain. Only DFs
//!    measurements take off count, since some sites publish a target as their "DF".
//! 2. When nearly all the sites carrying the file state their rig's DF and agree, it's theirs.
//! 3. Otherwise the DF guesser picks one when it's sure enough.
//!
//! Copies are kept once, credited to the first site and a count of the others. A copy is the
//! same file, or the same curve once each copy's DF is off.

use std::cmp::Reverse;
use std::collections::{BTreeMap, HashMap};

use eq_db::catalog::{Category, Site, Target, TargetDf, TargetKind};
use eq_db::df_guess::{DfGuesser, GuessOutput};
use eq_db::grid::{self, GRID_POINTS};

use crate::df_training::{self, TrainingTarget, MIN_GUESS_SURENESS};
use crate::diffuse_fields;
use crate::grouping::Grouped;
use crate::input::TargetRecord;
use crate::matching::{leveled, rms_difference, SAME_CURVE_RMS_DB};
use crate::target_registry::{Entry, Registry};
use crate::targets::TargetCurves;

/// What's left once a smooth fit is off, under which a curve is that DF plus a tilt and shelf.
const EXACT_FIT_DB: f32 = 0.25;
/// The band the smooth fit covers. Below it a target's bass shelf and above it a rig's
/// treble scatter decide more than the DF does.
const FIT_FROM_HZ: f64 = 100.0;
const FIT_TO_HZ: f64 = 12000.0;
/// A cubic in log frequency: a level, a tilt, and room for a shelf at either end.
const FIT_TERMS: usize = 4;
/// At least this share of the sites that state their DF must agree on it.
const SITES_AGREE_SHARE: f32 = 2.0 / 3.0;

pub struct SiteTargets {
	pub targets: Vec<Target>,
	pub copies_merged: usize,
	/// Copies that went into a target from the hand-made list.
	pub copies_listed: usize,
	/// Entries of the list no site carries.
	pub unmatched: Vec<String>,
}

/// One file, with every site that carries it.
struct Copy {
	name: String,
	curve: Vec<f32>,
	raw: Vec<f32>,
	sites: Vec<usize>,
}

/// A copy with its DF settled.
struct Settled {
	copy: Copy,
	df: Option<u32>,
	source: TargetDf,
	sureness: u8,
	/// Leveled, with its DF off.
	compensated: Vec<f32>,
}

/// Where each site sits in the catalog, by its source and folder.
pub fn site_index<'a>(sites: &'a [Site], folders: &'a [String]) -> HashMap<(&'a str, &'a str), usize> {
	sites.iter().zip(folders).enumerate().map(|(index, (site, folder))| ((site.source.as_str(), folder.as_str()), index)).collect()
}

/// Every site's target files by kind and name, with copies of the same file merged, and how
/// many copies were merged. Diffuse Fields are left out, since the database lists those on
/// their own. `curves` is parallel to `records`.
fn copies(
	records: &[TargetRecord],
	curves: &[Option<Vec<f32>>],
	site_of: &HashMap<(&str, &str), usize>,
	site_categories: &[Category],
) -> (BTreeMap<(Category, String), Vec<Copy>>, usize) {
	let mut by_name: BTreeMap<(Category, String), Vec<Copy>> = BTreeMap::new();
	let mut copies_merged = 0;
	for (record, curve) in records.iter().zip(curves) {
		let Some(&site) = site_of.get(&(record.source.as_str(), record.folder.as_str())) else { continue };
		if diffuse_fields::is_plain_diffuse_field(&record.name) {
			continue;
		}
		let Some(curve) = curve.clone().filter(|values| values.len() == GRID_POINTS) else { continue };
		let raw = leveled(&curve);
		let copies = by_name.entry((site_categories[site], record.name.trim().to_lowercase())).or_default();
		match copies.iter_mut().find(|copy| rms_difference(&copy.raw, &raw) < SAME_CURVE_RMS_DB) {
			Some(copy) => {
				copy.sites.push(site);
				copies_merged += 1;
			}
			None => copies.push(Copy { name: record.name.trim().to_string(), curve, raw, sites: vec![site] }),
		}
	}
	(by_name, copies_merged)
}

/// The site targets whose DF is certain without the guesser, one per file, for it to learn
/// targets from: those already compensated, those that are a DF plus a smooth shape, and
/// those whose sites agree on their DF. `measured_with` marks the DFs measurements take off.
pub fn sure_for_training(
	records: &[TargetRecord],
	curves: &[Option<Vec<f32>>],
	site_of: &HashMap<(&str, &str), usize>,
	site_categories: &[Category],
	df_curves: &[Vec<f32>],
	measured_with: &[bool],
	site_verified_df: &[Option<u32>],
) -> Vec<TrainingTarget> {
	let (by_name, _) = copies(records, curves, site_of, site_categories);
	by_name
		.into_iter()
		.flat_map(|((category, _), copies)| copies.into_iter().map(move |copy| (category, copy)))
		.filter_map(|(category, copy)| {
			let df = if smooth_leftover(&copy.curve) < EXACT_FIT_DB {
				None
			} else {
				Some(exact_df(&copy.curve, df_curves, measured_with).or_else(|| sites_df(&copy.sites, site_verified_df))?)
			};
			Some(TrainingTarget { site: copy.sites[0], category, curve: copy.curve, df })
		})
		.collect()
}

/// Adds every site's targets to `file`. `curves` is parallel to `records`.
pub fn collect(
	records: &[TargetRecord],
	curves: &[Option<Vec<f32>>],
	grouped: &Grouped,
	registry: &Registry,
	file: &mut TargetCurves,
) -> SiteTargets {
	let sites = &grouped.catalog.sites;
	let site_of = site_index(sites, &grouped.site_folders);
	let (by_name, mut copies_merged) = copies(records, curves, &site_of, &grouped.site_categories);

	let guesser = grouped.training.as_ref().map(|training| &training.guesser);
	let mut measured_with = vec![false; grouped.diffuse_field_curves.len()];
	grouped.catalog.measurements.df.iter().flatten().for_each(|&df| measured_with[df as usize] = true);
	let mut groups: Vec<(Category, Vec<Option<Settled>>)> = Vec::new();
	for ((category, _), copies) in by_name {
		let mut settled: Vec<Settled> = copies.into_iter().map(|copy| settle(copy, category, grouped, &measured_with, guesser)).collect();
		settled.sort_by_key(|entry| (trust_rank(entry.source), Reverse(entry.copy.sites.len())));
		let mut kept: Vec<Settled> = Vec::new();
		for entry in settled {
			match kept.iter_mut().find(|other| same_once_compensated(other, &entry)) {
				Some(other) => {
					other.copy.sites.extend(entry.copy.sites);
					copies_merged += 1;
				}
				None => kept.push(entry),
			}
		}
		groups.push((category, kept.into_iter().map(Some).collect()));
	}

	let mut targets: Vec<Target> = Vec::new();
	let mut copies_listed = 0;
	let mut unmatched = Vec::new();
	for entry in &registry.entries {
		let members = claim(entry, &mut groups);
		if members.is_empty() {
			unmatched.push(entry.name.clone());
			continue;
		}
		copies_listed += members.len();
		targets.push(listed_target(entry, members, file));
	}

	for (category, slots) in groups {
		let kept: Vec<Settled> = slots.into_iter().flatten().collect();
		// A copy left under a listed target's name is drawn differently, so it never takes
		// the plain name from the listed one.
		let listed_name = kept
			.first()
			.is_some_and(|entry| registry.entries.iter().any(|listed| listed.category == category && listed.has_alias(&entry.copy.name)));
		let most_common = kept.iter().map(|entry| entry.copy.sites.len()).max().unwrap_or(0);
		let plain = if listed_name { None } else { kept.iter().position(|entry| entry.copy.sites.len() == most_common) };
		for (index, mut entry) in kept.into_iter().enumerate() {
			// A site that states its rig's DF goes first, so the credit is the surest copy.
			entry.copy.sites.sort_by_key(|&site| grouped.site_verified_df[site].is_none());
			let first = &sites[entry.copy.sites[0]].name;
			let credit = match entry.copy.sites.len() {
				1 => first.clone(),
				2 => format!("{first} and 1 more site"),
				count => format!("{first} and {} more sites", count - 1),
			};
			// Different curves under one name tell apart by where they came from. The most
			// common one keeps the plain name, unless a listed target has it.
			let name = if Some(index) == plain { entry.copy.name.clone() } else { format!("{} ({first})", entry.copy.name) };
			targets.push(Target {
				name,
				kind: TargetKind::Curve,
				category,
				credit,
				url: sites[entry.copy.sites[0]].url.clone(),
				first_curve: file.push(entry.copy.curve),
				df: entry.df,
				df_source: entry.source,
				guess_sureness: entry.sureness,
				sites: entry.copy.sites.len() as u32,
				dev_only: false,
				rig: None,
				rank: None,
			});
		}
	}
	targets.sort_by(|a, b| (a.category as u8, a.name.to_lowercase()).cmp(&(b.category as u8, b.name.to_lowercase())));
	SiteTargets { targets, copies_merged, copies_listed, unmatched }
}

/// Takes the copies an entry of the list stands for out of `groups`: those under one of its
/// names, drawn like the most widely carried of them.
fn claim(entry: &Entry, groups: &mut [(Category, Vec<Option<Settled>>)]) -> Vec<Settled> {
	let fits = |settled: &Settled| entry.has_alias(&settled.copy.name);
	let candidates: Vec<(usize, usize)> = groups
		.iter()
		.enumerate()
		.filter(|(_, (category, _))| *category == entry.category)
		.flat_map(|(group, (_, slots))| {
			slots.iter().enumerate().filter(|(_, slot)| slot.as_ref().is_some_and(fits)).map(move |(index, _)| (group, index))
		})
		.collect();
	let settled_at = |groups: &[(Category, Vec<Option<Settled>>)], (group, index): (usize, usize)| -> usize {
		groups[group].1[index].as_ref().map_or(0, |settled| settled.copy.sites.len())
	};
	let Some(&reference) = candidates.iter().max_by_key(|&&place| settled_at(groups, place)) else { return Vec::new() };
	let reference_raw = groups[reference.0].1[reference.1].as_ref().map(|settled| settled.copy.raw.clone()).unwrap_or_default();
	// The reference goes first, so the merged target keeps its curve.
	let ordered = std::iter::once(reference).chain(candidates.into_iter().filter(|&place| place != reference));
	ordered
		.filter_map(|(group, index)| {
			let slot = &mut groups[group].1[index];
			let same = slot.as_ref().is_some_and(|settled| rms_difference(&settled.copy.raw, &reference_raw) < SAME_CURVE_RMS_DB);
			if same {
				slot.take()
			} else {
				None
			}
		})
		.collect()
}

/// One target from a list entry and the copies it stands for, reference first.
fn listed_target(entry: &Entry, members: Vec<Settled>, file: &mut TargetCurves) -> Target {
	let sites: usize = members.iter().map(|member| member.copy.sites.len()).sum();
	let curve = members.into_iter().next().map(|reference| reference.copy.curve).unwrap_or_default();
	Target {
		name: entry.name.clone(),
		kind: TargetKind::Curve,
		category: entry.category,
		credit: entry.made_by.clone(),
		url: entry.rig_source.clone(),
		first_curve: file.push(curve),
		df: Some(entry.df),
		df_source: TargetDf::Listed,
		guess_sureness: 0,
		sites: sites as u32,
		dev_only: false,
		rig: Some(entry.rig.clone()),
		rank: Some(entry.rank),
	}
}

fn settle(copy: Copy, category: Category, grouped: &Grouped, measured_with: &[bool], guesser: Option<&DfGuesser>) -> Settled {
	let (df, source, sureness) = if smooth_leftover(&copy.curve) < EXACT_FIT_DB {
		(None, TargetDf::Compensated, 0)
	} else if let Some(df) = exact_df(&copy.curve, &grouped.diffuse_field_curves, measured_with) {
		(Some(df), TargetDf::Exact, 0)
	} else if let Some(df) = sites_df(&copy.sites, &grouped.site_verified_df) {
		(Some(df), TargetDf::Sites, 0)
	} else {
		guessed(&copy.curve, category, guesser)
	};
	let compensated = leveled(&match df {
		Some(df) => copy.curve.iter().zip(&grouped.diffuse_field_curves[df as usize]).map(|(value, df)| value - df).collect(),
		None => copy.curve.clone(),
	});
	Settled { copy, df, source, sureness, compensated }
}

/// The DF that leaves only a smooth curve once it's off, when one does. `candidates` is
/// parallel to `fields`.
fn exact_df(curve: &[f32], fields: &[Vec<f32>], candidates: &[bool]) -> Option<u32> {
	fields
		.iter()
		.enumerate()
		.filter(|&(index, _)| candidates[index])
		.map(|(index, field)| (index, smooth_leftover(&curve.iter().zip(field).map(|(value, df)| value - df).collect::<Vec<f32>>())))
		.filter(|&(_, leftover)| leftover < EXACT_FIT_DB)
		.min_by(|a, b| a.1.total_cmp(&b.1))
		.map(|(index, _)| index as u32)
}

/// The DF nearly all the sites carrying a file take off, when enough of them state one.
fn sites_df(sites: &[usize], site_verified_df: &[Option<u32>]) -> Option<u32> {
	let stated: Vec<u32> = sites.iter().filter_map(|&site| site_verified_df[site]).collect();
	let mut counts: HashMap<u32, usize> = HashMap::new();
	stated.iter().for_each(|&df| *counts.entry(df).or_default() += 1);
	let (df, count) = counts.into_iter().max_by_key(|&(df, count)| (count, Reverse(df)))?;
	(count as f32 >= stated.len() as f32 * SITES_AGREE_SHARE).then_some(df)
}

fn guessed(curve: &[f32], category: Category, guesser: Option<&DfGuesser>) -> (Option<u32>, TargetDf, u8) {
	let Some(best) = guesser.and_then(|guesser| guesser.guess_as(curve, category).into_iter().next()) else {
		return (None, TargetDf::Unknown, 0);
	};
	if best.probability < MIN_GUESS_SURENESS {
		return (None, TargetDf::Unknown, 0);
	}
	match best.output {
		GuessOutput::Unknown => (None, TargetDf::Unknown, 0),
		output => (output.df(), TargetDf::Guessed, df_training::shown_sureness(best.probability)),
	}
}

/// Surest first, so a merged copy keeps the surest DF.
fn trust_rank(source: TargetDf) -> u8 {
	match source {
		TargetDf::Exact | TargetDf::Compensated => 0,
		TargetDf::Sites => 1,
		TargetDf::Guessed => 2,
		TargetDf::Unknown => 3,
		TargetDf::Listed => 0,
	}
}

/// Two copies drawn on different rigs that are the same target once each DF is off. A copy
/// whose rig no one knows can't be compared that way.
fn same_once_compensated(a: &Settled, b: &Settled) -> bool {
	let comparable = |entry: &Settled| entry.source != TargetDf::Unknown;
	comparable(a) && comparable(b) && rms_difference(&a.compensated, &b.compensated) < SAME_CURVE_RMS_DB
}

/// Root mean square of what's left of a curve over the fitted band once the best smooth fit
/// is off.
fn smooth_leftover(curve: &[f32]) -> f32 {
	let band = grid::index_below(FIT_FROM_HZ) + 1..grid::index_below(FIT_TO_HZ) + 1;
	let octaves: Vec<f64> = band.clone().map(|index| (grid::frequency_at(index) / 1000.0).log2()).collect();
	let values: Vec<f64> = band.map(|index| f64::from(curve[index])).collect();
	let Some(coefficients) = least_squares_polynomial(&octaves, &values) else { return f32::INFINITY };
	let fitted = |x: f64| coefficients.iter().rev().fold(0.0, |total, coefficient| total * x + coefficient);
	let squares: f64 = octaves.iter().zip(&values).map(|(&x, &value)| (value - fitted(x)).powi(2)).sum();
	(squares / values.len() as f64).sqrt() as f32
}

/// The polynomial with `FIT_TERMS` terms closest to the points, lowest power first. None
/// when the points can't pin it down.
fn least_squares_polynomial(xs: &[f64], ys: &[f64]) -> Option<[f64; FIT_TERMS]> {
	let mut matrix = [[0.0; FIT_TERMS + 1]; FIT_TERMS];
	for (&x, &y) in xs.iter().zip(ys) {
		let powers: [f64; FIT_TERMS] = std::array::from_fn(|power| x.powi(power as i32));
		for row in 0..FIT_TERMS {
			for column in 0..FIT_TERMS {
				matrix[row][column] += powers[row] * powers[column];
			}
			matrix[row][FIT_TERMS] += powers[row] * y;
		}
	}
	for pivot in 0..FIT_TERMS {
		let best = (pivot..FIT_TERMS).max_by(|&a, &b| matrix[a][pivot].abs().total_cmp(&matrix[b][pivot].abs()))?;
		matrix.swap(pivot, best);
		if matrix[pivot][pivot].abs() < f64::EPSILON {
			return None;
		}
		for row in 0..FIT_TERMS {
			if row != pivot {
				let factor = matrix[row][pivot] / matrix[pivot][pivot];
				let pivot_row = matrix[pivot];
				for (value, pivot_value) in matrix[row].iter_mut().zip(pivot_row).skip(pivot) {
					*value -= factor * pivot_value;
				}
			}
		}
	}
	Some(std::array::from_fn(|row| matrix[row][FIT_TERMS] / matrix[row][row]))
}

#[cfg(test)]
mod tests {
	use super::*;

	fn octaves_from_1k(index: usize) -> f32 {
		(grid::frequency_at(index) / 1000.0).log2() as f32
	}

	#[test]
	fn a_df_plus_a_tilt_is_exact() {
		let wavy = |shift: f32| -> Vec<f32> { (0..GRID_POINTS).map(|index| (index as f32 / 9.0 + shift).sin() * 5.0).collect() };
		let fields = vec![wavy(0.0), wavy(1.5)];
		let tilted: Vec<f32> = fields[1].iter().enumerate().map(|(index, value)| value - 1.0 * octaves_from_1k(index) + 3.0).collect();
		assert_eq!(exact_df(&tilted, &fields, &[true, true]), Some(1));
		assert_eq!(exact_df(&tilted, &fields, &[true, false]), None, "no measurements take off that DF");
		assert!(smooth_leftover(&tilted) > EXACT_FIT_DB, "the DF's wiggles are still in it");
		let tilt: Vec<f32> = (0..GRID_POINTS).map(|index| -octaves_from_1k(index)).collect();
		assert!(smooth_leftover(&tilt) < 0.001, "a tilt alone is already compensated");
	}

	#[test]
	fn sites_must_mostly_agree() {
		let verified = [Some(0), Some(0), Some(1), None];
		assert_eq!(sites_df(&[0, 1, 2, 3], &verified), Some(0), "two of three that state one");
		assert_eq!(sites_df(&[0, 2], &verified), None, "one each");
		assert_eq!(sites_df(&[3], &verified), None, "none states one");
	}
}
