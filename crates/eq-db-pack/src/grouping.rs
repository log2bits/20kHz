//! Puts measurements into products, drops peqDB's and AutoEQ's copies of curves other
//! sources already have, orders everything so a product's curves sit together, and builds the catalog.

use std::collections::{BTreeMap, HashMap};
use std::fmt::Write;
use std::path::Path;

use eq_db::catalog::{self, Catalog, Category, Compensation, Measurements, Product, Rig, Site};
use eq_db::similar;
use serde::Deserialize;

use crate::compensation::{self, Measured};
use crate::df_training::{self, Training};
use crate::diffuse_fields::{self, SiteFacts};
use crate::input::{Record, Scrape, SiteInfo, TargetRecord};
use crate::measurement_fields;
use crate::naming::{self, Brands, ParsedName};
use crate::rig_fields::{self, Agreement};
use crate::spread::{self, Spread};
use eq_db::df_guess::GuessOutput;

const PEQDB: &str = "peqdb";
const PEQDB_URL: &str = "https://peqdb.com/studio/";
const AUTOEQ: &str = "autoeq";
/// Sources that re-host other measurers' curves. A copy gives way to a direct source, or to
/// a re-host earlier in this list.
const REHOSTS: &[&str] = &[PEQDB, AUTOEQ];
/// A re-hosted curve this close to another source's curve of the same product is that curve.
const DUPLICATE_RMS_DB: f32 = 0.5;
/// Models of one brand this close in shape with similar names are flagged for review.
const REVIEW_RMS_DB: f32 = 0.6;

/// Model keys that name the same thing, as `brand/model` to `brand/model`. Hand-kept, since
/// names alone can't tell "HD 650/HD 6XX" is the HD 650.
#[derive(Debug, Default, Deserialize)]
pub struct Aliases {
	#[serde(default)]
	models: HashMap<String, String>,
}

impl Aliases {
	pub fn load(path: &Path) -> Result<Aliases, String> {
		let text = std::fs::read_to_string(path).map_err(|error| format!("{}: {error}", path.display()))?;
		serde_json::from_str(&text).map_err(|error| format!("{}: {error}", path.display()))
	}

	fn resolve(&self, key: String) -> String {
		self.models.get(&key).cloned().unwrap_or(key)
	}
}

pub struct Grouped {
	pub catalog: Catalog,
	/// The DF guesser, learned from sites that state their rig. None when too few DFs had
	/// measurements to learn from.
	pub training: Option<Training>,
	/// Sites whose DF the guesser picked.
	pub guessed_sites: usize,
	/// Measurements on sites with more than one rig that took their own rig's DF.
	pub from_own_rig: usize,
	/// Sites that don't state a rig whose curves mostly look compensated or not like
	/// measurements, with which.
	pub flagged_sites: Vec<(usize, GuessOutput)>,
	/// Which DF each headphone rig ended up with, picked by how well rigs agree.
	pub agreement: Option<Agreement>,
	/// Every curve in blob order, left before right.
	pub curves: Vec<Vec<f32>>,
	/// One per product.
	pub shapes: Vec<Option<Vec<f32>>>,
	pub family_count: usize,
	pub dropped_copies: usize,
	family_keys: Vec<String>,
	family_names: Vec<String>,
	family_measurements: Vec<usize>,
	family_shapes: Vec<Option<Vec<f32>>>,
	/// Per catalog site: its folder on the source, what it measures, and its Diffuse Field.
	pub site_folders: Vec<String>,
	pub site_categories: Vec<Category>,
	/// Per site, how it came by its DF.
	pub site_compensation: Vec<Compensation>,
	/// Per site, the DF its targets are drawn on: the one it publishes, or else its own.
	pub site_target_dfs: Vec<Option<u32>>,
	/// Each of the catalog's Diffuse Fields as a curve, in its order.
	pub diffuse_field_curves: Vec<Vec<f32>>,
	/// How much measurements of one product disagree, per category.
	pub spreads: Vec<Spread>,
}

