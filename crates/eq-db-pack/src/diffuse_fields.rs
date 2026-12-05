//! Every Diffuse Field the database takes off curves. Sites mostly publish the same few
//! files: squig.link ships one "Diffuse Field" that most sites keep. So each distinct curve
//! is kept once, under the name of the rig it's for, with the sites that publish it. A curve
//! the app has built in keeps the built-in's name, so the two lists line up.

use std::collections::HashMap;

use eq_core::compensation::BUILTIN_COMPENSATIONS;
use eq_core::curve::{DeviceKind, Rig};
use eq_db::catalog::{Catalog, Category, Compensation, DiffuseField, Site};
use eq_db::df_guess::GuessOutput;
use eq_db::grid::{self, GRID_POINTS};

use crate::input::{Scrape, TargetRecord};
use crate::matching::{leveled, rms_difference, SAME_CURVE_RMS_DB};

/// Names that say Diffuse Field without saying which rig.
const GENERIC_NAMES: &[&str] = &["diffuse field", "generic diffuse field", "diffuse field unsmoothened"];
const GENERIC_PREFIX: &str = "Generic ";
const UNKNOWN_RIG: &str = "Unknown";

/// Picks a site's Diffuse Field target by name. Deltas, tilts, and targets with added bass or
/// treble aren't plain Diffuse Field.
pub fn diffuse_field_name<'a>(names: impl IntoIterator<Item = &'a str>) -> Option<&'a str> {
	let mut candidates: Vec<&str> = names.into_iter().filter(|name| is_plain_diffuse_field(name)).collect();
	candidates.sort_by_key(|name| (!name.eq_ignore_ascii_case("Diffuse Field"), name.len()));
	candidates.first().copied()
}

/// The DF a site takes off: the one its config makes the default, or else one picked by name.
/// Many sites default to a delta like "∆ JM-1 DF", which isn't a plain DF, so that says nothing.
pub fn own_diffuse_field<'a>(default_df: Option<&str>, names: &[&'a str]) -> Option<&'a str> {
	let default_df = default_df.filter(|name| is_plain_diffuse_field(name));
	names.iter().copied().find(|&name| Some(name) == default_df).or_else(|| diffuse_field_name(names.iter().copied()))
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
	builtin_rig: Option<Rig>,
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
	/// The DF file its graph tool takes off by default, when its config names one.
	pub default_df: Option<&'a str>,
}

pub struct PublishedFields {
	fields: Vec<Published>,
	/// Per site, the field it takes off its curves.
	site_field: Vec<Option<usize>>,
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
				builtin_rig: Some(builtin.rig),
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
		let names: Vec<&str> = records.iter().map(|record| record.name.as_str()).collect();
		let own = own_diffuse_field(facts.default_df, &names);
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
						builtin_rig: None,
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

/// Settles each site's DF from what it states. A site that names its rig and publishes a DF
/// for that rig keeps it. A site that names its rig but publishes none for it gets the DF its
/// rig's sites take off: among sites on the same rig that use a DF from that rig's home, the
/// one with the most measurements. Any other site is left for the guesser, even one that
/// publishes a DF. Runs after naming, so these choices don't change what a field is called.
fn trusted_fields(published: &mut PublishedFields, sites: &[SiteFacts]) -> Vec<Compensation> {
	let homes = home_rigs(published, sites);
	let mut rig_votes: HashMap<&str, HashMap<usize, usize>> = HashMap::new();
	for (site, facts) in sites.iter().enumerate() {
		if let (Some(rig), Some(field)) = (facts.only_rig, published.site_field[site]) {
			if homes.get(&field) == Some(&rig) {
				*rig_votes.entry(rig).or_default().entry(field).or_default() += facts.measurements;
			}
		}
	}
	let rig_fields: HashMap<&str, usize> = rig_votes
		.into_iter()
		.filter_map(|(rig, votes)| {
			votes.into_iter().max_by_key(|&(field, count)| (count, std::cmp::Reverse(field))).map(|(field, _)| (rig, field))
		})
		.collect();
	let mut site_compensation = Vec::with_capacity(sites.len());
	for (site, facts) in sites.iter().enumerate() {
		let published_field = published.site_field[site];
		let compensation = match facts.only_rig {
			Some(rig) if published_field.is_some_and(|field| homes.get(&field) == Some(&rig)) => Compensation::Target,
			Some(rig) if rig_fields.contains_key(rig) => {
				published.site_field[site] = Some(rig_fields[rig]);
				Compensation::Rig
			}
			_ => {
				published.site_field[site] = None;
				Compensation::None
			}
		};
		site_compensation.push(compensation);
	}
	site_compensation
}

/// Each field's home rig: the rig most of the sites that take it off and state their rig
/// measure on. Squig's stock DF is kept by sites on every rig, but most of them are on a 711,
/// so it only speaks for the 711.
fn home_rigs<'a>(published: &PublishedFields, sites: &[SiteFacts<'a>]) -> HashMap<usize, &'a str> {
	let mut users: HashMap<usize, HashMap<&str, usize>> = HashMap::new();
	for (site, facts) in sites.iter().enumerate() {
		if let (Some(rig), Some(field)) = (facts.only_rig, published.site_field[site]) {
			*users.entry(field).or_default().entry(rig).or_default() += 1;
		}
	}
	users
		.into_iter()
		.filter_map(|(field, rigs)| {
			rigs.into_iter().max_by_key(|&(rig, count)| (count, std::cmp::Reverse(rig))).map(|(rig, _)| (field, rig))
		})
		.collect()
}

