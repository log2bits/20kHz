//! Every Diffuse Field the database takes off curves. Sites mostly publish the same few
//! files: squig.link ships one "Diffuse Field" that most sites keep. So each distinct curve
//! is kept once, under the name of the rig it's for, with the sites that publish it. A curve
//! the app has built in keeps the built-in's name, so the two lists line up.

use std::collections::HashMap;

use eq_core::compensation::BUILTIN_COMPENSATIONS;
use eq_core::curve::DeviceKind;
use eq_db::catalog::{Category, Compensation, DiffuseField, Site};
use eq_db::grid::{self, GRID_POINTS};

use crate::input::{Scrape, TargetRecord};
use crate::matching::{leveled, rms_difference, SAME_CURVE_RMS_DB};

/// Names that say Diffuse Field without saying which rig.
const GENERIC_NAMES: &[&str] = &["diffuse field", "generic diffuse field", "diffuse field unsmoothened"];
const GENERIC_PREFIX: &str = "Generic ";
const UNKNOWN_RIG: &str = "Unknown";
const PEQDB: &str = "peqdb";

/// Picks a site's Diffuse Field target by name. Deltas, tilts, and targets with added bass or
/// treble aren't plain Diffuse Field.
pub fn diffuse_field_name<'a>(names: impl IntoIterator<Item = &'a str>) -> Option<&'a str> {
	let mut candidates: Vec<&str> = names.into_iter().filter(|name| is_plain_diffuse_field(name)).collect();
	candidates.sort_by_key(|name| (!name.eq_ignore_ascii_case("Diffuse Field"), name.len()));
	candidates.first().copied()
}

pub fn is_plain_diffuse_field(name: &str) -> bool {
	let lower = name.to_lowercase();
	let says_df = lower.contains("diffuse")
		|| lower.split(|character: char| !character.is_ascii_alphanumeric()).any(|word| word == "df" || word.ends_with("df"));
	const NOT_PLAIN: &[&str] = &["Δ", "∆", "tilt", "db", "harman", "popavg", "neutral", "personal", "filters"];
	says_df && !NOT_PLAIN.iter().any(|marker| lower.contains(&marker.to_lowercase()))
}

/// One distinct published curve and who publishes it.
struct Published {
	curve: Vec<f32>,
	leveled: Vec<f32>,
	builtin: Option<&'static str>,
	builtin_name: Option<&'static str>,
	category: Option<Category>,
	/// Each publishing site with the name it gave it.
	sites: Vec<(usize, String)>,
}

/// What a site publishes about itself that naming needs.
pub struct SiteFacts<'a> {
	pub site: &'a Site,
	pub folder: &'a str,
	pub category: Category,
	/// The rig most of its measurements were made on, as the site labels it.
	pub rig_label: &'a str,
}

pub struct PublishedFields {
	fields: Vec<Published>,
	/// Per site, the field it takes off its curves.
	site_field: Vec<Option<usize>>,
}

impl PublishedFields {
	/// Each site's own Diffuse Field on the grid, or None when it publishes none.
	pub fn site_curves(&self) -> Vec<Option<Vec<f32>>> {
		self.site_field.iter().map(|field| field.map(|field| self.fields[field].curve.clone())).collect()
	}
}

/// Every plain Diffuse Field the sites publish, with copies merged into one.
pub fn published(sites: &[SiteFacts], targets: &[TargetRecord], scrape: &Scrape) -> PublishedFields {
	let mut fields: Vec<Published> = BUILTIN_COMPENSATIONS
		.iter()
		.filter_map(|builtin| {
			let curve = builtin.curve();
			let points: Vec<(f64, f64)> = curve.frequencies.iter().copied().zip(curve.values.iter().copied()).collect();
			let values = grid::resample(&points)?.values;
			let category = match builtin.kind {
				DeviceKind::Iem => Category::Iem,
				DeviceKind::OverEar => Category::Headphones,
			};
			Some(Published {
				leveled: leveled(&values),
				curve: values,
				builtin: Some(builtin.id),
				builtin_name: Some(builtin.name),
				category: Some(category),
				sites: Vec::new(),
			})
		})
		.collect();

	let mut by_site: HashMap<(&str, &str), Vec<&TargetRecord>> = HashMap::new();
	for record in targets {
		by_site.entry((record.source.as_str(), record.folder.as_str())).or_default().push(record);
	}
	let mut site_field = vec![None; sites.len()];
	for (site, facts) in sites.iter().enumerate() {
		let Some(records) = by_site.get(&(facts.site.source.as_str(), facts.folder)) else { continue };
		let own = diffuse_field_name(records.iter().map(|record| record.name.as_str()));
		for record in records.iter().filter(|record| is_plain_diffuse_field(&record.name)) {
			let Some(curve) = scrape.target(record).map(|curve| curve.values).filter(|values| values.len() == GRID_POINTS) else {
				continue;
			};
			let curve_leveled = leveled(&curve);
			let field = match fields.iter().position(|field| rms_difference(&field.leveled, &curve_leveled) < SAME_CURVE_RMS_DB) {
				Some(field) => field,
				None => {
					fields.push(Published {
						curve,
						leveled: curve_leveled,
						builtin: None,
						builtin_name: None,
						category: None,
						sites: Vec::new(),
					});
					fields.len() - 1
				}
			};
			fields[field].sites.push((site, record.name.trim().to_string()));
			if Some(record.name.as_str()) == own {
				site_field[site] = Some(field);
			}
		}
	}
	PublishedFields { fields, site_field }
}

