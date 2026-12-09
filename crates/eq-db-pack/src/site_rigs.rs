//! Rigs looked up for sites that don't state one, like Innerfidelity's folders on AutoEQ.
//! A rule only fills in a curve whose rig the scrape left unknown, so a site that names its
//! rig keeps it.

use std::path::Path;

use serde::Deserialize;

use crate::input::Record;

/// The rig id the scraper gives a curve when its site doesn't say.
const UNKNOWN_RIG: &str = "unknown";

#[derive(Debug, Deserialize)]
struct Rule {
	source: String,
	/// Matches a site's folder by prefix, so one rule covers every form folder under it.
	folder: String,
	rig: String,
	rig_label: String,
	/// Where the rig was looked up. Kept in the file for review, not used here.
	#[allow(dead_code)]
	evidence: String,
}

#[derive(Debug, Default, Deserialize)]
pub struct SiteRigs {
	sites: Vec<Rule>,
}

impl SiteRigs {
	pub fn load(path: &Path) -> Result<SiteRigs, String> {
		let text = std::fs::read_to_string(path).map_err(|error| format!("{}: {error}", path.display()))?;
		serde_json::from_str(&text).map_err(|error| format!("{}: {error}", path.display()))
	}

	/// Gives each unknown-rig record its site's looked-up rig. Returns how many changed.
	pub fn apply(&self, records: &mut [Record]) -> usize {
		let mut changed = 0;
		for record in records.iter_mut().filter(|record| record.rig == UNKNOWN_RIG) {
			if let Some(rule) = self.sites.iter().find(|rule| rule.source == record.source && record.folder.starts_with(&rule.folder)) {
				record.rig = rule.rig.clone();
				record.rig_label = rule.rig_label.clone();
				changed += 1;
			}
		}
		changed
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	fn record(folder: &str, rig: &str) -> Record {
		serde_json::from_value(serde_json::json!({
			"source": "autoeq", "measurer": "Innerfidelity", "folder": folder, "rig": rig, "rigLabel": rig,
			"model": "Sennheiser HD 600", "brand": "", "channels": {}, "url": ""
		}))
		.unwrap()
	}

	#[test]
	fn only_unknown_rigs_under_the_folder_change() {
		let rules = SiteRigs {
			sites: vec![Rule {
				source: "autoeq".into(),
				folder: "/Innerfidelity/".into(),
				rig: "hms-ii3".into(),
				rig_label: "HMS II.3".into(),
				evidence: String::new(),
			}],
		};
		let mut records = vec![
			record("/Innerfidelity/data/over-ear/", UNKNOWN_RIG),
			record("/Innerfidelity/data/in-ear/", "bk-5128"),
			record("/oratory1990/data/over-ear/", UNKNOWN_RIG),
		];
		assert_eq!(rules.apply(&mut records), 1);
		assert_eq!(records[0].rig, "hms-ii3");
		assert_eq!(records[1].rig, "bk-5128");
		assert_eq!(records[2].rig, UNKNOWN_RIG);
	}
}
