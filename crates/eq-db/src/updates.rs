//! The database's update history, worked out from the day each measurement first came in, so it
//! goes back to the first scrape and needs nothing besides the catalog.

use std::collections::BTreeMap;

use serde::Serialize;

use crate::catalog::Catalog;

/// The day `Measurements::added` holds for a measurement from before days were kept.
const UNKNOWN_DAY: u32 = 0;

/// One day's new measurements.
#[derive(Debug, Serialize, PartialEq)]
pub struct Update<'a> {
	/// Days since 1970 (UTC).
	pub day: u32,
	pub added: usize,
	/// How many came from each site, most first.
	pub sites: Vec<SiteCount<'a>>,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct SiteCount<'a> {
	pub site: &'a str,
	pub count: usize,
}

/// Every day something came in, newest first. A site's folders, like Headphone Database's two
/// rigs, count as the one site.
pub fn updates(catalog: &Catalog) -> Vec<Update<'_>> {
	let measurements = &catalog.measurements;
	let mut by_day: BTreeMap<u32, BTreeMap<&str, usize>> = BTreeMap::new();
	for (index, &day) in measurements.added.iter().enumerate() {
		if day != UNKNOWN_DAY {
			let site = catalog.sites[measurements.site[index] as usize].name.as_str();
			*by_day.entry(day).or_default().entry(site).or_default() += 1;
		}
	}
	by_day
		.into_iter()
		.rev()
		.map(|(day, site_counts)| {
			let mut sites: Vec<SiteCount> = site_counts.into_iter().map(|(site, count)| SiteCount { site, count }).collect();
			sites.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.site.cmp(b.site)));
			Update { day, added: sites.iter().map(|site| site.count).sum(), sites }
		})
		.collect()
}

/// The measurements that came in on `day`, in catalog order.
pub fn added_on(catalog: &Catalog, day: u32) -> Vec<usize> {
	catalog
		.measurements
		.added
		.iter()
		.enumerate()
		.filter(|&(_, &added)| added == day && day != UNKNOWN_DAY)
		.map(|(index, _)| index)
		.collect()
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::catalog::{Measurements, Site};

	fn site(name: &str) -> Site {
		Site { source: name.to_string(), name: name.to_string(), url: String::new() }
	}

	#[test]
	fn days_list_newest_first_with_their_sites_and_unknown_days_left_out() {
		let catalog = Catalog {
			sites: vec![site("A"), site("B"), site("A")],
			measurements: Measurements {
				site: vec![2, 1, 1, 0, 1],
				added: vec![20_000, 20_000, 20_002, 20_000, UNKNOWN_DAY],
				..Default::default()
			},
			..Catalog::default()
		};
		let days = updates(&catalog);
		assert_eq!(days.iter().map(|update| (update.day, update.added)).collect::<Vec<_>>(), vec![(20_002, 1), (20_000, 3)]);
		assert_eq!(days[1].sites, vec![SiteCount { site: "A", count: 2 }, SiteCount { site: "B", count: 1 }]);
		assert_eq!(added_on(&catalog, 20_000), vec![0, 1, 3]);
		assert!(added_on(&catalog, UNKNOWN_DAY).is_empty());
	}
}