pub struct DiffuseFields {
	pub list: Vec<DiffuseField>,
	/// Parallel to `list`.
	pub curves: Vec<Vec<f32>>,
	/// Per site, its field in `list`.
	pub site_df: Vec<Option<u32>>,
}

/// The full list: published fields any site uses, then estimates for sites without one.
/// `site_compensation` and `site_curves` come from estimating, one per site.
pub fn all(
	published: PublishedFields,
	sites: &[SiteFacts],
	site_compensation: &[Compensation],
	site_curves: &[Option<Vec<f32>>],
	site_measurements: &[usize],
) -> DiffuseFields {
	let mut result = DiffuseFields { list: Vec::new(), curves: Vec::new(), site_df: vec![None; sites.len()] };
	let names = published_names(&published, sites);
	let mut kept: Vec<Option<u32>> = vec![None; published.fields.len()];
	for (index, field) in published.fields.into_iter().enumerate() {
		if field.sites.is_empty() {
			continue;
		}
		kept[index] = Some(result.list.len() as u32);
		let category = field.category.unwrap_or_else(|| most_common(field.sites.iter().map(|(site, _)| sites[*site].category)));
		result.list.push(DiffuseField {
			name: names[index].clone(),
			kind: Compensation::Target,
			category,
			credit: published_credit(&field.sites, sites),
			curve: 0,
			builtin: field.builtin.map(str::to_string),
		});
		result.curves.push(field.curve);
	}
	for (site, field) in published.site_field.iter().enumerate() {
		result.site_df[site] = field.and_then(|field| kept[field]);
	}

	let site_labels = distinct_site_labels(sites);
	let mut typical: HashMap<Category, u32> = HashMap::new();
	for (site, facts) in sites.iter().enumerate() {
		let Some(curve) = &site_curves[site] else { continue };
		let index = match site_compensation[site] {
			Compensation::Target => continue,
			Compensation::Estimated => {
				result.list.push(DiffuseField {
					name: format!("Estimated DF for {}", site_labels[site]),
					kind: Compensation::Estimated,
					category: facts.category,
					credit: format!(
						"{} doesn't publish a DF, so this is estimated from its {} measurements",
						facts.site.name, site_measurements[site]
					),
					curve: 0,
					builtin: None,
				});
				result.curves.push(curve.clone());
				result.list.len() as u32 - 1
			}
			Compensation::None => *typical.entry(facts.category).or_insert_with(|| {
				result.list.push(DiffuseField {
					name: format!("Typical {} DF estimate", category_word(facts.category)),
					kind: Compensation::None,
					category: facts.category,
					credit: "For sites that publish no DF and have too few measurements to estimate one".into(),
					curve: 0,
					builtin: None,
				});
				result.curves.push(curve.clone());
				result.list.len() as u32 - 1
			}),
		};
		result.site_df[site] = Some(index);
	}
	result
}

/// Site names, with where on the site when one name covers several folders, like a site's
/// IEMs and its headphones, or its copies on peqDB.
fn distinct_site_labels(sites: &[SiteFacts]) -> Vec<String> {
	let mut labels: Vec<String> = sites.iter().map(|facts| facts.site.name.clone()).collect();
	let detailed: [&dyn Fn(&SiteFacts) -> String; 2] = [
		&|facts| match facts.site.source.as_str() {
			PEQDB => format!("{} on peqDB", facts.site.name),
			_ => format!("{} {}", facts.site.name, category_plural(facts.category)),
		},
		&|facts| format!("{} {}", facts.site.name, facts.folder.trim_matches('/')),
	];
	for detail in detailed {
		let mut counts: HashMap<String, usize> = HashMap::new();
		labels.iter().for_each(|label| *counts.entry(label.clone()).or_default() += 1);
		for (index, facts) in sites.iter().enumerate() {
			if counts[&labels[index]] > 1 {
				labels[index] = detail(facts);
			}
		}
	}
	labels
}