/// One kept measurement, before it gets its place in the catalog.
struct Entry {
	record: usize,
	name: ParsedName,
	family_key: String,
	product_key: String,
	site_key: (String, String),
	category: Category,
	average: Vec<f32>,
}

pub fn group(
	records: &[Record],
	curves: &[[Option<Vec<f32>>; 3]],
	sites: &[SiteInfo],
	targets: &[TargetRecord],
	scrape: &Scrape,
	aliases: &Aliases,
) -> Grouped {
	let site_info: HashMap<(&str, &str), &SiteInfo> =
		sites.iter().map(|site| ((site.source.as_str(), site.folder.as_str()), site)).collect();
	let brands =
		Brands::new(records.iter().filter(|record| is_direct(record) && !record.brand.is_empty()).map(|record| record.brand.as_str()));
	let mut names: Vec<ParsedName> = records
		.iter()
		.map(|record| {
			let (name, extra) = source_name(record);
			naming::parse(&name, &extra, &brands)
		})
		.collect();
	naming::resolve_collaborations(&mut names);
	let site_keys: Vec<String> = records.iter().map(|record| format!("{}|{}", record.source, record.folder)).collect();
	naming::resolve_sample_suffixes(&mut names, &site_keys.iter().map(String::as_str).collect::<Vec<_>>());

	let mut entries: Vec<Entry> = names
		.into_iter()
		.enumerate()
		.filter_map(|(index, name)| {
			if name.is_too_short() {
				return None;
			}
			let average = average_of(&curves[index])?;
			let record = &records[index];
			let family_key = aliases.resolve(format!("{}/{}", name.brand_key(), name.model_key()));
			let product_key = format!("{family_key}|{}", name.variant_key());
			let info = site_info.get(&(record.source.as_str(), record.folder.as_str())).copied();
			Some(Entry {
				record: index,
				family_key,
				product_key,
				site_key: (record.source.clone(), record.folder.clone()),
				category: category_of(record, info),
				name,
				average,
			})
		})
		.collect();

	let before = entries.len();
	drop_rehost_copies(&mut entries, records);
	let dropped_copies = before - entries.len();

	let brand_names =
		best_spellings(entries.iter().map(|entry| (entry.name.brand_key(), entry.name.brand.clone(), &records[entry.record])));
	let model_names =
		best_spellings(entries.iter().map(|entry| (entry.family_key.clone(), entry.name.model.clone(), &records[entry.record])));
	let variant_names =
		best_spellings(entries.iter().map(|entry| (entry.product_key.clone(), entry.name.variant.clone(), &records[entry.record])));
	let brand_of = |entry: &Entry| brand_names[&entry.name.brand_key()].clone();
	entries.sort_by_cached_key(|entry| {
		(
			brand_of(entry).to_lowercase(),
			model_names[&entry.family_key].to_lowercase(),
			entry.family_key.clone(),
			variant_names[&entry.product_key].to_lowercase(),
			entry.product_key.clone(),
			records[entry.record].measurer.to_lowercase(),
			entry.name.sample.clone(),
		)
	});

	let mut ids = Ids::default();
	let mut products: Vec<Product> = Vec::new();
	let mut family_keys: Vec<String> = Vec::new();
	let mut measurements = Measurements::default();
	let mut catalog_sites: Vec<Site> = Vec::new();
	let mut site_folders: Vec<String> = Vec::new();
	let mut rigs: Vec<Rig> = Vec::new();
	let mut measurers: Vec<String> = Vec::new();
	let mut brand_list: Vec<String> = Vec::new();
	let mut blob_curves: Vec<Vec<f32>> = Vec::new();
	let mut product_categories: Vec<Vec<Category>> = Vec::new();

	for entry in &entries {
		let record = &records[entry.record];
		let brand = ids.brand.id(entry.name.brand_key(), || brand_list.push(brand_of(entry)));
		let family = ids.family.id(entry.family_key.clone(), || family_keys.push(entry.family_key.clone()));
		let product = ids.product.id(entry.product_key.clone(), || {
			products.push(Product {
				brand: brand as u32,
				model: model_names[&entry.family_key].clone(),
				variant: variant_names[&entry.product_key].clone(),
				family: family as u32,
				category: entry.category,
			});
			product_categories.push(Vec::new());
		});
		product_categories[product].push(entry.category);
		let site = ids.site.id(format!("{}|{}", entry.site_key.0, entry.site_key.1), || {
			catalog_sites.push(site_entry(record, sites));
			site_folders.push(record.folder.clone());
		});
		let rig = ids.rig.id(record.rig.clone(), || rigs.push(Rig { id: record.rig.clone(), label: record.rig_label.clone() }));
		let measurer = ids.measurer.id(record.measurer.clone(), || measurers.push(record.measurer.clone()));

		let mut channels = 0;
		for (curve, bit) in curves[entry.record].iter().zip([catalog::LEFT, catalog::RIGHT, catalog::AVERAGE]) {
			if let Some(curve) = curve {
				channels |= bit;
				blob_curves.push(curve.clone());
			}
		}
		measurements.product.push(product as u32);
		measurements.site.push(site as u16);
		measurements.measurer.push(measurer as u16);
		measurements.rig.push(rig as u8);
		measurements.channels.push(channels);
		measurements.sample.push(entry.name.sample.clone());
		measurements.label.push(record.model.clone());
		measurements.url.push(record.url.clone());
	}
	for (product, categories) in products.iter_mut().zip(&product_categories) {
		product.category = diffuse_fields::most_common(categories.iter().copied());
	}

	let site_categories: Vec<Category> = catalog_sites
		.iter()
		.zip(&site_folders)
		.map(|(site, folder)| site_category(&site.source, site_info.get(&(site.source.as_str(), folder.as_str())).copied()))
		.collect();
	let site_rig_labels = most_common_rig_labels(catalog_sites.len(), &measurements, &rigs);
	let site_only_rigs = only_rigs(catalog_sites.len(), &measurements, &rigs);
	let measured: Vec<Measured> = entries
		.iter()
		.enumerate()
		.map(|(index, entry)| Measured {
			site: measurements.site[index] as usize,
			category: products[measurements.product[index] as usize].category,
			curve: &entry.average,
		})
		.collect();
	let mut site_measurements = vec![0; catalog_sites.len()];
	measurements.site.iter().for_each(|&site| site_measurements[site as usize] += 1);
	let site_facts: Vec<SiteFacts> = catalog_sites
		.iter()
		.enumerate()
		.map(|(index, site)| SiteFacts {
			site,
			folder: &site_folders[index],
			category: site_categories[index],
			rig_label: &site_rig_labels[index],
			only_rig: site_only_rigs[index],
			measurements: site_measurements[index],
			default_df: site_info.get(&(site.source.as_str(), site_folders[index].as_str())).and_then(|info| info.df_name.as_deref()),
		})
		.collect();
	let published = diffuse_fields::published(&site_facts, targets, scrape);
	let mut fields = diffuse_fields::all(published, &site_facts);
	let agreement = rig_fields::agree(&measured, &measurements.product, &site_facts, &mut fields);
	let measurement_rigs: Vec<Option<&str>> =
		measurements.rig.iter().map(|&rig| Some(rigs[rig as usize].id.as_str()).filter(|&id| id != UNKNOWN_RIG_ID)).collect();
	let mut settled = measurement_fields::settle(&measured, &measurement_rigs, &site_facts, &fields);
	let training = df_training::train(&measured, &settled.df, &fields.curves);
	let mut guessed_sites = 0;
	let mut flagged_sites = Vec::new();
	let mut guess_sureness = vec![0u8; measured.len()];
	if let Some(training) = &training {
		let site_guesses = df_training::guess_sites(&training.guesser, &measured, &settled.df, catalog_sites.len());
		for (site, guess) in site_guesses.df.iter().enumerate() {
			if let (None, Some(guess)) = (fields.site_df[site], guess) {
				fields.site_df[site] = Some(*guess);
				fields.site_compensation[site] = Compensation::Guessed;
			}
		}
		guessed_sites = site_guesses.df.iter().flatten().count();
		flagged_sites = site_guesses.flagged;
		let curve_guesses = df_training::guess_measurements(&training.guesser, &measured, &settled.df);
		for (index, guess) in curve_guesses.into_iter().enumerate() {
			if let Some((df, sureness)) = guess {
				settled.df[index] = Some(df);
				settled.compensation[index] = Compensation::Guessed;
				guess_sureness[index] = ((sureness * PERCENT).round() as u8).min(MAX_SHOWN_SURENESS);
			}
		}
	}
	let measurement_dfs: Vec<Option<&[f32]>> =
		settled.df.iter().map(|field| field.map(|field| fields.curves[field as usize].as_slice())).collect();
	let site_target_dfs: Vec<Option<u32>> =
		fields.site_published.iter().zip(&fields.site_df).map(|(published, own)| published.or(*own)).collect();
	let compensated = compensation::compensate(&measured, &measurement_dfs);
	let spreads = spread::spreads(&measured, &measurements.product, &measurement_dfs);
	let from_own_rig = settled.from_own_rig;
	measurements.df = settled.df;
	measurements.compensation = settled.compensation;
	measurements.guess_sureness = guess_sureness;
	let shapes = mean_shapes(products.len(), &measurements.product, &compensated);
	let family_shapes = mean_shapes(family_keys.len(), &products_to_families(&products, &measurements.product), &compensated);
	let mut family_measurements = vec![0; family_keys.len()];
	measurements.product.iter().for_each(|&product| family_measurements[products[product as usize].family as usize] += 1);
	let family_names: Vec<String> = family_keys.iter().map(|key| model_names[key].clone()).collect();

	let catalog = Catalog {
		format: catalog::CATALOG_FORMAT,
		rigs,
		sites: catalog_sites,
		measurers,
		brands: brand_list,
		products,
		measurements,
		targets: Vec::new(),
		diffuse_fields: fields.list,
		df_guesser: None,
	};
	Grouped {
		catalog,
		curves: blob_curves,
		shapes,
		family_count: family_keys.len(),
		dropped_copies,
		family_keys,
		family_names,
		family_measurements,
		family_shapes,
		site_folders,
		site_categories,
		site_target_dfs,
		diffuse_field_curves: fields.curves,
		spreads,
		training,
		guessed_sites,
		from_own_rig,
		flagged_sites,
		site_compensation: fields.site_compensation,
		agreement,
	}
}

