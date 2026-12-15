//! Which product each curve is. Parses names, lines up brand and model spellings, drops
//! re-hosted copies of curves their measurer's own site has, and orders everything so a
//! product's curves sit together, giving each brand, product, site, rig and measurer an id.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;

use eq_db::catalog::{self, Category, Measurements, Product, Rig, Site, SECONDS_PER_DAY};
use eq_db::similar;
use serde::Deserialize;

use crate::brand_names;
use crate::curve_math::rms_difference;
use crate::input::{Record, SiteInfo};
use crate::kinds;
use crate::model_variants;
use crate::naming::{self, Brands, ParsedName};
use crate::switch_settings;

const PEQDB: &str = "peqdb";
const PEQDB_URL: &str = "https://peqdb.com/studio/";
const AUTOEQ: &str = "autoeq";
/// Sources that re-host other measurers' curves. A copy gives way to a direct source, or to
/// a re-host earlier in this list.
const REHOSTS: &[&str] = &[PEQDB, AUTOEQ];
/// A re-hosted curve this close to its measurer's curve of the same product on another source
/// is that curve, maybe before a small revision.
const DUPLICATE_RMS_DB: f32 = 0.5;
/// A re-hosted curve under another measurer's name has to be this close to count as a copy,
/// as when a site reposts someone else's file. Two people's measurements of one product often
/// sit within 0.5 dB of each other, so that bar dropped real ones, like oratory1990's next to
/// Hangout.Audio's. The same measurer's copies sit at 0.07 dB on the median.
const REPOSTED_RMS_DB: f32 = 0.1;
/// The rig id the scraper gives a curve when its site doesn't say.
const UNKNOWN_RIG: &str = "unknown";

/// Model keys that name the same thing, as `brand/model` to `brand/model`. Hand-kept, since
/// names alone can't tell "HD 650/HD 6XX" is the HD 650. Brands map a brand's key to how
/// the brand it's another name for is written, for typos like "Letshouer" and renames like
/// Shuoer to Letshuoer. Measurers map one person's other names to one key, like peqDB's
/// "Paul Wasabii" to "paulwasabi", so their re-hosted copies are known as theirs. Mislabeled
/// lists copies of a file a site posted under a product it isn't, found by their curve
/// matching another product's measurements, like Aftersound's Nekocake file also posted as the
/// Pudding. Those are dropped, since the same file is kept under its right name.
#[derive(Debug, Default, Deserialize)]
pub struct Aliases {
	#[serde(default)]
	models: HashMap<String, String>,
	#[serde(default)]
	brands: HashMap<String, String>,
	#[serde(default)]
	measurers: HashMap<String, String>,
	#[serde(default)]
	mislabeled: Vec<Mislabeled>,
}

/// One curve under the wrong product: its record's url and model as the scrape has them. The
/// file also says what it is, for whoever reads the list.
#[derive(Debug, Deserialize)]
struct Mislabeled {
	url: String,
	model: String,
}

impl Aliases {
	pub fn load(path: &Path) -> Result<Aliases, String> {
		let text = std::fs::read_to_string(path).map_err(|error| format!("{}: {error}", path.display()))?;
		serde_json::from_str(&text).map_err(|error| format!("{}: {error}", path.display()))
	}

	fn resolve(&self, key: String) -> String {
		self.models.get(&key).cloned().unwrap_or(key)
	}

	/// One key per person: the name without a note in brackets, like "(Headphones)", and with
	/// another name of theirs swapped for their main one.
	pub fn person(&self, measurer: &str) -> String {
		let key = measurer_key(measurer.split('(').next().unwrap_or(measurer));
		self.measurers.get(&key).cloned().unwrap_or(key)
	}

	fn resolve_brand(&self, name: &mut ParsedName) {
		if let Some(brand) = self.brands.get(&name.brand_key()) {
			name.brand = brand.clone();
		}
	}
}