/// A built-in keeps its name. Others take the most common name that says which rig, or the
/// rig the sites measure on. Two fields with one name tell apart by their first site.
fn published_names(published: &PublishedFields, sites: &[SiteFacts]) -> Vec<String> {
	let mut names: Vec<String> = published
		.fields
		.iter()
		.map(|field| {
			if let Some(name) = field.builtin_name {
				return name.to_string();
			}
			let mut counts: HashMap<String, usize> = HashMap::new();
			for (_, name) in &field.sites {
				if !GENERIC_NAMES.contains(&name.to_lowercase().as_str()) {
					*counts.entry(name.trim_start_matches(GENERIC_PREFIX).to_string()).or_default() += 1;
				}
			}
			let best = counts.into_iter().max_by(|(a, a_count), (b, b_count)| a_count.cmp(b_count).then(b.len().cmp(&a.len())));
			match best {
				Some((name, _)) => name,
				None => {
					let first = &sites[field.sites[0].0];
					if first.rig_label == UNKNOWN_RIG {
						format!("{} DF", first.site.name)
					} else {
						format!("{} DF", first.rig_label)
					}
				}
			}
		})
		.collect();
	let mut seen: HashMap<String, usize> = HashMap::new();
	for (index, field) in published.fields.iter().enumerate() {
		if !field.sites.is_empty() {
			*seen.entry(names[index].to_lowercase()).or_default() += 1;
		}
	}
	for (index, field) in published.fields.iter().enumerate() {
		if field.builtin.is_none() && !field.sites.is_empty() && seen[&names[index].to_lowercase()] > 1 {
			names[index] = format!("{} ({})", names[index], sites[field.sites[0].0].site.name);
		}
	}
	names
}

/// Like `Published as "Diffuse Field" by Acho Reviews and 62 more sites`.
fn published_credit(publishers: &[(usize, String)], sites: &[SiteFacts]) -> String {
	let mut name_counts: Vec<(String, usize)> = Vec::new();
	for (_, name) in publishers {
		match name_counts.iter_mut().find(|(seen, _)| seen == name) {
			Some((_, count)) => *count += 1,
			None => name_counts.push((name.clone(), 1)),
		}
	}
	name_counts.sort_by(|a, b| b.1.cmp(&a.1));
	let quoted: Vec<String> = name_counts.iter().map(|(name, _)| format!("\"{name}\"")).collect();
	let mut site_names: Vec<&str> = publishers.iter().map(|(site, _)| sites[*site].site.name.as_str()).collect();
	site_names.dedup();
	let by = match site_names.len() {
		1 => site_names[0].to_string(),
		2 => format!("{} and 1 more site", site_names[0]),
		count => format!("{} and {} more sites", site_names[0], count - 1),
	};
	format!("Published as {} by {by}", quoted.join(" or "))
}

fn category_word(category: Category) -> &'static str {
	match category {
		Category::Iem => "IEM",
		Category::Earbuds => "earbud",
		Category::Headphones => "headphone",
	}
}

fn category_plural(category: Category) -> &'static str {
	match category {
		Category::Iem => "IEMs",
		Category::Earbuds => "earbuds",
		Category::Headphones => "headphones",
	}
}

fn most_common(categories: impl Iterator<Item = Category>) -> Category {
	let mut counts: HashMap<Category, usize> = HashMap::new();
	categories.for_each(|category| *counts.entry(category).or_default() += 1);
	counts
		.into_iter()
		.max_by_key(|(category, count)| (*count, *category == Category::Iem))
		.map(|(category, _)| category)
		.unwrap_or(Category::Iem)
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

	fn site(name: &str) -> Site {
		Site { source: name.into(), name: name.into(), url: String::new(), compensation: Compensation::None, df: None }
	}

	#[test]
	fn copies_share_a_name_that_says_the_rig() {
		let sites = [site("A"), site("B"), site("C")];
		let facts: Vec<SiteFacts> =
			sites.iter().map(|site| SiteFacts { site, folder: "/", category: Category::Headphones, rig_label: "GRAS 43AG" }).collect();
		let curve = vec![0.0; GRID_POINTS];
		let published = PublishedFields {
			fields: vec![
				Published {
					leveled: curve.clone(),
					curve: curve.clone(),
					builtin: None,
					builtin_name: None,
					category: None,
					sites: vec![(0, "KEMAR DF (KB50xx)".into()), (1, "KEMAR-DF (KB50XX)".into()), (2, "KEMAR DF (KB50xx)".into())],
				},
				Published {
					leveled: curve.clone(),
					curve: curve.clone(),
					builtin: None,
					builtin_name: None,
					category: None,
					sites: vec![(1, "Diffuse Field".into())],
				},
			],
			site_field: vec![Some(0), Some(1), Some(0)],
		};
		let names = published_names(&published, &facts);
		assert_eq!(names, ["KEMAR DF (KB50xx)", "GRAS 43AG DF"]);
		assert_eq!(
			published_credit(&published.fields[0].sites, &facts),
			"Published as \"KEMAR DF (KB50xx)\" or \"KEMAR-DF (KB50XX)\" by A and 2 more sites"
		);
	}
}