/// What a site measures, for its targets. Sites name it, except headphonedatabase.com.
fn site_category(source: &str, info: Option<&SiteInfo>) -> Category {
	match info.and_then(|site| site.category.as_deref()) {
		Some("Headphones") => Category::Headphones,
		Some("Earbuds") => Category::Earbuds,
		Some(_) => Category::Iem,
		None if source == "headphonedatabase" => Category::Headphones,
		None => Category::Iem,
	}
}

/// Small ids handed out in order of first use.
#[derive(Default)]
struct Ids {
	brand: IdMap,
	family: IdMap,
	product: IdMap,
	site: IdMap,
	rig: IdMap,
	measurer: IdMap,
}

#[derive(Default)]
struct IdMap(HashMap<String, usize>);

impl IdMap {
	/// The id for `key`, calling `on_new` the first time it shows up.
	fn id(&mut self, key: String, on_new: impl FnOnce()) -> usize {
		let next = self.0.len();
		*self.0.entry(key).or_insert_with(|| {
			on_new();
			next
		})
	}
}

/// peqDB keeps model and variant apart in its share link, `phones=measurer|model|variant`.
fn source_name(record: &Record) -> (String, String) {
	if record.source == PEQDB {
		if let Some(phones) = query_value(&record.url, "phones") {
			let parts: Vec<&str> = phones.split('|').collect();
			if parts.len() == 3 {
				return (parts[1].to_string(), parts[2].to_string());
			}
		}
	}
	(record.model.clone(), String::new())
}