/// One kept measurement, before it gets its place in the catalog.
struct Entry {
	record: usize,
	name: ParsedName,
	family_key: String,
	product_key: String,
	site_key: (String, String),
	/// None when neither the site nor the record says.
	kind: Option<Category>,
	average: Vec<f32>,
}

/// The catalog's skeleton: every kept curve with its product, site, rig and measurer.
pub struct Identified {
	/// How brand and model spellings were lined up.
	pub name_changes: brand_names::Changes,
	pub dropped_copies: usize,
	/// Of those, re-hosted copies that gave way to the measurer's own site on the same rig.
	pub superseded_copies: BTreeMap<String, usize>,
	/// Of those, curves one site posted that another site has too, by the site that gave way.
	pub reposted_copies: BTreeMap<String, usize>,
	pub brands: Vec<String>,
	/// Every product starts out an in-ear, until the kinds are settled.
	pub products: Vec<Product>,
	pub family_keys: Vec<String>,
	pub family_names: Vec<String>,
	pub sites: Vec<Site>,
	pub site_folders: Vec<String>,
	/// Per site, whether it names one rig for every curve it has.
	pub rig_named_site_wide: Vec<bool>,
	/// Per site, the kind of headphone it says it holds, when it says.
	pub site_stated_kinds: Vec<Option<Category>>,
	pub rigs: Vec<Rig>,
	pub measurers: Vec<String>,
	/// Everything but the DFs, which come later.
	pub measurements: Measurements,
	/// Every curve in blob order, left before right.
	pub curves: Vec<Vec<f32>>,
	/// Per measurement, its channels averaged, and the record it came from.
	pub averages: Vec<Vec<f32>>,
	pub records: Vec<usize>,
	/// Per measurement, what its site or record says its kind is.
	pub kind_labels: Vec<kinds::Label>,
}

