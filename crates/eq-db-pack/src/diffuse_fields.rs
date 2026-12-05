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

/// Rigs with one standard Diffuse Field, by rig id and built-in DF id. A site that publishes
/// no DF but measures only on one of these gets that DF. The 711 and KEMAR aren't here, since
/// sites on them take off different DFs.
const RIG_DIFFUSE_FIELDS: &[(&str, &str)] = &[("bk-5128", "5128")];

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
	/// The rig id when every one of its measurements is on that rig.
	pub only_rig: Option<&'a str>,
	pub measurements: usize,
}

pub struct PublishedFields {
	fields: Vec<Published>,
	/// Per site, the field it takes off its curves.
	site_field: Vec<Option<usize>>,
	site_compensation: Vec<Compensation>,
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
	let mut site_compensation: Vec<Compensation> =
		site_field.iter().map(|field| if field.is_some() { Compensation::Target } else { Compensation::None }).collect();
	for (site, facts) in sites.iter().enumerate() {
		if site_field[site].is_some() {
			continue;
		}
		let Some(field) = rig_field(&fields, facts.only_rig) else { continue };
		site_field[site] = Some(field);
		site_compensation[site] = Compensation::Rig;
	}
	PublishedFields { fields, site_field, site_compensation }
}

/// The built-in field that is the standard DF for this rig, if it has one.
fn rig_field(fields: &[Published], rig: Option<&str>) -> Option<usize> {
	let rig = rig?;
	let (_, builtin) = RIG_DIFFUSE_FIELDS.iter().find(|(rig_id, _)| *rig_id == rig)?;
	fields.iter().position(|field| field.builtin == Some(*builtin))
}

pub struct DiffuseFields {
	pub list: Vec<DiffuseField>,
	/// Parallel to `list`.
	pub curves: Vec<Vec<f32>>,
	/// Per site, its field in `list`, or None when it has none.
	pub site_df: Vec<Option<u32>>,
	pub site_compensation: Vec<Compensation>,
}

/// The published fields any site uses, each with its name and credit.
pub fn all(mut published: PublishedFields, sites: &[SiteFacts]) -> DiffuseFields {
	let mut names: Vec<String> = published.fields.iter().map(|field| base_name(field, sites)).collect();
	average_versions(&mut published, &names);
	for (index, field) in published.fields.iter().enumerate() {
		if field.builtin.is_none() {
			if let Some(rig) = own_rig(&published, index, sites) {
				if !mentions_rig(&names[index], &rig) {
					names[index] = format!("{} ({rig})", names[index]);
				}
			}
		}
	}
	tell_apart(&published, &mut names, sites);

	let mut result = DiffuseFields {
		list: Vec::new(),
		curves: Vec::new(),
		site_df: vec![None; sites.len()],
		site_compensation: published.site_compensation.clone(),
	};
	let mut kept: Vec<Option<u32>> = vec![None; published.fields.len()];
	for (index, field) in published.fields.into_iter().enumerate() {
		if field.sites.is_empty() && !published.site_field.contains(&Some(index)) {
			continue;
		}
		kept[index] = Some(result.list.len() as u32);
		let category = field.category.unwrap_or_else(|| most_common(field.sites.iter().map(|(site, _)| sites[*site].category)));
		result.list.push(DiffuseField {
			name: names[index].clone(),
			category,
			credit: if field.sites.is_empty() { String::new() } else { published_credit(&field.sites, sites) },
			curve: 0,
			builtin: field.builtin.map(str::to_string),
		});
		result.curves.push(field.curve);
	}
	for (site, field) in published.site_field.iter().enumerate() {
		result.site_df[site] = field.and_then(|field| kept[field]);
	}
	result
}

/// A built-in keeps its name. Others take the most common name that says which rig, or the
/// rig the sites measure on.
fn base_name(field: &Published, sites: &[SiteFacts]) -> String {
	if let Some(name) = field.builtin_name {
		return name.to_string();
	}
	let mut counts: HashMap<String, usize> = HashMap::new();
	for (_, name) in &field.sites {
		if !GENERIC_NAMES.contains(&name.to_lowercase().as_str()) {
			*counts.entry(name.trim_start_matches(GENERIC_PREFIX).trim().to_string()).or_default() += 1;
		}
	}
	let best = counts.into_iter().max_by(|(a, a_count), (b, b_count)| a_count.cmp(b_count).then(b.len().cmp(&a.len())));
	match (best, field.sites.first()) {
		(Some((name, _)), _) => name,
		(None, Some((site, _))) if sites[*site].rig_label != UNKNOWN_RIG => format!("{} DF", short_rig(sites[*site].rig_label)),
		(None, Some((site, _))) => format!("{} DF", sites[*site].site.name),
		(None, None) => String::new(),
	}
}

/// Different versions of one named DF, like two sites' 4128 DFs, become their average under
/// the plain name. A built-in stays as it is.
fn average_versions(published: &mut PublishedFields, names: &[String]) {
	let mut by_name: HashMap<String, Vec<usize>> = HashMap::new();
	for (index, field) in published.fields.iter().enumerate() {
		if field.builtin.is_none() && !field.sites.is_empty() {
			by_name.entry(names[index].to_lowercase()).or_default().push(index);
		}
	}
	for versions in by_name.into_values().filter(|versions| versions.len() > 1) {
		let keep = versions[0];
		let count = versions.len() as f32;
		let average: Vec<f32> = (0..GRID_POINTS)
			.map(|point| versions.iter().map(|&version| published.fields[version].leveled[point]).sum::<f32>() / count)
			.collect();
		for &version in &versions[1..] {
			let moved = std::mem::take(&mut published.fields[version].sites);
			published.fields[keep].sites.extend(moved);
			published.site_field.iter_mut().filter(|field| **field == Some(version)).for_each(|field| *field = Some(keep));
		}
		published.fields[keep].sites.sort_by_key(|(site, _)| *site);
		published.fields[keep].curve = average.clone();
		published.fields[keep].leveled = average;
	}
}