fn query_value(url: &str, key: &str) -> Option<String> {
	let query = url.split_once('?')?.1;
	let raw = query.split('&').find_map(|pair| pair.strip_prefix(&format!("{key}=")))?;
	percent_decode(&raw.replace('+', " "))
}

fn percent_decode(text: &str) -> Option<String> {
	let bytes = text.as_bytes();
	let mut out = Vec::with_capacity(bytes.len());
	let mut index = 0;
	while index < bytes.len() {
		if bytes[index] == b'%' && index + 2 < bytes.len() {
			out.push(u8::from_str_radix(std::str::from_utf8(&bytes[index + 1..index + 3]).ok()?, 16).ok()?);
			index += 3;
		} else {
			out.push(bytes[index]);
			index += 1;
		}
	}
	String::from_utf8(out).ok()
}

fn average_of(channels: &[Option<Vec<f32>>; 3]) -> Option<Vec<f32>> {
	match channels {
		[_, _, Some(average)] => Some(average.clone()),
		[Some(left), Some(right), None] => Some(left.iter().zip(right).map(|(a, b)| (a + b) / 2.0).collect()),
		[Some(only), None, None] | [None, Some(only), None] => Some(only.clone()),
		[None, None, None] => None,
	}
}

fn category_of(record: &Record, site: Option<&SiteInfo>) -> Category {
	match (site.and_then(|site| site.category.as_deref()), record.category.as_deref()) {
		(Some("Headphones"), _) | (_, Some("OE")) => Category::Headphones,
		(Some("Earbuds"), _) => Category::Earbuds,
		(Some(_), _) | (_, Some("IE")) => Category::Iem,
		_ if record.source == "headphonedatabase" => Category::Headphones,
		_ => Category::Iem,
	}
}