pub fn identify(records: &[Record], curves: &[[Option<Vec<f32>>; 3]], sites: &[SiteInfo], aliases: &Aliases) -> Identified {
	let site_info: HashMap<(&str, &str), &SiteInfo> =
		sites.iter().map(|site| ((site.source.as_str(), site.folder.as_str()), site)).collect();
	let brands =
		Brands::new(records.iter().filter(|record| is_direct(record) && !record.brand.is_empty()).map(|record| record.brand.as_str()));
	let mut names: Vec<ParsedName> = records
		.iter()
		.map(|record| {
			let (name, extra) = source_name(record);
			let mut parsed = naming::parse(&name, &extra, &brands);
			aliases.resolve_brand(&mut parsed);
			parsed
		})
		.collect();
	naming::resolve_collaborations(&mut names);
	let name_changes = brand_names::resolve(&mut names);
	let site_keys: Vec<String> = records.iter().map(|record| format!("{}|{}", record.source, record.folder)).collect();
	naming::resolve_bracketed_words(&mut names);
	switch_settings::resolve(&mut names);
	model_variants::resolve(&mut names);
	naming::resolve_sample_suffixes(&mut names, &site_keys.iter().map(String::as_str).collect::<Vec<_>>());

	let mislabeled: HashSet<(&str, &str)> = aliases.mislabeled.iter().map(|entry| (entry.url.as_str(), entry.model.as_str())).collect();
	let is_mislabeled = |record: &Record| mislabeled.contains(&(record.url.as_str(), record.model.as_str()));
	let mislabeled_found = records.iter().filter(|record| is_mislabeled(record)).count();
	summary!("{mislabeled_found} of {} curves listed as mislabeled in aliases.json found and dropped", mislabeled.len());
	let mut entries: Vec<Entry> = names
		.into_iter()
		.enumerate()
		.filter_map(|(index, name)| {
			if name.is_too_short() || is_mislabeled(&records[index]) {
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
				kind: name.kind_tag.or_else(|| kind_of(record, info)),
				name,
				average,
			})
		})
		.collect();

	let before = entries.len();
	let superseded_copies = drop_rehost_copies(&mut entries, records, aliases);
	let reposted_copies = drop_reposted_copies(&mut entries, records);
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
	let mut rig_named_site_wide: Vec<bool> = Vec::new();
	let mut rigs: Vec<Rig> = Vec::new();
	let mut measurers: Vec<String> = Vec::new();
	let mut brand_list: Vec<String> = Vec::new();
	let mut blob_curves: Vec<Vec<f32>> = Vec::new();
	let mut kind_labels: Vec<kinds::Label> = Vec::new();

	for entry in &entries {
		let record = &records[entry.record];
		let brand = ids.brand.id(entry.name.brand_key(), || brand_list.push(brand_of(entry)));
		let family = ids.family.id(entry.family_key.clone(), || family_keys.push(entry.family_key.clone()));
		let product = ids.product.id(entry.product_key.clone(), || {
			products.push(Product {
				brand: brand as u32,
				model: model_names[&entry.family_key].clone(),
				variant: variant_names[&entry.product_key].clone(),
				variant_kind: None,
				variant_of: None,
				family: family as u32,
				category: Category::Iem,
				spread: None,
			});
		});
		let site = ids.site.id(format!("{}|{}", entry.site_key.0, entry.site_key.1), || {
			catalog_sites.push(site_entry(record, sites));
			site_folders.push(record.folder.clone());
			rig_named_site_wide
				.push(site_info.get(&(record.source.as_str(), record.folder.as_str())).is_some_and(|info| info.rig_named_site_wide()));
		});
		kind_labels.push(kinds::Label { model: family, site, kind: entry.kind });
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
		measurements.site.push(u16::try_from(site).expect("over 65,536 sites"));
		measurements.measurer.push(u16::try_from(measurer).expect("over 65,536 measurers"));
		measurements.rig.push(u8::try_from(rig).expect("over 256 rigs"));
		measurements.channels.push(channels);
		measurements.sample.push(entry.name.sample.clone());
		measurements.label.push(record.model.clone());
		measurements.url.push(record.url.clone());
		measurements.added.push(record.fetched.map_or(0, |seconds| (seconds / SECONDS_PER_DAY) as u32));
	}
	let family_names: Vec<String> = family_keys.iter().map(|key| model_names[key].clone()).collect();
	let site_stated_kinds: Vec<Option<Category>> = catalog_sites
		.iter()
		.zip(&site_folders)
		.map(|(site, folder)| site_kind(&site.source, folder, site_info.get(&(site.source.as_str(), folder.as_str())).copied()))
		.collect();
	Identified {
		name_changes,
		dropped_copies,
		superseded_copies,
		reposted_copies,
		brands: brand_list,
		products,
		family_keys,
		family_names,
		sites: catalog_sites,
		site_folders,
		rig_named_site_wide,
		site_stated_kinds,
		rigs,
		measurers,
		measurements,
		curves: blob_curves,
		records: entries.iter().map(|entry| entry.record).collect(),
		averages: entries.into_iter().map(|entry| entry.average).collect(),
		kind_labels,
	}
}

/// What a site measures, for its targets. Sites name it, except headphonedatabase.com.
/// Words in a folder's path that name a kind of headphone.
const HEADPHONE_FOLDER_WORDS: [&str; 3] = ["headphone", "over-ear", "on-ear"];
const IEM_FOLDER_WORDS: [&str; 4] = ["iem", "in-ear", "earphone", "earbud"];

/// The kind of headphone a site's folder holds. Some sites give a rig there instead, like
/// squig.link's "5128" databases, and then the folder's path decides when it names a kind.
/// None when nothing says.
fn site_kind(source: &str, folder: &str, info: Option<&SiteInfo>) -> Option<Category> {
	match info.and_then(|site| site.category.as_deref()) {
		Some("Headphones") => Some(Category::Headphones),
		Some("IEMs" | "Earbuds") => Some(Category::Iem),
		_ if source == "headphonedatabase" => Some(Category::Headphones),
		_ => kind_in_path(folder),
	}
}

