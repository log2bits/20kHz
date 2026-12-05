//! Settles each measurement's Diffuse Field. Most take their site's. A site that measures on
//! more than one rig, like Kuulokenurkka with its KB006x and KB50xx pinnae, has no one DF,
//! so each of its measurements on a stated rig takes the DF that rig's sites take off.

use std::collections::HashMap;

use eq_db::catalog::{Category, Compensation};

use crate::compensation::Measured;
use crate::diffuse_fields::{DiffuseFields, SiteFacts};

pub struct MeasurementFields {
	pub df: Vec<Option<u32>>,
	pub compensation: Vec<Compensation>,
	/// Measurements on sites with more than one rig that got their own rig's DF.
	pub from_own_rig: usize,
}

/// `rigs` is each measurement's rig id, or None when its site doesn't say.
pub fn settle(measured: &[Measured], rigs: &[Option<&str>], sites: &[SiteFacts], fields: &DiffuseFields) -> MeasurementFields {
	let rig_fields = rig_fields(sites, fields);
	let mut result =
		MeasurementFields { df: Vec::with_capacity(measured.len()), compensation: Vec::with_capacity(measured.len()), from_own_rig: 0 };
	for (entry, rig) in measured.iter().zip(rigs) {
		let site = entry.site;
		let own_rig_field =
			rig.filter(|_| sites[site].only_rig.is_none()).and_then(|rig| rig_fields.get(&(rig, sites[site].category)).copied());
		match own_rig_field {
			Some(field) => {
				result.df.push(Some(field));
				let publishes_it = fields.site_published[site] == Some(field);
				result.compensation.push(if publishes_it { Compensation::Target } else { Compensation::Rig });
				result.from_own_rig += 1;
			}
			None => {
				result.df.push(fields.site_df[site]);
				result.compensation.push(fields.site_compensation[site]);
			}
		}
	}
	result
}

/// Per rig and kind of site, the DF most of the measurements on its one-rig sites take off.
fn rig_fields<'a>(sites: &[SiteFacts<'a>], fields: &DiffuseFields) -> HashMap<(&'a str, Category), u32> {
	let mut votes: HashMap<(&str, Category), HashMap<u32, usize>> = HashMap::new();
	for (site, facts) in sites.iter().enumerate() {
		let states_rig = matches!(fields.site_compensation[site], Compensation::Target | Compensation::Rig);
		if let (Some(rig), Some(field), true) = (facts.only_rig, fields.site_df[site], states_rig) {
			*votes.entry((rig, facts.category)).or_default().entry(field).or_default() += facts.measurements;
		}
	}
	votes
		.into_iter()
		.filter_map(|(key, counts)| {
			counts.into_iter().max_by_key(|&(field, count)| (count, std::cmp::Reverse(field))).map(|(field, _)| (key, field))
		})
		.collect()
}

#[cfg(test)]
mod tests {
	use super::*;
	use eq_db::catalog::Site;

	fn site(name: &str) -> Site {
		Site { source: name.into(), name: name.into(), url: String::new() }
	}

	#[test]
	fn a_mixed_site_takes_each_rigs_own_df() {
		let catalog_sites = [site("kb006x"), site("kb501x"), site("mixed")];
		let facts = |index: usize, only_rig: Option<&'static str>| SiteFacts {
			site: &catalog_sites[index],
			folder: "",
			category: Category::Headphones,
			rig_label: "",
			only_rig,
			measurements: 10,
			default_df: None,
		};
		let sites = [facts(0, Some("kemar-kb006x")), facts(1, Some("kemar-kb501x")), facts(2, None)];
		let fields = DiffuseFields {
			list: Vec::new(),
			curves: Vec::new(),
			site_df: vec![Some(0), Some(1), None],
			site_published: vec![Some(0), Some(1), Some(1)],
			site_compensation: vec![Compensation::Target, Compensation::Target, Compensation::None],
			for_headphones: Vec::new(),
			rigs: Vec::new(),
		};
		let curve = [0.0];
		let measured: Vec<Measured> =
			[0, 1, 2, 2, 2].iter().map(|&site| Measured { site, category: Category::Headphones, curve: &curve }).collect();
		let rigs = [Some("kemar-kb006x"), Some("kemar-kb501x"), Some("kemar-kb006x"), Some("kemar-kb501x"), None];
		let settled = settle(&measured, &rigs, &sites, &fields);
		assert_eq!(settled.df, [Some(0), Some(1), Some(0), Some(1), None]);
		assert_eq!(
			settled.compensation,
			[Compensation::Target, Compensation::Target, Compensation::Rig, Compensation::Target, Compensation::None],
			"the mixed site publishes the KB50xx DF but not the KB006x one"
		);
		assert_eq!(settled.from_own_rig, 2);
	}
}