pub struct DiffuseFields {
	pub list: Vec<DiffuseField>,
	/// Parallel to `list`.
	pub curves: Vec<Vec<f32>>,
	/// Per site, its field in `list`, or None when it has none.
	pub site_df: Vec<Option<u32>>,
	/// Per site, the field it publishes, trusted or not. Its targets are drawn on it.
	pub site_published: Vec<Option<u32>>,
	pub site_compensation: Vec<Compensation>,
	/// Parallel to `list`: a headphone site publishes it, or it's a built-in for headphones.
	pub for_headphones: Vec<bool>,
	/// Parallel to `list`: the rigs it's for. The stated rigs of the sites that publish it by a
	/// name of its own, and a built-in's own rig. Squig's stock "Diffuse Field" ships with
	/// every site, so keeping it says nothing about the rig.
	pub rigs: Vec<Vec<String>>,
}

impl DiffuseFields {
	/// Each site's Diffuse Field on the grid, or None when it has none.
	pub fn site_curves(&self) -> Vec<Option<Vec<f32>>> {
		self.site_df.iter().map(|field| field.map(|field| self.curves[field as usize].clone())).collect()
	}
}

/// The published fields any site uses, each with its name and credit.
pub fn all(mut published: PublishedFields, sites: &[SiteFacts]) -> DiffuseFields {
	let mut names: Vec<String> = published.fields.iter().map(|field| base_name(field, sites)).collect();
	average_versions(&mut published, &names);
	for (index, field) in published.fields.iter().enumerate() {
		if field.builtin.is_none() {
			if let Some(rig) = own_rig(&published, index, sites) {
				let says_a_rig =
					sites.iter().any(|facts| facts.rig_label != UNKNOWN_RIG && mentions_rig(&names[index], &short_rig(facts.rig_label)));
				if !says_a_rig {
					names[index] = format!("{} ({rig})", names[index]);
				}
			}
		}
	}
	tell_apart(&published, &mut names, sites);
	let site_published = published.site_field.clone();
	let site_compensation = trusted_fields(&mut published, sites);

	let mut result = DiffuseFields {
		list: Vec::new(),
		curves: Vec::new(),
		site_df: vec![None; sites.len()],
		site_published: vec![None; sites.len()],
		site_compensation,
		for_headphones: Vec::new(),
		rigs: Vec::new(),
	};
	let mut kept: Vec<Option<u32>> = vec![None; published.fields.len()];
	for (index, field) in published.fields.into_iter().enumerate() {
		let unused = field.sites.is_empty() && !published.site_field.contains(&Some(index)) && !site_published.contains(&Some(index));
		if unused && field.builtin.is_none() {
			continue;
		}
		let mut rigs: Vec<String> = field
			.sites
			.iter()
			.filter(|(_, name)| !GENERIC_NAMES.contains(&name.to_lowercase().as_str()))
			.filter_map(|(site, _)| sites[*site].only_rig.map(str::to_string))
			.collect();
		rigs.extend(field.builtin_rig.filter(|&rig| rig != Rig::Other).into_iter().flat_map(|rig| {
			sites.iter().filter_map(|facts| facts.only_rig).filter(move |id| Rig::from_scraper_id(id) == rig).map(str::to_string)
		}));
		rigs.sort_unstable();
		rigs.dedup();
		result.rigs.push(rigs);
		result.for_headphones.push(
			field.category == Some(Category::Headphones)
				|| field.sites.iter().any(|(site, _)| sites[*site].category == Category::Headphones),
		);
		kept[index] = Some(result.list.len() as u32);
		let category = field.category.unwrap_or_else(|| most_common(field.sites.iter().map(|(site, _)| sites[*site].category)));
		result.list.push(DiffuseField {
			name: names[index].clone(),
			category,
			credit: if field.sites.is_empty() { String::new() } else { published_credit(&field.sites, sites) },
			curve: 0,
			builtin: field.builtin.map(str::to_string),
			measurements: 0,
		});
		result.curves.push(field.curve);
	}
	for (site, field) in published.site_field.iter().enumerate() {
		result.site_df[site] = field.and_then(|field| kept[field]);
		result.site_published[site] = site_published[site].and_then(|field| kept[field]);
	}
	result
}