/// The rig of the sites that take this field off their own curves, by measurement count.
fn own_rig(published: &PublishedFields, field: usize, sites: &[SiteFacts]) -> Option<String> {
	let mut counts: HashMap<&str, usize> = HashMap::new();
	for (site, own) in published.site_field.iter().enumerate() {
		if *own == Some(field) && sites[site].rig_label != UNKNOWN_RIG && !sites[site].rig_label.is_empty() {
			*counts.entry(sites[site].rig_label).or_default() += sites[site].measurements;
		}
	}
	counts.into_iter().max_by_key(|(label, count)| (*count, std::cmp::Reverse(*label))).map(|(label, _)| short_rig(label))
}

/// The rig as people say it: "IEC 711" rather than "IEC 60318-4 (711)".
fn short_rig(label: &str) -> String {
	if label.contains("(711)") {
		return "IEC 711".into();
	}
	label.trim_end_matches(" pinna").trim_start_matches("HEAD acoustics ").to_string()
}

/// Whether a name already says the rig, by a model number like 5128 or 711, or KEMAR or HMS.
fn mentions_rig(name: &str, rig: &str) -> bool {
	let name = name.to_lowercase();
	rig.to_lowercase()
		.split(|character: char| !character.is_ascii_alphanumeric())
		.filter(|token| token.chars().any(|character| character.is_ascii_digit()) || ["kemar", "hms"].contains(token))
		.any(|token| name.contains(token))
}

/// Two different fields with one name tell apart by their first site.
fn tell_apart(published: &PublishedFields, names: &mut [String], sites: &[SiteFacts]) {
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
		Site { source: name.into(), name: name.into(), url: String::new(), compensation: eq_db::catalog::Compensation::None, df: None }
	}

	fn field(curve: f32, sites: &[(usize, &str)]) -> Published {
		let values = vec![curve; GRID_POINTS];
		Published {
			leveled: values.clone(),
			curve: values,
			builtin: None,
			builtin_name: None,
			category: None,
			sites: sites.iter().map(|(site, name)| (*site, name.to_string())).collect(),
		}
	}

	#[test]
	fn names_say_the_rig_and_versions_are_averaged() {
		let sites = [site("A"), site("B"), site("C"), site("D")];
		let rigs = ["KEMAR KB501X pinna", "GRAS 43AG", "IEC 60318-4 (711)", "IEC 60318-4 (711)"];
		let facts: Vec<SiteFacts> = sites
			.iter()
			.zip(rigs)
			.map(|(site, rig_label)| SiteFacts {
				site,
				folder: "/",
				category: Category::Headphones,
				rig_label,
				only_rig: None,
				measurements: 10,
			})
			.collect();
		let published = PublishedFields {
			fields: vec![
				field(0.0, &[(0, "KEMAR DF (KB50xx)"), (1, "KEMAR-DF (KB50XX)"), (2, "KEMAR DF (KB50xx)")]),
				field(0.0, &[(1, "Diffuse Field")]),
				field(1.0, &[(2, "4128 DF")]),
				field(3.0, &[(3, "4128 DF ")]),
			],
			site_field: vec![Some(0), Some(1), Some(2), Some(3)],
			site_compensation: vec![Compensation::Target; 4],
		};
		let credit = published_credit(&published.fields[0].sites, &facts);
		assert_eq!(credit, "Published as \"KEMAR DF (KB50xx)\" or \"KEMAR-DF (KB50XX)\" by A and 2 more sites");
		let fields = all(published, &facts);
		let names: Vec<&str> = fields.list.iter().map(|field| field.name.as_str()).collect();
		assert_eq!(names, ["KEMAR DF (KB50xx)", "GRAS 43AG DF", "4128 DF (IEC 711)"]);
		assert!(fields.curves[2].iter().all(|value| (value - 2.0).abs() < 1e-5), "the two 4128 DFs average");
		assert_eq!(fields.site_df, [Some(0), Some(1), Some(2), Some(2)]);
	}

	#[test]
	fn a_5128_site_without_a_df_gets_the_5128_df() {
		let sites = [site("A"), site("B")];
		let facts: Vec<SiteFacts> = sites
			.iter()
			.map(|site| SiteFacts {
				site,
				folder: "/",
				category: Category::Headphones,
				rig_label: "B&K 5128",
				only_rig: Some("bk-5128"),
				measurements: 10,
			})
			.collect();
		let mut builtin = field(0.0, &[]);
		builtin.builtin = Some("5128");
		builtin.builtin_name = Some("5128 DF");
		let fields = vec![builtin, field(1.0, &[(0, "Diffuse Field")])];
		assert_eq!(rig_field(&fields, Some("bk-5128")), Some(0));
		assert_eq!(rig_field(&fields, Some("iec-60318-4")), None);
		let published = PublishedFields {
			fields,
			site_field: vec![Some(1), Some(0)],
			site_compensation: vec![Compensation::Target, Compensation::Rig],
		};
		let result = all(published, &facts);
		assert_eq!(result.list[0].name, "5128 DF");
		assert_eq!(result.list[0].credit, "");
		assert_eq!(result.site_df, [Some(1), Some(0)]);
		assert_eq!(result.site_compensation, [Compensation::Target, Compensation::Rig]);
	}
}