fn kind_in_path(folder: &str) -> Option<Category> {
	let folder = folder.to_lowercase();
	if HEADPHONE_FOLDER_WORDS.iter().any(|word| folder.contains(word)) {
		Some(Category::Headphones)
	} else if IEM_FOLDER_WORDS.iter().any(|word| folder.contains(word)) {
		Some(Category::Iem)
	} else {
		None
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

/// What the site says a record is, or else what the record says, or else a kind its measurer's
/// name ends with, like "Earphones Archive (IEMs)". None when nothing says, so the product's
/// other measurements decide.
fn kind_of(record: &Record, site: Option<&SiteInfo>) -> Option<Category> {
	site_kind(&record.source, &record.folder, site)
		.or(match record.category.as_deref() {
			Some("OE") => Some(Category::Headphones),
			Some("IE") => Some(Category::Iem),
			_ => None,
		})
		.or_else(|| kind_in_name(&record.measurer))
}

/// Only the words in a name's closing brackets, so a site called something like Headphones.com
/// doesn't file all its IEMs as headphones.
fn kind_in_name(name: &str) -> Option<Category> {
	let inside = name.trim().strip_suffix(')')?.rsplit_once('(')?.1;
	kind_in_path(inside)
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
/// curve this close, or when the same measurer has the product on their own site on the same
/// rig. peqDB and AutoEQ re-host many measurers who also run their own site, and a copy taken
/// before the measurer revised a result no longer matches it. Returns how many of the second
/// kind went, by measurer.
fn drop_rehost_copies(entries: &mut Vec<Entry>, records: &[Record], aliases: &Aliases) -> BTreeMap<String, usize> {
	let shapes: Vec<Vec<f32>> = entries.iter().map(|entry| similar::shape_of(&entry.average)).collect();
	let ranks: Vec<usize> = entries.iter().map(|entry| rehost_rank(&records[entry.record])).collect();
	let measurers: Vec<String> = entries.iter().map(|entry| aliases.person(&records[entry.record].measurer)).collect();
	let mut by_product: HashMap<&str, Vec<usize>> = HashMap::new();
	for (index, entry) in entries.iter().enumerate() {
		by_product.entry(entry.product_key.as_str()).or_default().push(index);
	}
	let same_take = |index: usize, other: usize| {
		let (record, other_record) = (&records[entries[index].record], &records[entries[other].record]);
		ranks[other] == 0 && measurers[other] == measurers[index] && record.rig != UNKNOWN_RIG && record.rig == other_record.rig
	};
	let mut superseded: BTreeMap<String, usize> = BTreeMap::new();
	let keep: Vec<bool> = entries
		.iter()
		.enumerate()
		.map(|(index, entry)| {
			if ranks[index] == 0 {
				return true;
			}
			let same_product = &by_product[entry.product_key.as_str()];
			let copied = |other: usize| {
				let most = if measurers[other] == measurers[index] { DUPLICATE_RMS_DB } else { REPOSTED_RMS_DB };
				ranks[other] < ranks[index] && rms_difference(&shapes[index], &shapes[other]) < most
			};
			if same_product.iter().any(|&other| copied(other)) {
				return false;
			}
			if same_product.iter().any(|&other| same_take(index, other)) {
				*superseded.entry(records[entry.record].measurer.clone()).or_default() += 1;
				return false;
			}
			true
		})
		.collect();
	let mut flags = keep.into_iter();
	entries.retain(|_| flags.next().unwrap());
	superseded
}

/// Drops a direct site's curve when another direct site has the same product measured at the
/// same moment, by the measuring software's own clock, with a curve this close. That's one
/// measurement posted on two sites, and counting it twice would show it twice and train the
/// guesser on it twice. The site with more curves keeps it, since the smaller one is more
/// likely the one reposting. Returns how many went, by the measurer that gave way.
fn drop_reposted_copies(entries: &mut Vec<Entry>, records: &[Record]) -> BTreeMap<String, usize> {
	let mut site_sizes: HashMap<&(String, String), usize> = HashMap::new();
	for entry in entries.iter() {
		*site_sizes.entry(&entry.site_key).or_default() += 1;
	}
	let rank = |index: usize| {
		let entry = &entries[index];
		(std::cmp::Reverse(site_sizes[&entry.site_key]), entry.site_key.clone(), entry.record)
	};
	let mut by_take: HashMap<(&str, &str), Vec<usize>> = HashMap::new();
	for (index, entry) in entries.iter().enumerate() {
		let record = &records[entry.record];
		if let Some(date) = record.date().map(str::trim).filter(|date| !date.is_empty()) {
			if is_direct(record) {
				by_take.entry((entry.product_key.as_str(), date)).or_default().push(index);
			}
		}
	}
	let mut drop = vec![false; entries.len()];
	for same_take in by_take.values().filter(|indices| indices.len() > 1) {
		let mut ordered = same_take.clone();
		ordered.sort_by_key(|&index| rank(index));
		let shapes: Vec<Vec<f32>> = ordered.iter().map(|&index| similar::shape_of(&entries[index].average)).collect();
		for later in 1..ordered.len() {
			let (index, site) = (ordered[later], &entries[ordered[later]].site_key);
			let copied = (0..later).any(|earlier| {
				!drop[ordered[earlier]]
					&& entries[ordered[earlier]].site_key != *site
					&& rms_difference(&shapes[later], &shapes[earlier]) < DUPLICATE_RMS_DB
			});
			drop[index] = copied;
		}
	}
	let mut reposted: BTreeMap<String, usize> = BTreeMap::new();
	for (index, entry) in entries.iter().enumerate() {
		if drop[index] {
			*reposted.entry(records[entry.record].measurer.clone()).or_default() += 1;
		}
	}
	let mut flags = drop.into_iter();
	entries.retain(|_| !flags.next().unwrap());
	reposted
}

/// A measurer's name as different sources spell it: "RTINGS", "Rtings" and "rtings" match.
fn measurer_key(name: &str) -> String {
	name.chars().filter(char::is_ascii_alphanumeric).collect::<String>().to_lowercase()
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

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn peqdb_share_links_split_model_and_variant() {
		let url = "https://peqdb.com/studio/?phones=PEQdB%7CAKG+EO-IG955%7C%28Spinfit+W1+-+v2%29";
		assert_eq!(query_value(url, "phones").unwrap(), "PEQdB|AKG EO-IG955|(Spinfit W1 - v2)");
	}

	#[test]
	fn a_brand_alias_rewrites_the_brand_and_leaves_others() {
		let aliases = Aliases { brands: [("letshouer".to_string(), "Letshuoer".to_string())].into(), ..Aliases::default() };
		let name = |brand: &str| ParsedName {
			brand: brand.into(),
			model: "S12".into(),
			variant: String::new(),
			sample: String::new(),
			sample_suffix: None,
			kind_tag: None,
		};
		let mut misspelled = name("LETSHOUER");
		aliases.resolve_brand(&mut misspelled);
		assert_eq!(misspelled.brand, "Letshuoer");
		let mut other = name("Moondrop");
		aliases.resolve_brand(&mut other);
		assert_eq!(other.brand, "Moondrop");
	}

	#[test]
	fn a_site_naming_a_rig_takes_its_kind_from_the_folder() {
		let info = |folder: &str, category: &str| SiteInfo {
			source: "site".into(),
			folder: folder.into(),
			base: None,
			category: Some(category.into()),
			rig_source: None,
			rig_marker: None,
		};
		let kind = |folder: &str, category: &str| site_kind("site", folder, Some(&info(folder, category)));
		assert_eq!(kind("/headphones/", "5128"), Some(Category::Headphones));
		assert_eq!(kind("/iem/5128/", "5128"), Some(Category::Iem));
		assert_eq!(kind("/5128/", "5128"), None);
		assert_eq!(kind("/", "Earbuds"), Some(Category::Iem));
		assert_eq!(kind("/earbuds/", "5128"), Some(Category::Iem));
		assert_eq!(kind("/iems/", "Headphones"), Some(Category::Headphones), "what the site says comes first");
	}

	#[test]
	fn a_measurer_name_files_a_kind_only_in_its_closing_brackets() {
		assert_eq!(kind_in_name("Earphones Archive (IEMs)"), Some(Category::Iem));
		assert_eq!(kind_in_name("Earphones Archive (headphones)"), Some(Category::Headphones));
		assert_eq!(kind_in_name("Sai (In-Ears)"), Some(Category::Iem));
		assert_eq!(kind_in_name("Headphones.com"), None);
	}

	fn entry_of(record: usize, records: &[Record], average: Vec<f32>) -> Entry {
		let brands = Brands::new(std::iter::empty());
		let name = naming::parse(&records[record].model, "", &brands);
		Entry {
			record,
			family_key: format!("{}/{}", name.brand_key(), name.model_key()),
			product_key: "anker/lifeq20|".to_string(),
			site_key: (records[record].source.clone(), records[record].folder.clone()),
			kind: Some(Category::Headphones),
			name,
			average,
		}
	}

	fn record_from(source: &str, measurer: &str, rig: &str) -> Record {
		Record {
			source: source.to_string(),
			measurer: measurer.to_string(),
			folder: "/".to_string(),
			rig: rig.to_string(),
			rig_label: String::new(),
			model: "Anker Soundcore Life Q20".to_string(),
			brand: String::new(),
			channels: BTreeMap::new(),
			url: String::new(),
			category: None,
			header: None,
			fetched: None,
		}
	}

	#[test]
	fn a_measurers_own_site_wins_over_their_older_copy_on_the_same_rig() {
		let records = [
			record_from("rtings", "RTINGS", "bk-5128"),
			record_from(AUTOEQ, "Rtings", "bk-5128"),
			record_from(AUTOEQ, "rtings", "hms-ii3"),
			record_from(AUTOEQ, "oratory1990", "bk-5128"),
		];
		let current: Vec<f32> = (0..eq_db::grid::GRID_POINTS).map(|point| (point as f32 / 40.0).sin() * 6.0).collect();
		let revised: Vec<f32> = current.iter().map(|value| -value).collect();
		let mut entries: Vec<Entry> = (0..records.len())
			.map(|record| entry_of(record, &records, if record == 0 { current.clone() } else { revised.clone() }))
			.collect();
		let superseded = drop_rehost_copies(&mut entries, &records, &Aliases::default());
		let kept: Vec<usize> = entries.iter().map(|entry| entry.record).collect();
		assert_eq!(kept, [0, 2, 3], "another rig or another measurer stays");
		assert_eq!(superseded.get("Rtings"), Some(&1));
	}

	#[test]
	fn one_measurement_on_two_sites_counts_once_for_the_bigger_site() {
		let mut records = vec![
			record_from("big", "Big", "iec-60318-4"),
			record_from("big", "Big", "iec-60318-4"),
			record_from("small", "Small", "iec-60318-4"),
			record_from("other", "Other", "iec-60318-4"),
		];
		for (record, date) in
			records.iter_mut().zip(["Aug 9, 2025 9:59:08 PM", "Jan 1, 2025 1:00:00 PM", "Aug 9, 2025 9:59:08 PM", "Mar 3, 2025 3:00:00 PM"])
		{
			record.header = Some(crate::input::CurveHeader { date: Some(date.to_string()) });
		}
		let shape: Vec<f32> = (0..eq_db::grid::GRID_POINTS).map(|point| (point as f32 / 40.0).sin() * 6.0).collect();
		let mut entries: Vec<Entry> = (0..records.len()).map(|record| entry_of(record, &records, shape.clone())).collect();
		let reposted = drop_reposted_copies(&mut entries, &records);
		let kept: Vec<usize> = entries.iter().map(|entry| entry.record).collect();
		assert_eq!(kept, [0, 1, 3], "the same take on the smaller site goes, another take stays");
		assert_eq!(reposted.get("Small"), Some(&1));
	}

	#[test]
	fn origins() {
		assert_eq!(origin_of("https://headphonedatabase.com/measurements?ids=1"), "https://headphonedatabase.com/");
	}
}