/// Drops every field no site takes off and no target is drawn on, and counts the
/// measurements that take off each one that's left. A field measurements use gets their
/// commonest kind, since sites that publish it can measure another. `curves` is parallel to
/// the fields.
pub fn drop_unused(catalog: &mut Catalog, curves: &mut Vec<Vec<f32>>) {
	let mut measurements = vec![0u32; catalog.diffuse_fields.len()];
	let mut categories: Vec<Vec<Category>> = vec![Vec::new(); catalog.diffuse_fields.len()];
	for (&site, &product) in catalog.measurements.site.iter().zip(&catalog.measurements.product) {
		if let Some(df) = catalog.sites[site as usize].df {
			measurements[df as usize] += 1;
			categories[df as usize].push(catalog.products[product as usize].category);
		}
	}
	let mut used: Vec<bool> = measurements.iter().map(|&count| count > 0).collect();
	catalog.targets.iter().filter_map(|target| target.df).for_each(|df| used[df as usize] = true);
	let mut new_index: Vec<Option<u32>> = vec![None; used.len()];
	let mut next = 0;
	for (field, &keep) in used.iter().enumerate() {
		if keep {
			new_index[field] = Some(next);
			next += 1;
		}
	}
	let mut kept_fields = Vec::new();
	let mut kept_curves = Vec::new();
	for (field, (mut entry, curve)) in std::mem::take(&mut catalog.diffuse_fields).into_iter().zip(std::mem::take(curves)).enumerate() {
		if used[field] {
			entry.measurements = measurements[field];
			if !categories[field].is_empty() {
				entry.category = most_common(categories[field].iter().copied());
			}
			kept_fields.push(entry);
			kept_curves.push(curve);
		}
	}
	catalog.diffuse_fields = kept_fields;
	*curves = kept_curves;
	let remap = |df: &mut Option<u32>| *df = df.and_then(|df| new_index[df as usize]);
	catalog.sites.iter_mut().for_each(|site| remap(&mut site.df));
	catalog.targets.iter_mut().for_each(|target| remap(&mut target.df));
	if let Some(guesser) = &mut catalog.df_guesser {
		for output in &mut guesser.outputs {
			if let GuessOutput::Df(df) = output {
				*df = new_index[*df as usize].expect("the guesser only knows DFs that sites take off");
			}
		}
	}
}