fn site_entry(record: &Record, sites: &[SiteInfo]) -> Site {
	let info = sites.iter().find(|site| site.source == record.source && site.folder == record.folder);
	let url = if record.source == PEQDB {
		PEQDB_URL.to_string()
	} else {
		match info.and_then(|site| site.base.clone()) {
			Some(base) => format!("{}{}", base.trim_end_matches('/'), record.folder),
			None => origin_of(&record.url),
		}
	};
	Site { source: record.source.clone(), name: record.measurer.clone(), url }
}

fn origin_of(url: &str) -> String {
	let after_scheme = url.find("://").map_or(0, |at| at + 3);
	let end = url[after_scheme..].find('/').map_or(url.len(), |at| after_scheme + at);
	format!("{}/", &url[..end])
}

/// 0 for a source that measures itself, then each re-host in `REHOSTS` order.
fn rehost_rank(record: &Record) -> usize {
	REHOSTS.iter().position(|source| *source == record.source).map_or(0, |position| position + 1)
}

fn is_direct(record: &Record) -> bool {
	rehost_rank(record) == 0
}

/// Drops a re-hosted measurement when a source ranked before it has the same product with a
/// curve this close. peqDB and AutoEQ re-host many measurers who also run their own site.
fn drop_rehost_copies(entries: &mut Vec<Entry>, records: &[Record]) {
	let shapes: Vec<Vec<f32>> = entries.iter().map(|entry| similar::shape_of(&entry.average)).collect();
	let ranks: Vec<usize> = entries.iter().map(|entry| rehost_rank(&records[entry.record])).collect();
	let mut by_product: HashMap<&str, Vec<usize>> = HashMap::new();
	for (index, entry) in entries.iter().enumerate() {
		by_product.entry(entry.product_key.as_str()).or_default().push(index);
	}
	let keep: Vec<bool> = entries
		.iter()
		.enumerate()
		.map(|(index, entry)| {
			ranks[index] == 0
				|| !by_product[entry.product_key.as_str()]
					.iter()
					.any(|&other| ranks[other] < ranks[index] && rms_difference(&shapes[index], &shapes[other]) < DUPLICATE_RMS_DB)
		})
		.collect();
	let mut flags = keep.into_iter();
	entries.retain(|_| flags.next().unwrap());
}

