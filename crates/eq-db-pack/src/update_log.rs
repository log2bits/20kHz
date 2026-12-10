//! The log of database updates the app shows, so people can see it's kept up to date. Each pack
//! compares its catalog with the one before it by each measurement's link, and adds an entry
//! with what came in and what went, to the front of the log the previous database had.

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use eq_db::catalog::Catalog;
use serde::{Deserialize, Serialize};

pub const UPDATES_FILE: &str = "updates.json";
/// The log keeps this many updates, about three months of daily ones.
const MOST_UPDATES: usize = 90;
/// An update lists this many of its new curves by name. The counts cover all of them.
const MOST_LISTED_CURVES: usize = 200;

#[derive(Serialize, Deserialize, Default, Clone)]
pub struct UpdateLog {
	/// Newest first.
	pub updates: Vec<Update>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Update {
	/// When it was packed, in seconds since 1970.
	pub time: u64,
	pub measurements: usize,
	pub products: usize,
	pub sites: usize,
	/// Measurements that weren't in the database before, and ones that left it. None for the
	/// first update, which has nothing to compare with.
	pub added: Option<usize>,
	pub removed: Option<usize>,
	/// How many came in from each site, most first.
	pub added_by_site: Vec<SiteCount>,
	/// The first of the new curves, by product name.
	pub curves: Vec<NewCurve>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct SiteCount {
	pub site: String,
	pub count: usize,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct NewCurve {
	pub product: String,
	pub site: String,
	pub rig: String,
}

/// The log with this pack's update in front. `previous` is the database it replaces, if any.
pub fn next(catalog: &Catalog, previous: Option<(&Catalog, UpdateLog)>) -> UpdateLog {
	let time = SystemTime::now().duration_since(UNIX_EPOCH).map(|since| since.as_secs()).unwrap_or_default();
	let measurements = &catalog.measurements;
	let mut update = Update {
		time,
		measurements: measurements.url.len(),
		products: catalog.products.len(),
		sites: catalog.sites.len(),
		added: None,
		removed: None,
		added_by_site: Vec::new(),
		curves: Vec::new(),
	};
	let Some((before, mut log)) = previous else { return UpdateLog { updates: vec![update] } };

	let links_before: HashSet<&str> = before.measurements.url.iter().map(String::as_str).collect();
	let links_now: HashSet<&str> = measurements.url.iter().map(String::as_str).collect();
	let added: Vec<usize> = (0..measurements.url.len()).filter(|&index| !links_before.contains(measurements.url[index].as_str())).collect();
	update.added = Some(added.len());
	update.removed = Some(links_before.difference(&links_now).count());

	let site_name = |index: usize| catalog.sites[measurements.site[index] as usize].name.clone();
	let mut by_site: BTreeMap<String, usize> = BTreeMap::new();
	added.iter().for_each(|&index| *by_site.entry(site_name(index)).or_default() += 1);
	update.added_by_site = by_site.into_iter().map(|(site, count)| SiteCount { site, count }).collect();
	update.added_by_site.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.site.cmp(&b.site)));
	update.curves = added
		.iter()
		.take(MOST_LISTED_CURVES)
		.map(|&index| NewCurve {
			product: product_name(catalog, measurements.product[index] as usize),
			site: site_name(index),
			rig: catalog.rigs[measurements.rig[index] as usize].label.clone(),
		})
		.collect();

	log.updates.insert(0, update);
	log.updates.truncate(MOST_UPDATES);
	log
}

/// The catalog and log in `folder`, the database this pack replaces. None when there's none.
pub fn read_previous(folder: &Path, catalog_file: &str) -> Option<(Catalog, UpdateLog)> {
	let compressed = fs::read(folder.join(catalog_file)).ok()?;
	let json = zstd::stream::decode_all(compressed.as_slice()).ok()?;
	let catalog: Catalog = serde_json::from_slice(&json).ok()?;
	let log = fs::read(folder.join(UPDATES_FILE)).ok().and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or_default();
	Some((catalog, log))
}

/// A product's name as the app shows it: brand and model, with its variant in brackets.
fn product_name(catalog: &Catalog, product: usize) -> String {
	let product = &catalog.products[product];
	let name = format!("{} {}", catalog.brands[product.brand as usize], product.model);
	if product.variant.is_empty() {
		name
	} else {
		format!("{name} ({})", product.variant)
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	fn catalog(links: &[&str]) -> Catalog {
		let mut catalog: Catalog = serde_json::from_str(
			r#"{"format":1,"rigs":[{"id":"bk-5128","label":"B&K 5128"}],"sites":[{"source":"squiglink","name":"Site A","url":""}],"measurers":["A"],"brands":["Moondrop"],"products":[{"brand":0,"model":"Aria","family":0,"category":"iem"}],"measurements":{"product":[],"site":[],"measurer":[],"rig":[],"channels":[],"sample":[],"label":[],"url":[],"df":[],"compensation":[],"guess_sureness":[]}}"#,
		)
		.expect("the test catalog parses");
		for link in links {
			let measurements = &mut catalog.measurements;
			measurements.product.push(0);
			measurements.site.push(0);
			measurements.rig.push(0);
			measurements.url.push(link.to_string());
		}
		catalog
	}

	#[test]
	fn an_update_counts_what_came_in_and_went_and_keeps_the_old_log() {
		let before = catalog(&["a", "b"]);
		let first = next(&before, None);
		assert_eq!(first.updates[0].added, None);
		let now = catalog(&["b", "c", "d"]);
		let log = next(&now, Some((&before, first)));
		assert_eq!(log.updates.len(), 2);
		let update = &log.updates[0];
		assert_eq!((update.added, update.removed), (Some(2), Some(1)));
		assert_eq!(update.added_by_site[0].count, 2);
		assert_eq!(update.curves[0].product, "Moondrop Aria");
		assert_eq!(update.curves[0].rig, "B&K 5128");
	}
}