/// Drops a credit in parentheses to a site that doesn't publish the file, like JaRaBa's
/// "HMSii.3 DF (RTINGS)", since RTINGS never published it and the name reads as if it had.
fn without_other_sites(name: &str, field: &Published, sites: &[SiteFacts]) -> String {
	let publishers: Vec<String> = field.sites.iter().map(|(site, _)| sites[*site].site.name.to_lowercase()).collect();
	let is_other_site = |credit: &str| {
		let credit = credit.trim().to_lowercase();
		!publishers.contains(&credit) && sites.iter().any(|facts| facts.site.name.to_lowercase() == credit)
	};
	let mut kept = String::new();
	let mut rest = name;
	while let Some(open) = rest.find('(') {
		let Some(close) = rest[open..].find(')').map(|offset| open + offset) else { break };
		if is_other_site(&rest[open + 1..close]) {
			kept.push_str(rest[..open].trim_end());
		} else {
			kept.push_str(&rest[..=close]);
		}
		rest = &rest[close + 1..];
	}
	kept.push_str(rest);
	kept.trim().to_string()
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
		(Some((name, _)), _) => without_other_sites(&name, field, sites),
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

/// The most common category. A tie goes to the first in the enum's order, IEM first, so every
/// pack comes out the same.
pub fn most_common(categories: impl Iterator<Item = Category>) -> Category {
	let mut counts: HashMap<Category, usize> = HashMap::new();
	categories.for_each(|category| *counts.entry(category).or_default() += 1);
	counts
		.into_iter()
		.max_by_key(|&(category, count)| (count, std::cmp::Reverse(category as u8)))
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

	#[test]
	fn a_site_takes_off_the_df_its_config_makes_the_default() {
		let names = ["KEMAR-DF (KB50XX)", "Diffuse Field", "Harman AE OE 2018"];
		assert_eq!(own_diffuse_field(Some("KEMAR-DF (KB50XX)"), &names), Some("KEMAR-DF (KB50XX)"));
		assert_eq!(own_diffuse_field(None, &names), Some("Diffuse Field"));
		assert_eq!(own_diffuse_field(Some("Missing DF"), &names), Some("Diffuse Field"), "a default it doesn't publish says nothing");
		assert_eq!(own_diffuse_field(Some("∆ JM-1 DF"), &["∆ JM-1 DF", "Diffuse Field"]), Some("Diffuse Field"), "a delta isn't a DF");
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
			builtin_rig: None,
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
				default_df: None,
				site,
				folder: "/",
				category: Category::Headphones,
				rig_label,
				only_rig: Some(rig_label),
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
	fn a_credit_to_a_site_that_doesnt_publish_it_is_dropped() {
		let sites = [site("JaRaBa"), site("rtings")];
		let facts: Vec<SiteFacts> = sites
			.iter()
			.map(|site| SiteFacts {
				default_df: None,
				site,
				folder: "/",
				category: Category::Iem,
				rig_label: UNKNOWN_RIG,
				only_rig: None,
				measurements: 10,
			})
			.collect();
		let hms = field(0.0, &[(0, "HMSii.3 DF (RTINGS)")]);
		assert_eq!(base_name(&hms, &facts), "HMSii.3 DF");
		let own = field(0.0, &[(1, "HMSii.3 DF (RTINGS)")]);
		assert_eq!(base_name(&own, &facts), "HMSii.3 DF (RTINGS)", "rtings may credit itself");
		let rig = field(0.0, &[(0, "KEMAR DF (KB50xx)")]);
		assert_eq!(base_name(&rig, &facts), "KEMAR DF (KB50xx)");
	}

	#[test]
	fn a_df_only_counts_on_its_home_rig() {
		let sites = [site("A"), site("B"), site("C"), site("D"), site("E")];
		let rigs = [("iec-60318-4", 10), ("iec-60318-4", 10), ("kemar-kb501x", 187), ("kemar-kb501x", 54), ("kemar-kb501x", 30)];
		let facts: Vec<SiteFacts> = sites
			.iter()
			.zip(rigs)
			.map(|(site, (rig, measurements))| SiteFacts {
				default_df: None,
				site,
				folder: "/",
				category: Category::Headphones,
				rig_label: rig,
				only_rig: Some(rig),
				measurements,
			})
			.collect();
		let stock = field(0.0, &[(0, "Diffuse Field"), (1, "Diffuse Field"), (2, "Diffuse Field")]);
		let kemar = field(1.0, &[(3, "GRAS KEMAR DF")]);
		let published = PublishedFields { fields: vec![stock, kemar], site_field: vec![Some(0), Some(0), Some(0), Some(1), None] };
		let result = all(published, &facts);
		assert_eq!(result.site_df[4], Some(1), "the stock DF's home is the 711, so the KEMAR site with fewer measurements wins");
		assert_eq!(result.site_df[2], Some(1), "a KEMAR site that keeps the stock DF takes its rig's DF instead");
		assert_eq!(result.site_compensation[2], Compensation::Rig);
	}

	#[test]
	fn a_site_that_doesnt_state_its_rig_is_left_for_the_guesser() {
		let sites = [site("A"), site("B")];
		let rigs = [Some("iec-60318-4"), None];
		let facts: Vec<SiteFacts> = sites
			.iter()
			.zip(rigs)
			.map(|(site, only_rig)| SiteFacts {
				default_df: None,
				site,
				folder: "/",
				category: Category::Iem,
				rig_label: only_rig.unwrap_or(UNKNOWN_RIG),
				only_rig,
				measurements: 10,
			})
			.collect();
		let stock = field(0.0, &[(0, "Diffuse Field"), (1, "Diffuse Field")]);
		let result = all(PublishedFields { fields: vec![stock], site_field: vec![Some(0), Some(0)] }, &facts);
		assert_eq!(result.site_df, [Some(0), None]);
		assert_eq!(result.site_compensation, [Compensation::Target, Compensation::None]);
		assert_eq!(result.list.len(), 1, "the DF it publishes stays listed");
	}

	#[test]
	fn a_site_without_a_df_gets_its_rigs_df() {
		let sites = [site("A"), site("B"), site("C"), site("D"), site("E")];
		let rigs = [
			("bk-5128", Category::Headphones, 50),
			("bk-5128", Category::Headphones, 10),
			("bk-5128", Category::Headphones, 5),
			("bk-5128", Category::Iem, 5),
			("hms-ii3", Category::Headphones, 5),
		];
		let facts: Vec<SiteFacts> = sites
			.iter()
			.zip(rigs)
			.map(|(site, (rig, category, measurements))| SiteFacts {
				default_df: None,
				site,
				folder: "/",
				category,
				rig_label: "B&K 5128",
				only_rig: Some(rig),
				measurements,
			})
			.collect();
		let published = PublishedFields {
			fields: vec![field(0.0, &[(0, "5128 DF")]), field(1.0, &[(1, "Other DF")])],
			site_field: vec![Some(0), Some(1), None, None, None],
		};
		let result = all(published, &facts);
		assert_eq!(result.site_df, [Some(0), Some(1), Some(0), Some(0), None], "the DF with the most measurements on that rig");
		assert_eq!(
			result.site_compensation,
			[Compensation::Target, Compensation::Target, Compensation::Rig, Compensation::Rig, Compensation::None]
		);
	}

	#[test]
	fn unused_fields_go_and_the_rest_are_counted() {
		let entry = |name: &str| DiffuseField {
			name: name.into(),
			category: Category::Iem,
			credit: String::new(),
			curve: 0,
			builtin: None,
			measurements: 0,
		};
		let mut used_site = site("A");
		used_site.df = Some(2);
		let target = eq_db::catalog::Target {
			name: "Target".into(),
			kind: eq_db::catalog::TargetKind::Curve,
			category: Category::Iem,
			credit: String::new(),
			url: String::new(),
			first_curve: 0,
			df: Some(1),
			sites: 1,
			dev_only: false,
		};
		let mut catalog = Catalog {
			format: eq_db::catalog::CATALOG_FORMAT,
			rigs: vec![],
			sites: vec![used_site],
			measurers: vec![],
			brands: vec![],
			products: vec![eq_db::catalog::Product {
				brand: 0,
				model: "HD 600".into(),
				variant: String::new(),
				family: 0,
				category: Category::Headphones,
			}],
			measurements: eq_db::catalog::Measurements { site: vec![0, 0], product: vec![0, 0], ..Default::default() },
			targets: vec![target],
			diffuse_fields: vec![entry("Unused"), entry("Target only"), entry("Measured")],
			df_guesser: None,
		};
		let mut curves = vec![vec![0.0], vec![1.0], vec![2.0]];
		drop_unused(&mut catalog, &mut curves);
		let names: Vec<&str> = catalog.diffuse_fields.iter().map(|field| field.name.as_str()).collect();
		assert_eq!(names, ["Target only", "Measured"]);
		assert_eq!(curves, [vec![1.0], vec![2.0]]);
		assert_eq!(catalog.diffuse_fields[1].measurements, 2);
		assert_eq!(catalog.diffuse_fields[1].category, Category::Headphones, "the kind its measurements are");
		assert_eq!((catalog.sites[0].df, catalog.targets[0].df), (Some(1), Some(0)));
	}
}