fn rms_difference(a: &[f32], b: &[f32]) -> f32 {
	(a.iter().zip(b).map(|(a, b)| (a - b).powi(2)).sum::<f32>() / a.len() as f32).sqrt()
}

/// The spelling to show for each key: the most common one outside peqDB, which writes
/// names in capitals.
fn best_spellings<'a>(spellings: impl Iterator<Item = (String, String, &'a Record)>) -> HashMap<String, String> {
	let mut counts: HashMap<String, BTreeMap<String, (usize, usize)>> = HashMap::new();
	for (key, spelling, record) in spellings {
		let (direct, total) = counts.entry(key).or_default().entry(spelling).or_default();
		*direct += usize::from(is_direct(record));
		*total += 1;
	}
	counts
		.into_iter()
		.map(|(key, options)| {
			let best = options
				.iter()
				.max_by_key(|(spelling, counts)| (**counts, std::cmp::Reverse(spelling.len())))
				.map(|(spelling, _)| spelling.clone())
				.unwrap_or_default();
			(key, best)
		})
		.collect()
}

const PERCENT: f32 = 100.0;
/// A guess is never shown as 100% sure, since even its surest guesses miss sometimes.
const MAX_SHOWN_SURENESS: u8 = 99;

/// The rig id the scraper gives a measurement whose rig the site doesn't say.
const UNKNOWN_RIG_ID: &str = "unknown";

/// Per site, the rig id when every one of its measurements is on that one known rig.
fn only_rigs<'a>(site_count: usize, measurements: &Measurements, rigs: &'a [Rig]) -> Vec<Option<&'a str>> {
	let mut site_rig: Vec<Option<Option<u8>>> = vec![None; site_count];
	for (&site, &rig) in measurements.site.iter().zip(&measurements.rig) {
		let seen = &mut site_rig[site as usize];
		*seen = match *seen {
			None => Some(Some(rig)),
			Some(Some(only)) if only == rig => Some(Some(rig)),
			_ => Some(None),
		};
	}
	site_rig.into_iter().map(|rig| rig.flatten().map(|rig| rigs[rig as usize].id.as_str()).filter(|&rig| rig != UNKNOWN_RIG_ID)).collect()
}

/// Per site, the rig label most of its measurements carry.
fn most_common_rig_labels(site_count: usize, measurements: &Measurements, rigs: &[Rig]) -> Vec<String> {
	let mut counts: Vec<HashMap<u8, usize>> = vec![HashMap::new(); site_count];
	for (&site, &rig) in measurements.site.iter().zip(&measurements.rig) {
		*counts[site as usize].entry(rig).or_default() += 1;
	}
	counts
		.into_iter()
		.map(|by_rig| {
			by_rig
				.into_iter()
				.max_by_key(|(rig, count)| (*count, *rig))
				.map_or_else(String::new, |(rig, _)| rigs[rig as usize].label.clone())
		})
		.collect()
}

/// Each group's shape: the average of its members' shapes, when any have one.
fn mean_shapes(group_count: usize, group_of: &[u32], shapes: &[Option<Vec<f32>>]) -> Vec<Option<Vec<f32>>> {
	let mut sums: Vec<Option<(Vec<f32>, usize)>> = vec![None; group_count];
	for (&group, shape) in group_of.iter().zip(shapes) {
		let Some(shape) = shape else { continue };
		let (sum, count) = sums[group as usize].get_or_insert_with(|| (vec![0.0; shape.len()], 0));
		sum.iter_mut().zip(shape).for_each(|(total, value)| *total += value);
		*count += 1;
	}
	sums.into_iter().map(|entry| entry.map(|(sum, count)| sum.into_iter().map(|total| total / count as f32).collect())).collect()
}

fn products_to_families(products: &[Product], measurement_products: &[u32]) -> Vec<u32> {
	measurement_products.iter().map(|&product| products[product as usize].family).collect()
}

/// Models of one brand whose names nearly match and whose shapes nearly match. Candidates
/// for `aliases.json`, for a person to check.
pub fn review(grouped: &Grouped) -> String {
	let mut by_brand: HashMap<&str, Vec<usize>> = HashMap::new();
	for (family, key) in grouped.family_keys.iter().enumerate() {
		by_brand.entry(key.split('/').next().unwrap_or("")).or_default().push(family);
	}
	let mut pairs: Vec<(f32, usize, usize)> = Vec::new();
	for families in by_brand.values() {
		for (position, &first) in families.iter().enumerate() {
			for &second in &families[position + 1..] {
				let (Some(a), Some(b)) = (&grouped.family_shapes[first], &grouped.family_shapes[second]) else { continue };
				let model_a = grouped.family_keys[first].split('/').nth(1).unwrap_or("");
				let model_b = grouped.family_keys[second].split('/').nth(1).unwrap_or("");
				if !names_nearly_match(model_a, model_b) {
					continue;
				}
				let distance = rms_difference(a, b);
				if distance < REVIEW_RMS_DB {
					pairs.push((distance, first, second));
				}
			}
		}
	}
	pairs.sort_by(|a, b| a.0.total_cmp(&b.0));
	let mut out = String::from(
		"# Models that may be the same. Add a line to aliases.json to merge them.\n# rms dB | key (measurements) | key (measurements)\n",
	);
	for (distance, first, second) in pairs {
		let _ = writeln!(
			out,
			"{distance:.2} | {} \"{}\" ({}) | {} \"{}\" ({})",
			grouped.family_keys[first],
			grouped.family_names[first],
			grouped.family_measurements[first],
			grouped.family_keys[second],
			grouped.family_names[second],
			grouped.family_measurements[second]
		);
	}
	out
}

/// One key inside the other, or one letter apart. A difference of only digits, as in
/// "hype2" and "hype4" or "aria" and "aria2", is a different model.
fn names_nearly_match(a: &str, b: &str) -> bool {
	if a.len() < 3 || b.len() < 3 {
		return false;
	}
	let (short, long) = if a.len() <= b.len() { (a, b) } else { (b, a) };
	let difference = if long.contains(short) { long.replacen(short, "", 1) } else { one_edit_difference(short, long).unwrap_or_default() };
	!difference.is_empty() && !difference.chars().all(|character| character.is_ascii_digit())
}

/// The letters that differ when `short` and `long` are one letter swapped or added apart.
fn one_edit_difference(short: &str, long: &str) -> Option<String> {
	let (short, long): (Vec<char>, Vec<char>) = (short.chars().collect(), long.chars().collect());
	if long.len() - short.len() > 1 {
		return None;
	}
	let prefix = short.iter().zip(long.iter()).take_while(|(x, y)| x == y).count();
	let short_skip = usize::from(short.len() == long.len());
	let rest_matches = short.get(prefix + short_skip..).unwrap_or(&[]) == long.get(prefix + 1..).unwrap_or(&[]);
	rest_matches.then(|| {
		short.get(prefix..prefix + short_skip).into_iter().flatten().chain(long.get(prefix..prefix + 1).into_iter().flatten()).collect()
	})
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn peqdb_share_links_split_model_and_variant() {
		let url = "https://peqdb.com/studio/?phones=PEQdB%7CAKG+EO-IG955%7C%28Spinfit+W1+-+v2%29";
		assert_eq!(query_value(url, "phones").unwrap(), "PEQdB|AKG EO-IG955|(Spinfit W1 - v2)");
	}

	#[test]
	fn near_names() {
		assert!(names_nearly_match("blessing2", "blessing2dusk"));
		assert!(names_nearly_match("hd650", "hd650hd6xx"));
		assert!(names_nearly_match("zerored", "zeroreb"));
		assert!(!names_nearly_match("hd650", "hd660"));
		assert!(!names_nearly_match("aria", "aria2"));
		assert!(!names_nearly_match("hd650", "hd800"));
		assert!(!names_nearly_match("s8", "s8pro"));
	}

	#[test]
	fn origins() {
		assert_eq!(origin_of("https://headphonedatabase.com/measurements?ids=1"), "https://headphonedatabase.com/");
	}
}
